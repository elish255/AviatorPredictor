import { randomUUID } from 'node:crypto';

export const SETTLOPAY_ORDER_PREFIX = 'settlopay_';
const API_BASE = 'https://api.settlopay.co.tz/v1';
const REQUEST_TIMEOUT_MS = 15000;

type SettloPayCode = 'NOT_CONFIGURED' | 'AUTHENTICATION' | 'ACCESS_DENIED' | 'VALIDATION' | 'RATE_LIMITED' | 'NOT_FOUND' | 'UPSTREAM_ERROR' | 'NETWORK_ERROR' | 'TIMEOUT' | 'INVALID_RESPONSE';

const messages: Record<SettloPayCode, string> = {
  NOT_CONFIGURED: 'Settlo Pay haijawekwa tayari. Weka SETTLOPAY_SECRET_KEY kwenye mazingira ya server.',
  AUTHENTICATION: 'Settlo Pay imekataa uthibitisho wa API. Msimamizi ahakiki secret key.',
  ACCESS_DENIED: 'Akaunti ya Settlo Pay haina ruhusa ya kufanya malipo.',
  VALIDATION: 'Settlo Pay imekataa taarifa za malipo. Hakiki namba na package.',
  RATE_LIMITED: 'Settlo Pay imepokea maombi mengi. Subiri kisha kagua hali ya malipo.',
  NOT_FOUND: 'Malipo hayajapatikana Settlo Pay.',
  UPSTREAM_ERROR: 'Settlo Pay haijakamilisha ombi. Kagua hali ya malipo kabla ya kujaribu tena.',
  NETWORK_ERROR: 'Imeshindikana kuwasiliana na Settlo Pay. Tunaendelea kuhakiki; usitume malipo mapya.',
  TIMEOUT: 'Settlo Pay haikujibu kwa wakati. Tunaendelea kuhakiki; usitume malipo mapya.',
  INVALID_RESPONSE: 'Jibu la Settlo Pay halijatambulika. Kagua kumbukumbu za malipo.'
};

export class SettloPayError extends Error {
  readonly diagnosticId = randomUUID();

  constructor(
    readonly code: SettloPayCode,
    readonly httpStatus: number,
    readonly outcomeUnknown = false
  ) {
    super(messages[code]);
    this.name = 'SettloPayError';
  }
}

export function settloPayConfigured() {
  return Boolean(process.env.SETTLOPAY_SECRET_KEY?.trim());
}

export function settloPayMerchantReference() {
  return `av-${randomUUID()}`;
}

function fail(code: SettloPayCode, status: number, operation: 'create' | 'status', outcomeUnknown = false): never {
  const error = new SettloPayError(code, status, outcomeUnknown);
  console.error('settlopay_request_failed', { diagnosticId: error.diagnosticId, operation, code });
  throw error;
}

async function request(path: string, operation: 'create' | 'status', payload?: Record<string, unknown>, idempotencyKey?: string) {
  const secret = process.env.SETTLOPAY_SECRET_KEY?.trim();
  if (!secret) fail('NOT_CONFIGURED', 503, operation);

  let response: Response;
  let data: any;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: operation === 'create' ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${secret}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'Settlo-Version': '2026-04-29',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {})
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    data = await response.json().catch(() => null);
  } catch (error: unknown) {
    const timeout = error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name);
    fail(timeout ? 'TIMEOUT' : 'NETWORK_ERROR', timeout ? 504 : 502, operation, operation === 'create');
  }

  if (!response.ok) {
    if (response.status === 401) fail('AUTHENTICATION', 502, operation);
    if (response.status === 403) fail('ACCESS_DENIED', 502, operation);
    if (response.status === 400 || response.status === 422) fail('VALIDATION', 400, operation);
    if (response.status === 404) fail('NOT_FOUND', 404, operation);
    if (response.status === 429) fail('RATE_LIMITED', 503, operation);
    fail('UPSTREAM_ERROR', 502, operation, operation === 'create' && (response.status === 409 || response.status >= 500));
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    fail('INVALID_RESPONSE', 502, operation, operation === 'create');
  }
  return data as Record<string, any>;
}

export async function createSettloPayPayment(input: { merchantReference: string; amount: number; phone: string; packageNo: number }) {
  const data = await request('/payments', 'create', {
    amount: { value: input.amount, currency: 'TZS' },
    method: 'mobile_money',
    method_data: { phone: `+${input.phone}` },
    fee_bearer: 'MERCHANT',
    merchant_reference: input.merchantReference,
    description: `Aviator Predictor package ${input.packageNo}`
  }, input.merchantReference);

  if (
    typeof data.id !== 'string' || !/^pi_[A-Za-z0-9_-]{8,100}$/.test(data.id) ||
    data.merchant_reference !== input.merchantReference ||
    Number(data.amount?.value) !== input.amount || String(data.amount?.currency).toUpperCase() !== 'TZS' ||
    data.method !== 'mobile_money'
  ) {
    fail('INVALID_RESPONSE', 502, 'create', true);
  }
  return data;
}

export function getSettloPayPayment(paymentId: string) {
  if (!/^pi_[A-Za-z0-9_-]{8,100}$/.test(paymentId)) fail('VALIDATION', 400, 'status');
  return request(`/payments/${encodeURIComponent(paymentId)}`, 'status');
}

export function settloPayStatus(value: unknown) {
  switch ( String(value).toUpperCase()) {
    case 'SUCCEEDED':
    case 'CHARGEBACK_WON': return 'SUCCESS';
    case 'FAILED':
    case 'BLOCKED':
    case 'EXPIRED':
    case 'REFUNDED':
    case 'PARTIALLY_REFUNDED':
    case 'CHARGEBACK_LOST': return 'FAILED';
    case 'CANCELLED': return 'CANCELLED';
    case 'CREATED':
    case 'RISK_REVIEW':
    case 'ROUTED':
    case 'PENDING_AUTH':
    case 'AWAITING_CUSTOMER':
    case 'AUTHORIZED':
    case 'CAPTURING':
    case 'DISPUTED': return 'PENDING';
    default: throw new SettloPayError('INVALID_RESPONSE', 502);
  }
}

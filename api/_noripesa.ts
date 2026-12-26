import { randomUUID } from 'node:crypto';

export const NORIPESA_ORDER_PREFIX = 'noripesa_';
const REQUEST_TIMEOUT_MS = 15000;

type NoripesaErrorCode =
  | 'NOT_CONFIGURED'
  | 'AUTHENTICATION'
  | 'ACCESS_DENIED'
  | 'VALIDATION'
  | 'RATE_LIMITED'
  | 'PAYMENT_NOT_STARTED'
  | 'PROVIDER_OUTCOME_UNKNOWN'
  | 'INVALID_RESPONSE'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'UPSTREAM_ERROR'
  | 'NOT_FOUND';

const messages: Record<NoripesaErrorCode, string> = {
  NOT_CONFIGURED: 'Noripesa haijawekwa tayari. Weka NORIPESA_API_KEY kwanza.',
  AUTHENTICATION: 'Noripesa imekataa uthibitisho wa API. Msimamizi ahakiki API key.',
  ACCESS_DENIED: 'Noripesa imekataa ruhusa ya ombi.',
  VALIDATION: 'Noripesa imekataa taarifa za ombi la malipo. Hakiki namba na package.',
  RATE_LIMITED: 'Noripesa imepokea maombi mengi au tayari kuna ombi linalosubiri. Subiri kisha kagua hali ya malipo.',
  PAYMENT_NOT_STARTED: 'Noripesa haikuanza malipo. Unaweza kujaribu tena.',
  PROVIDER_OUTCOME_UNKNOWN: 'Hali ya ombi la Noripesa haijathibitishwa. Tunaendelea kuhakiki; usitume malipo mapya.',
  INVALID_RESPONSE: 'Jibu la Noripesa halijatambulika. Msimamizi aangalie kumbukumbu ya uchunguzi.',
  NETWORK_ERROR: 'Imeshindikana kuwasiliana na Noripesa. Tunaendelea kuhakiki ombi; usitume malipo mapya.',
  TIMEOUT: 'Noripesa haikujibu kwa wakati. Tunaendelea kuhakiki ombi; usitume malipo mapya.',
  UPSTREAM_ERROR: 'Noripesa haijakamilisha ombi. Msimamizi aangalie kumbukumbu ya uchunguzi.',
  NOT_FOUND: 'Noripesa bado haijapata kumbukumbu ya ombi hili.'
};

export class NoripesaError extends Error {
  readonly diagnosticId = randomUUID();

  constructor(
    readonly code: NoripesaErrorCode,
    readonly httpStatus: number,
    readonly upstreamStatus?: number,
    readonly outcomeUnknown = false
  ) {
    super(messages[code]);
    this.name = 'NoripesaError';
  }
}

export function noripesaConfigured() {
  return Boolean(process.env.NORIPESA_API_KEY?.trim());
}

export function noripesaMerchantReference() {
  return `av-${randomUUID()}`;
}

function fail(
  code: NoripesaErrorCode,
  httpStatus: number,
  operation: 'collect' | 'status',
  upstreamStatus?: number,
  outcomeUnknown = false
): never {
  const error = new NoripesaError(code, httpStatus, upstreamStatus, outcomeUnknown);
  console.error('noripesa_request_failed', {
    diagnosticId: error.diagnosticId,
    operation,
    code,
    ...(upstreamStatus !== undefined ? { upstreamStatus } : {})
  });
  throw error;
}

async function request(
  endpoint: '/collect' | '/status',
  payload: Record<string, unknown>,
  operation: 'collect' | 'status',
  idempotencyKey?: string
): Promise<Record<string, any>> {
  const apiKey = process.env.NORIPESA_API_KEY?.trim();
  if (!apiKey) fail('NOT_CONFIGURED', 503, operation);

  let response: Response;
  let result: any;
  try {
    response = await fetch(`https://noripesa.com/api/v1${endpoint}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {})
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    result = await response.json().catch(() => null);
  } catch (error: unknown) {
    const timeout = error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name);
    fail(timeout ? 'TIMEOUT' : 'NETWORK_ERROR', timeout ? 504 : 502, operation, undefined, operation === 'collect');
  }

  if (!response.ok) {
    const providerCode = typeof result?.code === 'string' ? result.code : '';
    if (providerCode === 'PAYMENT_NOT_STARTED') fail('PAYMENT_NOT_STARTED', 502, operation, response.status);
    if (providerCode === 'PROVIDER_OUTCOME_UNKNOWN' || response.status >= 500) {
      fail('PROVIDER_OUTCOME_UNKNOWN', 502, operation, response.status, operation === 'collect');
    }
    if (response.status === 401) fail('AUTHENTICATION', 502, operation, response.status);
    if (response.status === 403) fail('ACCESS_DENIED', 502, operation, response.status);
    if ([400, 422].includes(response.status)) fail('VALIDATION', 400, operation, response.status);
    if (response.status === 429) fail('RATE_LIMITED', 503, operation, response.status);
    if (response.status === 404) fail('NOT_FOUND', 404, operation, response.status);
    fail('UPSTREAM_ERROR', 502, operation, response.status);
  }

  if (result?.status !== 'success' || !result?.data || typeof result.data !== 'object' || Array.isArray(result.data)) {
    fail('INVALID_RESPONSE', 502, operation, response.status, operation === 'collect');
  }
  return result.data as Record<string, any>;
}

export function createNoripesaCollection(input: {
  merchantReference: string;
  amount: number;
  phone: string;
  customerName: string;
  description: string;
}) {
  return request('/collect', {
    amount: input.amount,
    phone: input.phone,
    customer_name: input.customerName,
    merchant_reference: input.merchantReference,
    description: input.description
  }, 'collect', input.merchantReference);
}

export function checkNoripesaStatus(merchantReference: string) {
  return request('/status', { reference: merchantReference }, 'status');
}

export function noripesaStatus(value: unknown) {
  switch (String(value).toLowerCase()) {
    case 'success': return 'SUCCESS';
    case 'failed':
    case 'expired':
    case 'rejected':
    case 'reversed': return 'FAILED';
    case 'cancelled':
    case 'canceled': return 'CANCELLED';
    case 'initiating':
    case 'pending':
    case 'processing': return 'PENDING';
    default: throw new Error('Noripesa imerudisha hali ya malipo isiyotambulika');
  }
}

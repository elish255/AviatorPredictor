import { randomInt, randomUUID } from 'node:crypto';

export const SPLASHPAY_ORDER_PREFIX = 'splashpay_';

const REQUEST_TIMEOUT_MS = 15000;

type SplashPayErrorCode = 'AUTHENTICATION' | 'ACCESS_DENIED' | 'VALIDATION' | 'RATE_LIMITED' | 'UPSTREAM_ERROR' | 'INVALID_RESPONSE' | 'NETWORK_ERROR' | 'TIMEOUT' | 'NOT_CONFIGURED';

const errorMessages: Record<SplashPayErrorCode, string> = {
  AUTHENTICATION: 'SplashPay imekataa uthibitisho wa API. Msimamizi ahakiki API key na secret.',
  ACCESS_DENIED: 'SplashPay imekataa ruhusa ya ombi. Msimamizi ahakiki ruhusa za akaunti.',
  VALIDATION: 'SplashPay imekataa taarifa za ombi la malipo. Msimamizi aangalie kumbukumbu ya uchunguzi.',
  RATE_LIMITED: 'SplashPay imepokea maombi mengi. Tafadhali subiri kabla ya kujaribu tena.',
  UPSTREAM_ERROR: 'SplashPay haijakamilisha ombi. Msimamizi aangalie kumbukumbu ya uchunguzi.',
  INVALID_RESPONSE: 'Jibu la SplashPay halijatambulika. Msimamizi aangalie kumbukumbu ya uchunguzi.',
  NETWORK_ERROR: 'Imeshindikana kuwasiliana na SplashPay. Usirudie malipo kabla ya kuhakiki ombi la awali.',
  TIMEOUT: 'SplashPay haikujibu kwa wakati. Usirudie malipo kabla ya kuhakiki ombi la awali.',
  NOT_CONFIGURED: 'SplashPay haijawekwa tayari.'
};

export class SplashPayError extends Error {
  readonly diagnosticId = randomUUID();
  constructor(readonly code: SplashPayErrorCode, readonly httpStatus: number, readonly upstreamStatus?: number) {
    super(errorMessages[code]);
    this.name = 'SplashPayError';
  }
}

type SplashPayEnvironment = { baseUrl: string; key: string; secret: string };

function environment(): SplashPayEnvironment | null {
  const key = process.env.SPLASHPAY_API_KEY?.trim() ?? '';
  const secret = process.env.SPLASHPAY_API_SECRET?.trim() ?? '';
  // The key pair selects the environment; test and live credentials are never mixed.
  if (key.startsWith('pk_test_') && secret.startsWith('sk_test_')) {
    return { baseUrl: 'https://sandbox-api.splashpay.co.tz/api/v1', key, secret };
  }
  if (key.startsWith('pk_live_') && secret.startsWith('sk_live_')) {
    return { baseUrl: 'https://api.splashpay.co.tz/api/v1', key, secret };
  }
  return null;
}

export function splashpayConfigured() {
  return environment() !== null;
}

export function splashpayReference() {
  // INV + millisecond timestamp + random digits keeps the reference numeric after the prefix and unique per payment.
  return `INV${Date.now()}${randomInt(100000, 1000000)}`;
}

// Built from the name the customer registered with, so the gateway sees their own name.
export function splashpayCustomerEmail(customerName: string) {
  const localPart = customerName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 64) || 'customer';
  return `${localPart}@gmail.com`;
}

// Only fixed categories may leave this module. Raw gateway messages, payloads,
// headers, and caught exceptions are never logged or returned to the browser.
function fail(code: SplashPayErrorCode, httpStatus: number, operation: 'create' | 'status', upstreamStatus?: number): never {
  const error = new SplashPayError(code, httpStatus, upstreamStatus);
  console.error('splashpay_request_failed', {
    diagnosticId: error.diagnosticId,
    operation,
    code,
    ...(upstreamStatus !== undefined ? { upstreamStatus } : {})
  });
  throw error;
}

async function splashpayRequest(path: string, payload: Record<string, unknown>, operation: 'create' | 'status') {
  const env = environment();
  if (!env) fail('NOT_CONFIGURED', 503, operation);
  let response: Response;
  let result: any;
  try {
    response = await fetch(`${env.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-API-KEY': env.key,
        'X-API-SECRET': env.secret,
        // A fresh key per request; the reference itself is what makes a payment unique.
        'Idempotency-Key': randomUUID()
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    result = await response.json().catch(() => null);
  } catch (error: unknown) {
    const timeout = error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name);
    fail(timeout ? 'TIMEOUT' : 'NETWORK_ERROR', timeout ? 504 : 502, operation);
  }
  if (!response.ok) {
    if (response.status === 401) fail('AUTHENTICATION', 502, operation, response.status);
    if (response.status === 403) fail('ACCESS_DENIED', 502, operation, response.status);
    if ([400, 422].includes(response.status)) fail('VALIDATION', 400, operation, response.status);
    if (response.status === 429) fail('RATE_LIMITED', 503, operation, response.status);
    fail('UPSTREAM_ERROR', 502, operation, response.status);
  }
  if (result?.status !== 'success' || !result?.data || typeof result.data !== 'object' || Array.isArray(result.data)) {
    fail('INVALID_RESPONSE', 502, operation, response.status);
  }
  return result.data as Record<string, any>;
}

export type SplashPayCollectionInput = {
  reference: string;
  amount: number;
  phone: string;
  customerName: string;
  customerEmail: string;
};

export function createSplashPayCollection(input: SplashPayCollectionInput) {
  return splashpayRequest('/payments/mobile-money', {
    amount: input.amount,
    currency: 'TZS',
    reference: input.reference,
    phone: input.phone,
    customer_name: input.customerName,
    customer_email: input.customerEmail
  }, 'create');
}

export function checkSplashPayStatus(reference: string) {
  return splashpayRequest('/payments/check-status', { reference }, 'status');
}

export function splashpayStatus(value: unknown) {
  switch (String(value).toLowerCase()) {
    case 'success': return 'SUCCESS';
    // An expired or failed request can be retried with a new payment.
    case 'failed':
    case 'expired': return 'FAILED';
    case 'cancelled':
    case 'canceled': return 'CANCELLED';
    case 'pending':
    case 'processing': return 'PENDING';
    default: throw new Error('SplashPay imerudisha hali ya malipo isiyotambulika');
  }
}

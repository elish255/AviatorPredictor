import { sb, json, phone, requireSession, body, isPhoneBlocked, type VercelRequest, type VercelResponse } from './_supabase.js';
import { DALIPAY_ORDER_PREFIX, DALIPAY_PROVIDERS, dalipayConfigured, dalipayExternalId, dalipayRequest, DalipayError } from './_dalipay.js';
import { SPLASHPAY_ORDER_PREFIX, SplashPayError, createSplashPayCollection, splashpayConfigured, splashpayCustomerEmail, splashpayReference } from './_splashpay.js';
import { activePaymentProvider } from './_payment-provider.js';

const prices: Record<number, number> = { 1: 5000, 2: 8000, 3: 12000, 4: 20000 };

async function startDalipayOrder(p: string, amount: number, provider: string, customerName: string) {
  const data = await dalipayRequest('', {
    account_number: `0${p.slice(3)}`,
    amount,
    currency: 'TZS',
    provider,
    external_id: dalipayExternalId(),
    customer_name: customerName
  });
  if (typeof data.uuid !== 'string' || !/^[0-9a-f-]{36}$/i.test(data.uuid)) {
    throw new DalipayError('INVALID_RESPONSE', 502);
  }
  // The prefix distinguishes Dalipay orders from older FimiPay orders still being polled.
  return `${DALIPAY_ORDER_PREFIX}${data.uuid}`;
}

async function startSplashPayOrder(p: string, amount: number, customerName: string) {
  const reference = splashpayReference();
  // SplashPay routes the request to the customer's network from the phone number.
  const data = await createSplashPayCollection({
    reference,
    amount,
    phone: p,
    customerName,
    customerEmail: splashpayCustomerEmail(customerName)
  });
  if (data.reference !== reference) throw new SplashPayError('INVALID_RESPONSE', 502);
  return `${SPLASHPAY_ORDER_PREFIX}${reference}`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return json(res, { message: 'Method not allowed' }, 405);
  try {
    const [provider, uid] = await Promise.all([activePaymentProvider(), requireSession(req)]);
    const configured = provider === 'splashpay' ? splashpayConfigured() : dalipayConfigured();
    if (!configured) {
      return json(res, { message: provider === 'splashpay' ? 'SplashPay haijawekwa tayari' : 'Dalipay haijawekwa tayari' }, 503);
    }
    const b = body(req);
    const packageNo = Number(b.package_no);
    const amount = prices[packageNo];
    const p = phone(b.phone);
    if (!amount || !/^255[67]\d{8}$/.test(p)) return json(res, { message: 'Namba au package si sahihi' }, 400);
    if (provider === 'dalipay' && !DALIPAY_PROVIDERS.includes(b.provider)) {
      return json(res, { message: 'Chagua mtandao sahihi wa malipo' }, 400);
    }

    const users = await sb(`aviator_users?id=eq.${encodeURIComponent(uid)}&select=id,phone,full_name,current_package&limit=1`);
    const user = users?.[0];
    if (!user) return json(res, { message: 'Session expired' }, 401);
    if (await isPhoneBlocked(user.phone)) return json(res, { message: 'Namba hii imezuiwa. Wasiliana na msimamizi.' }, 403);
    if (Number(user.current_package) !== packageNo) {
      return json(res, {
        message: `Tunaendelea na hatua ${user.current_package}`,
        next_package: Number(user.current_package),
        already_advanced: true
      }, 409);
    }

    const customerName = String(user.full_name || 'Customer').trim();
    const orderId = provider === 'splashpay'
      ? await startSplashPayOrder(p, amount, customerName)
      : await startDalipayOrder(p, amount, b.provider, customerName);

    await sb('aviator_payments', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ user_id: uid, package_no: packageNo, amount, status: 'PENDING', order_id: orderId, phone: p })
    });
    return json(res, { order_id: orderId, payment_status: 'PENDING' });
  } catch (e: any) {
    if (e instanceof DalipayError || e instanceof SplashPayError) {
      return json(res, {
        message: `${e.message} [${e.code}; kumbukumbu: ${e.diagnosticId}]`,
        code: e.code,
        diagnostic_id: e.diagnosticId
      }, e.httpStatus);
    }
    return json(res, { message: e?.message || 'Imeshindikana kuanzisha malipo' }, 400);
  }
}

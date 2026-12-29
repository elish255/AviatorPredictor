import { sb, json, phone, requireSession, body, isPhoneBlocked, type VercelRequest, type VercelResponse } from './_supabase.js';
import { DALIPAY_ORDER_PREFIX, DALIPAY_PROVIDERS, dalipayConfigured, dalipayExternalId, dalipayRequest, DalipayError } from './_dalipay.js';
import { SPLASHPAY_ORDER_PREFIX, SplashPayError, createSplashPayCollection, splashpayConfigured, splashpayCustomerEmail, splashpayReference } from './_splashpay.js';
import { activePaymentProvider } from './_payment-provider.js';
import { NORIPESA_ORDER_PREFIX, NoripesaError, createNoripesaCollection, noripesaConfigured, noripesaMerchantReference } from './_noripesa.js';
import { SETTLOPAY_ORDER_PREFIX, SettloPayError, createSettloPayPayment, settloPayConfigured, settloPayMerchantReference } from './_settlopay.js';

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

async function findPendingNoripesaOrder(uid: string, packageNo: number) {
  const rows = await sb(
    `aviator_payments?user_id=eq.${encodeURIComponent(uid)}&package_no=eq.${packageNo}&status=eq.PENDING&select=id,order_id&order=created_at.desc&limit=20`
  );
  return rows?.find((row: any) => String(row.order_id ?? '').startsWith(NORIPESA_ORDER_PREFIX));
}

async function findPendingSettloPayOrder(uid: string, packageNo: number) {
  const rows = await sb(
    `aviator_payments?user_id=eq.${encodeURIComponent(uid)}&package_no=eq.${packageNo}&status=eq.PENDING&select=id,order_id&order=created_at.desc&limit=20`
  );
  return rows?.find((row: any) => String(row.order_id ?? '').startsWith(SETTLOPAY_ORDER_PREFIX));
}

async function startSettloPayOrder(uid: string, packageNo: number, phoneNumber: string, amount: number) {
  const existing = await findPendingSettloPayOrder(uid, packageNo);
  if (existing?.order_id) return String(existing.order_id);

  const merchantReference = settloPayMerchantReference();
  const orderId = `${SETTLOPAY_ORDER_PREFIX}${merchantReference}`;
  const savedRows = await sb('aviator_payments', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ user_id: uid, package_no: packageNo, amount, status: 'PENDING', order_id: orderId, phone: phoneNumber })
  });
  const paymentId = savedRows?.[0]?.id;
  if (!paymentId) throw new SettloPayError('INVALID_RESPONSE', 502);

  try {
    const data = await createSettloPayPayment({ merchantReference, amount, phone: phoneNumber, packageNo });
    const persistedOrderId = `${orderId}~${data.id}`;
    await sb(`aviator_payments?id=eq.${encodeURIComponent(String(paymentId))}`, {
      method: 'PATCH',
      body: JSON.stringify({ order_id: persistedOrderId })
    });
    return persistedOrderId;
  } catch (error) {
    if (error instanceof SettloPayError && error.outcomeUnknown) return orderId;
    await sb(`aviator_payments?id=eq.${encodeURIComponent(String(paymentId))}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'FAILED' })
    });
    throw error;
  }
}

async function startNoripesaOrder(uid: string, packageNo: number, phoneNumber: string, amount: number, customerName: string) {
  const existing = await findPendingNoripesaOrder(uid, packageNo);
  if (existing?.order_id) return String(existing.order_id);

  const merchantReference = noripesaMerchantReference();
  const orderId = `${NORIPESA_ORDER_PREFIX}${merchantReference}`;
  let savedRows: any;
  try {
    savedRows = await sb('aviator_payments', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ user_id: uid, package_no: packageNo, amount, status: 'PENDING', order_id: orderId, phone: phoneNumber })
    });
  } catch (error: any) {
    if (error?.code === '23505') {
      const concurrent = await findPendingNoripesaOrder(uid, packageNo);
      if (concurrent?.order_id) return String(concurrent.order_id);
    }
    throw error;
  }
  const paymentId = savedRows?.[0]?.id;
  if (!paymentId) throw new NoripesaError('INVALID_RESPONSE', 502);

  let data: Record<string, any>;
  try {
    data = await createNoripesaCollection({
      merchantReference,
      amount,
      phone: phoneNumber,
      customerName,
      description: `Malipo ya package ${packageNo}`
    });
    if (
      data.merchant_reference !== merchantReference ||
      Number(data.amount) !== amount ||
      String(data.currency).toUpperCase() !== 'TZS' ||
      typeof data.reference !== 'string' ||
      !/^[A-Za-z0-9._-]{1,100}$/.test(data.reference)
    ) {
      throw new NoripesaError('INVALID_RESPONSE', 502, undefined, true);
    }
  } catch (error) {
    if (error instanceof NoripesaError && error.outcomeUnknown) return orderId;
    await sb(`aviator_payments?id=eq.${encodeURIComponent(String(paymentId))}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'FAILED' })
    });
    throw error;
  }

  const persistedOrderId = `${orderId}~${data.reference}`;
  await sb(`aviator_payments?id=eq.${encodeURIComponent(String(paymentId))}`, {
    method: 'PATCH',
    body: JSON.stringify({ order_id: persistedOrderId })
  });
  return persistedOrderId;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return json(res, { message: 'Method not allowed' }, 405);
  try {
    const [provider, uid] = await Promise.all([activePaymentProvider(), requireSession(req)]);
    const configured = provider === 'splashpay'
      ? splashpayConfigured()
      : provider === 'noripesa'
        ? noripesaConfigured()
        : provider === 'settlopay'
          ? settloPayConfigured()
          : dalipayConfigured();
    if (!configured) {
      const providerName = provider === 'splashpay' ? 'SplashPay' : provider === 'noripesa' ? 'Noripesa' : provider === 'settlopay' ? 'Settlo Pay' : 'Dalipay';
      return json(res, { message: `${providerName} haijawekwa tayari` }, 503);
    }
    const b = body(req);
    const packageNo = Number(b.package_no);
    const amount = prices[packageNo];
    const p = phone(b.phone);
    if (!amount || !/^255[67]\d{8}$/.test(p)) return json(res, { message: 'Namba au package si sahihi' }, 400);
    if (provider === 'noripesa' && !/^2557\d{8}$/.test(p)) {
      return json(res, { message: 'Noripesa inahitaji namba ya Tanzania inayoanza 07 au 2557' }, 400);
    }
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
    let orderId: string;
    if (provider === 'settlopay') {
      orderId = await startSettloPayOrder(uid, packageNo, p, amount);
    } else if (provider === 'noripesa') {
      orderId = await startNoripesaOrder(uid, packageNo, p, amount, customerName);
    } else {
      orderId = provider === 'splashpay'
        ? await startSplashPayOrder(p, amount, customerName)
        : await startDalipayOrder(p, amount, b.provider, customerName);
      await sb('aviator_payments', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ user_id: uid, package_no: packageNo, amount, status: 'PENDING', order_id: orderId, phone: p })
      });
    }
    return json(res, { order_id: orderId, payment_status: 'PENDING' });
  } catch (e: any) {
    if (e instanceof DalipayError || e instanceof SplashPayError || e instanceof NoripesaError || e instanceof SettloPayError) {
      return json(res, {
        message: `${e.message} [${e.code}; kumbukumbu: ${e.diagnosticId}]`,
        code: e.code,
        diagnostic_id: e.diagnosticId
      }, e.httpStatus);
    }
    return json(res, { message: e?.message || 'Imeshindikana kuanzisha malipo' }, 400);
  }
}

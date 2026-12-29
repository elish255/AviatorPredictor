import { sb, json, body, type VercelRequest, type VercelResponse } from './_supabase.js';
import { activePaymentProvider, isPaymentProvider } from './_payment-provider.js';
import { splashpayConfigured } from './_splashpay.js';
import { noripesaConfigured } from './_noripesa.js';
import { settloPayConfigured } from './_settlopay.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') return json(res, { message: 'Method not allowed' }, 405);
  try {
    if (req.method === 'GET') return json(res, { provider: await activePaymentProvider() });
    const b: any = body(req);
    if (!process.env.ADMIN_PANEL_KEY || String(b.key) !== process.env.ADMIN_PANEL_KEY) {
      return json(res, { message: 'Access denied' }, 403);
    }
    // Without a provider in the body this only reads the current setting.
    if (b.provider !== undefined) {
      if (!isPaymentProvider(b.provider)) return json(res, { message: 'Chagua mtoa huduma sahihi wa malipo' }, 400);
      if (b.provider === 'splashpay' && !splashpayConfigured()) {
        return json(res, { message: 'SplashPay haijawekwa tayari. Weka SPLASHPAY_API_KEY na SPLASHPAY_API_SECRET kwanza.' }, 503);
      }
      if (b.provider === 'noripesa' && !noripesaConfigured()) {
        return json(res, { message: 'Noripesa haijawekwa tayari. Weka NORIPESA_API_KEY kwanza.' }, 503);
      }
      if (b.provider === 'settlopay' && !settloPayConfigured()) {
        return json(res, { message: 'Settlo Pay haijawekwa tayari. Weka SETTLOPAY_SECRET_KEY kwanza.' }, 503);
      }
      await sb('aviator_settings?on_conflict=key', {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ key: 'payment_provider', value: b.provider, updated_at: new Date().toISOString() })
      });
    }
    return json(res, {
      provider: await activePaymentProvider(),
      splashpay_configured: splashpayConfigured(),
      noripesa_configured: noripesaConfigured(),
      settlopay_configured: settloPayConfigured()
    });
  } catch (e: any) {
    console.error('payment-provider failed:', e?.message);
    return json(res, { message: e?.message || 'Imeshindikana kubadilisha mtoa huduma' }, 400);
  }
}

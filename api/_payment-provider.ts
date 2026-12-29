import { sb } from './_supabase.js';

export const PAYMENT_PROVIDERS = ['dalipay', 'splashpay', 'noripesa', 'settlopay'] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export function isPaymentProvider(value: unknown): value is PaymentProvider {
  return PAYMENT_PROVIDERS.includes(value as PaymentProvider);
}

// New collections use this provider. Dalipay stays the default when no setting exists.
export async function activePaymentProvider(): Promise<PaymentProvider> {
  const rows = await sb('aviator_settings?key=eq.payment_provider&select=value&limit=1');
  const value = rows?.[0]?.value;
  return isPaymentProvider(value) ? value : 'dalipay';
}

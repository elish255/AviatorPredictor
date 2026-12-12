declare const process: { env: Record<string, string | undefined> };
import { sb, json, body, type VercelRequest, type VercelResponse } from './_supabase.js';

const MAX_RESULTS = 20;

function searchFilter(query: string) {
  const isPhoneQuery = /^[\d\s+()-]+$/.test(query);
  if (isPhoneQuery) {
    // A leading 0 is dropped so "0712" matches the stored "255712...".
    const digits = query.replace(/\D/g, '').replace(/^0+/, '');
    return digits ? `phone=ilike.*${digits}*` : '';
  }
  const name = query.replace(/[*,()%_\\"]/g, '').trim();
  return name ? `full_name=ilike.*${encodeURIComponent(name)}*` : '';
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return json(res, { message: 'Method not allowed' }, 405);
  try {
    const b: any = body(req);
    if (!process.env.ADMIN_PANEL_KEY || String(b.key) !== process.env.ADMIN_PANEL_KEY) {
      return json(res, { message: 'Access denied' }, 403);
    }

    const query = String(b.query ?? '').trim();
    const filter = query ? searchFilter(query) : '';
    if (!filter) return json(res, { users: [] });

    const users: { id: string | number; full_name?: string | null; phone?: string | null; current_package?: number }[] =
      (await sb(`aviator_users?${filter}&select=id,full_name,phone,current_package&order=id.desc&limit=${MAX_RESULTS}`)) ?? [];

    const phones = users.map((user) => user.phone).filter((phone): phone is string => Boolean(phone));
    const blockedRows: { phone: string }[] = phones.length
      ? await sb(`aviator_blocked_phones?phone=in.(${phones.map(encodeURIComponent).join(',')})&select=phone`)
      : [];
    const blockedPhones = new Set((blockedRows ?? []).map((row) => row.phone));

    return json(res, {
      users: users.map((user) => ({ ...user, blocked: Boolean(user.phone && blockedPhones.has(user.phone)) })),
    });
  } catch (e: any) {
    console.error('admin-user-search failed:', e);
    return json(res, { message: e?.message || 'Imeshindikana kutafuta watumiaji' }, 500);
  }
}

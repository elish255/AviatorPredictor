declare const process: { env: Record<string, string | undefined> };
import { sb, json, body, type VercelRequest, type VercelResponse } from './_supabase.js';

type PaymentRow = { user_id: string | number; phone?: string | null; [key: string]: unknown };
type UserRow = { id: string | number; phone?: string | null; full_name?: string | null };

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return json(res, { message: 'Method not allowed' }, 405);
  try {
    const b: any = body(req);
    if (!process.env.ADMIN_PANEL_KEY || String(b.key) !== process.env.ADMIN_PANEL_KEY) return json(res, { message: 'Access denied' }, 403);

    const rows: PaymentRow[] = await sb('aviator_payments?select=*&order=created_at.desc&limit=100');
    const userIds = [...new Set(rows.map(r => String(r.user_id)))].filter(id => /^[A-Za-z0-9-]+$/.test(id));
    const users: UserRow[] = userIds.length
      ? await sb(`aviator_users?id=in.(${userIds.join(',')})&select=id,phone,full_name`)
      : [];
    const userById = new Map(users.map(u => [String(u.id), u]));

    const payments = rows.map(row => {
      const user = userById.get(String(row.user_id));
      return {
        ...row,
        phone: row.phone || user?.phone || '',
        customer_name: user?.full_name || ''
      };
    });
    return json(res, { payments });
  } catch (e: any) {
    console.error(e);
    return json(res, { message: e?.message || 'Imeshindikana' }, 400);
  }
}

declare const process: { env: Record<string, string | undefined> };
import { sb, json, phone, body, type VercelRequest, type VercelResponse } from './_supabase.js';

async function blockPhone(p: string) {
  await sb('aviator_blocked_phones?on_conflict=phone', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ phone: p }),
  });

  const users = await sb(`aviator_users?phone=eq.${encodeURIComponent(p)}&select=id`);
  const userIds = (users ?? []).map((user: { id: string }) => encodeURIComponent(user.id));
  if (userIds.length) {
    await sb(`aviator_sessions?user_id=in.(${userIds.join(',')})`, {
      method: 'DELETE',
      headers: { Prefer: 'return=minimal' },
    });
  }
}

async function unblockPhone(p: string) {
  await sb(`aviator_blocked_phones?phone=eq.${encodeURIComponent(p)}`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' },
  });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return json(res, { message: 'Method not allowed' }, 405);
  try {
    const b: any = body(req);
    if (!process.env.ADMIN_PANEL_KEY || String(b.key) !== process.env.ADMIN_PANEL_KEY) {
      return json(res, { message: 'Access denied' }, 403);
    }

    const action = String(b.action || '');
    if (action === 'list') {
      const phones = await sb('aviator_blocked_phones?select=phone,created_at&order=created_at.desc');
      return json(res, { phones: phones ?? [] });
    }

    const p = phone(b.phone);
    if (!/^255[67]\d{8}$/.test(p)) return json(res, { message: 'Weka namba sahihi ya simu' }, 400);

    if (action === 'block') {
      await blockPhone(p);
      return json(res, { ok: true, phone: p });
    }
    if (action === 'unblock') {
      await unblockPhone(p);
      return json(res, { ok: true, phone: p });
    }
    return json(res, { message: 'Kitendo hakijulikani' }, 400);
  } catch (e: any) {
    console.error('admin-phone-block failed:', e);
    return json(res, { message: e?.message || 'Imeshindikana kubadili hali ya namba' }, 500);
  }
}

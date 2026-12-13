declare const process: { env: Record<string, string | undefined> };
import { sb, json, body, type VercelRequest, type VercelResponse } from './_supabase.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return json(res, { message: 'Method not allowed' }, 405);
  try {
    const input = body(req);
    if (!process.env.ADMIN_PANEL_KEY || String(input.key ?? '') !== process.env.ADMIN_PANEL_KEY) {
      return json(res, { message: 'Access denied' }, 403);
    }

    const userId = String(input.user_id ?? '').trim();
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    const message = typeof input.message === 'string' ? input.message.trim() : '';
    if (!UUID_PATTERN.test(userId)) return json(res, { message: 'Chagua mtumiaji sahihi.' }, 400);
    if (!title || title.length > 120) return json(res, { message: 'Kichwa kiwe na herufi 1 hadi 120.' }, 400);
    if (!message || message.length > 2000) return json(res, { message: 'Ujumbe uwe na herufi 1 hadi 2000.' }, 400);

    const users = await sb(`aviator_users?id=eq.${encodeURIComponent(userId)}&select=id&limit=1`);
    if (!users?.[0]) return json(res, { message: 'Mtumiaji huyo hapatikani.' }, 404);

    await sb('aviator_user_announcements', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ user_id: userId, title, message })
    });
    return json(res, { ok: true });
  } catch (error: any) {
    console.error('admin-announcement failed:', error);
    return json(res, { message: 'Imeshindikana kutuma tangazo.' }, 500);
  }
}

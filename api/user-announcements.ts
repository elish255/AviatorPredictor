import { sb, json, requireSession, type VercelRequest, type VercelResponse } from './_supabase.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return json(res, { message: 'Method not allowed' }, 405);
  try {
    const userId = await requireSession(req);
    const announcements = await sb(
      `aviator_user_announcements?user_id=eq.${encodeURIComponent(String(userId))}&select=id,title,message,created_at&order=created_at.desc&limit=20`
    );
    return json(res, { announcements: announcements ?? [] });
  } catch (error: any) {
    const expiredSession = String(error?.message ?? '').toLowerCase().includes('session');
    return json(
      res,
      { message: expiredSession ? 'Tafadhali ingia tena.' : 'Imeshindikana kupakia matangazo.' },
      expiredSession ? 401 : 500
    );
  }
}

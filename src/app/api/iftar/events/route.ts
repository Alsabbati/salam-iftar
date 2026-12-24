import { findCampaign } from '@/server/campaign';
import { pool } from '@/server/db';
import { AppError } from '@/server/errors';
import { body, clientKey, handle, limit } from '@/server/http';
import { cleanUtm } from '@/domain/utm';
/** مؤشرات مجهولة. جلسة عشوائية لكل تبويب، وكل حدث يُحسب مرة واحدة في الجلسة. */
export const POST = (req: Request) => handle(async () => {
  limit(`event:${clientKey(req)}`, 120);
  const b = await body<{ campaign?: string; sessionId: string; type: string; utm?: Record<string, string> }>(req);
  if (!/^[\w-]{16,64}$/.test(b.sessionId ?? '') || !['page_open', 'selection_start', 'checkout_start', 'share'].includes(b.type))
    throw new AppError('invalid_event', 'حدث غير معروف.', 422);
  const c = await findCampaign(pool(), b.campaign);
  await pool().query('insert into analytics_event (campaign_id, session_id, type, source) values ($1,$2,$3,$4) on conflict do nothing',
    [c.id, b.sessionId, b.type, cleanUtm(b.utm).utm_source ?? 'direct']);
  return { ok: true };
});

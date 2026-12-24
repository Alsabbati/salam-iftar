import { publicTable } from '@/server/campaign';
import { pool } from '@/server/db';
import { appUrl } from '@/server/env';
import { handle } from '@/server/http';
import { remainingPhrase } from '@/domain/arabic';
/** يحسب المتبقي لحظة المشاركة، ثم يفتح واتساب بنص جاهز يرسله المتبرع بنفسه. */
export async function GET(_: Request, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  try {
    const t = await publicTable(pool(), code);
    const text = t.complete ? `اكتمل تمويل سُفرة إفطار في ${t.city}، والحمد لله.` : `${remainingPhrase(t.remaining)} على سُفرة إفطار في ${t.city} وقت المشاركة. شاركونا إكمالها`;
    return new Response(null, { status: 302, headers: { location: `https://wa.me/?text=${encodeURIComponent(`${text}\n${appUrl()}/iftar/t/${t.code}`)}`, 'cache-control': 'no-store' } });
  } catch (e) { return handle(async () => { throw e; }); }
}

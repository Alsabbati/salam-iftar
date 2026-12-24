import { manifest } from '@/server/admin';
import { currentActor } from '../../session';
/** تحييد الصيغ حتى لا ينفذها برنامج الجداول. */
const cell = (v: unknown) => { const s = String(v); return `"${(/^[=+\-@\t]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
export async function GET(req: Request) {
  const a = await currentActor();
  if (!a || !['manager', 'field'].includes(a.role)) return new Response('غير مصرح', { status: a ? 403 : 401 });
  const q = new URL(req.url).searchParams, m = await manifest(q.get('campaign') ?? undefined, q.get('day') ?? undefined);
  const lines = [['التاريخ', 'الموقع', 'السُّفرة', 'السعة', 'الوجبات المموّلة'], ...m.list.map((t) => [t.date, t.site_name, t.number, t.capacity, t.funded])];
  return new Response('\ufeff' + lines.map((l) => l.map(cell).join(',')).join('\r\n'), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="manifest-${m.day?.date ?? 'empty'}.csv"`, 'cache-control': 'no-store' } });
}

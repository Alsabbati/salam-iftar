import { ar, formatDate, sar } from '@/domain/arabic';
import { overview } from '@/server/admin';
import { resetDemo } from './actions';
import { requireActor } from './session';
import { CampaignPicker, Shell, type Q } from './ui';
export const dynamic = 'force-dynamic';
export default async function Page({ searchParams }: { searchParams: Promise<Q> }) {
  const a = await requireActor(), q = await searchParams, v = await overview(q.campaign);
  if (!v) return <Shell actor={a} path="/admin" q={q}><h1>لا توجد حملة بعد</h1></Shell>;
  const shared = v.c.mode === 'shared';
  const sum = (k: 'capacity' | 'available' | 'held' | 'funded') => v.tables.reduce((n, t) => n + t[k], 0);
  const funded = shared ? v.shared.funded : sum('funded'), held = shared ? v.shared.held : sum('held');
  const groups = Object.values(Object.groupBy(v.tables, (t) => t.day_id + t.site_name)) as (typeof v.tables)[];
  return <Shell actor={a} path="/admin" q={q} slug={v.c.slug}>
    <h1>التقارير</h1><CampaignPicker list={v.campaigns} slug={v.c.slug} path="/admin" />
    <section aria-labelledby="m"><h2 id="m">الوجبات</h2><dl className="figures">
      {[['متاح', shared ? Math.max(0, v.c.shared_goal - funded - held) : sum('available')], ['محجوز مؤقتًا', held], ['مموّل', funded], ['مجهّز', v.field.prepared], ['موزّع', v.field.distributed]].map(([l, n]) => <div key={l}><dt>{l}</dt><dd>{ar(n)}</dd></div>)}</dl>
      <p className="hint">المجهّز والموزّع من التقارير الميدانية وحدها، ولا يتأثران بالاسترداد.</p></section>
    {a.role !== 'field' && <section aria-labelledby="f"><h2 id="f">المبالغ</h2><dl className="figures">
      {[['محصّل مؤكد', v.money.captured], ['قيد المراجعة', v.money.review], ['مسترد', v.money.refunded]].map(([l, n]) => <div key={l}><dt>{l}</dt><dd>{sar(n)}</dd></div>)}</dl></section>}
    {!shared && <section aria-labelledby="d"><h2 id="d">بحسب اليوم والموقع</h2><div className="scroll"><table><thead><tr><th>اليوم</th><th>الموقع</th><th>السعة</th><th>متاح</th><th>محجوز</th><th>مموّل</th><th>مغلق</th><th>نسبة التمويل</th></tr></thead>
      <tbody>{groups.map((g) => { const s = (k: 'capacity' | 'available' | 'held' | 'funded') => g.reduce((n, t) => n + t[k], 0), p = Math.round((s('funded') / s('capacity')) * 100);
        return <tr key={g[0].day_id + g[0].site_name}><td>{g[0].day_label}، {formatDate(g[0].date)}</td><td>{g[0].site_name}</td><td>{ar(s('capacity'))}</td><td>{ar(s('available'))}</td><td>{ar(s('held'))}</td><td>{ar(s('funded'))}</td><td>{ar(s('capacity') - s('available') - s('held') - s('funded'))}</td><td><div className="bar" role="img" aria-label={`${ar(p)}٪`}><i style={{ width: `${p}%` }} /></div></td></tr>; })}</tbody></table></div></section>}
    {a.role !== 'field' && <section aria-labelledby="u"><h2 id="u">رحلة المتبرع بحسب المصدر</h2>
      {v.funnel.length ? <div className="scroll"><table><thead><tr><th>المصدر</th><th>فتح الصفحة</th><th>بدأ الاختيار</th><th>انتقل للدفع</th><th>طلبات</th><th>تحصيل مؤكد</th><th>إتمام الدفع</th><th>مشاركة</th></tr></thead>
        <tbody>{v.funnel.map((r) => <tr key={r.source}><td>{r.source === 'direct' ? 'مباشر' : <bdi>{r.source}</bdi>}</td><td>{ar(r.opens)}</td><td>{ar(r.starts)}</td><td>{ar(r.checkouts)}</td><td>{ar(r.orders)}</td><td>{ar(r.captured)}</td><td>{r.orders ? `${ar(Math.round((r.captured / r.orders) * 100))}٪` : 'لا طلبات'}</td><td>{ar(r.shares)}</td></tr>)}</tbody></table></div>
        : <p>لا زيارات بعد. تظهر الأرقام هنا عند فتح صفحة الحملة.</p>}
      <p className="hint">يُحسب كل حدث مرة واحدة في الجلسة، والتحصيل من تأكيد المزود لا من فتح الصفحة. بيانات العرض الأولية مستبعدة.</p></section>}
    {v.c.is_demo && a.role === 'manager' && <form action={resetDemo}><button className="btn btn-quiet">إعادة ضبط بيانات العرض</button></form>}
  </Shell>;
}

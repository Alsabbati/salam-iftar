import { ar, formatDate, formatDateTime } from '@/domain/arabic';
import { manifest } from '@/server/admin';
import { saveField } from '../actions';
import { requireActor } from '../session';
import { Back, CampaignPicker, Field, Hid, Shell, type Q } from '../ui';
import { PrintButton } from './print';
export const dynamic = 'force-dynamic';
export default async function Page({ searchParams }: { searchParams: Promise<Q> }) {
  const a = await requireActor('field'), q = await searchParams, m = await manifest(q.campaign, q.day);
  if (!m.day) return <Shell actor={a} path="/admin/manifest" q={q} slug={m.c?.slug}><h1>كشف التجهيز</h1><CampaignPicker list={m.campaigns} slug={m.c?.slug} path="/admin/manifest" /><p>لا توجد أيام في هذه الحملة. في التمويل المشترك تحدد الجمعية التوزيع خارج هذا الكشف.</p></Shell>;
  const total = m.list.reduce((n, t) => n + t.funded, 0), back = `/admin/manifest?campaign=${m.c.slug}&day=${m.day.id}`;
  const sites = [...new Set(m.list.map((t) => t.site_name as string))];
  return <Shell actor={a} path="/admin/manifest" q={q} slug={m.c.slug}>
    <h1>كشف تجهيز {m.day.label}، {formatDate(m.day.date)}</h1><div className="no-print"><CampaignPicker list={m.campaigns} slug={m.c.slug} path="/admin/manifest" /></div>
    <nav className="picker no-print" aria-label="اليوم">{m.days.map((d) => <a key={d.id} href={`/admin/manifest?campaign=${m.c.slug}&day=${d.id}`} aria-current={d.id === m.day!.id ? 'true' : undefined}>{d.label}</a>)}</nav>
    <div className="btn-row no-print"><PrintButton /><a className="btn btn-quiet" href={`/admin/manifest/export?campaign=${m.c.slug}&day=${m.day.id}`}>تصدير CSV</a></div>
    {m.list.length ? <div className="scroll"><table><thead><tr><th>الموقع</th><th>السُّفرة</th><th>السعة</th><th>وجبات مموّلة للتجهيز</th><th>ملاحظات</th></tr></thead>
      <tbody>{sites.flatMap((s) => m.list.filter((t) => t.site_name === s).map((t) => <tr key={t.id}><td>{s}</td><td>{ar(t.number)}</td><td>{ar(t.capacity)}</td><td><b>{ar(t.funded)}</b></td><td /></tr>))}</tbody>
      <tfoot><tr><td colSpan={3}>الإجمالي</td><td>{ar(total)}</td><td /></tr></tfoot></table></div> : <p>لا وجبات مموّلة لهذا اليوم بعد.</p>}
    <p className="hint">يشمل التبرعات المؤكدة وحدها. الحجوزات المعلقة ليست طلبات تجهيز، ولا يتضمن الكشف بيانات المتبرعين.</p>
    <section className="no-print"><h2>التقرير الميداني</h2>{m.reports.length > 0 && <ul>{m.reports.map((r) => <li key={r.id}>{r.site_name}: {r.stage === 'prepared' ? 'جُهزت' : 'وُزعت'} {ar(r.meals)} وجبة، {formatDateTime(r.recorded_at.toISOString())}، التوثيق: {r.evidence}</li>)}</ul>}
      <form action={saveField} className="row-form"><Back to={back} /><Hid />
        <label className="f"><span>الموقع</span><select name="site_day_id">{m.siteDays.filter((s) => s.day_id === m.day!.id).map((s) => <option key={s.id} value={s.id}>{s.site_name}</option>)}</select></label>
        <label className="f"><span>المرحلة</span><select name="stage"><option value="prepared">تجهيز</option><option value="distributed">توزيع</option></select></label>
        <Field label="عدد الوجبات" name="meals" type="number" min={0} required /><Field label="مرجع التوثيق" name="evidence" required placeholder="رقم المحضر أو الصورة" /><button className="btn btn-primary">تسجيل التقرير</button></form></section>
  </Shell>;
}

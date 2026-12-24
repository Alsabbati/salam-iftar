import { ar, formatDateTime, sar } from '@/domain/arabic';
import { financeView } from '@/server/admin';
import * as act from '../actions';
import { requireActor } from '../session';
import { Back, Field, Hid, Shell, Toggle, type Q } from '../ui';
export const dynamic = 'force-dynamic';
const REASON: Record<string, string> = { amount_mismatch: 'المبلغ مخالف للطلب', currency_mismatch: 'العملة مخالفة', late_capture: 'تحصيل بعد تخصيص المواضع لغيره', captured_after_cancel: 'تحصيل بعد الإلغاء', duplicate_capture: 'تحصيل مكرر للطلب نفسه', unknown_reference: 'مرجع غير معروف' };
const PAY: Record<string, string> = { initiated: 'بانتظار التأكيد', captured: 'محصّل', failed: 'فشل', cancelled: 'أُلغي', review: 'قيد المراجعة', refunded: 'مسترد' };
export default async function Page({ searchParams }: { searchParams: Promise<Q> }) {
  const a = await requireActor('finance'), q = await searchParams, v = await financeView(), back = '/admin/finance';
  const open = v.cases.filter((c) => c.status === 'open'), closed = v.cases.filter((c) => c.status !== 'open');
  return <Shell actor={a} path={back} q={q}><h1>المالية</h1>
    <form action={act.reconcileNow}><Back to={back} /><button className="btn btn-primary">تسوية الدفعات المعلقة الآن</button></form>
    <section><h2>حالات تحتاج مراجعة ({ar(open.length)})</h2>{!open.length && <p>لا توجد حالات مفتوحة.</p>}
      {open.map((c) => <div key={c.id} className="sd"><p><b>{REASON[c.reason]}</b>، وصل {c.currency === 'SAR' ? sar(c.received_halalas) : `${ar(c.received_halalas / 100)} ${c.currency}`}{c.total_halalas && ` من طلب بـ${sar(c.total_halalas)}`}. المرجع <bdi>{c.ref ?? c.provider_ref}</bdi>، {formatDateTime(c.created_at.toISOString())}</p>
        <form action={act.refundCase} className="row-form"><Back to={back} /><Hid id={c.id} /><Field label="مرجع الاسترداد المنفذ" name="external_ref" required /><Field label="ملاحظة" name="note" /><button className="btn btn-quiet">تسجيل الاسترداد</button></form>
        {['late_capture', 'captured_after_cancel'].includes(c.reason) && c.meal_count && <form action={act.allocateCase} className="row-form"><Back to={back} /><Hid id={c.id} /><Field label="رمز سُفرة بديلة" name="code" required dir="ltr" /><Field label="توثيق موافقة المتبرع" name="note" required /><Toggle label="وافق المتبرع" name="approved" on={false} /><button className="btn btn-quiet">تخصيص {ar(c.meal_count)} للسُّفرة</button></form>}</div>)}
      {closed.length > 0 && <details><summary>حالات مغلقة ({ar(closed.length)})</summary><ul>{closed.map((c) => <li key={c.id}>{REASON[c.reason]}، <bdi>{c.ref ?? c.provider_ref}</bdi>، {c.status === 'refunded' ? 'سُجّل استرداد' : 'خُصصت لسُفرة أخرى'}</li>)}</ul></details>}</section>
    <section><h2>آخر الدفعات</h2>{!v.payments.length ? <p>لا دفعات بعد.</p> : <div className="scroll"><table><thead><tr><th>المرجع</th><th>المبلغ</th><th>الوجبات</th><th>الحالة</th><th>المزود</th><th>الوقت</th><th>استرداد</th></tr></thead><tbody>
      {v.payments.map((p) => <tr key={p.id}><td><bdi>{p.ref}</bdi></td><td>{sar(p.amount_halalas)}</td><td>{ar(p.meal_count)}</td><td>{PAY[p.status]}</td><td>{p.provider === 'mock' ? 'محاكي' : p.provider}</td><td>{formatDateTime(p.created_at.toISOString())}</td><td>{p.status === 'captured' && <form action={act.refundOrder} className="row-form"><Back to={back} /><Hid id={p.id} /><label className="f"><span className="sr">مرجع استرداد {p.ref}</span><input name="external_ref" placeholder="مرجع الاسترداد" required /></label><button className="btn btn-quiet">تسجيل</button></form>}</td></tr>)}</tbody></table></div>}
      <p className="hint">تسجيل الاسترداد يوثّق عملية نفذتها القناة المعتمدة، ولا يحوّل مبلغًا بنفسه.</p></section></Shell>;
}

import { ar, formatDate } from '@/domain/arabic';
import { setupView } from '@/server/admin';
import * as act from '../actions';
import { requireActor } from '../session';
import { Back, CampaignPicker, Field, Hid, Shell, Toggle, type Q } from '../ui';
export const dynamic = 'force-dynamic';
export default async function Page({ searchParams }: { searchParams: Promise<Q> }) {
  const a = await requireActor('manager'), q = await searchParams, v = await setupView(q.campaign), c = v.c;
  if (!c) return <Shell actor={a} path="/admin/setup" q={q}><h1>لا توجد حملة بعد</h1></Shell>;
  const back = `/admin/setup?campaign=${c.slug}`;
  return <Shell actor={a} path="/admin/setup" q={q} slug={c.slug}><h1>إعداد الحملة</h1><CampaignPicker list={v.campaigns} slug={c.slug} path="/admin/setup" />
    <section><form action={act.saveCampaign} className="grid-form"><Back to={back} /><Hid id={c.id} />
      <Field label="اسم الجمعية" name="org_name" value={c.org_name} required /><Field label="اسم الحملة" name="campaign_name" value={c.campaign_name} required /><Field label="اسم المنتج" name="product_name" value={c.product_name} required /><Field label="رابط الشعار" name="logo_url" value={c.logo_url} dir="ltr" />
      <label className="f"><span>نطاق التخصيص</span><select name="mode" defaultValue={c.mode}><option value="direct">تخصيص فعلي بالموقع واليوم والسُّفرة</option><option value="shared">تمويل مشترك لإجمالي الوجبات</option></select></label>
      <Field label="سعر الوجبة بالهللة" name="meal_price_halalas" value={c.meal_price_halalas} type="number" min={1} hint="١٥٠٠ هللة تساوي ١٥ ريالًا" /><Field label="سعة السُّفرة المعتادة" name="default_capacity" value={c.default_capacity} type="number" min={1} /><Field label="مدة الحجز بالدقائق" name="hold_minutes" value={c.hold_minutes} type="number" min={1} max={60} /><Field label="هدف الحملة المشتركة بالوجبات" name="shared_goal" value={c.shared_goal} type="number" min={0} hint="صفر يعني دون سقف" />
      <Field label="رقم التصريح" name="license_no" value={c.license_no} /><Field label="القناة المعتمدة لجمع التبرعات" name="approved_channel" value={c.approved_channel} /><Field label="سياسة الخصوصية" name="privacy_url" value={c.privacy_url} dir="ltr" /><Field label="سياسة الاسترداد" name="refund_url" value={c.refund_url} dir="ltr" /><Field label="وسيلة التواصل" name="contact" value={c.contact} />
      <div className="full"><Toggle label="اعتُمد الجدول والأسعار" name="schedule_approved" on={c.schedule_approved} /><Toggle label="تحقق الفريق من ربط البوابة" name="gateway_verified" on={!!c.gateway_verified_at} /><Toggle label="فتح باب التبرع" name="live" on={c.live} /></div>
      <div className="full"><button className="btn btn-primary">حفظ الإعدادات</button><p className="hint">في الإنتاج لا يُفتح باب التبرع حتى تكتمل هذه البيانات كلها.</p></div></form></section>

    <section><h2>المواقع</h2>{v.sites.map((s) => <form key={s.id} action={act.saveSite} className="row-form"><Back to={back} /><Hid id={s.id} campaign_id={c.id} /><Field label="الاسم" name="name" value={s.name} /><Field label="الحي" name="district" value={s.district} /><Field label="المدينة" name="city" value={s.city} /><Field label="صورة المكان الفارغ" name="photo_url" value={s.photo_url} dir="ltr" /><Toggle label="الصورة معتمدة" name="photo_approved" on={s.photo_approved} /><Toggle label="مغلق" name="closed" on={s.closed} /><button className="btn btn-quiet" aria-label={`حفظ ${s.name}`}>حفظ</button></form>)}
      <details><summary>إضافة موقع</summary><form action={act.saveSite} className="row-form"><Back to={back} /><Hid campaign_id={c.id} /><Field label="الاسم" name="name" required /><Field label="معرّف الرابط" name="slug" required dir="ltr" placeholder="site-c" /><Field label="الحي" name="district" /><Field label="المدينة" name="city" /><button className="btn btn-primary">إضافة الموقع</button></form></details></section>

    <section><h2>الأيام والسُّفر</h2><p className="hint">لا يظهر للمتبرعين إلا اليوم المعتمد. المواعيد بتوقيت الرياض.</p>
      {v.days.map((d) => <details key={d.id}><summary>{d.label}، {formatDate(d.date)}{d.approved ? '' : ' (غير معتمد)'}</summary><div>
        <form action={act.saveDay} className="row-form"><Back to={back} /><Hid id={d.id} campaign_id={c.id} /><Field label="وصف اليوم" name="label" value={d.label} /><Toggle label="معتمد" name="approved" on={d.approved} /><button className="btn btn-quiet">حفظ اليوم</button></form>
        <form action={act.copyDay} className="row-form"><Back to={back} /><Hid day_id={d.id} /><Field label="نسخ الجدول إلى تاريخ" name="date" type="date" required /><Field label="وصف اليوم الجديد" name="label" required /><button className="btn btn-quiet">نسخ الجدول</button></form>
        {v.siteDays.filter((x) => x.day_id === d.id).map((sd) => <div key={sd.id} className="sd"><h3>{sd.site_name}</h3>
          <form action={act.saveSiteDay} className="row-form"><Back to={back} /><Hid id={sd.id} /><Field label="آخر موعد للطلب" name="closes_at" type="datetime-local" value={sd.closes_local} className="wide" /><Field label="سعر خاص بالهللة" name="price_halalas" value={sd.price_halalas} type="number" min={1} placeholder={String(c.meal_price_halalas)} /><Toggle label="إغلاق الموقع في هذا اليوم" name="closed" on={sd.closed} /><button className="btn btn-quiet">حفظ الموعد</button></form>
          <div className="scroll"><table><thead><tr><th>السُّفرة</th><th>مموّل</th><th>محجوز</th><th>السعة والحالة</th></tr></thead><tbody>{v.tables.filter((t) => t.site_day_id === sd.id).map((t) => <tr key={t.id}><td>{ar(t.number)}</td><td>{ar(t.funded)}</td><td>{ar(t.held)}</td><td><form action={act.saveTable} className="row-form"><Back to={back} /><Hid id={t.id} /><label className="f"><span className="sr">سعة السُّفرة {ar(t.number)}</span><input name="capacity" type="number" min={1} max={200} defaultValue={t.capacity} style={{ width: 90 }} /></label><Toggle label="مغلقة" name="closed" on={t.closed} /><button className="btn btn-quiet">حفظ</button></form></td></tr>)}</tbody></table></div>
          <form action={act.addTable} className="row-form"><Back to={back} /><Hid site_day_id={sd.id} /><Field label="سُفرة جديدة بسعة" name="capacity" type="number" min={1} max={200} value={c.default_capacity} /><button className="btn btn-quiet">إضافة سُفرة</button></form></div>)}
      </div></details>)}
      <details><summary>إضافة يوم من الصفر</summary><form action={act.saveDay} className="row-form"><Back to={back} /><Hid campaign_id={c.id} /><Field label="التاريخ" name="date" type="date" required /><Field label="الوصف" name="label" required placeholder="١ رمضان" /><Toggle label="معتمد" name="approved" on={false} /><button className="btn btn-primary">إضافة اليوم</button></form></details></section>
  </Shell>;
}

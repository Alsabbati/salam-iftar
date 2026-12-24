import { campaignView } from '@/server/campaign';
import { pool } from '@/server/db';
import { AppError } from '@/server/errors';
import { ar, sar } from '@/domain/arabic';
import { Mark } from '@/ui/art';
import { Closed } from '../closed';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'عن المشروع | جمعية سلام' };
export default async function Page() {
  let c;
  try { c = await campaignView(pool()); } catch (e) { if (e instanceof AppError) return <Closed />; throw e; }
  if (!c.live && !c.isDemo) return <Closed />;
  return (
    <div className="app"><header className="top"><a className="brand" href="/iftar"><Mark /><span><b>{c.orgName}</b> {c.campaignName}</span></a></header>
      {c.isDemo && <aside className="demo-strip" aria-label="تنبيه">تجربة توضيحية، لن يُخصم أي مبلغ</aside>}
      <main className="prose">
        <h1>عن {c.productName}</h1>
        <p>تموّل مساهمتك وجبات إفطار للصائمين{c.sites[0] ? ` في ${c.sites[0].district} بـ${c.sites[0].city}` : ''}. سعر الوجبة {sar(c.mealPriceHalalas)}، والسُّفرة الواحدة {ar(c.defaultCapacity)} وجبة.</p>
        <h2>كيف تُحسب الوجبات؟</h2>
        <p>{c.mode === 'direct' ? 'تختار الموقع واليوم وعدد الوجبات، وتُسجَّل مساهمتك على السُّفرة التي اخترتها. كل موضع في الرسم يمثّل وجبة مموّلة، وليس مقعدًا محجوزًا لشخص بعينه.' : 'تُجمع المساهمات لإجمالي وجبات الحملة، وتوزعها الجمعية بحسب الحاجة. الرسم توضيحي ولا يحدد مكانًا أو يومًا.'}</p>
        <h2>ماذا يحدث بعد الدفع؟</h2>
        <p>يصلك تأكيد الاستلام ورابط متابعة خاص بك. وبعد ذلك يسجل المشرف الميداني تجهيز الوجبات وتوزيعها على مستوى الموقع، فتظهر الأرقام في صفحتك مع تاريخها.</p>
        <h2>بيانات الجمعية</h2>
        <p>{c.license ? `التصريح: ${c.license}` : 'تُضاف هنا بيانات التصريح ووسيلة التواصل وسياستا الخصوصية والاسترداد قبل الإطلاق.'}{c.contact && ` التواصل: ${c.contact}`}</p>
        {(c.privacyUrl || c.refundUrl) && <p>{c.privacyUrl && <a href={c.privacyUrl}>سياسة الخصوصية</a>} {c.refundUrl && <a href={c.refundUrl}>سياسة الاسترداد</a>}</p>}
        <p><a className="btn btn-primary" href="/iftar">العودة إلى السُّفرة</a></p>
      </main></div>
  );
}

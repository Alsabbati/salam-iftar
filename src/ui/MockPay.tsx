'use client';
import { useState } from 'react';
import { meals, sar } from '@/domain/arabic';
import type { IftarApi, MockInfo } from './api';

const OTHERS = [
  ['fail', 'فشل الدفع', 'يبقى الحجز لإعادة المحاولة'], ['cancel', 'إلغاء من المتبرع', 'تتحرر المواضع فورًا'],
  ['delay', 'تأخر التأكيد ٨ ثوانٍ', 'تعود الصفحة قبل وصول الإشعار'], ['duplicate', 'تكرار الإشعار ثلاث مرات', 'يُحتسب التبرع مرة واحدة'],
  ['silent', 'عودة بلا إشعار', 'رابط العودة وحده لا يثبت الدفع'], ['mismatch', 'مبلغ مخالف', 'يُعزل للمراجعة المالية'],
  ['late', 'تحصيل بعد انتهاء الحجز', 'والمواضع خُصصت لمتبرع آخر'],
] as const;
export function MockPay({ ref_, info, api, go }: { ref_: string; info: MockInfo; api: IftarApi; go(url: string): void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (s: string) => { setBusy(true); try { go((await api.mockRun(ref_, s)).returnUrl); } catch (e) { setError((e as Error).message); setBusy(false); } };
  return (
    <div className="mock"><main className="mock-card">
      <p className="mock-tag">محاكي دفع للتجربة</p>
      <h1>{sar(info.amountHalalas)}</h1>
      <p>{meals(info.meals)}، مرجع <span dir="ltr">{info.orderRef}</span></p>
      <p className="hint">تحلّ هذه الصفحة محل بوابة الدفع. لا تطلب بيانات بطاقة، ولا يُخصم أي مبلغ.</p>
      {error && <p className="notice is-warn" role="alert">{error}</p>}
      {info.open ? <>
        <button type="button" className="btn btn-primary btn-wide" disabled={busy} onClick={() => run('success')}>محاكاة دفع ناجح</button>
        <details><summary>حالات اختبار أخرى</summary><ul className="mock-list">{OTHERS.map(([k, t, d]) => <li key={k}><button type="button" disabled={busy} onClick={() => run(k)}><b>{t}</b><span>{d}</span></button></li>)}</ul></details>
      </> : <button type="button" className="btn btn-primary btn-wide" onClick={() => go(info.returnUrl)}>انتهت هذه الجلسة. العودة إلى العملية</button>}
    </main></div>
  );
}

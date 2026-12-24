'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ar, formatDate, formatDateTime, formatTime, meals, remainingPhrase, sar, tables } from '@/domain/arabic';
import type { OrderLine, OrderView, PublicTable, Utm } from '@/domain/types';
import { store, type IftarApi, type Links } from './api';
import { Meal } from './art';
import { Header } from './DonorApp';
import { ShareCard } from './ShareCard';

const WAITING = ['held', 'pending_payment'];
const TITLES: Record<OrderView['status'], string> = {
  held: 'اختيارك محجوز لك مؤقتًا', pending_payment: 'نتحقق من الدفع', paid: 'تقبّل الله منك', failed: 'لم يكتمل الدفع',
  cancelled: 'أُلغيت العملية', expired: 'انتهت مدة الحجز', review: 'دفعتك قيد المراجعة المالية', refunded: 'سُجّل استرداد المبلغ',
};

export function OrderPage({ token, initial, api, links, checkout }: { token: string; initial: OrderView; api: IftarApi; links: Links; checkout(url: string): void }) {
  const [o, setO] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [returned, setReturned] = useState(false);
  const refresh = useCallback(async () => { try { setO(await api.order(token)); setError(''); } catch (e) { setError((e as Error).message); } }, [api, token]);

  useEffect(() => { setReturned(new URLSearchParams(location.search).has('return')); }, []);
  useEffect(() => {
    if (store.get('order') === token && !['held', 'pending_payment', 'failed'].includes(o.status)) store.set('order', null);
  }, [o.status, token]);
  useEffect(() => {
    // بعد انتهاء المهلة قد يصل التأكيد متأخرًا، فنواصل السؤال بوتيرة أبطأ
    if (!WAITING.includes(o.status) && o.status !== 'expired') return;
    const t = setInterval(refresh, o.status === 'expired' ? 15_000 : 3000);
    return () => clearInterval(t);
  }, [o.status, refresh]);

  const act = async (fn: () => Promise<void>) => { setBusy(true); setError(''); try { await fn(); } catch (e) { setError((e as Error).message); await refresh(); } finally { setBusy(false); } };
  const pay = () => act(async () => { const r = await api.pay(token); checkout(r.checkoutUrl); });
  const complete = o.lines.filter((l) => l.funded === l.capacity), partial = o.lines.filter((l) => l.funded < l.capacity);
  const prepared = o.field.find((f) => f.stage === 'prepared'), distributed = o.field.find((f) => f.stage === 'distributed');
  const paid = o.status === 'paid';

  return (
    <div className="app order">
      <Header campaign={{ orgName: o.orgName, campaignName: o.campaignName, logoUrl: o.logoUrl, slug: o.campaignSlug }} links={links} />
      {o.isDemo && <aside className="demo-strip" aria-label="تنبيه">تجربة توضيحية، لم يُخصم أي مبلغ</aside>}
      <main className={`order-main is-${o.status}`}>
        <section className="order-hero" aria-live="polite">
          <h1>{TITLES[o.status]}</h1>
          <p className="order-lede">{lede(o, complete.length, returned)}</p>
          {(paid || WAITING.includes(o.status)) && o.lines.map((l) => <MiniTable key={l.tableCode} line={l} paid={paid} />)}
          {(paid && o.mode === 'shared') && <div className="mini" aria-hidden="true"><div className="mini-cloth">{Array.from({ length: Math.min(o.mealCount, 20) }, (_, i) => <span key={i} className="is-mine" style={{ '--delay': `${i * 45}ms` } as React.CSSProperties}><Meal /></span>)}</div></div>}
          {error && <p className="notice is-warn" role="alert">{error}</p>}
          <div className="btn-row">
            {o.checkoutUrl && <button type="button" className="btn btn-copper" onClick={() => checkout(o.checkoutUrl!)}>العودة إلى صفحة الدفع</button>}
            {o.canRetry && <button type="button" className="btn btn-copper" disabled={busy} onClick={pay}>{o.status === 'failed' ? 'إعادة محاولة الدفع' : 'متابعة الدفع'}</button>}
            {o.canRetry && <button type="button" className="btn btn-onmat" disabled={busy} onClick={() => act(async () => setO(await api.cancel(token)))}>إلغاء وتحرير المواضع</button>}
            {['cancelled', 'expired'].includes(o.status) && <a className="btn btn-copper" href={links.home(o.campaignSlug)}>اختيار جديد</a>}
          </div>
        </section>

        <div className="order-cols">
          {paid && partial.map((l) => <ShareTable key={l.tableCode} code={l.tableCode} api={api} links={links} campaign={o.campaignSlug} />)}
          <section className="card" aria-labelledby="facts"><h2 id="facts">تفاصيل العملية</h2>
            <dl className="facts">
              <div><dt>المرجع</dt><dd dir="ltr">{o.ref}</dd></div>
              <div><dt>الوجبات</dt><dd>{meals(o.mealCount)} × {sar(o.unitPriceHalalas)}</dd></div>
              {o.siteName && <div><dt>الموقع واليوم</dt><dd>{o.siteName}، {o.city}<br />{o.dayLabel}، {formatDate(o.date!)}</dd></div>}
              {o.mode === 'shared' && <div><dt>المساهمة</dt><dd>وجبات الحملة عمومًا</dd></div>}
              <div className="facts-total"><dt>الإجمالي</dt><dd>{sar(o.totalHalalas)}</dd></div>
            </dl>
            {o.officialReceiptUrl ? <a className="btn btn-quiet" href={o.officialReceiptUrl}>الإيصال الرسمي</a>
              : paid && <p className="hint">{o.isDemo ? 'هذا تأكيد تجريبي وليس إيصالًا رسميًا.' : 'يصدر الإيصال الرسمي من نظام الجمعية.'}</p>}
            <CopyButton label="نسخ رابط المتابعة الخاص" text={() => new URL(links.order(token), location.href).href} />
            <p className="hint">احتفظ بهذا الرابط لنفسك، فهو يعرض تفاصيل عمليتك.</p>
          </section>

          {paid && <section className="card" aria-labelledby="track"><h2 id="track">إلى أين وصلت؟</h2>
            <ol className="track">
              <li className="is-done"><b>تم استلام التبرع</b><span>{formatDateTime(o.paidAt!)}</span></li>
              <li className={prepared ? 'is-done' : ''}><b>تجهيز الوجبات</b><span>{prepared ? `تقرير ${prepared.siteName}: جُهزت ${meals(prepared.meals)}، ${formatDateTime(prepared.recordedAt)}` : 'لم يُسجَّل بعد'}</span></li>
              <li className={distributed ? 'is-done' : ''}><b>توزيع الوجبات</b><span>{distributed ? `تقرير ${distributed.siteName}: وُزعت ${meals(distributed.meals)}، ${formatDateTime(distributed.recordedAt)}` : 'لم يُسجَّل بعد'}</span></li>
            </ol>
            <p className="hint">التجهيز والتوزيع يسجلهما المشرف الميداني{o.mode === 'direct' ? ' على مستوى الموقع كله، لا لكل وجبة على حدة' : ''}.</p></section>}

          {paid && complete.map((l) => <section key={l.tableCode} className="card" aria-label="بطاقة المشاركة"><h2>بطاقة للمشاركة</h2>
            <ShareCard meals={l.capacity} orgName={o.orgName} url={() => new URL(links.home(o.campaignSlug), location.href).href} onShare={() => api.event('share', o.campaignSlug, store.get<Utm>('utm', 'session') ?? {})} /></section>)}
        </div>
      </main>
    </div>
  );
}

function lede(o: OrderView, completed: number, returned: boolean): string {
  switch (o.status) {
    case 'paid': return completed ? (completed === 1 ? 'بمساهمتك اكتمل تمويل هذه السُّفرة.' : `بمساهمتك اكتمل تمويل ${tables(completed)}.`)
      : `وصلت مساهمتك بـ${sar(o.totalHalalas)}، وتموّل ${meals(o.mealCount)}.`;
    case 'pending_payment': return `${returned ? 'عدتَ من صفحة الدفع، ولم يصلنا تأكيد التحصيل بعد. ' : ''}تتحدث هذه الصفحة تلقائيًا، ولا حاجة لإعادة الدفع.${o.holdExpiresAt ? ` اختيارك محجوز حتى ${formatTime(o.holdExpiresAt)}.` : ''}`;
    case 'held': return `أكمل الدفع قبل ${o.holdExpiresAt ? formatTime(o.holdExpiresAt) : 'انتهاء المهلة'}، وإلا عادت المواضع متاحة لغيرك.`;
    case 'failed': return `لم يُحصَّل أي مبلغ في هذه المحاولة. اختيارك محجوز${o.holdExpiresAt ? ` حتى ${formatTime(o.holdExpiresAt)}` : ''}، ويمكنك المحاولة مرة أخرى.`;
    case 'cancelled': return 'لم يُحصَّل أي مبلغ، وعادت المواضع متاحة.';
    case 'expired': return 'لم يصلنا تأكيد دفع، وعادت المواضع متاحة. إن ظهر لك خصم من البنك فلا تدفع مرة أخرى؛ سيُسجَّل هنا عند وصول التأكيد.';
    case 'review': return 'وصل إشعار تحصيل يحتاج مراجعة قبل اعتماده، لاختلاف المبلغ أو لأن المواضع خُصصت لغيرك. لا تدفع مرة أخرى؛ ستعالج الجمعية المبلغ وتظهر النتيجة هنا.';
    case 'refunded': return 'سجّلت الجمعية استرداد المبلغ. تختلف مدة وصوله بحسب البنك.';
  }
}
function MiniTable({ line, paid }: { line: OrderLine; paid: boolean }) {
  const mine = new Set(line.seats);
  let others = paid ? line.funded - mine.size : line.funded;
  return (
    <figure className="mini">
      <div className="mini-cloth" aria-hidden="true">{Array.from({ length: line.capacity }, (_, i) => {
        const me = mine.has(i + 1), filled = me || (others > 0 && others-- > 0);
        return <span key={i} className={me ? 'is-mine' : filled ? 'is-full' : 'is-open'} style={{ '--delay': `${i * 45}ms` } as React.CSSProperties}>{filled && <Meal muted={!me} />}</span>;
      })}</div>
      <figcaption>السُّفرة {ar(line.tableNumber)}: {meals(mine.size)} منك{line.funded < line.capacity && paid ? `، و${remainingPhrase(line.capacity - line.funded)} لتكتمل` : ''}</figcaption>
    </figure>
  );
}
export function CopyButton({ label, text, className = 'btn btn-quiet', onDone }: { label: string; text: () => string | Promise<string>; className?: string; onDone?(): void }) {
  const [state, setState] = useState<'idle' | 'done' | 'manual'>('idle');
  const [value, setValue] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const run = async () => {
    const t = await text();
    try { await navigator.clipboard.writeText(t); setState('done'); setTimeout(() => setState('idle'), 2500); }
    catch { setValue(t); setState('manual'); requestAnimationFrame(() => input.current?.select()); }
    onDone?.();
  };
  return <><button type="button" className={className} onClick={() => run().catch(() => {})}>{state === 'done' ? 'نُسخ الرابط' : label}</button>
    {state === 'manual' && <input ref={input} className="copy-manual" readOnly value={value} aria-label="انسخ النص يدويًا" dir="auto" />}
    <span className="sr" role="status">{state === 'done' ? 'نُسخ الرابط' : ''}</span></>;
}
function ShareTable({ code, api, links, campaign }: { code: string; api: IftarApi; links: Links; campaign: string }) {
  const [t, setT] = useState<PublicTable | null>(null);
  useEffect(() => { api.table(code).then(setT).catch(() => {}); }, [api, code]);
  const shared = () => api.event('share', campaign, store.get<Utm>('utm', 'session') ?? {});
  if (!t) return null;
  if (t.complete) return <section className="card"><h2>اكتملت السُّفرة {ar(t.number)}</h2><p>اكتمل تمويلها بعد مساهمتك، والحمد لله.</p></section>;
  return (
    <section className="card share" aria-labelledby={`share-${code}`}>
      <h2 id={`share-${code}`}>أكملوها معنا</h2>
      <p>{remainingPhrase(t.remaining)} على السُّفرة {ar(t.number)}. أرسل رابطها إلى أسرتك، ولا يظهر فيه اسمك ولا مبلغك.</p>
      <div className="btn-row">
        <a className="btn btn-primary" href={links.whatsapp(code)} target="_blank" rel="noopener noreferrer" onClick={shared}>مشاركة عبر واتساب</a>
        <CopyButton label="نسخ رابط السُّفرة" onDone={shared} text={async () => `${shareText(await api.table(code))}\n${new URL(links.table(code), location.href).href}`} />
      </div>
    </section>
  );
}
export const shareText = (t: PublicTable) => t.complete
  ? `اكتمل تمويل سُفرة إفطار في ${t.city}، والحمد لله.`
  : `${remainingPhrase(t.remaining)} على سُفرة إفطار في ${t.city} وقت المشاركة. شاركونا إكمالها`;

'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { allocateFullTables, allocateMeals, budget, completeTable, freeSeats, isEmptyTable, remainingAfter, type Allocation, type Part } from '@/domain/allocate';
import { ar, fasting, formatDate, meals, mealsObj, parseCount, parseRiyals, remainingPhrase, sar } from '@/domain/arabic';
import type { Alternative, Availability, CampaignView, OrderView, PublicTable, Seat, TableView, Utm } from '@/domain/types';
import { cleanUtm } from '@/domain/utm';
import { ApiError, newKey, store, type IftarApi, type Links } from './api';
import { Mark } from './art';
import { PlaceSheet } from './PlaceSheet';
import { Sheet } from './Sheet';
import { Legend, Sufra } from './Sufra';

interface Props {
  campaign: CampaignView; availability: Availability | null; linked?: PublicTable | null; focusCode?: string | null;
  api: IftarApi; links: Links; embed?: boolean; checkout(url: string): void;
}
interface Proposal { parts: Part[]; count: number; reason: string }
interface Notice { text: string; tone: 'info' | 'warn'; alternative?: Alternative | null }
const SHARED_CLOTH = 20, SHARED_MAX_SHOWN = 60;
const seatIdsOf = (parts: Part[]) => parts.flatMap((p) => p.seatIds);

export function DonorApp({ campaign: initial, availability: initialAvail, linked, focusCode, api, links, embed, checkout }: Props) {
  const [campaign, setCampaign] = useState(initial);
  const [avail, setAvail] = useState(initialAvail);
  const shared = campaign.mode === 'shared';
  const [picked, setPicked] = useState<string[]>([]);
  const [sharedCount, setSharedCount] = useState(0);
  const [undo, setUndo] = useState<string[] | null>(null);
  const linkedTable = avail?.tables.find((t) => t.code === (linked?.code ?? focusCode));
  const [focusId, setFocusId] = useState(() => linkedTable?.id ?? defaultTable(initialAvail)?.id ?? '');
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [sheet, setSheet] = useState<'place' | 'review' | null>(null);
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(true);
  const [draft, setDraft] = useState<string | null>(null);
  const [money, setMoney] = useState('');
  const [resume, setResume] = useState<{ token: string; order: OrderView } | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const utm = useRef<Utm>({});
  const attempt = useRef<{ sig: string; key: string } | null>(null);
  const pickedRef = useRef(picked); pickedRef.current = picked;
  const countRef = useRef(0);

  // ---- مصدر الحالة الواحد: التوافر من الخادم + الاختيار المحلي. كل ما يلي مشتق منهما ----
  const tables: TableView[] = useMemo(() => {
    if (!shared) return avail?.tables ?? [];
    const shown = Math.min(SHARED_MAX_SHOWN, Math.max(SHARED_CLOTH, Math.ceil(sharedCount / SHARED_CLOTH) * SHARED_CLOTH));
    return [{ id: 'shared', code: '', number: 1, capacity: shown, closed: false, seats: Array.from({ length: shown }, (_, i) => ({ id: `m${i + 1}`, number: i + 1, state: 'available' as const })) }];
  }, [avail, shared, sharedCount]);
  const table = tables.find((t) => t.id === focusId) ?? tables[0];
  const selected = useMemo(() => new Set(shared ? Array.from({ length: sharedCount }, (_, i) => `m${i + 1}`) : picked), [picked, shared, sharedCount]);
  const count = shared ? sharedCount : picked.length;
  countRef.current = count;
  const unit = avail?.unitPriceHalalas ?? campaign.mealPriceHalalas;
  const total = count * unit;
  const open = shared ? !campaign.sharedGoal || campaign.sharedFunded < campaign.sharedGoal : !!avail?.open;
  const emptyTable = tables.filter(isEmptyTable).sort((a, b) => a.number - b.number)[0];
  const capacity = shared ? campaign.defaultCapacity : emptyTable?.capacity ?? campaign.defaultCapacity;
  const site = campaign.sites.find((s) => s.id === avail?.siteId), day = campaign.days.find((d) => d.id === avail?.dayId);
  const lines = tables.map((t) => ({ table: t, n: t.seats.filter((s) => selected.has(s.id)).length })).filter((l) => l.n);
  const mineHere = table ? table.seats.filter((s) => selected.has(s.id)).length : 0;
  const left = table ? remainingAfter(table, selected) : 0;
  const completion = table && !shared ? completeTable(table, selected) : null;
  const canComplete = open && !!completion && mineHere > 0 && completion.adds > 0;

  const choose = useCallback((ids: string[]) => {
    if (!countRef.current && ids.length) api.event('selection_start', campaign.slug, utm.current);
    setPicked(ids); setProposal(null); setDraft(null); setCheckoutUrl(null);
  }, [api, campaign.slug]);
  const chooseShared = (n: number) => {
    if (!sharedCount && n) api.event('selection_start', campaign.slug, utm.current);
    setSharedCount(n); setDraft(null); setNotice(null); setCheckoutUrl(null);
  };

  /** يحدّث التوافر ويُسقط من الاختيار ما لم يعد متاحًا، دون تعويض تلقائي. */
  const refresh = useCallback(async (siteDayId: string, opts: { quiet?: boolean; keep?: string[] } = {}) => {
    const a = await api.availability(siteDayId);
    const ok = new Set(a.open ? a.tables.flatMap((t) => freeSeats(t).map((s) => s.id)) : []);
    const before = opts.keep ?? pickedRef.current, kept = before.filter((id) => ok.has(id));
    setAvail(a);
    if (kept.length !== before.length) {
      setUndo(null);
      if (!opts.quiet) setNotice({ tone: 'warn', text: a.open
        ? `${meals(before.length - kept.length)} من اختيارك لم تعد متاحة. ${kept.length ? `أبقينا ${mealsObj(kept.length)}.` : 'اختر بديلًا من المواضع المتاحة.'}`
        : 'أُغلق استقبال التبرع لهذا اليوم. اختر يومًا آخر.' });
    }
    setPicked(kept);
    return a;
  }, [api]);

  // ---- البداية: مصدر الحملة، استعادة الاختيار، عملية لم تكتمل ----
  useEffect(() => {
    const fromUrl = cleanUtm(Object.fromEntries(new URLSearchParams(location.search)));
    utm.current = Object.keys(fromUrl).length ? fromUrl : store.get<Utm>('utm', 'session') ?? {};
    store.set('utm', utm.current, 'session');
    api.event('page_open', campaign.slug, utm.current);
    const token = store.get<string>('order');
    const saved = store.get<{ campaign: string; siteDayId?: string; seatIds: string[]; meals: number }>('selection');
    (async () => {
      if (token) {
        try {
          const o = await api.order(token);
          if (['held', 'pending_payment', 'failed'].includes(o.status)) setResume({ token, order: o }); else store.set('order', null);
        } catch { /* تُعاد المحاولة في الزيارة التالية */ }
      }
      if (saved?.campaign === campaign.slug && !linked && !focusCode) {
        if (shared) setSharedCount(Math.max(0, Math.min(saved.meals | 0, 400)));
        else if (saved.siteDayId && saved.seatIds.length) try {
          const a = await refresh(saved.siteDayId, { keep: saved.seatIds });
          const first = a.tables.find((t) => t.seats.some((s) => saved.seatIds.includes(s.id)));
          if (first) setFocusId(first.id);
        } catch { /* يبقى العرض الافتراضي */ }
      }
      setReady(true);
    })();
    setOnline(navigator.onLine);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (ready) store.set('selection', count ? { campaign: campaign.slug, siteDayId: avail?.siteDayId, seatIds: picked, meals: count } : null); }, [ready, picked, count, avail?.siteDayId, campaign.slug]);

  useEffect(() => {
    const sync = () => {
      if (document.hidden || !navigator.onLine) return;
      if (shared) api.campaign(campaign.slug).then(setCampaign).catch(() => {});
      else if (avail) refresh(avail.siteDayId).catch(() => {});
    };
    const up = () => { setOnline(true); setNotice(null); sync(); }, down = () => setOnline(false);
    const show = (e: PageTransitionEvent) => { if (e.persisted) { setBusy(false); setSheet(null); location.reload(); } };
    const timer = setInterval(sync, 25_000);
    addEventListener('online', up); addEventListener('offline', down); addEventListener('pageshow', show); document.addEventListener('visibilitychange', sync);
    return () => { clearInterval(timer); removeEventListener('online', up); removeEventListener('offline', down); removeEventListener('pageshow', show); document.removeEventListener('visibilitychange', sync); };
  }, [api, avail?.siteDayId, campaign.slug, refresh, shared]);

  // ---- الاختيار ----
  const nearestDay = (n: number): Alternative | null => {
    const sd = campaign.siteDays.filter((x) => x.open && x.id !== avail?.siteDayId && x.available >= n)
      .sort((a, b) => Number(b.siteId === avail?.siteId) - Number(a.siteId === avail?.siteId))[0];
    if (!sd) return null;
    const d = campaign.days.find((x) => x.id === sd.dayId)!;
    return { siteDayId: sd.id, siteName: campaign.sites.find((x) => x.id === sd.siteId)!.name, date: d.date, dayLabel: d.label, mealCount: n, unitPriceHalalas: sd.unitPriceHalalas, totalHalalas: n * sd.unitPriceHalalas };
  };
  const applyAllocation = (a: Allocation, n: number, ts: TableView[] = tables) => {
    setNotice(null);
    if (a.kind === 'insufficient') {
      setDraft(null);
      const alternative = nearestDay(n);
      return setNotice({ tone: 'warn', alternative, text: a.available ? `المتاح في هذا الموقع واليوم ${meals(a.available)} فقط.` : 'اكتملت سُفر هذا الموقع واليوم.' });
    }
    if (a.kind === 'split') return setProposal({ parts: a.parts, count: n, reason: a.reason === 'no_empty_table' ? 'لا توجد سُفرة خالية الآن. يمكن توزيع العدد هكذا:' : `${meals(n)} تتوزع على أكثر من سُفرة:` });
    const first = ts.find((t) => t.id === a.parts[0].tableId)!;
    setUndo(null); choose(seatIdsOf(a.parts));
    if (first.id !== table?.id) { setFocusId(first.id); setNotice({ tone: 'info', text: `اختيارك الآن في السُّفرة ${ar(first.number)}.` }); }
  };
  const setCount = (n: number) => {
    if (shared) {
      const max = campaign.sharedGoal ? campaign.sharedGoal - campaign.sharedFunded - campaign.sharedHeld : 400;
      if (n > Math.min(400, max)) { setDraft(null); return setNotice({ tone: 'warn', text: `أقصى عدد في العملية الواحدة ${meals(Math.min(400, max))}.` }); }
      return chooseShared(n);
    }
    if (n === 0) { setUndo(null); return choose([]); }
    applyAllocation(allocateMeals(tables, n, linked?.code ? linkedTable?.id : null), n);
  };
  const full = () => (shared ? setCount(campaign.defaultCapacity) : applyAllocation(allocateFullTables(tables, 1, capacity), capacity));
  const step = (d: 1 | -1) => {
    if (shared) return setCount(Math.max(0, count + d));
    setNotice(null);
    if (d < 0) { setUndo(null); return choose(picked.slice(0, -1)); }
    if (!count) return setCount(1);
    const here = [table, ...lines.map((l) => l.table)].flatMap(freeSeats).find((s) => !selected.has(s.id));
    if (here) { setUndo(null); choose([...picked, here.id]); } else setCount(count + 1);
  };
  const toggle = (s: Seat) => {
    setUndo(null); setNotice(null);
    if (shared) return chooseShared(selected.has(s.id) ? count - 1 : count + 1);
    choose(selected.has(s.id) ? picked.filter((id) => id !== s.id) : [...picked, s.id]);
  };
  const commitDraft = () => {
    if (draft === null) return;
    const n = parseCount(draft);
    if (draft.trim() === '') return setDraft(null);
    if (n === null) { setNotice({ tone: 'warn', text: 'اكتب عددًا صحيحًا من ١ فأكثر، دون كسور.' }); return setDraft(null); }
    if (n !== count) setCount(n); else setDraft(null);
  };
  const complete = () => { setUndo(picked); setNotice(null); choose([...new Set([...picked, ...completion!.seatIds])]); };
  const changeSiteDay = async (id: string, want = count) => {
    if (id === avail?.siteDayId) return;
    setBusy(true); setNotice(null); setProposal(null); setUndo(null);
    try {
      const a = await refresh(id, { quiet: true, keep: [] });
      setFocusId(defaultTable(a)?.id ?? '');
      if (want) applyAllocation(allocateMeals(a.tables, want), want, a.tables);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const takeAlternative = async (alt: Alternative) => {
    if (alt.siteDayId !== avail?.siteDayId) return changeSiteDay(alt.siteDayId, alt.mealCount);
    const a = await refresh(alt.siteDayId, { quiet: true });
    const taken = new Set(pickedRef.current);
    const ts = a.tables.map((t) => ({ ...t, seats: t.seats.filter((s) => !taken.has(s.id)) }));
    const r = allocateMeals(ts, alt.mealCount);
    if (r.kind === 'insufficient') return setNotice({ tone: 'warn', text: 'لم يعد هذا البديل متاحًا.' });
    setNotice(null); choose([...pickedRef.current, ...seatIdsOf(r.parts)]); setFocusId(r.parts[0].tableId);
  };
  const fail = (e: unknown) => setNotice({ tone: 'warn', text: e instanceof Error ? e.message : 'تعذر إتمام الطلب.' });

  // ---- الدفع ----
  const review = async () => {
    setBusy(true); setNotice(null);
    try {
      const q = await api.quote({ campaign: campaign.slug, ...(shared ? { meals: count } : { seatIds: picked }), expectedUnitPriceHalalas: unit });
      if (q.priceChanged) { await reprice(); setNotice({ tone: 'warn', text: `أصبح سعر الوجبة ${sar(q.unitPriceHalalas)}. راجع الإجمالي الجديد ثم تابع.` }); return; }
      if (q.unavailableSeatIds.length) { await refresh(avail!.siteDayId); return; }
      setSheet('review');
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const reprice = async () => { if (shared) setCampaign(await api.campaign(campaign.slug)); else await refresh(avail!.siteDayId, { quiet: true }); };
  const confirm = async () => {
    if (busy) return;
    setBusy(true);
    const sig = JSON.stringify([campaign.slug, unit, count, [...picked].sort()]);
    if (attempt.current?.sig !== sig) attempt.current = { sig, key: newKey() };
    try {
      const h = await api.hold({ campaign: campaign.slug, ...(shared ? { meals: count } : { seatIds: picked }), expectedUnitPriceHalalas: unit, idempotencyKey: attempt.current.key, utm: utm.current });
      store.set('order', h.token);
      api.event('checkout_start', campaign.slug, utm.current);
      const p = await api.pay(h.token);
      store.set('selection', null);
      setCheckoutUrl(p.checkoutUrl);
      checkout(p.checkoutUrl);
      if (embed) setBusy(false);
    } catch (e) {
      setBusy(false); setSheet(null);
      if (!(e instanceof ApiError)) return fail(e);
      const { code, message, alternative } = e.info;
      if (code === 'hold_expired') attempt.current = null;
      if (code === 'price_changed') { await reprice().catch(() => {}); return setNotice({ tone: 'warn', text: message }); }
      if (code === 'seats_unavailable' || code === 'closed') {
        await refresh(avail!.siteDayId, { quiet: true }).catch(() => {});
        return setNotice({ tone: 'warn', text: `${message}${pickedRef.current.length ? ` بقي في اختيارك ${meals(pickedRef.current.length)}.` : ''}`, alternative });
      }
      setNotice({ tone: 'warn', text: message });
    }
  };

  const b = parseRiyals(money);
  const suggestion = b ? budget(b, unit) : null;
  const live = !count ? '' : `اختيارك ${meals(count)}، الإجمالي ${sar(total)}`;
  const fundedHere = table?.seats.filter((s) => s.state === 'funded').length ?? 0;
  const quick = [1, 5, 10].map((n) => ({ n, label: n === 1 ? 'صائم واحد' : meals(n), go: () => { setUndo(null); setCount(n); } }));

  return (
    <div className={`app${embed ? ' is-embed' : ''}`}>
      <a className="skip" href="#choose">تخطَّ إلى الاختيار</a>
      {!embed && <Header campaign={campaign} links={links} />}
      {campaign.isDemo && <aside className="demo-strip" aria-label="تنبيه">تجربة توضيحية، لن يُخصم أي مبلغ</aside>}
      <main className="stage">
        <section className="controls" id="choose" aria-labelledby="ask">
          {linked && <LinkedNote t={linked} current={linkedTable} onOther={() => { const o = defaultTable(avail); if (o) { setFocusId(o.id); document.querySelector('.mat')?.scrollIntoView({ behavior: 'smooth' }); } }} hasOther={!!defaultTable(avail) && defaultTable(avail)!.id !== linkedTable?.id} />}
          <h1 id="ask">كم صائمًا تحب أن تُفطّر؟</h1>
          <p className="lede">الوجبة بـ{sar(unit)}، والسُّفرة تكفي {fasting(capacity)}</p>

          {resume && <div className="notice is-info"><p>لديك عملية لم تكتمل: {meals(resume.order.mealCount)} بـ{sar(resume.order.totalHalalas)}.</p>
            <a className="btn btn-quiet" href={links.order(resume.token)}>متابعة العملية</a></div>}
          {!online && <div className="notice is-warn" role="status"><p>لا يوجد اتصال. اختيارك محفوظ على جهازك، وسنتحقق من توفره عند عودة الاتصال.</p></div>}

          <fieldset className="quick" disabled={!open || busy}>
            <legend>اختيار سريع</legend>
            {quick.map((q) => <button key={q.n} type="button" className="quick-btn" aria-pressed={count === q.n} onClick={q.go}><b>{q.label}</b><span>{sar(q.n * unit)}</span></button>)}
            <button type="button" className="quick-btn" aria-pressed={count === capacity && lines.length === 1} onClick={full}><b>سُفرة كاملة</b><span>{sar(capacity * unit)}</span></button>
          </fieldset>

          <div className="count-row">
            <div className="stepper" role="group" aria-label="عدد الوجبات">
              <button type="button" onClick={() => step(1)} disabled={!open || busy} aria-label="زيادة وجبة">+</button>
              <input inputMode="numeric" aria-label="عدد الوجبات" value={draft ?? ar(count)} disabled={!open || busy} onFocus={(e) => { setDraft(count ? ar(count) : ''); const t = e.currentTarget; requestAnimationFrame(() => { if (document.activeElement === t) t.select(); }); }}
                onChange={(e) => setDraft(ar(e.target.value))} onBlur={commitDraft} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
              <button type="button" onClick={() => step(-1)} disabled={!count || busy} aria-label="إنقاص وجبة">−</button>
            </div>
            <details className="budget"><summary>حسب ميزانيتي</summary>
              <div className="budget-body">
                <label htmlFor="budget">المبلغ بالريال</label>
                <input id="budget" inputMode="decimal" value={money} placeholder="١٠٠" onChange={(e) => setMoney(ar(e.target.value))} />
                {money && !suggestion && <p>اكتب مبلغًا صحيحًا أكبر من صفر.</p>}
                {suggestion && (suggestion.meals ? <><p>{meals(suggestion.meals)} بـ{sar(suggestion.total)}.{suggestion.leftover > 0 && ` الباقي ${sar(suggestion.leftover)} لن يُخصم.`}</p>
                  <button type="button" className="btn btn-quiet" onClick={() => setCount(suggestion.meals)}>اختر {mealsObj(suggestion.meals)}</button></>
                  : <p>سعر الوجبة الواحدة {sar(unit)}.</p>)}
              </div></details>
          </div>

          {proposal && <div className="notice is-info proposal" role="group" aria-label="اقتراح توزيع">
            <p>{proposal.reason}</p>
            <ul>{proposal.parts.map((p) => <li key={p.tableId}><span>السُّفرة {ar(p.tableNumber)}</span><span>{meals(p.seatIds.length)}{p.completes ? '، تكتمل' : ''}</span></li>)}</ul>
            <p><b>الإجمالي {sar(proposal.count * unit)}</b></p>
            <div className="btn-row"><button type="button" className="btn btn-primary" onClick={() => { const p = proposal; setUndo(null); choose(seatIdsOf(p.parts)); setFocusId(p.parts[0].tableId); }}>أوافق على التوزيع</button>
              <button type="button" className="btn btn-quiet" onClick={() => { setProposal(null); setDraft(null); }}>إلغاء</button></div></div>}
          {notice && <div className={`notice is-${notice.tone}`} role="status"><p>{notice.text}</p>
            {notice.alternative && <button type="button" className="btn btn-quiet" onClick={() => takeAlternative(notice.alternative!).catch(fail)}>
              {`${meals(notice.alternative.mealCount)} في ${notice.alternative.siteName}، ${notice.alternative.dayLabel}، بـ${sar(notice.alternative.totalHalalas)}`}</button>}</div>}

          {!shared && site && day && <div className="place">
            <div><b>{site.name}، {site.district}، {site.city}</b><span>{day.label}، {formatDate(day.date)}</span></div>
            <button type="button" className="btn btn-quiet" onClick={() => setSheet('place')}>تغيير</button></div>}
          {shared && <p className="hint">تُجمع التبرعات لوجبات الحملة كلها، وتوزعها الجمعية بحسب الحاجة.</p>}
          {!open && <div className="notice is-warn"><p>{shared ? 'اكتمل هدف الحملة. جزاكم الله خيرًا.' : 'أُغلق استقبال التبرع لهذا الموقع واليوم.'}</p>{!shared && <button type="button" className="btn btn-quiet" onClick={() => setSheet('place')}>اختر يومًا آخر</button>}</div>}
        </section>

        <section className="mat" aria-labelledby="sufra-title">
          <div className="mat-head">
            {table && <div><h2 id="sufra-title">{shared ? campaign.productName : `السُّفرة ${ar(table.number)}`}</h2>
              <p>{shared ? 'رسم توضيحي لمساهمتك في إجمالي وجبات الحملة' : table.closed ? 'هذه السُّفرة مغلقة' : fundedHere === table.capacity ? 'اكتمل تمويلها' : `مُوّلت ${ar(fundedHere)} من ${ar(table.capacity)} وجبة`}</p></div>}
            {!shared && <button type="button" className="btn btn-onmat" onClick={() => setSheet('place')}>استكشف موقع الإفطار</button>}
          </div>
          {lines.length > 1 && <div className="tabs" role="group" aria-label="سُفر اختيارك">{lines.map((l) => <button key={l.table.id} type="button" aria-pressed={l.table.id === table?.id} onClick={() => setFocusId(l.table.id)}>السُّفرة {ar(l.table.number)}<small>{meals(l.n)}</small></button>)}</div>}
          {table && <Sufra key={table.id} title={shared ? 'رسم توضيحي لوجباتك' : `السُّفرة ${ar(table.number)}`} seats={table.seats} selected={selected} unitPriceHalalas={unit} disabled={!open || table.closed || busy} noun={shared ? 'الوجبة' : 'الموضع'} onToggle={toggle} />}
          {shared && count > SHARED_MAX_SHOWN && <p className="mat-note">يعرض الرسم أول {ar(SHARED_MAX_SHOWN)} وجبة من {ar(count)}.</p>}
          {!shared && <Legend />}
          {shared && campaign.sharedGoal > 0 && <p className="mat-note">مُوّلت {ar(campaign.sharedFunded)} من {ar(campaign.sharedGoal)} وجبة في الحملة حتى الآن.</p>}
          <p className="mat-note">{shared ? 'العدد في الأعلى لا يشمل اختيارك قبل الدفع.' : 'كل موضع يمثّل وجبة تموّلها، وليس مقعدًا محجوزًا لشخص بعينه.'}</p>
        </section>

        <aside className={`summary${count ? ' has-count' : ''}`} aria-label="ملخص اختيارك">
          {!shared && count > 0 && table && mineHere > 0 && <div className="offer">
            <p>{left > 0 ? `${remainingPhrase(left)} لتكتمل السُّفرة بعد مساهمتك` : 'بمساهمتك يكتمل تمويل هذه السُّفرة'}{left > 0 && completion!.othersHeld > 0 && `، منها ${ar(completion!.othersHeld)} قيد الدفع لدى غيرك`}</p>
            {canComplete && <button type="button" className="btn btn-copper" onClick={complete} disabled={busy}>
              {completion!.othersHeld ? `أضف المتاح كله بـ${sar((count + completion!.adds) * unit)} إجمالًا` : `أكمل السُّفرة بـ${sar((count + completion!.adds) * unit)} إجمالًا`}</button>}
            {undo && <button type="button" className="btn btn-quiet" onClick={() => { const u = undo; setUndo(null); choose(u); }}>تراجع إلى {mealsObj(undo.length)}</button>}
          </div>}
          {lines.length > 1 && <ul className="split">{lines.map((l) => <li key={l.table.id}><span>السُّفرة {ar(l.table.number)}</span><span>{meals(l.n)}</span></li>)}</ul>}
          <div className="pay-row">
            <p className="equation">{count ? <><span>{meals(count)} × {sar(unit)}</span> <span>= {sar(total)}</span></> : 'لم تختر وجبات بعد'}</p>
            <button type="button" className="btn btn-primary btn-pay" disabled={!count || !open || busy || !online || !campaign.live} onClick={review}>
              {count ? `متابعة الدفع بـ${sar(total)}` : 'متابعة الدفع'}</button>
          </div>
          {!campaign.live && <p className="hint">لم يُفتح باب التبرع لهذه الحملة بعد.</p>}
        </aside>
      </main>
      <p className="sr" role="status" aria-live="polite">{live}</p>

      {sheet === 'place' && avail && <PlaceSheet campaign={campaign} avail={avail} focusId={table?.id ?? ''} busy={busy} inline={embed} onClose={() => setSheet(null)}
        onSiteDay={(id) => changeSiteDay(id)} onTable={(id) => { setFocusId(id); setNotice(null); setSheet(null); }} />}
      {sheet === 'review' && <Sheet title="راجع مساهمتك" onClose={() => !busy && setSheet(null)} inline={embed}>
        <dl className="facts">
          {!shared && site && day && <><div><dt>اليوم</dt><dd>{day.label}، {formatDate(day.date)}</dd></div><div><dt>الموقع</dt><dd>{site.name}، {site.district}، {site.city}</dd></div></>}
          {shared ? <div><dt>المساهمة</dt><dd>وجبات الحملة عمومًا، دون تخصيص موقع أو يوم</dd></div>
            : lines.map((l) => <div key={l.table.id}><dt>السُّفرة {ar(l.table.number)}</dt><dd>{meals(l.n)}{remainingAfter(l.table, selected) === 0 && '، ويكتمل تمويلها'}</dd></div>)}
          <div><dt>الوجبات</dt><dd>{meals(count)} × {sar(unit)}</dd></div>
          <div className="facts-total"><dt>الإجمالي</dt><dd>{sar(total)}</dd></div>
        </dl>
        <p className="hint">{shared ? '' : `نحجز اختيارك ${ar(campaign.holdMinutes)} دقائق من لحظة المتابعة. `}{campaign.isDemo ? 'هذه تجربة: لا نطلب بياناتك ولا يُخصم أي مبلغ.' : 'تُدخل بيانات الدفع في صفحة مزود الدفع، ولا تُحفظ لدينا.'}</p>
        <div className="btn-row"><button type="button" className="btn btn-primary" onClick={confirm} disabled={busy}>{busy ? 'لحظة…' : campaign.isDemo ? `محاكاة الدفع بـ${sar(total)}` : `ادفع ${sar(total)}`}</button>
          <button type="button" className="btn btn-quiet" onClick={() => setSheet(null)} disabled={busy}>تعديل</button></div>
        {checkoutUrl && <p className="hint">لم تُفتح صفحة الدفع؟ <a href={checkoutUrl} target="_top">افتحها من هنا</a></p>}
      </Sheet>}
    </div>
  );
}

function defaultTable(a: Availability | null): TableView | undefined {
  const usable = (a?.tables ?? []).filter((t) => freeSeats(t).length);
  return usable.sort((x, y) => freeSeats(x).length - freeSeats(y).length || x.number - y.number)[0] ?? a?.tables[0];
}
export function Header({ campaign, links }: { campaign: Pick<CampaignView, 'orgName' | 'campaignName' | 'logoUrl' | 'slug'>; links: Links }) {
  return (
    <header className="top"><a className="brand" href={links.home(campaign.slug)}>
      {campaign.logoUrl ? <img src={campaign.logoUrl} alt="" className="logo" /> : <Mark />}
      <span><b>{campaign.orgName}</b> {campaign.campaignName}</span></a>
      <a className="about-link" href={links.about}>عن المشروع</a></header>
  );
}
function LinkedNote({ t, current, onOther, hasOther }: { t: PublicTable; current?: TableView; onOther(): void; hasOther: boolean }) {
  const funded = current ? current.seats.filter((s) => s.state === 'funded').length : t.funded, cap = current?.capacity ?? t.capacity;
  if (funded < cap) return <p className="linked">وصلتك هذه السُّفرة من رابط مشاركة. {remainingPhrase(cap - funded)}.</p>;
  return <div className="linked is-complete"><p><b>اكتمل تمويل هذه السُّفرة، والحمد لله.</b> جزى الله خيرًا كل من شارك فيها.</p>
    {hasOther && <button type="button" className="btn btn-quiet" onClick={onOther}>شاهد سُفرة أخرى</button>}</div>;
}

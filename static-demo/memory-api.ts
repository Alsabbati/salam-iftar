import type { Availability, CampaignView, OrderView, PublicTable, SeatState } from '../src/domain/types';
import { ApiError, newKey, type IftarApi } from '../src/ui/api';

/** نسخة عرض في الذاكرة: العقد نفسه الذي يقدمه الخادم، دون شبكة أو قاعدة بيانات. */
const PRICE = 1500, FREE = [3, 8, 12, 13, 18];
const ORDER = [...Array.from({ length: 20 }, (_, i) => ((i * 7) % 20) + 1).filter((n) => !FREE.includes(n)), ...FREE];
const P: [number, number][][] = [[[15, 0], [0, 0], [20, 0], [8, 2], [4, 0], [12, 0]], [[5, 0], [20, 0], [0, 0], [0, 0], [4, 0], [18, 0]], [[0, 0], [0, 0], [0, 0], [10, 0], [0, 0], [0, 0]], [[20, 0], [20, 0], [19, 0], [20, 0], [0, 0], [20, 0]]];
interface S { id: string; n: number; state: SeatState; by?: string }
interface T { id: string; n: number; closed: boolean; sd: string; seats: S[] }
interface O { token: string; view: OrderView; seats: S[]; sd?: string; pays: { ref: string; open: boolean }[] }
const fail = (code: string, message: string, extra = {}) => { throw new ApiError({ code, message, ...extra }, 409); };
const wait = <V,>(v: V) => new Promise<V>((r) => setTimeout(() => r(structuredClone(v)), 120));

export function memoryApi(base: string): IftarApi {
  const sites = ['أ', 'ب'].map((l, i) => ({ id: `s${i}`, slug: `sinaiyah-${'ab'[i]}`, name: `الموقع ${l}`, district: 'الصناعية الثانية', city: 'الدمام', closed: false, photoUrl: null }));
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
  const days = [0, 1, 2, 3].map((d) => ({ id: `d${d}`, date: new Date(Date.parse(today + 'T00:00:00Z') + d * 864e5).toISOString().slice(0, 10), label: `اليوم التجريبي ${'١٢٣٤'[d]}` }));
  const tables: T[] = [], orders = new Map<string, O>(); let shared = 424;
  const sds = days.flatMap((d, di) => sites.map((s, si) => {
    const id = `${d.id}${s.id}`;
    (di === 0 ? P[3] : P[(di - 1 + si) % 3]).forEach(([f, h], ti) => tables.push({ id: `${id}t${ti + 1}`, n: ti + 1, closed: ti === 4, sd: id,
      seats: Array.from({ length: 20 }, (_, i) => { const k = ORDER.indexOf(i + 1); return { id: `${id}t${ti + 1}n${i + 1}`, n: i + 1, state: k < f ? 'funded' : k < f + h ? 'held' : 'available' }; }) }));
    return { id, siteId: s.id, dayId: d.id, open: di > 0, closesAt: di ? `${d.date}T11:00:00.000Z` : new Date(Date.now() - 36e5).toISOString(), unitPriceHalalas: PRICE };
  }));
  const expire = () => { for (const o of orders.values()) if (['held', 'pending_payment', 'failed'].includes(o.view.status) && Date.parse(o.view.holdExpiresAt!) < Date.now()) { o.view.status = 'expired'; release(o); } };
  const release = (o: O) => o.seats.forEach((s) => { if (s.by === o.token && s.state === 'held') { s.state = 'available'; delete s.by; } });
  const free = (sd: string) => tables.filter((t) => t.sd === sd && !t.closed).flatMap((t) => t.seats).filter((s) => s.state === 'available').length;
  const campaign = (slug = 'salam'): CampaignView => { expire(); const sh = slug === 'salam-shared'; return {
    slug, orgName: 'جمعية سلام', campaignName: 'إفطار رمضان', productName: 'سُفرة سلام', logoUrl: null, mode: sh ? 'shared' : 'direct', currency: 'SAR', mealPriceHalalas: PRICE, defaultCapacity: 20,
    isDemo: true, live: true, notLiveReasons: [], holdMinutes: 10, sharedGoal: sh ? 2000 : 0, sharedFunded: sh ? shared : 0, sharedHeld: 0, license: null, contact: null, privacyUrl: null, refundUrl: null,
    sites: sh ? [] : sites, days: sh ? [] : days, siteDays: sh ? [] : sds.map((s) => ({ ...s, available: free(s.id) })) }; };
  const avail = (id: string): Availability => { expire(); const s = sds.find((x) => x.id === id)!; return { siteDayId: id, siteId: s.siteId, dayId: s.dayId, open: s.open, closesAt: s.closesAt, unitPriceHalalas: PRICE, asOf: new Date().toISOString(),
    tables: tables.filter((t) => t.sd === id).map((t) => ({ id: t.id, code: t.id, number: t.n, capacity: 20, closed: t.closed, seats: t.seats.map((x) => ({ id: x.id, number: x.n, state: x.state })) })) }; };
  const table = (code: string): PublicTable => { const t = tables.find((x) => x.id === code)!, sd = sds.find((x) => x.id === t.sd)!, site = sites.find((x) => x.id === sd.siteId)!, day = days.find((x) => x.id === sd.dayId)!;
    const funded = t.seats.filter((s) => s.state === 'funded').length, held = t.seats.filter((s) => s.state === 'held').length;
    return { code, number: t.n, capacity: 20, funded, held, remaining: 20 - funded, siteDayId: sd.id, siteName: site.name, city: site.city, siteSlug: site.slug, date: day.date, dayLabel: day.label, complete: funded === 20, open: sd.open, campaignSlug: 'salam', unitPriceHalalas: PRICE }; };
  const view = (o: O): OrderView => { expire(); const ts = tables.filter((t) => t.seats.some((s) => o.seats.includes(s)));
    const p = o.pays.at(-1);
    return { ...o.view, lines: ts.map((t) => ({ tableNumber: t.n, tableCode: t.id, seats: t.seats.filter((s) => o.seats.includes(s)).map((s) => s.n), capacity: 20, funded: t.seats.filter((s) => s.state === 'funded').length })),
      canRetry: ['held', 'failed'].includes(o.view.status), checkoutUrl: o.view.status === 'pending_payment' && p?.open ? `${base}/mock-pay/${p.ref}` : null }; };
  const get = (t: string) => orders.get(t) ?? fail('order_not_found', 'لم نجد عملية بهذا الرابط.') as never;
  const byRef = (ref: string) => [...orders.values()].find((o) => o.pays.some((p) => p.ref === ref))!;
  const capture = (o: O) => { if (o.view.status === 'paid') return; o.view.status = 'paid'; o.view.paidAt = new Date().toISOString(); o.view.holdExpiresAt = null; o.seats.forEach((s) => { s.state = 'funded'; }); if (o.view.mode === 'shared') shared += o.view.mealCount; };
  const guard = <A extends unknown[], R>(f: (...a: A) => R) => async (...a: A) => wait(f(...a));

  return {
    campaign: guard(campaign), availability: guard(avail), table: guard(table),
    quote: guard((b) => { const n = b.meals ?? b.seatIds!.length; return { mealCount: n, unitPriceHalalas: PRICE, totalHalalas: n * PRICE, currency: 'SAR', priceChanged: false, tables: [], unavailableSeatIds: (b.seatIds ?? []).filter((id) => tables.flatMap((t) => t.seats).find((s) => s.id === id)?.state !== 'available') }; }),
    hold: guard((b) => {
      const token = newKey(), seats = (b.seatIds ?? []).map((id) => tables.flatMap((t) => t.seats).find((s) => s.id === id)!);
      if (seats.some((s) => s.state !== 'available')) fail('seats_unavailable', 'سبقك متبرع آخر إلى بعض المواضع. لم يُخصم منك شيء.');
      seats.forEach((s) => { s.state = 'held'; s.by = token; });
      const sd = sds.find((x) => seats[0]?.id.startsWith(x.id + 't')), site = sites.find((x) => x.id === sd?.siteId), day = days.find((x) => x.id === sd?.dayId), n = b.meals ?? seats.length;
      const o: O = { token, seats, sd: sd?.id, pays: [], view: { ref: 'SL-' + token.slice(0, 8).toUpperCase(), status: 'held', mode: sd ? 'direct' : 'shared', isDemo: true, campaignSlug: b.campaign ?? 'salam', orgName: 'جمعية سلام', campaignName: 'إفطار رمضان', logoUrl: null,
        mealCount: n, unitPriceHalalas: PRICE, totalHalalas: n * PRICE, currency: 'SAR', holdExpiresAt: new Date(Date.now() + 6e5).toISOString(), createdAt: new Date().toISOString(), paidAt: null, siteName: site?.name ?? null, city: site?.city ?? null, date: day?.date ?? null, dayLabel: day?.label ?? null, lines: [], field: [], checkoutUrl: null, canRetry: false, officialReceiptUrl: null } };
      orders.set(token, o);
      return { token, followUrl: `${base}/o/${token}`, order: view(o) };
    }),
    pay: guard((t) => { const o = get(t); expire(); if (o.view.status === 'expired') fail('hold_expired', 'انتهت مدة الحجز. راجع اختيارك وابدأ من جديد.');
      let p = o.pays.find((x) => x.open); if (!p) o.pays.push((p = { ref: 'mock_' + newKey(), open: true })); o.view.status = 'pending_payment'; return { checkoutUrl: `${base}/mock-pay/${p.ref}`, order: view(o) }; }),
    order: guard((t) => view(get(t))),
    cancel: guard((t) => { const o = get(t); release(o); o.view.status = 'cancelled'; return view(o); }),
    event: () => {},
    mockInfo: guard((ref) => { const o = byRef(ref); return { orderRef: o.view.ref, amountHalalas: o.view.totalHalalas, meals: o.view.mealCount, open: o.pays.find((p) => p.ref === ref)!.open, returnUrl: `${base}/o/${o.token}` }; }),
    mockRun: guard((ref, s) => { const o = byRef(ref), p = o.pays.find((x) => x.ref === ref)!;
      if (p.open) { if (s !== 'silent') p.open = false;
        if (s === 'success' || s === 'duplicate') capture(o);
        if (s === 'delay') setTimeout(() => capture(o), 8000);
        if (s === 'fail') o.view.status = 'failed';
        if (s === 'cancel') { release(o); o.view.status = 'cancelled'; }
        if (s === 'mismatch') { release(o); o.view.status = 'review'; }
        if (s === 'late') { o.seats.forEach((x) => { x.state = 'funded'; x.by = 'other'; }); o.view.status = 'review'; } }
      return { returnUrl: `${base}/o/${o.token}` }; }),
  };
}

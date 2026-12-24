import type { TableView } from './types';

/** منطق تخصيص الوجبات: دوال خالصة لا تعرف شيئًا عن الدفع أو قاعدة البيانات. */
export interface Part { tableId: string; tableNumber: number; seatIds: string[]; completes: boolean; fromEmpty: boolean }
export type Allocation =
  | { kind: 'ok'; parts: Part[] }
  | { kind: 'split'; parts: Part[]; reason: 'no_empty_table' | 'too_many_for_one' }
  | { kind: 'insufficient'; available: number };

export const freeSeats = (t: TableView) =>
  t.closed ? [] : t.seats.filter((s) => s.state === 'available').sort((a, b) => a.number - b.number);
export const heldByOthers = (t: TableView) => t.seats.filter((s) => s.state === 'held').length;
export const isEmptyTable = (t: TableView) =>
  !t.closed && t.seats.length > 0 && t.seats.every((s) => s.state === 'available');
export const totalAvailable = (ts: TableView[]) => ts.reduce((n, t) => n + freeSeats(t).length, 0);

function take(t: TableView, n: number): Part {
  const free = freeSeats(t);
  return {
    tableId: t.id, tableNumber: t.number, seatIds: free.slice(0, n).map((s) => s.id),
    completes: n === free.length && heldByOthers(t) === 0, fromEmpty: isEmptyTable(t),
  };
}

/** أقرب سُفرة للاكتمال تتسع للعدد كاملًا. */
function bestFit(ts: TableView[], n: number, preferred?: string | null): TableView | undefined {
  const fits = ts.filter((t) => freeSeats(t).length >= n);
  return (
    fits.find((t) => t.id === preferred) ??
    fits.sort((a, b) => freeSeats(a).length - freeSeats(b).length || a.number - b.number)[0]
  );
}

export function allocateMeals(ts: TableView[], count: number, preferred?: string | null): Allocation {
  const available = totalAvailable(ts);
  if (!Number.isInteger(count) || count < 1 || count > available) return { kind: 'insufficient', available };
  const one = bestFit(ts, count, preferred);
  if (one) return { kind: 'ok', parts: [take(one, count)] };

  // أقل عدد ممكن من السُّفر: املأ الأوسع أولًا، ثم ضع الباقي في أقرب سُفرة للاكتمال.
  const parts: Part[] = [];
  let left = count;
  let pool = [...ts];
  while (left > 0) {
    const fit = bestFit(pool, left);
    const t = fit ?? [...pool].sort((a, b) => freeSeats(b).length - freeSeats(a).length || a.number - b.number)[0];
    const n = Math.min(left, freeSeats(t).length);
    parts.push(take(t, n));
    left -= n;
    pool = pool.filter((x) => x.id !== t.id);
  }
  parts.sort((a, b) => a.tableNumber - b.tableNumber);
  return { kind: 'split', parts, reason: 'too_many_for_one' };
}

/** «سُفرة كاملة»: سُفر خالية بكل مواضعها، وإلا اقتراح توزيع يحتاج موافقة. */
export function allocateFullTables(ts: TableView[], tableCount: number, capacity: number): Allocation {
  const empty = ts.filter(isEmptyTable).sort((a, b) => a.number - b.number);
  if (empty.length >= tableCount) {
    return { kind: 'ok', parts: empty.slice(0, tableCount).map((t) => take(t, t.seats.length)) };
  }
  const r = allocateMeals(ts, tableCount * capacity);
  if (r.kind === 'insufficient') return r;
  return { kind: 'split', parts: r.parts, reason: 'no_empty_table' };
}

export function completeTable(t: TableView, selected: ReadonlySet<string>) {
  const free = freeSeats(t).map((s) => s.id);
  const mine = free.filter((id) => selected.has(id)).length;
  return { seatIds: free, adds: free.length - mine, othersHeld: heldByOthers(t) };
}

/** المتبقي بعد مساهمتك = غير المموّل ناقص اختيارك (يشمل المعلّق لغيرك). */
export function remainingAfter(t: TableView, selected: ReadonlySet<string>): number {
  return t.seats.filter((s) => s.state !== 'funded' && !selected.has(s.id)).length;
}

export function budget(budgetHalalas: number, unitHalalas: number) {
  const n = Math.floor(budgetHalalas / unitHalalas);
  return { meals: n, total: n * unitHalalas, leftover: budgetHalalas - n * unitHalalas };
}

/** تقسيم المواضع إلى مفارش مرقمة عند كثرتها، حتى لا تصغر الأزرار. */
export function groupSeats<T>(seats: T[], maxPerCloth = 24): T[][] {
  const groups = Math.max(1, Math.ceil(seats.length / maxPerCloth));
  const size = Math.ceil(seats.length / groups);
  return Array.from({ length: groups }, (_, i) => seats.slice(i * size, (i + 1) * size));
}

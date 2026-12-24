import { describe, expect, it } from 'vitest';
import { allocateFullTables, allocateMeals, budget, completeTable, groupSeats, remainingAfter } from '@/domain/allocate';
import { meals, parseCount, parseRiyals, remainingPhrase, sar } from '@/domain/arabic';
import type { SeatState, TableView } from '@/domain/types';
import { cleanUtm } from '@/domain/utm';

const table = (number: number, funded: number, held = 0, capacity = 20, closed = false): TableView => ({
  id: `t${number}`, code: `c${number}`, number, capacity, closed,
  seats: Array.from({ length: capacity }, (_, i) => ({ id: `t${number}s${i + 1}`, number: i + 1,
    state: (i < funded ? 'funded' : i < funded + held ? 'held' : 'available') as SeatState })),
});
const count = (a: ReturnType<typeof allocateMeals>) => (a.kind === 'insufficient' ? 0 : a.parts.reduce((n, p) => n + p.seatIds.length, 0));

describe('تخصيص الوجبات', () => {
  const ts = [table(1, 15), table(2, 0), table(3, 20), table(4, 8, 2), table(5, 0, 0, 20, true), table(6, 12)];
  it('يفضّل السُّفرة الأقرب للاكتمال التي تتسع للعدد', () => {
    for (const [n, t] of [[1, 1], [5, 1], [6, 6], [10, 4], [11, 2]]) {
      const a = allocateMeals(ts, n);
      expect(a).toMatchObject({ kind: 'ok', parts: [{ tableNumber: t }] });
      expect(count(a)).toBe(n);
    }
  });
  it('السُّفرة المرتبطة برابط لها الأولوية إن اتسعت', () => {
    expect(allocateMeals(ts, 3, 't6')).toMatchObject({ parts: [{ tableNumber: 6 }] });
    expect(allocateMeals(ts, 9, 't6')).toMatchObject({ parts: [{ tableNumber: 4 }] });
  });
  it('سُفرة كاملة تختار الخالية بكل مواضعها', () => {
    expect(allocateFullTables(ts, 1, 20)).toMatchObject({ kind: 'ok', parts: [{ tableNumber: 2, completes: true }] });
  });
  it('عند انعدام السُّفر الفارغة يقترح توزيعًا يحتاج موافقة', () => {
    const a = allocateFullTables([table(1, 15), table(4, 8), table(6, 12)], 1, 20);
    expect(a).toMatchObject({ kind: 'split', reason: 'no_empty_table' });
    expect(count(a)).toBe(20);
  });
  it('العدد الأكبر من سُفرة يعود توزيعًا بلا تكرار مواضع', () => {
    const a = allocateMeals(ts, 25);
    expect(a.kind).toBe('split');
    if (a.kind === 'split') expect(new Set(a.parts.flatMap((p) => p.seatIds)).size).toBe(25);
  });
  it('لا يختار من سُفرة مغلقة، ويرفض ما يفوق المتاح والقيم غير الصالحة', () => {
    expect(allocateMeals(ts, 44)).toEqual({ kind: 'insufficient', available: 43 });
    for (const bad of [0, -1, 1.5, NaN]) expect(allocateMeals(ts, bad).kind).toBe('insufficient');
  });
  it('لا يَعِد بالاكتمال مع وجود حجز معلق لغيرك', () => {
    const a = allocateMeals([table(1, 15, 2)], 3);
    expect(a).toMatchObject({ parts: [{ completes: false }] });
    expect(completeTable(table(1, 15, 2), new Set())).toMatchObject({ adds: 3, othersHeld: 2 });
  });
  it('المتبقي بعد مساهمتك', () => {
    expect(remainingAfter(table(1, 15), new Set(['t1s16', 't1s17']))).toBe(3);
  });
  it('تقسيم المواضع الكثيرة إلى مفارش متوازنة', () => {
    expect(groupSeats(Array(24).fill(0)).map((g) => g.length)).toEqual([24]);
    expect(groupSeats(Array(60).fill(0)).map((g) => g.length)).toEqual([20, 20, 20]);
  });
});
describe('المبالغ والصياغة', () => {
  it('الميزانية لا تُرفع تلقائيًا', () => {
    expect(budget(10000, 1500)).toEqual({ meals: 6, total: 9000, leftover: 1000 });
    expect(budget(1000, 1500).meals).toBe(0);
  });
  it('تمييز العدد', () => {
    expect([1500, 7500, 15000, 30000, 28800, 600, 1250].map(sar)).toEqual(['١٥ ريالًا', '٧٥ ريالًا', '١٥٠ ريالًا', '٣٠٠ ريال', '٢٨٨ ريالًا', '٦ ريالات', '١٢٫٥٠ ريالًا']);
    expect([1, 2, 3, 11, 100].map(meals)).toEqual(['وجبة واحدة', 'وجبتان', '٣ وجبات', '١١ وجبة', '١٠٠ وجبة']);
    expect(remainingPhrase(3)).toBe('بقيت ٣ وجبات');
  });
  it('يقبل الأرقام العربية واللاتينية ويمنع غيرها', () => {
    expect([parseCount('٢٥'), parseCount('25'), parseCount(' ۷ ')]).toEqual([25, 25, 7]);
    for (const bad of ['0', '٠', '-3', '1.5', '١٫٥', 'abc', '']) expect(parseCount(bad)).toBeNull();
    expect(parseRiyals('١٠٠')).toBe(10000);
    expect(parseRiyals('99.5')).toBe(9950);
    expect(parseRiyals('-5')).toBeNull();
  });
  it('معلمات الحملة المسموحة فقط', () => {
    expect(cleanUtm({ utm_source: 'whatsapp', utm_medium: 'a@b.com', utm_content: '0551234567', phone: '1' })).toEqual({ utm_source: 'whatsapp' });
  });
});

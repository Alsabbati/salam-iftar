import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { actorFromToken, addTable, allocateCase, copyDay, login, manifest, overview, recordField, refundCase, refundOrder, updateCampaign, updateTable, type Actor } from '@/server/admin';
import { availability, campaignView, publicTable } from '@/server/campaign';
import { one, pool, rows } from '@/server/db';
import { createHold, orderIdByToken, orderView, quote, releaseExpired } from '@/server/orders';
import { applyEvent, cancelOrder, reconcile, startPayment } from '@/server/payments';
import { mockProvider, mockSettle, mockSignedEvent } from '@/server/providers/mock';
import { migrate } from '@/server/migrate';
import { DEMO_PASSWORD, seedDemo } from '@/server/seed';

const A2 = async () => (await one(pool(), `select site_day_id as id from iftar_table where code = 'demo-a2-1'`))!.id as string;
const free = async (code: string) => (await availability(pool(), await A2())).tables.find((t) => t.code === code)!.seats.filter((s) => s.state === 'available').map((s) => s.id);
const hold = (seatIds: string[], price = 1500, key: string = randomUUID()) => createHold({ seatIds, expectedUnitPriceHalalas: price, idempotencyKey: key });
const view = async (token: string) => orderView(pool(), await orderIdByToken(pool(), token));
const start = async (seatIds: string[], price = 1500) => {
  const h = await hold(seatIds, price);
  const p = await startPayment(h.token);
  return { ...h, ref: p.checkoutUrl.split('/').pop()! };
};
const capture = (ref: string, amount: number, eventId: string = randomUUID(), currency = 'SAR') => applyEvent('mock', { eventId, providerRef: ref, status: 'captured', amountHalalas: amount, currency });
const expire = (orderId: string) => pool().query(`with o as (update orders set hold_expires_at = now() - interval '1 minute' where id = $1) update allocation set expires_at = now() - interval '1 minute' where order_id = $1`, [orderId]);
let manager: Actor, finance: Actor, field: Actor;
const camp = () => one(pool(), `select * from campaign where slug = 'salam'`);

beforeAll(async () => { await pool().query('drop schema public cascade; create schema public'); await migrate(); });
beforeEach(async () => {
  await seedDemo();
  [manager, finance, field] = await Promise.all(['manager', 'finance', 'field'].map(async (u) => (await actorFromToken((await login(u, DEMO_PASSWORD()))!))!));
});
afterAll(() => pool().end());

describe('الحجز والتسعير', () => {
  it('يحسب السعر على الخادم ويطلب موافقة جديدة عند تغيّره', async () => {
    const s = (await free('demo-a2-1')).slice(0, 2);
    expect(await quote({ seatIds: s, expectedUnitPriceHalalas: 1500 })).toMatchObject({ mealCount: 2, totalHalalas: 3000, priceChanged: false });
    await pool().query('update site_day set price_halalas = 1200 where id = $1', [await A2()]);
    await expect(hold(s)).rejects.toMatchObject({ code: 'price_changed', extra: { unitPriceHalalas: 1200 } });
    const h = await hold(s, 1200);
    await pool().query('update site_day set price_halalas = 9900 where id = $1', [await A2()]);
    expect(await view(h.token)).toMatchObject({ unitPriceHalalas: 1200, totalHalalas: 2400 });
  });
  it('سعر ١٢ وسعة ٢٤ يعطيان ٢٨٨ ريالًا في التسعير والطلب والدفع', async () => {
    await pool().query('update site_day set price_halalas = 1200 where id = $1', [await A2()]);
    const t = await addTable(manager, await A2(), 24);
    const s = await free(t.code);
    expect(s).toHaveLength(24);
    expect((await quote({ seatIds: s })).totalHalalas).toBe(28800);
    const o = await start(s, 1200);
    expect((await mockProvider.getPayment(o.ref)).amountHalalas).toBe(28800);
    expect(await capture(o.ref, 28800)).toBe('funded');
    expect(await view(o.token)).toMatchObject({ status: 'paid', totalHalalas: 28800 });
  });
  it('متبرعون متزامنون على آخر موضع: حجز واحد فقط، والبقية يرون بديلًا', async () => {
    const [last] = await free('demo-a2-1');
    const r = await Promise.allSettled(Array.from({ length: 12 }, () => hold([last])));
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    for (const x of r) if (x.status === 'rejected') expect(x.reason).toMatchObject({ code: 'seats_unavailable', extra: { unavailableSeatIds: [last], alternative: { mealCount: 1 } } });
    expect((await one(pool(), `select count(*)::int as n from allocation where seat_id = $1 and state in ('held','funded')`, [last]))!.n).toBe(1);
  });
  it('اختيارات متداخلة بترتيب معكوس لا تتشابك ولا تتكرر', async () => {
    const s = await free('demo-a2-2');
    const r = await Promise.allSettled([hold(s), hold([...s].reverse()), hold(s.slice(5)), hold(s.slice(0, 10).reverse())]);
    for (const x of r) if (x.status === 'rejected') expect(x.reason.code).toBe('seats_unavailable');
    const dup = await rows(pool(), `select seat_id from allocation where state in ('held','funded') group by seat_id having count(*) > 1`);
    expect(dup).toHaveLength(0);
  });
  it('قيد قاعدة البيانات يمنع الازدواج ولو تجاوزنا الكود', async () => {
    const [s] = await free('demo-a2-1');
    const a = await hold([s]); const b = await hold([(await free('demo-a2-1'))[0]]);
    await expect(pool().query(`insert into allocation (order_id, seat_id, state) values ($1,$2,'funded')`, [b.orderId, s])).rejects.toMatchObject({ code: '23505' });
    expect(a.orderId).not.toBe(b.orderId);
  });
  it('تكرار الطلب بالمفتاح نفسه يعيد الطلب نفسه، ومع اختيار مختلف يُرفض', async () => {
    const s = await free('demo-a2-1'), key = randomUUID();
    const r = await Promise.all([hold([s[0]], 1500, key), hold([s[0]], 1500, key), hold([s[0]], 1500, key)]);
    expect(new Set(r.map((x) => x.orderId)).size).toBe(1);
    await expect(hold([s[1]], 1500, key)).rejects.toMatchObject({ code: 'idempotency_conflict' });
  });
  it('الحجز المنتهي يعود متاحًا فورًا، وبدء دفعه يُرفض', async () => {
    const [s] = await free('demo-a2-1');
    const h = await hold([s]);
    expect(await free('demo-a2-1')).not.toContain(s);
    await expire(h.orderId);
    expect(await free('demo-a2-1')).toContain(s);
    expect((await view(h.token)).status).toBe('expired');
    await expect(startPayment(h.token)).rejects.toMatchObject({ code: 'hold_expired' });
    expect(await releaseExpired()).toBe(1);
    await hold([s]);
  });
  it('يرفض المغلق والمخلوط والمعرّفات الغريبة', async () => {
    const closedDay = await rows(pool(), `select s.id from seat s join iftar_table t on t.id = s.table_id where t.code = 'demo-a1-3' and s.number = 18`);
    await expect(hold([closedDay[0].id])).rejects.toMatchObject({ code: 'closed' });
    const other = await rows(pool(), `select s.id from seat s join iftar_table t on t.id = s.table_id where t.code = 'demo-b2-1' and s.number = 18`);
    await expect(hold([(await free('demo-a2-1'))[0], other[0].id])).rejects.toMatchObject({ code: 'mixed_site_day' });
    await expect(hold([])).rejects.toMatchObject({ code: 'invalid_selection' });
    await expect(hold(['x'])).rejects.toMatchObject({ code: 'invalid_selection' });
    await expect(hold([randomUUID()])).rejects.toMatchObject({ code: 'invalid_selection' });
  });
});

describe('الدفع والإشعارات', () => {
  it('لا يُعدّ مدفوعًا إلا بعد تأكيد المزود', async () => {
    const s = await free('demo-a2-1');
    const o = await start(s);
    expect((await view(o.token)).status).toBe('pending_payment');
    expect((await publicTable(pool(), 'demo-a2-1'))).toMatchObject({ remaining: 5, held: 5 });
    expect(await capture(o.ref, 7500)).toBe('funded');
    expect(await view(o.token)).toMatchObject({ status: 'paid', lines: [{ funded: 20, capacity: 20 }] });
    expect((await publicTable(pool(), 'demo-a2-1')).complete).toBe(true);
  });
  it('الإشعار المكرر والمتزامن لا يضاعف شيئًا', async () => {
    const o = await start((await free('demo-a2-1')).slice(0, 2));
    const id = randomUUID();
    const r = await Promise.all([capture(o.ref, 3000, id), capture(o.ref, 3000, id), capture(o.ref, 3000), capture(o.ref, 3000)]);
    expect(r.filter((x) => x === 'funded')).toHaveLength(1);
    expect((await publicTable(pool(), 'demo-a2-1')).funded).toBe(17);
    expect((await rows(pool(), 'select 1 from review_case'))).toHaveLength(0);
  });
  it('المبلغ أو العملة المخالفة تُعزل للمراجعة دون تمويل', async () => {
    const s = await free('demo-a2-1');
    const a = await start([s[0]]), b = await start([s[1]]);
    expect(await capture(a.ref, 100)).toBe('review');
    expect(await capture(b.ref, 1500, randomUUID(), 'USD')).toBe('review');
    expect((await publicTable(pool(), 'demo-a2-1'))).toMatchObject({ funded: 15, held: 0 });
    expect((await view(a.token)).status).toBe('review');
    await expect(startPayment(a.token)).rejects.toMatchObject({ code: 'already_settled' });
    expect((await rows(pool(), 'select reason from review_case order by reason')).map((r) => r.reason)).toEqual(['amount_mismatch', 'currency_mismatch']);
  });
  it('تحصيل متأخر بعد تخصيص الموضع لغيره: حالة مراجعة واحدة ولا نقل تلقائي', async () => {
    const [s] = await free('demo-a2-1');
    const late = await start([s]);
    await expire(late.orderId);
    const winner = await start([s]);
    expect(await capture(winner.ref, 1500)).toBe('funded');
    expect(await capture(late.ref, 1500)).toBe('review');
    expect(await capture(late.ref, 1500)).toBe('already_settled');
    expect((await publicTable(pool(), 'demo-a2-1')).funded).toBe(16);
    const [c] = await rows(pool(), 'select * from review_case');
    expect(c).toMatchObject({ reason: 'late_capture', received_halalas: 1500 });
    await expect(allocateCase(field, c.id, 'demo-a2-2', 'x', true)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(allocateCase(finance, c.id, 'demo-a2-2', '', false)).rejects.toMatchObject({ code: 'approval_required' });
    await allocateCase(finance, c.id, 'demo-a2-2', 'وافق هاتفيًا', true);
    expect(await view(late.token)).toMatchObject({ status: 'paid', lines: [{ tableNumber: 2, seats: [1] }] });
    await expect(refundCase(finance, c.id, 'R1', '')).rejects.toMatchObject({ code: 'not_open' });
  });
  it('تحصيل متأخر والموضع ما زال خاليًا يُثبت لصاحبه', async () => {
    const [s] = await free('demo-a2-1');
    const o = await start([s]); await expire(o.orderId); await releaseExpired();
    expect(await capture(o.ref, 1500)).toBe('funded');
    expect((await view(o.token)).status).toBe('paid');
  });
  it('الفشل يبقي الحجز لإعادة المحاولة، والجلسة المفتوحة لا تتكرر', async () => {
    const o = await start([(await free('demo-a2-1'))[0]]);
    expect((await startPayment(o.token)).checkoutUrl).toContain(o.ref);
    await applyEvent('mock', { eventId: 'f1', providerRef: o.ref, status: 'failed', amountHalalas: 1500, currency: 'SAR' });
    expect(await view(o.token)).toMatchObject({ status: 'failed', canRetry: true });
    const again = await startPayment(o.token);
    expect(again.checkoutUrl).not.toContain(o.ref);
    const ref2 = again.checkoutUrl.split('/').pop()!;
    expect(await capture(ref2, 1500)).toBe('funded');
    // المحاولة الأولى حُصّلت أيضًا متأخرة: تُعزل ولا تضاعف التمويل
    expect(await capture(o.ref, 1500)).toBe('review');
    expect((await view(o.token)).status).toBe('paid');
    expect((await publicTable(pool(), 'demo-a2-1')).funded).toBe(16);
  });
  it('الإلغاء يحرر المواضع، والتحصيل بعده يذهب للمراجعة', async () => {
    const s = await free('demo-a2-1');
    const o = await start([s[0]]);
    await expect(cancelOrder(o.token)).rejects.toMatchObject({ code: 'cannot_cancel' });
    await applyEvent('mock', { eventId: 'c1', providerRef: o.ref, status: 'cancelled', amountHalalas: 1500, currency: 'SAR' });
    expect(await free('demo-a2-1')).toContain(s[0]);
    expect(await capture(o.ref, 1500)).toBe('review');
  });
  it('مرجع مجهول يُسجل مرة واحدة للمراجعة', async () => {
    expect(await capture('nope', 1500)).toBe('review');
    expect(await capture('nope', 1500)).toBe('review');
    expect(await rows(pool(), 'select 1 from review_case')).toHaveLength(1);
  });
  it('التسوية تلتقط ما فات إشعاره، ثم لا يضاعفه الإشعار المتأخر', async () => {
    const o = await start([(await free('demo-a2-1'))[0]]);
    expect(await reconcile(0)).toEqual({ pending: 1 });
    await mockSettle(o.ref, 'captured');
    expect(await reconcile(0)).toEqual({ funded: 1 });
    expect(await capture(o.ref, 1500)).toBe('already_settled');
  });
  it('يرفض التوقيع المزوّر أو القديم', async () => {
    const o = await start([(await free('demo-a2-1'))[0]]);
    const e = await mockSignedEvent(o.ref);
    await expect(mockProvider.verifyWebhook(e.body, new Headers(e.headers))).resolves.toMatchObject({ providerRef: o.ref });
    await expect(mockProvider.verifyWebhook(e.body.replace('1500', '1'), new Headers(e.headers))).rejects.toMatchObject({ code: 'invalid_signature' });
    await expect(mockProvider.verifyWebhook(e.body, new Headers())).rejects.toMatchObject({ code: 'invalid_signature' });
  });
});

describe('التمويل المشترك', () => {
  it('لا يرسل مواقع ولا أيامًا، ويحترم هدف الحملة', async () => {
    const v = await campaignView(pool(), 'salam-shared');
    expect(v).toMatchObject({ mode: 'shared', sites: [], days: [], siteDays: [], sharedFunded: 424 });
    const h = await createHold({ campaign: 'salam-shared', meals: 5, expectedUnitPriceHalalas: 1500, idempotencyKey: randomUUID() });
    const p = await startPayment(h.token);
    expect(await capture(p.checkoutUrl.split('/').pop()!, 7500)).toBe('funded');
    expect(await view(h.token)).toMatchObject({ siteName: null, lines: [], field: [], status: 'paid' });
    await pool().query(`update campaign set shared_goal = 430 where slug = 'salam-shared'`);
    await expect(createHold({ campaign: 'salam-shared', meals: 2, expectedUnitPriceHalalas: 1500, idempotencyKey: randomUUID() })).rejects.toMatchObject({ code: 'sold_out' });
  });
});

describe('الإدارة', () => {
  it('كلمة مرور خاطئة وصلاحيات ناقصة', async () => {
    expect(await login('manager', 'wrong')).toBeNull();
    expect(await login('nobody', 'wrong')).toBeNull();
    await expect(updateTable(finance, randomUUID(), 10, false)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(recordField(finance, await A2(), 'prepared', 1, 'x')).rejects.toMatchObject({ code: 'forbidden' });
  });
  it('السعة لا تقل عن الالتزامات، ولا تمس حجزًا قائمًا', async () => {
    const t = (await one(pool(), `select id from iftar_table where code = 'demo-a2-1'`))!.id;
    const s = await free('demo-a2-1');
    const h = await hold([s[4]]);
    await expect(updateTable(manager, t, 15, false)).rejects.toMatchObject({ code: 'below_commitments' });
    await updateTable(manager, t, 16, false);
    expect((await view(h.token)).lines[0].seats).toEqual([18]);
    expect(await publicTable(pool(), 'demo-a2-1')).toMatchObject({ capacity: 16, funded: 15, held: 1 });
    await updateTable(manager, t, 24, false);
    expect((await publicTable(pool(), 'demo-a2-1')).capacity).toBe(24);
    expect((await rows(pool(), 'select 1 from audit_log')).length).toBeGreaterThan(1);
  });
  it('نسخ اليوم ينقل الجدول دون تبرعات، ويبقى غير معتمد', async () => {
    const d = (await one(pool(), 'select day_id as id from site_day where id = $1', [await A2()]))!.id;
    const id = await copyDay(manager, d, '2027-03-01', 'نسخة');
    const n = await one(pool(), `select count(distinct t.id)::int as t, count(s.id)::int as s, count(a.id)::int as a from site_day sd join iftar_table t on t.site_day_id = sd.id join seat s on s.table_id = t.id left join allocation a on a.seat_id = s.id where sd.day_id = $1`, [id]);
    expect(n).toEqual({ t: 12, s: 240, a: 0 });
    expect((await campaignView(pool())).days.map((x) => x.date)).not.toContain('2027-03-01');
  });
  it('الكشف يستبعد المعلّق، والميدان منفصل عن الاسترداد', async () => {
    const sd = await A2(), d = (await one(pool(), 'select day_id as id from site_day where id = $1', [sd]))!.id;
    await start((await free('demo-a2-2')).slice(0, 3)); // معلّق فقط
    let m = await manifest('salam', d);
    expect(m.list.find((t) => t.code === 'demo-a2-2')).toBeUndefined();
    const o = await start([(await free('demo-a2-1'))[0]]);
    await capture(o.ref, 1500);
    await expect(recordField(field, sd, 'distributed', 5, 'محضر')).rejects.toMatchObject({ code: 'invalid' });
    await recordField(field, sd, 'prepared', 50, 'محضر ١');
    await recordField(field, sd, 'distributed', 48, 'محضر ٢');
    const pay = await one(pool(), 'select id from payment where provider_ref = $1', [o.ref]);
    await refundOrder(finance, pay!.id, 'RF-1', '');
    m = await manifest('salam', d);
    expect(m.reports.map((r) => r.meals).sort()).toEqual([48, 50]);
    const v = (await overview('salam'))!;
    expect(v.money.refunded).toBe(1500);
    expect((await publicTable(pool(), 'demo-a2-1')).funded).toBe(16); // سُجل التجهيز فلا يُعاد بيع الموضع
  });
  it('لا يتغير نمط التخصيص أثناء حجوزات جارية', async () => {
    const c = (await camp())!;
    await expect(updateCampaign(manager, c.id, { ...c, mode: 'shared', live: 'on' })).rejects.toMatchObject({ code: 'active_holds' });
  });
});

describe('حماية الإنتاج', () => {
  it('الحملة التجريبية والمحاكي وإعادة الضبط مغلقة كلها', async () => {
    vi.stubEnv('APP_ENV', 'production');
    vi.stubEnv('ORDER_TOKEN_SECRET', 'x'.repeat(32));
    try {
      await expect(campaignView(pool())).rejects.toMatchObject({ code: 'campaign_not_found' });
      await expect(seedDemo()).rejects.toThrow('ممنوعة');
      await expect(mockProvider.createSession({} as never)).rejects.toThrow('معطّل');
      expect(await login('manager', DEMO_PASSWORD())).toBeNull();
      await pool().query(`insert into campaign (slug, org_name, campaign_name, product_name, meal_price_halalas, default_capacity, live) values ('real','ج','ح','س',1500,20,true)`);
      expect(await campaignView(pool(), 'real')).toMatchObject({ live: false });
      await expect(createHold({ campaign: 'real', seatIds: [randomUUID()], expectedUnitPriceHalalas: 1500, idempotencyKey: randomUUID() })).rejects.toMatchObject({ code: 'campaign_not_live' });
    } finally { vi.unstubAllEnvs(); await pool().query(`delete from campaign where slug = 'real'`); }
  });
});

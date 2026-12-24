import { createHash, createHmac, randomUUID } from 'node:crypto';
import type { HoldRequest, OrderView, Quote } from '@/domain/types';
import { cleanUtm } from '@/domain/utm';
import { ACTIVE_ALLOC, SEAT_STATE, findAlternative, findCampaign, readinessGaps, sharedTotals } from './campaign';
import { one, pool, rows, tx, type Db } from './db';
import { isProd, secret } from './env';
import { AppError } from './errors';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_MEALS = 400;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
/** رابط المتابعة مشتق من سر الخادم، فلا يُخزَّن نصه ولا يمكن تخمينه، ويمكن إعادة إصداره للطلب المكرر. */
export const orderToken = (id: string) => createHmac('sha256', secret('ORDER_TOKEN_SECRET')).update(id).digest('base64url');
export const tokenHash = sha;

async function loadSeats(db: Db, seatIds: unknown, lock: boolean) {
  if (!Array.isArray(seatIds) || !seatIds.length || seatIds.length > MAX_MEALS || seatIds.some((x) => typeof x !== 'string' || !UUID.test(x)))
    throw new AppError('invalid_selection', 'الاختيار غير صالح.', 422);
  const ids = [...new Set(seatIds as string[])].sort();
  if (ids.length !== seatIds.length) throw new AppError('invalid_selection', 'تكرر موضع في الاختيار.', 422);
  // القفل بترتيب ثابت يمنع التشابك بين طلبين متزامنين
  const list = await rows(db, `select s.id, s.number, s.retired, t.id as table_id, t.number as table_number, t.code, t.closed as table_closed,
      sd.id as site_day_id, si.campaign_id, coalesce(sd.price_halalas, c.meal_price_halalas) as price,
      (not sd.closed and not si.closed and sd.closes_at > now() and d.approved) as open
      from seat s join iftar_table t on t.id = s.table_id join site_day sd on sd.id = t.site_day_id
      join site si on si.id = sd.site_id join day d on d.id = sd.day_id join campaign c on c.id = si.campaign_id
      where s.id = any($1) order by s.id ${lock ? 'for update of s' : ''}`, [ids]);
  if (list.length !== ids.length) throw new AppError('invalid_selection', 'بعض المواضع لم تعد موجودة.', 422);
  if (new Set(list.map((r) => r.site_day_id)).size > 1) throw new AppError('mixed_site_day', 'يجب أن يكون الاختيار في موقع ويوم واحد.', 422);
  return { ids, list };
}
async function takenSeats(db: Db, ids: string[], exceptOrder?: string) {
  return (await rows(db, `select seat_id from allocation where seat_id = any($1) and (state = 'funded' or (state = 'held' and expires_at > now()))
      and order_id is distinct from $2`, [ids, exceptOrder ?? null])).map((r) => r.seat_id as string);
}

export async function quote(input: { campaign?: string; seatIds?: string[]; meals?: number; expectedUnitPriceHalalas?: number }): Promise<Quote> {
  const db = pool();
  const c = await findCampaign(db, input.campaign);
  if (c.mode === 'shared') {
    const n = input.meals;
    if (!Number.isInteger(n) || n! < 1 || n! > MAX_MEALS) throw new AppError('invalid_selection', 'عدد الوجبات غير صالح.', 422);
    return { mealCount: n!, unitPriceHalalas: c.meal_price_halalas, totalHalalas: n! * c.meal_price_halalas, currency: c.currency,
      priceChanged: input.expectedUnitPriceHalalas != null && input.expectedUnitPriceHalalas !== c.meal_price_halalas, unavailableSeatIds: [], tables: [] };
  }
  const { ids, list } = await loadSeats(db, input.seatIds, false);
  if (list[0].campaign_id !== c.id) throw new AppError('invalid_selection', 'الاختيار لا يتبع هذه الحملة.', 422);
  const taken = new Set([...(await takenSeats(db, ids)), ...list.filter((s) => s.table_closed || s.retired || !s.open).map((s) => s.id)]);
  const ok = list.filter((s) => !taken.has(s.id));
  const byTable = new Map<string, any[]>();
  for (const s of ok) byTable.set(s.table_id, [...(byTable.get(s.table_id) ?? []), s]);
  const unfunded = await rows(db, `select t.id, count(*) filter (where ${SEAT_STATE} <> 'funded')::int as n from iftar_table t
      join seat s on s.table_id = t.id and not s.retired ${ACTIVE_ALLOC} where t.id = any($1) group by t.id`, [[...byTable.keys()]]);
  const price = list[0].price as number;
  return {
    mealCount: ok.length, unitPriceHalalas: price, totalHalalas: ok.length * price, currency: c.currency,
    priceChanged: input.expectedUnitPriceHalalas != null && input.expectedUnitPriceHalalas !== price,
    unavailableSeatIds: [...taken],
    tables: [...byTable].map(([id, ss]) => ({ tableNumber: ss[0].table_number, tableCode: ss[0].code, meals: ss.length,
      completes: unfunded.find((u) => u.id === id)?.n === ss.length })).sort((a, b) => a.tableNumber - b.tableNumber),
  };
}

export async function createHold(input: HoldRequest): Promise<{ orderId: string; token: string }> {
  if (typeof input.idempotencyKey !== 'string' || !/^[\w-]{16,80}$/.test(input.idempotencyKey))
    throw new AppError('invalid_idempotency_key', 'مفتاح عدم التكرار مطلوب.', 422);
  const requestHash = sha(JSON.stringify([input.campaign ?? null, input.meals ?? null, [...(Array.isArray(input.seatIds) ? input.seatIds : [])].sort(), input.expectedUnitPriceHalalas]));
  try {
    return await tx(async (db) => {
      await db.query('select pg_advisory_xact_lock(hashtextextended($1, 7))', [input.idempotencyKey]);
      const prev = await one(db, 'select id, request_hash from orders where idempotency_key = $1', [input.idempotencyKey]);
      if (prev) {
        if (prev.request_hash !== requestHash) throw new AppError('idempotency_conflict', 'استُخدم مفتاح الطلب مع اختيار مختلف.', 409);
        return { orderId: prev.id, token: orderToken(prev.id) };
      }
      const c = await findCampaign(db, input.campaign);
      if (readinessGaps(c).length) throw new AppError('campaign_not_live', 'لم يُفتح باب التبرع لهذه الحملة بعد.', 503);
      const id = randomUUID();
      const ref = 'SL-' + sha(id).slice(0, 8).toUpperCase();
      const insert = (siteDayId: string | null, n: number, price: number) => db.query(
        `insert into orders (id, ref, token_hash, campaign_id, site_day_id, mode, status, meal_count, unit_price_halalas, total_halalas, currency,
          idempotency_key, request_hash, hold_expires_at, utm, is_demo)
         values ($1,$2,$3,$4,$5,$6,'held',$7,$8,$9,$10,$11,$12, now() + make_interval(mins => $13), $14, $15)`,
        [id, ref, sha(orderToken(id)), c.id, siteDayId, c.mode, n, price, n * price, c.currency, input.idempotencyKey, requestHash, c.hold_minutes, cleanUtm(input.utm), !isProd()]);
      const priceCheck = (price: number) => {
        if (input.expectedUnitPriceHalalas !== price)
          throw new AppError('price_changed', 'تغيّر سعر الوجبة. راجع الإجمالي الجديد قبل المتابعة.', 409, { unitPriceHalalas: price });
      };

      if (c.mode === 'shared') {
        const n = input.meals;
        if (!Number.isInteger(n) || n! < 1 || n! > MAX_MEALS) throw new AppError('invalid_selection', 'عدد الوجبات غير صالح.', 422);
        await db.query('select 1 from campaign where id = $1 for update', [c.id]);
        priceCheck(c.meal_price_halalas);
        const t = await sharedTotals(db, c.id);
        if (c.shared_goal && t.funded + t.held + n! > c.shared_goal)
          throw new AppError('sold_out', 'العدد يتجاوز المتبقي من وجبات الحملة.', 409);
        await insert(null, n!, c.meal_price_halalas);
        return { orderId: id, token: orderToken(id) };
      }

      const { ids, list } = await loadSeats(db, input.seatIds, true);
      if (list[0].campaign_id !== c.id) throw new AppError('invalid_selection', 'الاختيار لا يتبع هذه الحملة.', 422);
      const siteDayId = list[0].site_day_id as string;
      if (!list[0].open) throw new AppError('closed', 'أُغلق استقبال التبرعات لهذا الموقع واليوم.', 409, { alternative: await findAlternative(db, siteDayId, ids.length) });
      priceCheck(list[0].price);
      await db.query(`update allocation set state = 'released' where seat_id = any($1) and state = 'held' and expires_at <= now()`, [ids]);
      const bad = new Set([...(await takenSeats(db, ids)), ...list.filter((s) => s.table_closed || s.retired).map((s) => s.id as string)]);
      if (bad.size) throw new AppError('seats_unavailable', 'سبقك متبرع آخر إلى بعض المواضع. لم يُخصم منك شيء.', 409,
        { unavailableSeatIds: [...bad], alternative: await findAlternative(db, siteDayId, bad.size) });
      await insert(siteDayId, ids.length, list[0].price);
      await db.query(`insert into allocation (order_id, seat_id, state, expires_at)
        select $1, unnest($2::uuid[]), 'held', (select hold_expires_at from orders where id = $1)`, [id, ids]);
      return { orderId: id, token: orderToken(id) };
    });
  } catch (e: any) {
    if (e?.code === '23505' && e.constraint === 'allocation_one_active')
      throw new AppError('seats_unavailable', 'سبقك متبرع آخر إلى بعض المواضع. لم يُخصم منك شيء.', 409, { unavailableSeatIds: [] });
    throw e;
  }
}

export async function orderIdByToken(db: Db, token: string): Promise<string> {
  const o = await one(db, 'select id, is_demo from orders where token_hash = $1', [sha(String(token))]);
  if (!o || (isProd() && o.is_demo)) throw new AppError('order_not_found', 'لم نجد عملية بهذا الرابط.', 404);
  return o.id;
}

export async function orderView(db: Db, id: string): Promise<OrderView> {
  const o = (await one(db, `select o.*, (o.hold_expires_at <= now()) as expired, c.slug, c.org_name, c.campaign_name, c.logo_url, si.name as site_name, si.city, d.date, d.label from orders o
      join campaign c on c.id = o.campaign_id left join site_day sd on sd.id = o.site_day_id
      left join site si on si.id = sd.site_id left join day d on d.id = sd.day_id where o.id = $1`, [id]))!;
  const lines = await rows(db, `select t.id, t.number, t.code, array_agg(s.number order by s.number) as seats,
      (select count(*)::int from seat x where x.table_id = t.id and not x.retired) as capacity,
      (select count(*)::int from seat x join allocation y on y.seat_id = x.id and y.state = 'funded' where x.table_id = t.id and not x.retired) as funded
      from allocation al join seat s on s.id = al.seat_id join iftar_table t on t.id = s.table_id
      where al.order_id = $1 group by t.id order by t.number`, [id]);
  const pay = await one(db, 'select * from payment where order_id = $1 order by attempt desc limit 1', [id]);
  const field = o.site_day_id && o.status === 'paid'
    ? await rows(db, 'select stage, meals, recorded_at from field_report where site_day_id = $1', [o.site_day_id]) : [];
  const status = ['held', 'pending_payment', 'failed'].includes(o.status) && o.expired ? 'expired' : o.status;
  return {
    ref: o.ref, status, mode: o.mode, isDemo: o.is_demo, campaignSlug: o.slug, orgName: o.org_name, campaignName: o.campaign_name, logoUrl: o.logo_url,
    mealCount: o.meal_count, unitPriceHalalas: o.unit_price_halalas, totalHalalas: o.total_halalas, currency: o.currency,
    holdExpiresAt: ['held', 'pending_payment', 'failed'].includes(status) ? o.hold_expires_at.toISOString() : null,
    createdAt: o.created_at.toISOString(), paidAt: o.paid_at?.toISOString() ?? null,
    siteName: o.site_name, city: o.city, date: o.date, dayLabel: o.label,
    lines: lines.map((l) => ({ tableNumber: l.number, tableCode: l.code, seats: l.seats, capacity: l.capacity, funded: l.funded })),
    field: field.map((f) => ({ stage: f.stage, meals: f.meals, recordedAt: f.recorded_at.toISOString(), siteName: o.site_name })),
    checkoutUrl: status === 'pending_payment' && pay?.status === 'initiated' ? pay.checkout_url : null,
    canRetry: status === 'failed' || status === 'held',
    officialReceiptUrl: o.official_receipt_url,
  };
}

/** يحرر الحجوزات المنتهية. آمن للتكرار والتزامن. */
export async function releaseExpired(): Promise<number> {
  return tx(async (db) => {
    const r = await db.query(`update allocation set state = 'released' where id in (
        select id from allocation where state = 'held' and expires_at <= now() for update skip locked)`);
    await db.query(`update orders set status = 'expired' where id in (select id from orders
        where status in ('held','pending_payment','failed') and hold_expires_at <= now() for update skip locked)`);
    return r.rowCount ?? 0;
  });
}

import { createHash, randomBytes } from 'node:crypto';
import { ACTIVE_ALLOC, SEAT_STATE } from './campaign';
import { one, pool, rows, tx, type Db } from './db';
import { isProd } from './env';
import { AppError } from './errors';
import { checkPassword, hashPassword } from './passwords';

export type Role = 'manager' | 'finance' | 'field';
export interface Actor { id: string; username: string; name: string; role: Role }
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const DUMMY = hashPassword('timing-equaliser');

export function need(a: Actor, ...roles: Role[]) {
  if (a.role !== 'manager' && !roles.includes(a.role)) throw new AppError('forbidden', 'لا تملك صلاحية هذا الإجراء.', 403);
}
export const audit = (db: Db, a: Actor, action: string, target: string, detail: object = {}) =>
  db.query('insert into audit_log (actor, action, target, detail) values ($1,$2,$3,$4)', [a.username, action, target, detail]);

export async function login(username: string, password: string): Promise<string | null> {
  const u = await one(pool(), 'select * from admin_user where username = $1', [username]);
  const ok = checkPassword(password, u?.password_hash ?? DUMMY);
  if (!u || !ok || (isProd() && u.is_demo)) return null;
  const token = randomBytes(32).toString('base64url');
  await pool().query(`insert into admin_session (token_hash, user_id, expires_at) values ($1,$2, now() + interval '12 hours')`, [sha(token), u.id]);
  return token;
}
export const logout = (token: string) => pool().query('delete from admin_session where token_hash = $1', [sha(token)]);
export async function actorFromToken(token?: string): Promise<Actor | null> {
  if (!token) return null;
  const u = await one(pool(), `select u.* from admin_session s join admin_user u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > now()`, [sha(token)]);
  return u && !(isProd() && u.is_demo) ? { id: u.id, username: u.username, name: u.display_name, role: u.role } : null;
}

const int = (v: unknown, label: string, min = 1, max = 1e7) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new AppError('invalid', `قيمة «${label}» غير صالحة.`, 422);
  return n;
};
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const httpsUrl = (v: unknown, label: string) => {
  const s = text(v);
  if (s && !/^(https:\/\/|\/)[^\s]+$/.test(s)) throw new AppError('invalid', `«${label}» يجب أن يكون رابط https.`, 422);
  return s;
};
const newCode = () => randomBytes(6).toString('base64url').replace(/[-_]/g, 'x').toLowerCase();

export async function updateCampaign(a: Actor, id: string, f: Record<string, unknown>) {
  need(a);
  await tx(async (db) => {
    const old = await one(db, 'select * from campaign where id = $1 for update', [id]);
    if (!old) throw new AppError('not_found', 'الحملة غير موجودة.', 404);
    const mode = f.mode === 'shared' ? 'shared' : 'direct';
    if (mode !== old.mode) {
      const busy = await one(db, `select 1 from orders where campaign_id = $1 and status in ('held','pending_payment','failed') and hold_expires_at > now() limit 1`, [id]);
      if (busy) throw new AppError('active_holds', 'توجد حجوزات جارية. غيّر نمط التخصيص بعد انتهائها.', 409);
    }
    const v = {
      org_name: text(f.org_name) ?? old.org_name, campaign_name: text(f.campaign_name) ?? old.campaign_name, product_name: text(f.product_name) ?? old.product_name,
      logo_url: httpsUrl(f.logo_url, 'رابط الشعار'), mode, meal_price_halalas: int(f.meal_price_halalas, 'سعر الوجبة'),
      default_capacity: int(f.default_capacity, 'سعة السُّفرة', 1, 200), hold_minutes: int(f.hold_minutes, 'مدة الحجز', 1, 60),
      shared_goal: int(f.shared_goal, 'هدف الحملة المشتركة', 0), license_no: text(f.license_no), approved_channel: text(f.approved_channel),
      privacy_url: httpsUrl(f.privacy_url, 'سياسة الخصوصية'), refund_url: httpsUrl(f.refund_url, 'سياسة الاسترداد'), contact: text(f.contact),
      schedule_approved: f.schedule_approved === 'on', live: f.live === 'on',
    };
    const keys = Object.keys(v) as (keyof typeof v)[];
    await db.query(`update campaign set ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')},
      gateway_verified_at = ${f.gateway_verified === 'on' ? 'coalesce(gateway_verified_at, now())' : 'null'} where id = $1`, [id, ...keys.map((k) => v[k])]);
    const changed = Object.fromEntries(keys.filter((k) => v[k] !== old[k]).map((k) => [k, { from: old[k], to: v[k] }]));
    await audit(db, a, 'تعديل إعدادات الحملة', old.slug, changed);
  });
}
export async function saveSite(a: Actor, campaignId: string, f: Record<string, unknown>) {
  need(a);
  const name = text(f.name), slug = text(f.slug);
  if (!name) throw new AppError('invalid', 'اسم الموقع مطلوب.', 422);
  const vals = [name, text(f.district) ?? '', text(f.city) ?? '', f.closed === 'on', httpsUrl(f.photo_url, 'صورة المكان'), f.photo_approved === 'on'];
  if (f.id) await pool().query('update site set name=$2, district=$3, city=$4, closed=$5, photo_url=$6, photo_approved=$7 where id=$1', [f.id, ...vals]);
  else {
    if (!slug || !/^[a-z0-9-]{2,40}$/.test(slug)) throw new AppError('invalid', 'معرّف الرابط بحروف لاتينية صغيرة وأرقام.', 422);
    await pool().query(`insert into site (campaign_id, slug, name, district, city, closed, photo_url, photo_approved, sort)
      values ($1,$2,$3,$4,$5,$6,$7,$8,(select count(*) + 1 from site where campaign_id = $1))`, [campaignId, slug, ...vals]);
  }
  await audit(pool(), a, f.id ? 'تعديل موقع' : 'إضافة موقع', name, { closed: vals[3] });
}
export async function saveDay(a: Actor, campaignId: string, f: Record<string, unknown>) {
  need(a);
  const label = text(f.label);
  if (!label) throw new AppError('invalid', 'وصف اليوم مطلوب.', 422);
  if (f.id) await pool().query('update day set label=$2, approved=$3 where id=$1', [f.id, label, f.approved === 'on']);
  else {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(f.date))) throw new AppError('invalid', 'التاريخ مطلوب.', 422);
    await tx(async (db) => {
      const d = (await one(db, 'insert into day (campaign_id, date, label, approved) values ($1,$2,$3,$4) returning id', [campaignId, f.date, label, f.approved === 'on']))!;
      await db.query(`insert into site_day (site_id, day_id, closes_at) select id, $2, ($3::date + time '14:00') at time zone 'Asia/Riyadh' from site where campaign_id = $1`, [campaignId, d.id, f.date]);
    });
  }
  await audit(pool(), a, f.id ? 'تعديل يوم' : 'إضافة يوم', label, { date: f.date, approved: f.approved === 'on' });
}
/** ينسخ المواقع والسُّفر والسعات والأسعار ومواعيد الإغلاق إلى تاريخ جديد، دون أي تبرعات. يبقى غير معتمد حتى يعتمده المدير. */
export async function copyDay(a: Actor, dayId: string, date: string, label: string) {
  need(a);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !label.trim()) throw new AppError('invalid', 'التاريخ والوصف مطلوبان.', 422);
  return tx(async (db) => {
    const src = await one(db, 'select * from day where id = $1', [dayId]);
    if (!src) throw new AppError('not_found', 'اليوم غير موجود.', 404);
    const dup = await one(db, 'select 1 from day where campaign_id = $1 and date = $2', [src.campaign_id, date]);
    if (dup) throw new AppError('exists', 'يوجد يوم بهذا التاريخ.', 409);
    const d = (await one(db, 'insert into day (campaign_id, date, label) values ($1,$2,$3) returning id', [src.campaign_id, date, label.trim()]))!;
    for (const sd of await rows(db, 'select * from site_day where day_id = $1', [dayId])) {
      const n = (await one(db, `insert into site_day (site_id, day_id, closes_at, price_halalas)
        values ($1,$2,$3::timestamptz + ($4::date - $5::date) * interval '1 day',$6) returning id`, [sd.site_id, d.id, sd.closes_at, date, src.date, sd.price_halalas]))!;
      for (const t of await rows(db, `select t.number, t.closed, count(s.id)::int as cap from iftar_table t join seat s on s.table_id = t.id and not s.retired where t.site_day_id = $1 group by t.id`, [sd.id])) {
        const nt = (await one(db, 'insert into iftar_table (site_day_id, number, code, closed) values ($1,$2,$3,$4) returning id', [n.id, t.number, newCode(), t.closed]))!;
        await db.query('insert into seat (table_id, number) select $1, generate_series(1, $2::int)', [nt.id, t.cap]);
      }
    }
    await audit(db, a, 'نسخ جدول يوم', `${src.date} ← ${date}`, {});
    return d.id as string;
  });
}
export async function updateSiteDay(a: Actor, id: string, f: Record<string, unknown>) {
  need(a);
  const price = text(f.price_halalas) ? int(f.price_halalas, 'السعر') : null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(f.closes_at))) throw new AppError('invalid', 'موعد الإغلاق مطلوب.', 422);
  await pool().query(`update site_day set price_halalas=$2, closes_at = $3::timestamp at time zone 'Asia/Riyadh', closed=$4 where id=$1`, [id, price, f.closes_at, f.closed === 'on']);
  await audit(pool(), a, 'تعديل موقع في يوم', id, { price, closes_at: f.closes_at, closed: f.closed === 'on' });
}
export async function addTable(a: Actor, siteDayId: string, capacity: unknown) {
  need(a);
  const cap = int(capacity, 'السعة', 1, 200);
  return tx(async (db) => {
    await db.query('select 1 from site_day where id = $1 for update', [siteDayId]);
    const t = (await one(db, `insert into iftar_table (site_day_id, number, code) values ($1, (select coalesce(max(number),0)+1 from iftar_table where site_day_id = $1), $2) returning id, code, number`, [siteDayId, newCode()]))!;
    await db.query('insert into seat (table_id, number) select $1, generate_series(1, $2::int)', [t.id, cap]);
    await audit(db, a, 'إضافة سُفرة', `السُّفرة ${t.number}`, { capacity: cap });
    return t as { id: string; code: string; number: number };
  });
}
/** يغيّر السعة دون المساس بأي موضع مموّل أو محجوز. */
export async function updateTable(a: Actor, id: string, capacity: unknown, closed: boolean) {
  need(a);
  const cap = int(capacity, 'السعة', 1, 200);
  await tx(async (db) => {
    const seats = await rows(db, 'select * from seat where table_id = $1 order by id for update', [id]);
    const busy = new Set((await rows(db, `select seat_id from allocation where seat_id = any($1) and (state = 'funded' or (state = 'held' and expires_at > now()))`, [seats.map((s) => s.id)])).map((r) => r.seat_id));
    if (cap < busy.size) throw new AppError('below_commitments', `لا يمكن خفض السعة إلى ${cap}؛ على السُّفرة ${busy.size} وجبة مموّلة أو قيد الدفع.`, 409);
    const live = seats.filter((s) => !s.retired);
    if (cap > live.length) {
      let add = cap - live.length;
      const back = seats.filter((s) => s.retired).sort((x, y) => x.number - y.number).slice(0, add);
      if (back.length) await db.query('update seat set retired = false where id = any($1)', [back.map((s) => s.id)]);
      add -= back.length;
      const max = Math.max(0, ...seats.map((s) => s.number));
      if (add) await db.query('insert into seat (table_id, number) select $1, generate_series($2::int, $3::int)', [id, max + 1, max + add]);
    } else if (cap < live.length) {
      const drop = live.filter((s) => !busy.has(s.id)).sort((x, y) => y.number - x.number).slice(0, live.length - cap);
      await db.query('update seat set retired = true where id = any($1)', [drop.map((s) => s.id)]);
    }
    await db.query('update iftar_table set closed = $2 where id = $1', [id, closed]);
    await audit(db, a, 'تعديل سُفرة', id, { from: live.length, to: cap, closed });
  });
}

export async function setupView(slug?: string) {
  const db = pool();
  const campaigns = await rows(db, 'select * from campaign where ($1 or not is_demo) order by created_at, slug', [!isProd()]);
  const c = campaigns.find((x) => x.slug === slug) ?? campaigns[0];
  if (!c) return { campaigns, c: null, sites: [], days: [], siteDays: [], tables: [] };
  return {
    campaigns, c,
    sites: await rows(db, 'select * from site where campaign_id = $1 order by sort', [c.id]),
    days: await rows(db, 'select * from day where campaign_id = $1 order by date', [c.id]),
    siteDays: await rows(db, `select sd.*, si.name as site_name, to_char(sd.closes_at at time zone 'Asia/Riyadh', 'YYYY-MM-DD"T"HH24:MI') as closes_local
      from site_day sd join site si on si.id = sd.site_id where si.campaign_id = $1 order by si.sort`, [c.id]),
    tables: await tableReport(db, c.id),
  };
}
async function tableReport(db: Db, campaignId: string, dayId?: string) {
  return rows(db, `select t.id, t.number, t.code, t.closed, t.site_day_id, si.name as site_name, d.date, d.label as day_label, d.id as day_id, count(s.id)::int as capacity,
      count(*) filter (where ${SEAT_STATE} = 'available' and not t.closed)::int as available,
      count(*) filter (where ${SEAT_STATE} = 'held')::int as held, count(*) filter (where ${SEAT_STATE} = 'funded')::int as funded
      from iftar_table t join site_day sd on sd.id = t.site_day_id join site si on si.id = sd.site_id join day d on d.id = sd.day_id
      join seat s on s.table_id = t.id and not s.retired ${ACTIVE_ALLOC}
      where si.campaign_id = $1 and ($2::uuid is null or d.id = $2) group by t.id, sd.id, si.id, d.id order by d.date, si.sort, t.number`, [campaignId, dayId ?? null]);
}
export async function overview(slug?: string) {
  const s = await setupView(slug);
  if (!s.c) return null;
  const db = pool(), id = s.c.id;
  const money = await one(db, `select
      coalesce(sum(p.amount_halalas) filter (where p.status = 'captured'),0)::int as captured,
      coalesce((select sum(r.received_halalas) from review_case r left join orders o on o.id = r.order_id where r.status = 'open' and (o.campaign_id = $1 or r.order_id is null)),0)::int as review,
      coalesce((select sum(f.amount_halalas) from refund f left join payment fp on fp.id = f.payment_id left join review_case rc on rc.id = f.review_case_id
        left join orders o on o.id = coalesce(fp.order_id, rc.order_id) where o.campaign_id = $1 or o.id is null),0)::int as refunded
      from payment p join orders o on o.id = p.order_id where o.campaign_id = $1`, [id]);
  const field = await one(db, `select coalesce(sum(meals) filter (where stage='prepared'),0)::int as prepared, coalesce(sum(meals) filter (where stage='distributed'),0)::int as distributed
      from field_report f join site_day sd on sd.id = f.site_day_id join site si on si.id = sd.site_id where si.campaign_id = $1`, [id]);
  const shared = await one(db, `select coalesce(sum(meal_count) filter (where status='paid'),0)::int as funded,
      coalesce(sum(meal_count) filter (where status in ('held','pending_payment','failed') and hold_expires_at > now()),0)::int as held from orders where campaign_id = $1 and mode='shared'`, [id]);
  const funnel = await rows(db, `with src as (select source from analytics_event where campaign_id = $1 union select coalesce(utm->>'utm_source','direct') from orders where campaign_id = $1 and request_hash <> 'seed'),
      ev as (select source, count(*) filter (where type='page_open')::int as opens, count(*) filter (where type='selection_start')::int as starts,
        count(*) filter (where type='checkout_start')::int as checkouts, count(*) filter (where type='share')::int as shares from analytics_event where campaign_id = $1 group by source),
      o as (select coalesce(utm->>'utm_source','direct') as source, count(*)::int as orders, count(*) filter (where paid_at is not null)::int as captured from orders where campaign_id = $1 and request_hash <> 'seed' group by 1)
      select src.source, coalesce(opens,0) as opens, coalesce(starts,0) as starts, coalesce(checkouts,0) as checkouts, coalesce(shares,0) as shares, coalesce(orders,0) as orders, coalesce(captured,0) as captured
      from src left join ev using (source) left join o using (source) order by opens desc`, [id]);
  return { ...s, money: money!, field: field!, shared: shared!, funnel };
}
/** كشف التجهيز: الوجبات المموّلة فقط. الحجوزات المعلقة ليست طلبات مؤكدة، ولا تظهر بيانات المتبرعين. */
export async function manifest(slug: string | undefined, dayId?: string) {
  const s = await setupView(slug);
  const day = s.days.find((d) => d.id === dayId) ?? s.days.find((d) => d.date >= new Date().toISOString().slice(0, 10)) ?? s.days[0];
  const list = s.c && day ? (await tableReport(pool(), s.c.id, day.id)).filter((t) => t.funded > 0) : [];
  const reports = day ? await rows(pool(), `select f.*, si.name as site_name from field_report f join site_day sd on sd.id = f.site_day_id join site si on si.id = sd.site_id where sd.day_id = $1 order by stage desc`, [day.id]) : [];
  return { ...s, day, list, reports };
}
export async function recordField(a: Actor, siteDayId: string, stage: string, mealsRaw: unknown, evidence: string) {
  need(a, 'field');
  const n = int(mealsRaw, 'عدد الوجبات', 0, 100000);
  if (stage !== 'prepared' && stage !== 'distributed') throw new AppError('invalid', 'المرحلة غير معروفة.', 422);
  if (!evidence.trim()) throw new AppError('invalid', 'مرجع التوثيق مطلوب.', 422);
  await tx(async (db) => {
    await db.query('select 1 from site_day where id = $1 for update', [siteDayId]);
    if (stage === 'distributed') {
      const p = await one(db, `select meals from field_report where site_day_id = $1 and stage = 'prepared'`, [siteDayId]);
      if (!p || p.meals < n) throw new AppError('invalid', 'لا يمكن أن يتجاوز الموزّع عدد المجهّز المسجّل.', 422);
    }
    await db.query(`insert into field_report (site_day_id, stage, meals, evidence, recorded_by) values ($1,$2,$3,$4,$5)
      on conflict (site_day_id, stage) do update set meals = excluded.meals, evidence = excluded.evidence, recorded_by = excluded.recorded_by, recorded_at = now()`, [siteDayId, stage, n, evidence.trim(), a.id]);
    await audit(db, a, stage === 'prepared' ? 'تسجيل تجهيز' : 'تسجيل توزيع', siteDayId, { meals: n, evidence });
  });
}

export async function financeView() {
  const db = pool();
  return {
    cases: await rows(db, `select r.*, o.ref, o.meal_count, o.total_halalas from review_case r left join orders o on o.id = r.order_id order by (r.status='open') desc, r.created_at desc limit 100`),
    payments: await rows(db, `select p.*, o.ref, o.meal_count, o.status as order_status from payment p join orders o on o.id = p.order_id where p.provider <> 'seed' order by p.created_at desc limit 100`),
    refunds: await rows(db, 'select * from refund order by created_at desc limit 50'),
  };
}
/** يسجل استردادًا نُفّذ عبر القناة المعتمدة. لا يحوّل أموالًا بنفسه. */
export async function refundCase(a: Actor, caseId: string, externalRef: string, note: string) {
  need(a, 'finance');
  if (!externalRef.trim()) throw new AppError('invalid', 'مرجع الاسترداد مطلوب.', 422);
  await tx(async (db) => {
    const r = await one(db, 'select * from review_case where id = $1 for update', [caseId]);
    if (!r || r.status !== 'open') throw new AppError('not_open', 'أُغلقت هذه الحالة من قبل.', 409);
    await db.query('insert into refund (payment_id, review_case_id, amount_halalas, external_ref, note) values ($1,$2,$3,$4,$5)', [r.payment_id, caseId, r.received_halalas, externalRef.trim(), note]);
    await db.query(`update review_case set status='refunded', note=$2, resolved_at=now() where id=$1`, [caseId, note]);
    if (r.payment_id) await db.query(`update payment set status='refunded' where id=$1`, [r.payment_id]);
    if (r.order_id) await db.query(`update orders set status='refunded' where id=$1 and status='review'`, [r.order_id]);
    await audit(db, a, 'تسجيل استرداد لحالة مراجعة', r.provider_ref, { externalRef });
  });
}
/** ينقل تحصيلًا متأخرًا إلى سُفرة أخرى بعد موافقة المتبرع، بالسعر نفسه وللعدد كاملًا. */
export async function allocateCase(a: Actor, caseId: string, code: string, note: string, donorApproved: boolean) {
  need(a, 'finance');
  if (!donorApproved || !note.trim()) throw new AppError('approval_required', 'وثّق موافقة المتبرع أولًا.', 422);
  await tx(async (db) => {
    const found = await one(db, 'select order_id from review_case where id = $1', [caseId]);
    const o = found?.order_id && (await one(db, 'select * from orders where id = $1 for update', [found.order_id]));
    const r = await one(db, 'select * from review_case where id = $1 for update', [caseId]);
    if (!r || r.status !== 'open') throw new AppError('not_open', 'أُغلقت هذه الحالة من قبل.', 409);
    if (!o || o.mode !== 'direct' || o.status !== 'review' || !['late_capture', 'captured_after_cancel'].includes(r.reason) || r.received_halalas !== o.total_halalas)
      throw new AppError('not_allocatable', 'هذه الحالة تُعالج بالاسترداد.', 409);
    const seats = await rows(db, `select s.id, t.site_day_id, coalesce(sd.price_halalas, c.meal_price_halalas) as price from seat s join iftar_table t on t.id = s.table_id and not t.closed
        join site_day sd on sd.id = t.site_day_id and not sd.closed join site si on si.id = sd.site_id join campaign c on c.id = si.campaign_id
        where t.code = $1 and si.campaign_id = $2 and not s.retired order by s.id for update of s`, [code.trim(), o.campaign_id]);
    const ids = seats.map((s) => s.id);
    await db.query(`update allocation set state='released' where seat_id = any($1) and state='held' and expires_at <= now()`, [ids]);
    const busy = new Set((await rows(db, `select seat_id from allocation where seat_id = any($1) and state in ('held','funded')`, [ids])).map((x) => x.seat_id));
    const free = (await rows(db, 'select id from seat where id = any($1) order by number', [ids.filter((i) => !busy.has(i))])).map((x) => x.id).slice(0, o.meal_count);
    if (free.length < o.meal_count || seats[0].price !== o.unit_price_halalas) throw new AppError('no_capacity', 'السُّفرة لا تتسع للعدد كاملًا بالسعر نفسه.', 409);
    await db.query(`delete from allocation where order_id = $1`, [o.id]);
    await db.query(`insert into allocation (order_id, seat_id, state) select $1, unnest($2::uuid[]), 'funded'`, [o.id, free]);
    await db.query(`update orders set status='paid', paid_at=now(), site_day_id=$2, hold_expires_at=null where id=$1`, [o.id, seats[0].site_day_id]);
    await db.query(`update payment set status='captured' where id=$1`, [r.payment_id]);
    await db.query(`update review_case set status='allocated', note=$2, resolved_at=now() where id=$1`, [caseId, note]);
    await audit(db, a, 'تخصيص تحصيل متأخر بموافقة المتبرع', o.ref, { code, note });
  });
}
/** استرداد تبرع مكتمل. يحرر المواضع إن لم يُسجّل تجهيز بعد، ولا يغيّر أرقام الميدان أبدًا. */
export async function refundOrder(a: Actor, paymentId: string, externalRef: string, note: string) {
  need(a, 'finance');
  if (!externalRef.trim()) throw new AppError('invalid', 'مرجع الاسترداد مطلوب.', 422);
  await tx(async (db) => {
    const f = await one(db, 'select order_id from payment where id = $1', [paymentId]);
    const o = f && (await one(db, 'select * from orders where id = $1 for update', [f.order_id]));
    const p = await one(db, 'select * from payment where id = $1 for update', [paymentId]);
    if (!o || p?.status !== 'captured') throw new AppError('not_refundable', 'هذه الدفعة غير قابلة للاسترداد.', 409);
    await db.query('insert into refund (payment_id, amount_halalas, external_ref, note) values ($1,$2,$3,$4)', [paymentId, p.amount_halalas, externalRef.trim(), note]);
    await db.query(`update payment set status='refunded' where id=$1`, [paymentId]);
    await db.query(`update orders set status='refunded' where id=$1`, [o.id]);
    const prepared = await one(db, 'select 1 from field_report where site_day_id = $1 limit 1', [o.site_day_id]);
    if (!prepared) await db.query(`update allocation set state='refunded' where order_id=$1 and state='funded'`, [o.id]);
    await audit(db, a, 'تسجيل استرداد', o.ref, { externalRef, seatsReleased: !prepared });
  });
}
export const auditLog = () => rows(pool(), 'select * from audit_log order by id desc limit 200');

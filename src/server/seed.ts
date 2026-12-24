import { randomUUID } from 'node:crypto';
import { rows, tx, type Db } from './db';
import { isProd } from './env';
import { orderToken, tokenHash } from './orders';
import { hashPassword } from './passwords';

/** [مموّل، معلّق] لكل سُفرة؛ والسُّفرة ٥ مغلقة دائمًا. */
const PATTERNS: [number, number][][] = [
  [[15, 0], [0, 0], [20, 0], [8, 2], [4, 0], [12, 0]],
  [[5, 0], [20, 0], [0, 0], [0, 0], [4, 0], [18, 0]],
  [[0, 0], [0, 0], [0, 0], [10, 0], [0, 0], [0, 0]],
  [[20, 0], [20, 0], [19, 0], [20, 0], [0, 0], [20, 0]],
];
/** مواضع التمويل متناثرة كما يختارها الناس، لا مرصوصة من الأول. */
const LAST_FREE = [3, 8, 12, 13, 18];
const FILL_ORDER = [...Array.from({ length: 20 }, (_, i) => ((i * 7) % 20) + 1).filter((n) => !LAST_FREE.includes(n)), ...LAST_FREE];
export const DEMO_PASSWORD = () => process.env.DEMO_ADMIN_PASSWORD ?? 'sufra-demo-2027';

async function demoOrder(db: Db, campaignId: string, siteDayId: string | null, seatIds: string[], n: number, held = false) {
  const id = randomUUID();
  await db.query(`insert into orders (id, ref, token_hash, campaign_id, site_day_id, mode, status, meal_count, unit_price_halalas, total_halalas, currency,
      idempotency_key, request_hash, hold_expires_at, is_demo, paid_at)
    values ($1,$2,$3,$4,$5,$6,$7,$8,1500,$9,'SAR',$10,'seed', $11, true, $12)`,
    [id, 'SL-' + tokenHash(id).slice(0, 8).toUpperCase(), tokenHash(orderToken(id)), campaignId, siteDayId, siteDayId ? 'direct' : 'shared',
      held ? 'held' : 'paid', n, n * 1500, 'seed-' + id, held ? new Date(Date.now() + 864e5) : null, held ? null : new Date()]);
  if (seatIds.length) await db.query(`insert into allocation (order_id, seat_id, state, expires_at) select $1, unnest($2::uuid[]), $3, $4`,
    [id, seatIds, held ? 'held' : 'funded', held ? new Date(Date.now() + 864e5) : null]);
  if (!held) await db.query(`insert into payment (order_id, attempt, provider, provider_ref, amount_halalas, currency, status, captured_at)
    values ($1, 1, 'seed', $2, $3, 'SAR', 'captured', now())`, [id, 'seed_' + id, n * 1500]);
}

/** يعيد بناء بيانات العرض وحدها. يرفض العمل في الإنتاج، ولا يمس أي حملة غير موسومة تجريبية. */
export async function seedDemo() {
  if (isProd()) throw new Error('بيانات العرض ممنوعة في الإنتاج');
  await tx(async (db) => {
    await db.query('select pg_advisory_xact_lock(4021)');
    await db.query('delete from allocation where order_id in (select o.id from orders o join campaign c on c.id = o.campaign_id where c.is_demo)');
    await db.query('delete from review_case where order_id is null or order_id in (select o.id from orders o join campaign c on c.id = o.campaign_id where c.is_demo)');
    await db.query('delete from campaign where is_demo');
    await db.query('truncate mock_payment');
    await db.query(`delete from payment_event where provider = 'mock'`);
    const campaign = async (slug: string, mode: string, goal: number) => (await rows(db, `insert into campaign
        (slug, org_name, campaign_name, product_name, mode, meal_price_halalas, default_capacity, shared_goal, is_demo, live, schedule_approved)
        values ($1,'جمعية سلام','إفطار رمضان','سُفرة سلام',$2,1500,20,$3,true,true,true) returning id`, [slug, mode, goal]))[0].id as string;
    const c = await campaign('salam', 'direct', 0);
    const shared = await campaign('salam-shared', 'shared', 2000);
    for (const n of [240, 120, 60, 4]) await demoOrder(db, shared, null, [], n);

    const sites = await rows(db, `insert into site (campaign_id, slug, name, district, city, sort) values
      ($1,'sinaiyah-a','الموقع أ','الصناعية الثانية','الدمام',1), ($1,'sinaiyah-b','الموقع ب','الصناعية الثانية','الدمام',2) returning id, slug`, [c]);
    const riyadhToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
    for (let d = 0; d < 4; d++) {
      const date = new Date(Date.parse(`${riyadhToday}T00:00:00Z`) + d * 864e5).toISOString().slice(0, 10);
      const day = (await rows(db, `insert into day (campaign_id, date, label, approved) values ($1,$2,$3,true) returning id`,
        [c, date, `اليوم التجريبي ${'١٢٣٤'[d]}`]))[0].id;
      for (const [si, site] of sites.entries()) {
        // اليوم الأول أُغلق استقبال طلبه؛ وبقية الأيام تغلق الثانية ظهرًا بتوقيت الرياض
        const closes = d === 0 ? new Date(Date.now() - 36e5) : new Date(`${date}T14:00:00+03:00`);
        const sd = (await rows(db, 'insert into site_day (site_id, day_id, closes_at) values ($1,$2,$3) returning id', [site.id, day, closes]))[0].id;
        const pattern = d === 0 ? PATTERNS[3] : PATTERNS[(d - 1 + si) % 3];
        for (const [ti, [funded, held]] of pattern.entries()) {
          const t = (await rows(db, 'insert into iftar_table (site_day_id, number, code, closed) values ($1,$2,$3,$4) returning id',
            [sd, ti + 1, `demo-${'ab'[si]}${d + 1}-${ti + 1}`, ti === 4]))[0].id;
          const seats = (await rows(db, 'insert into seat (table_id, number) select $1, generate_series(1, 20) returning id, number', [t]))
            .sort((a, b) => FILL_ORDER.indexOf(a.number) - FILL_ORDER.indexOf(b.number)).map((s) => s.id as string);
          if (funded) await demoOrder(db, c, sd, seats.slice(0, funded), funded);
          if (held) await demoOrder(db, c, sd, seats.slice(funded, funded + held), held, true);
        }
        if (d === 0) await db.query(`insert into field_report (site_day_id, stage, meals, evidence) values ($1,'prepared',99,'تسجيل تجريبي')`, [sd]);
      }
    }
    await db.query('delete from admin_user where is_demo');
    for (const [u, name, role] of [['manager', 'مدير تجريبي', 'manager'], ['finance', 'مالية تجريبية', 'finance'], ['field', 'مشرف ميداني تجريبي', 'field']])
      await db.query('insert into admin_user (username, display_name, role, password_hash, is_demo) values ($1,$2,$3,$4,true)', [u, name, role, hashPassword(DEMO_PASSWORD())]);
  });
}

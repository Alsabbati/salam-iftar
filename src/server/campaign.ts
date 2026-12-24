import type { Alternative, Availability, CampaignView, PublicTable, Seat, TableView } from '@/domain/types';
import { one, rows, type Db } from './db';
import { isProd, providerName } from './env';
import { AppError } from './errors';

export interface CampaignRow {
  id: string; slug: string; org_name: string; campaign_name: string; product_name: string; logo_url: string | null;
  mode: 'direct' | 'shared'; currency: string; meal_price_halalas: number; default_capacity: number; hold_minutes: number;
  shared_goal: number; is_demo: boolean; live: boolean; license_no: string | null; approved_channel: string | null;
  privacy_url: string | null; refund_url: string | null; contact: string | null; schedule_approved: boolean;
  gateway_verified_at: Date | null;
}
/** حالة الموضع كما تظهر للعامة. الحجز المنتهي متاح حتى قبل أن تمر عليه مهمة التحرير. */
export const SEAT_STATE = `case when a.state = 'funded' then 'funded'
  when a.state = 'held' and a.expires_at > now() then 'held' else 'available' end`;
export const ACTIVE_ALLOC = `left join allocation a on a.seat_id = s.id and a.state in ('held','funded')`;

export async function findCampaign(db: Db, slug?: string | null): Promise<CampaignRow> {
  const c = await one<CampaignRow>(db, 'select * from campaign where slug = $1', [slug || process.env.CAMPAIGN_SLUG || 'salam']);
  if (!c || (isProd() && c.is_demo)) throw new AppError('campaign_not_found', 'هذه الحملة غير متاحة.', 404);
  return c;
}

/** ما ينقص قبل السماح بالتحصيل. قائمة فارغة تعني أن الحملة جاهزة. */
export function readinessGaps(c: CampaignRow): string[] {
  if (!isProd()) return [];
  const gaps: string[] = [];
  if (c.is_demo) gaps.push('بيانات عرض تجريبية');
  if (!c.logo_url) gaps.push('شعار الجمعية');
  if (!c.license_no) gaps.push('بيانات التصريح');
  if (!c.approved_channel) gaps.push('القناة المعتمدة لجمع التبرعات');
  if (!c.privacy_url) gaps.push('سياسة الخصوصية');
  if (!c.refund_url) gaps.push('سياسة الاسترداد');
  if (!c.contact) gaps.push('وسيلة التواصل');
  if (!c.schedule_approved) gaps.push('اعتماد جدول رمضان والأسعار');
  if (!c.gateway_verified_at) gaps.push('التحقق من ربط بوابة الدفع');
  if (['mock', 'none'].includes(providerName())) gaps.push('مزود الدفع');
  if (!c.live) gaps.push('تفعيل الحملة من المدير');
  return gaps;
}

export async function campaignView(db: Db, slug?: string | null): Promise<CampaignView> {
  const c = await findCampaign(db, slug);
  const [sites, days, siteDays, shared] = [
    await rows(db, 'select * from site where campaign_id = $1 order by sort, name', [c.id]),
    await rows(db, 'select * from day where campaign_id = $1 and approved order by date', [c.id]),
    await rows(db, `select sd.id, sd.site_id, sd.day_id, sd.closes_at,
        (not sd.closed and not si.closed and sd.closes_at > now()) as open,
        coalesce(sd.price_halalas, $2) as price,
        count(s.id) filter (where not t.closed and ${SEAT_STATE} = 'available')::int as available
      from site_day sd join site si on si.id = sd.site_id join day d on d.id = sd.day_id and d.approved
      left join iftar_table t on t.site_day_id = sd.id left join seat s on s.table_id = t.id and not s.retired
      ${ACTIVE_ALLOC} where si.campaign_id = $1 group by sd.id, si.id, d.id order by d.date, si.sort`, [c.id, c.meal_price_halalas]),
    await sharedTotals(db, c.id),
  ];
  const gaps = readinessGaps(c);
  const direct = c.mode === 'direct';
  return {
    slug: c.slug, orgName: c.org_name, campaignName: c.campaign_name, productName: c.product_name, logoUrl: c.logo_url,
    mode: c.mode, currency: c.currency, mealPriceHalalas: c.meal_price_halalas, defaultCapacity: c.default_capacity,
    isDemo: !isProd(), live: gaps.length === 0, notLiveReasons: isProd() ? [] : gaps, holdMinutes: c.hold_minutes,
    sharedGoal: direct ? 0 : c.shared_goal, sharedFunded: direct ? 0 : shared.funded, sharedHeld: direct ? 0 : shared.held,
    license: c.license_no, contact: c.contact, privacyUrl: c.privacy_url, refundUrl: c.refund_url,
    // في التمويل المشترك لا تُرسل المواقع والأيام أصلًا، حتى لا يظهر وعد بتخصيص
    sites: direct ? sites.map((s) => ({
      id: s.id, slug: s.slug, name: s.name, district: s.district, city: s.city, closed: s.closed,
      photoUrl: s.photo_approved ? s.photo_url : null,
    })) : [],
    days: direct ? days.map((d) => ({ id: d.id, date: d.date, label: d.label })) : [],
    siteDays: direct ? siteDays.map((d) => ({
      id: d.id, siteId: d.site_id, dayId: d.day_id, closesAt: d.closes_at.toISOString(), open: d.open,
      available: d.available, unitPriceHalalas: d.price,
    })) : [],
  };
}

export async function sharedTotals(db: Db, campaignId: string) {
  return (await one<{ funded: number; held: number }>(db, `select
     coalesce(sum(meal_count) filter (where status = 'paid'), 0)::int as funded,
     coalesce(sum(meal_count) filter (where status in ('held','pending_payment','failed') and hold_expires_at > now()), 0)::int as held
     from orders where campaign_id = $1 and mode = 'shared'`, [campaignId]))!;
}

export async function availability(db: Db, siteDayId: string): Promise<Availability> {
  const sd = await one(db, `select sd.*, si.campaign_id, coalesce(sd.price_halalas, c.meal_price_halalas) as price, c.is_demo, c.mode,
      (not sd.closed and not si.closed and sd.closes_at > now()) as open
      from site_day sd join site si on si.id = sd.site_id join day d on d.id = sd.day_id and d.approved
      join campaign c on c.id = si.campaign_id where sd.id = $1`, [siteDayId]);
  if (!sd || sd.mode !== 'direct' || (isProd() && sd.is_demo)) throw new AppError('site_day_not_found', 'هذا الموقع أو اليوم غير متاح.', 404);
  const list = await rows(db, `select t.id as table_id, t.code, t.number as table_number, t.closed, s.id, s.number, ${SEAT_STATE} as state
      from iftar_table t join seat s on s.table_id = t.id and not s.retired ${ACTIVE_ALLOC}
      where t.site_day_id = $1 order by t.number, s.number`, [siteDayId]);
  const map = new Map<string, TableView>();
  for (const r of list) {
    let t = map.get(r.table_id);
    if (!t) map.set(r.table_id, (t = { id: r.table_id, code: r.code, number: r.table_number, closed: r.closed, capacity: 0, seats: [] }));
    t.seats.push({ id: r.id, number: r.number, state: r.state } as Seat);
    t.capacity++;
  }
  return {
    siteDayId, siteId: sd.site_id, dayId: sd.day_id, open: sd.open, closesAt: sd.closes_at.toISOString(),
    unitPriceHalalas: sd.price, tables: [...map.values()], asOf: new Date().toISOString(),
  };
}

export async function publicTable(db: Db, code: string): Promise<PublicTable> {
  const t = await one(db, `select t.id, t.code, t.number, t.closed, t.site_day_id, si.name as site_name, si.slug as site_slug, si.city,
      d.date, d.label, c.slug as campaign, c.is_demo, c.mode, coalesce(sd.price_halalas, c.meal_price_halalas) as price,
      (not t.closed and not sd.closed and not si.closed and sd.closes_at > now()) as open,
      count(s.id)::int as capacity,
      count(*) filter (where ${SEAT_STATE} = 'funded')::int as funded, count(*) filter (where ${SEAT_STATE} = 'held')::int as held
      from iftar_table t join site_day sd on sd.id = t.site_day_id join site si on si.id = sd.site_id
      join day d on d.id = sd.day_id and d.approved join campaign c on c.id = si.campaign_id
      join seat s on s.table_id = t.id and not s.retired ${ACTIVE_ALLOC}
      where t.code = $1 group by t.id, sd.id, si.id, d.id, c.id`, [code]);
  if (!t || t.mode !== 'direct' || (isProd() && t.is_demo)) throw new AppError('table_not_found', 'لم نجد هذه السُّفرة.', 404);
  return {
    code: t.code, number: t.number, capacity: t.capacity, funded: t.funded, held: t.held, remaining: t.capacity - t.funded,
    siteDayId: t.site_day_id, siteName: t.site_name, siteSlug: t.site_slug, city: t.city, date: t.date, dayLabel: t.label,
    complete: t.funded === t.capacity, open: t.open, campaignSlug: t.campaign, unitPriceHalalas: t.price,
  };
}

/** أقرب بديل يتسع للعدد: اليوم والموقع نفساهما، ثم الموقع نفسه في يوم آخر، ثم اليوم نفسه في موقع آخر. */
export async function findAlternative(db: Db, siteDayId: string, meals: number): Promise<Alternative | null> {
  const r = await one(db, `with base as (select sd.id, sd.site_id, d.date, si.campaign_id, d.id as day_id
        from site_day sd join day d on d.id = sd.day_id join site si on si.id = sd.site_id where sd.id = $1)
      select sd.id, si.name, d.date, d.label, coalesce(sd.price_halalas, c.meal_price_halalas) as price,
        count(s.id) filter (where ${SEAT_STATE} = 'available')::int as free
      from base b join site si on si.campaign_id = b.campaign_id and not si.closed join campaign c on c.id = si.campaign_id
      join site_day sd on sd.site_id = si.id and not sd.closed and sd.closes_at > now()
      join day d on d.id = sd.day_id and d.approved
      join iftar_table t on t.site_day_id = sd.id and not t.closed join seat s on s.table_id = t.id and not s.retired ${ACTIVE_ALLOC}
      group by sd.id, si.id, d.id, c.id, b.id, b.site_id, b.date
      having count(s.id) filter (where ${SEAT_STATE} = 'available') > 0
      order by (count(s.id) filter (where ${SEAT_STATE} = 'available') >= $2) desc, (sd.id = b.id) desc, (si.id = b.site_id) desc, abs(d.date - b.date), si.sort
      limit 1`, [siteDayId, meals]);
  if (!r) return null;
  const n = Math.min(meals, r.free);
  return { siteDayId: r.id, siteName: r.name, date: r.date, dayLabel: r.label, mealCount: n, unitPriceHalalas: r.price, totalHalalas: n * r.price };
}

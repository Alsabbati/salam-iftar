import type { Availability, CampaignView } from '@/domain/types';
import { availability, campaignView } from './campaign';
import { pool } from './db';

export type Query = Record<string, string | string[] | undefined>;
const str = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined);

/** يقرأ الروابط المباشرة: ?site=sinaiyah-a&day=2027-02-10&table=3 */
export async function donorData(q: Query, siteDayId?: string): Promise<{ campaign: CampaignView; availability: Availability | null; focusCode: string | null }> {
  const campaign = await campaignView(pool(), str(q.campaign));
  if (campaign.mode === 'shared' || !campaign.siteDays.length) return { campaign, availability: null, focusCode: null };
  const site = campaign.sites.find((s) => s.slug === str(q.site)), day = campaign.days.find((d) => d.date === str(q.day));
  const matches = campaign.siteDays.filter((x) => (!site || x.siteId === site.id) && (!day || x.dayId === day.id));
  const pick = siteDayId ?? (matches.find((x) => x.open && x.available) ?? matches[0] ?? campaign.siteDays.find((x) => x.open && x.available) ?? campaign.siteDays[0]).id;
  const a = await availability(pool(), pick);
  return { campaign, availability: a, focusCode: a.tables.find((t) => String(t.number) === str(q.table))?.code ?? null };
}

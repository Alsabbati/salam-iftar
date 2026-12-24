import { AppError } from '@/server/errors';
import { donorData, type Query } from '@/server/page-data';
import { DonorScreen } from '@/ui/NextScreens';
import { Closed } from './closed';
export const dynamic = 'force-dynamic';
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  try {
    const d = await donorData(await searchParams);
    return d.campaign.live || d.campaign.isDemo ? <DonorScreen {...d} /> : <Closed />;
  } catch (e) { if (e instanceof AppError) return <Closed />; throw e; }
}

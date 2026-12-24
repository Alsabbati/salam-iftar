import { embedOrigins } from '@/server/env';
import { AppError } from '@/server/errors';
import { donorData, type Query } from '@/server/page-data';
import { DonorScreen } from '@/ui/NextScreens';
import { Closed } from '../closed';
export const dynamic = 'force-dynamic';
export default async function Page({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams;
  // لا تُرسل رسائل الارتفاع إلا لأصل مسجل في القائمة المسموحة
  const parentOrigin = embedOrigins().find((o) => o === q.origin) ?? null;
  try {
    const d = await donorData(q);
    return d.campaign.live || d.campaign.isDemo ? <DonorScreen {...d} embed parentOrigin={parentOrigin} /> : <Closed />;
  } catch (e) { if (e instanceof AppError) return <Closed />; throw e; }
}

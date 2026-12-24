import { publicTable } from '@/server/campaign';
import { pool } from '@/server/db';
import { AppError } from '@/server/errors';
import { donorData } from '@/server/page-data';
import { DonorScreen } from '@/ui/NextScreens';
import { Closed } from '../../closed';
export const dynamic = 'force-dynamic';
// العدد لا يوضع في وصف المعاينة لأن واتساب يخزّنه، فيصبح قديمًا
export const metadata = { title: 'سُفرة إفطار | جمعية سلام', description: 'افتح السُّفرة لترى المتبقي عليها الآن.' };
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  try {
    const linked = await publicTable(pool(), (await params).code);
    const d = await donorData({ campaign: linked.campaignSlug }, linked.siteDayId);
    return <DonorScreen {...d} linked={linked} />;
  } catch (e) { if (e instanceof AppError) return <Closed title="لم نجد هذه السُّفرة" text="تأكد من الرابط، أو افتح صفحة الحملة لاختيار سُفرة أخرى." />; throw e; }
}

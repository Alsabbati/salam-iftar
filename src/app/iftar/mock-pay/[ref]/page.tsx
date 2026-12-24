import { AppError } from '@/server/errors';
import { mockInfo } from '@/server/mock-scenarios';
import { MockScreen } from '@/ui/NextScreens';
import { Closed } from '../../closed';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'محاكي الدفع' };
export default async function Page({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  try { return <MockScreen payRef={ref} info={await mockInfo(ref)} />; }
  catch (e) { if (e instanceof AppError) return <Closed title="الصفحة غير متاحة" text={e.message} />; throw e; }
}

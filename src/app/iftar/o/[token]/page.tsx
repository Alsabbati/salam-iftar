import { pool } from '@/server/db';
import { AppError } from '@/server/errors';
import { orderIdByToken, orderView } from '@/server/orders';
import { OrderScreen } from '@/ui/NextScreens';
import { Closed } from '../../closed';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'متابعة المساهمة | جمعية سلام' };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  try { return <OrderScreen token={token} initial={await orderView(pool(), await orderIdByToken(pool(), token))} />; }
  catch (e) { if (e instanceof AppError) return <Closed title="لم نجد هذه العملية" text="تأكد من نسخ رابط المتابعة كاملًا." />; throw e; }
}

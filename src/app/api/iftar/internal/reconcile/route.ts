import { timingSafeEqual } from 'node:crypto';
import { secret } from '@/server/env';
import { AppError } from '@/server/errors';
import { handle } from '@/server/http';
import { releaseExpired } from '@/server/orders';
import { reconcile } from '@/server/payments';
/** تستدعيها مهمة مجدولة كل دقيقة أو نحوها. */
export const POST = (req: Request) => handle(async () => {
  const a = Buffer.from(req.headers.get('authorization') ?? ''), b = Buffer.from(`Bearer ${secret('INTERNAL_TASK_SECRET')}`);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new AppError('unauthorized', 'غير مصرح.', 401);
  return { settled: await reconcile(), released: await releaseExpired() };
});

import { AppError } from '@/server/errors';
import { appEnv } from '@/server/env';
import { handle } from '@/server/http';
import { seedDemo } from '@/server/seed';
export const POST = (req: Request) => handle(async () => {
  const host = (req.headers.get('host') ?? '').replace(/:\d+$/, '');
  if (appEnv() === 'production' || process.env.ALLOW_DEMO_RESET !== 'true' || !['localhost', '127.0.0.1'].includes(host) || !req.headers.get('content-type')?.includes('json'))
    throw new AppError('not_found', 'غير متاح.', 404);
  await seedDemo();
  return { ok: true };
});

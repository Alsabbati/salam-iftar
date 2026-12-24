import { handle } from '@/server/http';
import { startPayment } from '@/server/payments';
export const POST = (_: Request, ctx: { params: Promise<{ token: string }> }) => handle(async () => startPayment((await ctx.params).token));

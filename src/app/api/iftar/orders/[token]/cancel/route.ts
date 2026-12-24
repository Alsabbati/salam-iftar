import { handle } from '@/server/http';
import { cancelOrder } from '@/server/payments';
export const POST = (_: Request, ctx: { params: Promise<{ token: string }> }) => handle(async () => cancelOrder((await ctx.params).token));

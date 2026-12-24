import { pool } from '@/server/db';
import { handle } from '@/server/http';
import { orderIdByToken, orderView } from '@/server/orders';
export const GET = (_: Request, ctx: { params: Promise<{ token: string }> }) =>
  handle(async () => orderView(pool(), await orderIdByToken(pool(), (await ctx.params).token)));

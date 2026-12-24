import { publicTable } from '@/server/campaign';
import { pool } from '@/server/db';
import { handle } from '@/server/http';
export const GET = (_: Request, ctx: { params: Promise<{ code: string }> }) => handle(async () => publicTable(pool(), (await ctx.params).code));

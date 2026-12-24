import { body, handle } from '@/server/http';
import { mockInfo, runScenario, type Scenario } from '@/server/mock-scenarios';
type Ctx = { params: Promise<{ ref: string }> };
export const GET = (_: Request, ctx: Ctx) => handle(async () => mockInfo((await ctx.params).ref));
export const POST = (req: Request, ctx: Ctx) => handle(async () => runScenario((await ctx.params).ref, (await body<{ scenario: Scenario }>(req)).scenario));

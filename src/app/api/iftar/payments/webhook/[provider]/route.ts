import { handle } from '@/server/http';
import { applyEvent } from '@/server/payments';
import { getProvider } from '@/server/providers';
export const POST = (req: Request, ctx: { params: Promise<{ provider: string }> }) => handle(async () => {
  const p = getProvider((await ctx.params).provider);
  const event = await p.verifyWebhook(await req.text(), req.headers);
  return { received: true, outcome: await applyEvent(p.name, event) };
});

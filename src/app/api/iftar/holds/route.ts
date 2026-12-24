import type { HoldRequest, HoldResponse } from '@/domain/types';
import { pool } from '@/server/db';
import { appUrl } from '@/server/env';
import { body, clientKey, handle, limit } from '@/server/http';
import { createHold, orderView } from '@/server/orders';
export const POST = (req: Request) => handle(async (): Promise<HoldResponse> => {
  limit(`hold:${clientKey(req)}`, 30);
  const { orderId, token } = await createHold(await body<HoldRequest>(req));
  return { token, followUrl: `${appUrl()}/iftar/o/${token}`, order: await orderView(pool(), orderId) };
});

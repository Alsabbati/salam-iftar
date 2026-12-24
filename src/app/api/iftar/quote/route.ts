import { body, handle } from '@/server/http';
import { quote } from '@/server/orders';
export const POST = (req: Request) => handle(async () => quote(await body(req)));

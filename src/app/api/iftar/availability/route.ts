import { availability } from '@/server/campaign';
import { pool } from '@/server/db';
import { handle } from '@/server/http';
export const GET = (req: Request) => handle(() => availability(pool(), new URL(req.url).searchParams.get('siteDay') ?? ''));

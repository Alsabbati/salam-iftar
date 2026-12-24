import { campaignView } from '@/server/campaign';
import { pool } from '@/server/db';
import { handle } from '@/server/http';
export const GET = (req: Request) => handle(() => campaignView(pool(), new URL(req.url).searchParams.get('campaign')));

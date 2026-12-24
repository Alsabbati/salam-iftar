import { AppError } from './errors';

const headers = { 'cache-control': 'no-store' };
export const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
export async function handle(fn: () => Promise<unknown>): Promise<Response> {
  try {
    return json(await fn());
  } catch (e) {
    if (e instanceof AppError) return json({ error: { code: e.code, message: e.message, ...e.extra } }, e.status);
    if ((e as any)?.code === '22P02') return json({ error: { code: 'invalid_request', message: 'المعرّف غير صالح.' } }, 422);
    console.error(e);
    return json({ error: { code: 'server_error', message: 'تعذر إتمام الطلب. لم يُخصم منك شيء بهذه الخطوة. أعد المحاولة بعد قليل.' } }, 500);
  }
}
export async function body<T>(req: Request): Promise<T> {
  if (!req.headers.get('content-type')?.includes('application/json')) throw new AppError('invalid_request', 'أرسل الطلب بصيغة JSON.', 415);
  const raw = await req.text();
  if (raw.length > 64_000) throw new AppError('too_large', 'الطلب أكبر من المسموح.', 413);
  try { return JSON.parse(raw) as T; } catch { throw new AppError('invalid_request', 'صيغة الطلب غير صالحة.', 400); }
}
/** حد بسيط داخل العملية. في الإنتاج يُضاف حد على مستوى الجدار أو الوكيل العكسي. */
const hits = new Map<string, { n: number; reset: number }>();
export function limit(key: string, max: number, windowMs = 60_000) {
  const now = Date.now();
  if (hits.size > 10_000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  const h = hits.get(key);
  if (!h || h.reset < now) return void hits.set(key, { n: 1, reset: now + windowMs });
  if (++h.n > max) throw new AppError('rate_limited', 'محاولات كثيرة متتابعة. انتظر دقيقة ثم أعد المحاولة.', 429);
}
export const clientKey = (req: Request) => req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local';

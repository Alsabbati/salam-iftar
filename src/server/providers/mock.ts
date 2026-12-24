import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { one, pool } from '../db';
import { appUrl, isProd, secret } from '../env';
import { AppError } from '../errors';
import type { PaymentProvider, VerifiedEvent } from './types';

const sign = (ts: string, body: string) => createHmac('sha256', secret('MOCK_WEBHOOK_SECRET')).update(`${ts}.${body}`).digest('hex');
const guard = () => { if (isProd()) throw new Error('محاكي الدفع معطّل في الإنتاج'); };

export const mockProvider: PaymentProvider = {
  name: 'mock',
  async createSession(i) {
    guard();
    const providerRef = 'mock_' + createHash('sha256').update(i.idempotencyKey + secret('MOCK_WEBHOOK_SECRET')).digest('hex').slice(0, 32);
    await pool().query(`insert into mock_payment (provider_ref, amount_halalas, currency, return_url) values ($1,$2,$3,$4) on conflict do nothing`,
      [providerRef, i.amountHalalas, i.currency, i.returnUrl]);
    return { providerRef, checkoutUrl: `${appUrl()}/iftar/mock-pay/${providerRef}` };
  },
  async verifyWebhook(raw, headers) {
    guard();
    const ts = headers.get('x-mock-timestamp') ?? '';
    const given = Buffer.from(headers.get('x-mock-signature') ?? '', 'hex');
    const good = Buffer.from(sign(ts, raw), 'hex');
    if (given.length !== good.length || !timingSafeEqual(given, good) || Math.abs(Date.now() - Number(ts)) > 300_000)
      throw new AppError('invalid_signature', 'توقيع الإشعار غير صحيح.', 401);
    return JSON.parse(raw) as VerifiedEvent;
  },
  async getPayment(ref) {
    guard();
    const p = await one(pool(), 'select * from mock_payment where provider_ref = $1', [ref]);
    if (!p) throw new AppError('unknown_payment', 'عملية غير معروفة لدى المحاكي.', 404);
    return { providerRef: ref, status: p.outcome === 'open' ? 'pending' : p.outcome, amountHalalas: p.settled_amount_halalas ?? p.amount_halalas, currency: p.currency };
  },
};

/** يسجل نتيجة العملية لدى «المزود» كما لو أن المتبرع أتمها هناك. */
export async function mockSettle(ref: string, outcome: 'captured' | 'failed' | 'cancelled', amount?: number) {
  guard();
  await pool().query(`update mock_payment set outcome = $2, settled_amount_halalas = $3 where provider_ref = $1 and outcome = 'open'`, [ref, outcome, amount ?? null]);
}
export async function mockSignedEvent(ref: string, eventId: string = randomUUID()) {
  guard();
  const p = await mockProvider.getPayment(ref);
  const body = JSON.stringify({ eventId, ...p } satisfies VerifiedEvent);
  const ts = String(Date.now());
  return { body, headers: { 'content-type': 'application/json', 'x-mock-timestamp': ts, 'x-mock-signature': sign(ts, body) } };
}

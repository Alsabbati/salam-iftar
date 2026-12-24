import { randomUUID } from 'node:crypto';
import { one, pool, tx } from './db';
import { isProd } from './env';
import { AppError } from './errors';
import { orderToken, tokenHash } from './orders';
import { applyEvent } from './payments';
import { mockProvider, mockSettle, mockSignedEvent } from './providers/mock';

export type Scenario = 'success' | 'fail' | 'cancel' | 'delay' | 'duplicate' | 'silent' | 'mismatch' | 'late';
const deliver = async (ref: string, eventId?: string) => {
  const e = await mockSignedEvent(ref, eventId);
  return applyEvent('mock', await mockProvider.verifyWebhook(e.body, new Headers(e.headers)));
};
export async function mockInfo(ref: string) {
  if (isProd()) throw new AppError('not_found', 'غير متاح.', 404);
  const p = await one(pool(), `select m.*, o.ref, o.meal_count from mock_payment m join payment p on p.provider_ref = m.provider_ref join orders o on o.id = p.order_id where m.provider_ref = $1`, [ref]);
  if (!p) throw new AppError('not_found', 'جلسة الدفع التجريبية غير موجودة.', 404);
  return { orderRef: p.ref as string, amountHalalas: p.amount_halalas as number, meals: p.meal_count as number, open: p.outcome === 'open', returnUrl: p.return_url as string };
}
/** «متبرع آخر» يأخذ المواضع بعد انتهاء الحجز، لعرض مسار التحصيل المتأخر. */
async function loseHoldToSomeoneElse(ref: string) {
  await tx(async (db) => {
    const o = await one(db, `select o.* from orders o join payment p on p.order_id = o.id where p.provider_ref = $1 for update of o`, [ref]);
    if (!o || o.mode !== 'direct') return;
    await db.query(`update orders set hold_expires_at = now() - interval '1 second', status = 'expired' where id = $1`, [o.id]);
    await db.query(`update allocation set state = 'released' where order_id = $1 and state = 'held'`, [o.id]);
    const id = randomUUID();
    await db.query(`insert into orders (id, ref, token_hash, campaign_id, site_day_id, mode, status, meal_count, unit_price_halalas, total_halalas, currency, idempotency_key, request_hash, is_demo, paid_at)
      select $1, $2, $3, campaign_id, site_day_id, mode, 'paid', meal_count, unit_price_halalas, total_halalas, currency, $4, 'seed', true, now() from orders where id = $5`,
      [id, 'SL-' + tokenHash(id).slice(0, 8).toUpperCase(), tokenHash(orderToken(id)), 'mock-other-' + id, o.id]);
    await db.query(`insert into allocation (order_id, seat_id, state) select $1, seat_id, 'funded' from allocation where order_id = $2`, [id, o.id]);
  });
}
export async function runScenario(ref: string, s: Scenario): Promise<{ returnUrl: string }> {
  const info = await mockInfo(ref);
  if (info.open) switch (s) {
    case 'success': await mockSettle(ref, 'captured'); await deliver(ref); break;
    case 'duplicate': { await mockSettle(ref, 'captured'); const id = randomUUID(); await deliver(ref, id); await deliver(ref, id); await deliver(ref); break; }
    case 'fail': await mockSettle(ref, 'failed'); await deliver(ref); break;
    case 'cancel': await mockSettle(ref, 'cancelled'); await deliver(ref); break;
    case 'mismatch': await mockSettle(ref, 'captured', info.amountHalalas - 500); await deliver(ref); break;
    case 'late': await loseHoldToSomeoneElse(ref); await mockSettle(ref, 'captured'); await deliver(ref); break;
    case 'delay': await mockSettle(ref, 'captured'); setTimeout(() => deliver(ref).catch((e) => console.error('mock delay', e.message)), 8000); break;
    case 'silent': break; // عودة بلا تحصيل ولا إشعار: رابط العودة وحده لا يثبت شيئًا
    default: throw new AppError('invalid', 'سيناريو غير معروف.', 422);
  }
  return { returnUrl: info.returnUrl };
}

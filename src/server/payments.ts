import type { OrderView } from '@/domain/types';
import { findCampaign, readinessGaps, sharedTotals } from './campaign';
import { one, pool, rows, tx, type Db } from './db';
import { appUrl } from './env';
import { AppError } from './errors';
import { orderIdByToken, orderToken, orderView } from './orders';
import { getProvider } from './providers';
import type { VerifiedEvent } from './providers/types';

const lockOrder = async (db: Db, id: string) => (await one(db, 'select *, hold_expires_at <= now() as expired from orders where id = $1 for update', [id]))!;

/** يبدأ الدفع أو يعيد الجلسة المفتوحة نفسها. لا يفتح محاولة جديدة إلا بعد فشل مؤكد للسابقة. */
export async function startPayment(token: string): Promise<{ checkoutUrl: string; order: OrderView }> {
  const id = await orderIdByToken(pool(), token);
  const provider = getProvider();
  const p = await tx(async (db) => {
    const o = await lockOrder(db, id);
    const c = await one(db, 'select slug from campaign where id = $1', [o.campaign_id]);
    if (readinessGaps(await findCampaign(db, c!.slug)).length) throw new AppError('campaign_not_live', 'لم يُفتح باب التبرع لهذه الحملة بعد.', 503);
    if (['paid', 'review', 'refunded'].includes(o.status)) throw new AppError('already_settled', 'سُجلت هذه العملية من قبل، ولا حاجة لدفع جديد.', 409);
    if (o.status === 'cancelled') throw new AppError('order_cancelled', 'أُلغيت هذه العملية. ابدأ اختيارًا جديدًا.', 409);
    if (o.expired || o.status === 'expired') throw new AppError('hold_expired', 'انتهت مدة الحجز. راجع اختيارك وابدأ من جديد، ولم يُخصم منك شيء بهذه الخطوة.', 410);
    const open = await one(db, `select * from payment where order_id = $1 and status = 'initiated'`, [id]);
    if (open) return { ...open, ref: o.ref, total: o.total_halalas };
    const n = (await one(db, 'select coalesce(max(attempt), 0) + 1 as n from payment where order_id = $1', [id]))!.n;
    const created = await one(db, `insert into payment (order_id, attempt, provider, amount_halalas, currency, status)
        values ($1,$2,$3,$4,$5,'initiated') returning *`, [id, n, provider.name, o.total_halalas, o.currency]);
    await db.query(`update orders set status = 'pending_payment' where id = $1`, [id]);
    return { ...created, ref: o.ref };
  });
  if (!p.checkout_url) {
    // خارج المعاملة: طلب شبكي بمفتاح عدم تكرار ثابت، فإعادته لا تنشئ جلسة ثانية
    const s = await provider.createSession({
      idempotencyKey: `${id}:${p.attempt}`, orderRef: p.ref, amountHalalas: p.amount_halalas, currency: p.currency,
      description: 'إفطار صائم', returnUrl: `${appUrl()}/iftar/o/${orderToken(id)}?return=1`,
    });
    await pool().query('update payment set provider_ref = $2, checkout_url = $3 where id = $1', [p.id, s.providerRef, s.checkoutUrl]);
    p.checkout_url = s.checkoutUrl;
  }
  return { checkoutUrl: p.checkout_url, order: await orderView(pool(), id) };
}

export type Outcome = 'funded' | 'duplicate' | 'already_settled' | 'review' | 'failed' | 'cancelled' | 'ignored';

/** نقطة الدخول الوحيدة لتغيير حالة التحصيل، سواء جاء الخبر من إشعار أو تسوية. */
export async function applyEvent(provider: string, e: VerifiedEvent): Promise<Outcome> {
  if (!e?.eventId || !e.providerRef || !Number.isInteger(e.amountHalalas) || !e.currency) throw new AppError('invalid_event', 'إشعار غير مكتمل.', 422);
  return tx(async (db) => {
    const ins = await db.query(`insert into payment_event (provider, event_id, provider_ref, status, amount_halalas, currency, outcome)
        values ($1,$2,$3,$4,$5,$6,'processing') on conflict do nothing returning id`,
      [provider, e.eventId, e.providerRef, e.status, e.amountHalalas, e.currency]);
    if (!ins.rowCount) return 'duplicate';
    const outcome = await settle(db, provider, e);
    await db.query('update payment_event set outcome = $2 where id = $1', [ins.rows[0].id, outcome]);
    return outcome;
  });
}

async function settle(db: Db, provider: string, e: VerifiedEvent): Promise<Outcome> {
  if (e.status === 'pending') return 'ignored';
  const found = await one(db, 'select id, order_id from payment where provider = $1 and provider_ref = $2', [provider, e.providerRef]);
  const review = async (reason: string, paymentId: string | null, orderId: string | null): Promise<Outcome> => {
    await db.query(`insert into review_case (payment_id, order_id, provider, provider_ref, reason, received_halalas, currency)
        values ($1,$2,$3,$4,$5,$6,$7) on conflict do nothing`, [paymentId, orderId, provider, e.providerRef, reason, e.amountHalalas, e.currency]);
    if (paymentId) await db.query(`update payment set status = 'review', captured_at = now() where id = $1`, [paymentId]);
    return 'review';
  };
  if (!found) return e.status === 'captured' ? review('unknown_reference', null, null) : 'ignored';
  const o = await lockOrder(db, found.order_id);
  const p = (await one(db, 'select * from payment where id = $1 for update', [found.id]))!;
  if (['captured', 'review', 'refunded'].includes(p.status)) return 'already_settled';

  if (e.status !== 'captured') {
    if (p.status !== 'initiated') return 'ignored';
    await db.query('update payment set status = $2 where id = $1', [p.id, e.status]);
    if (o.status !== 'pending_payment') return 'ignored';
    await db.query('update orders set status = $2 where id = $1', [o.id, e.status]);
    // بعد الفشل يبقى الحجز حتى نهايته ليعيد المتبرع المحاولة؛ وبعد الإلغاء يُحرر فورًا
    if (e.status === 'cancelled') await db.query(`update allocation set state = 'released' where order_id = $1 and state = 'held'`, [o.id]);
    return e.status;
  }

  const isolate = async (reason: string) => {
    if (!['paid', 'refunded'].includes(o.status)) {
      await db.query(`update orders set status = 'review' where id = $1`, [o.id]);
      await db.query(`update allocation set state = 'released' where order_id = $1 and state = 'held'`, [o.id]);
    }
    return review(reason, p.id, o.id);
  };
  if (e.currency !== p.currency) return isolate('currency_mismatch');
  if (e.amountHalalas !== p.amount_halalas) return isolate('amount_mismatch');
  if (['paid', 'review', 'refunded'].includes(o.status)) return isolate('duplicate_capture');
  if (o.status === 'cancelled') return isolate('captured_after_cancel');

  if (o.mode === 'direct') {
    const ids = (await rows(db, 'select s.id from seat s join allocation a on a.seat_id = s.id where a.order_id = $1 order by s.id for update of s', [o.id])).map((r) => r.id);
    await db.query(`update allocation set state = 'released' where seat_id = any($1) and order_id <> $2 and state = 'held' and expires_at <= now()`, [ids, o.id]);
    const taken = await one(db, `select 1 from allocation where seat_id = any($1) and order_id <> $2 and state in ('held','funded') limit 1`, [ids, o.id]);
    if (taken) return isolate('late_capture');
    await db.query(`update allocation set state = 'funded', expires_at = null where order_id = $1`, [o.id]);
  } else {
    const c = (await one(db, 'select * from campaign where id = $1 for update', [o.campaign_id]))!;
    const t = await sharedTotals(db, c.id);
    const mine = o.expired ? 0 : o.meal_count;
    if (c.shared_goal && t.funded + t.held - mine + o.meal_count > c.shared_goal) return isolate('late_capture');
  }
  await db.query(`update payment set status = 'captured', captured_at = now() where id = $1`, [p.id]);
  await db.query(`update orders set status = 'paid', paid_at = now(), hold_expires_at = null where id = $1`, [o.id]);
  return 'funded';
}

export async function cancelOrder(token: string) {
  const id = await orderIdByToken(pool(), token);
  await tx(async (db) => {
    const o = await lockOrder(db, id);
    // لا يُلغى من هنا طلب فُتحت له جلسة دفع، لأن التحصيل قد يكون في الطريق
    if (o.status !== 'held' && o.status !== 'failed') throw new AppError('cannot_cancel', 'لا يمكن إلغاء العملية في حالتها الحالية.', 409);
    await db.query(`update orders set status = 'cancelled' where id = $1`, [id]);
    await db.query(`update allocation set state = 'released' where order_id = $1 and state = 'held'`, [id]);
  });
  return orderView(pool(), id);
}

/** تسوية الطلبات المعلقة: تسأل المزود عن كل دفعة لم يصل خبرها. */
export async function reconcile(minAgeSeconds = 60) {
  const open = await rows(pool(), `select provider, provider_ref from payment where status = 'initiated' and provider_ref is not null
      and created_at <= now() - make_interval(secs => $1) and created_at > now() - interval '14 days' order by created_at limit 200`, [minAgeSeconds]);
  const result: Record<string, number> = {};
  for (const p of open) {
    try {
      const s = await getProvider(p.provider).getPayment(p.provider_ref);
      const r = s.status === 'pending' ? 'pending' : await applyEvent(p.provider, { eventId: `reconcile:${p.provider_ref}:${s.status}`, ...s });
      result[r] = (result[r] ?? 0) + 1;
    } catch (e) {
      console.error('reconcile', p.provider_ref, (e as Error).message);
      result.error = (result.error ?? 0) + 1;
    }
  }
  return result;
}

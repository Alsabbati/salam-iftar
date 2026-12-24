'use server';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import * as admin from '@/server/admin';
import { appEnv, appUrl, isProd } from '@/server/env';
import { AppError } from '@/server/errors';
import { limit } from '@/server/http';
import { releaseExpired } from '@/server/orders';
import { reconcile } from '@/server/payments';
import { seedDemo } from '@/server/seed';
import { COOKIE, requireActor } from './session';

const obj = (f: FormData) => Object.fromEntries([...f].filter(([k]) => !k.startsWith('$'))) as Record<string, string>;
async function run(f: FormData, ok: string, fn: (a: admin.Actor, v: Record<string, string>) => Promise<unknown>) {
  const a = await requireActor();
  const v = obj(f);
  const back = /^\/admin[\w\-/?=&%.]*$/.test(v.back ?? '') ? v.back : '/admin';
  let q: string;
  try { await fn(a, v); q = 'ok=' + encodeURIComponent(ok); }
  catch (e) {
    if (!(e instanceof AppError)) console.error(e);
    q = 'err=' + encodeURIComponent(e instanceof AppError ? e.message : (e as any)?.code === '23505' ? 'القيمة موجودة من قبل.' : 'تعذر حفظ التعديل. راجع القيم وأعد المحاولة.');
  }
  redirect(`${back}${back.includes('?') ? '&' : '?'}${q}`);
}
export async function loginAction(f: FormData) {
  const v = obj(f);
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0] ?? 'local';
  let token: string | null = null, err = 'اسم المستخدم أو كلمة المرور غير صحيحة.';
  try { limit(`login:${ip}`, 10); limit(`login:${v.username}`, 10); token = await admin.login(v.username ?? '', v.password ?? ''); } catch (e) { err = (e as Error).message; }
  if (!token) redirect('/admin/login?err=' + encodeURIComponent(err));
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: isProd() || appUrl().startsWith('https'), path: '/admin', maxAge: 43200 });
  redirect('/admin');
}
export async function logoutAction() {
  const c = await cookies(); const t = c.get(COOKIE)?.value;
  if (t) await admin.logout(t);
  c.delete({ name: COOKIE, path: '/admin' });
  redirect('/admin/login');
}
export const saveCampaign = async (f: FormData) => run(f, 'حُفظت إعدادات الحملة.', (a, v) => admin.updateCampaign(a, v.id, v));
export const saveSite = async (f: FormData) => run(f, 'حُفظ الموقع.', (a, v) => admin.saveSite(a, v.campaign_id, v));
export const saveDay = async (f: FormData) => run(f, 'حُفظ اليوم.', (a, v) => admin.saveDay(a, v.campaign_id, v));
export const copyDay = async (f: FormData) => run(f, 'نُسخ الجدول. اعتمد اليوم الجديد ليظهر للمتبرعين.', (a, v) => admin.copyDay(a, v.day_id, v.date, v.label));
export const saveSiteDay = async (f: FormData) => run(f, 'حُفظ الموعد والسعر.', (a, v) => admin.updateSiteDay(a, v.id, v));
export const addTable = async (f: FormData) => run(f, 'أُضيفت السُّفرة.', (a, v) => admin.addTable(a, v.site_day_id, v.capacity));
export const saveTable = async (f: FormData) => run(f, 'حُفظت السُّفرة.', (a, v) => admin.updateTable(a, v.id, v.capacity, v.closed === 'on'));
export const saveField = async (f: FormData) => run(f, 'سُجّل التقرير الميداني.', (a, v) => admin.recordField(a, v.site_day_id, v.stage, v.meals, v.evidence));
export const refundCase = async (f: FormData) => run(f, 'سُجّل الاسترداد.', (a, v) => admin.refundCase(a, v.id, v.external_ref, v.note ?? ''));
export const allocateCase = async (f: FormData) => run(f, 'خُصصت الوجبات.', (a, v) => admin.allocateCase(a, v.id, v.code, v.note ?? '', v.approved === 'on'));
export const refundOrder = async (f: FormData) => run(f, 'سُجّل الاسترداد.', (a, v) => admin.refundOrder(a, v.id, v.external_ref, v.note ?? ''));
export const reconcileNow = async (f: FormData) => run(f, 'اكتملت التسوية.', async (a) => { admin.need(a, 'finance'); await reconcile(0); await releaseExpired(); });
export const resetDemo = async (f: FormData) => {
  const host = ((await headers()).get('host') ?? '').replace(/:\d+$/, '');
  const a = await requireActor();
  if (a.role !== 'manager' || appEnv() === 'production' || process.env.ALLOW_DEMO_RESET !== 'true' || !['localhost', '127.0.0.1'].includes(host)) redirect('/admin?err=' + encodeURIComponent('إعادة الضبط متاحة محليًا فقط.'));
  await seedDemo(); void f; redirect('/admin/login?ok=' + encodeURIComponent('أُعيد ضبط التجربة. سجّل الدخول من جديد.'));
};

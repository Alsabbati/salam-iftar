/** الإنتاج هو الوضع الافتراضي عند البناء للإنتاج؛ العرض التجريبي يُطلب صراحةً. */
export type AppEnv = 'demo' | 'production' | 'test';
export function appEnv(): AppEnv {
  const v = process.env.APP_ENV;
  if (v === 'demo' || v === 'test' || v === 'production') return v;
  return process.env.NODE_ENV === 'production' ? 'production' : 'demo';
}
export const isProd = () => appEnv() === 'production';
export const appUrl = () => (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
export function secret(name: 'ORDER_TOKEN_SECRET' | 'MOCK_WEBHOOK_SECRET' | 'INTERNAL_TASK_SECRET'): string {
  const v = process.env[name];
  if (v && v.length >= 24) return v;
  if (isProd()) throw new Error(`${name} مطلوب في الإنتاج (٢٤ حرفًا على الأقل)`);
  return `demo-only-${name}-not-for-production`;
}
export const embedOrigins = () =>
  (process.env.EMBED_ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter((s) => /^https?:\/\/[^\s/*]+$/.test(s));
export const providerName = () => process.env.PAYMENT_PROVIDER ?? (isProd() ? 'none' : 'mock');

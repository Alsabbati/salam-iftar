import type { Utm } from './types';
const KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'] as const;
/** يحتفظ بمعلمات الحملة المسموحة فقط، ويسقط ما يشبه بريدًا أو رقم جوال. */
export function cleanUtm(input: Record<string, unknown> | null | undefined): Utm {
  const out: Utm = {};
  for (const k of KEYS) {
    const v = input?.[k];
    if (typeof v === 'string' && /^[\p{L}\p{N}_\-. ]{1,64}$/u.test(v) && !/\p{N}{7,}/u.test(v)) out[k] = v;
  }
  return out;
}

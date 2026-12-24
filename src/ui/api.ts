import type { ApiErrorBody, Availability, CampaignView, HoldRequest, HoldResponse, OrderView, PublicTable, Quote, Utm } from '@/domain/types';

export type EventType = 'page_open' | 'selection_start' | 'checkout_start' | 'share';
export interface MockInfo { orderRef: string; amountHalalas: number; meals: number; open: boolean; returnUrl: string }
/** الواجهة لا تعرف مصدر البيانات: خادم حقيقي، أو نسخة العرض المستقلة. */
export interface IftarApi {
  campaign(slug?: string): Promise<CampaignView>;
  availability(siteDayId: string): Promise<Availability>;
  quote(b: { campaign?: string; seatIds?: string[]; meals?: number; expectedUnitPriceHalalas: number }): Promise<Quote>;
  hold(b: HoldRequest): Promise<HoldResponse>;
  pay(token: string): Promise<{ checkoutUrl: string; order: OrderView }>;
  order(token: string): Promise<OrderView>;
  cancel(token: string): Promise<OrderView>;
  table(code: string): Promise<PublicTable>;
  event(type: EventType, campaign: string, utm: Utm): void;
  mockInfo(ref: string): Promise<MockInfo>;
  mockRun(ref: string, scenario: string): Promise<{ returnUrl: string }>;
}
export interface Links {
  home(campaign?: string): string; order(token: string): string; table(code: string): string; about: string; whatsapp(code: string): string;
}
export class ApiError extends Error {
  constructor(public info: ApiErrorBody['error'], public status: number) { super(info.message); }
}
export const OFFLINE = 'offline';

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(url, { cache: 'no-store', ...init, headers: init?.body ? { 'content-type': 'application/json' } : undefined });
  } catch {
    throw new ApiError({ code: OFFLINE, message: 'انقطع الاتصال. اختيارك محفوظ على جهازك، ولم يُخصم منك شيء.' }, 0);
  }
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new ApiError(data?.error ?? { code: 'server_error', message: 'تعذر إتمام الطلب. أعد المحاولة بعد قليل.' }, r.status);
  return data as T;
}
const post = <T,>(url: string, b: unknown = {}) => call<T>(url, { method: 'POST', body: JSON.stringify(b) });
const B = '/api/iftar';
export const httpApi: IftarApi = {
  campaign: (slug) => call(`${B}/campaign${slug ? `?campaign=${encodeURIComponent(slug)}` : ''}`),
  availability: (id) => call(`${B}/availability?siteDay=${id}`),
  quote: (b) => post(`${B}/quote`, b),
  hold: (b) => post(`${B}/holds`, b),
  pay: (t) => post(`${B}/orders/${t}/payments`),
  order: (t) => call(`${B}/orders/${t}`),
  cancel: (t) => post(`${B}/orders/${t}/cancel`),
  table: (c) => call(`${B}/tables/${c}`),
  event: (type, campaign, utm) => { post(`${B}/events`, { type, campaign, utm, sessionId: sessionId() }).catch(() => {}); },
  mockInfo: (r) => call(`${B}/mock/${r}`),
  mockRun: (r, scenario) => post(`${B}/mock/${r}`, { scenario }),
};
export const httpLinks: Links = {
  home: (c) => (c && c !== 'salam' ? `/iftar?campaign=${c}` : '/iftar'), order: (t) => `/iftar/o/${t}`, table: (c) => `/iftar/t/${c}`,
  about: '/iftar/about', whatsapp: (c) => `/iftar/share/${c}`,
};

/** تخزين محلي يتحمل المتصفحات المدمجة التي تمنعه. لا تُحفظ فيه بيانات شخصية. */
export const store = {
  get<T>(k: string, s: 'local' | 'session' = 'local'): T | null {
    try { return JSON.parse((s === 'local' ? localStorage : sessionStorage).getItem(`iftar.${k}`) ?? 'null'); } catch { return null; }
  },
  set(k: string, v: unknown, s: 'local' | 'session' = 'local') {
    try {
      const st = s === 'local' ? localStorage : sessionStorage;
      if (v == null) st.removeItem(`iftar.${k}`); else st.setItem(`iftar.${k}`, JSON.stringify(v));
    } catch { /* متصفح يمنع التخزين */ }
  },
};
export const newKey = () => {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
};
function sessionId(): string {
  let id = store.get<string>('session', 'session');
  if (!id) store.set('session', (id = newKey()), 'session');
  return id;
}

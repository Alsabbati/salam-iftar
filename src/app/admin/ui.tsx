import type { ReactNode } from 'react';
import type { Actor } from '@/server/admin';
import { Mark } from '@/ui/art';
import { logoutAction } from './actions';
import './admin.css';
export type Q = Record<string, string | undefined>;
const NAV: [string, string, Actor['role'][]][] = [['/admin', 'التقارير', ['finance', 'field']], ['/admin/manifest', 'كشف التجهيز', ['field']], ['/admin/finance', 'المالية', ['finance']], ['/admin/setup', 'إعداد الحملة', []], ['/admin/audit', 'سجل التغييرات', []]];
export function Shell({ actor, path, q, slug, children }: { actor: Actor; path: string; q: Q; slug?: string; children: ReactNode }) {
  const c = slug ? `?campaign=${slug}` : '';
  return <div className="admin"><header className="a-top no-print"><span className="brand"><Mark /><b>تشغيل إفطار رمضان</b></span>
    <nav aria-label="أقسام اللوحة">{NAV.filter((n) => actor.role === 'manager' || n[2].includes(actor.role)).map(([h, t]) => <a key={h} href={h + (['/admin/finance', '/admin/audit'].includes(h) ? '' : c)} aria-current={h === path ? 'page' : undefined}>{t}</a>)}</nav>
    <form action={logoutAction}><span>{actor.name}</span> <button className="btn btn-quiet">خروج</button></form></header>
    <main className="a-main">{q.ok && <p className="notice is-info no-print" role="status">{q.ok}</p>}{q.err && <p className="notice is-warn no-print" role="alert">{q.err}</p>}{children}</main></div>;
}
export const Back = ({ to }: { to: string }) => <input type="hidden" name="back" value={to} />;
export const Hid = (p: Record<string, string>) => <>{Object.entries(p).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}</>;
export function Field({ label, name, value, type = 'text', hint, ...rest }: { label: string; name: string; value?: string | number | null; type?: string; hint?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value'>) {
  return <label className="f"><span>{label}</span><input name={name} type={type} defaultValue={value ?? ''} {...rest} />{hint && <small>{hint}</small>}</label>;
}
export const Toggle = ({ label, name, on }: { label: string; name: string; on: boolean }) => <label className="t"><input type="checkbox" name={name} defaultChecked={on} /><span>{label}</span></label>;
export const CampaignPicker = ({ list, slug, path }: { list: { slug: string; campaign_name: string; mode: string }[]; slug?: string; path: string }) => list.length > 1
  ? <nav className="picker no-print" aria-label="الحملة">{list.map((c) => <a key={c.slug} href={`${path}?campaign=${c.slug}`} aria-current={c.slug === slug ? 'true' : undefined}>{c.campaign_name} ({c.mode === 'shared' ? 'تمويل مشترك' : 'تخصيص فعلي'})</a>)}</nav> : null;

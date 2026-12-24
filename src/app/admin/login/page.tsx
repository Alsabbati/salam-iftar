import '../admin.css';
import { Mark } from '@/ui/art';
import { isProd } from '@/server/env';
import { loginAction } from '../actions';
export const dynamic = 'force-dynamic';
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const q = await searchParams;
  return <main className="login"><form action={loginAction}><span className="brand"><Mark /><b>جمعية سلام</b></span><h1>دخول فريق التشغيل</h1>
    {q.err && <p className="notice is-warn" role="alert">{q.err}</p>}{q.ok && <p className="notice is-info" role="status">{q.ok}</p>}
    <label className="f"><span>اسم المستخدم</span><input name="username" autoComplete="username" required dir="ltr" /></label>
    <label className="f"><span>كلمة المرور</span><input name="password" type="password" autoComplete="current-password" required dir="ltr" /></label>
    <button className="btn btn-primary">دخول</button>{!isProd() && <p className="hint">حسابات العرض: manager وfinance وfield. كلمة المرور في ملف README.</p>}</form></main>;
}

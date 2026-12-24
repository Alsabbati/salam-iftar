import { formatDateTime } from '@/domain/arabic';
import { auditLog } from '@/server/admin';
import { requireActor } from '../session';
import { Shell, type Q } from '../ui';
export const dynamic = 'force-dynamic';
export default async function Page({ searchParams }: { searchParams: Promise<Q> }) {
  const a = await requireActor('manager'), q = await searchParams, log = await auditLog();
  return <Shell actor={a} path="/admin/audit" q={q}><h1>سجل التغييرات</h1>{!log.length ? <p>لا تغييرات بعد.</p> : <div className="scroll"><table><thead><tr><th>الوقت</th><th>المستخدم</th><th>الإجراء</th><th>العنصر</th><th>التفاصيل</th></tr></thead><tbody>{log.map((l) => <tr key={l.id}><td>{formatDateTime(l.at.toISOString())}</td><td><bdi>{l.actor}</bdi></td><td>{l.action}</td><td><bdi>{l.target}</bdi></td><td><code dir="ltr">{JSON.stringify(l.detail)}</code></td></tr>)}</tbody></table></div>}</Shell>;
}

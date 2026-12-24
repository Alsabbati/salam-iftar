import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { actorFromToken, type Actor, type Role } from '@/server/admin';
export const COOKIE = 'iftar_admin';
export async function currentActor(): Promise<Actor | null> { return actorFromToken((await cookies()).get(COOKIE)?.value); }
/** كل صفحة وكل إجراء يتحقق من الصلاحية على الخادم، ولا يكفي إخفاء الرابط. */
export async function requireActor(...roles: Role[]): Promise<Actor> {
  const a = await currentActor();
  if (!a) redirect('/admin/login');
  if (a.role !== 'manager' && roles.length && !roles.includes(a.role)) redirect('/admin?err=' + encodeURIComponent('لا تملك صلاحية هذه الصفحة.'));
  return a;
}

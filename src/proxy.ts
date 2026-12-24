import { NextResponse, type NextRequest } from 'next/server';
/** لا تُعرض أي صفحة داخل إطار، إلا /iftar/embed وللنطاقات المسجلة وحدها. */
export function proxy(req: NextRequest) {
  const res = NextResponse.next();
  const embed = req.nextUrl.pathname === '/iftar/embed';
  const allowed = (process.env.EMBED_ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter((s) => /^https?:\/\/[^\s/*;]+$/.test(s));
  res.headers.set('content-security-policy', `frame-ancestors ${embed && allowed.length ? allowed.join(' ') : "'none'"}; object-src 'none'; base-uri 'self'; form-action 'self'`);
  res.headers.set('referrer-policy', 'no-referrer');
  res.headers.set('x-content-type-options', 'nosniff');
  res.headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  if (req.nextUrl.pathname.startsWith('/iftar/o/') || req.nextUrl.pathname.startsWith('/admin')) { res.headers.set('cache-control', 'private, no-store'); res.headers.set('x-robots-tag', 'noindex'); }
  return res;
}
export const config = { matcher: ['/((?!_next/|fonts/).*)'] };

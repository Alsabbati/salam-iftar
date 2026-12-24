import { existsSync } from 'node:fs';
import path from 'node:path';
import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'جمعية سلام | إفطار رمضان', description: 'اختر عدد الوجبات وشاهد أثرها على السُّفرة.', robots: { index: false }, referrer: 'no-referrer' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#f7f5ea' };

/** خط ثمانية إن وضعت الجمعية ملفاته محليًا، وإلا Readex Pro المرفق. */
const thmanyah = existsSync(path.join(process.cwd(), 'public/fonts/thmanyah/thmanyahsans-Regular.woff2'));
const face = ([w, n]: [number, string]) => `@font-face{font-family:"Thmanyah Sans";src:url(/fonts/thmanyah/thmanyahsans-${n}.woff2) format("woff2");font-weight:${w};font-display:swap}`;
const css = thmanyah ? ([[400, 'Regular'], [500, 'Medium'], [700, 'Bold'], [900, 'Black']] as [number, string][]).map(face).join('') : '';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ar" dir="rtl"><head>{css && <style dangerouslySetInnerHTML={{ __html: css }} />}</head><body>{children}</body></html>;
}

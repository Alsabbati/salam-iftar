import { useEffect, useRef, useState } from 'react';
import { meals as mealsText } from '@/domain/arabic';

/** بطاقة صورة تُرسم في متصفح المتبرع. تذكر التمويل فقط، ولا تدّعي التوزيع. */
export function ShareCard({ meals, orgName, url, onShare }: { meals: number; orgName: string; url(): string; onShare(): void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [link, setLink] = useState('');
  useEffect(() => {
    const u = url(); setLink(u);
    const family = getComputedStyle(document.body).fontFamily;
    let on = true;
    Promise.all([document.fonts.load(`700 60px ${family}`, 'سفرة'), document.fonts.load(`400 40px ${family}`, 'سفرة')]).catch(() => {}).then(() => { if (on && ref.current) draw(ref.current, family, meals, orgName, u); });
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meals, orgName]);
  const save = async () => {
    const blob = await new Promise<Blob | null>((r) => ref.current!.toBlob(r, 'image/png'));
    if (!blob) return;
    onShare();
    const file = new File([blob], 'sufra-salam.png', { type: 'image/png' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }).catch(() => {}); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  return <><canvas ref={ref} width={1080} height={1080} className="share-card" role="img" aria-label={`بطاقة: اكتمل تمويل سُفرة إفطار، ${mealsText(meals)}، ${orgName}، ${link}`} />
    <button type="button" className="btn btn-primary" onClick={save}>حفظ البطاقة أو مشاركتها</button></>;
}
function draw(c: HTMLCanvasElement, family: string, n: number, org: string, url: string) {
  const g = c.getContext('2d')!;
  g.fillStyle = '#123c2d'; g.fillRect(0, 0, 1080, 1080);
  const [x, y, w, h] = [90, 90, 900, 560];
  g.fillStyle = '#0c2b20'; g.fillRect(x + 8, y + 12, w, h);
  g.fillStyle = '#17503c'; g.fillRect(x, y, w, h);
  g.fillStyle = '#d9a066';
  for (let i = 0; i < 25; i++) { const px = x + 36 * i; tri(g, px, y, px + 18, y + 24, px + 36, y); tri(g, px, y + h, px + 18, y + h - 24, px + 36, y + h); }
  g.fillStyle = '#fffdf6'; g.fillRect(x + 28, y + 36, w - 56, h - 72);
  const per = Math.ceil(Math.min(n, 24) / 2), gap = (w - 100) / per, r = Math.min(34, gap * 0.42);
  for (let i = 0; i < per * 2 && i < n; i++) {
    const cx = x + 50 + gap * ((i % per) + 0.5), cy = y + (i < per ? 130 : h - 130);
    disc(g, cx, cy, r, '#fff', '#c9bfa4'); disc(g, cx, cy, r * 0.62, '#f0cf82'); disc(g, cx - r * 0.35, cy + r * 0.45, r * 0.14, '#5a2f17');
  }
  for (let i = 0; i < per; i++) { const cx = x + 50 + gap * (i + 0.5); if (i % 2) { disc(g, cx, y + h / 2, r * 0.6, '#bfe0e2', '#b9cbc9'); } else disc(g, cx, y + h / 2, r * 0.72, '#8a4c1e', '#b0692f'); }
  g.textAlign = 'center'; g.direction = 'rtl'; g.fillStyle = '#fbf8ee';
  g.font = `700 72px ${family}`; g.fillText('اكتمل تمويل سُفرة إفطار', 540, 780);
  g.font = `400 44px ${family}`; g.fillText(`${mealsText(n)} بمشاركة أهل الخير`, 540, 855);
  g.font = `700 38px ${family}`; g.fillStyle = '#e9bd8b'; g.fillText(org, 540, 945);
  g.direction = 'ltr'; g.font = `400 30px ${family}`; g.fillStyle = '#cfe0d6'; g.fillText(url.replace(/^https?:\/\//, ''), 540, 1000);
}
const tri = (g: CanvasRenderingContext2D, a: number, b: number, c: number, d: number, e: number, f: number) => { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.lineTo(e, f); g.fill(); };
const disc = (g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, stroke?: string) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 3; g.stroke(); } };

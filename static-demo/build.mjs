import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
const r = await build({ entryPoints: ['static-demo/main.tsx'], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', jsx: 'automatic', alias: { '@': './src' }, define: { 'process.env.NODE_ENV': '"production"' } });
let css = await readFile('src/app/globals.css', 'utf8');
// Readex Pro وحده يُضمَّن في الملف؛ رخصة خط ثمانية لا تسمح بتوزيعه داخل ملف قابل للنقل
for (const [m, f] of [...css.matchAll(/url\(\/fonts\/readex\/([\w.-]+)\)/g)]) css = css.replace(m, `url(data:font/woff2;base64,${(await readFile(`public/fonts/readex/${f}`)).toString('base64')})`);
css += '.demo-nav{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;justify-content:center;padding:14px 16px;background:#0b2a20;color:#dfeadf;font-size:14px}.demo-nav span{flex:1 1 100%;text-align:center}.demo-nav button{min-height:44px;padding:4px 14px;border:1.5px solid #6f9080;border-radius:10px;background:none;color:inherit}.demo-nav [aria-pressed=true]{background:#f6f3e4;color:#0f3a2b;font-weight:700}@media(min-width:1100px){.app:not(.order){min-height:calc(100dvh - 104px)}}';
const js = r.outputFiles[0].text.replaceAll('</script', '<\\/script');
await mkdir('dist', { recursive: true });
await writeFile('dist/sufra-salam-demo.html', `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex"><title>سُفرة سلام، نسخة تجريبية</title><style>${css}</style></head><body><div id="root"></div><script>${js}</script></body></html>`);
console.log('dist/sufra-salam-demo.html');

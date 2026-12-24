import { useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { shareText, OrderPage } from '../src/ui/OrderPage';
import { DonorApp } from '../src/ui/DonorApp';
import { MockPay } from '../src/ui/MockPay';
import { Sheet } from '../src/ui/Sheet';
import { store, type Links } from '../src/ui/api';
import { memoryApi } from './memory-api';

const BASE = 'https://demo.invalid/iftar';
const api = memoryApi(BASE);
const links: Links = { home: (c) => (c === 'salam-shared' ? `${BASE}?campaign=${c}` : BASE), order: (t) => `${BASE}/o/${t}`, table: (c) => `${BASE}/t/${c}`, about: `${BASE}/about`, whatsapp: (c) => `${BASE}/share/${c}` };
store.set('order', null); store.set('selection', null);

function Root() {
  const [view, setView] = useState<ReactNode>(null);
  const [message, setMessage] = useState('');
  const [mode, setMode] = useState('salam');
  const go = async (url: string) => {
    const u = new URL(url), [, , kind, id] = u.pathname.split('/');
    if (kind === 'share') { const t = await api.table(id); return setMessage(`${shareText(t)}\n${links.table(id)}`); }
    const key = url + Date.now();
    if (kind === 'o') setView(<OrderPage key={key} token={id} initial={await api.order(id)} api={api} links={links} checkout={go} />);
    else if (kind === 'mock-pay') setView(<MockPay key={key} ref_={id} info={await api.mockInfo(id)} api={api} go={go} />);
    else if (kind === 'about') setView(<About />);
    else {
      const slug = u.searchParams.get('campaign') ?? 'salam', c = await api.campaign(slug), linked = kind === 't' ? await api.table(id) : null;
      setMode(slug);
      const sd = linked?.siteDayId ?? c.siteDays.find((x) => x.open && x.available)?.id;
      setView(<DonorApp key={key} campaign={c} availability={sd ? await api.availability(sd) : null} linked={linked} api={api} links={links} checkout={go} />);
    }
    scrollTo(0, 0);
  };
  useEffect(() => {
    go(BASE);
    const click = (e: MouseEvent) => { const a = (e.target as HTMLElement).closest?.('a'); if (a?.href.startsWith(BASE)) { e.preventDefault(); go(a.href); } };
    document.addEventListener('click', click); return () => document.removeEventListener('click', click);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <>{view}
    <nav className="demo-nav" aria-label="خيارات العرض"><span>نسخة عرض مستقلة تعمل داخل متصفحك</span>
      <button type="button" aria-pressed={mode === 'salam'} onClick={() => go(BASE)}>تخصيص فعلي</button><button type="button" aria-pressed={mode === 'salam-shared'} onClick={() => go(links.home('salam-shared'))}>تمويل مشترك</button><button type="button" onClick={() => location.reload()}>إعادة الضبط</button></nav>
    {message && <Sheet title="رسالة واتساب الجاهزة" onClose={() => setMessage('')}><p style={{ whiteSpace: 'pre-line', background: '#e3ecdf', padding: 14, overflowWrap: 'anywhere' }}>{message}</p><p className="hint">في النسخة الكاملة يُفتح واتساب بهذا النص، ويرسله المتبرع بنفسه.</p>
      <button type="button" className="btn btn-primary" onClick={() => { const c = message.split('/t/')[1]; setMessage(''); go(links.table(c)); }}>افتح الرابط كما يراه المستلم</button></Sheet>}</>;
}
const About = () => <div className="app"><main className="prose"><h1>عن سُفرة سلام</h1><p>تموّل مساهمتك وجبات إفطار للصائمين. كل موضع في الرسم يمثّل وجبة تموّلها، وليس مقعدًا محجوزًا لشخص بعينه.</p><p>هذه نسخة عرض للتجربة. كل الأرقام فيها تجريبية، ولا يُخصم أي مبلغ.</p><p><a className="btn btn-primary" href={BASE}>العودة إلى السُّفرة</a></p></main></div>;
createRoot(document.getElementById('root')!).render(<Root />);

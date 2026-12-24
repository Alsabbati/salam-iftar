import { useState } from 'react';
import { freeSeats } from '@/domain/allocate';
import { ar, formatDate, formatTime, meals } from '@/domain/arabic';
import type { Availability, CampaignView, TableView } from '@/domain/types';
import { Sheet } from './Sheet';

const status = (t: TableView) => {
  if (t.closed) return 'مغلقة';
  const n = freeSeats(t).length;
  if (n) return `متاح ${meals(n)}`;
  return t.seats.some((s) => s.state === 'held') ? 'قيد الدفع' : 'اكتملت';
};
export function PlaceSheet({ campaign, avail, focusId, busy, inline, onSiteDay, onTable, onClose }: {
  campaign: CampaignView; avail: Availability; focusId: string; busy: boolean; inline?: boolean;
  onSiteDay(id: string): void; onTable(id: string): void; onClose(): void;
}) {
  const [view, setView] = useState<'plan' | 'list'>('plan');
  const site = campaign.sites.find((s) => s.id === avail.siteId)!;
  const pick = (siteId: string, dayId: string) => { const sd = campaign.siteDays.find((x) => x.siteId === siteId && x.dayId === dayId); if (sd) onSiteDay(sd.id); };
  return (
    <Sheet title="موقع الإفطار ويومه" onClose={onClose} inline={inline}>
      <fieldset className="options"><legend>الموقع</legend>
        <div className="option-row">{campaign.sites.map((s) => (
          <label key={s.id} className="option"><input type="radio" name="site" checked={s.id === avail.siteId} disabled={s.closed || busy} onChange={() => pick(s.id, avail.dayId)} />
            <span><b>{s.name}</b><small>{s.closed ? 'مغلق حاليًا' : `${s.district}، ${s.city}`}</small></span></label>))}</div>
      </fieldset>
      <fieldset className="options"><legend>اليوم</legend>
        <div className="option-row">{campaign.days.map((d) => {
          const sd = campaign.siteDays.find((x) => x.siteId === avail.siteId && x.dayId === d.id);
          return <label key={d.id} className="option"><input type="radio" name="day" checked={d.id === avail.dayId} disabled={!sd?.open || busy} onChange={() => pick(avail.siteId, d.id)} />
            <span><b>{d.label}</b><small>{formatDate(d.date)}</small><small>{sd?.open ? `متاح ${meals(sd.available)}` : 'أُغلق الاستقبال'}</small></span></label>;
        })}</div>
      </fieldset>
      <p className="hint">يُغلق استقبال التبرع لهذا اليوم الساعة {formatTime(avail.closesAt)} بتوقيت الرياض.</p>

      <div className="plan-head"><h3>سُفر {site.name}</h3>
        <div className="segmented" role="group" aria-label="طريقة العرض">
          <button type="button" aria-pressed={view === 'plan'} onClick={() => setView('plan')}>مخطط</button>
          <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>قائمة</button>
        </div></div>
      <div className={view === 'plan' ? 'plan' : 'plan-list'} aria-busy={busy}>
        {avail.tables.map((t) => {
          const funded = t.seats.filter((s) => s.state === 'funded').length;
          return (
            <button key={t.id} type="button" className="plan-table" aria-current={t.id === focusId || undefined} disabled={t.closed || busy} onClick={() => onTable(t.id)}
              aria-label={`السُّفرة ${ar(t.number)}، ${status(t)}، مُوّل ${ar(funded)} من ${ar(t.capacity)}`}>
              <span className="plan-num">{view === 'plan' ? ar(t.number) : `السُّفرة ${ar(t.number)}`}</span>
              {view === 'plan' && <span className="plan-dots" aria-hidden="true">{t.seats.slice(0, 24).map((s) => <i key={s.id} className={`dot is-${s.state}`} />)}</span>}
              <small>{status(t)}</small>
            </button>);
        })}
        {view === 'plan' && <span className="plan-gate">مدخل الموقع</span>}
      </div>
      {view === 'plan' && <p className="hint">مخطط تقريبي لا يعبّر عن المقاسات. مواضع السُّفر تُحدد ميدانيًا.</p>}
      {site.photoUrl && <figure className="photo"><img src={site.photoUrl} alt={`${site.name} قبل فرش السُّفر`} loading="lazy" /><figcaption>المكان قبل الإفطار</figcaption></figure>}
      <button type="button" className="btn btn-primary btn-wide" onClick={onClose}>العودة إلى السُّفرة</button>
    </Sheet>
  );
}

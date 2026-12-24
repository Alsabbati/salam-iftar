import { groupSeats } from '@/domain/allocate';
import { ar, sar } from '@/domain/arabic';
import type { Seat } from '@/domain/types';
import { Check, DatesBowl, EmptyPlace, HeldPlace, Meal, WaterJug } from './art';

export type Shown = 'available' | 'selected' | 'held' | 'funded';
export const STATE_TEXT: Record<Shown, string> = { available: 'متاح', selected: 'ضمن اختيارك', held: 'قيد الدفع', funded: 'مموّل' };
const Icon = ({ s }: { s: Shown }) => (s === 'available' ? <EmptyPlace /> : s === 'held' ? <HeldPlace /> : <Meal muted={s === 'funded'} />);

interface Props {
  title: string; seats: Seat[]; selected: ReadonlySet<string>; unitPriceHalalas: number; disabled?: boolean;
  noun?: string; onToggle(seat: Seat): void;
}
/** السُّفرة: كل موضع زر حقيقي، وحالته من المصدر نفسه الذي يقرأ منه الملخص. */
export function Sufra({ title, seats, selected, unitPriceHalalas, disabled, noun = 'الموضع', onToggle }: Props) {
  const groups = groupSeats(seats);
  return (
    <div className="sufra" role="group" aria-label={title}>
      {groups.map((g, gi) => {
        const half = Math.ceil(g.length / 2);
        return (
          <div key={gi} className="cloth-wrap">
            {groups.length > 1 && <h3 className="cloth-group">{`المواضع من ${ar(g[0].number)} إلى ${ar(g[g.length - 1].number)}`}</h3>}
            <div className="cloth" style={{ '--half': half } as React.CSSProperties}>
              {g.map((seat, i) => {
                const s: Shown = selected.has(seat.id) ? 'selected' : seat.state;
                const fixed = s === 'funded' || s === 'held';
                const pos = { '--i': (i % half) + 1, '--side': i < half ? 1 : 3, '--delay': `${Math.min(i, 24) * 18}ms` } as React.CSSProperties;
                return (
                  <button key={seat.id} type="button" className={`seat is-${s}`} style={pos} data-seat={seat.number} data-state={s}
                    aria-pressed={fixed ? undefined : s === 'selected'} aria-disabled={fixed || disabled || undefined}
                    aria-label={`${noun} ${ar(seat.number)}، ${STATE_TEXT[s]}${fixed ? '' : `، ${sar(unitPriceHalalas)}`}`}
                    onClick={() => { if (!fixed && !disabled) onToggle(seat); }}>
                    <span className="seat-art" key={s}><Icon s={s} />{s === 'selected' && <span className="seat-check"><Check /></span>}</span>
                    <span className="seat-text"><b>{ar(seat.number)}</b><small>{s === 'selected' ? 'اختيارك' : STATE_TEXT[s]}</small></span>
                  </button>
                );
              })}
              <div className="runner" aria-hidden="true">
                {Array.from({ length: half }, (_, i) => <span key={i}>{i % 2 ? <WaterJug /> : <DatesBowl />}</span>)}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
export function Legend({ held = true }: { held?: boolean }) {
  return (
    <ul className="legend" aria-label="مفتاح الحالات">
      {(['available', 'selected', ...(held ? (['held'] as const) : []), 'funded'] as const).map((s) => (
        <li key={s} className={`is-${s}`}><span className="seat-art"><Icon s={s} />{s === 'selected' && <span className="seat-check"><Check /></span>}</span>{STATE_TEXT[s]}</li>
      ))}
    </ul>
  );
}

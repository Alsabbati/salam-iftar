/** رسوم أصلية من منظور علوي. لا صور بشر ولا ذوات أرواح. */
const GRAINS = [[22, 24, 30], [31, 20, -20], [38, 27, 50], [26, 33, -40], [35, 36, 15], [20, 31, 80], [30, 28, 0], [40, 33, -30], [28, 40, 25]] as const;

export function Meal({ muted = false }: { muted?: boolean }) {
  return (
    <svg viewBox="0 0 68 64" className={muted ? 'meal is-muted' : 'meal'} aria-hidden="true">
      <g className="meal-plate">
        <circle cx="30" cy="33.5" r="27" fill="#0b2a20" opacity=".13" />
        <circle cx="30" cy="32" r="27" fill="#fff" stroke="#c9bfa4" strokeWidth="1" />
        <circle cx="30" cy="32" r="20.5" fill="#f4efe1" stroke="#ddd3ba" strokeWidth=".8" />
      </g>
      <g className="meal-rice">
        <path d="M16 31c0-6 4-12 11-13 8-2 17 2 18 11 1 8-4 15-13 16-9 1-16-5-16-14z" fill="#ecc873" />
        <path d="M19 30c1-5 4-9 9-10 7-1 13 2 14 9 0 5-4 10-10 10-7 1-13-3-13-9z" fill="#f5dc98" />
        {GRAINS.map(([x, y, r], i) => <ellipse key={i} cx={x} cy={y} rx="2.3" ry=".9" transform={`rotate(${r} ${x} ${y})`} fill={i % 3 ? '#fff6da' : '#c98a3a'} />)}
      </g>
      <g className="meal-dates">
        <ellipse cx="17" cy="44" rx="4.6" ry="2.8" transform="rotate(38 17 44)" fill="#5a2f17" />
        <ellipse cx="25" cy="48.5" rx="4.6" ry="2.8" transform="rotate(12 25 48.5)" fill="#6e3c1e" />
        <path d="M15 42.5l3 2.4M23 47.8l3.4.7" stroke="#a5693f" strokeWidth=".8" strokeLinecap="round" />
      </g>
      <g className="meal-cup">
        <circle cx="57" cy="14.5" r="9.6" fill="#0b2a20" opacity=".12" />
        <circle cx="57" cy="13" r="9.4" fill="#fff" stroke="#b9cbc9" strokeWidth="1.1" />
        <circle cx="57" cy="13" r="7" fill="#bfe0e2" />
        <path d="M52.5 11.5c1.4-2.6 4-3.6 6.4-3" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  );
}
export function EmptyPlace() {
  return (
    <svg viewBox="0 0 68 64" className="meal" aria-hidden="true">
      <circle cx="30" cy="32" r="26" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="5.2 4.9" strokeLinecap="round" />
      <path d="M30 24v16M22 32h16" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}
export function HeldPlace() {
  return (
    <svg viewBox="0 0 68 64" className="meal" aria-hidden="true">
      <circle cx="30" cy="32" r="26" fill="#efe6cf" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="30" cy="32" r="12" fill="#fffdf6" stroke="currentColor" strokeWidth="2.2" />
      <path d="M30 25v7.4l4.6 2.8" stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
export const Check = () => (
  <svg viewBox="0 0 20 20" className="tick" aria-hidden="true"><path d="M4.5 10.5l3.6 3.6 7.4-8" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
export function DatesBowl() {
  const d = [[24, 20, 20], [34, 22, -30], [20, 30, 70], [30, 30, 10], [40, 31, 60], [25, 39, -15], [35, 40, 35]] as const;
  return (
    <svg viewBox="0 0 60 60" aria-hidden="true">
      <circle cx="30" cy="31.5" r="25" fill="#0b2a20" opacity=".12" />
      <circle cx="30" cy="30" r="24.5" fill="#b0692f" /><circle cx="30" cy="30" r="20.5" fill="#8a4c1e" />
      {d.map(([x, y, r], i) => <ellipse key={i} cx={x} cy={y} rx="6.3" ry="3.9" transform={`rotate(${r} ${x} ${y})`} fill={i % 2 ? '#4a2511' : '#5d3118'} stroke="#7e4a28" strokeWidth=".6" />)}
    </svg>
  );
}
export function WaterJug() {
  return (
    <svg viewBox="0 0 60 60" aria-hidden="true">
      <circle cx="30" cy="31.5" r="20" fill="#0b2a20" opacity=".12" />
      <path d="M30 8l5 5h-10z" fill="#d9e8e6" stroke="#b9cbc9" />
      <circle cx="30" cy="30" r="19" fill="#fff" stroke="#b9cbc9" strokeWidth="1.4" /><circle cx="30" cy="30" r="14.5" fill="#bfe0e2" />
      <path d="M21 27c2-5 7-7.5 12-6.4" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}
export function Mark() {
  return (
    <svg viewBox="0 0 36 36" className="mark" aria-hidden="true">
      <rect x="1" y="7" width="34" height="22" fill="#17503c" /><path d="M1 7l3.4 4L7.8 7l3.4 4 3.4-4L18 11l3.4-4 3.4 4 3.4-4 3.4 4L35 7M1 29l3.4-4 3.4 4 3.4-4 3.4 4 3.4-4 3.4 4 3.4-4 3.4 4 3.4-4 3.4 4" fill="#d9a066" />
      <circle cx="10" cy="18" r="3.2" fill="#fbf8ee" /><circle cx="18" cy="18" r="3.2" fill="#fbf8ee" /><circle cx="26" cy="18" r="3.2" fill="#fbf8ee" />
    </svg>
  );
}

import { type BriefSlot, clockLabel, firstSentence, schedule, localMinute } from "./briefs/schedule.ts";
type Placed = { slot: BriefSlot; from: number; to: number; lane: number; n: number };

function place(events: ReturnType<typeof schedule>["events"]): Placed[] {
  const ends: number[] = [];
  return events.map((s, i) => {
    const free = ends.findIndex((end) => end <= s.from);
    const lane = free === -1 ? ends.length : free;
    ends[lane] = Math.max(s.to, s.from + 30);
    return { ...s, lane, n: i + 1 };
  });
}

const W = 440;
const CX = W / 2;
const CY = 216;
const R = 180;

const RING = 17;
const HUES = 4;

export function DayDial({ slots, date, now }: { slots: BriefSlot[]; date: string; now: number }) {
  const { events, booked } = schedule(slots);
  const placed = place(events);

  const first = placed.length ? Math.min(...placed.map((p) => p.from)) : 9 * 60;
  const last = placed.length ? Math.max(...placed.map((p) => p.to)) : 18 * 60;
  const start = Math.min(6 * 60, Math.floor(first / 60) * 60);
  const end = Math.min(26 * 60, Math.max(24 * 60, Math.ceil(last / 60) * 60));
  // Highlight the actual span of the plan. No location or daylight lookup.
  const span = placed.length ? { from: first, to: Math.max(last, first + 1) } : null;
  const angle = (m: number) => Math.PI * (1 - (Math.min(Math.max(m, start), end) - start) / (end - start));
  const at = (m: number, r: number) => ({ x: CX + r * Math.cos(angle(m)), y: CY - r * Math.sin(angle(m)) });
  const arc = (from: number, to: number, r: number) => {
    const a = at(from, r);
    const b = at(to, r);
    return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} A ${r} ${r} 0 0 1 ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
  };
  const ticks = Array.from({ length: Math.floor((end - start) / 180) + 1 }, (_, i) => start + i * 180);
  const nowAt = localMinute(date, now);
  const sunAt = nowAt !== null && nowAt >= start && nowAt <= end ? nowAt : null;
  const ring = (lane: number) => R - 24 - lane * RING;

  return (
    <div className="dial">
      <svg
        className="dial-arc"
        viewBox={`0 0 ${W} ${CY + 14}`}
        role="img"
        aria-label={
          placed.length
            ? placed
                .map(
                  (p) =>
                    `${p.slot.start}${p.slot.end ? ` to ${p.slot.end}` : ""}: ${firstSentence(p.slot.what)}`,
                )
                .join("; ")
            : "No timed items"
        }
      >
        <defs>
          <linearGradient id="dial-day" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="var(--dial-dawn)" />
            <stop offset="0.5" stopColor="var(--dial-noon)" />
            <stop offset="1" stopColor="var(--dial-dusk)" />
          </linearGradient>
          <radialGradient id="dial-sun">
            <stop offset="0" stopColor="var(--dial-noon)" />
            <stop offset="1" stopColor="var(--dial-noon)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path className="dial-night" d={arc(start, end, R)} />
        {span && (
          <path
            className="dial-daylight"
            d={arc(span.from, span.to, R)}
            stroke="url(#dial-day)"
            pathLength={1}
          />
        )}
        {ticks.map((t) => {
          const a = at(t, R + 12);
          const b = at(t, R + 18);
          const l = at(t, R + 31);
          return (
            <g key={t} className="dial-tick">
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
              <text x={l.x} y={l.y} textAnchor="middle" dominantBaseline="middle">
                {clockLabel(t).slice(0, 2)}
              </text>
            </g>
          );
        })}
        {span &&
          [
            ["start", span.from],
            ["end", span.to],
          ].map(([kind, m]) => {
            const p = at(m as number, R - 2);
            return <circle key={kind} className="dial-sunmark" cx={p.x} cy={p.y} r={3.2} />;
          })}
        {placed.map((p, i) => {
          // Keep the clock legible. The list includes every overlapping appointment.
          if (p.lane >= 5) return null;
          const r = ring(p.lane);
          const mark = at(p.from, r);
          return (
            <g
              key={i}
              className={`dial-slot hue-${i % HUES}`}
              style={{ animationDelay: `${120 + i * 90}ms` }}
            >
              {p.slot.end && p.to > p.from && <path d={arc(p.from, p.to, r)} pathLength={1} />}
              <circle cx={mark.x} cy={mark.y} r={8.5} />
              <text x={mark.x} y={mark.y} textAnchor="middle" dominantBaseline="central">
                {p.n}
              </text>
            </g>
          );
        })}
        {sunAt !== null &&
          (() => {
            const s = at(sunAt, R);
            return (
              <g className="dial-now">
                <circle cx={s.x} cy={s.y} r={22} fill="url(#dial-sun)" />
                <circle cx={s.x} cy={s.y} r={7} />
              </g>
            );
          })()}
        <g className="dial-centre">
          <text x={CX} y={CY - 52} textAnchor="middle">
            {sunAt !== null ? clockLabel(sunAt) : placed.length}
          </text>
          <text x={CX} y={CY - 28} textAnchor="middle" className="dial-centre-sub">
            {sunAt !== null ? "now" : placed.length === 1 ? "item" : "items"}
          </text>
          {span && (
            <text x={CX} y={CY - 4} textAnchor="middle" className="dial-centre-sun">
              {`${clockLabel(span.from)} – ${clockLabel(span.to)}${booked ? ` · ${Math.round(booked / 6) / 10} h planned` : ""}`}
            </text>
          )}
        </g>
      </svg>
      {placed.length > 0 && (
        <ol className="dial-agenda">
          {placed.map((p, i) => {
            const rest = p.slot.what.trim().slice(firstSentence(p.slot.what).length).trim();
            const live = nowAt !== null && p.from <= nowAt && nowAt < Math.max(p.to, p.from + 1);
            return (
              <li key={i} className={`hue-${i % HUES}${live ? " live" : ""}`}>
                <span className="dial-agenda-n">{p.n}</span>
                <span className="dial-agenda-body">
                  <span className="dial-agenda-time">
                    {p.slot.start}
                    {p.slot.end ? `–${p.slot.end}` : ""}
                  </span>
                  <span className="dial-agenda-what">{firstSentence(p.slot.what)}</span>
                  {rest && <span className="dial-agenda-more">{rest}</span>}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

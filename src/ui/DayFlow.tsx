import type { CSSProperties, ReactNode } from "react";
import { type BriefSlot, clockLabel, firstSentence, schedule, localMinute } from "./briefs/schedule.ts";
import { EventIcon, eventKind } from "./briefs/Icons.tsx";
const GAP_WORTH_SAYING = 30;

type Rgb = [number, number, number];
const NIGHT: Rgb = [110, 125, 205];
const DAWN: Rgb = [245, 158, 107];
const NOON: Rgb = [255, 204, 102];
const DUSK: Rgb = [232, 112, 150];

function skyAt(m: number): string {
  const stops: [number, Rgb][] = [
    [0, NIGHT],
    [420, DAWN],
    [720, NOON],
    [1080, DUSK],
    [1440, NIGHT],
  ];
  const day = ((m % 1440) + 1440) % 1440;
  const at = stops.findIndex(([t]) => day < t);
  const [a, b] = at <= 0 ? [stops.at(-1)!, stops.at(-1)!] : [stops[at - 1]!, stops[at]!];
  const f = b[0] === a[0] ? 0 : (day - a[0]) / (b[0] - a[0]);
  const mix = a[1].map((c, i) => Math.round(c + (b[1][i]! - c) * f));
  return `rgb(${mix.join(" ")})`;
}

const hours = (m: number) => {
  const h = Math.floor(m / 60);
  const r = Math.round(m % 60);
  return h === 0 ? `${r} min` : r === 0 ? `${h} h` : `${h} h ${r} min`;
};

type Row =
  | { kind: "event"; at: number; slot: BriefSlot; from: number; to: number; inside: boolean }
  | { kind: "now"; at: number }
  | { kind: "gap"; at: number; minutes: number };

export function DayFlow({ slots, date, now }: { slots: BriefSlot[]; date: string; now: number }) {
  const nowAt = localMinute(date, now);
  const { events, booked } = schedule(slots);
  if (!events.length) return <p className="flow-empty">No timed items in this issue.</p>;
  const rows: Row[] = [];
  let until = -Infinity;
  let knownEnd = false;
  for (const e of events) {
    const inside = e.from < until;
    if (knownEnd && e.from - until >= GAP_WORTH_SAYING)
      rows.push({ kind: "gap", at: until, minutes: e.from - until });
    rows.push({ kind: "event", at: e.from, ...e, inside });
    if (e.to >= until) {
      until = e.to;
      knownEnd = !!e.slot.end;
    }
  }
  if (nowAt !== null) rows.push({ kind: "now", at: nowAt });
  rows.sort((a, b) => a.at - b.at);
  const colours = rows.map((r) => skyAt(r.at));
  const rail =
    colours.length > 1
      ? `linear-gradient(to bottom, ${colours.map((c, i) => `${c} ${Math.round((i / (colours.length - 1)) * 100)}%`).join(", ")})`
      : colours[0];

  return (
    <div className="flow-wrap">
      <div className="flow-facts">
        <Fact icon={<EventIcon kind="other" size={14} />}>{events.length} planned</Fact>
        {booked > 0 && <Fact icon={<EventIcon kind="now" size={14} />}>{hours(booked)} scheduled</Fact>}
      </div>
      <ol className="flow" style={{ "--rail": rail } as CSSProperties}>
        {rows.map((r, i) => {
          const sky = colours[i]!;
          switch (r.kind) {
            case "event": {
              const kind = eventKind(r.slot.what);
              const rest = r.slot.what.trim().slice(firstSentence(r.slot.what).length).trim();
              const live = nowAt !== null && r.from <= nowAt && nowAt < Math.max(r.to, r.from + 1);
              const past = nowAt !== null && !live && Math.max(r.to, r.from) <= nowAt;
              return (
                <li
                  key={i}
                  className={`flow-row event${r.inside ? " inside" : ""}${live ? " live" : ""}${past ? " past" : ""}`}
                  style={{ "--sky": sky, animationDelay: `${Math.min(10, i) * 50}ms` } as CSSProperties}
                >
                  <span className="flow-time">
                    {r.slot.start}
                    {r.slot.end && <small>{r.slot.end}</small>}
                  </span>
                  <span className="flow-node">
                    <EventIcon kind={kind} />
                  </span>
                  <div className="flow-card">
                    <span className="flow-what">{firstSentence(r.slot.what)}</span>
                    {rest && <span className="flow-more">{rest}</span>}
                    {r.slot.end && r.to > r.from && <span className="flow-dur">{hours(r.to - r.from)}</span>}
                  </div>
                </li>
              );
            }
            case "gap":
              return (
                <li key={i} className="flow-row gap" style={{ "--sky": sky } as CSSProperties}>
                  <span className="flow-time" />
                  <span className="flow-node" />
                  <span className="flow-gap">{hours(r.minutes)} gap</span>
                </li>
              );

            case "now":
              return (
                <li key={i} className={`flow-row mark ${r.kind}`} style={{ "--sky": sky } as CSSProperties}>
                  <span className="flow-time">{clockLabel(r.at)}</span>
                  <span className="flow-node">
                    <EventIcon kind={r.kind} size={13} />
                  </span>
                  <span className="flow-mark">Now</span>
                </li>
              );
            default: {
              const never: never = r;
              return never;
            }
          }
        })}
      </ol>
    </div>
  );
}

function Fact({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="flow-fact">
      {icon}
      <span>{children}</span>
    </span>
  );
}

import { useState } from "react";
import type { Card } from "../../core.ts";
import { day, type Board } from "../common.tsx";
import { Item } from "./Cards.tsx";
import { dayStart, schedule, type Entry } from "./work.ts";

export function Timeline({
  b,
  cards,
  later,
  week,
}: {
  b: Board;
  cards: Card[];
  later: boolean;
  week: boolean;
}) {
  const [offset, shift] = useState(0);
  const [selected, choose] = useState<number | null>(null);
  const [past, showPast] = useState(false),
    [future, showFuture] = useState(false);
  const today = dayStart(b.now),
    start = dayStart(today, offset * 7),
    end = dayStart(today, 14);
  const entries = schedule(cards);
  const groups = new Map<number, Entry[]>();
  for (const entry of entries) {
    const key = dayStart(entry.at);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(entry);
  }
  const earlier = entries.filter((e) => e.at < today).length;
  const beyond = entries.filter((e) => e.at >= end).length;
  const dates = Array.from({ length: 7 }, (_, i) => dayStart(start, i));
  const visible = [...groups].filter(([date]) =>
    week
      ? dates.includes(date) && (selected == null || date === selected)
      : (past || date >= today) && (future || date < end),
  );
  const move = (n: number) => {
    choose(null);
    shift(n);
  };
  const list = [...new Set(visible.flatMap(([, items]) => items.map((e) => e.card)))];
  return (
    <section className="group">
      <h2 className="group-label">
        {later ? "Returns and deadlines" : "Follow-ups and checks"}
        <span className="team-count">{entries.length}</span>
      </h2>
      {week ? (
        <div className="tm-calendar">
          <div>
            <button className="quick-btn" aria-label="Previous week" onClick={() => move(offset - 1)}>
              ‹
            </button>
            <strong>
              {new Date(start).toLocaleDateString(undefined, { month: "short", day: "numeric" })} –{" "}
              {new Date(dates[6]).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </strong>
            <button className="quick-btn" aria-label="Next week" onClick={() => move(offset + 1)}>
              ›
            </button>
            <span className="spacer" />
            <button className="btn small plain" onClick={() => move(0)}>
              Today
            </button>
          </div>
          <div className="tm-days">
            {dates.map((at) => {
              const count = groups.get(at)?.length ?? 0,
                d = new Date(at);
              return (
                <button
                  key={at}
                  aria-current={at === today ? "date" : undefined}
                  aria-pressed={selected === at}
                  onClick={() => choose(at === selected ? null : at)}
                  aria-label={day(at) + ", " + count + " scheduled"}
                >
                  <span>{d.toLocaleDateString(undefined, { weekday: "short" })}</span>
                  <b>{d.getDate()}</b>
                  <small>{count || "—"}</small>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          <p className="coming-sub">Over the next two weeks, in your local time.</p>
          {earlier > 0 && (
            <button className="btn small plain" aria-expanded={past} onClick={() => showPast(!past)}>
              {past ? "Hide" : "Show"} {earlier} from before today
            </button>
          )}
        </>
      )}
      {visible.length === 0 && (
        <p className="team-empty">
          Nothing scheduled {selected != null && week ? "on this day" : "in this window"}.
        </p>
      )}
      {visible.map(([date, items]) => (
        <div key={date} className="team-agenda-day">
          <h3 className="side-label">
            {date === today ? "Today" : day(date)} <span>{items.length}</span>
          </h3>
          <ul className="group-list">
            {items.map((e) => (
              <Item key={e.card.id + e.label} c={e.card} entry={e} cards={list} b={b} later={later} />
            ))}
          </ul>
        </div>
      ))}
      {!week && beyond > 0 && (
        <button className="btn small plain" aria-expanded={future} onClick={() => showFuture(!future)}>
          {future ? "Hide" : "Show"} {beyond} beyond two weeks
        </button>
      )}
    </section>
  );
}

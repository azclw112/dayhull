import { useState } from "react";
import { latest, type Card } from "../core.ts";
import { facets } from "../filing.ts";
import { visibleToday } from "../engine/day.ts";
import { isEvening, sideQuests, dontMiss } from "../quests.ts";
import { localDate } from "../brief.ts";
import { ref, when, type Board } from "./common.tsx";
import "./side-quests.css";

export async function changeSide(b: Board, c: Card, side: "main" | "side" | null) {
  const card = ref(c);
  const next = await b.submit({ op: "side", ...card, side });
  if (!next) return;
  const keep = side === "side" && (c.place === "first" || c.place === "today");
  b.toast({
    text: keep
      ? "Side quest kept in Today."
      : side === "side"
        ? "Marked as a side quest."
        : side === "main"
          ? "Part of your day."
          : "Using your filing rules.",
    label: "Undo",
    action: () => void b.submit({ op: "side", ...card, side: c.side ?? null }),
  });
}

export function MissBy({ b, c }: { b: Board; c: Card }) {
  const today = localDate(b.now);
  const [day, change] = useState(c.missBy && c.missBy >= today ? c.missBy : today);
  const auto = dontMiss(b.s, { ...c, missBy: undefined }, b.now);
  async function send(day: string | null) {
    if (b.busy) return;
    const card = ref(c);
    if (await b.submit({ op: "miss", ...card, day })) {
      b.show(null);
      b.toast({
        text: day ? "Marked for " + day + "." : "Removed your date.",
        label: "Undo",
        action: () => void b.submit({ op: "miss", ...card, day: c.missBy ?? null }),
      });
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (day >= today) void send(day);
      }}
    >
      <p>{latest(c).ask.title}</p>
      <p className="hint">
        This appears in Don’t miss from seven days before your date until you answer. It can come through even
        when it’s a side quest.
      </p>
      <label>
        By which day?
        <input type="date" min={today} value={day} onChange={(e) => change(e.target.value)} required />
      </label>
      {auto && <p className="hint">A deadline on the card can also put it in Don’t miss.</p>}
      <div className="buttons">
        <button className="btn primary" disabled={!day || day < today || b.busy}>
          Save date
        </button>
        {c.missBy && (
          <button type="button" className="btn plain" onClick={() => send(null)} disabled={b.busy}>
            Remove my date
          </button>
        )}
      </div>
    </form>
  );
}

function names(s: string) {
  return s
    .split("\n")
    .map((v) => v.trim())
    .filter(Boolean);
}
export function EveningSettings({ b }: { b: Board }) {
  const [hour, pick] = useState(b.s.eveningHour ?? 19);
  const [areas, group] = useState((b.s.sideAreas ?? []).join("\n"));
  const [matters, track] = useState((b.s.sideMatters ?? []).join("\n"));
  const candidates = [...new Set(b.s.cards.map((c) => facets(c).area).filter((a): a is string => !!a))]
    .sort()
    .slice(0, 12);
  const invalid = [names(areas), names(matters)].some(
    (values) => values.length > 50 || values.some((v) => v.length > 280),
  );
  function toggle(area: string) {
    const rest = names(areas).filter((a) => a.toLowerCase() !== area.toLowerCase());
    group((rest.length === names(areas).length ? [...rest, area] : rest).join("\n"));
  }
  return (
    <form
      className="evening-settings"
      onSubmit={async (e) => {
        e.preventDefault();
        if (invalid || b.busy) return;
        if (await b.submit({ op: "evening", hour, areas: names(areas), matters: names(matters) })) {
          b.show(null);
          b.toast({ text: "Evening starts at " + hour + ":00." });
        }
      }}
    >
      <p>
        Side quests wait until the evening. Urgent work, decisions you’ve protected and anything you choose
        for Today can still come through.
      </p>
      <label>
        Evening starts at
        <select value={hour} onChange={(e) => pick(Number(e.target.value))}>
          {Array.from({ length: 9 }, (_, i) => (
            <option value={15 + i} key={i}>
              {15 + i}:00
            </option>
          ))}
        </select>
      </label>
      <p className="hint">Evening ends at 06:00, local time.</p>
      <label>
        Side project areas
        <textarea
          rows={2}
          placeholder="One area per line"
          value={areas}
          onChange={(e) => group(e.target.value)}
        />
      </label>
      {!!candidates.length && (
        <div className="area-picks">
          {candidates.map((area) => (
            <button
              type="button"
              key={area}
              aria-pressed={names(areas).some((v) => v.toLowerCase() === area.toLowerCase())}
              onClick={() => toggle(area)}
            >
              {area}
            </button>
          ))}
        </div>
      )}
      <label>
        Specific matters
        <textarea
          rows={2}
          placeholder="One matter per line"
          value={matters}
          onChange={(e) => track(e.target.value)}
        />
      </label>
      <p className="hint">
        Names match exactly, ignoring case. Work the planner ties to your goal stays in the day unless you
        choose a specific matter or mark the card yourself.
      </p>
      {invalid && (
        <p role="alert" className="validation">
          Use up to 50 names per field and up to 280 characters per name.
        </p>
      )}
      <div className="buttons">
        <button className="btn primary" disabled={invalid || b.busy}>
          Save evening
        </button>
      </div>
    </form>
  );
}

export function SideQuests({ b }: { b: Board }) {
  const hour = b.s.eveningHour ?? 19;
  const quests = sideQuests(b.s, b.now);
  const groups = [
    { title: "To pick from", cards: quests.filter((c) => c.place !== "later") },
    { title: "In Later", cards: quests.filter((c) => c.place === "later") },
  ];
  return (
    <main className="page tm-page quest-page">
      <div className="page-inner wide">
        <header className="page-head tm-head">
          <div>
            <h1>Side quests</h1>
            <p>
              {isEvening(b.now, hour)
                ? "It’s your evening. Available side quests are back in Today."
                : "Out of Today until " +
                  hour +
                  ":00. Urgent work and anything in Don’t miss still come through."}
            </p>
          </div>
          <div className="tm-controls">
            <button className="btn secondary small" onClick={() => b.show("evening")}>
              Your evening
            </button>
          </div>
        </header>
        {!quests.length && (
          <p className="team-empty">
            No side quests. Use a card’s menu to make it a side quest or pick side project areas in Your
            evening.
          </p>
        )}
        {groups.map(
          ({ title, cards }) =>
            cards.length > 0 && (
              <section className="group" key={title}>
                <h2 className="group-label">
                  {title} <span className="team-count">{cards.length}</span>
                </h2>
                <ul className="group-list">
                  {cards.map((c) => {
                    const a = latest(c),
                      file = facets(c),
                      label = [file.area, file.stream, file.matter].filter(Boolean).join(" / ");
                    return (
                      <li className="team-row" key={c.id}>
                        <button className="team-row-open" onClick={() => b.open(c, cards, "Side quests")}>
                          <span className="ask-body">
                            <span className="ask-title">{a.ask.title}</span>
                            <span className="ask-why">
                              #{c.id} · {c.owner} ·{" "}
                              {c.side === "side" ? "You made it a side quest" : label || "Side project"} ·{" "}
                              {c.snooze
                                ? "Returns " + when(c.snooze.until)
                                : "Waiting since " + when(a.askedAt)}
                            </span>
                            {visibleToday(b.s, c, b.now) && <span className="lane-chip">In Today</span>}
                          </span>
                        </button>
                        <span className="team-row-actions">
                          <button className="btn small plain" onClick={() => b.move(c, "today")}>
                            Do today
                          </button>
                          <button className="btn small plain" onClick={() => void changeSide(b, c, "main")}>
                            Not a side quest
                          </button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ),
        )}
      </div>
    </main>
  );
}

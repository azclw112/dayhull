import { useMemo, useState, type CSSProperties } from "react";
import { latest, type Card } from "../core.ts";
import { facets } from "../filing.ts";
import { reviewOf, type ReviewView, type ReviewWindow } from "../metrics.ts";
import { GOAL, REST, useChartPage, longDay, shortDay, weekday } from "./analytics/chart.ts";
import { DayBars } from "./analytics/DayBars.tsx";
import { SplitBar } from "./analytics/Meter.tsx";
import { Patterns } from "./analytics/Patterns.tsx";
import { Block, Tile, plural, useChartSetting } from "./analytics/Parts.tsx";
import { Modal, ref, stateLabel, when, type Board } from "./common.tsx";
import "./analytics/review.css";

const percent = (n: number | null) => (n === null ? "–" : Math.round(n * 100) + "%");
const windows = [7, 14, "all"] as const;
const handoffLabels = {
  finished: "Result",
  returned: "Follow-up",
  queued: "Awaiting pickup",
  received: "Received",
  dropped: "Dropped",
};
const outcomes = [
  { key: "done", label: "Done", colour: "var(--ok)" },
  { key: "team", label: "With the team", colour: GOAL },
  { key: "you", label: "Still on you", colour: "var(--caution)" },
  { key: "dropped", label: "Dropped", colour: REST },
] as const;
const split = [
  { key: "goal", label: "On the goal", colour: GOAL },
  { key: "other", label: "Other", colour: REST },
  { key: "unrated", label: "Unrated", colour: "var(--r-c1)" },
];

type Field =
  | "owner"
  | "day"
  | "flow"
  | "kind"
  | "speed"
  | "stream"
  | "hour"
  | "share"
  | "outcome"
  | "window"
  | "streak"
  | "results"
  | "pending"
  | "dropped"
  | "answers"
  | "reminders";
type Pick = (field: Field, key?: string) => void;

export function Review({ b }: { b: Board }) {
  const [window, setWindow] = useChartSetting<ReviewWindow>("review.window", 7);
  const minute = Math.floor(b.now / 60000);
  const view = useMemo(
    () => reviewOf(b.s, windows.includes(window) ? window : 7, Date.now()),
    [b.s, b.s.version, minute, window],
  );
  const page = useChartPage("review:" + view.window);
  const [selection, set] = useState<{ field: Field; key: string } | null>(null);
  const pick: Pick = (field, key = "") => set({ field, key });
  const { share, before, putOff, moves, answers, reminders } = view;
  const name =
    view.window === "all" ? "since " + shortDay(view.since) : "in the last " + view.window + " days";
  const comparison =
    before?.share != null ? " vs " + percent(before.share) + " in the previous " + view.window + " days" : "";
  const rated = answers.filter((a) => a.goal !== undefined);
  return (
    <main ref={page} className="page">
      <div className="page-inner wide review">
        <header className="page-head review-head">
          <div>
            <div className="r-page-title">
              <h1>Review</h1>
              <button onClick={() => b.go("usage")}>Usage →</button>
            </div>
            <p>
              {b.s.goalStale ? "Goal due for review · " : b.s.goal ? "Current goal " : ""}
              <button className="r-goal" onClick={() => b.show("goal")}>
                <b>{b.s.goal || "Set a goal"}</b>
              </button>
            </p>
            {b.s.target && <p className="r-target">{b.s.target}</p>}
          </div>
          <div className="seg" role="group" aria-label="How far back">
            {windows.map((w) => (
              <button key={w} aria-pressed={view.window === w} onClick={() => setWindow(w)}>
                {w === "all" ? "Everything" : w + " days"}
              </button>
            ))}
          </div>
        </header>
        <Tiles view={view} pick={pick} />
        <Block
          title="Done per day"
          note={
            share.cards
              ? "Cards you answered or dropped " +
                name +
                ". Blue marks links to the goal at the time. A dot marks a goal move answered that day. Select a day to see the cards."
              : "No answers or drops " + name + ". Your first response will appear here."
          }
        >
          <DayBars
            label="Cards you worked on each day"
            onDay={(day) => pick("day", day)}
            bars={view.days.map((d) => ({
              day: d.day,
              segments: [
                { key: "goal", colour: GOAL, value: d.goalCards },
                { key: "other", colour: REST, value: d.cards - d.goalCards },
              ],
              note:
                plural(d.cards, "card") +
                ", " +
                d.goalCards +
                " on the goal" +
                (d.putOff ? ", " + d.putOff + " put off" : ""),
              mark: d.moveDone,
            }))}
          />
        </Block>
        <div className="r-pair">
          <Block
            title="Did it move the goal?"
            note={
              share.rated
                ? share.goalCards +
                  " of " +
                  plural(share.rated, "rated card") +
                  " linked to the goal" +
                  comparison +
                  ". Each card counts once per period."
                : "No rated cards in this period. Agents record alignment when you act."
            }
          >
            <SplitBar
              label="Goal alignment"
              onPick={(key) => pick("share", key)}
              parts={split.map((part, i) => ({
                ...part,
                value: [share.goalCards, share.rated - share.goalCards, share.cards - share.rated][i],
              }))}
            />
          </Block>
          <Block
            title="What came of the goal cards"
            note="Where those cards stand now. Check reported results against your target."
          >
            <SplitBar
              label="Where the goal cards stand now"
              onPick={(key) => pick("outcome", key)}
              parts={outcomes.map((part) => ({ ...part, value: view.outcomes.get(part.key)?.length ?? 0 }))}
            />
          </Block>
        </div>
        <div className="r-links">
          <button onClick={() => pick("answers")}>
            {plural(answers.length, "answer")}
            {rated.length > 0 &&
              " · " + rated.filter((a) => a.goal).length + " of " + rated.length + " rated on goal"}
          </button>
          <button onClick={() => pick("results")}>{plural(view.results.length, "reported result")}</button>
          <button onClick={() => pick("pending")}>{view.pending.length} awaiting pickup</button>
          <button onClick={() => pick("dropped")}>{view.dropped.length} dropped</button>
        </div>
        <Block
          title="Putting off"
          note={
            putOff.length
              ? "Still on you, with goal cards first. Includes requests waiting at least three days."
              : "No postponed or long-waiting cards on you now."
          }
        >
          {putOff.length > 0 && (
            <ul className="r-rows">
              {putOff.map(({ card, count, waitingDays, goal }) => (
                <li className="r-row" key={card.id}>
                  <button className="r-row-main" onClick={() => b.open(card)}>
                    <span className="r-row-title">
                      {goal && <i className="r-goal-dot" />}
                      {latest(card).ask.title}
                    </span>
                    <span className="r-row-meta">
                      {[
                        count ? "Put off " + count + "×" : null,
                        waitingDays ? "Waiting " + plural(waitingDays, "day") : "Came today",
                        card.owner,
                        facets(card).area,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </button>
                  {count >= 3 && <span className="r-heat">{count}×</span>}
                  {card.place !== "today" && card.place !== "first" && (
                    <button className="btn small plain" onClick={() => b.move(card, "today")}>
                      Today
                    </button>
                  )}
                  <button
                    className="btn small plain"
                    onClick={() => b.show({ type: "postpone", ...ref(card) })}
                  >
                    Later
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Block>
        <Block
          title="Reminders you set"
          note={
            reminders.size
              ? "Returned to your board, grouped by due date. This measures return time on the board, independent of desktop alerts."
              : "No exact reminders returned for this period."
          }
        >
          {reminders.size > 0 && (
            <ul className="r-rows r-reminders">
              {[...reminders]
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([day, events]) => (
                  <li key={day}>
                    <button onClick={() => pick("reminders", day)}>
                      <span className="r-reminder-day">
                        {weekday(day)} {shortDay(day)}
                      </span>
                      <span>
                        {events.filter((e) => e.at - e.until! <= 60000).length} of {events.length} back within
                        a minute
                      </span>
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </Block>
        <Block
          title="Daily goal move"
          note={
            moves.length
              ? "Answered the same day on " +
                moves.filter((m) => m.outcome === "same_day").length +
                " of " +
                plural(moves.length, "day") +
                ". The last recommendation of each day counts."
              : "When a planner picks a goal move, you’ll see it here."
          }
        >
          {moves.length > 0 && (
            <ol className="r-moves">
              {moves.map((m, i) => (
                <li className={"r-move " + m.outcome} key={m.day} style={{ "--i": i } as CSSProperties}>
                  <button onClick={() => b.open(m.card)}>
                    <span className="r-move-day">
                      {weekday(m.day)} {shortDay(m.day)}
                    </span>
                    <span className="r-move-mark">
                      {m.outcome === "same_day" ? "✓" : m.outcome === "later" ? "↻" : "○"}
                    </span>
                    <span className="r-move-title">{m.title}</span>
                    <span className="r-move-day">
                      {m.outcome === "same_day"
                        ? "Answered that day"
                        : m.outcome === "later"
                          ? "Answered later"
                          : "Unanswered"}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </Block>
        {view.handoffs.length > 0 && (
          <Block
            title="Agent handoffs"
            note="One dot per answer, oldest first. Pick an agent to inspect the receipts and results."
          >
            <ul className="r-rows r-handoffs">
              {view.handoffs.map(({ owner, states, receipts, rows }) => (
                <li key={owner}>
                  <button onClick={() => pick("owner", owner)}>
                    <b>{owner}</b>
                    <span className="r-states">
                      {states.map((state, i) => (
                        <i
                          key={i}
                          className={"r-state " + state}
                          title={handoffLabels[state] + " · " + rows[i].round.ask.title}
                        />
                      ))}
                    </span>
                    <span>
                      {receipts} of {states.length} received
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <ul className="r-key">
              {Object.entries(handoffLabels)
                .filter(([id]) => view.handoffs.some((h) => h.states.some((s) => s === id)))
                .map(([id, label]) => (
                  <li key={id}>
                    <i className={"r-state " + id} />
                    {label}
                  </li>
                ))}
            </ul>
          </Block>
        )}
        {view.history.some((d) => d.cards) || view.days.some((d) => d.landed || d.cleared) ? (
          <Patterns view={view} pick={pick} />
        ) : null}
        <p className="r-updated">
          Local days since {longDay(view.since)}. Alignment is an agent assessment recorded at the time of
          your decision.
        </p>
        {selection && <Breakdown b={b} view={view} selection={selection} close={() => set(null)} />}
      </div>
    </main>
  );
}

function Tiles({ view: v, pick }: { view: ReviewView; pick: Pick }) {
  const diff = v.before?.cards ? (v.share.cards - v.before.cards) / v.before.cards : null;
  const prior = v.before?.share;
  return (
    <div className="r-tiles">
      <Tile
        i={0}
        label="Today"
        value={v.today.cards}
        sub={v.today.goalCards + " on the goal"}
        onClick={() => pick("day", v.today.day)}
      />
      <Tile
        i={1}
        label={v.window === "all" ? "Everything" : v.window + " days"}
        value={v.share.cards}
        tone={diff === null ? "" : diff >= 0 ? "up" : "down"}
        sub={
          diff === null
            ? "cards worked on"
            : (diff >= 0 ? "+" : "−") + percent(Math.abs(diff)) + " vs the " + v.window + " days before"
        }
        onClick={() => pick("window")}
      />
      <Tile
        i={2}
        label="On the goal"
        value={percent(v.share.share)}
        tone="goal"
        sub={
          prior != null && v.share.share != null
            ? "previously " + percent(prior)
            : v.share.rated
              ? v.share.goalCards + " of " + v.share.rated + " rated"
              : "No rated cards"
        }
        onClick={() => pick("share", "goal")}
      />
      <Tile
        i={3}
        label="Goal streak"
        value={plural(v.streak, "day")}
        sub="in a row with goal work"
        onClick={() => pick("streak")}
      />
      <Tile
        i={4}
        label="Best day so far"
        value={v.best?.cards ?? "–"}
        sub={v.best ? longDay(v.best.day) : "nothing yet"}
        onClick={v.best ? () => pick("day", v.best!.day) : undefined}
      />
    </div>
  );
}

type Row = { card: Card; title?: string; note: string };
function details(view: ReviewView, field: Field, key: string, cards: Card[]): { title: string; rows: Row[] } {
  const selected = (title: string, work = view.touched) => ({
    title,
    rows: work.map((w) => ({
      card: w.card,
      title: w.round.ask.title,
      note: [
        when(w.at),
        w.kind === "drop" ? "Dropped" : "Answered",
        w.goal === true ? "On goal" : w.goal === false ? "Other" : "Unrated",
      ].join(" · "),
    })),
  });
  const bucket = (items: { key: string; label?: string; name?: string; rows: ReviewView["touched"] }[]) => {
    const found = items.find((r) => r.key === key);
    return selected(found?.label ?? found?.name ?? "Cards", found?.rows ?? []);
  };
  switch (field) {
    case "owner": {
      const group = view.handoffs.find((h) => h.owner === key);
      return {
        title: key + " · Handoffs",
        rows:
          group?.rows.map(({ card, at, round }, i) => ({
            card,
            title: round.ask.title,
            note: [
              "Answered " + when(at),
              round.receivedAt != null ? "Received " + when(round.receivedAt) : null,
              round.result || handoffLabels[group.states[i]],
            ]
              .filter(Boolean)
              .join(" · "),
          })) ?? [],
      };
    }
    case "window":
      return selected("Cards worked on");
    case "day":
      return selected(longDay(key), view.history.find((d) => d.day === key)?.rows ?? []);
    case "streak":
      return selected(
        "Consecutive goal days",
        view.history
          .filter((d) => d.goalCards)
          .slice(-view.streak)
          .flatMap((d) => d.rows.filter((w) => w.goal && view.streak > 0)),
      );
    case "hour": {
      const [day, hour] = key.split("-").map(Number);
      return selected(
        ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][day] +
          " · " +
          String(hour).padStart(2, "0") +
          ":00",
        [...new Map(view.byHour.get(key)?.map((w) => [w.day + ":" + w.card.id, w])).values()],
      );
    }
    case "flow": {
      const d = view.history.find((d) => d.day === key);
      return {
        title: longDay(key),
        rows: [...new Set([...(d?.inbound ?? []), ...(d?.outbound ?? [])])].map((card) => ({
          card,
          note: [d?.inbound.has(card) ? "Came to you" : "", d?.outbound.has(card) ? "Left you" : ""]
            .filter(Boolean)
            .join(" · "),
        })),
      };
    }
    case "kind":
      return bucket(view.kinds);
    case "speed":
      return bucket(view.speed);
    case "stream":
      return bucket(view.streams);
    case "share":
      return selected(
        split.find((p) => p.key === key)!.label,
        view.touched.filter((w) => w.goal === (key === "unrated" ? undefined : key === "goal")),
      );
    case "outcome": {
      const p = outcomes.find((p) => p.key === key)!;
      return selected(p.label + " · Goal cards", view.outcomes.get(p.key) ?? []);
    }
    case "answers":
      return selected("Answers", [...view.answers].reverse());
    case "reminders":
      return {
        title: "Reminders · " + shortDay(key),
        rows: (view.reminders.get(key) ?? []).flatMap((e) => {
          const card = cards.find((c) => c.id === e.cardId);
          return card ? [{ card, note: "Due " + when(e.until!) + " · Back " + when(e.at) }] : [];
        }),
      };
    case "pending":
    case "dropped":
    case "results":
      return {
        title: { pending: "Awaiting pickup", dropped: "Dropped", results: "Reported results" }[field],
        rows: view[field].map(({ card, at }) => ({
          card,
          note: [when(at), latest(card).result ?? card.dropReason].filter(Boolean).join(" · "),
        })),
      };
  }
}

function Breakdown({
  view,
  b,
  selection,
  close,
}: {
  b: Board;
  view: ReviewView;
  selection: { field: Field; key: string };
  close: () => void;
}) {
  const { title, rows } = details(view, selection.field, selection.key, b.s.cards);
  return (
    <Modal title={title} close={close}>
      {!rows.length ? (
        <p>No matching cards.</p>
      ) : (
        <ul className="r-rows r-details">
          {rows.map(({ card, title: cardTitle, note }, i) => (
            <li className="r-row" key={i}>
              <button
                className="r-row-main"
                onClick={() => {
                  close();
                  b.open(card, [...new Set(rows.map((r) => r.card))], title || "Review");
                }}
              >
                <span className="r-row-title">{cardTitle ?? latest(card).ask.title}</span>
                <span className="r-row-meta">
                  {card.owner} · {stateLabel(card)}
                </span>
                <span className="r-row-meta">{note}</span>
              </button>
              {card.droppedAt != null && (
                <button
                  disabled={b.busy}
                  className="btn plain small"
                  onClick={() => b.submit({ op: "restore", ...ref(card) })}
                >
                  Restore
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

import { SampleWeather } from "./Weather.tsx";
import { trial } from "./session.ts";
import { DemoShelf } from "./DemoShelf.tsx";
import { BriefMark } from "./Library.tsx";
import { useMemo, useState } from "react";
import { reviewOf } from "../metrics.ts";
import { latest, status, type Card } from "../core.ts";
import { facts } from "../engine/index.ts";
import { quest } from "../engine/day.ts";
import { awayFromDay, isSide, sideQuests } from "../quests.ts";
import { SideLine } from "./today/QuestLines.tsx";
import { Avatar, day, labelOf, stateLabel, useBoardSetting, when, type Board } from "./common.tsx";
import { Lanes } from "./Lanes.tsx";
import { Focus, TimerBar } from "./Focus.tsx";
import { CardPeek } from "./Peek.tsx";
import { Row, useRowKeys } from "./Rows.tsx";
import { facets } from "../filing.ts";
import { ScopeBar, type Display } from "./today/ScopeBar.tsx";
import {
  scopeView,
  asScope,
  chosen,
  sorted,
  dimensions,
  dueOrder,
  impactOrder,
  type Scope,
} from "./today/scope.ts";
import { todayPlan, dayStart, placeOnto, type Window } from "./today/plan.ts";
import { DragDock } from "./today/Drag.tsx";
import { useCatchUp } from "./today/CatchUp.tsx";

function Returns({ b }: { b: Board }) {
  const returned = b.s.cards.filter(
    (c) =>
      !c.seenAt &&
      c.place !== "later" &&
      !awayFromDay(b.s, c, b.now) &&
      (status(c) === "finished" || (status(c) === "waiting" && latest(c).revision > 1)),
  );
  returned.sort(
    (a, b) => (latest(b).finishedAt ?? latest(b).askedAt) - (latest(a).finishedAt ?? latest(a).askedAt),
  );
  if (!returned.length) return null;
  return (
    <section className="returns" aria-label="Back from your team">
      {returned.slice(0, 2).map((c) => {
        const r = latest(c);
        return (
          <button key={c.id} onClick={() => b.open(c, returned, "Back from your team")}>
            <Avatar c={c} size={29} />
            <span className="return-preview">
              <b>
                {c.owner} · {r.result ? "Result reported" : r.ask.title}
              </b>
              <span>{r.result || r.ask.changed || r.ask.question}</span>
            </span>
            <span className="return-type">{r.result ? "Read result" : "Review changes"} →</span>
          </button>
        );
      })}
      {returned.length > 2 && (
        <button onClick={() => b.go("inbox")}>Open all {returned.length} updates in Inbox →</button>
      )}
    </section>
  );
}

function WeekLine({ b }: { b: Board }) {
  const today = dayStart(b.now);
  const { answers, putOff, streak } = useMemo(() => reviewOf(b.s, 7), [b.s, b.s.version, today]);
  const stuck = putOff.find((c) => c.count >= 2);
  const rated = answers.filter((r) => r.goal !== undefined);
  const count = rated.filter((r) => r.goal).length;
  const unrated = answers.length - rated.length;
  const goalsChanged = rated.some((r) => r.round.goalAtAnswer?.goalVersion !== b.s.goalVersion);
  return (
    <button
      className="hero-week"
      onClick={() => b.go("review")}
      title="Review answers against the goal in effect when you answered"
    >
      <span style={{ flex: "0 1 auto" }}>
        Last 7 days ·{" "}
        {rated.length ? (
          <>
            <b>
              {count} of {rated.length}
            </b>{" "}
            {unrated ? "rated " : ""}
            {rated.length === 1 ? "answer" : "answers"} linked to{" "}
            {goalsChanged ? "the goal at the time" : "your goal"}
            {unrated > 0 && " · " + unrated + " unrated"}
          </>
        ) : answers.length ? (
          answers.length + " " + (answers.length === 1 ? "answer" : "answers") + " · none rated"
        ) : (
          "No answers yet"
        )}
      </span>
      {stuck ? (
        <span className="hero-week-stuck" title={latest(stuck.card).ask.title}>
          Put off {stuck.count} times · {latest(stuck.card).ask.title}
        </span>
      ) : (
        streak > 1 && <span>{streak}-day goal streak</span>
      )}
    </button>
  );
}

const pastCard = (c: Card) => status(c) === "dropped" || status(c) === "finished";
function Results({ b, active, past }: { b: Board; active: Card[]; past: Card[] }) {
  if (!active.length && !past.length)
    return (
      <p className="lane-empty" role="status">
        No matching cards. Try another word or clear your filters.
      </p>
    );
  return (
    <>
      {[
        { label: "Active", cards: active },
        { label: "Past", cards: past },
      ].map(
        (group) =>
          group.cards.length > 0 && (
            <section className="group" key={group.label}>
              <h2 className="group-label">
                {group.label} <span className="team-count">{group.cards.length}</span>
              </h2>
              <ul className="rows side-rows">
                {group.cards.map((c) => {
                  const lane =
                    c.place === "later"
                      ? "Later"
                      : c.place === "first"
                        ? "First"
                        : c.place === "today"
                          ? "Today"
                          : "New";
                  const tag =
                    status(c) === "waiting"
                      ? (quest(b.s, c, b.now) ??
                        (isSide(b.s, c, b.now) && c.place === "queue" ? "Side quest" : lane))
                      : stateLabel(c);
                  return (
                    <Row
                      key={c.id}
                      b={b}
                      c={c}
                      group={group}
                      chip={tag}
                      reason={c.snooze ? c.owner + " · Back " + when(c.snooze.until) : undefined}
                    />
                  );
                })}
              </ul>
            </section>
          ),
      )}
    </>
  );
}

export function Home({
  b,
  visible,
  layout,
  changeLayout,
}: {
  b: Board;
  visible: boolean;
  layout: "focus" | "lanes";
  changeLayout: (s: "focus" | "lanes") => void;
}) {
  const { s, now } = b;
  const [initial, save] = useBoardSetting<Scope>("today.default", {});
  const [scope, setScope] = useState<Scope>(() => asScope(initial));
  const [q, search] = useState("");
  const [display, displayAs] = useState<Display>({ group: "Priority", sort: "Priority" });
  const [compact, shrink] = useBoardSetting("compact", false);
  const [minutes, budget] = useBoardSetting("minutes", 45);
  const [availability, setAvailability] = useBoardSetting<{ day: number; windows: Window[] } | null>(
    "today.windows",
    null,
  );
  const dayKey = dayStart(now);
  const windows =
    availability?.day === dayKey && Array.isArray(availability.windows) ? availability.windows : undefined;
  const running = !!b.timer && !b.timer.pausedAt;
  const mode = running ? "focus" : layout;
  const query = running ? "" : q.trim().toLowerCase();
  const view = scopeView(s, now, running ? {} : scope, query);
  const { active: filtered, past } = view;
  const scoped = !!(chosen(scope).length || query);
  const active = s.cards.filter((c) => !pastCard(c));
  const subset = { ...s, cards: filtered };
  const plan =
    mode === "focus" && !query
      ? todayPlan(s, filtered, now, minutes, windows, running ? b.timer! : undefined)
      : null;
  const catchUp = useCatchUp(b, visible, plan?.held ?? []);
  const hour = new Date(now).getHours();
  const sample = DEMO || trial;
  const layoutPicker = active.length > 0 && !running && !query && (
    <div className="seg" role="group" aria-label="Layout">
      {(["lanes", "focus"] as const).map((x) => (
        <button
          key={x}
          aria-pressed={mode === x}
          onClick={() => {
            changeLayout(x);
            displayAs({ group: "Priority", sort: "Priority" });
          }}
        >
          {x === "lanes" ? "Lanes" : "Focus"}
        </button>
      ))}
    </div>
  );
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  function reorder(c: Card, onto: number) {
    if (!plan || running) return;
    const pos = placeOnto(plan, c.id, onto);
    if (pos !== null) b.pin(c, pos);
  }
  useRowKeys(b, plan && !running ? reorder : undefined, visible);
  return (
    <main className={"page home" + (compact ? " compact" : "") + (mode === "focus" ? " focus-layout" : "")}>
      <div className="home-inner">
        <header className="hero">
          <div className="hero-main">
            <p className="hero-date">{day(now)}</p>
            <h1>{greeting}</h1>
            <button
              className="hero-goal"
              onClick={() => b.show("goal")}
              title={s.goalStale ? "Review goal" : "Edit goal"}
            >
              <span className="hero-goal-line">
                <span className="hero-goal-text">{s.goal || "Set your first goal"}</span>
                {s.goalStale && <span className="hero-goal-chip">Review due</span>}
              </span>
              {s.goalFocus && (
                <span className="goal-now">
                  <span className="goal-now-label">Right now{s.goalStale ? " · paused" : ""}</span>
                  {s.goalFocus}
                </span>
              )}
            </button>
            {s.goal && <WeekLine b={b} />}
          </div>
          {sample ? (
            <div className="hero-side">
              <BriefMark b={b} />
              <SampleWeather now={now} />
            </div>
          ) : (
            !running && !query && <BriefMark b={b} />
          )}
          {!sample && layoutPicker}
        </header>
        {DEMO && !running && !query && <DemoShelf b={b} />}
        {mode === "lanes" && !scoped && <Returns b={b} />}
        {b.timer?.pausedAt && !plan && <TimerBar b={b} held={[]} />}
        {!s.goal || !s.cards.length ? (
          <Welcome b={b} />
        ) : (
          <>
            {!running && (
              <ScopeBar
                layoutPicker={sample && layoutPicker}
                b={b}
                visible={visible}
                scope={scope}
                setScope={setScope}
                q={q}
                search={search}
                view={view}
                display={display}
                setDisplay={(d) => {
                  displayAs(d);
                  changeLayout("lanes");
                }}
                compact={compact}
                shrink={shrink}
                save={save}
                hasDefault={!!chosen(asScope(initial)).length}
              />
            )}
            {query ? (
              <Results b={b} active={filtered} past={past} />
            ) : plan ? (
              <Focus
                b={b}
                scoped={filtered}
                plan={plan}
                minutes={minutes}
                setMinutes={budget}
                windows={windows}
                setWindows={(w) => setAvailability(w ? { day: dayKey, windows: w } : null)}
                reorder={reorder}
                catchUp={catchUp}
                filtered={scoped}
              />
            ) : display.group === "Priority" && display.sort === "Priority" ? (
              <Lanes b={b} scoped={subset} />
            ) : (
              <Grouped b={b} cards={filtered} display={display} />
            )}
          </>
        )}
      </div>
      {visible && !running && <DragDock b={b} />}
      {visible && <CardPeek asks={query ? s.cards : active} />}
    </main>
  );
}

function Grouped({ cards, display: { group, sort }, b }: { cards: Card[]; display: Display; b: Board }) {
  const shown = sorted(b.s, cards, b.now, sort);
  const groups = new Map<string, Card[]>();
  for (const c of shown) {
    const { area, stream, matter } = facets(c);
    const row = dimensions(c, b.s, b.now);
    const label = {
      Area: area || "Unfiled",
      Owner: c.owner,
      Action: labelOf(c),
      Stream: stream || "No stream",
      Matter: matter || "No matter",
      Impact: row.impact[0],
      Deadline: row.due[0],
      Priority: sort,
    }[group];
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(c);
  }
  const order = group === "Deadline" ? dueOrder : group === "Impact" ? impactOrder : null;
  const labels = [...groups.keys()].sort(order ? (a, b) => order.indexOf(a) - order.indexOf(b) : undefined);
  return (
    <>
      {labels.map((label) => {
        const rows = groups.get(label)!;
        return (
          <section className="group" key={label}>
            <h2 className="group-label">
              {label}
              <span className="team-count">{rows.length}</span>
            </h2>
            <ul className="rows side-rows">
              {rows.map((c) => (
                <Row
                  key={c.id}
                  b={b}
                  c={c}
                  group={{ label, cards: rows }}
                  chip={
                    quest(b.s, c, b.now) ??
                    (c.place === "first"
                      ? "First"
                      : c.place === "today"
                        ? "Today"
                        : (facts(c, b.s, b.now).urgent ?? undefined))
                  }
                />
              ))}
            </ul>
          </section>
        );
      })}
      {!shown.length && <p className="lane-empty">Nothing waiting in this view.</p>}
      <button className="lane-more" onClick={() => b.go("later")}>
        See Later →
      </button>
      <SideLine b={b} cards={sideQuests({ ...b.s, cards }, b.now)} />
    </>
  );
}

function Welcome({ b }: { b: Board }) {
  const needsGoal = !b.s.goal || b.s.goalStale;
  const linked = b.routes.map((r) => r.owner);
  const ready = linked.length > 0;
  const title = needsGoal
    ? b.s.goalStale
      ? "Is this goal still right?"
      : "What would make today count?"
    : ready
      ? "Hand off your first task"
      : "Bring in your agents";
  const action = needsGoal
    ? b.s.goalStale
      ? "Review goal"
      : "Set goal"
    : ready
      ? "New task"
      : "Connect an agent";
  return (
    <section className="welcome">
      <h2>{title}</h2>
      {needsGoal ? (
        <p>
          Give your agents an outcome to aim for. When they need you, they’ll bring back a question, a
          recommendation and what depends on your answer.
        </p>
      ) : ready ? (
        <>
          <p>Linked · {linked.join(", ")}</p>
          <p>
            Start with a small task. When an agent needs a decision, it will appear here. Your answer resumes
            that session. Open Steps on the card to check pickup.
          </p>
        </>
      ) : (
        <p>
          Connect an agent on this computer and link its session. When you answer a question here, DayHull can
          start the next turn for you.
        </p>
      )}
      <div className="buttons">
        <button
          className="btn primary"
          onClick={() => b.show(needsGoal ? "goal" : ready ? "task" : "connect")}
        >
          {action}
        </button>
        {!needsGoal && ready && (
          <button
            className="btn secondary"
            onClick={() => b.panel({ to: linked.length === 1 ? linked[0] : "" })}
          >
            New chat
          </button>
        )}
        {!DEMO && (
          <a className="btn plain" href="/demo" target="_blank" rel="noopener">
            Explore the demo ↗
          </a>
        )}
      </div>
      {!DEMO && !needsGoal && !ready && (
        <details className="try-local">
          <summary>Try automatic resume without a model</summary>
          <p>
            In another terminal, run this from your DayHull folder. Open the new address it prints. A
            temporary board and scripted worker will take you through a decision and a revision.
          </p>
          <code className="snippet">bun run try-resume</code>
        </details>
      )}
    </section>
  );
}

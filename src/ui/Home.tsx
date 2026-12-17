import { BriefMark } from "./Library.tsx";
import { useEffect, useRef, useState } from "react";
import { latest, status, type Card } from "../core.ts";
import { focus, facts } from "../engine/index.ts";
import { Avatar, answered, day, labelOf, stateLabel, useBoardSetting, when, type Board } from "./common.tsx";
import { Lanes } from "./Lanes.tsx";
import { Focus } from "./Focus.tsx";
import { CardPeek } from "./Peek.tsx";
import { Row, useRowKeys } from "./Rows.tsx";
import { FilterIcon, SearchIcon, DisplayIcon, CloseIcon } from "./icons.tsx";

const unique = (values: (string | undefined)[]) =>
  Array.from(new Set(values.filter(Boolean) as string[])).sort();
type Group = "Priority" | "Owner" | "Area" | "Action";
const groups: Group[] = ["Priority", "Owner", "Area", "Action"];
const titleOf = (c: Card, group: Group) =>
  group === "Owner" ? c.owner : group === "Area" ? latest(c).ask.area || "Other" : labelOf(c);

function Tour({ b }: { b: Board }) {
  const item = b.s.cards.find((c) => latest(c).ask.key === "import");
  if (!item || status(item) === "dropped") return null;
  const phase = status(item);
  return (
    <p className="tour-hint">
      {phase === "finished" ? (
        <>
          The worker reported a result.{" "}
          <button className="link-inline" onClick={() => b.go("review")}>
            Review the outcome
          </button>{" "}
          against the target.
        </>
      ) : phase === "waiting" ? (
        latest(item).revision === 1 ? (
          <>
            Try the{" "}
            <button className="link-inline" onClick={() => b.open(item)}>
              company ID decision
            </button>
            . A simulated worker returns with revised copy.
          </>
        ) : (
          <>
            The copy is back.{" "}
            <button className="link-inline" onClick={() => b.open(item)}>
              Check the revision
            </button>{" "}
            against your earlier decision.
          </>
        )
      ) : (
        <>
          Follow the handoff in{" "}
          <button className="link-inline" onClick={() => b.go("team")}>
            Team
          </button>
          . You’ll see the worker’s reply here.
        </>
      )}{" "}
      <button className="link-inline" onClick={() => b.show("goal")}>
        Switch goals
      </button>{" "}
      to compare priorities.
    </p>
  );
}

function Returns({ b }: { b: Board }) {
  const returned = b.s.cards.filter(
    (c) =>
      !c.seenAt &&
      c.place !== "later" &&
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
  const since = b.now - 7 * 86400000;
  const answers = b.s.cards.flatMap((c) =>
    c.history.filter((r) => !r.origin && r.answeredAt != null && r.answeredAt >= since),
  );
  const rated = answers.filter((r) => r.alignedAtAnswer !== undefined);
  const count = rated.filter((r) => r.alignedAtAnswer).length;
  const unrated = answers.length - rated.length;
  const goalsChanged = rated.some((r) => r.goalAtAnswer?.goalVersion !== b.s.goalVersion);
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
    </button>
  );
}

const pastCard = (c: Card) => status(c) === "dropped" || status(c) === "finished";
function matches(c: Card, query: string) {
  if (/^#\d+$/.test(query)) return query === "#" + c.id;
  const terms = [
    c.owner,
    "#" + c.id,
    c.progress,
    c.dropReason,
    c.rank?.why,
    ...(c.notes ?? []).map((n) => n.text),
  ];
  for (const r of c.history) {
    const a = r.ask;
    terms.push(a.title, a.area, a.question, a.brief, a.why, a.changed, a.unlocks, r.result, answered(r));
    if (a.body.type === "review") terms.push(a.body.draft);
    if (a.body.type === "decide") terms.push(...a.body.options.map((o) => o.label));
  }
  return terms.some((text) => text?.toLowerCase().includes(query));
}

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
                  const tag = status(c) === "waiting" ? lane : stateLabel(c);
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
  const [area, select] = useState(""),
    [owner, worker] = useState(""),
    [kind, action] = useState(""),
    [q, search] = useState("");
  const [panel, set] = useState(""),
    [group, groupBy] = useState<Group>("Priority"),
    [unread, filter] = useState(false),
    [aligned, goalOnly] = useState(false);
  const [compact, shrink] = useBoardSetting("compact", false),
    [minutes, budget] = useBoardSetting("minutes", 45);
  const searchBox = useRef<HTMLInputElement>(null);
  const active = s.cards.filter((c) => !pastCard(c));
  const areas = unique(active.map((c) => latest(c).ask.area)),
    owners = unique(active.map((c) => c.owner));
  const scoped = !!(area || owner || kind || q.trim() || unread || aligned);
  const query = q.trim().toLowerCase();
  const found = (c: Card) => {
    const a = latest(c).ask;
    return (
      (!area || a.area === area) &&
      (!owner || owner === c.owner) &&
      (!kind || kind === labelOf(c)) &&
      (!unread || !c.seenAt) &&
      (!aligned || facts(c, s, now).aligned) &&
      (!query || matches(c, query))
    );
  };
  const filtered = scoped ? active.filter(found) : active;
  const past = query ? s.cards.filter((c) => pastCard(c) && found(c)) : [];
  function clear() {
    select("");
    worker("");
    action("");
    search("");
    filter(false);
    goalOnly(false);
  }
  function toggle(name: string) {
    if (panel === "search") search("");
    set(panel === name ? "" : name);
  }
  const running = !!b.timer && !b.timer.pausedAt;
  const mode = running ? "focus" : layout;
  const subset = running ? s : { ...s, cards: filtered };
  const plan = focus(subset, minutes, now, running ? b.timer! : undefined);
  const date = new Date(now),
    hour = date.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const filterCount = [owner, kind, unread, aligned].filter(Boolean).length;
  const count = (a: string) =>
    active.filter(
      (c) => (!a || latest(c).ask.area === a) && status(c) === "waiting" && c.place !== "later" && !c.snooze,
    ).length;
  useRowKeys(b, mode === "focus" && !query ? plan.order : [], visible);
  useEffect(() => {
    if (!visible || running) return;
    function onKey(e: KeyboardEvent) {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.defaultPrevented ||
        document.querySelector("dialog[open],.quick-menu")
      )
        return;
      if (e.key === "Escape") {
        set("");
        search("");
        return;
      }
      if ((e.target as Element)?.closest?.("input,textarea,select,dialog")) return;
      if (e.key === "/") {
        e.preventDefault();
        set("search");
        searchBox.current?.focus();
      }
      if (e.key === "v") toggle("display");
      if (e.key === "f") toggle("filter");
      if (["[", "]"].includes(e.key)) {
        const choices = ["", ...areas];
        select(choices[(choices.indexOf(area) + (e.key === "[" ? -1 : 1) + choices.length) % choices.length]);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
  useEffect(() => {
    if (running) {
      clear();
      set("");
    }
  }, [running]);
  return (
    <main className={"page home" + (compact ? " compact" : "") + (mode === "focus" ? " focus-layout" : "")}>
      <div className="home-inner">
        <header className="hero">
          <div className="hero-main">
            <p className="hero-date">{day(now)}</p>
            <h1>{greeting}</h1>
            <button className="hero-goal" onClick={() => b.show("goal")} title="Edit goal">
              <span className="hero-goal-text">{s.goal || "Set your first goal"}</span>
              {s.goalStale && <span className="hero-goal-chip">Review due</span>}
            </button>
            {s.goal && <WeekLine b={b} />}
          </div>
          {!running && !query && <BriefMark b={b} />}
          {active.length > 0 && !running && !query && (
            <div className="seg" aria-label="Layout">
              {(["lanes", "focus"] as const).map((x) => (
                <button
                  key={x}
                  aria-pressed={mode === x}
                  onClick={() => {
                    changeLayout(x);
                    groupBy("Priority");
                  }}
                >
                  {x === "lanes" ? "Lanes" : "Focus"}
                </button>
              ))}
            </div>
          )}
        </header>
        {!running && !scoped && <Returns b={b} />}
        {!s.goal || !s.cards.length ? (
          <section className="welcome">
            <h2>{s.goal ? "Bring in your agents" : "What would make today count?"}</h2>
            <p>
              {s.goal
                ? "Connect a worker or try a real handoff from a second terminal. The board updates as soon as a card arrives."
                : "Give your agents an outcome to aim for. When they need you, they’ll bring back a question, a recommendation and what depends on your answer."}
            </p>
            {s.goal && <code className="snippet">bun run worker demo sample --wait 120</code>}
            <div className="buttons">
              <button className="btn primary" onClick={() => b.show(s.goal ? "connect" : "goal")}>
                {s.goal ? "Connect an agent" : "Set goal"}
              </button>
              {!DEMO && (
                <a className="btn plain" href="/demo" target="_blank" rel="noopener">
                  Explore the demo ↗
                </a>
              )}
            </div>
          </section>
        ) : (
          <>
            {!running && (
              <div className="scope-bar">
                <div className="scope-head">
                  <div className="scope-tabs" role="tablist" aria-label="Areas">
                    {["", ...areas].map((a) => (
                      <span key={a} className={"scope-tab" + (area === a ? " on" : "")}>
                        <button role="tab" aria-selected={area === a} onClick={() => select(a)}>
                          {a || "All"} <span className="scope-count">{count(a)}</span>
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="scope-tools">
                    <button
                      className="scope-icon"
                      aria-label="Search"
                      title="Search (/)"
                      aria-expanded={panel === "search"}
                      onClick={() => toggle("search")}
                    >
                      <SearchIcon />
                    </button>
                    <button
                      className={"scope-icon" + (filterCount ? " on" : "")}
                      aria-label="Filters"
                      title="Filters (f)"
                      aria-expanded={panel === "filter"}
                      onClick={() => toggle("filter")}
                    >
                      <FilterIcon />
                      {!!filterCount && <span className="scope-count">{filterCount}</span>}
                    </button>
                    <button
                      className="scope-icon"
                      aria-label="Display"
                      title="Display (v)"
                      aria-expanded={panel === "display"}
                      onClick={() => toggle("display")}
                    >
                      <DisplayIcon />
                    </button>
                  </div>
                </div>
                {panel === "search" && (
                  <div className="filters-line">
                    <input
                      ref={searchBox}
                      autoFocus
                      className="scope-search"
                      placeholder="Search titles, notes, results or #123"
                      aria-label="Search cards"
                      value={q}
                      onChange={(e) => search(e.target.value)}
                      onKeyDown={(e) => {
                        if (!query || e.nativeEvent.isComposing) return;
                        const cards = filtered.length ? filtered : past;
                        if (!cards.length) return;
                        if (e.key === "Enter") {
                          e.preventDefault();
                          b.open(cards[0], cards, filtered.length ? "Active" : "Past");
                        }
                        if (e.key === "ArrowDown") {
                          e.preventDefault();
                          e.currentTarget
                            .closest(".home")
                            ?.querySelector<HTMLElement>("[data-open]")
                            ?.focus();
                        }
                      }}
                    />
                    <button className="scope-icon" aria-label="Close search" onClick={() => toggle("search")}>
                      <CloseIcon />
                    </button>
                  </div>
                )}
                {panel === "filter" && (
                  <div className="filters-line">
                    <label>
                      Agent{" "}
                      <select value={owner} onChange={(e) => worker(e.target.value)}>
                        <option value="">All</option>
                        {owners.map((w) => (
                          <option key={w}>{w}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Action{" "}
                      <select value={kind} onChange={(e) => action(e.target.value)}>
                        <option value="">All</option>
                        {["Decide", "Review", "Provide"].map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <input type="checkbox" checked={unread} onChange={(e) => filter(e.target.checked)} />{" "}
                      Unread
                    </label>
                    <label>
                      <input type="checkbox" checked={aligned} onChange={(e) => goalOnly(e.target.checked)} />{" "}
                      Moves the goal
                    </label>
                    <button className="btn plain" onClick={clear}>
                      Clear
                    </button>
                  </div>
                )}
                {panel === "display" && (
                  <div className="filters-line">
                    <label>
                      Group by{" "}
                      <select
                        value={group}
                        onChange={(e) => {
                          groupBy(e.target.value as Group);
                          changeLayout("lanes");
                        }}
                      >
                        {groups.map((g) => (
                          <option key={g}>{g}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <input type="checkbox" checked={compact} onChange={(e) => shrink(e.target.checked)} />{" "}
                      Compact rows
                    </label>
                    <button className="btn plain" onClick={() => b.show("help")}>
                      Keyboard shortcuts
                    </button>
                  </div>
                )}
                {scoped && (
                  <div className="filters-line">
                    <span role="status">
                      {[
                        query
                          ? filtered.length +
                            past.length +
                            " " +
                            (filtered.length + past.length === 1 ? "match" : "matches")
                          : filtered.length + " open",
                        area,
                        owner,
                        kind,
                        aligned ? "On goal" : "",
                        unread ? "Unread" : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    <button className="link-inline" onClick={clear}>
                      Clear filters
                    </button>
                  </div>
                )}
              </div>
            )}
            {query && !running ? (
              <Results b={b} active={filtered} past={past} />
            ) : mode === "focus" ? (
              <Focus b={b} scoped={subset.cards} plan={plan} minutes={minutes} setMinutes={budget} />
            ) : group === "Priority" ? (
              <Lanes b={b} scoped={subset} />
            ) : (
              <Grouped b={b} cards={filtered} group={group} />
            )}
            {DEMO && !running && !query && <Tour b={b} />}
          </>
        )}
      </div>
      {visible && <CardPeek asks={query ? s.cards : active} />}
    </main>
  );
}
function Grouped({ cards, group, b }: { cards: Card[]; group: Group; b: Board }) {
  const shown = cards.filter((c) => status(c) === "waiting" && c.place !== "later" && !c.snooze);
  return (
    <>
      {unique(shown.map((c) => titleOf(c, group))).map((label) => {
        const rows = shown.filter((c) => titleOf(c, group) === label);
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
                  chip={c.place !== "queue" ? "Today" : (facts(c, b.s, b.now).urgent ?? undefined)}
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
    </>
  );
}

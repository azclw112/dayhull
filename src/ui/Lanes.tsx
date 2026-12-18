import { useState, type ReactNode } from "react";
import { latest, status, type Card, type State } from "../core.ts";
import { awayFromDay } from "../quests.ts";
import { lanes, later, facts, slips } from "../engine/index.ts";
import { age, when, type Board } from "./common.tsx";
import { LaneIcon } from "./icons.tsx";
import { Row, dropZone, nudge } from "./Rows.tsx";
import { MissLines, SideLine } from "./today/QuestLines.tsx";

export function Fold({ label, children, run }: { label: string; children: ReactNode; run?: () => void }) {
  const [open, set] = useState(false);
  return (
    <div className={"fold-line" + (open ? " open" : "")}>
      <div className="fold-line-head">
        <button className="fold-line-btn" aria-expanded={open} onClick={() => set(!open)}>
          <span aria-hidden>{open ? "⌄" : "›"}</span>
          {label}
        </button>
        {run && (
          <button className="btn small plain" onClick={run}>
            Go through
          </button>
        )}
      </div>
      {open && children}
    </div>
  );
}

export function Alerts({ b, items }: { b: Board; items: ReturnType<typeof slips> }) {
  return (
    <ul className="rows side-rows">
      {items.map(({ key, card: c, why }) => (
        <li key={key} className="row-card slip-row">
          <div className="row-card-inner">
            <button className="row-open quiet" onClick={() => b.open(c)}>
              <span className="row-dot" />
              <span className="row-main">
                <span className="row-line">
                  <span className="row-title">{latest(c).ask.title}</span>
                  <span className="lane-chip slip-chip">Slipping</span>
                </span>
                <span className="row-reason">{why}</span>
              </span>
            </button>
            <div className="slip-actions">
              {status(c) !== "waiting" ? (
                <button className="btn small plain" onClick={() => nudge(b, c)}>
                  Nudge
                </button>
              ) : (
                c.place === "later" && (
                  <button className="btn small plain" onClick={() => b.move(c, "today")}>
                    Bring back
                  </button>
                )
              )}
              <button className="btn small plain" onClick={() => b.dismiss(key)}>
                Got it
              </button>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Lanes({ b, scoped }: { b: Board; scoped: State }) {
  const d = lanes(scoped, b.now);
  const head = !!d.mainQuest || !!d.dontMiss.length;
  const quickMinutes = d.quickWins.reduce((sum, c) => sum + facts(c, b.s, b.now).minutes, 0);
  const mine = [...d.priority, ...d.today],
    fresh = [...d.needsYou, ...d.canWait];
  const incoming = fresh.filter((c) => !c.seenAt);
  const alerts = b.alerts.filter((x) => scoped.cards.includes(x.card) && !awayFromDay(scoped, x.card, b.now));
  const visible = new Set([d.mainQuest, ...d.dontMiss, ...mine, ...fresh, ...d.quickWins]);
  const pending = alerts.filter((x) => !visible.has(x.card));
  const unread = incoming.length;
  const next = later(scoped, b.now)
    .flatMap((g) => g.cards)
    .filter((c) => !visible.has(c) && !awayFromDay(scoped, c, b.now));
  const returns = next.flatMap((c) => (c.snooze ? [c.snooze.until] : [])).sort((a, b) => a - b);
  const size = fresh.length + pending.length;
  const todayGroup = { label: "Today", cards: d.mainQuest ? [d.mainQuest, ...mine] : mine },
    newGroup = { label: "New", cards: fresh };
  const row = (c: Card, picked: boolean) => {
    const f = facts(c, b.s, b.now),
      move = c === d.mainQuest;
    return (
      <Row
        key={c.id}
        b={b}
        c={c}
        group={picked ? todayGroup : newGroup}
        chip={move ? "Main quest" : d.suggestion === c.id ? "High impact" : (f.urgent ?? undefined)}
        reason={
          move ? (b.s.moveWhy ?? f.why) : d.priority.includes(c) || d.suggestion === c.id ? f.why : undefined
        }
        warn={f.blockedBy ? "Waiting on " + f.blockedBy : alerts.find((x) => x.card === c)?.why}
      />
    );
  };
  return (
    <div className="day-grid">
      <section className="lane widget today-lane" {...dropZone(b, "today")}>
        <h2 className="lane-title">
          <LaneIcon lane="today" />
          Today {mine.length > 0 && <span className="lane-count">{mine.length}</span>}
          <button className="lane-action" aria-label="Keyboard shortcuts" onClick={() => b.show("help")}>
            ?
          </button>
        </h2>
        {head && (
          <div className="quest-head">
            {d.mainQuest && (
              <>
                <h3
                  className="side-label quest-label"
                  title="The planner’s recommended move for your goal today"
                >
                  Main quest
                </h3>
                <ul className="rows today-rows">{row(d.mainQuest, true)}</ul>
              </>
            )}
            <MissLines b={b} cards={d.dontMiss} />
          </div>
        )}
        {!mine.length && head ? null : mine.length === 0 ? (
          <p className="lane-empty">
            Pick what you’ll finish today. Drag a card here or press 1 on a row in New.
          </p>
        ) : (
          <>
            <div className="priority-group" {...dropZone(b, "first")}>
              <h3
                className="side-label priority-label"
                title="Your picks come first, followed by deadlines and planner recommendations."
              >
                First <span>{d.priority.length || ""}</span>
              </h3>
              {d.priority.length ? (
                <ul className="rows today-rows">{d.priority.map((c) => row(c, true))}</ul>
              ) : (
                <p className="priority-slot">Drop a card here to do it first</p>
              )}
            </div>
            {d.today.length > 0 && (
              <div className="side-group">
                <h3 className="side-label">
                  The rest <span>{d.today.length}</span>
                </h3>
                <ul className="rows today-rows">{d.today.map((c) => row(c, true))}</ul>
              </div>
            )}
          </>
        )}
        {d.held.length > 0 && (
          <Fold label={d.held.length + " with the team"}>
            <ul className="rows today-rows">
              {d.held.map((c) => (
                <Row key={c.id} b={b} c={c} group={{ cards: d.held, label: "With the team" }} />
              ))}
            </ul>
          </Fold>
        )}
      </section>
      <div className="day-lines">
        <div className="lane later-line" {...dropZone(b, "later")}>
          <button className="later-line-btn" onClick={() => b.go("later")}>
            <LaneIcon lane="later" />
            <span className="later-line-title">Later</span>
            {next.length > 0 && <span className="lane-count">{next.length}</span>}
            <span className="later-line-sum">
              {returns.length
                ? "Next return " + when(returns[0])
                : next.length
                  ? "See what’s set aside"
                  : "Nothing set aside"}
            </span>
            <span className="chev">›</span>
          </button>
        </div>
        <SideLine b={b} cards={d.sideQuests} />
      </div>
      <section className="lane widget new-lane" {...dropZone(b, "queue")}>
        <h2 className="lane-title">
          <LaneIcon lane="surfaced" />
          New {size > 0 && <span className="lane-count">{size}</span>}
          {unread > 0 && <span className="lane-aside">{unread} unread</span>}
          {pending.length > 0 && <span className="lane-aside">{pending.length} slipping</span>}
          {incoming.length > 1 && (
            <button
              className="lane-action run-incoming"
              onClick={() => b.open(incoming[0], incoming, "New decisions")}
            >
              Go through
            </button>
          )}
          {incoming.length > 0 && (
            <button className="lane-action" onClick={() => b.read(incoming)}>
              Mark all read
            </button>
          )}
        </h2>
        {!size && !d.undecided.length && !d.quickWins.length && (
          <p className="lane-empty">Nothing new. You’re caught up here.</p>
        )}
        {d.needsYou.length + pending.length > 0 && (
          <div className="side-group">
            <h3 className="side-label">
              Needs you today <span>{d.needsYou.length + pending.length}</span>
            </h3>
            {pending.length > 0 && <Alerts b={b} items={pending} />}
            <ul className="rows side-rows">{d.needsYou.map((c) => row(c, false))}</ul>
          </div>
        )}
        {d.canWait.length > 0 && (
          <div className="side-group">
            <h3 className="side-label">
              Can wait <span>{d.canWait.length}</span>
            </h3>
            <ul className="rows side-rows">{d.canWait.map((c) => row(c, false))}</ul>
          </div>
        )}
        {d.quickWins.length > 0 && (
          <Fold
            label={
              d.quickWins.length +
              (d.quickWins.length === 1 ? " quick win" : " quick wins") +
              ", about " +
              quickMinutes +
              " min"
            }
            run={() => b.open(d.quickWins[0], d.quickWins, "Quick wins")}
          >
            <ul className="rows side-rows">
              {d.quickWins.map((c) => (
                <Row key={c.id} b={b} c={c} group={{ cards: d.quickWins, label: "Quick wins" }} />
              ))}
            </ul>
          </Fold>
        )}
        {d.undecided.length > 0 && (
          <Fold
            label={
              d.undecided.length + " seen, undecided · oldest " + age(latest(d.undecided[0]).askedAt, b.now)
            }
            run={() => b.open(d.undecided[0], d.undecided, "Undecided")}
          >
            <ul className="rows side-rows">
              {d.undecided.map((c) => (
                <Row key={c.id} b={b} c={c} group={{ cards: d.undecided, label: "Undecided" }} />
              ))}
            </ul>
          </Fold>
        )}
      </section>
    </div>
  );
}

import { useState, type ReactNode } from "react";
import { latest, status, type Card, type State } from "../core.ts";
import { later, team } from "../engine/index.ts";
import { Alerts } from "./Lanes.tsx";
import { nudge } from "./Rows.tsx";
import {
  Avatar,
  age,
  day,
  deadline,
  names,
  ref,
  stateLabel,
  when,
  type Board,
  type Page,
} from "./common.tsx";

export function unread(s: State) {
  return s.cards.filter((c) => !c.seenAt && status(c) !== "dropped" && !c.snooze);
}
function Group({
  b,
  label,
  cards,
  actions,
}: {
  b: Board;
  label: string;
  cards: Card[];
  actions?: (c: Card) => ReactNode;
}) {
  if (!cards.length) return null;
  return (
    <section className="group">
      <h2 className="group-label">
        {label}
        <span className="team-count">{cards.length}</span>
      </h2>
      <ul className="group-list">
        {cards.map((c) => {
          const r = latest(c),
            a = r.ask,
            by = deadline(c);
          const times = [
            c.snooze && (c.snooze.exact ? "Reminder " : "Back ") + when(c.snooze.until),
            c.checkAt && "Check " + when(c.checkAt),
            isFinite(by) &&
              (a.answerBy && Date.parse(a.answerBy) === by && status(c) === "waiting"
                ? "Answer by "
                : "Due ") + when(by),
          ].filter(Boolean);
          const stamp = c.droppedAt ?? r.finishedAt ?? r.receivedAt ?? r.answeredAt ?? r.askedAt;
          const news = c.notes?.at(-1);
          const info =
            c.dropReason ||
            r.result ||
            (news?.author === c.owner && news.at >= stamp ? news.text : null) ||
            c.progress ||
            r.ask.changed;
          return (
            <li key={c.id} className="team-row coming-row">
              <button className="team-row-open" onClick={() => b.open(c, cards, label)}>
                <Avatar c={c} size={30} />
                <span className="ask-body">
                  <span className="coming-kind">
                    #{c.id} · {c.owner} · {stateLabel(c)} · {age(stamp, b.now)}
                  </span>
                  <span className="ask-title">{a.title}</span>
                  {times.length > 0 && (
                    <span
                      className={"note-time" + (Math.min(by, c.checkAt ?? Infinity) < b.now ? " late" : "")}
                    >
                      {times.join(" · ")}
                    </span>
                  )}
                  {info && <span className="ask-why">{info}</span>}
                </span>
              </button>
              {actions && <span className="team-row-actions">{actions(c)}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
function LaterPage({ b }: { b: Board }) {
  const groups = later(b.s, b.now);
  const count = groups.reduce((n, g) => n + g.cards.length, 0);
  return (
    <>
      <p className="page-intro">
        {count
          ? count + " set aside. Reminders return inside DayHull, even if the board was closed."
          : "Nothing set aside. Press 2 on a card to choose when it comes back."}
      </p>
      {groups.map((g) => (
        <Group
          key={g.label}
          b={b}
          {...g}
          actions={(c) => (
            <button className="btn small plain" onClick={() => b.move(c, "today")}>
              Bring back now
            </button>
          )}
        />
      ))}
    </>
  );
}
function TeamPage({ b }: { b: Board }) {
  const groups = team(b.s, b.now),
    all = groups.flatMap((g) => g.cards);
  const [view, set] = useState("Agent");
  const owners = [...new Set(all.map((c) => c.owner))];
  const byOwner = owners.map((label) => ({ label, cards: all.filter((c) => c.owner === label) }));
  const next = all
    .filter((c) => c.checkAt || isFinite(deadline(c)))
    .flatMap((c) => {
      const items: { c: Card; at: number; label: string }[] = [];
      if (c.checkAt) items.push({ c, at: c.checkAt, label: "Check" });
      const due = deadline(c);
      if (isFinite(due)) items.push({ c, at: due, label: "Due" });
      return items;
    })
    .sort((a, b) => a.at - b.at);
  const end = new Date(b.now);
  end.setHours(0, 0, 0, 0);
  end.setDate(end.getDate() + 14);
  const [beyond, expand] = useState(false);
  const dates = [...new Set(next.filter((x) => beyond || x.at < +end).map((x) => day(x.at)))];
  return (
    <>
      <p className="page-intro">
        {all.filter((c) => status(c) === "queued").length} waiting for pickup ·{" "}
        {all.filter((c) => status(c) === "received").length} received. A nudge appears the next time the
        worker checks in.
      </p>
      {!all.length ? (
        <p className="team-empty">No open handoffs. Assign a task or answer a question to see it here.</p>
      ) : (
        <>
          <div className="seg narrow">
            {["Agent", "Status", "Agenda"].map((x) => (
              <button key={x} aria-pressed={x === view} onClick={() => set(x)}>
                {x}
              </button>
            ))}
          </div>
          {view === "Agenda" ? (
            <section className="group">
              <h2 className="group-label">Follow-ups and checks</h2>
              <p className="coming-sub">Overdue commitments and the next two weeks.</p>
              {dates.map((d) => (
                <div key={d} className="team-agenda-day">
                  <h3 className="side-label">{d === day(b.now) ? "Today" : d}</h3>
                  <ul className="group-list">
                    {next
                      .filter((x) => day(x.at) === d)
                      .map(({ c, at, label }) => (
                        <li
                          key={c.id + label}
                          className={"team-row coming-row" + (at < b.now ? " past" : "")}
                        >
                          <button className="team-row-open" onClick={() => b.open(c)}>
                            <span className="coming-time">
                              {new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            </span>
                            <span className="ask-body">
                              <span className="coming-kind">
                                {label} · {c.owner}
                              </span>
                              <span className="ask-title">{latest(c).ask.title}</span>
                            </span>
                          </button>
                          <span className="team-row-actions">
                            <button className="btn small secondary" onClick={() => nudge(b, c)}>
                              Nudge
                            </button>
                          </span>
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
              {!dates.length && (
                <p className="team-empty">No scheduled checks or deadlines in this window.</p>
              )}
              {next.some((x) => x.at >= +end) && (
                <button className="lane-more" onClick={() => expand(!beyond)}>
                  {beyond ? "Hide later dates" : "Show beyond two weeks"}
                </button>
              )}
            </section>
          ) : (
            (view === "Agent" ? byOwner : groups).map((g) => (
              <Group
                key={g.label}
                b={b}
                {...g}
                actions={(c) => (
                  <button
                    className="btn small secondary"
                    title={c.nudgeAt ? "Nudged " + when(c.nudgeAt) : ""}
                    onClick={() => nudge(b, c)}
                  >
                    {c.nudgeAt ? "Nudge again" : "Nudge"}
                  </button>
                )}
              />
            ))
          )}
        </>
      )}
      <div className="buttons">
        <button className="btn secondary" onClick={() => b.show("task")}>
          New task
        </button>
        <button className="btn plain" onClick={() => b.show("connect")}>
          Connect an agent
        </button>
      </div>
    </>
  );
}
function Inbox({ b }: { b: Board }) {
  const fresh = unread(b.s);
  const all = b.s.cards.filter((c) => status(c) !== "dropped" && !c.snooze);
  const time = (c: Card) =>
    Math.max(c.notes?.at(-1)?.at ?? 0, latest(c).finishedAt ?? 0, c.landing?.at ?? 0, latest(c).askedAt);
  all.sort((a, b) => time(b) - time(a));
  return (
    <>
      <p className="page-intro">New questions, follow-ups and reported results.</p>
      {b.alerts.length > 0 && (
        <>
          <h2 className="group-label">Slipping</h2>
          <Alerts b={b} items={b.alerts} />
        </>
      )}
      {fresh.length ? (
        <button className="btn secondary" onClick={() => b.read(fresh)}>
          Mark all read
        </button>
      ) : (
        <p className="team-empty">You’re caught up.</p>
      )}
      <Group b={b} label="Unread" cards={all.filter((c) => !c.seenAt)} />
      <Group b={b} label="Seen" cards={all.filter((c) => !!c.seenAt)} />
    </>
  );
}
function Review({ b }: { b: Board }) {
  const [days, set] = useState(7);
  const since = days ? b.now - days * 86400000 : 0;
  const cards = b.s.cards;
  const answers = cards.flatMap((c) =>
    c.history.filter((r) => !r.origin && r.answeredAt && r.answeredAt >= since),
  );
  const known = answers.filter((r) => r.alignedAtAnswer !== undefined);
  const linked = known.filter((r) => r.alignedAtAnswer);
  const results = cards
    .filter((c) => latest(c).finishedAt && latest(c).finishedAt! >= since)
    .sort((a, b) => latest(b).finishedAt! - latest(a).finishedAt!);
  const dropped = cards.filter((c) => c.droppedAt && c.droppedAt >= since);
  const pending = cards.filter((c) => status(c) === "queued" && latest(c).answeredAt! >= since);
  return (
    <>
      <p className="page-intro">What you unblocked, what came back, and what still needs pickup.</p>
      {b.s.goal && (
        <button className="hero-goal" onClick={() => b.show("goal")}>
          <span className="hero-goal-text">{b.s.goal}</span>
        </button>
      )}
      {b.s.target && <p className="hint">Target · {b.s.target}</p>}
      <div className="seg narrow">
        {[7, 30, 0].map((n) => (
          <button key={n} onClick={() => set(n)} aria-pressed={days === n}>
            {n ? n + " days" : "All time"}
          </button>
        ))}
      </div>
      <div className="pulse-chips">
        {[
          [answers.length, "Answers"],
          [known.length ? linked.length + " / " + known.length : "—", "On goal"],
          [results.length, "Results"],
        ].map(([value, label]) => (
          <div className="pulse-chip" key={label}>
            <span className="pulse-top">
              <b>{value}</b>
            </span>
            <span className="pulse-foot">{label}</span>
          </div>
        ))}
      </div>
      <p className="hint">
        On goal counts answers that your agents linked to the active goal at the time.{" "}
        {answers.length - known.length > 0 && answers.length - known.length + " unrated. "}Check the reported
        outcomes against your target.
      </p>
      <Group b={b} label="Reported results" cards={results} />
      {!results.length && <p className="team-empty">No results reported for this period.</p>}
      <Group b={b} label="Waiting for pickup" cards={pending} />
      <Group
        b={b}
        label="Dropped"
        cards={dropped}
        actions={(c) => (
          <button className="btn plain small" onClick={() => b.submit({ op: "restore", ...ref(c) })}>
            Restore
          </button>
        )}
      />
    </>
  );
}
export function PageView({ b, page }: { b: Board; page: Exclude<Page, "today" | "library"> }) {
  return (
    <main className="page">
      <div className="page-inner wide">
        <header className="page-head">
          <h1>{names[page]}</h1>
        </header>
        {page === "later" ? (
          <LaterPage b={b} />
        ) : page === "team" ? (
          <TeamPage b={b} />
        ) : page === "inbox" ? (
          <Inbox b={b} />
        ) : (
          <Review b={b} />
        )}
      </div>
    </main>
  );
}

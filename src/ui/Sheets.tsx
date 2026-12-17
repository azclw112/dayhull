import { Connect } from "./Connect.tsx";
import { useState, type ReactNode } from "react";
import { latest, status, slug, type Card } from "../core.ts";
import { goals } from "../demo.ts";
import { Modal, deadline, localInput, ref, tomorrow, when, type Board, type Sheet } from "./common.tsx";

function Goal({ b }: { b: Board }) {
  const { s } = b;
  const [version] = useState(s.goalVersion);
  const [goal, title] = useState(s.goal),
    [why, reason] = useState(s.goalWhy || ""),
    [target, setTarget] = useState(s.target || "");
  const [review, setReview] = useState(s.reviewAt && s.reviewAt > b.now ? localInput(s.reviewAt) : "");
  const reviewAt = review ? Date.parse(review) : undefined;
  const valid = !review || (Number.isFinite(reviewAt) && reviewAt! > b.now);
  const stale = version !== s.goalVersion;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (stale || !goal.trim() || !valid || b.busy) return;
        const next = await b.submit({
          op: "goal",
          goalVersion: version,
          goal,
          goalWhy: why.trim() || undefined,
          target: target.trim() || undefined,
          reviewAt,
        });
        if (next) {
          b.show(null);
          b.toast({
            text:
              version === next.goalVersion
                ? "Goal confirmed."
                : DEMO && goals.some((g) => g.goal === goal.trim())
                  ? "Priorities updated for this goal."
                  : "Goal saved. Agents will see it on their next check.",
          });
        }
      }}
    >
      <p>
        What would make your work count? Your agents will use this to judge which decisions are worth your
        time.
      </p>
      {DEMO && (
        <div className="example-goals">
          <b>Try a different goal</b>
          {goals.map((g) => (
            <button
              type="button"
              aria-pressed={g.goal === goal}
              key={g.goal}
              onClick={() => {
                title(g.goal);
                reason(g.goalWhy);
                setTarget(g.target);
              }}
            >
              {g.goal}
            </button>
          ))}
        </div>
      )}
      <label>
        Goal
        <input
          required
          maxLength={280}
          value={goal}
          onChange={(e) => title(e.target.value)}
          placeholder="Get ten pilot teams through their first import"
        />
      </label>
      <label>
        What success looks like
        <input
          maxLength={280}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          placeholder="The result you’ll measure"
        />
      </label>
      <label>
        Why it matters
        <textarea
          rows={2}
          maxLength={4000}
          value={why}
          onChange={(e) => reason(e.target.value)}
          placeholder="What changes if you succeed?"
        />
      </label>
      <label>
        Review on <span>Optional · local time</span>
        <input type="datetime-local" value={review} onChange={(e) => setReview(e.target.value)} />
      </label>
      {!valid && <p className="validation">Pick a future time or clear the review date.</p>}
      {stale ? (
        <p className="validation">This goal changed elsewhere. Close and reopen to see the latest version.</p>
      ) : (
        <p className="hint">
          Changing the goal clears old priorities. Your own picks and deadlines stay in place.
        </p>
      )}
      <div className="buttons">
        <button className="btn primary" disabled={!valid || !goal.trim() || stale || b.busy}>
          {s.goalStale ? "Confirm goal" : "Save goal"}
        </button>
      </div>
    </form>
  );
}

function Task({ b }: { b: Board }) {
  const [version] = useState(b.s.goalVersion),
    [key] = useState(() => crypto.randomUUID());
  const owners = Array.from(new Set(b.s.cards.map((c) => c.owner))).sort();
  const [owner, choose] = useState(owners.length === 1 ? owners[0] : "");
  const [title, name] = useState(""),
    [text, write] = useState(""),
    [area, group] = useState("");
  const invalid = !slug.safeParse(owner.trim()).success;
  const stale = b.s.goalStale || b.s.goalVersion !== version;
  const allowed = !invalid && title.trim() && text.trim() && !stale && !b.busy;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!allowed) return;
        const next = await b.submit({
          op: "assign",
          key,
          goalVersion: version,
          owner: owner.trim(),
          title,
          text,
          area: area.trim() || undefined,
        });
        if (!next) return;
        const card = next.cards.find((c) => c.owner === owner.trim() && latest(c).ask.key === key)!;
        b.show(null);
        b.toast({ text: "Queued for " + card.owner + ".", label: "View", action: () => b.open(card) });
      }}
    >
      <p className="goal-in-task">{b.s.goal}</p>
      <label>
        Assign to <span>Exact worker name</span>
        <input
          placeholder={DEMO ? "Product" : "codex"}
          list="workers"
          maxLength={48}
          required
          value={owner}
          onChange={(e) => choose(e.target.value)}
        />
      </label>
      <datalist id="workers">
        {owners.map((w) => (
          <option key={w} value={w} />
        ))}
      </datalist>
      {owner && invalid && (
        <p className="validation">Use letters, digits, _ or internal hyphens. “You” is reserved.</p>
      )}
      <label>
        Task
        <input
          maxLength={280}
          required
          value={title}
          onChange={(e) => name(e.target.value)}
          placeholder="What should they take on?"
        />
      </label>
      <label>
        Instructions
        <textarea
          required
          rows={4}
          maxLength={4000}
          value={text}
          onChange={(e) => write(e.target.value)}
          placeholder="What should they bring back, and when should they check with you?"
        />
      </label>
      <label>
        Area <span>Optional</span>
        <input value={area} onChange={(e) => group(e.target.value)} maxLength={280} placeholder="Product" />
      </label>
      {stale ? (
        <p className="validation">Your goal needs review. Reopen this task after confirming the goal.</p>
      ) : (
        <p className="hint">
          {DEMO
            ? "Demo workers simulate pickup. Nothing leaves this page."
            : "This queues the task. The worker must check its inbox to start."}
        </p>
      )}
      <div className="buttons">
        <button className="btn primary" disabled={!allowed}>
          Assign task
        </button>
        {!DEMO && (
          <button type="button" className="btn plain" onClick={() => b.show("connect")}>
            Connect a worker
          </button>
        )}
      </div>
    </form>
  );
}

function Postpone({ b, c }: { b: Board; c: Card }) {
  const [choice, select] = useState<"hour" | "tomorrow" | "date" | "someday">("tomorrow");
  const [date, update] = useState(localInput(tomorrow(b.now)));
  const [exact, toggle] = useState(false);
  const until =
    choice === "date"
      ? Date.parse(date)
      : choice === "tomorrow"
        ? tomorrow(b.now)
        : choice === "hour"
          ? b.now + 3600000
          : Infinity;
  const valid = until > b.now;
  const by = deadline(c);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !b.busy) {
          if (isFinite(until)) void b.postpone(c, until, exact);
          else b.move(c, "later");
        }
      }}
    >
      <p>{latest(c).ask.title}</p>
      <div className="example-goals">
        {(
          [
            ["hour", "In one hour"],
            ["tomorrow", "Tomorrow at 9 am"],
            ["date", "Pick a date and time"],
            ["someday", "Leave in Later"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={id === choice} onClick={() => select(id)}>
            {label}
          </button>
        ))}
      </div>
      {choice === "date" && (
        <label>
          Return time
          <input type="datetime-local" required value={date} onChange={(e) => update(e.target.value)} />
        </label>
      )}
      {choice !== "someday" && (
        <label className="check">
          <input type="checkbox" checked={exact} onChange={(e) => toggle(e.target.checked)} /> Put this
          reminder first when it returns
        </label>
      )}
      {!valid ? (
        <p className="validation">Choose a time in the future.</p>
      ) : isFinite(by) && by <= until ? (
        <p className="validation">
          Your input or the work is due {when(by)}. {"You may miss it. Choose an earlier return if needed."}
        </p>
      ) : (
        <p className="hint">
          {choice === "someday"
            ? "Find this under Later until you bring it back."
            : exact
              ? "This gets priority for 12 hours when it comes back."
              : "It will return to New at this time. Earlier deadlines are flagged in Inbox."}
        </p>
      )}
      <div className="buttons">
        <button className="btn primary" disabled={!valid || b.busy}>
          Move to Later
        </button>
      </div>
    </form>
  );
}
function Block({ b, c }: { b: Board; c: Card }) {
  const [minutes, set] = useState(25);
  return (
    <>
      <p>{latest(c).ask.title}</p>
      <p>
        Keep this decision in front of you. DayHull holds new arrivals for the end of the block unless they
        need attention sooner.
      </p>
      <div className="seg narrow">
        {[10, 25, 45, 60].map((n) => (
          <button key={n} aria-pressed={minutes === n} onClick={() => set(n)}>
            {n} min
          </button>
        ))}
      </div>
      <div className="buttons">
        <button
          className="btn primary"
          onClick={() => {
            const start = Date.now();
            b.setTimer({ ...ref(c), start, end: start + minutes * 60000 });
            b.show(null);
            b.go("today");
          }}
        >
          Start {minutes} minutes
        </button>
      </div>
    </>
  );
}
const shortcuts = [
  ["⌘ / Ctrl + K", "New task"],
  ["⌘ / Ctrl + \\", "Fold or expand the sidebar"],
  ["/", "Search all cards"],
  ["F · V", "Filter · Display"],
  ["[ · ]", "Previous · next area"],
  ["J · K", "Next · previous row"],
  ["Enter · .", "Open · More actions"],
  ["1 · 2", "Today · Later on a row"],
  ["P · H", "Do first · Tomorrow on a row"],
  ["X · Z", "Drop · Undo while offered"],
  ["Alt + ↑ / ↓", "Reorder in Focus"],
  ["N · P", "Next · previous card in a run"],
  ["1–6, Enter", "Focus a choice, then confirm"],
  ["⌘ / Ctrl + Enter", "Send a written reply or note"],
  ["Esc", "Go back or close"],
];
export function Sheets({ sheet, b, error }: { sheet: Sheet; b: Board; error: string }) {
  const close = () => b.show(null);
  function panel(title: string, children: ReactNode) {
    return (
      <Modal title={title} close={close}>
        {children}
        {error && (
          <p className="validation" role="alert">
            {error}
          </p>
        )}
      </Modal>
    );
  }
  if (sheet === "goal") return panel(b.s.goal ? "Your goal" : "Set your first goal", <Goal b={b} />);
  if (sheet === "task") return panel("New task", <Task b={b} />);
  if (sheet === "connect") return panel("Connect an agent", <Connect />);
  if (sheet === "help")
    return panel(
      "Keyboard shortcuts",
      <dl className="shortcuts">
        {shortcuts.map(([key, label]) => (
          <div key={key}>
            <dt>
              <kbd>{key}</kbd>
            </dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>,
    );
  if (sheet === "settings")
    return panel(
      "Settings",
      <>
        <div className="example-goals">
          {(
            [
              ["goal", "Your goal"],
              ["connect", "Connect an agent"],
              ["help", "Keyboard shortcuts"],
            ] as const
          ).map(([id, label]) => (
            <button key={id} onClick={() => b.show(id)}>
              {label} ›
            </button>
          ))}
        </div>
        <p>
          DayHull ·{" "}
          {DEMO
            ? "Demo data lives in this tab. Reloading starts over."
            : "Your local board is shared with the agents you connect. Only use trusted workers."}
        </p>
        {!DEMO && (
          <a href="/demo" className="btn secondary" target="_blank" rel="noopener">
            Explore the demo ↗
          </a>
        )}
      </>,
    );
  const card = b.s.cards.find((c) => c.id === sheet.id && latest(c).revision === sheet.revision);
  if (!card || status(card) !== "waiting")
    return panel("This card changed", <p>Close this window and review the latest version.</p>);
  if (sheet.type === "block") return panel("Start a focus block", <Block b={b} c={card} />);
  return panel("When should it come back?", <Postpone b={b} c={card} />);
}

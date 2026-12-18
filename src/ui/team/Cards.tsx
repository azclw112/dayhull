import { useState } from "react";
import { latest, status, type Card } from "../../core.ts";
import { withAgent } from "../../engine/judgment.ts";
import { Avatar, age, clock, ref, stateLabel, when, type Board } from "../common.tsx";
import { nudge } from "../Rows.tsx";
import { chatDraft, lastUpdate, schedule, type Entry } from "./work.ts";

export function sweep(b: Board, cards: Card[]) {
  const owner = cards[0].owner;
  b.panel({ to: owner, draft: chatDraft(cards.filter((c) => c.owner === owner)) });
}

async function changeFollowUp(b: Board, c: Card) {
  const next = new Date(b.now);
  const at = c.followUpAt != null && c.followUpAt > b.now ? null : next.setDate(next.getDate() + 7);
  if (await b.submit({ op: "followUp", ...ref(c), at })) {
    b.toast({
      text: at == null ? "Follow-up cleared." : "Follow up " + when(at) + ".",
      label: "Undo",
      action: () =>
        void b.submit({
          op: "followUp",
          ...ref(c),
          at: c.followUpAt && c.followUpAt > Date.now() ? c.followUpAt : null,
        }),
    });
  }
}

function Actions({ b, c, later }: { b: Board; c: Card; later: boolean }) {
  if (status(c) === "finished") return null;
  const scheduled = c.followUpAt != null && c.followUpAt > b.now;
  return (
    <span className="team-row-actions">
      {later && (
        <button className="btn small secondary" disabled={b.busy} onClick={() => b.move(c, "today")}>
          Bring back now
        </button>
      )}
      {withAgent(c) ? (
        <>
          <button
            className={"btn small " + (later ? "plain" : "secondary")}
            title={c.nudgeAt ? "Nudged " + when(c.nudgeAt) : "Ask " + c.owner + " for an update"}
            aria-keyshortcuts="n"
            data-key="n"
            disabled={b.busy}
            onClick={() => nudge(b, c)}
          >
            {c.stoppedAt !== undefined ? "Resume" : c.nudgeAt ? "Nudge again" : "Nudge"}
          </button>
          {!later && c.stoppedAt === undefined && (
            <button
              className="btn small plain"
              aria-keyshortcuts="l"
              data-key="l"
              disabled={b.busy}
              title={scheduled ? "Use the agent’s check-in again" : "Check back in seven days"}
              onClick={() => changeFollowUp(b, c)}
            >
              {scheduled ? "Clear follow-up" : "Next week"}
            </button>
          )}
        </>
      ) : (
        <button
          className="btn small plain"
          aria-keyshortcuts="l"
          data-key="l"
          onClick={() => b.show({ type: "postpone", ...ref(c) })}
        >
          {c.snooze ? "Reschedule" : "Set time"}
        </button>
      )}
      <button
        className="btn small plain"
        data-key="d"
        aria-keyshortcuts="d"
        disabled={b.busy}
        onClick={() => b.drop(c)}
      >
        Drop
      </button>
    </span>
  );
}
type Props = { b: Board; cards: Card[]; later?: boolean; reasons?: Map<number, string> };
export function Item({ b, cards, c, later = false, reasons, entry }: { c: Card; entry?: Entry } & Props) {
  const r = latest(c),
    why = reasons?.get(c.id);
  const note = c.notes?.at(-1);
  const update =
    r.result ||
    (note?.author === c.owner && note.at >= lastUpdate(c) ? note.text : c.progress || r.ask.changed);
  const times = entry ? [] : schedule([c]);
  const changed = r.finishedAt ?? lastUpdate(c);
  const recent = later ? "in Later since " + when(c.placedAt ?? r.askedAt) : age(changed, b.now);
  const late = entry ? entry.at < b.now : times.some((t) => t.at < b.now);
  return (
    <li className={"team-row coming-row" + (late ? " past" : "")} data-owner={c.owner}>
      <button
        className="team-row-open"
        title={r.ask.title}
        onClick={() => b.open(c, cards, later ? "Later" : "Team")}
      >
        {entry ? <span className="coming-time">{clock(entry.at)}</span> : <Avatar c={c} size={30} />}
        <span className="ask-body">
          <span className="coming-kind">
            #{c.id} · {c.owner} · {entry?.label ?? stateLabel(c)} · {recent}
          </span>
          <span className="ask-title">{r.ask.title}</span>
          {(why || times.length > 0) && (
            <span className={"note-time" + (late || why ? " late" : "")}>
              {[why, ...times.map((t) => t.label + " " + when(t.at))].filter(Boolean).join(" · ")}
            </span>
          )}
          {update && c.stoppedAt === undefined && <span className="ask-why">{update}</span>}
          {withAgent(c) && c.nudgeAt && <span className="coming-kind">Nudged {age(c.nudgeAt, b.now)}</span>}
        </span>
      </button>
      <Actions b={b} c={c} later={later} />
    </li>
  );
}

export function List({ limit = 6, ...props }: Props & { limit?: number }) {
  const { cards } = props;
  const [all, more] = useState(false);
  return (
    <>
      <ul className="group-list">
        {cards.slice(0, all ? undefined : limit).map((c) => (
          <Item key={c.id} c={c} {...props} />
        ))}
      </ul>
      {cards.length > limit && (
        <button className="group-action team-more" onClick={() => more(!all)}>
          {all ? "Show less" : "Show all " + cards.length}
        </button>
      )}
    </>
  );
}

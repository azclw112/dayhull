import type { ReactNode } from "react";
import type { Brief, Morning } from "../../brief.ts";
import { Avatar, type Board } from "../common.tsx";
import { Handoff, Heading, OpenCard } from "./Section.tsx";
import { move, morningParts } from "./sections.ts";

type Entry = { entry: Brief; b: Board };

// Emphasis is text with strong spans. No HTML, images or external links.
function Body({ text, focus = false }: { text: string; focus?: boolean }) {
  return (
    <p className={focus ? "issue-focus-move" : "issue-body"}>
      {text.split(/\*\*([^*\n]+)\*\*/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))}
    </p>
  );
}

export function FocusPart({ entry, b, focus }: Entry & { focus: NonNullable<Morning["focus"]> }) {
  return (
    <section id={move.id} className="issue-section k-focus issue-focus">
      <Heading part={move} />
      <div className="issue-focus-body">
        <span className="issue-focus-goal">Towards {entry.goal}</span>
        <Body text={focus.move} focus />
        <OpenCard b={b} id={focus.cardId} />
      </div>
    </section>
  );
}

type MorningPart = ReturnType<typeof morningParts>[number];
export function MorningSection({
  b,
  entry,
  part,
  morning: m,
}: Entry & { part: MorningPart; morning: Morning }) {
  let rows: ReactNode;
  let count: string | undefined;
  let remaining = 0;
  switch (part.field) {
    case "prep":
      if (m.prep && m.prep.length > 1) count = String(m.prep.length);
      rows = m.prep?.map((meet, i) => (
        <li className="issue-prep" key={i}>
          <span className="issue-lead">
            {meet.at && <span className="prep-at">{meet.at}</span>}
            {meet.with}
          </span>
          {(meet.who || meet.last || meet.aim) && (
            <dl className="prep-facts">
              {meet.who && (
                <>
                  <dt>Who</dt>
                  <dd>
                    <Body text={meet.who} />
                  </dd>
                </>
              )}
              {meet.last && (
                <>
                  <dt>Last time</dt>
                  <dd>
                    <Body text={meet.last} />
                  </dd>
                </>
              )}
              {meet.aim && (
                <>
                  <dt>Leave with</dt>
                  <dd className="prep-aim">
                    <Body text={meet.aim} />
                  </dd>
                </>
              )}
            </dl>
          )}
          <OpenCard b={b} id={meet.cardId} />
        </li>
      ));
      break;
    case "watch":
      if (m.watch && m.watch.length > 1) count = String(m.watch.length);
      rows = m.watch?.map((item, i) => (
        <li key={i}>
          {item.lead && <span className="issue-lead">{item.lead}</span>}
          <Body text={item.text} />
          <OpenCard b={b} id={item.cardId} />
        </li>
      ));
      break;
    case "money":
      rows = m.money?.map((item, i) => (
        <li key={i}>
          <Body text={item.text} />
          <OpenCard b={b} id={item.cardId} />
        </li>
      ));
      break;
    case "handoffs":
      rows = m.handoffs?.map(({ owner, why, title, task }, i) => (
        <li key={i} className="issue-handoff">
          <Avatar c={{ owner }} size={28} />
          <div>
            <span className="issue-lead">{owner}</span>
            {why && <Body text={why} />}
            <details className="issue-handoff-task">
              <summary>What {owner} gets</summary>
              <p>
                <b>{title}</b>
                {"\n"}
                {task}
              </p>
            </details>
          </div>
          <div className="issue-handoff-act">
            <Handoff b={b} entry={entry} index={i} owner={owner} title={title} task={task} />
          </div>
        </li>
      ));
      break;
    case "wins":
      if (!m.wins) return null;
      remaining = m.wins.count - m.wins.items.length;
      count = m.wins.count + " done";
      rows = m.wins.items.map((item, i) => (
        <li className="issue-win" key={i}>
          {item.by ? (
            <span title={item.by} aria-label={item.by} role="img">
              <Avatar c={{ owner: item.by }} />
            </span>
          ) : (
            <span className="issue-win-you">You</span>
          )}
          <Body text={item.text} />
          <OpenCard b={b} id={item.cardId} />
        </li>
      ));
      break;
    case "coming":
      rows = m.coming?.map((item, i) => (
        <li key={i}>
          {item.when && <span className="issue-lead">{item.when}</span>}
          <Body text={item.text} />
        </li>
      ));
      break;
    case "weather":
      if (!m.weather) return null;
      rows = (
        <li>
          <Body text={m.weather} />
        </li>
      );
      break;
  }
  return (
    <section id={part.id} className={"issue-section k-" + part.kind}>
      <Heading part={part} count={count} />
      <ul className="issue-rows">{rows}</ul>
      {remaining > 0 && <p className="issue-more">And {remaining} more closed since the last issue.</p>}
    </section>
  );
}

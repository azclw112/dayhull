import { useRef, useState } from "react";
import { briefHandoffKey, type Brief } from "../../brief.ts";
import { Modal, stateLabel, type Board } from "../common.tsx";
import { ModelPicker } from "../Controls.tsx";
import { SectionIcon } from "./Icons.tsx";
import type { Part } from "./Contents.tsx";
import type { SectionBlock } from "./sections.ts";

export type PartWithContent = Part & {
  section: Brief["sections"][number];
  index: number;
  blocks: SectionBlock[];
};
export function Handoff({
  b,
  entry,
  index,
  owner,
  title,
  task,
}: {
  b: Board;
  entry: Brief;
  index: number;
  owner: string;
  title: string;
  task: string;
}) {
  const [confirm, set] = useState<number | null>(null);
  const [failed, fail] = useState(false);
  const [preset, pick] = useState<string>();
  const sending = useRef(false);
  const key = briefHandoffKey(entry.date, index);
  const assigned = b.s.cards.find(
    (c) => c.owner === owner && c.history[0].origin === "assignment" && c.history[0].ask.key === key,
  );
  const stale = b.s.goalStale || !b.s.goal || confirm !== b.s.goalVersion;
  async function send() {
    if (sending.current || b.busy || stale || assigned) return;
    sending.current = true;
    fail(false);
    try {
      const next = await b.submit({
        op: "assign",
        key,
        owner,
        title,
        text: task,
        goalVersion: b.s.goalVersion,
        modelPreset: preset,
      });
      if (!next) {
        fail(true);
        return;
      }
      set(null);
    } finally {
      sending.current = false;
    }
  }
  if (assigned)
    return (
      <>
        <span className="issue-assignment">
          {owner} · {stateLabel(assigned)}
        </span>
        <button className="issue-card" onClick={() => b.open(assigned)}>
          Open task ›
        </button>
      </>
    );
  return (
    <>
      <button
        className="btn secondary"
        disabled={b.busy}
        onClick={() => {
          fail(false);
          set(b.s.goalVersion);
        }}
      >
        Hand off to {owner}
      </button>
      {confirm !== null && (
        <Modal title={"Hand off to " + owner + "?"} close={() => set(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <p>
              <b>{title}</b>
            </p>
            <p className="issue-assignment-text">{task}</p>
            <p className="hint">Current goal · {b.s.goal}</p>
            {stale ? (
              <p role="alert">Review your current goal before assigning this task.</p>
            ) : (
              <>
                <p className="hint">
                  {DEMO
                    ? "The demo will simulate this task."
                    : b.routes.some((r) => r.owner === owner)
                      ? "Assigning this task will resume the linked session."
                      : "No session linked. This saves the task in the worker’s inbox."}
                </p>
                <ModelPicker b={b} owner={owner} value={preset} onChange={pick} />
              </>
            )}
            {failed && <p role="alert">Couldn’t save the handoff. Check the board and try again.</p>}
            <div className="buttons">
              {stale ? (
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    set(null);
                    b.show("goal");
                  }}
                >
                  Review goal
                </button>
              ) : (
                <button className="btn primary" disabled={b.busy}>
                  Assign task
                </button>
              )}
              <button type="button" className="btn plain" onClick={() => set(null)}>
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

export function OpenCard({ b, id }: { b: Board; id?: number }) {
  const card = id ? b.s.cards.find((c) => c.id === id) : undefined;
  return card ? (
    <button className="issue-card" title={card.history.at(-1)?.ask.title} onClick={() => b.open(card)}>
      Open card #{card.id} ›
    </button>
  ) : null;
}

export function Heading({ part, count }: { part: Part; count?: string }) {
  return (
    <header className="issue-section-head">
      <span className="issue-icon">
        <SectionIcon kind={part.kind} />
      </span>
      <h2>{part.title}</h2>
      {count && <span className="issue-count">{count}</span>}
    </header>
  );
}

export function Section({ part, b, entry }: { part: PartWithContent; b: Board; entry: Brief }) {
  const { id, kind, section, blocks } = part;
  const count = blocks.filter((x) => x.kind === "item").length;
  const focus = kind === "focus";
  return (
    <section id={id} className={"issue-section k-" + kind + (focus ? " issue-focus" : "")}>
      <Heading part={part} count={count > 1 ? String(count) : undefined} />
      {focus && (
        <div className="issue-focus-body">
          <span className="issue-focus-goal">Goal · {entry.goal}</span>
        </div>
      )}
      {blocks.length > 0 && (
        <ul className="issue-rows">
          {blocks.map((line, i) =>
            line.kind === "item" ? (
              <li className={line.number ? "numbered" : undefined} key={i}>
                {line.number && <span className="issue-number">{line.number}.</span>}
                {line.lead && <span className="issue-lead">{line.lead}</span>}
                {line.body && <p className="issue-body">{line.body}</p>}
              </li>
            ) : (
              <li className="prose" key={i}>
                <p className={focus ? "issue-focus-move" : "issue-body"}>{line.text}</p>
              </li>
            ),
          )}
        </ul>
      )}
      {(section.cardId || section.handoff) && (
        <div className="issue-links">
          <OpenCard b={b} id={section.cardId} />
          {section.handoff && (
            <Handoff b={b} entry={entry} index={part.index} {...section.handoff} task={section.text} />
          )}
        </div>
      )}
    </section>
  );
}

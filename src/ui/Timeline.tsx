import { useState } from "react";
import type { Card, State } from "../core.ts";
import type { ChatThread } from "../chat.ts";
import { age, Modal, when, type Board } from "./common.tsx";
import { modelName } from "./Controls.tsx";
import "./timeline.css";

type Step = { at: number; label: string; detail?: string; model?: string; failure?: boolean };
type Source = { card: Card; chat?: undefined } | { chat: ChatThread; card?: undefined };

// This view uses board receipts only. Keep command lines, client output,
// session identifiers and provider internals out of the browser.
function steps(state: State, { card, chat }: Source) {
  const items: Step[] = [];
  if (card) {
    for (const r of card.history) {
      if (!r.origin)
        items.push({
          at: r.askedAt,
          label: "Round " + r.revision + " · " + card.owner + " asked",
          detail: r.ask.title,
        });
      if (r.answeredAt)
        items.push({
          at: r.answeredAt,
          label: r.origin ? "You assigned the task" : "You answered round " + r.revision,
          model: r.modelPreset,
        });
      if (r.receivedAt) items.push({ at: r.receivedAt, label: card.owner + " picked up the work" });
      for (const update of r.updates ?? [])
        items.push({ at: update.at, label: "Progress", detail: update.progress });
      if (r.finishedAt) items.push({ at: r.finishedAt, label: "Result reported", detail: r.result });
    }
    for (const n of card.notes ?? [])
      items.push({
        at: n.at,
        label: n.author === "You" ? "You added a note" : n.author + " replied",
        model: n.modelPreset,
      });
    if (card.droppedAt) items.push({ at: card.droppedAt, label: "Card dropped" });
    if (card.nudgeAt) items.push({ at: card.nudgeAt, label: "You nudged " + card.owner });
  } else {
    for (const m of chat.messages)
      items.push({
        at: m.at,
        label:
          m.author === "You" ? "You sent message " + m.id : chat.owner + " answered message " + m.replyTo,
        model: m.modelPreset,
      });
    if (chat.archivedAt) items.push({ at: chat.archivedAt, label: "Conversation archived" });
  }
  for (const job of state.resume ?? []) {
    if (card ? job.cardId !== card.id : job.chatId !== chat!.id) continue;
    const target = job.cardId ? "round " + job.revision : "message " + job.messageId;
    items.push({ at: job.createdAt, label: "Resume queued for " + target, model: job.modelPreset });
    if (job.startedAt) items.push({ at: job.startedAt, label: "Starting the linked session" });
    if (job.endedAt)
      items.push({
        at: job.endedAt,
        label:
          job.status === "failed"
            ? "Session failed"
            : job.status === "cancelled"
              ? "Resume cancelled"
              : "Command exited",
        failure: job.status === "failed",
        detail: job.error,
      });
  }
  return items.sort((a, b) => a.at - b.at);
}

export function Timeline({ b, ...source }: { b: Board } & Source) {
  const [open, show] = useState(false);
  const title = source.card ? "Card #" + source.card.id : source.chat.owner + " chat";
  return (
    <>
      <button
        type="button"
        className="steps-button"
        onClick={() => show(true)}
        aria-label={"Show steps · " + title}
      >
        Steps
      </button>
      {open && (
        <Modal title={title + " · Steps"} close={() => show(false)}>
          <p className="hint">
            {DEMO
              ? "This timeline uses simulated workers."
              : "DayHull records pickup separately from launching a session."}{" "}
            Recent deliveries and the last 20 progress reports in each round appear here.
          </p>
          <ol className="work-steps">
            {steps(b.s, source).map((step, i) => (
              <li key={i} className={step.failure ? "step-failed" : ""}>
                <time dateTime={new Date(step.at).toISOString()} title={when(step.at)}>
                  {age(step.at, b.now)}
                </time>
                <b>{step.label}</b>
                {step.model && <small>Selected model · {modelName(step.model)}</small>}
                {step.detail && <span>{step.detail}</span>}
              </li>
            ))}
          </ol>
        </Modal>
      )}
    </>
  );
}

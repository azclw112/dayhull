import { human, latest, type Human, type State } from "./core.ts";
import { awaiting } from "./chat.ts";
import type { ResumeJob } from "./resume-types.ts";

// The linked server and the local interactive example record the same events.
// This module has no access to the file system, client settings or executables.
type Target = Pick<
  ResumeJob,
  "owner" | "event" | "modelPreset" | "cardId" | "revision" | "chatId" | "messageId"
>;

// Called after act() succeeds and before the browser's board transaction commits.
function target(s: State, change: Human): Target | undefined {
  if (change.op === "chatRetry") {
    const { chatId, messageId, modelPreset } = change;
    const chat = s.chats?.find((c) => c.id === chatId);
    if (!chat || chat.archivedAt !== undefined || !awaiting(chat).includes(messageId))
      throw Error("Check the open turns in this chat.");
    if (
      s.resume?.some(
        (j) =>
          j.event === "chat" &&
          j.chatId === chatId &&
          j.messageId === messageId &&
          (j.status === "pending" || j.status === "running"),
      )
    )
      throw Error("This turn is already pending or running.");
    // Keep the original message intact. Each explicit retry has a new
    // delivery ID and uses only the preset selected for this attempt.
    return { owner: chat.owner, event: "chat", chatId, messageId, modelPreset };
  }
  if (change.op === "chat") {
    const chat = s.chats?.find(
      (c) =>
        c.owner === change.owner &&
        (change.chatId === undefined || c.id === change.chatId) &&
        c.messages.some((m) => m.author === "You" && m.key === change.key),
    );
    const message = chat?.messages.find((m) => m.author === "You" && m.key === change.key);
    if (!chat || !message) throw Error("Chat message not found.");
    return {
      owner: chat.owner,
      event: "chat",
      chatId: chat.id,
      messageId: message.id,
      modelPreset: message.modelPreset ?? change.modelPreset,
    };
  }
  if (change.op !== "assign" && change.op !== "answer" && change.op !== "nudge" && change.op !== "note")
    return;
  const card =
    change.op === "assign"
      ? s.cards.find((c) => c.owner === change.owner && latest(c).ask.key === change.key)
      : s.cards.find((c) => c.id === change.id);
  if (!card) throw Error("Missing card.");
  return {
    owner: card.owner,
    event: change.op,
    cardId: card.id,
    revision: latest(card).revision,
    modelPreset: change.modelPreset,
  };
}

export function recordDelivery(
  s: State,
  raw: unknown,
  before: number,
  lookup: (owner: string) => ((preset?: string) => string) | undefined,
) {
  if (before === s.version) return;
  const change = human.parse(raw);
  // Dropping or archiving revokes this delivery, even if the user reopens
  // immediately or the board is temporarily running without its bindings.
  // Restores also catch stale deliveries saved by earlier versions.
  // A note made while a question was waiting cannot become a pickup for
  // the answer. That answer may use a different model, or no link at all.
  if (
    change.op === "drop" ||
    change.op === "restore" ||
    change.op === "chatArchive" ||
    change.op === "answer"
  ) {
    const now = Date.now();
    for (const job of s.resume ?? []) {
      if (change.op === "chatArchive" ? job.chatId !== change.chatId : job.cardId !== change.id) continue;
      if (change.op === "answer" && (job.event !== "note" || job.revision !== change.revision)) continue;
      if (job.status === "pending") {
        job.status = "cancelled";
        job.endedAt = now;
      } else if (job.status === "running") job.cancelRequestedAt ??= now;
    }
    if (change.op !== "answer") return;
  }
  const ref = target(s, change);
  if (!ref) return;
  const route = lookup(ref.owner);
  if (!route) {
    if (change.op === "chatRetry") throw Error("Link this worker before retrying.");
    if (ref.modelPreset !== undefined) throw Error("This worker has no model presets.");
    return;
  }
  const jobs = (s.resume ??= []);
  // Follow-up notes and nudges share an unlaunched turn's explicit model.
  // Keep the original fingerprint too, so a changed session or remapped
  // preset fails closed instead of silently routing to another model.
  const prior =
    (ref.event === "note" || ref.event === "nudge") && ref.modelPreset === undefined
      ? jobs.find(
          (j) =>
            j.status === "pending" &&
            j.owner === ref.owner &&
            j.cardId === ref.cardId &&
            j.revision === ref.revision &&
            j.modelPreset !== undefined,
        )
      : undefined;
  if (prior) ref.modelPreset = prior.modelPreset;
  const binding = prior?.binding ?? route(ref.modelPreset);
  const now = Date.now();
  // One wake reads the whole current card including its notes. Different chat
  // messages retain separate deliveries and can have different model choices.
  for (const job of jobs) {
    if (job.status === "pending" && ref.cardId !== undefined && ref.cardId === job.cardId) {
      job.status = "cancelled";
      job.endedAt = now;
    }
  }
  jobs.push({ ...ref, id: crypto.randomUUID(), binding, status: "pending", createdAt: now });
  const terminal = jobs.filter((j) => j.status !== "pending" && j.status !== "running");
  if (terminal.length > 200) {
    const remove = new Set(terminal.slice(0, -200));
    s.resume = jobs.filter((j) => !remove.has(j));
  }
}

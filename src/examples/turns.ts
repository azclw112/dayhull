import { act, latest, status, type Human, type State } from "../core.ts";
import { recordDelivery } from "../deliveries.ts";
import { awaiting } from "../chat.ts";
import type { ResumeJob } from "../resume-types.ts";

// The offline demo shares the live board's event and stop rules. Its only
// "runner" is the following in-memory clock, with no executable or endpoint.
export function demoAction(s: State, action: Human) {
  const version = s.version;
  act(s, action);
  recordDelivery(s, action, version, () => () => "simulated");
  advanceTurns(s, Date.now());
}
function complete(s: State, j: ResumeJob) {
  if (j.event === "chat") {
    const thread = s.chats?.find((c) => c.id === j.chatId);
    return !thread || thread.archivedAt !== undefined || !awaiting(thread).includes(j.messageId!);
  }
  const c = s.cards.find((c) => c.id === j.cardId);
  if (!c || status(c) === "dropped" || status(c) === "finished" || latest(c).revision !== j.revision)
    return true;
  return j.event === "note" && c.notes?.at(-1)?.author === c.owner;
}

export function advanceTurns(s: State, now: number) {
  const active = new Set<string>();
  for (const j of s.resume ?? []) {
    if (j.status !== "running" && j.status !== "pending") continue;
    if (j.cancelRequestedAt !== undefined || complete(s, j)) {
      j.status = j.cancelRequestedAt !== undefined ? "cancelled" : "exited";
      j.endedAt = now;
      s.version++;
      continue;
    }
    if (j.status === "pending") {
      if (active.has(j.owner)) continue;
      j.status = "running";
      j.startedAt = now;
      s.version++;
    }
    active.add(j.owner);
  }
}

// Direct examples and unit test fixtures can also contain earlier work that
// had no linked session. An archived or stopped chat should not silently replay.
export function demoTurn(s: State, cardId: number | undefined, revision: number) {
  const jobs = s.resume?.filter(
    (j) => j.cardId === cardId && j.revision === revision && j.status !== "cancelled",
  );
  return jobs?.find((j) => j.status === "running") ?? jobs?.at(-1);
}
export function demoChatTurn(s: State, chatId: number, messageId: number) {
  return s.resume
    ?.slice()
    .reverse()
    .find((j) => j.chatId === chatId && j.messageId === messageId);
}

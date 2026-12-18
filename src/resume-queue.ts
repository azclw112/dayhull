import { latest, status, type State } from "./core.ts";
import { recordDelivery } from "./deliveries.ts";
import { fingerprint, type Binding } from "./resume-adapters.ts";
import type { ResumeJob } from "./resume-types.ts";

export function enqueue(s: State, raw: unknown, before: number, routes: Map<string, Binding>) {
  recordDelivery(s, raw, before, (owner) => {
    const route = routes.get(owner);
    return route ? (preset) => fingerprint(route, preset) : undefined;
  });
}

export function cancelled(s: State, j: ResumeJob) {
  if (j.cancelRequestedAt !== undefined || j.status === "cancelled") return true;
  if (j.event === "chat") {
    const t = s.chats?.find((c) => c.id === j.chatId && c.owner === j.owner);
    return (
      !t ||
      t.archivedAt !== undefined ||
      !t.messages.some((m) => m.id === j.messageId && m.author === "You" && m.stoppedAt === undefined)
    );
  }
  const c = s.cards.find((c) => c.id === j.cardId && c.owner === j.owner);
  return !c || c.stoppedAt !== undefined || status(c) === "dropped";
}

export function needed(s: State, j: ResumeJob) {
  if (cancelled(s, j)) return false;
  if (j.event === "chat") {
    const t = s.chats!.find((c) => c.id === j.chatId)!;
    return !t.messages.some((m) => m.author === j.owner && m.replyTo === j.messageId);
  }
  const c = s.cards.find((c) => c.id === j.cardId)!;
  if (latest(c).revision !== j.revision || status(c) === "finished") return false;
  return j.event === "note" || j.event === "nudge" || status(c) === "queued";
}

export function matches(route: Binding | undefined, j: ResumeJob): route is Binding {
  if (!route) return false;
  try {
    return j.binding === fingerprint(route, j.modelPreset);
  } catch {
    return false;
  }
}

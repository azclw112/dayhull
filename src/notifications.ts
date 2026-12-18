import { latest, status, type Card, type State } from "./core.ts";
import { awaiting } from "./chat.ts";
import { facts } from "./engine/index.ts";
import { awayFromDay, eveningStarts } from "./quests.ts";

const HOUR = 3_600_000;
const RECENT = 72 * HOUR;
type Kind =
  "ask" | "return" | "reply" | "pickup" | "progress" | "result" | "chat" | "failure" | "deadline" | "brief";
type Alert = { key: string; card: Card; why: string };
type Focus = { id: number; start: number; end: number; pausedAt?: number };

export type Arrival = {
  key: string;
  kind: Kind;
  at: number;
  headline: string;
  title: string;
  detail: string;
  unread: boolean;
  urgent?: boolean;
  card?: Card;
  chatId?: number;
  briefDate?: string;
  alertKey?: string;
  reminderKey?: string;
  unconfirmed?: boolean;
  count?: number;
};
export type InboxOptions = {
  read?: ReadonlySet<string>;
  seenBriefs?: readonly string[];
  alerts?: Alert[];
  timer?: Focus | null;
};

const first = (text: string) => text.trim().split("\n", 1)[0].slice(0, 320);
const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
export function relativeTime(at: number, now: number) {
  const age = Math.max(0, now - at);
  if (age < 60_000) return "Just now";
  if (age < HOUR) return Math.floor(age / 60_000) + "m ago";
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  if (at >= +midnight) return clock(at);
  if (at >= midnight.setDate(midnight.getDate() - 1)) return "Yesterday";
  return new Date(at).toLocaleDateString(
    undefined,
    at >= midnight.setDate(midnight.getDate() - 5)
      ? { weekday: "short" }
      : { month: "short", day: "numeric" },
  );
}

function askHeadline(card: Card, now: number) {
  const r = latest(card);
  if (card.landing?.exact) {
    const late = now - card.landing.at > 5 * 60_000;
    return (late ? "Late reminder · " : "Reminder · ") + clock(card.landing.at);
  }
  if (card.landing && !card.seenAt) return card.landing.reason;
  if (r.revision > 1) return card.owner + " needs you again";
  return (
    card.owner +
    { decide: " needs a decision", review: " has something to review", provide: " has a question" }[
      r.ask.body.type
    ]
  );
}

// The card has one read receipt. Merge changes into one row, keeping the latest
// words alongside the question. A return, revision or new note has its own key.
function onCard(s: State, card: Card, now: number): Arrival | undefined {
  const phase = status(card);
  if (phase === "dropped" || card.snooze || (card.stoppedAt !== undefined && phase !== "waiting")) return;
  const r = latest(card),
    owner = card.owner;
  const base = { card, title: r.ask.title, unread: card.seenAt == null };
  const key = `card:${card.id}:${r.revision}:${r.askedAt}:`;
  if (phase === "finished") {
    return {
      ...base,
      kind: "result",
      key: key + "result:" + r.finishedAt,
      at: r.finishedAt!,
      headline: owner + " reported a result",
      detail: first(r.result!),
    };
  }
  const waiting = phase === "waiting";
  const at = waiting ? (card.landing?.at ?? r.askedAt) : (card.progressAt ?? r.receivedAt ?? r.answeredAt!);
  const notes =
    card.notes?.filter((n) => n.author === owner && (n.revision ?? 1) === r.revision && n.at >= at) ?? [];
  const note = notes.at(-1);
  const recent = note ? notes.filter((n) => note.at - n.at < HOUR).length : 0;
  if (waiting || note) {
    const lead = waiting && (!note || note.at - at < HOUR);
    const kind = lead ? (card.landing ? "return" : "ask") : "reply";
    return {
      ...base,
      kind,
      key: key + (note ? "note:" + note.at + ":" + notes.length : kind + ":" + at),
      // The exact return can share an Inbox row with a newer worker note.
      // Its occurrence stays fixed even as the note changes the row key.
      reminderKey: waiting && card.landing?.exact ? key + "return:" + card.landing.at : undefined,
      at: note?.at ?? at,
      urgent: waiting && !!facts(card, s, now).urgent,
      count: recent + Number(lead),
      headline: lead ? askHeadline(card, now) : owner + " replied",
      detail: first(note?.text ?? r.ask.changed ?? r.ask.question),
    };
  }
  if (phase !== "received") return;
  const kind = card.progress ? "progress" : "pickup";
  return {
    ...base,
    kind,
    at,
    key: key + kind + ":" + at,
    unread: card.seenAt == null || at > card.seenAt,
    headline:
      owner +
      (card.progress ? " shared an update" : r.origin ? " picked up your task" : " picked up your answer"),
    detail: first(card.progress ?? ""),
  };
}

export const localRead = (item: Arrival) =>
  item.kind === "failure" ||
  item.kind === "deadline" ||
  item.kind === "brief" ||
  ((item.kind === "progress" || item.kind === "pickup") && item.card?.seenAt != null);

// Chat turns have independent deliveries. A pending retry still needs to
// succeed before it can clear a failure on that particular human message.
export function failedLaunches(s: State): Arrival[] {
  const handled = new Set<string>(),
    list: Arrival[] = [];
  for (let i = (s.resume?.length ?? 0) - 1; i >= 0; i--) {
    const job = s.resume![i];
    if (job.event === "chat" && job.status !== "failed" && job.status !== "exited") continue;
    const tag = job.cardId ? "card:" + job.cardId : `chat:${job.chatId}:${job.messageId}`;
    if (handled.has(tag)) continue;
    handled.add(tag);
    // A client can exit successfully after an MCP permission denial. Only
    // a receipt or reply proves pickup. Never schedule an automatic replay.
    const unconfirmed = job.status === "exited";
    if (job.status !== "failed" && !unconfirmed) continue;
    const card = job.cardId ? s.cards.find((c) => c.id === job.cardId) : undefined;
    const chat = job.chatId ? s.chats?.find((c) => c.id === job.chatId) : undefined;
    if (card) {
      const r = latest(card);
      if (
        card.stoppedAt !== undefined ||
        r.revision !== job.revision ||
        status(card) === "dropped" ||
        status(card) === "finished"
      )
        continue;
      if (unconfirmed && status(card) !== "queued") continue;
      if ((job.event === "answer" || job.event === "assign") && r.receivedAt != null) continue;
      if (
        (card.progressAt ?? 0) > job.createdAt ||
        card.notes?.some((n) => n.author === card.owner && n.at > job.createdAt)
      )
        continue;
    } else if (
      !chat ||
      chat.owner !== job.owner ||
      chat.archivedAt !== undefined ||
      job.messageId === undefined ||
      !awaiting(chat).includes(job.messageId)
    )
      continue;
    const at = job.endedAt ?? job.createdAt;
    list.push({
      kind: "failure",
      key: `failure:${tag}:${job.createdAt}:${at}`,
      at,
      urgent: true,
      unread: true,
      unconfirmed,
      headline: unconfirmed
        ? job.owner + (card ? " hasn’t confirmed pickup" : " hasn’t replied")
        : "Couldn’t reach " + job.owner,
      title: card ? latest(card).ask.title : chat!.title,
      detail: unconfirmed
        ? "The session ended. Check its MCP permissions and recent work before retrying."
        : card
          ? "Check progress before nudging the agent."
          : `Check message #${job.messageId} before trying again.`,
      card,
      chatId: chat?.id,
    });
  }
  return list;
}

export function inboxOf(s: State, now: number, options: InboxOptions = {}) {
  const { timer, read, alerts = [], seenBriefs = [] } = options;
  const events = failedLaunches(s);
  for (const card of s.cards) {
    const row = onCard(s, card, now);
    if (row) events.push(row);
  }
  for (const chat of s.chats ?? []) {
    const message = chat.messages.at(-1);
    if (!message || message.author === "You" || chat.archivedAt) continue;
    events.push({
      kind: "chat",
      key: `chat:${chat.id}:${message.id}:${message.at}`,
      at: message.at,
      chatId: chat.id,
      headline: chat.owner + " answered",
      title: chat.title,
      detail: first(message.text),
      unread: chat.seenAt == null || message.at > chat.seenAt,
    });
  }
  for (const brief of s.briefs ?? []) {
    events.push({
      kind: "brief",
      key: "brief:" + brief.at + ":" + brief.date,
      at: brief.at,
      headline: "Daily brief",
      title: brief.lead,
      detail: brief.date,
      briefDate: brief.date,
      unread: !seenBriefs.includes(brief.date),
    });
  }
  for (const { card, key, why } of alerts) {
    const [, , stage, stamp] = key.split(":");
    const at = Number(stamp);
    if (!["answer", "due", "check", "followUp"].includes(stage) || !Number.isFinite(at)) continue;
    events.push({
      kind: "deadline",
      key: "deadline:" + key,
      alertKey: key,
      at,
      card,
      urgent: true,
      unread: true,
      headline:
        stage === "followUp"
          ? "Follow up with " + card.owner
          : stage === "check"
            ? "Missed check-in"
            : stage === "answer"
              ? "Answer overdue"
              : "Deadline passed",
      title: latest(card).ask.title,
      detail: why,
    });
  }
  const fresh: Arrival[] = [],
    held: Arrival[] = [],
    evening: Arrival[] = [],
    earlier: Arrival[] = [];
  const running = timer && timer.pausedAt == null && timer.start <= now && timer.end > now ? timer : null;
  for (const item of events.sort((a, b) => b.at - a.at)) {
    if (localRead(item) && read?.has(item.key)) item.unread = false;
    if (!item.unread) {
      if (now - item.at < RECENT) earlier.push(item);
    } else if (item.urgent || (running && item.card?.id === running.id)) fresh.push(item);
    // Keep evening and focus holds independent. Releasing either one still
    // respects the other, and a held update never counts against the badge.
    else if (item.card && awayFromDay(s, item.card, now)) evening.push(item);
    else if (running) held.push(item);
    else fresh.push(item);
  }
  return { fresh, held, evening, earlier, running, eveningAt: eveningStarts(now, s.eveningHour) };
}

export function threadKey(e: Arrival) {
  return e.card ? "card:" + e.card.id : e.chatId ? "chat:" + e.chatId : e.key;
}

// A busy agent can leave several signals in a single poll. Show at most one
// banner for a given destination, with a failure or deadline taking precedence.
export function fold(batch: Arrival[]) {
  const map = new Map<string, Arrival>();
  for (const item of batch) {
    const key = threadKey(item),
      prior = map.get(key);
    if (
      !prior ||
      (!prior.urgent && item.urgent) ||
      item.kind === "failure" ||
      (item.kind === "deadline" && prior.kind !== "failure" && prior.kind !== "deadline")
    )
      map.set(key, item);
  }
  return [...map.values()];
}

function exactReminder(item: Arrival, now: number) {
  const landing = item.card?.landing;
  return !!item.reminderKey && !!landing?.exact && landing.at <= now && now - landing.at < 12 * HOUR;
}

// Claim both keys only when a delivery is actually eligible. A later note is
// ordinary news during a live session, never another alarm or a startup replay.
export function claimArrivals(items: Arrival[], sent: Set<string>, startup: boolean) {
  const batch: Arrival[] = [];
  for (const item of items) {
    if (sent.has(item.key)) continue;
    if (item.reminderKey && sent.has(item.reminderKey)) {
      if (startup) continue;
      batch.push({ ...item, reminderKey: undefined, kind: "reply", headline: item.card!.owner + " replied" });
    } else {
      if (item.reminderKey) sent.add(item.reminderKey);
      batch.push(item);
    }
    sent.add(item.key);
  }
  return batch;
}

// One exact reminder must not let other work bypass quiet hours in the same poll.
export function deliveries(items: Arrival[], quietHours: boolean, now: number) {
  const local = new Date(now),
    minutes = local.getHours() * 60 + local.getMinutes();
  const quiet = quietHours && (minutes < 510 || minutes >= 1320);
  const audible = fold(items.filter((e) => !quiet || exactReminder(e, now)));
  const loudThreads = new Set(audible.map(threadKey));
  const muted = fold(items.filter((e) => !loudThreads.has(threadKey(e))));
  const groups = (events: Arrival[]) => (events.length > 3 ? [events] : events.map((event) => [event]));
  return { audible: groups(audible), muted: groups(muted) };
}

export function notifyBatch(
  rows: ReturnType<typeof inboxOf>,
  known: Set<string>,
  initial: boolean,
  now: number,
) {
  const next = rows.fresh.filter((e) => !known.has(e.key) && (!initial || exactReminder(e, now)));
  if (initial) {
    // A restart during a hold must not turn old unread history into a burst
    // at its end. Events received during the hold are still due for delivery.
    const morning = new Date(now).setHours(6, 0, 0, 0);
    for (const item of rows.evening) if (item.at < morning) known.add(item.key);
    if (rows.running) for (const item of rows.held) if (item.at < rows.running.start) known.add(item.key);
  }
  for (const item of [...rows.earlier, ...rows.fresh]) known.add(item.key);
  return next;
}

export function systemCopy(batch: Arrival[], previews: boolean) {
  if (!previews)
    return {
      title: "DayHull",
      body: batch.length === 1 ? "You have a new update." : batch.length + " new updates.",
    };
  if (batch.length === 1) return { title: batch[0].headline, body: batch[0].title };
  return { title: "DayHull", body: batch.length + " updates in your Inbox." };
}

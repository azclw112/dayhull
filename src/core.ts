import { z } from "zod";
import { visit, type Reading } from "./reading.ts";
import { humanMessage, postChat, awaiting, type ChatThread } from "./chat.ts";
import { files, edited, email, modelPreset, take, variations, type Attachment } from "./materials.ts";
import type { MetricEvent, UsageReport } from "./metrics.ts";
import type { ResumeJob } from "./resume-types.ts";
import { autopilotCommand, applyAutopilot, type AutopilotState } from "./autopilot.ts";
import { filing, type Filing } from "./filing.ts";
import { EVENING_HOUR, isSide } from "./quests.ts";
import type { Brief } from "./brief.ts";

// Validate every command at the same boundary, including the offline demo.
const line = z.string().trim().min(1).max(280);
const prose = z.string().trim().min(1).max(4000);
const id = z.number().int().positive();
const count = z.number().int().nonnegative();
const timestamp = count.max(8_640_000_000_000_000);
const iso = z.iso.datetime({ offset: true }).refine((value) => Number.isFinite(Date.parse(value)));
const key = z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/);
export const slug = key
  .refine((value) => !value.startsWith("-"), "Worker names cannot start with a hyphen.")
  .refine((value) => value.toLowerCase() !== "you", "You is reserved for the human.");
const impact = z.enum(["high", "medium", "low"]);
const effort = z.enum(["2m", "15m", "deep"]);
const place = z.enum(["first", "today", "later", "queue"]);
const side = z.enum(["main", "side"]);
const sideNames = z
  .array(filing.shape.area)
  .max(500)
  .transform((names) => {
    const seen = new Set<string>();
    return names.filter((name) => {
      const key = name.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  })
  .refine((names) => names.length <= 50, "Choose up to 50 distinct names.");
const ref = { id, revision: id };

export const proposal = z.strictObject({
  key: key.describe("Stable task key. Retry with identical data to get the same card."),
  previousRevision: id.optional().describe("For a new round after acknowledgement only."),
  goalVersion: count,
  title: line,
  question: prose,
  area: line.optional(),
  stream: line.optional(),
  matter: line.optional(),
  brief: prose.optional(),
  evidence: z
    .array(z.strictObject({ source: line, finding: prose }))
    .max(8)
    .optional(),
  changed: prose.optional().describe("What changed since the previous answer?"),
  why: line.describe("What changes because the user acts? Be honest about indirect work."),
  ifWaits: line.describe("What is actually lost tomorrow? Say if nothing is lost."),
  unlocks: line.optional(),
  due: iso.optional().describe("Deadline for the work, with UTC offset."),
  answerBy: iso.optional().describe("When the human's input is needed, with UTC offset."),
  effort: effort.describe("Human attention remaining, including reading and checking."),
  impact,
  aligned: z.boolean(),
  highStakes: z.boolean().default(false),
  files: files.optional(),
  references: files.optional(),
  body: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("decide"),
      options: z.array(take).min(2).max(8),
      compare: z.boolean().optional(),
      recommend: z.number().int().min(1).max(8).optional(),
    }),
    z.strictObject({
      type: z.literal("review"),
      draft: z.string().trim().min(1).max(16000),
      email: email.optional(),
      kind: z.literal("report").optional(),
    }),
    z.strictObject({ type: z.literal("provide"), kind: z.enum(["access", "errand", "file"]).optional() }),
  ]),
});

// An object at the top level keeps the schema compatible with MCP tool discovery.
// deliver() checks the allowed fields for the requested transition.
export const update = z.strictObject({
  ...ref,
  action: z.enum(["ack", "finish", "progress", "note"]),
  result: prose.optional(),
  progress: prose.optional(),
  checkAt: iso.optional(),
  text: prose.optional(),
});
export const ranking = z.strictObject({
  snapshot: count,
  moveId: id.optional(),
  moveWhy: line.optional(),
  ordered: z
    .array(
      z.strictObject({
        id,
        why: line,
        impact,
        aligned: z.boolean(),
        tier: z.enum(["now", "today", "week", "later"]),
        blockedBy: line.optional(),
        verdict: z.enum(["urgent", "today", "can_wait"]).optional(),
        effort: effort.optional(),
      }),
    )
    .max(500),
});
const response = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("choose"), choice: id }),
  z.strictObject({ action: z.literal("ok"), edited: edited.optional() }),
  z.strictObject({
    action: z.literal("change"),
    text: prose,
    variations: variations.optional(),
    files: files.optional(),
    edited: edited.optional(),
    fromChoice: id.optional(),
  }),
  z.strictObject({ action: z.literal("provide"), text: prose, files: files.optional() }),
]);
export const human = z.discriminatedUnion("op", [
  autopilotCommand,
  z.strictObject({
    op: z.literal("evening"),
    hour: z.number().int().min(15).max(23),
    areas: sideNames.optional(),
    matters: sideNames.optional(),
  }),
  z.strictObject({ op: z.literal("side"), ...ref, side: side.nullable() }),
  z.strictObject({ op: z.literal("miss"), ...ref, day: z.iso.date().nullable() }),
  z.strictObject({
    op: z.literal("goal"),
    goal: line,
    goalVersion: count,
    goalWhy: prose.optional(),
    goalFocus: z.string().trim().min(1).max(160).optional(),
    target: line.optional(),
    reviewAt: timestamp.optional(),
  }),
  z.strictObject({
    op: z.literal("assign"),
    key,
    owner: slug,
    modelPreset: modelPreset.optional(),
    files: files.optional(),
    title: line,
    text: prose,
    area: line.optional(),
    goalVersion: count,
  }),
  z.strictObject({ op: z.literal("chat"), owner: slug, ...humanMessage }),
  z.strictObject({
    op: z.literal("chatRetry"),
    chatId: id,
    messageId: id,
    modelPreset: modelPreset.optional(),
  }),
  z
    .strictObject({
      op: z.literal("stop"),
      deliveryId: z.uuid(),
      chatId: id.optional(),
      messageId: id.optional(),
      cardId: id.optional(),
      revision: id.optional(),
    })
    .refine(
      ({ chatId, messageId, cardId, revision }) =>
        (chatId && messageId && !cardId && !revision) || (cardId && revision && !chatId && !messageId),
      "Choose one delivery and its exact target.",
    ),
  z.strictObject({
    op: z.literal("chatsRead"),
    items: z
      .array(z.strictObject({ chatId: id, through: id }))
      .min(1)
      .max(500),
  }),
  z.strictObject({ op: z.literal("chatSeen"), chatId: id, seen: z.boolean(), through: id.optional() }),
  z.strictObject({ op: z.literal("chatArchive"), chatId: id, archive: z.boolean() }),
  z.strictObject({ op: z.literal("answer"), ...ref, answer: response, modelPreset: modelPreset.optional() }),
  z.strictObject({ op: z.literal("file"), ...ref, filing: filing.nullable() }),
  z.strictObject({ op: z.literal("place"), ...ref, place }),
  z.strictObject({ op: z.literal("seen"), ...ref, seen: z.boolean(), opened: z.literal(true).optional() }),
  z.strictObject({ op: z.literal("read"), items: z.array(z.strictObject(ref)).max(500) }),
  z.strictObject({ op: z.literal("postpone"), ...ref, until: timestamp, exact: z.boolean() }),
  z.strictObject({ op: z.literal("pin"), ...ref, position: count.nullable() }),
  z.strictObject({ op: z.literal("drop"), ...ref, reason: prose.optional() }),
  z.strictObject({ op: z.literal("restore"), ...ref }),
  z.strictObject({
    op: z.literal("note"),
    ...ref,
    text: prose,
    files: files.optional(),
    modelPreset: modelPreset.optional(),
  }),
  z.strictObject({ op: z.literal("followUp"), ...ref, at: timestamp.nullable() }),
  z.strictObject({ op: z.literal("nudge"), ...ref, modelPreset: modelPreset.optional() }),
]);

export type Ask = z.infer<typeof proposal>;
export type Human = z.infer<typeof human>;
export type Rank = z.infer<typeof ranking>["ordered"][number] & { order: number };
export type Round = {
  revision: number;
  origin?: "assignment";
  ask: Ask;
  askedAt: number;
  goalAtAsk: string;
  goalAtAnswer?: GoalContext;
  alignedAtAnswer?: boolean;
  modelPreset?: string;
  answer?: z.infer<typeof response>;
  answeredAt?: number;
  receivedAt?: number;
  updates?: { at: number; progress: string }[];
  result?: string;
  finishedAt?: number;
};
export type Card = {
  id: number;
  owner: string;
  history: Round[];
  place: z.infer<typeof place>;
  placedAt?: number;
  filing?: Filing;
  side?: z.infer<typeof side>;
  missBy?: string;
  seenAt?: number;
  reading?: Reading;
  snooze?: { until: number; exact: boolean };
  postponements?: number;
  landing?: { at: number; reason: string; exact: boolean };
  pin?: number;
  droppedAt?: number;
  stoppedAt?: number;
  dropReason?: string;
  nudgeAt?: number;
  followUpAt?: number;
  notes?: {
    author: string;
    text: string;
    at: number;
    revision?: number;
    modelPreset?: string;
    files?: Attachment[];
  }[];
  progressAt?: number;
  progress?: string;
  checkAt?: number;
  rank?: Rank;
};
type GoalContext = {
  goal: string;
  goalVersion: number;
  goalWhy?: string;
  goalFocus?: string;
  target?: string;
  reviewAt?: number;
  goalStale?: boolean;
};
export type State = GoalContext & {
  version: number;
  eveningHour?: number;
  sideAreas?: string[];
  sideMatters?: string[];
  moveId?: number;
  moveWhy?: string;
  rankExpiresAt?: number;
  briefs?: Brief[];
  cards: Card[];
  chats?: ChatThread[];
  events?: MetricEvent[];
  usage?: UsageReport[];
  resume?: ResumeJob[];
  autopilot?: AutopilotState;
};
export function empty(): State {
  return { version: 0, goal: "", goalVersion: 0, cards: [] };
}
export const latest = (c: Card) => c.history.at(-1)!;
export function status(c: Card) {
  const r = latest(c);
  if (c.droppedAt !== undefined) return "dropped";
  if (r.result) return "finished";
  if (r.receivedAt !== undefined) return "received";
  return r.answer ? "queued" : "waiting";
}

function check(value: unknown, reason = "This card changed. Refresh and retry."): asserts value {
  if (!value) throw Error(reason);
}

// The planner's choice may name another worker's card. Expose it only in stack().
export function context(s: State): GoalContext {
  return {
    goal: s.goalStale ? "" : s.goal,
    goalVersion: s.goalVersion,
    goalStale: s.goalStale,
    goalWhy: s.goalStale ? undefined : s.goalWhy,
    goalFocus: s.goalStale ? undefined : s.goalFocus,
    target: s.goalStale ? undefined : s.target,
    reviewAt: s.reviewAt,
  };
}
function find(s: State, id: number, revision: number, owner?: string) {
  const c = s.cards.find((c) => c.id === id && (owner === undefined || owner === c.owner));
  check(c && latest(c).revision === revision);
  return c;
}
function clearMove(s: State, c?: Card) {
  if (c && c.id !== s.moveId) return;
  delete s.moveId;
  delete s.moveWhy;
}
function clearRanks(s: State) {
  for (const c of s.cards) delete c.rank;
  delete s.rankExpiresAt;
  clearMove(s);
}

function metric(s: State, c: Card, kind: MetricEvent["kind"], at: number, extra: Partial<MetricEvent> = {}) {
  const a = latest(c).ask;
  (s.events ??= []).push({
    kind,
    cardId: c.id,
    revision: latest(c).revision,
    at,
    aligned:
      s.goalStale || (!c.rank && a.goalVersion !== s.goalVersion)
        ? undefined
        : (c.rank?.aligned ?? a.aligned),
    ...extra,
  });
}

// Also run on reads. A missed reminder returns once, even after a restart.
export function tick(s: State, now = Date.now()): boolean {
  let changed = false;
  if (!s.goalStale && s.reviewAt !== undefined && s.reviewAt <= now) {
    s.goalStale = true;
    s.goalVersion++;
    clearRanks(s);
    changed = true;
  }
  if (s.rankExpiresAt !== undefined && s.rankExpiresAt <= now) {
    clearRanks(s);
    changed = true;
  }
  for (const c of s.cards) {
    if (!c.snooze || c.snooze.until > now || status(c) !== "waiting") continue;
    const { until, exact } = c.snooze;
    metric(s, c, "return", now, { exact, until });
    c.landing = { at: until, exact, reason: exact ? "Reminder" : "Back from Later" };
    c.place = "queue";
    c.placedAt = until;
    delete c.snooze;
    delete c.seenAt;
    changed = true;
  }
  if (changed) s.version++;
  return changed;
}

function byKey(s: State, owner: string, key: string) {
  return s.cards.find((c) => c.owner === owner && latest(c).ask.key === key);
}
function requireGoal(s: State, version: number) {
  check(s.goal && version === s.goalVersion, "Set or read the current goal first.");
}
export function ask(s: State, owner: string, raw: unknown): Card {
  slug.parse(owner);
  const a = proposal.parse(raw);
  const c = byKey(s, owner, a.key);
  check(c?.stoppedAt === undefined, "The human stopped this turn.");
  if (c && !latest(c).origin && JSON.stringify(latest(c).ask) === JSON.stringify(a)) return c;
  requireGoal(s, a.goalVersion);
  if (a.body.type === "decide")
    check((a.body.recommend ?? 1) <= a.body.options.length, "Unknown recommendation.");
  check(a.body.type !== "review" || !a.body.email || !a.body.kind, "Email and report are separate formats.");
  check(!a.changed || a.previousRevision, "Only a follow-up can describe changes.");
  check(
    c ? latest(c).revision === a.previousRevision && status(c) === "received" : !a.previousRevision,
    "Duplicate key or stale round. Acknowledge the answer before asking again.",
  );
  const now = Date.now();
  const target: Card = c ?? { id: s.cards.length + 1, history: [], owner, place: "queue", placedAt: now };
  target.history.push({
    revision: target.history.length + 1,
    ask: a,
    goalAtAsk: context(s).goal,
    askedAt: now,
  });
  // A picked card keeps its place. A reply is what the user was waiting for in Later.
  if (target.place === "later") {
    metric(s, target, "return", now);
    target.place = "queue";
    target.placedAt = now;
    target.landing = { at: now, reason: "Reply received", exact: false };
  } else delete target.landing;
  delete target.snooze;
  delete target.postponements;
  delete target.seenAt;
  delete target.rank;
  delete target.progress;
  delete target.progressAt;
  delete target.checkAt;
  delete target.nudgeAt;
  delete target.followUpAt;
  if (!c) s.cards.push(target);
  s.version++;
  return target;
}

// A direct assignment already has the human's instructions. It follows the same
// durable delivery path as an answered question and never invents a receipt.
function assign(s: State, a: Extract<Human, { op: "assign" }>, now: number) {
  const existing = byKey(s, a.owner, a.key);
  if (existing) {
    const first = existing.history[0];
    check(
      first.origin === "assignment" &&
        first.ask.goalVersion === a.goalVersion &&
        first.ask.title === a.title &&
        first.ask.area === a.area &&
        first.ask.question === a.text &&
        first.modelPreset === a.modelPreset &&
        JSON.stringify(first.ask.files) === JSON.stringify(a.files),
      "This key already belongs to a different task.",
    );
    return;
  }
  requireGoal(s, a.goalVersion);
  const request: Ask = {
    key: a.key,
    title: a.title,
    area: a.area,
    question: a.text,
    files: a.files,
    goalVersion: a.goalVersion,
    why: "Assigned by you",
    ifWaits: "No cost of delay specified",
    effort: "2m",
    impact: "medium",
    aligned: false,
    highStakes: false,
    body: { type: "provide" },
  };
  s.cards.push({
    id: s.cards.length + 1,
    owner: a.owner,
    place: "today",
    placedAt: now,
    seenAt: now,
    history: [
      {
        origin: "assignment",
        modelPreset: a.modelPreset,
        revision: 1,
        ask: request,
        askedAt: now,
        goalAtAsk: context(s).goal,
        answer: { action: "provide", text: a.text },
        answeredAt: now,
        goalAtAnswer: context(s),
      },
    ],
  });
  s.version++;
}

function appendNote(
  c: Card,
  author: string,
  text: string,
  at: number,
  modelPreset?: string,
  files?: Attachment[],
) {
  const previous = c.notes?.at(-1);
  const revision = latest(c).revision;
  if (
    previous?.author === author &&
    previous.text === text &&
    previous.revision === revision &&
    previous.modelPreset === modelPreset &&
    JSON.stringify(previous.files) === JSON.stringify(files)
  )
    return false;
  (c.notes ??= []).push({ author, text, at, revision, modelPreset, files });
  if (author !== "You") delete c.seenAt;
  return true;
}
function mark(c: Card, seen: boolean, now: number) {
  if ((c.seenAt !== undefined) === seen) return false;
  if (seen) c.seenAt = now;
  else delete c.seenAt;
  return true;
}

// Cancel only a known delivery. Never accept a process identifier or derive
// the target from whichever job happens to be newest when the click arrives.
function stopDelivery(s: State, a: Extract<Human, { op: "stop" }>, now: number) {
  const job = s.resume?.find((j) => j.id === a.deliveryId);
  check(
    job &&
      job.chatId === a.chatId &&
      job.messageId === a.messageId &&
      job.cardId === a.cardId &&
      job.revision === a.revision,
    "Delivery changed.",
  );
  if (job.cancelRequestedAt !== undefined) return;
  check(job.status === "pending" || job.status === "running", "Delivery already ended.");
  if (job.event === "chat") {
    const chat = s.chats?.find((c) => c.id === a.chatId && c.owner === job.owner);
    check(
      chat && chat.archivedAt === undefined && a.messageId && awaiting(chat).includes(a.messageId),
      "This message no longer needs a reply.",
    );
    chat.messages.find((m) => m.id === a.messageId)!.stoppedAt = now;
  } else {
    check(a.cardId && a.revision);
    const c = find(s, a.cardId, a.revision, job.owner);
    const phase = status(c);
    check(phase !== "finished" && phase !== "dropped");
    // A worker who picked up the answer independently won the race with a
    // pending launch. An already-running linked process can still be stopped.
    if (job.status === "pending" && (job.event === "answer" || job.event === "assign"))
      check(phase === "queued", "This answer was already picked up.");
    const otherTurn = s.resume?.some(
      (j) =>
        j !== job &&
        j.owner === job.owner &&
        j.cardId === c.id &&
        j.revision === a.revision &&
        j.cancelRequestedAt === undefined &&
        (j.status === "pending" || j.status === "running"),
    );
    if (!otherTurn) c.stoppedAt = now;
  }
  job.cancelRequestedAt = now;
  if (job.status === "pending") {
    job.status = "cancelled";
    job.endedAt = now;
  }
  s.version++;
}

export function act(s: State, raw: unknown) {
  const a = human.parse(raw);
  const now = Date.now();
  if (a.op === "autopilot") return applyAutopilot(s, a, now);
  if (a.op === "assign") return assign(s, a, now);
  if (a.op === "evening") {
    const areas = a.areas ?? s.sideAreas;
    const matters = a.matters ?? s.sideMatters;
    if (
      s.eveningHour === a.hour &&
      JSON.stringify(areas) === JSON.stringify(s.sideAreas) &&
      JSON.stringify(matters) === JSON.stringify(s.sideMatters)
    )
      return;
    s.eveningHour = a.hour;
    if (areas) s.sideAreas = areas;
    if (matters) s.sideMatters = matters;
    s.version++;
    return;
  }
  if (a.op === "chat") {
    postChat(s, a, now);
    return;
  }
  if (a.op === "stop") return stopDelivery(s, a, now);
  if (a.op === "chatRetry") {
    const chat = s.chats?.find((c) => c.id === a.chatId);
    check(
      chat && chat.archivedAt === undefined && awaiting(chat, true).includes(a.messageId),
      "This message no longer needs a reply.",
    );
    check(
      !s.resume?.some(
        (j) =>
          j.chatId === chat.id && j.messageId === a.messageId && ["pending", "running"].includes(j.status),
      ),
      "Already running.",
    );
    delete chat.messages.find((m) => m.id === a.messageId)!.stoppedAt;
    s.version++;
    return;
  }
  if (a.op === "chatsRead") {
    const positions = new Map(a.items.map((m) => [m.chatId, m.through]));
    let changed = false;
    for (const chat of s.chats ?? []) {
      if (
        chat.archivedAt !== undefined ||
        chat.seenAt !== undefined ||
        positions.get(chat.id) !== chat.messages.at(-1)?.id
      )
        continue;
      chat.seenAt = now;
      changed = true;
    }
    if (changed) s.version++;
    return;
  }
  if (a.op === "chatSeen" || a.op === "chatArchive") {
    const chat = s.chats?.find((c) => c.id === a.chatId);
    check(chat, "Unknown conversation.");
    if (a.op === "chatSeen") {
      if (
        (a.through !== undefined && chat.messages.at(-1)?.id !== a.through) ||
        a.seen === (chat.seenAt !== undefined)
      )
        return;
      if (a.seen) chat.seenAt = now;
      else delete chat.seenAt;
    } else {
      if (a.archive === (chat.archivedAt !== undefined)) return;
      if (a.archive) chat.archivedAt = now;
      else delete chat.archivedAt;
    }
    s.version++;
    return;
  }
  if (a.op === "goal") {
    check(s.goalVersion === a.goalVersion, "The goal changed. Reopen the editor.");
    check(a.reviewAt === undefined || a.reviewAt > now, "Choose a future review time.");
    if (
      !s.goalStale &&
      a.goal === s.goal &&
      a.goalWhy === s.goalWhy &&
      a.goalFocus === s.goalFocus &&
      a.target === s.target &&
      a.reviewAt === s.reviewAt
    )
      return;
    s.goalVersion++;
    s.goal = a.goal;
    s.goalWhy = a.goalWhy;
    s.goalFocus = a.goalFocus;
    s.target = a.target;
    s.reviewAt = a.reviewAt;
    delete s.goalStale;
    clearRanks(s);
    s.version++;
    return;
  }
  if (a.op === "read") {
    // Validate the entire selection before changing even one read receipt.
    const cards = a.items.map((item) => find(s, item.id, item.revision));
    let changed = false;
    for (const c of cards) if (mark(c, true, now)) changed = true;
    if (changed) s.version++;
    return;
  }

  const c = find(s, a.id, a.revision);
  const r = latest(c);
  const state = status(c);
  if (a.op === "file") {
    if (JSON.stringify(a.filing ?? undefined) === JSON.stringify(c.filing)) return;
    if (a.filing) c.filing = a.filing;
    else delete c.filing;
    s.version++;
    return;
  }
  if (a.op === "restore") {
    check(state === "dropped");
    metric(s, c, "restore", now);
    delete c.droppedAt;
    delete c.dropReason;
    if (status(c) === "waiting") delete c.seenAt;
    s.version++;
    return;
  }
  check(state !== "dropped" && (state !== "finished" || a.op === "seen"));
  if (c.stoppedAt !== undefined && (a.op === "note" || a.op === "nudge" || a.op === "answer")) {
    check(
      !s.resume?.some((j) => j.cardId === c.id && j.revision === r.revision && j.status === "running"),
      "Wait for the stopped turn to exit.",
    );
  }
  switch (a.op) {
    case "side":
      if ((c.side ?? null) === a.side) return;
      if (a.side) c.side = a.side;
      else delete c.side;
      break;
    case "miss":
      check(state === "waiting", "Set a date on an open question.");
      if ((c.missBy ?? null) === a.day) return;
      if (a.day) c.missBy = a.day;
      else delete c.missBy;
      break;
    case "drop":
      metric(s, c, "drop", now);
      c.droppedAt = now;
      c.dropReason = a.reason;
      delete c.pin;
      delete c.rank;
      clearMove(s, c);
      break;
    case "seen":
      if (a.opened) {
        check(a.seen, "An open card must be marked read.");
        c.reading = visit(c.reading, now, r.revision);
      }
      if (!mark(c, a.seen, now) && !a.opened) return;
      break;
    case "note":
      if (!appendNote(c, "You", a.text, now, a.modelPreset, a.files)) return;
      delete c.stoppedAt;
      break;
    case "followUp":
      check(state === "queued" || state === "received", "Follow up only on handed-off work.");
      check(a.at === null || a.at > now, "Choose a future follow-up.");
      if ((c.followUpAt ?? null) === a.at) return;
      if (a.at === null) delete c.followUpAt;
      else c.followUpAt = a.at;
      break;
    case "nudge":
      check(state === "queued" || state === "received", "Nudge only work handed to an agent.");
      delete c.stoppedAt;
      c.nudgeAt = now;
      delete c.followUpAt;
      break;
    case "place":
      if (a.place === "later" && c.place !== "later") metric(s, c, "postpone", now);
      c.place = a.place;
      c.placedAt = now;
      delete c.snooze;
      delete c.landing;
      if (a.place === "later") {
        delete c.pin;
        clearMove(s, c);
      }
      mark(c, true, now);
      break;
    case "pin":
      check(state === "waiting" && !c.snooze);
      if (a.position === null) delete c.pin;
      else {
        check(a.position < 5000, "Unknown position.");
        const old = c.pin;
        if (old === a.position) return;
        // Keep absolute slots unique without changing the order of the other pins.
        const pinned = s.cards.filter(
          (x) => x !== c && status(x) === "waiting" && x.pin != null && !x.snooze,
        );
        if (old !== undefined && old < a.position) {
          for (const x of pinned) if (x.pin! > old && x.pin! <= a.position) x.pin = x.pin! - 1;
        } else {
          let slot = a.position;
          for (const x of pinned.sort((x, y) => x.pin! - y.pin!)) {
            if (x.pin! < a.position) continue;
            if (x.pin! > slot) break;
            x.pin = ++slot;
          }
        }
        c.pin = a.position;
      }
      break;
    case "postpone":
      check(state === "waiting");
      check(a.until > now, "Choose a future return time.");
      if (c.snooze?.until === a.until && c.snooze.exact === a.exact) return;
      metric(s, c, "postpone", now, { until: a.until, exact: a.exact });
      c.postponements = (c.postponements ?? 0) + 1;
      c.snooze = { until: a.until, exact: a.exact };
      c.place = "later";
      c.placedAt = now;
      delete c.landing;
      delete c.pin;
      clearMove(s, c);
      mark(c, true, now);
      break;
    case "answer": {
      check(state === "waiting");
      const ans = a.answer,
        b = r.ask.body;
      check(
        ans.action === "change" ||
          (ans.action === "choose" && b.type === "decide" && ans.choice <= b.options.length) ||
          (ans.action === "ok" && b.type === "review") ||
          (ans.action === "provide" && b.type === "provide"),
        "Answer doesn't match this question.",
      );
      if (ans.action === "change" && ans.fromChoice)
        check(b.type === "decide" && ans.fromChoice <= b.options.length, "Unknown starting point.");
      if ((ans.action === "ok" || ans.action === "change") && ans.edited)
        check(
          b.type === "review" && !!b.email === !!ans.edited.subject,
          "Include the complete edited draft and email subject.",
        );
      if (ans.action === "provide" && b.type === "provide" && b.kind === "file")
        check(ans.files?.length, "Attach the requested file.");
      r.answer = ans;
      delete c.stoppedAt;
      r.modelPreset = a.modelPreset;
      r.goalAtAnswer = context(s);
      // Preserve the judgment that informed this decision across later goal edits.
      if (!s.goalStale && (c.rank || r.ask.goalVersion === s.goalVersion))
        r.alignedAtAnswer = c.rank?.aligned ?? r.ask.aligned;
      r.answeredAt = now;
      delete c.missBy;
      if (c.place === "queue") {
        c.place = "today";
        c.placedAt = now;
      }
      delete c.snooze;
      delete c.landing;
      delete c.pin;
      clearMove(s, c);
      mark(c, true, now);
      break;
    }
  }
  s.version++;
}

export function deliver(s: State, owner: string, raw: unknown): Card {
  slug.parse(owner);
  const u = update.parse(raw);
  const c = find(s, u.id, u.revision, owner);
  const r = latest(c);
  const state = status(c);
  check(state !== "dropped");
  check(c.stoppedAt === undefined, "The human stopped this turn.");
  check(!u.text || u.action === "note", "Only notes accept text.");
  check(!u.result || u.action === "finish", "Only finish accepts a result.");
  check((!u.progress && !u.checkAt) || u.action === "progress", "Use progress to report work.");
  const now = Date.now();
  switch (u.action) {
    case "note":
      check(u.text && state !== "finished", "Add a note to an active card.");
      if (!appendNote(c, owner, u.text, now)) return c;
      break;
    case "ack":
      check(r.answer, "No answer to acknowledge.");
      if (r.receivedAt !== undefined) return c;
      r.receivedAt = now;
      break;
    case "progress": {
      check(u.progress && state === "received", "Acknowledge this round first and describe progress.");
      const at = u.checkAt ? Date.parse(u.checkAt) : undefined;
      if (c.progress === u.progress && c.checkAt === at) return c;
      const updates = (r.updates ??= []);
      updates.push({ at: now, progress: u.progress });
      if (updates.length > 20) updates.shift();
      c.progress = u.progress;
      c.progressAt = now;
      c.checkAt = at;
      break;
    }
    case "finish":
      if (u.result && r.result === u.result) return c;
      check(u.result && state === "received", "Acknowledge this round first and give a result.");
      r.result = u.result;
      r.finishedAt = now;
      delete c.seenAt;
      delete c.progress;
      delete c.progressAt;
      delete c.checkAt;
      delete c.nudgeAt;
      delete c.followUpAt;
      break;
  }
  s.version++;
  return c;
}

// The planner needs impact and timing, not a copy of the user's correspondence.
function planSummary(a: Ask) {
  return {
    title: a.title,
    question: a.question,
    area: a.area,
    stream: a.stream,
    matter: a.matter,
    goalVersion: a.goalVersion,
    why: a.why,
    ifWaits: a.ifWaits,
    unlocks: a.unlocks,
    due: a.due,
    answerBy: a.answerBy,
    effort: a.effort,
    impact: a.impact,
    aligned: a.aligned,
    highStakes: a.highStakes,
    body: {
      type: a.body.type,
      format:
        a.body.type === "decide"
          ? a.body.compare
            ? "variations"
            : "choice"
          : a.body.type === "review" && a.body.email
            ? "email"
            : a.body.kind,
    },
  };
}
export function stack(s: State) {
  return {
    ...context(s),
    eveningHour: s.eveningHour ?? EVENING_HOUR,
    moveId: s.moveId,
    moveWhy: s.moveWhy,
    snapshot: s.version,
    cards: s.cards
      .filter((c) => status(c) === "waiting")
      .map((c) => ({
        id: c.id,
        place: c.place,
        side: isSide(s, c) ? ("side" as const) : ("main" as const),
        missBy: c.missBy,
        pin: c.pin,
        snooze: c.snooze,
        filing: c.filing,
        ask: planSummary(latest(c).ask),
      })),
  };
}
export function rank(s: State, raw: unknown) {
  const a = ranking.parse(raw);
  check(s.goal && !s.goalStale, "Confirm the current goal before ranking.");
  check(s.version === a.snapshot, "Stale snapshot. Read the queue again.");
  const live = new Map(stack(s).cards.map((c) => [c.id, c]));
  const ids = new Set(a.ordered.map((r) => r.id));
  check(
    ids.size === a.ordered.length && ids.size === live.size && a.ordered.every((c) => live.has(c.id)),
    "Rank every open card once.",
  );
  check(a.ordered.filter((x) => x.tier === "now").length <= 3, "Only three cards can be Now.");
  check(!a.moveWhy || a.moveId, "Choose a move before explaining it.");
  if (a.moveId) {
    const move = live.get(a.moveId);
    const entry = a.ordered.find((r) => r.id === a.moveId);
    check(
      move && !move.snooze && move.place !== "later" && !entry?.blockedBy,
      "Choose an actionable card outside Later.",
    );
  }
  const cards = new Map(s.cards.map((c) => [c.id, c]));
  a.ordered.forEach((r, i) => {
    cards.get(r.id)!.rank = { ...r, order: i + 1 };
  });
  if (a.moveId && s.moveId !== a.moveId) metric(s, cards.get(a.moveId)!, "move", Date.now());
  s.moveId = a.moveId;
  s.moveWhy = a.moveWhy;
  const tomorrow = new Date();
  tomorrow.setHours(24, 0, 0, 0);
  s.rankExpiresAt = tomorrow.getTime();
  s.version++;
}

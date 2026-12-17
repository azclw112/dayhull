import { z } from "zod";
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
const ref = { id, revision: id };

export const proposal = z.strictObject({
  key: key.describe("Stable task key. Retry with identical data to get the same card."),
  previousRevision: id.optional().describe("For a new round after acknowledgement only."),
  goalVersion: count,
  title: line,
  question: prose,
  area: line.optional(),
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
  body: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("decide"),
      options: z
        .array(z.strictObject({ label: line, note: line.optional() }))
        .min(2)
        .max(5),
      recommend: z.number().int().min(1).max(5).optional(),
    }),
    z.strictObject({ type: z.literal("review"), draft: prose }),
    z.strictObject({ type: z.literal("provide") }),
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
  z.strictObject({ action: z.literal("ok") }),
  z.strictObject({ action: z.literal("change"), text: prose }),
  z.strictObject({ action: z.literal("provide"), text: prose }),
]);
export const human = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("goal"),
    goal: line,
    goalVersion: count,
    goalWhy: prose.optional(),
    target: line.optional(),
    reviewAt: timestamp.optional(),
  }),
  z.strictObject({
    op: z.literal("assign"),
    key,
    owner: slug,
    title: line,
    text: prose,
    area: line.optional(),
    goalVersion: count,
  }),
  z.strictObject({ op: z.literal("answer"), ...ref, answer: response }),
  z.strictObject({ op: z.literal("place"), ...ref, place }),
  z.strictObject({ op: z.literal("seen"), ...ref, seen: z.boolean() }),
  z.strictObject({ op: z.literal("read"), items: z.array(z.strictObject(ref)).max(500) }),
  z.strictObject({ op: z.literal("postpone"), ...ref, until: timestamp, exact: z.boolean() }),
  z.strictObject({ op: z.literal("pin"), ...ref, position: count.nullable() }),
  z.strictObject({ op: z.literal("drop"), ...ref, reason: prose.optional() }),
  z.strictObject({ op: z.literal("restore"), ...ref }),
  z.strictObject({ op: z.literal("note"), ...ref, text: prose }),
  z.strictObject({ op: z.literal("nudge"), ...ref }),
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
  answer?: z.infer<typeof response>;
  answeredAt?: number;
  receivedAt?: number;
  result?: string;
  finishedAt?: number;
};
export type Card = {
  id: number;
  owner: string;
  history: Round[];
  place: z.infer<typeof place>;
  placedAt?: number;
  seenAt?: number;
  snooze?: { until: number; exact: boolean };
  postponements?: number;
  landing?: { at: number; reason: string; exact: boolean };
  pin?: number;
  droppedAt?: number;
  dropReason?: string;
  nudgeAt?: number;
  notes?: { author: string; text: string; at: number; revision?: number }[];
  progress?: string;
  checkAt?: number;
  rank?: Rank;
};
type GoalContext = {
  goal: string;
  goalVersion: number;
  goalWhy?: string;
  target?: string;
  reviewAt?: number;
  goalStale?: boolean;
};
export type State = GoalContext & {
  version: number;
  moveId?: number;
  moveWhy?: string;
  rankExpiresAt?: number;
  briefs?: Brief[];
  cards: Card[];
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
  if (c && !latest(c).origin && JSON.stringify(latest(c).ask) === JSON.stringify(a)) return c;
  requireGoal(s, a.goalVersion);
  if (a.body.type === "decide")
    check((a.body.recommend ?? 1) <= a.body.options.length, "Unknown recommendation.");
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
    target.place = "queue";
    target.placedAt = now;
    target.landing = { at: now, reason: "Reply received", exact: false };
  } else delete target.landing;
  delete target.snooze;
  delete target.postponements;
  delete target.seenAt;
  delete target.rank;
  delete target.progress;
  delete target.checkAt;
  delete target.nudgeAt;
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
        first.ask.question === a.text,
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

function appendNote(c: Card, author: string, text: string, at: number) {
  const previous = c.notes?.at(-1);
  const revision = latest(c).revision;
  if (previous?.author === author && previous.text === text && previous.revision === revision) return false;
  (c.notes ??= []).push({ author, text, at, revision });
  if (author !== "You") delete c.seenAt;
  return true;
}
function mark(c: Card, seen: boolean, now: number) {
  if ((c.seenAt !== undefined) === seen) return false;
  if (seen) c.seenAt = now;
  else delete c.seenAt;
  return true;
}

export function act(s: State, raw: unknown) {
  const a = human.parse(raw);
  const now = Date.now();
  if (a.op === "assign") return assign(s, a, now);
  if (a.op === "goal") {
    check(s.goalVersion === a.goalVersion, "The goal changed. Reopen the editor.");
    check(a.reviewAt === undefined || a.reviewAt > now, "Choose a future review time.");
    if (
      !s.goalStale &&
      a.goal === s.goal &&
      a.goalWhy === s.goalWhy &&
      a.target === s.target &&
      a.reviewAt === s.reviewAt
    )
      return;
    s.goalVersion++;
    s.goal = a.goal;
    s.goalWhy = a.goalWhy;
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
  if (a.op === "restore") {
    check(state === "dropped");
    delete c.droppedAt;
    delete c.dropReason;
    if (status(c) === "waiting") delete c.seenAt;
    s.version++;
    return;
  }
  check(state !== "dropped" && (state !== "finished" || a.op === "seen"));
  switch (a.op) {
    case "drop":
      c.droppedAt = now;
      c.dropReason = a.reason;
      delete c.rank;
      clearMove(s, c);
      break;
    case "seen":
      if (!mark(c, a.seen, now)) return;
      break;
    case "note":
      if (!appendNote(c, "You", a.text, now)) return;
      break;
    case "nudge":
      check(state === "queued" || state === "received", "Nudge only work handed to an agent.");
      c.nudgeAt = now;
      break;
    case "place":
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
      else c.pin = a.position;
      break;
    case "postpone":
      check(state === "waiting");
      check(a.until > now, "Choose a future return time.");
      if (c.snooze?.until === a.until && c.snooze.exact === a.exact) return;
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
      r.answer = ans;
      r.goalAtAnswer = context(s);
      // Preserve the judgment that informed this decision across later goal edits.
      if (!s.goalStale && (c.rank || r.ask.goalVersion === s.goalVersion))
        r.alignedAtAnswer = c.rank?.aligned ?? r.ask.aligned;
      r.answeredAt = now;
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
      c.progress = u.progress;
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
      delete c.checkAt;
      delete c.nudgeAt;
      break;
  }
  s.version++;
  return c;
}

export function stack(s: State) {
  return {
    ...context(s),
    moveId: s.moveId,
    moveWhy: s.moveWhy,
    snapshot: s.version,
    cards: s.cards
      .filter((c) => status(c) === "waiting")
      .map((c) => ({
        id: c.id,
        place: c.place,
        pin: c.pin,
        snooze: c.snooze,
        ask: latest(c).ask,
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
  s.moveId = a.moveId;
  s.moveWhy = a.moveWhy;
  const tomorrow = new Date();
  tomorrow.setHours(24, 0, 0, 0);
  s.rankExpiresAt = tomorrow.getTime();
  s.version++;
}

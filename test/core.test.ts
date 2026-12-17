import { expect, test } from "bun:test";
import {
  act,
  ask,
  context,
  deliver,
  empty,
  latest,
  rank,
  stack,
  status,
  tick,
  type State,
} from "../src/core.ts";

const goal = { op: "goal", goal: "Complete ten pilot imports", goalVersion: 0 };
const request = {
  key: "pilot",
  goalVersion: 1,
  title: "Choose an import flow",
  question: "Which flow should I test?",
  why: "The next pilot starts with a spreadsheet.",
  ifWaits: "Testing slips a day.",
  effort: "2m",
  aligned: true,
  impact: "medium",
  body: { type: "decide", options: [{ label: "Guided" }, { label: "Manual" }] },
};
const ref = { id: 1, revision: 1 };
const answer = { ...ref, op: "answer", answer: { action: "choose", choice: 1 } } as const;
const ack = { ...ref, action: "ack" };
const finish = { ...ref, action: "finish", result: "Test checklist drafted." };
const follow = { ...request, previousRevision: 1, body: { type: "review", draft: "Guided import." } };

function board(n = 1) {
  const s = empty();
  act(s, goal);
  for (let i = 0; i < n; i++) ask(s, "Design", { ...request, key: i ? "other-" + i : request.key });
  return s;
}
function plan(s: State) {
  const { snapshot, cards } = stack(s);
  return {
    snapshot,
    moveId: 1,
    moveWhy: "Testing starts soon",
    ordered: cards.map(({ id }) => ({
      id,
      why: "Removes a blocker",
      tier: "today",
      impact: "high",
      aligned: true,
      verdict: "today",
      effort: "15m",
    })),
  };
}

test("identical asks retry safely, while conflicting keys and stale answers fail", () => {
  const s = board();
  const c = s.cards[0];
  const version = s.version;
  expect(ask(s, "Design", request)).toBe(c);
  expect(s.version).toBe(version);
  expect(() => ask(s, "Design", { ...request, title: "Another topic" })).toThrow();
  expect(ask(s, "Product", request).id).toBe(2);
  expect(() => act(s, { ...answer, answer: { action: "ok" } })).toThrow();
  expect(() => act(s, { ...answer, answer: { action: "choose", choice: 3 } })).toThrow();
  expect(() => ask(s, "Design", follow)).toThrow();
  act(s, answer);
  expect(status(c)).toBe("queued");
  expect(c.place).toBe("today");
  expect(() => act(s, answer)).toThrow();
  expect(() => deliver(s, "Product", ack)).toThrow();
  expect(() => deliver(s, "", ack)).toThrow();
  expect(() => deliver(s, "Design", finish)).toThrow();
  expect(() => ask(s, "Design", follow)).toThrow();
});

test("receipt, progress, notes, a new revision and a result are separate events", () => {
  const s = board();
  const c = s.cards[0];
  rank(s, plan(s));
  act(s, { ...ref, op: "place", place: "first" });
  act(s, { ...ref, op: "note", text: "Which method is faster?" });
  deliver(s, "Design", { ...ref, action: "note", text: "Guided." });
  expect(c.seenAt).toBeUndefined();
  expect(c.notes?.map((n) => n.author)).toEqual(["You", "Design"]);
  expect(status(c)).toBe("waiting");
  expect(() => act(s, { ...ref, op: "nudge" })).toThrow();
  act(s, answer);
  expect(s.moveId).toBeUndefined();
  act(s, { ...ref, op: "nudge" });
  const progress = { ...ref, action: "progress", progress: "Writing", checkAt: "2030-07-14T11:00:00+02:00" };
  expect(() => deliver(s, "Design", progress)).toThrow();
  deliver(s, "Design", ack);
  expect(status(c)).toBe("received");
  deliver(s, "Design", progress);
  expect(c.checkAt).toBe(Date.UTC(2030, 6, 14, 9));
  const version = s.version;
  deliver(s, "Design", ack);
  deliver(s, "Design", progress);
  expect(s.version).toBe(version);
  ask(s, "Design", follow);
  ask(s, "Design", follow);
  expect(s.version).toBe(version + 1);
  expect(c.history).toHaveLength(2);
  expect(c.history[0].answer).toEqual(answer.answer);
  expect(c.place).toBe("first");
  expect([c.seenAt, c.rank, c.progress, c.checkAt, c.nudgeAt].every((x) => x === undefined)).toBe(true);
  expect(() => act(s, answer)).toThrow();
  expect(() => deliver(s, "Design", ack)).toThrow();
  expect(() => deliver(s, "Design", finish)).toThrow();
  act(s, { ...answer, revision: 2, answer: { action: "ok" } });
  deliver(s, "Design", { ...ack, revision: 2 });
  deliver(s, "Design", { ...finish, revision: 2 });
  const done = s.version;
  deliver(s, "Design", { ...finish, revision: 2 });
  expect(s.version).toBe(done);
  expect(status(c)).toBe("finished");
  expect(() => deliver(s, "Design", { ...finish, revision: 2, result: "Different" })).toThrow();
});

test("goal content, expiry and reconfirmation invalidate judgments without rewriting history", () => {
  const s = board();
  const reviewAt = Date.now() + 60_000;
  const details = { ...goal, goalVersion: 1, target: "Ten teams", goalWhy: "Learn faster", reviewAt };
  rank(s, plan(s));
  act(s, details);
  expect(s.cards[0].rank).toBeUndefined();
  expect(() => ask(s, "Product", request)).toThrow();
  expect(context(s)).toMatchObject({ goalVersion: 2, target: details.target, goalWhy: details.goalWhy });
  rank(s, plan(s));
  expect(context(s)).not.toHaveProperty("moveWhy");
  expect(tick(s, reviewAt)).toBe(true);
  expect(tick(s, reviewAt + 1)).toBe(false);
  expect(context(s)).toMatchObject({ goal: "", goalStale: true, goalVersion: 3 });
  expect(context(s).target).toBeUndefined();
  expect(s.cards[0].rank).toBeUndefined();
  expect(s.moveId).toBeUndefined();
  expect(() => rank(s, plan(s))).toThrow();
  expect(ask(s, "Product", { ...request, goalVersion: 3 }).history[0].goalAtAsk).toBe("");
  act(s, { ...goal, goalVersion: 3 });
  expect(s.goalVersion).toBe(4);
  expect(() => act(s, details)).toThrow();
  rank(s, plan(s));
  act(s, { ...goal, goalVersion: 4, goal: "Get feedback from two teams" });
  act(s, answer);
  const r = latest(s.cards[0]);
  expect(r.goalAtAsk).toBe(goal.goal);
  expect(r.goalAtAnswer?.goalVersion).toBe(5);
  expect(r.goalAtAnswer?.goal).toBe(s.goal);
});

test("planner must cover the exact snapshot and cannot erase manual choices", () => {
  const s = board(4);
  const p = plan(s);
  for (const ordered of [
    p.ordered.slice(1),
    [...p.ordered, p.ordered[0]],
    [p.ordered[0], ...p.ordered.slice(0, 3)],
    p.ordered.map((r) => ({ ...r, tier: "now" })),
  ])
    expect(() => rank(s, { ...p, ordered })).toThrow();
  expect(() => rank(s, { ...p, moveId: 9 })).toThrow();
  expect(s.version).toBe(p.snapshot);
  for (const id of [1, 2]) act(s, { ...ref, id, op: "place", place: "first" });
  act(s, { ...ref, op: "pin", position: 0 });
  expect(() => rank(s, p)).toThrow();
  rank(s, plan(s));
  expect(s.cards[0].rank?.effort).toBe("15m");
  tick(s, s.rankExpiresAt!);
  expect(s.cards[0].rank).toBeUndefined();
  expect(s.moveId).toBeUndefined();
  expect(s.cards[0].pin).toBe(0);
  expect(s.cards.filter((c) => c.place === "first")).toHaveLength(2);
});

test("read receipts check revisions, exact and flexible reminders land once", () => {
  const s = board(2);
  const c = s.cards[0];
  expect(() => act(s, { op: "read", items: [ref, { id: 2, revision: 9 }] })).toThrow();
  expect(c.seenAt).toBeUndefined();
  const read = { op: "read", items: [ref, { ...ref, id: 2 }] };
  act(s, read);
  const version = s.version;
  act(s, read);
  expect(s.version).toBe(version);
  act(s, { ...ref, op: "seen", seen: false });
  expect(c.seenAt).toBeUndefined();
  const until = Date.now() + 90_000;
  for (const id of [1, 2]) act(s, { ...ref, id, op: "postpone", until, exact: id === 1 });
  expect(() => rank(s, plan(s))).toThrow();
  expect(tick(s, until - 1)).toBe(false);
  expect(tick(s, until)).toBe(true);
  expect(c.place).toBe("queue");
  expect(c.landing).toEqual({ at: until, exact: true, reason: "Reminder" });
  expect(s.cards[1].landing?.exact).toBe(false);
  expect(c.seenAt).toBeUndefined();
  expect(tick(s, until + 1)).toBe(false);
  act(s, { ...ref, op: "postpone", until, exact: false });
  act(s, { ...ref, op: "place", place: "today" });
  expect(c.snooze).toBeUndefined();
  expect(c.landing).toBeUndefined();
  expect(tick(s, until + 1)).toBe(false);
});

test("a reply resurfaces a card set aside while an agent had it", () => {
  const s = board();
  act(s, answer);
  act(s, { ...ref, op: "place", place: "later" });
  deliver(s, "Design", ack);
  const c = ask(s, "Design", follow);
  expect(c.place).toBe("queue");
  expect(c.landing?.reason).toBe("Reply received");
  expect(c.seenAt).toBeUndefined();
});

test("dropping and restoring do not invent, discard or acknowledge answers", () => {
  const s = board();
  const c = s.cards[0];
  for (const phase of ["waiting", "queued", "received"]) {
    if (phase === "queued") act(s, answer);
    if (phase === "received") deliver(s, "Design", ack);
    act(s, { ...ref, op: "drop", reason: "Superseded" });
    expect(status(c)).toBe("dropped");
    expect(c.dropReason).toBe("Superseded");
    expect(() => deliver(s, "Design", ack)).toThrow();
    expect(() => act(s, answer)).toThrow();
    act(s, { ...ref, op: "restore" });
    expect(status(c)).toBe(phase);
    expect(latest(c).result).toBeUndefined();
  }
});

test("an assignment is a queued instruction and can be followed by a question", () => {
  const s = board(0);
  const task = {
    op: "assign",
    key: "pilot",
    title: "Run a pilot",
    text: "Draft the checklist.",
    owner: "Design",
    area: "Activation",
    goalVersion: 1,
  };
  act(s, task);
  act(s, task);
  expect(() => act(s, { ...task, text: "Different work" })).toThrow();
  const c = s.cards[0];
  expect(status(c)).toBe("queued");
  expect(c.place).toBe("today");
  expect(latest(c)).toMatchObject({ origin: "assignment", answer: { action: "provide", text: task.text } });
  deliver(s, "Design", ack);
  ask(s, "Design", follow);
  act(s, task);
  expect(c.history).toHaveLength(2);
  expect(s.cards).toHaveLength(1);
  expect(status(c)).toBe("waiting");
});

test("unknown, oversized and inconsistent input fails before any data changes", () => {
  const s = board(0);
  for (const fields of [
    { owner: "Design" },
    { evidence: Array(9).fill({ source: "Test", finding: "None" }) },
    { answerBy: "2030-01-02T03:04:05" },
    { due: "2025-02-29T04:05:06Z" },
    { changed: "First round" },
    { body: { ...request.body, recommend: 3 } },
  ])
    expect(() => ask(s, "Design", { ...request, ...fields })).toThrow();
  expect(() => ask(s, "You", request)).toThrow();
  expect(() => act(s, { ...goal, goalVersion: 1, reviewAt: 1 })).toThrow();
  expect(s.cards).toHaveLength(0);
});

test("a move must be actionable and answers retain the judgment made at the time", () => {
  const s = board(2);
  const c = s.cards[0];
  const p = plan(s);
  expect(() =>
    rank(s, { ...p, ordered: p.ordered.map((r) => ({ ...r, blockedBy: "Missing input" })) }),
  ).toThrow();
  act(s, { ...ref, op: "place", place: "later" });
  expect(() => rank(s, plan(s))).toThrow();
  act(s, { ...ref, op: "place", place: "queue" });
  rank(s, { ...plan(s), ordered: p.ordered.map((r) => ({ ...r, aligned: false })) });
  act(s, answer);
  act(s, { ...goal, goalVersion: 1, goal: "Gather feedback" });
  act(s, { ...answer, id: 2 });
  expect(latest(c).alignedAtAnswer).toBe(false);
  expect(latest(s.cards[1]).alignedAtAnswer).toBeUndefined();
  deliver(s, "Design", ack);
  deliver(s, "Design", finish);
  expect(c.seenAt).toBeUndefined();
  act(s, { op: "read", items: [ref] });
  expect(c.seenAt).toBeDefined();
  act(s, { op: "seen", ...ref, seen: false });
  expect(c.seenAt).toBeUndefined();
});

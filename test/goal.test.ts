import { expect, test } from "bun:test";
import { act, ask, context, empty, latest, rank, stack, tick } from "../src/core.ts";
import { facts } from "../src/engine/index.ts";

const goal = {
  op: "goal",
  goal: "Help ten teams complete their first import.",
  goalVersion: 0,
  goalWhy: "A complete first file makes the pilot useful.",
  target: "Ten teams",
  goalFocus: "Test the new file picker with two pilot teams.",
};

const request = {
  goalVersion: 1,
  key: "picker",
  title: "Choose a test file",
  question: "Which example should we try?",
  why: "Two teams are ready.",
  ifWaits: "Testing moves back.",
  effort: "2m",
  aligned: true,
  impact: "high",
  body: { type: "provide" },
};

test("a focus-only change invalidates old judgments while retaining human picks", () => {
  const s = empty();
  act(s, { ...goal, goalFocus: " " + goal.goalFocus + " " });
  const c = ask(s, "Testing", request);
  act(s, { op: "place", id: c.id, revision: 1, place: "first" });
  const proposal = {
    snapshot: stack(s).snapshot,
    moveId: c.id,
    moveWhy: request.why,
    ordered: [{ id: c.id, tier: "today", why: request.why, aligned: true, impact: "high" }],
  };
  rank(s, proposal);
  expect(context(s).goalFocus).toBe(goal.goalFocus);
  expect(stack(s).goalFocus).toBe(goal.goalFocus);
  const before = structuredClone(s);
  act(s, { ...goal, goalVersion: 1 });
  expect(s).toEqual(before);
  const revision = { ...goal, goalVersion: 1, goalFocus: "Repair the importer for large files." };
  act(s, revision);
  expect(context(s)).toMatchObject({ goal: goal.goal, goalFocus: revision.goalFocus, goalVersion: 2 });
  expect(stack(s).goalFocus).toBe(revision.goalFocus);
  expect(s.moveId).toBeUndefined();
  expect(s.rankExpiresAt).toBeUndefined();
  expect(c.rank).toBeUndefined();
  expect(c.place).toBe("first");
  expect(facts(c, s, Date.now()).valid).toBeFalse();
  expect(() => rank(s, { ...proposal, snapshot: before.version })).toThrow("Stale snapshot");
  expect(() => ask(s, "Testing", { ...request, key: "next" })).toThrow("current goal");
  expect(() => act(s, revision)).toThrow("goal changed");
});

test("review pauses focus for workers and planners until confirmed, with no automatic next date", () => {
  const s = empty(),
    reviewAt = Date.now() + 60_000;
  act(s, { ...goal, reviewAt });
  expect(tick(s, reviewAt)).toBeTrue();
  expect(tick(s, reviewAt + 1)).toBeFalse();
  expect(context(s).goalFocus).toBeUndefined();
  expect(stack(s).goalFocus).toBeUndefined();
  expect(s.goalFocus).toBe(goal.goalFocus);
  act(s, { ...goal, goalVersion: s.goalVersion });
  expect(s.reviewAt).toBeUndefined();
  expect(context(s)).toMatchObject({ goalFocus: goal.goalFocus, goalVersion: 3 });
  const c = ask(s, "Testing", { ...request, goalVersion: s.goalVersion });
  act(s, {
    op: "answer",
    id: c.id,
    revision: 1,
    answer: { action: "provide", text: "Try the smaller file." },
  });
  act(s, { ...goal, goalVersion: s.goalVersion, goalFocus: undefined });
  expect(s.goalVersion).toBe(4);
  expect(context(s).goalFocus).toBeUndefined();
  expect(stack(s).goalFocus).toBeUndefined();
  expect(latest(c).goalAtAnswer?.goalFocus).toBe(goal.goalFocus);
});

test("focus is optional bounded human text and malformed commands leave the board untouched", () => {
  const s = empty();
  for (const goalFocus of ["   ", "a".repeat(161), null, { text: "Unauthorized override" }]) {
    expect(() => act(s, { ...goal, goalFocus })).toThrow();
    expect(s).toEqual(empty());
  }
  act(s, { ...goal, goalFocus: "a".repeat(160) });
  expect(s.goalFocus?.length).toBe(160);
  const previous = structuredClone(s);
  expect(() => act(s, { ...goal, goalVersion: 1, reviewAt: 1 })).toThrow("future review");
  expect(s).toEqual(previous);
});

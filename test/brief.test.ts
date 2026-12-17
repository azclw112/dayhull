import { expect, test } from "bun:test";
import { addBrief, briefInput, localDate } from "../src/brief.ts";
import { act, ask, deliver, empty, latest, tick } from "../src/core.ts";

const now = new Date(2028, 1, 29, 0, 5).getTime();
const goal = { op: "goal", goal: "Complete five pilot imports", goalVersion: 0 };
const brief = {
  date: "2028-02-29",
  goalVersion: 1,
  lead: "Two teams are waiting on a sample file.",
  slots: [{ start: "09:15", end: "09:30", what: "Review the sample file" }],
  sections: [{ title: "Next step", text: "Confirm the format before the pilot call." }],
};

test("a daily brief keeps the goal and first timestamp, including across retries and goal changes", () => {
  const s = empty();
  act(s, goal);
  const first = addBrief(s, brief, now);
  expect(first).toMatchObject({ ...brief, goal: goal.goal, at: now });
  expect(s.version).toBe(2);
  expect(addBrief(s, { ...brief, lead: " " + brief.lead }, now + 1)).toBe(first);
  expect(() => addBrief(s, { ...brief, lead: "Something changed" })).toThrow("already saved");
  expect(s.version).toBe(2);
  act(s, { ...goal, goal: "Interview pilot teams", goalVersion: 1 });
  expect(addBrief(s, brief)).toBe(first);
  const second = addBrief(s, { ...brief, goalVersion: 2, date: "2028-03-01", slots: undefined });
  expect(s.briefs).toEqual([first, second]);
  expect(s.briefs?.map((b) => b.goal)).toEqual([goal.goal, "Interview pilot teams"]);
  expect(s.version).toBe(4);
  expect(s.cards).toHaveLength(0);
});

test("briefs need an active goal and current version before appending", () => {
  const s = empty();
  expect(() => addBrief(s, { ...brief, goalVersion: 0 }, now)).toThrow("Confirm");
  act(s, goal);
  expect(() => addBrief(s, { ...brief, goalVersion: 2 }, now)).toThrow("goal changed");
  s.reviewAt = now;
  expect(() => addBrief(s, brief, now)).toThrow("Confirm");
  tick(s, now);
  expect(() => addBrief(s, { ...brief, goalVersion: s.goalVersion }, now)).toThrow("Confirm");
  expect(s.briefs).toBeUndefined();
});

test("dates and schedule times are local calendar values", () => {
  expect(localDate(now)).toBe("2028-02-29");
  expect(localDate(new Date(2028, 1, 29, 23, 55).getTime())).toBe("2028-02-29");
  for (const date of ["2029-02-29", "2028-02-30", "2028-2-29", "2028-04-31", "2028-02-29T00:00:00Z"])
    expect(briefInput.safeParse({ ...brief, date }).success).toBe(false);
  for (const time of [
    { start: "24:00" },
    { start: "00:60" },
    { start: "9:00" },
    { start: "12:00", end: "11:45" },
  ])
    expect(briefInput.safeParse({ ...brief, slots: [{ ...time, what: "Check in" }] }).success).toBe(false);
  expect(briefInput.safeParse({ ...brief, slots: [{ start: "23:59", what: "Check in" }] }).success).toBe(
    true,
  );
});

test("briefs only accept bounded plain text and known fields", () => {
  for (const change of [
    { lead: " " },
    { lead: "a".repeat(281) },
    { lead: "See https://example.org" },
    { attachments: [] },
    { sections: [] },
    { sections: Array(9).fill(brief.sections[0]) },
    { sections: [{ ...brief.sections[0], text: "a".repeat(4001) }] },
    { sections: [{ ...brief.sections[0], href: "external" }] },
    { slots: Array(25).fill(brief.slots[0]) },
  ])
    expect(briefInput.safeParse({ ...brief, ...change }).success).toBe(false);
});

test("postponement count belongs to a question and resets for the next round", () => {
  const s = empty();
  act(s, goal);
  const input = {
    key: "sample",
    goalVersion: 1,
    title: "Sample file",
    question: "Which format?",
    why: "Two teams can test an import.",
    ifWaits: "Testing slips a day.",
    effort: "2m",
    impact: "medium",
    aligned: true,
    body: { type: "provide" },
  };
  const c = ask(s, "support", input);
  const ref = { id: c.id, revision: latest(c).revision };
  const postpone = { ...ref, op: "postpone", until: Date.now() + 60_000, exact: false };
  act(s, postpone);
  act(s, postpone);
  expect(c.postponements).toBe(1);
  tick(s, postpone.until);
  act(s, { ...postpone, until: postpone.until + 60_000, exact: true });
  expect(c.postponements).toBe(2);
  act(s, { ...ref, op: "place", place: "today" });
  act(s, { ...ref, op: "answer", answer: { action: "provide", text: "CSV" } });
  deliver(s, "support", { ...ref, action: "ack" });
  expect(c.postponements).toBe(2);
  ask(s, "support", { ...input, previousRevision: 1, question: "Which columns?" });
  expect(c.postponements).toBeUndefined();
});

import { expect, test } from "bun:test";
import { act, ask, deliver, empty, latest } from "../src/core.ts";
import { slips } from "../src/engine/index.ts";
import { inboxOf } from "../src/notifications.ts";
import { byOwner, dayStart, historyCounts, needsPush, schedule, search } from "../src/ui/team/work.ts";
const DAY = 86400000;
const ref = { id: 1, revision: 1 };
function board() {
  const s = empty();
  act(s, { op: "goal", goal: "Test the new import", goalVersion: 0 });
  act(s, {
    op: "assign",
    owner: "Design",
    goalVersion: 1,
    key: "request",
    title: "Test a file",
    text: "Try the new import.",
    area: "Product",
  });
  return s;
}

test("a human follow-up moves the next check without hiding an earlier deadline", () => {
  const s = board(),
    c = s.cards[0],
    now = Date.now();
  deliver(s, c.owner, { ...ref, action: "ack" });
  const checkAt = now - 10000;
  deliver(s, c.owner, {
    ...ref,
    action: "progress",
    progress: "Trying it now.",
    checkAt: new Date(checkAt).toISOString(),
  });
  expect(needsPush(s, s.cards, now).get(c.id)).toBe("Missed check-in");
  const at = now + 7 * DAY;
  act(s, { op: "followUp", ...ref, at });
  expect(c.checkAt).toBe(checkAt);
  expect(needsPush(s, s.cards, now).size).toBe(0);
  expect(slips(s, now)).toHaveLength(0);
  expect(schedule(s.cards).map((t) => [t.label, t.at])).toEqual([["Follow-up", at]]);
  const rows = inboxOf(s, at, { alerts: slips(s, at) });
  expect(rows.fresh.some((e) => e.headline === "Follow up with Design")).toBe(true);
  latest(c).ask.due = new Date(now + DAY).toISOString();
  expect(needsPush(s, s.cards, now + 2 * DAY).get(c.id)).toBe("Deadline passed");
  expect(schedule(s.cards).map((t) => t.label)).toEqual(["Due", "Follow-up"]);
  act(s, { ...ref, op: "nudge" });
  expect(c.followUpAt).toBeUndefined();
  expect(schedule(s.cards)[0].label).toBe("Check-in");
});

test("pickup and progress trends use actual rounds and skip unavailable history", () => {
  const s = board(),
    c = s.cards[0],
    now = Date.now();
  expect(historyCounts(s.cards, now)).toBeUndefined();
  const r = latest(c);
  r.answeredAt = r.askedAt = now - 10 * DAY;
  expect(needsPush(s, s.cards, now).get(1)).toBe("No pickup in 24 hours");
  deliver(s, c.owner, { ...ref, action: "ack" });
  r.receivedAt = now - 4 * DAY;
  const counts = historyCounts(s.cards, now)!;
  expect(counts[0]).toEqual({ queued: 1, received: 0 });
  expect(counts.at(-1)).toEqual({ queued: 0, received: 1 });
  ask(s, c.owner, { ...r.ask, previousRevision: 1 });
  expect(historyCounts(s.cards, Date.now())!.at(-1)).toEqual({ queued: 0, received: 0 });
  expect(needsPush(s, s.cards, now + 30 * DAY).size).toBe(0);
});

test("push flags clear on updates and closed work disappears from future schedules", () => {
  const s = board(),
    c = s.cards[0];
  deliver(s, c.owner, { ...ref, action: "ack" });
  latest(c).receivedAt = Date.now() - 9 * DAY;
  expect(needsPush(s, s.cards, Date.now()).get(c.id)).toBe("No update in a week");
  deliver(s, c.owner, { ...ref, action: "note", text: "Testing the file." });
  expect(needsPush(s, s.cards, Date.now()).size).toBe(0);
  act(s, { ...ref, op: "followUp", at: Date.now() + 100000 });
  deliver(s, c.owner, { ...ref, action: "finish", result: "Tested." });
  expect(schedule(s.cards)).toHaveLength(0);
});

test("search, area selection and grouping preserve card identity", () => {
  const s = board();
  act(s, {
    op: "assign",
    goalVersion: 1,
    owner: "Data",
    key: "metrics",
    text: "Check totals.",
    title: "Count imports",
    area: "Analytics",
  });
  expect(search(s.cards, " DeSiGn ", "Product")).toEqual([s.cards[0]]);
  expect(search(s.cards, "#2", "Product")).toHaveLength(0);
  expect(search(s.cards, "#2", "Analytics")).toEqual([s.cards[1]]);
  act(s, { op: "file", ...ref, filing: { area: "New area", stream: "New stream" } });
  expect(search(s.cards, "new stream", "New area")).toEqual([s.cards[0]]);
  expect(search(s.cards, "", "Product")).toHaveLength(0);
  expect(byOwner(s.cards).map(([name]) => name)).toEqual(["Design", "Data"]);
});

test("the week advances by calendar day and Later keeps both answer and return times", () => {
  expect(dayStart(+new Date(2030, 2, 30, 17), 2)).toBe(+new Date(2030, 3, 1));
  const s = board(),
    c = s.cards[0];
  deliver(s, c.owner, { ...ref, action: "ack" });
  const now = Date.now();
  ask(s, c.owner, { ...latest(c).ask, previousRevision: 1, answerBy: new Date(now + DAY).toISOString() });
  act(s, { op: "postpone", id: 1, revision: 2, exact: true, until: now + 2 * DAY });
  expect(schedule(s.cards).map((t) => t.label)).toEqual(["Answer by", "Reminder"]);
});

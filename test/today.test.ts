import { test, expect } from "bun:test";
import { act, ask, deliver, empty, latest, type Ask } from "../src/core.ts";
import { facets } from "../src/filing.ts";
import { asScope, flip, scopeView, sorted } from "../src/ui/today/scope.ts";
import { localDate } from "../src/brief.ts";
import {
  briefGaps,
  dayEnd,
  localTime,
  openings,
  placeOnto,
  sweepDate,
  timingWarning,
  todayPlan,
  unresolved,
} from "../src/ui/today/plan.ts";

const t = new Date(2031, 3, 7, 10).getTime();
const at = (minutes: number) => t + minutes * 60_000;
const opening = (a: number, b: number) => ({ start: at(a), end: at(b) });
function board() {
  const s = empty();
  act(s, { op: "goal", goalVersion: 0, goal: "Complete the pilot." });
  function item(owner: string, area: string, effort: Ask["effort"], aligned = true) {
    const key = "pilot-" + (s.cards.length + 1);
    return ask(s, owner, {
      key,
      goalVersion: 1,
      title: "Choose " + key,
      question: "Which approach?",
      area,
      effort,
      stream: "Imports",
      why: "A pilot is waiting.",
      ifWaits: "Testing moves back.",
      impact: "medium",
      aligned,
      body: { type: "decide", options: [{ label: "Keep" }, { label: "Change" }] },
    });
  }
  const a = item("Engineering", "Product", "deep"),
    b = item("Design", "Product", "15m"),
    c = item("Design", "Growth", "2m", false);
  return { s, a, b, c };
}

test("uninterrupted openings fit short cards in early gaps without changing the saved order", () => {
  const { s, a, b, c } = board();
  const prior = structuredClone(s);
  const plan = todayPlan(s, s.cards, t, 45, [opening(0, 5), opening(12, 31), opening(60, 110)]);
  expect(plan.now).toBe(c);
  expect(plan.next).toEqual([b, a]);
  expect(plan.slots.get(a.id)).toEqual(opening(60, 105));
  expect(plan.used).toBe(62);
  expect(plan.free).toBe(74);
  expect(plan.ledger).toEqual([a.id, b.id, c.id]);
  expect(s).toEqual(prior);
});

test("future openings, overlap, no fit, late slots and an active timer", () => {
  const { s, a, b, c } = board();
  latest(b).ask.due = new Date(at(15)).toISOString();
  const plan = todayPlan(s, s.cards, t, 45, [
    opening(-20, -5),
    opening(5, 20),
    opening(13, 25),
    opening(30, 60),
  ]);
  expect(plan.now).toBeNull();
  expect(plan.free).toBe(50);
  expect(plan.below).toEqual([a]);
  expect(plan.justIn).toContain(b);
  expect(plan.slots.get(b.id)).toEqual(opening(5, 20));
  expect(timingWarning(plan, b, t)).toContain("after the deadline");
  latest(c).askedAt = t;
  const active = todayPlan(s, s.cards, t, 45, [], { id: a.id, start: t, end: at(20) });
  expect(active.now).toBe(a);
  expect(active.timed).toBeFalse();
  expect(active.held).toContain(c);
});

test("openings and weekly review use local dates, exact minutes and Friday afternoons", () => {
  expect(openings([opening(15, 35), opening(-5, 15), opening(34, 40)], t)).toEqual([opening(0, 40)]);
  expect(openings([opening(0, 3000)], t)).toEqual([{ start: t, end: dayEnd(t) }]);
  expect(localTime(t, "10:45")).toBe(at(45));
  expect(localTime(t, "24:30")).toBeNaN();
  const fri = new Date(2031, 3, 11, 14);
  expect(sweepDate(+fri)).toBe(+fri);
  expect(sweepDate(+fri - 1)).toBe(+new Date(2031, 3, 4, 14));
});

test("pinning in a filtered view targets the full order, ignores blocked or hidden rows", () => {
  const { s, a, b, c } = board();
  c.pin = 2;
  const plan = todayPlan(s, [b, c], t, 45);
  expect(plan.now).toBe(b);
  expect(placeOnto(plan, c.id, b.id)).toBe(1);
  expect(placeOnto(plan, c.id, a.id)).toBeNull();
  expect(placeOnto(plan, c.id, c.id)).toBeNull();
  expect(unresolved(s, [1, 2, 3])).toEqual([a, b, c]);
  a.seenAt = t;
  b.place = "later";
  expect(unresolved(s, [1, 2, 3])).toEqual([c]);
});

test("filing survives a new round, restores original facets and rejects stale revisions", () => {
  const { s, a } = board();
  const original = structuredClone(latest(a).ask);
  const command = {
    op: "file",
    id: a.id,
    revision: 1,
    filing: { area: "Support", stream: "Training", matter: "Intake" },
  };
  act(s, command);
  expect(facets(a)).toEqual(command.filing);
  expect(latest(a).ask).toEqual(original);
  expect(scopeView(s, t, {}, "intake").active).toEqual([a]);
  expect(() => act(s, { ...command, filing: { area: "" } })).toThrow();
  act(s, { op: "answer", id: a.id, revision: 1, answer: { action: "choose", choice: 1 } });
  deliver(s, a.owner, { id: a.id, revision: 1, action: "ack" });
  ask(s, a.owner, { ...original, previousRevision: 1, area: "Research", changed: "Revised choice." });
  expect(facets(a)).toEqual(command.filing);
  expect(() => act(s, command)).toThrow();
  act(s, { ...command, revision: 2, filing: null });
  expect(facets(a).area).toBe("Research");
});

test("scope filters intersect dimensions, combine flags, and search through history", () => {
  const { s, a, b, c } = board();
  a.seenAt = t;
  const scope = { area: ["Product"], owner: ["Design"] };
  const view = scopeView(s, t, scope);
  expect(view.active).toEqual([b]);
  expect(view.counts.area.get("Growth")).toBe(1);
  expect(view.counts.owner.get("Engineering")).toBe(1);
  expect(view.counts.flags.get("Moves the goal")).toBe(1);
  expect(scopeView(s, t, flip(scope, "owner", "Engineering")).active).toEqual([a, b]);
  expect(scopeView(s, t, { flags: ["Unread", "Moves the goal"] }).active).toEqual([b]);
  expect(sorted(s, [a, b, c], t, "Shortest")).toEqual([c, b, a]);
  expect(asScope({ owner: "bad", action: [1, null, "Email"] })).toEqual({ action: ["Email"] });
  act(s, { op: "drop", id: c.id, revision: 1, reason: "Already addressed" });
  expect(scopeView(s, t, {}, "addressed").past).toEqual([c]);
  expect(scopeView(s, t, {}, "#2").active).toEqual([b]);
});

test("brief gaps skip missing end times and combine overlaps", () => {
  const { s } = board();
  s.briefs = [
    {
      at: t,
      date: localDate(t),
      goal: s.goal,
      goalVersion: 1,
      lead: "Pilot day.",
      sections: [{ title: "Plan", text: "Test." }],
      slots: [
        { start: "08:00", end: "09:00", what: "Start" },
        { start: "09:15", end: "10:30", what: "Pilot" },
        { start: "10:15", end: "10:20", what: "Sync" },
        { start: "11:00", what: "Open-ended" },
        { start: "12:00", end: "12:30", what: "Summary" },
      ],
    },
  ];
  expect(briefGaps(s, t)).toEqual([{ start: "10:30", end: "11:00" }]);
  expect(briefGaps(s, dayEnd(t))).toEqual([]);
});

test("side quests stay searchable but leave counts, grouped rows and Focus until evening", () => {
  const { s, a, b, c } = board();
  s.eveningHour = 20;
  s.sideAreas = ["Growth"];
  const view = scopeView(s, t, {});
  expect(view.total).toBe(2);
  expect(view.counts.area.has("Growth")).toBeFalse();
  expect(scopeView(s, t, { area: ["Growth"] }).open).toBe(0);
  expect(scopeView(s, t, {}, "#3").active).toEqual([c]);
  expect(sorted(s, s.cards, t, "Shortest")).toEqual([b, a]);
  expect(todayPlan(s, s.cards, t, 60).ledger).toEqual([a.id, b.id]);
  expect(todayPlan(s, s.cards, t, 60, [opening(0, 60)]).quick).toEqual([b]);
  expect(todayPlan(s, s.cards, t, 60, undefined, { id: c.id, start: t - 1000, end: at(10) }).now).toBe(c);
  const evening = at(600);
  expect(sorted(s, s.cards, evening, "Shortest")).toEqual([c, b, a]);
  expect(scopeView(s, evening, {}).counts.area.get("Growth")).toBe(1);
  expect(todayPlan(s, s.cards, evening, 60).ledger).toContain(c.id);
  c.missBy = localDate(t);
  c.place = "later";
  expect(scopeView(s, t, {}).counts.area.get("Growth")).toBe(1);
  expect(sorted(s, s.cards, t, "Shortest")).toEqual([c, b, a]);
  expect(todayPlan(s, s.cards, t, 60).ledger).not.toContain(c.id);
});

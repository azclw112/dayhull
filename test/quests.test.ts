import { visibleToday } from "../src/engine/day.ts";
import { expect, test } from "bun:test";
import { act, ask, context, deliver, empty, latest, rank, stack, tick, type State } from "../src/core.ts";
import {
  awayFromDay,
  dontMiss,
  eveningStarts,
  isEvening,
  isQuickWin,
  isSide,
  localDate,
  sideQuests,
} from "../src/quests.ts";

const noon = new Date(2028, 2, 8, 12).getTime();
const ref = { id: 1, revision: 1 };
const question = {
  key: "photos",
  title: "Pick the cover",
  question: "Which collection?",
  area: "Photography",
  why: "The front page can move ahead.",
  ifWaits: "We lose the printing slot. There's another next week.",
  goalVersion: 1,
  aligned: true,
  impact: "medium",
  effort: "15m",
  body: { type: "provide" },
};

function board(extra = {}) {
  const s = empty();
  act(s, { op: "goal", goal: "Make the spring issue", goalVersion: 0 });
  const c = ask(s, "Editor", { ...question, ...extra });
  return { s, c };
}

function plan(s: State) {
  rank(s, {
    snapshot: s.version,
    moveId: 1,
    ordered: [{ id: 1, why: "Printing follows", tier: "today", aligned: true, impact: "high" }],
  });
  s.rankExpiresAt = noon + 1000;
}

test("evening follows the local clock through midnight and resets at 06:00", () => {
  const at = (h: number, m = 0) => new Date(2028, 2, 12, h, m).getTime();
  expect(isEvening(at(5, 59))).toBe(true);
  expect(eveningStarts(at(2))).toBe(at(2));
  expect(isEvening(at(6))).toBe(false);
  expect(isEvening(at(18, 59))).toBe(false);
  expect(isEvening(at(19))).toBe(true);
  expect(eveningStarts(at(6), 15)).toBe(at(15));
  expect(eveningStarts(at(18, 30), 23)).toBe(at(23));
  expect(eveningStarts(at(22))).toBe(at(22));
});

test("evening settings are partial, normalized, bounded and safe to retry", () => {
  const { s } = board();
  const change = { op: "evening", hour: 21, areas: [" Photos ", "photos"], matters: ["Extras"] };
  act(s, change);
  const version = s.version;
  act(s, change);
  expect(s.version).toBe(version);
  act(s, { op: "evening", hour: 17 });
  expect(s.sideAreas).toEqual(["Photos"]);
  expect(s.sideMatters).toEqual(["Extras"]);
  act(s, { op: "evening", hour: 17, areas: [] });
  expect(s.sideAreas).toEqual([]);
  expect(s.sideMatters).toEqual(["Extras"]);
  for (const hour of [14, 19.5, 24]) expect(() => act(s, { ...change, hour })).toThrow();
  for (const matters of [[" "], ["x".repeat(281)], Array.from({ length: 51 }, (_, i) => String(i))])
    expect(() => act(s, { ...change, matters })).toThrow();
  expect(s.eveningHour).toBe(17);
});

test("specific personal choices precede planner alignment and area rules", () => {
  const { s, c } = board();
  expect(isSide(s, c)).toBe(false);
  act(s, { op: "evening", hour: 20, areas: ["photography", "Unrelated"], matters: ["Collage"] });
  expect(isSide(s, c)).toBe(true);
  plan(s);
  expect(isSide(s, c)).toBe(false);
  act(s, { op: "file", ...ref, filing: { area: "Print", matter: "COLLAGE" } });
  expect(isSide(s, c)).toBe(true);
  act(s, { op: "side", ...ref, side: "main" });
  expect(isSide(s, c)).toBe(false);
  act(s, { op: "file", ...ref, filing: null });
  act(s, { op: "side", ...ref, side: "side" });
  expect(isSide(s, c)).toBe(true);
  expect(awayFromDay(s, c, noon)).toBe(false); // Live main quest
  act(s, { op: "side", ...ref, side: null });
  expect(isSide(s, c)).toBe(false);
  expect(awayFromDay(s, c, noon + 1000)).toBe(true);
  expect(sideQuests(s, noon + 1000)).toEqual([c]);
  tick(s, noon + 1000);
  expect(isSide(s, c)).toBe(true);
  expect(latest(c).ask.area).toBe("Photography");
});

test("side quests preserve manual placement, urgency and Later order", () => {
  const { s, c } = board();
  act(s, { op: "evening", hour: 21, areas: ["Photography"] });
  const urgent = ask(s, "Editor", { ...question, key: "urgent", highStakes: true });
  const extra = ask(s, "Editor", { ...question, key: "extra" });
  expect(awayFromDay(s, c, noon)).toBe(true);
  expect(awayFromDay(s, c, new Date(2028, 2, 8, 21).getTime())).toBe(false);
  expect(awayFromDay(s, urgent, noon)).toBe(false);
  act(s, { op: "pin", ...ref, position: 0 });
  expect(awayFromDay(s, c, noon)).toBe(false);
  for (const place of ["today", "first"] as const) {
    act(s, { op: "place", ...ref, place });
    act(s, { op: "side", ...ref, side: "side" });
    expect(c.place).toBe(place);
    expect(c.pin).toBe(0);
    expect(awayFromDay(s, c, noon)).toBe(false);
    expect(sideQuests(s)).toEqual([urgent, extra]);
  }
  act(s, { op: "place", ...ref, place: "later" });
  expect(sideQuests(s)).toEqual([urgent, extra, c]);
  act(s, { op: "drop", ...ref });
  expect(sideQuests(s)).toEqual([urgent, extra]);
  expect(s.cards).toEqual([c, urgent, extra]);
});

test("a protected Later card counts in Today until the date is cleared", () => {
  const { s, c } = board();
  act(s, { op: "place", ...ref, place: "later" });
  expect(visibleToday(s, c, noon)).toBe(false);
  act(s, { op: "miss", ...ref, day: "2028-03-10" });
  expect(visibleToday(s, c, noon)).toBe(true);
  expect(c.place).toBe("later");
  act(s, { op: "miss", ...ref, day: null });
  expect(visibleToday(s, c, noon)).toBe(false);
});

test("the seven-day horizon uses local dates across clock changes", () => {
  const { s, c } = board();
  for (const [month, day, hour] of [
    [2, 9, 23],
    [2, 22, 23],
    [9, 22, 0],
    [10, 2, 0],
  ]) {
    const now = new Date(2028, month, day, hour, 45).getTime();
    const label = (offset: number) => localDate(new Date(2028, month, day + offset, 12).getTime());
    for (const offset of [-1, 0, 7, 8]) {
      act(s, { op: "miss", ...ref, day: label(offset) });
      const mark = dontMiss(s, c, now);
      if (offset > 7) expect(mark).toBeNull();
      else expect(mark).toMatchObject({ day: label(offset), mine: true });
    }
  }
});

test("automatic warnings use local deadline and loss, manual warnings are round-specific", () => {
  const date = (d: number) => new Date(2028, 2, d, 0, 1).toISOString();
  const { s, c } = board({ answerBy: date(12), due: date(15) });
  expect(dontMiss(s, c, noon)).toEqual({ day: "2028-03-12", mine: false, why: "We lose the printing slot." });
  expect(dontMiss(s, c, Date.parse(date(13)))).toBeNull();
  const low = board({ due: date(10), impact: "low" });
  expect(dontMiss(low.s, low.c, noon)).toBeNull();
  for (const day of ["2027-02-29", "2028-04-31", "2028-03-10T00:00:00Z", "tomorrow"])
    expect(() => act(s, { op: "miss", ...ref, day })).toThrow();
  act(s, { op: "side", ...ref, side: "side" });
  act(s, { op: "miss", ...ref, day: "2028-03-25" });
  expect(dontMiss(s, c, noon)).toBeNull();
  expect(awayFromDay(s, c, noon)).toBe(true);
  act(s, { op: "miss", ...ref, day: "2028-03-07" });
  expect(awayFromDay(s, c, noon)).toBe(false);
  act(s, { op: "miss", ...ref, day: null });
  expect(dontMiss(s, c, noon)?.mine).toBe(false);
  act(s, { op: "miss", ...ref, day: "2028-03-10" });
  act(s, { op: "answer", ...ref, answer: { action: "provide", text: "The mountain series" } });
  expect(c.missBy).toBeUndefined();
  expect(dontMiss(s, c, noon)).toBeNull();
  expect(() => act(s, { op: "miss", ...ref, day: "2028-03-10" })).toThrow();
  deliver(s, "Editor", { action: "ack", ...ref });
  ask(s, "Editor", { ...question, previousRevision: 1 });
  expect(c.side).toBe("side");
  expect(dontMiss(s, c, noon)).toBeNull();
  expect(() => act(s, { op: "side", ...ref, side: null })).toThrow();
  expect(() => act(s, { op: "miss", ...ref, day: "2028-03-10" })).toThrow();
});

test("the planner sees only the effective rule and date, never the rule lists", () => {
  const { s, c } = board();
  act(s, { op: "evening", hour: 17, areas: ["Photography", "Unrelated"], matters: ["Private matter"] });
  act(s, { op: "miss", ...ref, day: "2028-03-08" });
  const view = stack(s);
  expect(view.eveningHour).toBe(17);
  expect(view.cards[0]).toMatchObject({ side: "side", missBy: c.missBy });
  expect(JSON.stringify(view)).not.toMatch(/Unrelated|Private matter/);
  expect(JSON.stringify(context(s))).not.toMatch(/evening|side|missBy/);
  expect(() => ask(s, "Other", { ...question, side: "main" })).toThrow();
});

test("short, actionable decisions count as quick wins without trivializing risk", () => {
  const quick = (extra = {}) => {
    const { s, c } = board(extra);
    return isQuickWin(s, c, noon);
  };
  expect(quick()).toBe(true);
  expect(quick({ body: { type: "decide", options: [{ label: "Sun" }, { label: "Snow" }] } })).toBe(true);
  for (const changes of [
    { highStakes: true },
    { impact: "high" },
    { effort: "deep" },
    { due: new Date(noon + 1000).toISOString() },
    { body: { type: "review", draft: "Please read." } },
    { body: { type: "provide", kind: "errand" } },
    { title: "Approve contract" },
    { body: { type: "decide", options: [{ label: "$200" }, { label: "No" }] } },
  ])
    expect(quick(changes)).toBe(false);
  const { s, c } = board();
  plan(s);
  expect(isQuickWin(s, c, noon)).toBe(false);
});

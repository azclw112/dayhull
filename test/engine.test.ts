import { describe, expect, test } from "bun:test";
import { empty, latest, type Ask, type Card, type Rank, type State } from "../src/core.ts";
import { facts, focus, lanes, later, slips, team } from "../src/engine/index.ts";

const now = new Date(2030, 1, 5, 10).getTime();
const minute = 60_000,
  hour = 60 * minute;
const iso = (time: number) => new Date(time).toISOString();
const goal = "Get three pilots to their first successful import";
const board = (...cards: Card[]): State => ({ ...empty(), cards, goal, goalVersion: 1 });
const ids = (cards: Card[]) => cards.map((c) => c.id);

function card(id: number, patch: Partial<Ask> = {}, overrides: Partial<Card> = {}): Card {
  const ask: Ask = {
    key: "pilot-" + id,
    goalVersion: 1,
    title: "Pick the pilot import format",
    question: "Can we start with CSV?",
    why: "The pilot can test the first batch.",
    ifWaits: "We lose a day of testing.",
    effort: "2m",
    impact: "medium",
    aligned: false,
    highStakes: false,
    body: { type: "decide", options: [{ label: "CSV" }, { label: "JSON" }], recommend: 1 },
    ...patch,
  };
  return {
    id,
    owner: "engineering",
    place: "queue",
    history: [{ revision: 1, ask, goalAtAsk: goal, askedAt: now - hour + id }],
    ...overrides,
  };
}

function ranked(id: number, rank: Partial<Rank>, overrides: Partial<Card> = {}) {
  return card(
    id,
    {},
    {
      rank: {
        id,
        order: id,
        why: "The pilot is waiting.",
        aligned: true,
        impact: "medium",
        tier: "today",
        ...rank,
      },
      ...overrides,
    },
  );
}

function handedOff(id: number, overrides: Partial<Card> = {}) {
  const c = card(id, {}, { place: "today", ...overrides });
  latest(c).answer = { action: "choose", choice: 1 };
  latest(c).answeredAt = now - 30 * minute;
  return c;
}

describe("Today and New", () => {
  test("manual first choices survive a crowded priority list", () => {
    const first = [1, 2, 3, 4].map((id) => card(id, {}, { place: "first" }));
    const due = card(5, { due: iso(now + hour) }, { place: "today" });
    const suggestion = ranked(6, { tier: "now" }, { place: "today" });
    const plain = card(7, {}, { place: "today" });
    const layout = lanes(board(...first, due, suggestion, plain), now);
    expect(ids(layout.priority)).toEqual([1, 2, 3, 4]);
    expect(ids(layout.today)).toEqual([5, 6, 7]);
    expect(ids(lanes(board(first[0], due, suggestion, plain), now).priority)).toEqual([1, 5, 6]);
  });

  test("the main quest leaves New, unranked work stays visible and seen low urgency folds", () => {
    const seen = { seenAt: now };
    const s = board(
      ranked(1, { tier: "week" }, seen),
      ranked(2, { tier: "later" }, seen),
      ranked(3, { verdict: "can_wait" }),
      ranked(4, { tier: "week" }, seen),
      card(5, {}, seen),
      card(6),
      card(7),
      ranked(8, { tier: "later", verdict: "today" }, seen),
      ranked(9, { verdict: "can_wait" }),
    );
    for (const c of s.cards) latest(c).ask.effort = "deep";
    s.moveId = 1;
    const layout = lanes(s, now);
    expect(layout.mainQuest?.id).toBe(1);
    expect(ids(layout.needsYou)).toEqual([7, 6, 5, 8]);
    expect(ids(layout.canWait)).toEqual([9, 3]);
    expect(ids(layout.undecided)).toEqual([2, 4]);
    expect(layout.today).toEqual([]);
  });

  test("a real answer-by date and an exact reminder override a can-wait verdict", () => {
    const due = ranked(1, { verdict: "can_wait" });
    latest(due).ask.answerBy = iso(now + hour);
    const reminder = ranked(
      2,
      { tier: "later" },
      {
        landing: { exact: true, at: now - minute, reason: "Your reminder" },
      },
    );
    const s = board(due, reminder);
    expect(ids(lanes(s, now).needsYou)).toEqual([2]);
    expect(ids(lanes(s, now).dontMiss)).toEqual([1]);
    expect(facts(reminder, s, now + 12 * hour).urgent).toBeNull();
  });

  test("held work is counted once, and never as an open question", () => {
    const finished = handedOff(3),
      dropped = card(4, {}, { droppedAt: now });
    latest(finished).result = "Import tested";
    latest(finished).finishedAt = now;
    const s = board(handedOff(1), handedOff(2, { place: "later" }), finished, dropped);
    expect(ids(lanes(s, now).held)).toEqual([1]);
    expect(focus(s, 45, now).order).toEqual([]);
    expect(ids(later(s, now).flatMap((g) => g.cards))).toEqual([2]);
    expect(ids(team(s, now).flatMap((g) => g.cards))).toEqual([1, 2]);
  });
});

describe("Judgment and Focus", () => {
  test("daily advice expires separately from the owner’s assessment", () => {
    const older = ranked(1, { tier: "later", impact: "high", aligned: true });
    const s = board(older, card(2));
    s.moveId = 1;
    s.rankExpiresAt = now + minute;
    expect(lanes(s, now).mainQuest).toBe(older);
    expect(ids(lanes(s, now).quickWins)).toEqual([2]);
    expect(lanes(s, now + minute).mainQuest).toBeNull();
    expect(ids(lanes(s, now + minute).quickWins)).toEqual([2, 1]);
    expect(facts(older, s, now + minute)).toMatchObject({ valid: true, impact: "medium", aligned: false });
  });

  test("changing the goal invalidates old claims until a fresh comparison", () => {
    const a = card(1),
      b = card(2, { aligned: true });
    const s = board(a, b);
    expect(focus(s, 15, now).order).toEqual([2, 1]);
    s.goalVersion++;
    expect(facts(b, s, now)).toMatchObject({ valid: false, aligned: false, impact: null });
    expect(focus(s, 15, now).order).toEqual([1, 2]);
    b.rank = ranked(2, { tier: "now", impact: "high" }).rank;
    expect(focus(s, 15, now).now).toBe(b);
    s.reviewAt = now;
    expect(facts(b, s, now).valid).toBe(false);
    expect(focus(s, 15, now).now).toBe(a);
  });

  test("consequential choices and long reviews stay out of quick decisions", () => {
    const legal = card(1, { title: "Choose the contract terms" });
    const draft = card(2, { body: { type: "review", draft: "Check each value. ".repeat(120) } });
    const risk = card(3, { highStakes: true });
    const s = board(legal, draft, risk, card(4));
    expect(facts(legal, s, now).minutes).toBe(15);
    expect(facts(draft, s, now).minutes).toBe(45);
    expect(facts(risk, s, now).minutes).toBeGreaterThanOrEqual(15);
    expect(ids(focus(s, 120, now).quick)).toEqual([4]);
  });

  test("a tight window can skip a pin without losing it, and blocked work costs no time", () => {
    const deep = card(1, { effort: "deep" }, { pin: 0 });
    const waiting = ranked(2, { blockedBy: "Pilot data", verdict: "urgent" });
    const s = board(deep, waiting, card(3), card(4, { effort: "15m" }), card(5));
    const before = structuredClone(s);
    const p = focus(s, 4, now);
    expect(p.now?.id).toBe(3);
    expect(ids(p.next)).toEqual([5]);
    expect(ids(p.below)).toEqual([1, 4]);
    expect(ids(p.blocked)).toEqual([2]);
    expect(p.used).toBe(4);
    expect(focus(s, 45, now).now).toBe(deep);
    expect(focus(s, 0, now).now).toBeNull();
    expect(s).toEqual(before);
  });

  test("a returned revision leaves settled deep work in Now until read", () => {
    const returned = ranked(1, { tier: "now" });
    returned.history.push({ ...latest(returned), revision: 2, askedAt: now });
    const deep = card(2, { effort: "deep" });
    const s = board(returned, deep);
    expect(focus(s, 60, now).now).toBe(deep);
    returned.seenAt = now;
    expect(focus(s, 60, now).now).toBe(returned);
  });

  test("a running block holds new arrivals, but urgent work breaks through", () => {
    const block = { id: 1, start: now - minute, end: now + 10 * minute };
    const fresh = card(2),
      urgent = card(3, { due: iso(now + hour) });
    latest(fresh).askedAt = block.start;
    latest(urgent).askedAt = now;
    const s = board(card(1, { effort: "deep" }), fresh, urgent);
    const p = focus(s, 15, now, block);
    expect(p.now?.id).toBe(1);
    expect(ids(p.held)).toEqual([2]);
    expect(ids(p.justIn)).toEqual([3]);
    expect(p.used).toBe(12);
    expect(focus(s, 15, block.end, block).held).toEqual([]);
    expect(focus(board(fresh, urgent), 15, now, block).now).toBe(fresh);
  });
});

describe("Later and Team", () => {
  test("the first obligation sets the group, with an alert for a return after it", () => {
    const overnight = card(
      1,
      { answerBy: iso(now + 4 * hour) },
      {
        place: "later",
        snooze: { until: now + 22 * hour, exact: false },
      },
    );
    const tomorrow = card(2, { due: iso(now + 24 * hour) }, { place: "later" });
    const s = board(overnight, tomorrow, card(3, {}, { place: "later" }), handedOff(4, { place: "later" }));
    expect(later(s, now).map((g) => [g.label, ids(g.cards)])).toEqual([
      ["Today", [1]],
      ["Tomorrow", [2]],
      ["Waiting for a reply", [4]],
      ["No date", [3]],
    ]);
    const warning = slips(s, now).find((x) => x.card === overnight)!;
    expect(warning.why).toContain("Returns after");
    expect(slips(s, now + 5 * hour).find((x) => x.card === overnight)?.key).not.toBe(warning.key);
  });

  test("a missed check and deadline survive handoff, a fulfilled answer-by does not", () => {
    const active = handedOff(1, { checkAt: now - minute });
    latest(active).receivedAt = now - 10 * minute;
    latest(active).ask.answerBy = iso(now - 5 * minute);
    latest(active).ask.due = iso(now + hour);
    const s = board(active, handedOff(2));
    expect(team(s, now).map((g) => g.label)).toEqual(["Overdue", "Awaiting receipt"]);
    const alerts = slips(s, now);
    expect(alerts).toHaveLength(2);
    expect(alerts[0].why).toContain("check in");
    expect(alerts[1].why).toContain("Due");
    expect(slips(s, now + hour)[1].key).not.toBe(alerts[1].key);
  });
});

test("every open card has exactly one place across a range of focus windows", () => {
  const block = { id: 1, start: now - 5 * minute, end: now + 15 * minute };
  const s = board(
    card(1, { effort: "deep" }),
    ranked(2, { blockedBy: "Pilot data" }),
    card(3, { effort: "15m", due: iso(now + hour) }),
    card(4, {}, { pin: 0 }),
    card(5, {}, { landing: { at: now - minute, reason: "Back from Later", exact: false } }),
    card(6, {}, { place: "later" }),
    handedOff(7),
  );
  for (const timer of [undefined, block]) {
    for (const budget of [0, 2, 14, 15, 44, 45, 80]) {
      const plan = focus(s, budget, now, timer);
      const visible = [
        ...(plan.now ? [plan.now] : []),
        ...plan.justIn,
        ...plan.next,
        ...plan.below,
        ...plan.blocked,
        ...plan.held,
      ];
      expect(ids(visible).sort()).toEqual([1, 2, 3, 4, 5]);
      expect(plan.used).toBeLessThanOrEqual(budget);
    }
  }
});

test("one worker can distinguish a high-impact decision from a distraction without a planner", () => {
  const s = board(
    card(1, { impact: "high", aligned: true }),
    card(2, { effort: "deep" }),
    card(3, { impact: "low", effort: "deep" }),
  );
  let v = lanes(s, now);
  expect(v.suggestion).toBe(1);
  expect(ids(v.needsYou)).toEqual([1, 2]);
  expect(ids(v.canWait)).toEqual([3]);
  latest(s.cards[2]).ask.due = iso(now + hour);
  v = lanes(s, now);
  expect(v.suggestion).toBeUndefined();
  expect(ids(v.needsYou)).toEqual([3, 2, 1]);
  delete latest(s.cards[2]).ask.due;
  s.goalVersion++;
  v = lanes(s, now);
  expect(v.suggestion).toBeUndefined();
  expect(v.canWait).toEqual([]);
});

describe("Quest placement", () => {
  test("a move leads even after filing in Today, but leaves when paused, shelved, blocked or answered", () => {
    const main = ranked(1, { tier: "now" }, { place: "first", missBy: "2030-02-05" });
    const s = board(main, card(2, {}, { place: "today" }));
    s.moveId = main.id;
    const before = structuredClone(s);
    const d = lanes(s, now);
    expect(d.mainQuest).toBe(main);
    expect(d.priority).toEqual([]);
    expect(ids(d.today)).toEqual([2]);
    expect(d.dontMiss).toEqual([]);
    expect(s).toEqual(before);
    main.place = "later";
    expect(lanes(s, now).mainQuest).toBeNull();
    expect(lanes(s, now).dontMiss).toEqual([main]);
    main.place = "queue";
    main.rank!.blockedBy = "Waiting for pilot approval.";
    expect(lanes(s, now).mainQuest).toBeNull();
    delete main.rank!.blockedBy;
    s.goalStale = true;
    expect(lanes(s, now).mainQuest).toBeNull();
    s.goalStale = false;
    s.cards[0] = handedOff(1);
    expect(lanes(s, now).mainQuest).toBeNull();
  });
  test("overlapping eligibility yields one row per card and puts newer, unread wins first", () => {
    const s = board(
      card(1, {}, { side: "side", missBy: "2030-02-05" }),
      card(2, {}, { place: "later", missBy: "2030-02-06" }),
      card(3, {}, { place: "today", missBy: "2030-02-06" }),
      card(4, {}, { seenAt: now }),
      card(5, { effort: "15m" }),
      card(6),
      card(7, {}, { side: "side" }),
      card(8, {}, { side: "side", place: "first" }),
      card(9, {}, { side: "side", missBy: "2030-02-04" }),
      card(10, { highStakes: true }, { side: "side" }),
    );
    s.moveId = 1;
    const d = lanes(s, now);
    expect(d.mainQuest?.id).toBe(1);
    expect(ids(d.dontMiss)).toEqual([2, 9]);
    expect(ids(d.quickWins)).toEqual([6, 5, 4]);
    expect(ids(d.priority)).toEqual([8]);
    expect(ids(d.today)).toEqual([3]);
    expect(ids(d.needsYou)).toEqual([10]);
    expect(ids(d.sideQuests)).toEqual([7, 9, 10]);
    expect([...d.canWait, ...d.undecided]).toEqual([]);
    expect(ids(focus(s, 120, now).quick).sort()).toEqual([4, 5, 6]);
    expect(lanes(s, now + 9 * hour).quickWins).toContain(s.cards[6]);
  });
});

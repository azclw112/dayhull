import { expect, test } from "bun:test";
import { empty, latest, proposal, status, type Card, type Round, type State } from "../src/core.ts";
import { localDate } from "../src/brief.ts";
import { seedAnalytics } from "../src/examples/analytics.ts";
import { reviewOf, usageOf, tokensIn, usageReport, type UsageReport } from "../src/metrics.ts";

const minute = 60_000,
  hour = 60 * minute;
function day(offset = 0, h = 12, m = 0) {
  return new Date(2026, 1, 18 + offset, h, m).getTime();
}
const now = day(0, 20);
function board(): State {
  return { ...empty(), goal: "Complete the trial", goalVersion: 1 };
}
function round(askedAt: number, answeredAt?: number, alignedAtAnswer?: boolean): Round {
  return {
    askedAt,
    revision: 1,
    goalAtAsk: "Complete the trial",
    ask: {
      title: "Choose a test",
      question: "Which test should run?",
      key: "test",
      area: "Product",
      goalVersion: 1,
      aligned: true,
      effort: "2m",
      impact: "high",
      why: "Test the trial.",
      ifWaits: "The trial will wait.",
      highStakes: false,
      body: { type: "provide" },
    },
    ...(answeredAt == null
      ? {}
      : { answer: { action: "provide" as const, text: "Run the short test." }, answeredAt, alignedAtAnswer }),
  };
}
function add(s: State, ...rounds: Round[]) {
  const c: Card = {
    owner: "Product",
    id: s.cards.length + 1,
    history: rounds.map((r, i) => ({ ...r, revision: i + 1 })),
    place: "queue",
  };
  s.cards.push(c);
  return c;
}

test("unobserved data stays empty and unscored", () => {
  const s = board();
  const view = reviewOf(s, 14, now);
  expect(view.share.share).toBeNull();
  expect(view.before).toBeNull();
  expect(view.today.cards).toBe(0);
  expect(view.best).toBeNull();
  expect(view.streak).toBe(0);
  const usage = usageOf(s, 7, now);
  expect(usage.since).toBeNull();
  expect(usage.days).toHaveLength(7);
  expect(usage.limits).toEqual([]);
  expect(usage.runs).toEqual([]);
  expect(usage.reports).toEqual([]);
});

test("replies count once per day and card, carry the original assessment and omit assignments", () => {
  const s = board();
  const a = add(
    s,
    round(day(-2), day(-2, 13), true),
    round(day(-2, 14), day(-2, 14, 10), false),
    round(day(-1, 11), day(-1), false),
  );
  const b = add(s, round(day(-1), day(-1, 13)));
  const c = add(s, round(day(-1), day(-1, 15), true));
  latest(c).origin = "assignment";
  const mark = add(s, round(day(-1), day(0), false));
  latest(mark).finishedAt = now;
  latest(mark).result = "Finished a test.";
  s.goal = "A different goal";
  s.goalVersion++;
  const view = reviewOf(s, 7, now);
  expect(view.history[0].cards).toBe(1);
  expect(view.history[0].goalCards).toBe(1);
  expect(view.history[1].goalCards).toBe(0);
  expect(view.share).toEqual({ cards: 3, rated: 2, goalCards: 1, share: 0.5 });
  expect(view.answers).toHaveLength(5);
  expect(view.touched.map((r) => r.card)).toContain(b);
  expect(view.speed.map((b) => b.rows.length)).toEqual([0, 2, 1, 0]);
  expect(view.outcomes.get("team")?.[0].card).toBe(a);
  expect(view.results[0].card).toBe(mark);
  expect(view.today.pile).toBe(0);
  expect(view.hours.flat().reduce((n, i) => n + i, 0)).toBe(5);
});

test("calendar periods include the first midnight, exclude unobserved days and compare equal windows", () => {
  const s = board();
  add(s, round(day(-13, 0), day(-7, 23, 59), false));
  add(s, round(day(-7), day(-6, 0), true));
  add(s, round(day(-2), now + minute, true));
  const week = reviewOf(s, 7, now);
  expect(week.days).toHaveLength(7);
  expect(week.days[0].day).toBe(localDate(day(-6)));
  expect(week.before).toEqual({ cards: 1, rated: 1, goalCards: 0, share: 0 });
  expect(week.share.cards).toBe(1);
  expect(week.share.share).toBe(1);
  expect(week.today.pile).toBe(1);
  expect(reviewOf(s, 14, now).before).toBeNull();
  expect(reviewOf(s, "all", now).share.cards).toBe(2);
});

test("flow tracks restored work, drops, postponements and unanswered follow-ups", () => {
  const s = board();
  add(s, round(day(-4), day(-4, 15), true), round(day(-3)));
  const delayed = add(s, round(day(-1)));
  const dropped = add(s, round(day()));
  dropped.droppedAt = day(0, 13);
  s.events = [
    { kind: "drop", at: day(-2), cardId: 1, revision: 2, aligned: false },
    { kind: "restore", at: day(-1), cardId: 1, revision: 2 },
    { kind: "postpone", at: day(-1, 15), cardId: 2, revision: 1, exact: true, until: day() },
    { kind: "return", at: day() + minute, cardId: 2, revision: 1, exact: true, until: day() },
    { kind: "drop", at: dropped.droppedAt, cardId: 3, revision: 1, aligned: true },
  ];
  const v = reviewOf(s, 7, now);
  expect(v.days.map((d) => d.pile)).toEqual([0, 1, 0, 2, 2]);
  expect(v.days.map((d) => d.landed)).toEqual([1, 1, 0, 2, 1]);
  expect(v.today.cleared).toBe(1);
  expect(v.days.at(-2)?.putOff).toBe(1);
  expect(v.reminders.get(localDate(now))).toHaveLength(1);
  expect(v.putOff[0].card).toBe(delayed);
  expect(v.outcomes.get("you")).toHaveLength(1);
  expect(v.outcomes.get("dropped")).toHaveLength(1);
  expect(v.dropped[0].card).toBe(dropped);
  expect(v.kinds.find((k) => k.key === "drop")?.cards).toBe(2);
});

test("goal moves honor the exact round and final recommendation for each day", () => {
  const s = board();
  add(s, round(day(-3), day(-2), true), round(day(-1), day(-1, 14), true));
  add(s, round(day(-3)));
  s.events = [
    { kind: "move", at: day(-3), cardId: 1, revision: 1 },
    { kind: "move", at: day(-1), cardId: 2, revision: 1 },
    { kind: "move", at: day(-1, 13), cardId: 1, revision: 2 },
    { kind: "move", at: day(), cardId: 2, revision: 1 },
  ];
  const v = reviewOf(s, 7, now);
  expect(v.moves.map((m) => m.outcome)).toEqual(["open", "same_day", "later"]);
  expect(v.history.map((d) => d.moveDone)).toEqual([false, false, true, false]);
  expect(v.streak).toBe(2);
  expect(v.best?.day).toBe(localDate(day(-1)));
});

test("work categories, hourly counts, speed and area groups use distinct cards", () => {
  const s = board();
  for (let i = 0; i < 10; i++) {
    const r = round(day(0, 8), day(0, 8, i + 1), true);
    r.ask.area = "Area " + i;
    r.ask.body =
      i % 2
        ? { type: "review", kind: "report", draft: "Pilot summary." }
        : { type: "provide", kind: "access" };
    add(s, r, { ...round(day(0, 8, 25), day(0, 8, 50), true), ask: r.ask });
  }
  const v = reviewOf(s, 7, now);
  expect(v.hours.flat().reduce((n, v) => n + v, 0)).toBe(10);
  expect(v.speed[0].goal).toBe(10);
  expect(v.streams).toHaveLength(7);
  expect(v.today.streams.rest).toBe(4);
  expect(v.kinds.map((k) => [k.key, k.cards])).toEqual([
    ["access", 5],
    ["report", 5],
  ]);
});

function report(id: string, at: number, extra: Partial<UsageReport> = {}): UsageReport {
  return {
    id,
    owner: "Data",
    at,
    kind: "scheduled",
    job: "File check",
    session: "job-a",
    fresh: 20,
    cached: 40,
    output: 5,
    calls: 2,
    model: "General",
    ...extra,
  };
}
test("usage reports reject spoofed identity, impossible ranges and invalid IDs", () => {
  const base = {
    id: "report-1",
    model: "General",
    kind: "card" as const,
    calls: 1,
    fresh: 30,
    cached: 50,
    output: 10,
  };
  expect(usageReport.parse(base)).toEqual(base);
  for (const bad of [
    { owner: "Data" },
    { at: now },
    { calls: 0 },
    { fresh: -1 },
    { cached: 1.5 },
    { output: Infinity },
    { id: "bad id" },
    { model: " " },
    { durationMs: -1 },
    { session: "/path" },
    { cardId: 0 },
    { limit: { name: "Monthly", windowMinutes: 60, resetAt: now, usedPercent: 101 } },
  ]) {
    expect(usageReport.safeParse({ ...base, ...bad }).success).toBe(false);
  }
});

test("usage sums disjoint token types across local days and groups sessions by owner", () => {
  const s = board();
  s.usage = [
    report("old", day(-7, 23, 59)),
    report("a", day(-6, 0)),
    report("b", day(-1)),
    report("c", now, { owner: "QA", model: "Fast" }),
    report("d", now, { session: undefined, kind: "chat", job: undefined }),
    report("e", now + 1),
  ];
  const v = usageOf(s, 7, now);
  expect(v.total).toEqual({ fresh: 80, cached: 160, output: 20, calls: 8 });
  expect(v.days[0].byAgent.get("Data")).toBe(65);
  expect(v.days.at(-1)?.byKind.get("chat")).toBe(65);
  expect(v.runs).toHaveLength(2);
  expect(v.runs[0].tokens.calls).toBe(4);
  expect(v.jobs.map((j) => j.runs)).toEqual([1, 1]);
  for (const rows of [v.kinds, v.agents, v.models, v.days])
    expect(rows.reduce((n, x) => n + tokensIn(x.tokens), 0)).toBe(tokensIn(v.total));
  expect(usageOf(s, 30, now).total.calls).toBe(10);
});

test("limits require measured history for pace, isolate windows and expire after reset", () => {
  const s = board();
  const resetAt = now + hour;
  const reading = (id: string, at: number, usedPercent: number, reset = resetAt) =>
    report(id, at, { limit: { name: "Two hours", windowMinutes: 120, resetAt: reset, usedPercent } });
  s.usage = [reading("previous", now - 2 * hour, 95, now - hour), reading("a", now - 30 * minute, 40)];
  expect(usageOf(s, 7, now).limits[0].rate).toBeNull();
  s.usage.push(reading("b", now - 15 * minute, 55), reading("c", now, 70));
  const limit = usageOf(s, 30, now).limits[0];
  expect(limit.history).toHaveLength(3);
  expect(limit.runsOutAt).toBeCloseTo(now + 30 * minute);
  expect(limit.atReset).toBe(100);
  expect(usageOf(s, 7, resetAt).limits).toHaveLength(0);
});

test("a full limit is known even without a trend, and overlapping agents never share a projection", () => {
  const s = board();
  const limit = { name: "Daily", resetAt: now + 8 * hour, windowMinutes: 1440, usedPercent: 100 };
  s.usage = [
    report("a", now - hour, { limit }),
    report("b", now, { owner: "QA", limit: { ...limit, usedPercent: 32 } }),
  ];
  const { limits } = usageOf(s, 7, now);
  expect(limits).toHaveLength(2);
  expect(limits.find((l) => l.owner === "Data")).toMatchObject({ rate: null, atReset: 100, runsOutAt: null });
  expect(limits.find((l) => l.owner === "QA")).toMatchObject({ rate: null, atReset: null, runsOutAt: null });
});

test("same-day returns count one card in each direction and preserve the outstanding balance", () => {
  const s = board();
  add(s, round(day(0, 8), day(0, 9), true), round(day(0, 10)));
  const { today } = reviewOf(s, 7, now);
  expect([today.landed, today.cleared, today.pile]).toEqual([1, 1, 1]);
});

test("sample history is self-contained and leaves existing cards intact", () => {
  const s = board();
  const first = add(s, round(day()));
  seedAnalytics(s, now);
  expect(s.cards[0]).toBe(first);
  expect(status(first)).toBe("waiting");
  expect(
    s.cards
      .slice(1)
      .every(
        (c) => status(c) === "finished" && c.seenAt != null && proposal.safeParse(latest(c).ask).success,
      ),
  ).toBe(true);
  expect(new Set(s.cards.map((c) => c.id)).size).toBe(s.cards.length);
  expect(
    s.usage!.every(({ owner, at, ...raw }) => owner && at <= now && usageReport.safeParse(raw).success),
  ).toBe(true);
  expect(reviewOf(s, "all", now).days.length).toBeGreaterThan(30);
  expect(usageOf(s, 7, now).limits).toHaveLength(2);
});

test("handoffs preserve every receipt including a return for another round", () => {
  const s = board();
  add(s, { ...round(day(-2), day(-1), true), receivedAt: day(-1, 15) }, round(day(0, 8), day(0, 9), false));
  const done = add(s, round(day(0, 6), day(0, 8), true));
  Object.assign(latest(done), { receivedAt: day(0, 9), finishedAt: day(0, 10), result: "All clear" });
  const [owner] = reviewOf(s, 7, now).handoffs;
  expect(owner.receipts).toBe(2);
  expect(owner.states).toEqual(["returned", "finished", "queued"]);
});

test("refiling changes the stream chart without changing the historical goal rating", () => {
  const s = board();
  const c = add(s, round(day(-1), day(-1, 13), true), round(day(0, 8), day(0, 10), false));
  c.filing = { area: "Research", stream: "Pilot notes" };
  const view = reviewOf(s, 7, now);
  expect(view.touched[0].round.revision).toBe(1);
  expect(view.touched[0].goal).toBe(true);
  expect(view.today.goalCards).toBe(0);
  expect(view.streams[0].name).toBe("Research · Pilot notes");
  expect(view.today.streams[view.streams[0].key]).toBe(1);
});

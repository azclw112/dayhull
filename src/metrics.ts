import { z } from "zod";
import { facets } from "./filing.ts";
import { localDate } from "./brief.ts";
import { latest, status, type Card, type Round, type State } from "./core.ts";
import { facts } from "./engine/index.ts";

export type MetricEvent = {
  kind: "postpone" | "move" | "return" | "drop" | "restore" | "notify";
  at: number;
  cardId: number;
  revision: number;
  until?: number;
  exact?: boolean;
  aligned?: boolean;
};

const label = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[^\x00-\x1f\x7f]+$/);
const key = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/);
const count = z.number().int().min(0).max(1_000_000_000);
export const usageReport = z.strictObject({
  id: key,
  model: label,
  kind: z.enum(["card", "scheduled", "chat", "subagent", "other"]),
  fresh: count.describe("Input tokens excluding cached reads, for this report only."),
  cached: count.describe("Input tokens read from cache."),
  output: count,
  calls: z.number().int().min(1).max(1_000_000),
  session: key.optional().describe("Reuse a session ID to group incremental reports into one run."),
  job: label.optional(),
  cardId: z.number().int().positive().optional(),
  durationMs: z
    .number()
    .int()
    .min(0)
    .max(31 * 86_400_000)
    .optional(),
  limit: z
    .strictObject({
      name: label,
      usedPercent: z.number().min(0).max(100),
      resetAt: z.number().int().positive().max(253402300799999),
      windowMinutes: z
        .number()
        .int()
        .min(1)
        .max(366 * 1440),
    })
    .optional(),
});
export type UsageReport = z.infer<typeof usageReport> & { owner: string; at: number };
export type ReviewWindow = 7 | 14 | "all";
export type UsageWindow = 7 | 30;

const HOUR = 3600000,
  DAY = 24 * HOUR;
const labelDay = (at: number) => localDate(at);
function plus(day: string, n: number) {
  const t = new Date(day + "T12:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
function dates(first: string, last: string) {
  const days: string[] = [];
  for (let day = first; day <= last; day = plus(day, 1)) days.push(day);
  return days;
}
function groups<K, T>(items: T[], by: (item: T) => K) {
  const out = new Map<K, T[]>();
  for (const item of items) {
    const k = by(item);
    if (!out.has(k)) out.set(k, []);
    out.get(k)!.push(item);
  }
  return out;
}

const kinds = {
  file: "Files",
  send: "Email",
  report: "Reports",
  access: "Access",
  errand: "Errands",
  decide: "Decisions",
  review: "Reviews",
  provide: "Things provided",
  drop: "Dropped",
};
type Work = {
  card: Card;
  round: Round;
  at: number;
  kind: keyof typeof kinds;
  goal?: boolean;
  day: string;
  streamName: string;
  streamKey: string;
  hour: string;
};
const speeds = [
  { key: "hour", label: "Under an hour", under: HOUR },
  { key: "day", label: "1 to 24 hours", under: DAY },
  { key: "days", label: "1 to 3 days", under: 3 * DAY },
  { key: "longer", label: "3 days or more", under: Infinity },
];
function distinct(items: Work[]) {
  const rows = new Map<number, Work>();
  for (const item of items) {
    const prev = rows.get(item.card.id);
    if (prev?.goal === undefined || item.goal === true || (prev.goal === false && item.goal === false))
      rows.set(item.card.id, item);
  }
  return [...rows.values()];
}
function shareOf(items: Work[]) {
  const cards = items.length;
  const goalCards = items.filter((w) => w.goal).length;
  const rated = items.filter((w) => w.goal !== undefined).length;
  return { cards, goalCards, rated, share: rated ? goalCards / rated : null };
}
const outcomeOf = (c: Card) => {
  const phase = status(c);
  return phase === "finished"
    ? "done"
    : phase === "waiting"
      ? "you"
      : phase === "dropped"
        ? "dropped"
        : "team";
};

export function reviewOf(s: State, window: ReviewWindow, now = Date.now()) {
  const today = labelDay(now);
  const work: Work[] = [];
  const flow: { card: Card; day: string; change: number }[] = [];
  const events = (s.events ?? []).filter((e) => e.at <= now).sort((a, b) => a.at - b.at);
  const byRound = groups(events, (e) => e.cardId + ":" + e.revision);
  const byId = new Map(s.cards.map((c) => [c.id, c]));
  let since = today;
  const postponed: { day: string; card: Card }[] = [];
  const putOff = [];
  for (const card of s.cards) {
    const { area, stream: streamLabel } = facets(card);
    const streamKey = JSON.stringify([area, streamLabel]);
    const streamName = [area, streamLabel].filter(Boolean).join(" · ") || "Unfiled";
    for (const round of card.history) {
      if (round.askedAt > now) continue;
      const asked = labelDay(round.askedAt);
      if (asked < since) since = asked;
      const saved = byRound.get(card.id + ":" + round.revision) ?? [];
      const record = (at: number, kind: Work["kind"], goal?: boolean) => {
        const date = new Date(at);
        const hour = ((date.getDay() + 6) % 7) + "-" + date.getHours();
        work.push({
          card,
          round,
          at,
          kind,
          goal,
          hour,
          day: labelDay(at),
          streamName,
          streamKey,
        });
      };
      if (!round.origin) {
        flow.push({ card, day: asked, change: 1 });
        if (round.answeredAt != null && round.answeredAt <= now) {
          const body = round.ask.body;
          const kind =
            body.type === "review" && body.email
              ? "send"
              : body.type !== "decide" && body.kind
                ? body.kind
                : body.type;
          record(round.answeredAt, kind, round.alignedAtAnswer);
          flow.push({ card, day: labelDay(round.answeredAt), change: -1 });
        }
      }
      for (const e of saved) {
        if (e.kind === "postpone") postponed.push({ day: labelDay(e.at), card });
        if (e.kind === "drop") record(e.at, "drop", e.aligned);
        if (
          (e.kind === "drop" || e.kind === "restore") &&
          !round.origin &&
          (round.answeredAt == null || round.answeredAt > e.at)
        ) {
          flow.push({ card, day: labelDay(e.at), change: e.kind === "restore" ? 1 : -1 });
        }
      }
      if (
        round === latest(card) &&
        card.droppedAt != null &&
        card.droppedAt <= now &&
        !saved.some((e) => e.kind === "drop" && e.at === card.droppedAt)
      ) {
        record(card.droppedAt, "drop");
        if (round.answeredAt == null) flow.push({ card, day: labelDay(card.droppedAt), change: -1 });
      }
    }
    if (status(card) !== "waiting") continue;
    const r = latest(card);
    const count = Math.max(
      card.postponements ?? 0,
      byRound.get(card.id + ":" + r.revision)?.filter((e) => e.kind === "postpone").length ?? 0,
      card.place === "later" ? 1 : 0,
    );
    const waitingDays = Math.floor((now - r.askedAt) / DAY);
    if (count || waitingDays >= 3)
      putOff.push({ card, count, waitingDays, goal: facts(card, s, now).aligned });
  }
  putOff.sort(
    (a, b) => Number(b.goal) - Number(a.goal) || b.count - a.count || b.waitingDays - a.waitingDays,
  );
  const start = window === "all" ? since : plus(today, 1 - window);
  work.sort((a, b) => a.at - b.at);
  const selected = work.filter((w) => w.day >= start);
  const touched = distinct(selected);
  const before =
    window !== "all" && plus(start, -window) >= since
      ? shareOf(distinct(work.filter((w) => w.day < start && w.day >= plus(start, -window))))
      : null;
  const ranked = [...groups(touched, (w) => w.streamKey)]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([name]) => name);
  const names = new Set(ranked.slice(0, ranked.length <= 7 ? 7 : 6));
  const stream = (w: Work) => (names.has(w.streamKey) ? w.streamKey : "rest");
  const streams = [...groups(touched, stream)]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([key, rows]) => ({
      key,
      name: key === "rest" ? "Everything else" : rows[0].streamName,
      goal: rows.filter((w) => w.goal).length * 2 > rows.length,
      rows,
    }));
  const moves = [
    ...groups(
      events.filter((e) => e.kind === "move"),
      (e) => labelDay(e.at),
    ),
  ].flatMap(([day, picks]) => {
    const e = picks.at(-1)!;
    const card = byId.get(e.cardId);
    const r = card?.history.find((r) => r.revision === e.revision);
    if (!card || !r) return [];
    const outcome =
      r.answeredAt == null || r.answeredAt > now
        ? "open"
        : labelDay(r.answeredAt) === day
          ? "same_day"
          : "later";
    return [{ card, day, title: r.ask.title, outcome }];
  });
  const moveDone = new Set(moves.filter((m) => m.outcome === "same_day").map((m) => m.day));
  const byDay = groups(work, (w) => w.day),
    changes = groups(flow, (f) => f.day),
    delays = groups(postponed, (f) => f.day);
  let pile = 0;
  const history = dates(since, today).map((day) => {
    const rows = distinct(byDay.get(day) ?? []);
    const traffic = changes.get(day) ?? [];
    const inbound = new Set<Card>(),
      outbound = new Set<Card>();
    for (const f of traffic) {
      pile += f.change;
      (f.change === 1 ? inbound : outbound).add(f.card);
    }
    return {
      day,
      rows,
      ...shareOf(rows),
      putOff: new Set(delays.get(day)?.map((f) => f.card)).size,
      moveDone: moveDone.has(day),
      pile,
      landed: inbound.size,
      cleared: outbound.size,
      inbound,
      outbound,
      streams: Object.fromEntries(
        [...groups(rows, stream)].map(([key, items]) => [key, items.length]),
      ) as Record<string, number>,
    };
  });
  const days = history.filter((d) => d.day >= start);
  let streak = 0;
  for (
    let i = history.length - 1 - (history.at(-1)?.goalCards ? 0 : 1);
    i >= 0 && history[i].goalCards > 0;
    i--
  )
    streak++;
  const best = history.reduce<(typeof history)[number] | null>(
    (a, d) => (d.cards > 0 && (!a || d.cards >= a.cards) ? d : a),
    null,
  );
  const answers = selected.filter((w) => w.kind !== "drop");
  const handoffs = [...groups(answers, (w) => w.card.owner)]
    .map(([owner, rows]) => {
      const states = rows.map(({ card, round }) => {
        if (round.finishedAt != null && round.finishedAt <= now) return "finished";
        if (round.revision < latest(card).revision) return "returned";
        if (status(card) === "dropped") return "dropped";
        if (round.receivedAt != null && round.receivedAt <= now) return "received";
        return "queued";
      });
      return {
        owner,
        rows,
        states,
        receipts: rows.filter((w) => w.round.receivedAt != null && w.round.receivedAt <= now).length,
      };
    })
    .sort((a, b) => b.rows.length - a.rows.length);
  const speedRows = [...groups(answers, (w) => w.card.id).values()].map((rows) => rows[0]);
  const speed = speeds.map(({ label, key }, i) => {
    const rows = speedRows.filter((w) => speeds.findIndex((s) => w.at - w.round.askedAt < s.under) === i);
    const goal = rows.filter((w) => w.goal).length;
    return { key, label, rows, goal, other: rows.length - goal };
  });
  const byHour = groups(selected, (w) => w.hour);
  const hours = Array.from({ length: 7 }, (_, d) =>
    Array.from(
      { length: 24 },
      (_, h) => new Set(byHour.get(d + "-" + h)?.map((w) => w.card.id + ":" + w.day)).size,
    ),
  );
  const outcomes = groups(
    touched.filter((w) => w.goal),
    (w) => outcomeOf(w.card),
  );
  const reminders = groups(
    events.filter((e) => e.kind === "return" && e.exact && e.until != null && labelDay(e.until) >= start),
    (e) => labelDay(e.until!),
  );
  const standing = (kind: "queued" | "finished" | "dropped") =>
    s.cards
      .filter((c) => status(c) === kind)
      .map((card) => ({
        card,
        at: (kind === "queued"
          ? latest(card).answeredAt
          : kind === "finished"
            ? latest(card).finishedAt
            : card.droppedAt)!,
      }))
      .filter((row) => row.at != null && row.at <= now && labelDay(row.at) >= start)
      .sort((a, b) => b.at - a.at);
  return {
    window,
    since,
    days,
    history,
    reminders,
    handoffs,
    today: history.at(-1)!,
    share: shareOf(touched),
    before,
    best,
    streak,
    answers,
    touched,
    streams,
    putOff: putOff.slice(0, 8),
    speed,
    hours,
    byHour,
    outcomes,
    results: standing("finished"),
    pending: standing("queued"),
    dropped: standing("dropped"),
    kinds: [...groups(selected, (w) => w.kind)]
      .map(([key, items]) => {
        const rows = distinct(items);
        return { key, label: kinds[key], cards: rows.length, rows };
      })
      .sort((a, b) => b.cards - a.cards),
    moves: moves.filter((m) => m.day >= start).reverse(),
  };
}

export type ReviewView = ReturnType<typeof reviewOf>;
export type ReviewDay = ReviewView["days"][number];

export type UsageKind = UsageReport["kind"];
export type UsageTokens = Pick<UsageReport, "fresh" | "cached" | "output">;
export const tokensIn = (t: UsageTokens) => t.fresh + t.cached + t.output;
export const usageKinds: Record<UsageKind, string> = {
  card: "Card",
  scheduled: "Scheduled job",
  chat: "Chat",
  subagent: "Subagent",
  other: "Other",
};

function sum(rows: UsageReport[]) {
  const total = { fresh: 0, cached: 0, output: 0, calls: 0 };
  for (const row of rows) {
    total.fresh += row.fresh;
    total.cached += row.cached;
    total.output += row.output;
    total.calls += row.calls;
  }
  return total;
}

function slices<K extends string>(
  rows: UsageReport[],
  by: (r: UsageReport) => K,
  label: (key: K) => string = (k) => k,
) {
  return [...groups(rows, by)]
    .map(([key, reports]) => ({ key, label: label(key), reports, tokens: sum(reports) }))
    .sort((a, b) => tokensIn(b.tokens) - tokensIn(a.tokens));
}
export type UsageSlice = ReturnType<typeof slices>[number];

type Reading = NonNullable<UsageReport["limit"]> & { at: number; owner: string };
function limitOf(key: string, readings: Reading[]) {
  const last = readings.at(-1)!;
  const duration = last.windowMinutes * 60000,
    start = last.resetAt - duration;
  const history = readings.filter(
    (r) =>
      Math.abs(r.resetAt - last.resetAt) < Math.min(300000, duration / 20) &&
      r.at >= start &&
      r.at <= last.at,
  );
  const stretch = Math.min(DAY, duration / 3);
  const recent = history.filter((r) => r.at >= last.at - stretch);
  const span = last.at - recent[0].at;
  let rate: number | null = null;
  if (recent.length >= 3 && span >= stretch / 4) {
    const meanAt = recent.reduce((s, r) => s + r.at, 0) / recent.length;
    const meanPercent = recent.reduce((s, r) => s + r.usedPercent, 0) / recent.length;
    const cov = recent.reduce((s, r) => s + (r.at - meanAt) * (r.usedPercent - meanPercent), 0);
    const variance = recent.reduce((s, r) => s + (r.at - meanAt) ** 2, 0);
    rate = Math.max(0, cov / variance);
  } else if (span >= Math.min(HOUR, duration / 20)) {
    rate = Math.max(0, (last.usedPercent - recent[0].usedPercent) / span);
  }
  const projection = rate === null ? null : last.usedPercent + rate * (last.resetAt - last.at);
  const atReset = last.usedPercent === 100 ? 100 : projection === null ? null : Math.min(100, projection);
  const runsOutAt =
    rate && projection != null && projection > 100 && last.usedPercent < 100
      ? last.at + (100 - last.usedPercent) / rate
      : null;
  return { key, ...last, start, rate, atReset, runsOutAt, history };
}
export type UsageLimit = ReturnType<typeof limitOf>;

export function usageOf(s: State, window: UsageWindow, now = Date.now()) {
  const today = labelDay(now),
    first = plus(today, 1 - window);
  const log = (s.usage ?? []).filter((r) => r.at <= now).sort((a, b) => a.at - b.at);
  const reports = log.filter((r) => labelDay(r.at) >= first);
  const dayMap = groups(reports, (r) => labelDay(r.at));
  const totals = (rows: UsageReport[], by: (r: UsageReport) => string) =>
    new Map(slices(rows, by).map((s) => [s.key, tokensIn(s.tokens)]));
  const days = dates(first, today).map((day) => {
    const rows = dayMap.get(day) ?? [];
    return {
      day,
      reports: rows,
      tokens: sum(rows),
      byKind: totals(rows, (r) => r.kind),
      byAgent: totals(rows, (r) => r.owner),
    };
  });
  const readings = log.flatMap((r) => {
    const l = r.limit;
    if (!l || l.resetAt <= now || l.resetAt - l.windowMinutes * 60000 > r.at) return [];
    return [{ ...l, at: r.at, owner: r.owner }];
  });
  const limits = [...groups(readings, (r) => JSON.stringify([r.owner, r.name, r.windowMinutes]))]
    .map(([key, readings]) => limitOf(key, readings))
    .sort((a, b) => a.windowMinutes - b.windowMinutes);
  const agents = slices(reports, (r) => r.owner);
  const agentRows =
    agents.length <= 8
      ? agents
      : [
          ...agents.slice(0, 7),
          ...slices(
            agents.slice(7).flatMap((a) => a.reports),
            () => "*others",
            () => agents.length - 7 + " others",
          ),
        ];
  const jobs = slices(
    reports.filter((r) => r.kind === "scheduled" && r.job),
    (r) => JSON.stringify([r.owner, r.job]),
  ).map((j) => {
    const first = j.reports[0];
    const known = j.reports.every((r) => r.session);
    return {
      ...j,
      name: first.job!,
      owner: first.owner,
      runs: known ? new Set(j.reports.map((r) => r.session)).size : null,
    };
  });
  const runs = slices(
    reports.filter((r) => r.session),
    (r) => JSON.stringify([r.owner, r.session]),
  ).map((run) => {
    const first = run.reports[0];
    const ids = new Set(run.reports.flatMap((r) => (r.cardId ? [r.cardId] : [])));
    const card = ids.size === 1 ? s.cards.find((c) => ids.has(c.id)) : undefined;
    const title = card ? latest(card).ask.title : (first.job ?? first.session!);
    return {
      ...run,
      title,
      owner: first.owner,
      session: first.session!,
      kind: first.kind,
      card,
      at: first.at,
    };
  });
  return {
    window,
    days,
    limits,
    reports,
    total: sum(reports),
    jobs,
    runs,
    agents,
    agentRows,
    kinds: slices(
      reports,
      (r) => r.kind,
      (k) => usageKinds[k],
    ),
    models: slices(reports, (r) => r.model),
    since: log.length ? labelDay(log[0].at) : null,
  };
}
export type UsageView = ReturnType<typeof usageOf>;

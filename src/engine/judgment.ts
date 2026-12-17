import { latest, status, type Ask, type Card, type Rank, type State } from "../core.ts";

const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
const minutes = { "2m": 2, "15m": 15, deep: 45 };
const tier = { now: 0, today: 1, week: 3, later: 4 };

export const arrival = (c: Card) => c.landing?.at ?? latest(c).askedAt;
export const withAgent = (c: Card) => {
  const phase = status(c);
  return phase === "queued" || phase === "received";
};

export function dates(c: Card) {
  const { due, answerBy } = latest(c).ask;
  // An answer already handed off has met its answer-by obligation.
  const answer = answerBy && status(c) === "waiting" ? Date.parse(answerBy) : Infinity;
  const deadline = due ? Date.parse(due) : Infinity;
  return { answer, deadline, needed: Math.min(answer, deadline) };
}

// Reserve time for reading the work behind the button, even on a short decision.
const reviewTerms = /\b(budget|contract|tax|investment|funding|legal)\b|\p{Sc}\s*\d/iu;
function sizeOf(a: Ask, rank?: Rank): Ask["effort"] {
  const given = rank?.effort ?? a.effort;
  if (given === "deep") return given;
  const { body } = a;
  const text =
    body.type === "review"
      ? body.draft
      : body.type === "decide"
        ? body.options.map((o) => [o.label, o.note].join(" ")).join(" ")
        : "";
  const material = a.highStakes || reviewTerms.test([a.title, a.brief, a.question, text].join(" "));
  if (body.type === "review" && (material || text.length >= 2000 || text.split(/\s+/).length >= 300))
    return "deep";
  if (material || text.length > 250 || (body.type === "decide" && body.options.length > 2)) return "15m";
  return given;
}

function urgency(c: Card, rank: Rank | undefined, now: number) {
  const { landing } = c;
  if (landing?.exact && landing.at <= now && now - landing.at < 12 * HOUR) return "Your reminder";
  const { needed, answer } = dates(c);
  if (needed <= now) return answer === needed ? "Answer overdue" : "Overdue";
  if (needed <= now + DAY) {
    if (answer === needed) return "Answer due within 24 hours";
    return needed < now + 3 * HOUR ? "Due within hours" : "Due within 24 hours";
  }
  if (rank?.verdict === "urgent") return "Urgent";
  return latest(c).ask.highStakes ? "High stakes" : null;
}

function currentGoal(s: State, now: number) {
  return !!s.goal && !s.goalStale && (s.reviewAt == null || s.reviewAt > now);
}

export function currentPlan(s: State, now: number) {
  return currentGoal(s, now) && (s.rankExpiresAt == null || s.rankExpiresAt > now);
}

/** A fresh planner pass can reassess a question filed under an older goal. */
export function facts(c: Card, s: State, now: number) {
  const { ask } = latest(c);
  const current = currentGoal(s, now);
  const rank = currentPlan(s, now) ? c.rank : undefined;
  const valid = current && (!!rank || ask.goalVersion === s.goalVersion);
  const effort = sizeOf(ask, rank);
  return {
    why: valid
      ? (rank?.why ?? ask.why)
      : current
        ? "Goal changed. Reassess this request."
        : "Review your goal to guide priorities.",
    effort,
    minutes: minutes[effort],
    impact: valid ? (rank?.impact ?? ask.impact) : null,
    aligned: valid && (rank?.aligned ?? ask.aligned),
    urgent: urgency(c, rank, now),
    blockedBy: rank?.blockedBy ?? null,
    valid,
  };
}

/** The planner orders comparable cards. Human commitments and real deadlines still win. */
export function ordered(s: State, now: number) {
  const cards = s.cards.filter((c) => status(c) === "waiting" && c.place !== "later" && !c.snooze);
  const current = currentPlan(s, now);
  return cards
    .map((card) => {
      const f = facts(card, s, now);
      const rank = current ? card.rank : undefined;
      const { needed } = dates(card);
      const dueSoon = needed <= now + 2 * DAY ? needed : Infinity;
      const key = [
        card.place === "first" ? 0 : 1,
        f.urgent ? 0 : 1,
        dueSoon,
        rank ? tier[rank.tier] : 2,
        card.place === "today" ? 0 : 1,
        rank?.order ?? Infinity,
        f.impact === "high" ? 0 : f.impact === "low" ? 2 : 1,
        f.aligned ? 0 : 1,
        latest(card).ask.unlocks ? 0 : 1,
      ];
      return { card, rank, dueSoon, key, ...f };
    })
    .sort((a, b) => {
      for (let i = 0; i < a.key.length; i++) {
        if (a.key[i] !== b.key[i]) return a.key[i] - b.key[i];
      }
      return a.card.id - b.card.id;
    });
}

export type Item = ReturnType<typeof ordered>[number];
export const cardOf = (item: Item) => item.card;

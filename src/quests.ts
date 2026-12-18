import { latest, status, type Card, type State } from "./core.ts";
import { currentPlan, dates, facts, substantial } from "./engine/judgment.ts";
import { facets } from "./filing.ts";

// Calendar labels are local. Parsing a bare YYYY-MM-DD as an instant would shift
// it into the previous day in some time zones.
export function localDate(now = Date.now()): string {
  const d = new Date(now);
  return [
    String(d.getFullYear()).padStart(4, "0"),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

export const EVENING_HOUR = 19;
export const DONT_MISS_DAYS = 7;

export function isEvening(now: number, hour = EVENING_HOUR): boolean {
  const h = new Date(now).getHours();
  return h >= hour || h < 6;
}

export function eveningStarts(now: number, hour = EVENING_HOUR): number {
  return isEvening(now, hour) ? now : new Date(now).setHours(hour, 0, 0, 0);
}

function matches(names: string[] | undefined, value: string | undefined) {
  const key = value?.trim().toLowerCase();
  return !!key && !!names?.some((name) => name.trim().toLowerCase() === key);
}

// The planner can bring a goal-related question through an area rule. The
// user's more specific filing by matter or by card always takes precedence.
export function isSide(s: State, c: Card, now?: number): boolean {
  if (c.side) return c.side === "side";
  const { matter, area } = facets(c);
  if (matches(s.sideMatters, matter)) return true;
  if (c.rank?.aligned && !s.goalStale && (now === undefined || currentPlan(s, now))) return false;
  return matches(s.sideAreas, area);
}

const picked = (c: Card) => c.place === "today" || c.place === "first";

export function sideQuests(s: State, now?: number): Card[] {
  return s.cards
    .filter((c) => status(c) === "waiting" && !picked(c) && isSide(s, c, now))
    .sort((a, b) => Number(a.place === "later") - Number(b.place === "later"));
}

export type DontMiss = { day: string; why: string; mine: boolean };

export function dontMiss(s: State, c: Card, now: number): DontMiss | null {
  if (status(c) !== "waiting") return null;
  const { needed } = dates(c);
  if (!c.missBy && !Number.isFinite(needed)) return null;

  // Advance by calendar days. Adding 168 hours skips or repeats dates near DST.
  const limit = new Date(now);
  limit.setHours(12, 0, 0, 0);
  limit.setDate(limit.getDate() + DONT_MISS_DAYS);
  const day = c.missBy ?? localDate(needed);
  if (day > localDate(limit.getTime())) return null;
  if (c.missBy) return { day, why: "You asked not to miss it", mine: true };

  // Overdue inferred dates already surface as urgent. Human reminders stay
  // until answered or cleared, even if the date has passed.
  const { ask } = latest(c);
  const impact = facts(c, s, now).impact ?? ask.impact;
  if (day < localDate(now) || impact === "low") return null;
  return { day, why: ask.ifWaits.split(/(?<=[.!?])\s+/)[0], mine: false };
}

export function awayFromDay(s: State, c: Card, now: number): boolean {
  if (status(c) !== "waiting" || picked(c) || c.pin != null || isEvening(now, s.eveningHour)) return false;
  if (!isSide(s, c, now)) return false;
  if (s.moveId === c.id && currentPlan(s, now) && c.place !== "later" && !c.rank?.blockedBy) return false;
  return !facts(c, s, now).urgent && !dontMiss(s, c, now);
}

export function isQuickWin(s: State, c: Card, now: number): boolean {
  if (status(c) !== "waiting") return false;
  const f = facts(c, s, now);
  if (!f.valid || f.urgent || f.blockedBy || f.impact === "high" || f.minutes > 15) return false;
  const { ask } = latest(c);
  const { body } = ask;
  if ((body.type === "review" && !body.email) || (body.type === "provide" && body.kind === "errand"))
    return false;
  return !substantial(ask);
}

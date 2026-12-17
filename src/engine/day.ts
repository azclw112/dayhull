import type { Card, State } from "../core.ts";
import { arrival, cardOf, currentPlan, ordered, withAgent, type Item } from "./judgment.ts";

const newest = (a: Card, b: Card) => arrival(b) - arrival(a) || b.id - a.id;

function needsToday({ urgent, rank, impact, aligned, dueSoon }: Item) {
  if (urgent) return true;
  // A worker can name a low-impact distraction even without a separate planner.
  if (!rank) return impact !== "low" || aligned || Number.isFinite(dueSoon);
  if (rank.verdict) return rank.verdict !== "can_wait";
  return rank.tier === "now" || rank.tier === "today";
}

/** Only human choices go in Today. Automatic priority fills spare places within Today. */
export function lanes(s: State, now: number) {
  const rows = ordered(s, now);
  const priority = rows.filter((x) => x.card.place === "first").map(cardOf);
  const picked = rows.filter((x) => x.card.place === "today");
  const auto = picked
    .filter((x) => Number.isFinite(x.dueSoon) || x.rank?.tier === "now")
    .sort((a, b) => a.dueSoon - b.dueSoon);
  priority.push(...auto.slice(0, Math.max(0, 3 - priority.length)).map(cardOf));
  const first = new Set(priority);
  const today = picked.map(cardOf).filter((c) => !first.has(c));

  const move = currentPlan(s, now) ? s.moveId : undefined;
  // One high-impact ask can lead without a planner when it serves the current goal.
  // Never reuse an old assessment or displace an imminent deadline.
  const queue = rows.filter((x) => x.card.place === "queue");
  const suggestion =
    !move && !queue.some((x) => x.rank || x.urgent || Number.isFinite(x.dueSoon))
      ? queue.find((x) => x.aligned && x.impact === "high" && !x.card.seenAt)?.card.id
      : undefined;
  const lead: Card[] = [],
    fresh: Card[] = [],
    seen: Card[] = [];
  const canWait: Card[] = [],
    undecided: Card[] = [];
  for (const row of rows) {
    const { card } = row;
    if (card.place !== "queue") continue;
    if (card.id === move || card.id === suggestion) lead.push(card);
    else if (needsToday(row)) (card.seenAt == null ? fresh : seen).push(card);
    else (card.seenAt == null ? canWait : undecided).push(card);
  }
  return {
    suggestion,
    priority,
    today,
    needsYou: [...lead, ...fresh.sort(newest), ...seen],
    canWait: canWait.sort(newest),
    undecided: undecided.sort((a, b) => newest(b, a)),
    held: s.cards.filter((c) => withAgent(c) && c.place !== "later"),
  };
}

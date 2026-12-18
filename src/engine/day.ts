import { status, type Card, type State } from "../core.ts";
import { awayFromDay, dontMiss, isQuickWin, sideQuests } from "../quests.ts";
import { arrival, cardOf, currentPlan, ordered, withAgent, type Item } from "./judgment.ts";

const newest = (a: Card, b: Card) => arrival(b) - arrival(a) || b.id - a.id;

function needsToday({ urgent, rank, impact, aligned, dueSoon }: Item) {
  if (urgent) return true;
  // A worker can name a low-impact distraction even without a separate planner.
  if (!rank) return impact !== "low" || aligned || Number.isFinite(dueSoon);
  if (rank.verdict) return rank.verdict !== "can_wait";
  return rank.tier === "now" || rank.tier === "today";
}

/** A recommendation is a view over the saved queue. It never relocates a card. */
export function quest(s: State, card: Card, now: number) {
  if (status(card) !== "waiting" || card.snooze) return;
  const live = currentPlan(s, now);
  if (card.id === s.moveId && live && !card.rank?.blockedBy && card.place !== "later") return "Main quest";
  if (card.place === "today" || card.place === "first") return;
  if (dontMiss(s, card, now)) return "Don't miss";
  if (
    card.place !== "later" &&
    !(live && card.rank?.blockedBy) &&
    !awayFromDay(s, card, now) &&
    isQuickWin(s, card, now)
  )
    return "Quick win";
}

/** The Today badge and unfiltered list count the same waiting cards, including
 * protected dates that can surface from Later without moving the card. */
export function visibleToday(s: State, card: Card, now: number) {
  return (
    status(card) === "waiting" &&
    !card.snooze &&
    !awayFromDay(s, card, now) &&
    (card.place !== "later" || quest(s, card, now) === "Don't miss")
  );
}

/** Automatic priority fills spare places among the user's picks. Every other
 * visible question has one home, even when it fits multiple categories. */
export function lanes(s: State, now: number) {
  const labels = new Map(s.cards.map((c) => [c, quest(s, c, now)]));
  const mainQuest = s.cards.find((c) => labels.get(c) === "Main quest") ?? null;
  const missed = s.cards.filter((c) => labels.get(c) === "Don't miss");
  const sides = sideQuests(s, now).filter((c) => c !== mainQuest);
  const all = ordered(s, now);
  const rows = all.filter((x) => !labels.get(x.card) && !awayFromDay(s, x.card, now));
  const wins = all.filter((x) => labels.get(x.card) === "Quick win").map(cardOf);
  const quickWins = [...wins.filter((c) => !c.seenAt).sort(newest), ...wins.filter((c) => c.seenAt != null)];
  const priority = rows.filter((x) => x.card.place === "first").map(cardOf);
  const picked = rows.filter((x) => x.card.place === "today");
  const auto = picked
    .filter((x) => Number.isFinite(x.dueSoon) || x.rank?.tier === "now")
    .sort((a, b) => a.dueSoon - b.dueSoon);
  priority.push(...auto.slice(0, Math.max(0, 3 - priority.length)).map(cardOf));
  const first = new Set(priority);
  const today = picked.map(cardOf).filter((c) => !first.has(c));

  // One high-impact ask can lead without a planner when it serves the current goal.
  // Never reuse an old assessment or displace an imminent deadline.
  const queue = rows.filter((x) => x.card.place === "queue");
  const suggestion =
    !mainQuest && !missed.length && !queue.some((x) => x.rank || x.urgent || Number.isFinite(x.dueSoon))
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
    if (card.id === suggestion) lead.push(card);
    else if (needsToday(row)) (card.seenAt == null ? fresh : seen).push(card);
    else (card.seenAt == null ? canWait : undecided).push(card);
  }
  return {
    mainQuest,
    dontMiss: missed,
    quickWins,
    sideQuests: sides,
    suggestion,
    priority,
    today,
    needsYou: [...lead, ...fresh.sort(newest), ...seen],
    canWait: canWait.sort(newest),
    undecided: undecided.sort((a, b) => newest(b, a)),
    held: s.cards.filter((c) => withAgent(c) && c.place !== "later"),
  };
}

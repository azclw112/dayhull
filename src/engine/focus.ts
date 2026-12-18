import { latest, type Card, type State } from "../core.ts";
import { arrival, cardOf, ordered, type Item } from "./judgment.ts";
import { awayFromDay } from "../quests.ts";
import { quest } from "./day.ts";

export type Block = { id: number; start: number; end: number };

/** Pins refer to the full ready list, even when a tighter window changes what fits. */
function sequence(items: Item[]) {
  const free = items.filter((x) => x.card.pin == null);
  const pinned = items.filter((x) => x.card.pin != null).sort((a, b) => a.card.pin! - b.card.pin!);
  for (const x of pinned) free.splice(x.card.pin!, 0, x);
  return free;
}

const placed = (c: Card) => c.pin != null || c.place === "first";
const returned = (x: Item) => !placed(x.card) && x.card.seenAt == null && latest(x.card).revision > 1;

/** A returned revision should be visible without displacing settled deep work. */
function pickNow(fitting: Item[], alerts: Set<Item>) {
  const settled = fitting.filter((x) => !alerts.has(x));
  const first = settled[0] ?? fitting[0];
  if (!first || !returned(first)) return first;
  const ongoing = settled.find((x) => !returned(x));
  return ongoing?.effort === "deep" ? ongoing : first;
}

/**
 * Fit work into one uninterrupted window. A smaller card may fill the remaining
 * gap without changing the saved order. This projection never moves a card.
 */
export function focus(s: State, minutes: number, now: number, block?: Block) {
  // Preserve a running block across the end of the evening, even when the
  // card would otherwise disappear until the next evening.
  const activeId = block && block.start <= now && now < block.end ? block.id : undefined;
  const rows = ordered(s, now).filter((x) => x.card.id === activeId || !awayFromDay(s, x.card, now));
  const blocked = rows.filter((x) => x.blockedBy).map(cardOf);
  const ready = sequence(rows.filter((x) => !x.blockedBy));
  const active = ready.find((x) => x.card.id === activeId);
  const budget = Number.isFinite(minutes) ? Math.max(0, minutes) : 0;
  const alerts = new Set<Item>();
  const held: Card[] = [];
  const available: Item[] = [];
  for (const x of ready) {
    const { card } = x;
    const incoming = card.seenAt == null && !placed(card) && x !== active;
    if (incoming && x.urgent) alerts.add(x);
    else if (active && block && incoming && arrival(card) >= block.start) {
      held.push(card);
      continue;
    }
    available.push(x);
  }

  const first =
    active ??
    pickNow(
      available.filter((x) => x.minutes <= budget),
      alerts,
    );
  if (first) alerts.delete(first);
  const next: Card[] = [],
    below: Card[] = [],
    quick: Card[] = [];
  // A block already in progress reserves just its remaining minutes.
  let used =
    active && block ? Math.min(budget, Math.ceil((block.end - now) / 60_000)) : (first?.minutes ?? 0);
  for (const x of alerts) {
    if (used + x.minutes <= budget) used += x.minutes;
  }
  for (const x of available) {
    if (alerts.has(x)) continue;
    if (x !== first) {
      if (used + x.minutes > budget) {
        below.push(x.card);
        continue;
      }
      next.push(x.card);
      used += x.minutes;
    }
    if (!active && !placed(x.card) && quest(s, x.card, now) === "Quick win") quick.push(x.card);
  }

  return {
    now: first?.card ?? null,
    justIn: [...alerts].map(cardOf),
    next,
    below,
    blocked,
    held,
    used,
    order: ready.map((x) => x.card.id),
    quick,
  };
}

import { status, type Card, type State } from "../../core.ts";
import { facts, focus, type Block } from "../../engine/index.ts";
import { localDate } from "../../brief.ts";
import { clockLabel, schedule } from "../briefs/schedule.ts";
import { dates } from "../../engine/judgment.ts";
import { quest } from "../../engine/day.ts";

export type Window = { start: number; end: number };
const minute = 60_000;
export const dayStart = (now: number) => new Date(now).setHours(0, 0, 0, 0);
export const dayEnd = (now: number) => new Date(now).setHours(24, 0, 0, 0);

// These are explicit openings on the local calendar day. A gap even a minute
// long matters for deep work. Overlapping inputs must not count twice.
export function openings(windows: Window[], now: number) {
  const merged: Window[] = [];
  const end = dayEnd(now);
  for (const slot of windows
    .map((w) => ({ start: Math.max(now, w.start), end: Math.min(end, w.end) }))
    .filter((w) => w.start < w.end)
    .sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && slot.start <= last.end) last.end = Math.max(last.end, slot.end);
    else merged.push(slot);
  }
  return merged;
}
export function localTime(now: number, value: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return NaN;
  const [h, m] = value.split(":").map(Number);
  const d = new Date(now);
  d.setHours(h, m, 0, 0);
  return d.getHours() === h && d.getMinutes() === m ? +d : NaN;
}

// Only suggest known gaps between timed items in today's saved brief. A
// missing end is not evidence that the next minutes are free.
export function briefGaps(s: State, now: number) {
  const slots = s.briefs?.find((b) => b.date === localDate(now))?.slots;
  if (!slots) return [];
  const gaps: { start: string; end: string }[] = [];
  let end: number | undefined;
  let until = 0;
  for (const e of schedule(slots).events) {
    if (end !== undefined && e.from - end >= 5 && localTime(now, clockLabel(e.from)) > now) {
      gaps.push({ start: clockLabel(end), end: clockLabel(e.from) });
    }
    until = Math.max(until, e.to);
    end = e.slot.end ? until : undefined;
  }
  return gaps;
}

export type Plan = ReturnType<typeof focus> & {
  ledger: number[];
  slots: Map<number, Window>;
  free: number;
  timed: boolean;
};

// User pins always live in the complete stack. Project those positions onto
// a filtered view without overwriting them or changing any card history.
function projection(s: State, cards: Card[], now: number) {
  const ledger = focus(s, 0, now).order;
  const shown = new Set(cards.map((c) => c.id));
  const positions = new Map(ledger.filter((id) => shown.has(id)).map((id, i) => [id, i]));
  const state = { ...s, cards: cards.map((c) => (c.pin == null ? c : { ...c, pin: positions.get(c.id) })) };
  return { state, ledger };
}

export function todayPlan(
  s: State,
  cards: Card[],
  now: number,
  minutes: number,
  windows?: Window[],
  block?: Block,
): Plan {
  const timed = !!windows && !block;
  const gaps = timed ? openings(windows!, now) : [];
  const current = gaps[0]?.start === now ? (gaps[0].end - now) / minute : 0;
  const { state, ledger } = projection(s, cards, now);
  const base = focus(state, timed ? current : minutes, now, block);
  const originals = new Map(cards.map((c) => [c.id, c]));
  const original = (c: Card) => originals.get(c.id)!;
  const plan: Plan = {
    ...base,
    ledger,
    timed,
    slots: new Map(),
    now: base.now && original(base.now),
    justIn: base.justIn.map(original),
    next: base.next.map(original),
    quick: base.quick.map(original),
    below: base.below.map(original),
    held: base.held.map(original),
    blocked: base.blocked.map(original),
    free: timed ? gaps.reduce((n, w) => n + Math.floor((w.end - w.start) / minute), 0) : minutes,
  };
  if (!timed) return plan;
  // Preserve urgent arrivals even if all the remaining gaps are too short.
  // A shorter, lower-ranked question may fit earlier than a longer one.
  const head = [...(plan.now ? [plan.now] : []), ...plan.justIn];
  const top = new Set(head.map((c) => c.id));
  const rest = plan.order.filter((id) => !top.has(id)).map((id) => originals.get(id)!);
  plan.used = 0;
  plan.quick = [];
  for (const card of [...head, ...rest]) {
    const f = facts(card, s, now);
    const length = f.minutes * minute;
    const slot = gaps.find((w) => w.start + length <= w.end);
    if (!slot) continue;
    plan.slots.set(card.id, { start: slot.start, end: slot.start + length });
    slot.start += length;
    plan.used += f.minutes;
    if (card.pin == null && quest(s, card, now) === "Quick win") plan.quick.push(card);
  }
  const start = (c: Card) => plan.slots.get(c.id)!.start;
  plan.next = rest.filter((c) => plan.slots.has(c.id)).sort((a, b) => start(a) - start(b));
  plan.below = rest.filter((c) => !plan.slots.has(c.id));
  return plan;
}

export function timingWarning(plan: Plan, c: Card, now: number) {
  const slot = plan.slots.get(c.id);
  const due = dates(c).needed;
  if (slot && slot.end > due) return due <= now ? "Already overdue" : "This slot finishes after the deadline";
  if (plan.below.includes(c) || (plan.timed && !slot)) {
    if (due <= now) return "Overdue and outside your available time";
    if (due <= now + 86400000) return "Due within 24 hours and outside your available time";
    if (c.pin != null) return "Pinned, but outside your available time";
    if (plan.justIn.includes(c)) return "No uninterrupted opening left";
  }
}

// Timed projections may put two visible neighbors in reverse priority order.
// Anchor the move in the full order, adjusting for removing the source first.
export function placeOnto(plan: Plan, moving: number, target: number) {
  const visible = [...(plan.now ? [plan.now] : []), ...plan.justIn, ...plan.next, ...plan.below].map(
    (c) => c.id,
  );
  const from = visible.indexOf(moving),
    to = visible.indexOf(target);
  const source = plan.ledger.indexOf(moving),
    anchor = plan.ledger.indexOf(target);
  if (from < 0 || to < 0 || from === to || source < 0 || anchor < 0) return null;
  return anchor - Number(source < anchor) + Number(from < to);
}

export function unresolved(s: State, ids: readonly number[]) {
  const byId = new Map(s.cards.map((c) => [c.id, c]));
  return ids.flatMap((id) => {
    const c = byId.get(id);
    return c && status(c) === "waiting" && c.place !== "later" && !c.seenAt && !c.snooze ? [c] : [];
  });
}

export function sweepDate(now: number) {
  const d = new Date(now);
  d.setDate(d.getDate() - ((d.getDay() + 2) % 7));
  d.setHours(14, 0, 0, 0);
  if (+d > now) d.setDate(d.getDate() - 7);
  return +d;
}

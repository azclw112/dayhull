import { facets } from "../../filing.ts";
import { latest, status, type Card, type State } from "../../core.ts";
import { dates, withAgent, DAY } from "../../engine/judgment.ts";
import { failedLaunches } from "../../notifications.ts";

export function dayStart(at: number, offset = 0) {
  const date = new Date(at);
  return date.setHours(offset * 24, 0, 0, 0);
}

export function search(cards: Card[], query: string, area = "") {
  const term = query.trim().toLowerCase();
  return cards.filter((c) => {
    const a = latest(c).ask,
      filed = facets(c);
    if (area && area !== filed.area) return false;
    return (
      !term ||
      ["#" + c.id, c.owner, filed.area, filed.stream, filed.matter, a.title, c.progress, a.question]
        .join(" ")
        .toLowerCase()
        .includes(term)
    );
  });
}

export function byOwner(cards: Card[]) {
  const grouped = new Map<string, Card[]>();
  for (const card of cards) {
    if (!grouped.has(card.owner)) grouped.set(card.owner, []);
    grouped.get(card.owner)!.push(card);
  }
  return [...grouped.entries()];
}

export function lastUpdate(c: Card) {
  const r = latest(c);
  const note = c.notes?.filter((n) => n.author === c.owner && (n.revision ?? 1) === r.revision).at(-1);
  return Math.max(c.progressAt ?? 0, note?.at ?? 0, r.receivedAt ?? r.answeredAt ?? r.askedAt);
}

// Only the human's own follow-up moves. A hard deadline always stays visible.
export function needsPush(s: State, cards: Card[], now: number) {
  const failed = new Map(failedLaunches(s).map((e) => [e.card?.id, e]));
  const reasons = new Map<number, string>();
  for (const c of cards) {
    if (!withAgent(c) || c.stoppedAt !== undefined) continue;
    const queued = status(c) === "queued";
    let why = "";
    if (failed.has(c.id))
      why = failed.get(c.id)?.unconfirmed ? "Session ended without pickup" : "The last launch failed";
    else if (dates(c).deadline <= now) why = "Deadline passed";
    else if (c.followUpAt != null) {
      if (c.followUpAt <= now) why = "Follow-up due";
    } else if (c.checkAt != null) {
      if (c.checkAt <= now) why = "Missed check-in";
    } else if (queued && now - latest(c).answeredAt! >= DAY) why = "No pickup in 24 hours";
    else if (!queued && now - lastUpdate(c) >= 7 * DAY) why = "No update in a week";
    if (why) reasons.set(c.id, why);
  }
  return reasons;
}

// Compare the same local time on each day, accounting for a handoff's earlier
// rounds. No week-over-week claim before the board's first recorded event.
export function historyCounts(cards: Card[], now: number) {
  const first = new Date(now);
  first.setDate(first.getDate() - 7);
  if (!cards.some((c) => c.history[0].askedAt <= +first)) return;
  return Array.from({ length: 8 }, (_, i) => {
    const date = new Date(now);
    const at = date.setDate(date.getDate() + i - 7);
    let queued = 0,
      received = 0;
    for (const c of cards) {
      if (c.droppedAt != null && c.droppedAt <= at) continue;
      const round = c.history.filter((r) => r.askedAt <= at).at(-1);
      if (
        !round ||
        round.answeredAt == null ||
        round.answeredAt > at ||
        (round.finishedAt != null && round.finishedAt <= at)
      )
        continue;
      if (round.receivedAt != null && round.receivedAt <= at) received++;
      else queued++;
    }
    return { queued, received };
  });
}

export type Entry = { card: Card; at: number; label: string };
export function schedule(cards: Card[]) {
  const entries: Entry[] = [];
  for (const card of cards) {
    if (!withAgent(card) && status(card) !== "waiting") continue;
    const { answer, deadline } = dates(card);
    const add = (at: number, label: string) => entries.push({ card, at, label });
    if (withAgent(card) && card.stoppedAt === undefined) {
      if (card.followUpAt != null) add(card.followUpAt, "Follow-up");
      else if (card.checkAt != null) add(card.checkAt, "Check-in");
    }
    if (card.snooze) add(card.snooze.until, card.snooze.exact ? "Reminder" : "Back from Later");
    if (Number.isFinite(answer)) add(answer, "Answer by");
    if (Number.isFinite(deadline) && deadline !== answer) add(deadline, "Due");
  }
  return entries.sort((a, b) => a.at - b.at);
}

export function chatDraft(cards: Card[]) {
  // Keep the draft in the same owner's context. Never include other agents' work.
  const refs = cards.map((c) => "#" + c.id).join(", ");
  if (refs.length > 3800)
    return "Please review your open cards. What progress have you made and what do you need from me?";
  return (
    "Could you check " + refs + " and tell me what changed, what’s blocked and when I should check back?"
  );
}

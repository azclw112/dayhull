import { latest, status, type Card, type State } from "../core.ts";
import { dates, DAY, withAgent } from "./judgment.ts";

type Group = { label: string; cards: Card[] };

/** Local calendar boundaries keep tomorrow correct through daylight saving changes. */
function midnight(now: number, offset: number) {
  const day = new Date(now);
  return day.setHours(24 * offset, 0, 0, 0);
}

const group = (label: string): Group => ({ label, cards: [] });
const nonempty = (row: Group) => row.cards.length > 0;

/** Set-aside questions show once, at the earliest of their deadline and return. */
export function later(s: State, now: number): Group[] {
  const overdue = group("Overdue"),
    today = group("Today"),
    tomorrow = group("Tomorrow");
  const week = group("In 2–6 days"),
    after = group("Later");
  const waiting = group("Waiting for a reply"),
    undated = group("No date");
  const tomorrowStart = midnight(now, 1),
    afterTomorrow = midnight(now, 2),
    nextWeek = midnight(now, 7);
  const rows = s.cards
    .filter((c) => (c.place === "later" || c.snooze) && (status(c) === "waiting" || withAgent(c)))
    .map((card) => ({ card, at: Math.min(card.snooze?.until ?? Infinity, dates(card).needed) }))
    .sort((a, b) => a.at - b.at);
  for (const { card, at } of rows) {
    if (withAgent(card)) waiting.cards.push(card);
    else if (!Number.isFinite(at)) undated.cards.push(card);
    else if (at <= now) overdue.cards.push(card);
    else if (at < tomorrowStart) today.cards.push(card);
    else if (at < afterTomorrow) tomorrow.cards.push(card);
    else if (at < nextWeek) week.cards.push(card);
    else after.cards.push(card);
  }
  return [overdue, today, tomorrow, week, after, waiting, undated].filter(nonempty);
}

export function team(s: State, now: number): Group[] {
  const overdue = group("Overdue"),
    soon = group("Next 24 hours");
  const upcoming = group("Upcoming checks and deadlines");
  const queued = group("Awaiting receipt"),
    received = group("Received");
  const rows = s.cards
    .filter(withAgent)
    .map((card) => ({
      card,
      at: Math.min(card.followUpAt ?? card.checkAt ?? Infinity, dates(card).deadline),
    }))
    .sort((a, b) => a.at - b.at);
  for (const { card, at } of rows) {
    if (at <= now) overdue.cards.push(card);
    else if (at <= now + DAY) soon.cards.push(card);
    else if (Number.isFinite(at)) upcoming.cards.push(card);
    else if (status(card) === "queued") queued.cards.push(card);
    else received.cards.push(card);
  }
  return [overdue, soon, upcoming, queued, received].filter(nonempty);
}

const stamp = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

type Slip = { key: string; card: Card; why: string };

/** A changed date, revision or stage deserves another look, even if an old alert was read. */
export function slips(s: State, now: number): Slip[] {
  const items: (Slip & { at: number })[] = [];
  for (const card of s.cards) {
    const phase = status(card);
    if (phase === "finished" || phase === "dropped") continue;
    const { answer, deadline, needed } = dates(card);
    const add = (kind: string, at: number, why: string) => {
      const key = [card.id, latest(card).revision, kind, at].join(":");
      items.push({ key, card, why, at });
    };
    if (withAgent(card) && card.followUpAt != null && card.followUpAt <= now)
      add("followUp", card.followUpAt, "Time to follow up with " + card.owner);
    if (withAgent(card) && card.followUpAt == null && card.checkAt != null && card.checkAt <= now)
      add("check", card.checkAt, `${card.owner} was due to check in ${stamp(card.checkAt)}`);

    const away = withAgent(card) || card.place === "later" || !!card.snooze;
    const missedOnReturn = card.snooze && card.snooze.until > needed && needed > now;
    if (answer <= now) add("answer", answer, `${card.owner} needed your answer by ${stamp(answer)}`);
    if (deadline <= now && deadline !== answer) add("due", deadline, `Due date passed ${stamp(deadline)}`);
    else if (away && deadline > now && deadline <= now + DAY && !(missedOnReturn && deadline === needed))
      add("soon", deadline, `Due ${stamp(deadline)}`);

    if (card.snooze && missedOnReturn) {
      const kind = needed === answer ? "your answer is needed" : "the deadline";
      add(`return-${card.snooze.until}`, needed, `Returns after ${kind} on ${stamp(needed)}`);
    } else if (away && answer > now && answer < deadline && answer <= now + DAY) {
      add("reply", answer, `Answer needed by ${stamp(answer)}`);
    }
  }
  return items.sort((a, b) => a.at - b.at).map(({ key, card, why }) => ({ key, card, why }));
}

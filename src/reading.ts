// The last open and a count are enough for the row. No browsing history log.
export type Reading = { count: number; at: number; revision: number };
export function visit(previous: Reading | undefined, at: number, revision: number): Reading {
  const repeat = previous && at - previous.at < 10 * 60_000;
  return { at, revision, count: (previous?.count ?? 0) + (repeat ? 0 : 1) };
}
function day(at: number, now: number) {
  const d = new Date(at),
    today = new Date(now);
  // Compare local calendar days. Weekends that change the clock can have 23 or 25 hours.
  const key = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const days = (key(today) - key(d)) / 86_400_000;
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  return d.toLocaleDateString(
    "en-GB",
    days > 1 && days < 7 ? { weekday: "short" } : { day: "numeric", month: "short" },
  );
}
export function readLabel(opened: Reading | undefined, fresh: boolean, revision: number, now: number) {
  if (fresh) {
    if (!opened) return "New";
    return revision !== opened.revision ? "Changed since you looked" : "Unread";
  }
  if (!opened) return null;
  const n = opened.count;
  return "Read " + (n === 1 ? "once" : n === 2 ? "twice" : n + " times") + ", last " + day(opened.at, now);
}
export function timeLeft(minutes: number) {
  return (
    (minutes === 45 ? "30–45" : minutes === 15 ? "10–15" : minutes === 3 ? "2–3" : "~" + minutes) +
    " min left"
  );
}

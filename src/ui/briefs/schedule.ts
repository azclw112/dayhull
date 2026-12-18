import { localDate, type Brief } from "../../brief.ts";
export type BriefSlot = NonNullable<Brief["slots"]>[number];
export const clockLabel = (m: number) =>
  String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
const minutes = (value: string) => {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
};
const slotMinutes = (slot: BriefSlot) => {
  const from = minutes(slot.start);
  return { from, to: slot.end ? minutes(slot.end) : from };
};
const plain = (s: string) => s.trim();

export const firstSentence = (what: string) => plain(what).split(/(?<=[.!?])\s/)[0] ?? "";

export function schedule(slots: BriefSlot[]) {
  const events = slots
    .map((slot) => ({ slot, ...slotMinutes(slot) }))
    .sort((a, b) => a.from - b.from || b.to - a.to);
  let booked = 0,
    until = 0;
  for (const { from, to } of events) {
    booked += Math.max(0, to - Math.max(from, until));
    until = Math.max(until, to);
  }
  return { events, booked };
}
export function localMinute(date: string, now: number) {
  const d = new Date(now);
  return localDate(now) === date ? d.getHours() * 60 + d.getMinutes() : null;
}

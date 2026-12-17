import { z } from "zod";
import type { State } from "./core.ts";

// Calendar dates and clock times are board-local labels. Keep them out of UTC conversions.
export function localDate(now = Date.now()): string {
  const d = new Date(now);
  return [
    String(d.getFullYear()).padStart(4, "0"),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM in local time.");
// Briefs are plain text. The library never fetches resources or renders markup.
const link = /(?:\b[a-z][a-z\d+.-]*:\/\/|\b(?:www\.|mailto:)|\]\s*\(|<(?:a|img)\b)/i;
const plain = (limit: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(limit)
    .refine((text) => !link.test(text), "Use plain text without links or attachments.");
const line = plain(280);
const slot = z
  .strictObject({ start: time, end: time.optional(), what: line })
  .refine(({ start, end }) => !end || end > start, "The end must be later on the same day.");

export const briefInput = z.strictObject({
  date: z.iso.date().describe("Local calendar date in YYYY-MM-DD format."),
  goalVersion: z.number().int().nonnegative(),
  lead: line,
  slots: z.array(slot).max(24).optional(),
  sections: z
    .array(z.strictObject({ title: line, text: plain(4000) }))
    .min(1)
    .max(8),
});

export type Brief = z.infer<typeof briefInput> & { at: number; goal: string };

// A retry can recover the original receipt even if the goal has since changed.
export function addBrief(s: State, raw: unknown, now = Date.now()): Brief {
  const input = briefInput.parse(raw);
  const existing = s.briefs?.find((b) => b.date === input.date);
  if (existing) {
    const { at, goal, ...saved } = existing;
    if (JSON.stringify(saved) === JSON.stringify(input)) return existing;
    throw Error(`The brief for ${input.date} is already saved and cannot be replaced.`);
  }
  if (!s.goal || s.goalStale || (s.reviewAt !== undefined && s.reviewAt <= now))
    throw Error("Confirm the current goal before saving a brief.");
  if (input.goalVersion !== s.goalVersion) throw Error("The goal changed. Read the current goal again.");
  const brief = { ...input, at: now, goal: s.goal };
  (s.briefs ??= []).push(brief);
  s.version++;
  return brief;
}

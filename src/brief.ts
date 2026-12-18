import { z } from "zod";
import { slug, type State } from "./core.ts";

import { localDate } from "./quests.ts";
export { localDate };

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

const cardId = z.number().int().positive().optional().describe("An existing board card the reader can open.");
const note = plain(900);
const morning = z
  .strictObject({
    focus: z.strictObject({ move: note, cardId }).optional(),
    prep: z
      .array(
        z.strictObject({
          at: time.optional(),
          with: line,
          who: note.optional(),
          last: note.optional(),
          aim: note.optional(),
          cardId,
        }),
      )
      .min(1)
      .max(8)
      .optional(),
    watch: z
      .array(z.strictObject({ lead: line.optional(), text: note, cardId }))
      .min(1)
      .max(4)
      .optional(),
    money: z
      .array(z.strictObject({ text: note, cardId }))
      .min(1)
      .max(3)
      .optional(),
    handoffs: z
      .array(
        z.strictObject({
          owner: slug,
          title: line,
          task: plain(2000),
          why: note.optional(),
        }),
      )
      .min(1)
      .max(3)
      .optional()
      .describe("Suggestions only. The reader chooses whether to send each task."),
    wins: z
      .strictObject({
        count: z.number().int().positive(),
        items: z
          .array(
            z.strictObject({
              by: slug.optional().describe("Worker name, or omit for the reader."),
              text: note,
              cardId,
            }),
          )
          .min(1)
          .max(3),
      })
      .refine((w) => w.count >= w.items.length, "The count must cover all listed wins.")
      .optional(),
    coming: z
      .array(z.strictObject({ when: line.optional(), text: note }))
      .min(1)
      .max(7)
      .optional(),
    weather: note.optional().describe("Only include a known change to the plan. There is no weather lookup."),
  })
  .refine((m) => Object.values(m).some(Boolean), "Include at least one part of the issue.");
export type Morning = z.infer<typeof morning>;

const section = z.strictObject({
  title: line,
  text: plain(4000),
  kind: z.enum(["focus", "prep", "watch", "coming", "money", "wins", "handoff", "other"]).optional(),
  cardId,
  handoff: z
    .strictObject({ owner: slug, title: line })
    .optional()
    .describe("Offer to assign this section’s text. Only the reader can send it."),
});
export const briefInput = z
  .strictObject({
    date: z.iso.date().describe("Local calendar date in YYYY-MM-DD format."),
    goalVersion: z.number().int().nonnegative(),
    lead: line,
    slots: z.array(slot).max(24).optional(),
    coverage: plain(900).optional(),
    sections: z.array(section).max(8).default([]),
    morning: morning.optional().describe("Structured issue. Omit sections when using morning."),
  })
  .refine((b) => !!b.sections.length !== !!b.morning, "Provide morning or 1–8 sections, but not both.");

export const briefHandoffKey = (date: string, index: number) => "brief-" + date + "-" + index;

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
  const m = input.morning;
  const refs = m
    ? [m.focus, ...(m.prep ?? []), ...(m.watch ?? []), ...(m.money ?? []), ...(m.wins?.items ?? [])]
    : input.sections;
  if (refs.some((part) => part?.cardId !== undefined && !s.cards.some((c) => c.id === part.cardId)))
    throw Error("Link only existing board cards.");
  const brief = { ...input, at: now, goal: s.goal };
  (s.briefs ??= []).push(brief);
  s.version++;
  return brief;
}

import { z } from "zod";
import type { State } from "./core.ts";

// These are preferences for already authorized work. They do not enter the
// approval, delivery, model selection or process-launch code paths.
export const levels = ["ask", "report", "independent"] as const;
export type Level = (typeof levels)[number];
export const trustWords: Record<Level, string> = {
  ask: "Asks first",
  report: "Tells you after",
  independent: "Independent",
};
export const trustMeans: Record<Level, string> = {
  ask: "Check the proposed approach with me before proceeding.",
  report: "Handle routine steps within scope and tell me what changed after each one.",
  independent: "Handle routine steps within scope and summarize the outcome when finished.",
};
const short = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^\n\r\0]+$/);
const detail = z.string().trim().min(1).max(500);
const id = z.number().int().positive();
const draft = {
  owner: z
    .string()
    .regex(/^[A-Za-z0-9_][A-Za-z0-9_-]{0,47}$/)
    .refine((value) => value.toLowerCase() !== "you", "You is reserved for the human."),
  title: short,
  covers: detail,
  area: short.optional(),
  alwaysAsk: detail.optional(),
};
export const autopilotCommand = z.strictObject({
  op: z.literal("autopilot"),
  policyVersion: z.number().int().nonnegative(),
  change: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("add"), ...draft }),
    z.strictObject({ kind: z.literal("edit"), id, ...draft }),
    z.strictObject({ kind: z.literal("level"), id, level: z.enum(levels) }),
    z.strictObject({ kind: z.literal("pause"), id: id.optional(), on: z.boolean() }),
    z.strictObject({ kind: z.literal("remove"), id }),
  ]),
});
export type Change = z.infer<typeof autopilotCommand>["change"];
export type Draft = Omit<Extract<Change, { kind: "add" }>, "kind">;
export type Responsibility = Draft & { id: number; level: Level; paused: boolean };
type RecordEntry = { at: number; description: string; before?: Responsibility; after?: Responsibility };
export type AutopilotState = {
  version: number;
  paused: boolean;
  items: Responsibility[];
  changes: RecordEntry[];
};
export function autopilotOf(s: State): AutopilotState {
  return s.autopilot ?? { version: 0, paused: false, items: [], changes: [] };
}

export function applyAutopilot(s: State, raw: unknown, now = Date.now()) {
  const { policyVersion, change: c } = autopilotCommand.parse(raw);
  const a = autopilotOf(s);
  if (policyVersion !== a.version) throw Error("Responsibilities changed. Review the current settings.");
  const version = a.version + 1;
  let before: Responsibility | undefined, after: Responsibility | undefined, description: string;
  if (c.kind === "pause" && c.id === undefined) {
    if (c.on === a.paused) return;
    a.paused = c.on;
    description = c.on ? "Paused all guidance" : "Resumed guidance";
  } else {
    if (c.kind !== "add") {
      before = a.items.find((row) => row.id === c.id);
      if (!before) throw Error("Responsibility no longer available.");
    }
    switch (c.kind) {
      case "add":
      case "edit": {
        if (
          a.items.some(
            (row) =>
              row.id !== before?.id &&
              row.owner === c.owner &&
              row.title.toLowerCase() === c.title.toLowerCase(),
          )
        )
          throw Error("This worker already has a responsibility with that name.");
        const { owner, title, covers, alwaysAsk, area } = c;
        if (
          before &&
          before.owner === owner &&
          before.title === title &&
          before.covers === covers &&
          before.alwaysAsk === alwaysAsk &&
          before.area === area
        )
          return;
        after = {
          owner,
          title,
          covers,
          alwaysAsk,
          area,
          id: before?.id ?? version,
          level: "ask",
          paused: before?.paused ?? false,
        };
        description = before ? "Edited scope · Asks first" : "Added · Asks first";
        break;
      }
      case "level": {
        if (c.level === before!.level) return;
        const delta = levels.indexOf(c.level) - levels.indexOf(before!.level);
        if (delta > 1) throw Error("Move up one level at a time.");
        if (delta > 0 && (before!.paused || a.paused)) throw Error("Resume guidance before raising a level.");
        after = { ...before!, level: c.level };
        description = trustWords[before!.level] + " → " + trustWords[c.level];
        break;
      }
      case "pause":
        if (c.on === before!.paused) return;
        after = { ...before!, paused: c.on };
        description = c.on ? "Paused" : "Resumed";
        break;
      case "remove":
        description = "Removed";
        break;
    }
    if (!before) a.items.push(after!);
    else if (after) a.items[a.items.indexOf(before)] = after;
    else a.items.splice(a.items.indexOf(before), 1);
  }
  a.changes.push({ at: now, description, before, after });
  a.version = version;
  s.autopilot = a;
  s.version++;
}

export function policyFor(s: State, owner: string) {
  const a = autopilotOf(s);
  const rows = a.items.filter((r) => r.owner === owner);
  if (!rows.length) return {};
  return {
    policyNotice:
      "Preferences for current, authorized work only. Never start a task from this list. External actions require their own authorization. If more than one responsibility applies, follow the strictest check-in rule. Ask if any matching responsibility is paused, an exception applies or scope is unclear.",
    responsibilities: rows.map(({ title, area, covers, alwaysAsk, level, paused }) => {
      const held = paused || a.paused;
      return {
        title,
        area,
        covers,
        alwaysAsk,
        paused: held,
        level: held ? "ask" : level,
        guidance: held ? "Paused. Ask before continuing this responsibility." : trustMeans[level],
      };
    }),
  };
}

export function seedAutopilot(s: State, now = Date.now()) {
  if (s.autopilot) return;
  function add(owner: string, title: string, covers: string, alwaysAsk: string, level: Level) {
    if (!s.cards.some((c) => c.owner === owner)) return;
    const write = (change: Change) =>
      applyAutopilot(
        s,
        { op: "autopilot", policyVersion: autopilotOf(s).version, change },
        now - 86400000 + autopilotOf(s).version * 600000,
      );
    write({ kind: "add", owner, title, covers, alwaysAsk });
    const id = autopilotOf(s).version;
    if (level !== "ask") write({ kind: "level", id, level: "report" });
    if (level === "independent") write({ kind: "level", id, level });
  }
  add(
    "Support",
    "First replies to failed imports",
    "Prepare troubleshooting drafts for common import errors.",
    "Check with me before promising a fix or contacting a customer.",
    "ask",
  );
  add(
    "Research",
    "Pilot interview notes",
    "Organize anonymized observations from approved pilot sessions.",
    "Ask before using a direct quote or identifying a team.",
    "report",
  );
  add(
    "Product",
    "Onboarding scorecard",
    "Summarize weekly import counts from the agreed pilot dataset.",
    "Ask if the activation definition or cohort changes.",
    "independent",
  );
}

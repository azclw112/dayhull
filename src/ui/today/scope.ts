import { latest, status, type Card, type State } from "../../core.ts";
import { facts } from "../../engine/index.ts";
import { ordered, arrival } from "../../engine/judgment.ts";
import { quest, visibleToday } from "../../engine/day.ts";
import { awayFromDay } from "../../quests.ts";
import { facets } from "../../filing.ts";
import { answered, deadline, labelOf } from "../common.tsx";
import { dayEnd } from "./plan.ts";

export const titles = {
  area: "Area",
  stream: "Stream",
  matter: "Matter",
  owner: "Agent",
  action: "Action",
  due: "Deadline",
  impact: "Impact",
  effort: "Time",
  flags: "Show only",
};
export type Field = keyof typeof titles;
export const fields = Object.keys(titles) as Field[];
export type Scope = Partial<Record<Field, string[]>>;
export const groups = [
  "Priority",
  "Owner",
  "Area",
  "Stream",
  "Matter",
  "Action",
  "Deadline",
  "Impact",
] as const;
export type Group = (typeof groups)[number];
export const sorts = ["Priority", "Soonest due", "Newest", "Oldest", "Shortest"] as const;
export type Sort = (typeof sorts)[number];

export function asScope(value: unknown): Scope {
  if (!value || typeof value !== "object") return {};
  const out: Scope = {};
  for (const k of fields) {
    const values = (value as Scope)[k];
    if (Array.isArray(values))
      out[k] = [...new Set(values.filter((v) => typeof v === "string" && v.length <= 280))];
  }
  return out;
}

export const chosen = (scope: Scope) =>
  fields.flatMap((field) => (scope[field] ?? []).map((value) => ({ field, value })));
export function flip(scope: Scope, field: Field, value: string): Scope {
  const old = scope[field] ?? [];
  return { ...scope, [field]: old.includes(value) ? old.filter((v) => v !== value) : [...old, value] };
}

function due(at: number, now: number) {
  if (!Number.isFinite(at)) return "No deadline";
  if (at <= now) return "Overdue";
  if (at < dayEnd(now)) return "Today";
  const end = new Date(now);
  end.setDate(end.getDate() + 7);
  return at < +end ? "Next 7 days" : "Later";
}

const category = { high: "High", medium: "Medium", low: "Low" };
export const dueOrder = ["Overdue", "Today", "Next 7 days", "Later", "No deadline"];
export const impactOrder = ["High", "Medium", "Low", "Unrated"];
export function dimensions(c: Card, s: State, now: number) {
  const a = latest(c).ask;
  const f = facts(c, s, now);
  const { area, stream, matter } = facets(c);
  const flags = [
    !c.seenAt ? "Unread" : "",
    f.aligned ? "Moves the goal" : "",
    a.highStakes ? "High stakes" : "",
    !f.valid ? "Needs reassessment" : "",
    f.blockedBy ? "Blocked" : "",
    a.files?.length ||
    a.references?.length ||
    (a.body.type === "decide" && a.body.options.some((o) => o.file))
      ? "Has files"
      : "",
  ].filter(Boolean);
  return {
    area: [area ?? ""],
    stream: stream ? [stream] : [],
    matter: matter ? [matter] : [],
    owner: [c.owner],
    action: [labelOf(c)],
    due: [due(deadline(c), now)],
    impact: [f.impact ? category[f.impact] : "Unrated"],
    effort: [f.minutes + " min"],
    flags,
  };
}

export function matches(c: Card, query: string) {
  if (!query) return true;
  if (/^#\d+$/.test(query)) return query === "#" + c.id;
  const terms = [
    c.owner,
    "#" + c.id,
    c.progress,
    c.dropReason,
    c.rank?.why,
    ...Object.values(facets(c)),
    ...(c.notes ?? []).flatMap((n) => [n.text, ...(n.files ?? []).map((f) => f.name)]),
  ];
  for (const r of c.history) {
    const a = r.ask;
    terms.push(
      a.title,
      a.area,
      a.stream,
      a.matter,
      a.question,
      a.brief,
      a.why,
      a.changed,
      a.unlocks,
      a.ifWaits,
      r.result,
      answered(r),
    );
    terms.push(
      ...(a.evidence ?? []).flatMap((e) => [e.finding, e.source]),
      ...[...(a.files ?? []), ...(a.references ?? [])].map((f) => f.name),
    );
    if (a.body.type === "review")
      terms.push(a.body.draft, a.body.email?.subject, ...(a.body.email?.to ?? []));
    if (a.body.type === "decide")
      terms.push(...a.body.options.flatMap((o) => [o.label, o.note, o.lens, o.draft, o.file?.name]));
  }
  return terms.some((text) => text?.toLowerCase().includes(query));
}

// Each count ignores its own dimension. Selecting several owners broadens
// that group, while selecting two flags requires both. Tab counts exclude
// handed-off cards, hidden side quests and Later. An approaching Don't miss
// date surfaces a Later card again. Search always includes the full history.
export function scopeView(s: State, now: number, scope: Scope, query = "") {
  const counts = Object.fromEntries(fields.map((k) => [k, new Map<string, number>()])) as Record<
    Field,
    Map<string, number>
  >;
  const active: Card[] = [],
    past: Card[] = [];
  let total = 0,
    open = 0;
  for (const field of fields) for (const value of scope[field] ?? []) counts[field].set(value, 0);
  for (const card of s.cards) {
    const phase = status(card);
    const closed = phase === "dropped" || phase === "finished";
    if (closed && !query) continue;
    const row = dimensions(card, s, now);
    const counted = !!query || visibleToday(s, card, now);
    if (!matches(card, query)) continue;
    const missed = fields.filter((k) => {
      const values = scope[k];
      if (!values?.length) return false;
      return k === "flags"
        ? !values.every((v) => row[k].includes(v))
        : !values.some((v) => row[k].includes(v));
    });
    if (!missed.length) (closed ? past : active).push(card);
    if (!counted || missed.length > 1) continue;
    if (!missed.length) open++;
    for (const field of missed.length ? missed : fields) {
      if (field === "area") total++;
      for (const value of row[field]) {
        if (
          field === "flags" &&
          !(scope.flags ?? []).every((flag) => flag === value || row.flags.includes(flag))
        )
          continue;
        counts[field].set(value, (counts[field].get(value) ?? 0) + 1);
      }
    }
  }
  return { counts, total, open, active, past };
}

export function sorted(s: State, cards: Card[], now: number, sort: Sort) {
  const rows = ordered({ ...s, cards }, now)
    .map((x) => x.card)
    .filter((c) => !awayFromDay(s, c, now));
  rows.push(...cards.filter((c) => c.place === "later" && quest(s, c, now) === "Don't miss"));
  switch (sort) {
    case "Newest":
      return rows.sort((a, b) => arrival(b) - arrival(a));
    case "Oldest":
      return rows.sort((a, b) => arrival(a) - arrival(b));
    case "Soonest due":
      return rows.sort((a, b) => deadline(a) - deadline(b));
    case "Shortest":
      return rows.sort((a, b) => facts(a, s, now).minutes - facts(b, s, now).minutes);
    default:
      return rows;
  }
}

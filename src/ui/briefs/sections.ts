import type { Morning } from "../../brief.ts";
import type { IssueKind } from "./Icons.tsx";
const KINDS: [IssueKind, RegExp][] = [
  ["prep", /prepare for|prep\b|meeting/i],
  ["wins", /wins?\b|progress|since|results?|finished/i],
  ["handoff", /hand.?off|delegate/i],
  ["watch", /watch|inbox|mail|heads.?up|risk/i],
  ["coming", /coming|ahead|tomorrow|this week|next/i],
  ["team", /team|can take|delegat|agents?\b/i],
  ["prepared", /prepared|ready|draft/i],
  ["focus", /focus|objective|priorit|top\b|today|due/i],
  ["money", /money|financ|invoice|pay|tax/i],
  ["health", /health|doctor|sleep|training/i],
  ["travel", /travel|trip|flight|journey/i],
  ["people", /family|friend|people|personal/i],
];

export function sectionKind(title: string): IssueKind {
  return KINDS.find(([, re]) => re.test(title))?.[0] ?? "other";
}

export type SectionBlock =
  { kind: "item"; number?: string; lead: string; body: string } | { kind: "text"; text: string };

const ITEM = /^ {0,1}(?:[-*+]|(\d+)[.)])\s+(.*)$/;
const BOLD_LEAD = /^\*\*(.+?)\*\*\s*[:.–—-]?\s*([\s\S]*)$/;
const PLAIN_LEAD = /^([^.:*]{2,48}?):\s+([\s\S]+)$/;

const ASIDE = /^(?:\*\*)?(?:coverage|sources)\b(?:\*\*)?\s*:/i;

function itemParts(content: string): { lead: string; body: string } {
  const bold = BOLD_LEAD.exec(content);
  if (bold) return { lead: bold[1]!.replace(/[:.]\s*$/, "").trim(), body: bold[2]!.trim() };
  const plain = PLAIN_LEAD.exec(content);
  if (plain && !/\d$/.test(plain[1]!)) return { lead: plain[1]!.trim(), body: plain[2]!.trim() };
  return { lead: "", body: content.trim() };
}

export function sectionBlocks(text: string): { blocks: SectionBlock[]; asides: string[] } {
  const blocks: SectionBlock[] = [];
  const asides: string[] = [];
  let item: string[] | null = null;
  let number: string | undefined;
  let para: string[] = [];
  const flush = () => {
    if (item) {
      const content = item.join("\n").trim();
      if (ASIDE.test(content)) asides.push(content.replace(/\*\*/g, ""));
      else blocks.push({ kind: "item", number, ...itemParts(content) });
      item = null;
    }
    if (para.length) {
      const prose = para.join("\n").trim();
      if (ASIDE.test(prose)) asides.push(prose.replace(/\*\*/g, ""));
      else if (BOLD_LEAD.test(prose)) blocks.push({ kind: "item", ...itemParts(prose) });
      else if (prose) blocks.push({ kind: "text", text: prose });
      para = [];
    }
  };
  let blank = false;
  for (const line of text.split("\n")) {
    const start = ITEM.exec(line);
    if (start) {
      flush();
      number = start[1];
      item = [start[2]!];
    } else if (!line.trim()) {
      if (para.length) flush();
      blank = true;
      continue;
    } else if (item && (/^\s{2,}/.test(line) || !blank)) {
      item.push(line.replace(/^\s{2}/, ""));
    } else {
      if (item) flush();
      para.push(line);
    }
    blank = false;
  }
  flush();
  return { blocks, asides };
}

export const move = { id: "part-focus", title: "Today’s move", kind: "focus" } as const;

const order = [
  ["prep", "Before your meetings", "prep"],
  ["watch", "Watch-outs", "watch"],
  ["money", "Money", "money"],
  ["handoffs", "Hand off", "handoff"],
  ["wins", "Since the last issue", "wins"],
  ["coming", "Coming up", "coming"],
  ["weather", "Weather", "weather"],
] as const;

export function morningParts(issue: Morning) {
  return order
    .filter(([field]) => issue[field])
    .map(([field, title, kind]) => ({ id: "part-" + kind, field, title, kind }));
}

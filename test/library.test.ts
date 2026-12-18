import { expect, test } from "bun:test";
import { addBrief, briefHandoffKey, briefInput, localDate } from "../src/brief.ts";
import { act, empty, latest, status } from "../src/core.ts";
import { seedLibrary } from "../src/examples/library.ts";
import { sampleWeather } from "../src/examples/weather.ts";
import { schedule, localMinute } from "../src/ui/briefs/schedule.ts";
import { sectionBlocks, morningParts } from "../src/ui/briefs/sections.ts";

const now = new Date(2028, 0, 1, 10, 15).getTime();
const goal = "First trial";
const input = {
  date: localDate(now),
  goalVersion: 1,
  lead: "Check the guide",
  coverage: "Pilot interviews",
  sections: [
    {
      title: "Setup",
      text: "Summarize the pilot notes.",
      kind: "handoff",
      handoff: { owner: "Research", title: "Pilot summary" },
    },
  ],
};
function board() {
  const s = empty();
  act(s, { op: "goal", goalVersion: 0, goal });
  return s;
}

test("the issue offers a task, and explicit assignment retries keep a single card", () => {
  const s = board();
  const entry = addBrief(s, input, now);
  expect(s.cards).toHaveLength(0);
  const { handoff, text } = entry.sections[0];
  const task = {
    op: "assign",
    ...handoff!,
    text,
    key: briefHandoffKey(entry.date, 0),
    goalVersion: entry.goalVersion,
  };
  act(s, task);
  act(s, task);
  expect(s.cards).toHaveLength(1);
  expect(status(s.cards[0])).toBe("queued");
  expect(latest(s.cards[0]).ask.title).toBe("Pilot summary");
  expect(latest(s.cards[0]).ask.question).toBe(text);
  expect(addBrief(s, input, now)).toBe(entry);
});

test("extended fields preserve plain text, bounded owners and existing card links", () => {
  const section = input.sections[0];
  for (const invalid of [
    { coverage: "https://example.invalid" },
    { sections: [{ ...section, kind: "unknown" }] },
    { sections: [{ ...section, handoff: { ...section.handoff, owner: "You" } }] },
    { sections: [{ ...section, handoff: { ...section.handoff, title: "https://example.invalid" } }] },
  ]) {
    expect(briefInput.safeParse({ ...input, ...invalid }).success).toBe(false);
  }
  const s = board();
  const linked = { ...input, sections: [{ ...section, cardId: 1 }] };
  expect(() => addBrief(s, linked, now)).toThrow("existing");
  expect(s.briefs).toBeUndefined();
  act(s, {
    op: "assign",
    key: "example",
    owner: "Support",
    title: "Check replies",
    text: "Count replies.",
    goalVersion: 1,
  });
  expect(addBrief(s, linked, now).sections[0].cardId).toBe(1);
});

test("the timeline and dial count overlapping minutes once and keep untimed endpoints open", () => {
  const { events, booked } = schedule([
    { start: "11:00", what: "Update" },
    { start: "10:30", end: "11:30", what: "Review" },
    { start: "09:45", end: "10:20", what: "Sample" },
    { start: "09:45", end: "11:00", what: "Focus" },
  ]);
  expect(booked).toBe(105);
  expect(events.map((e) => e.slot.what)).toEqual(["Focus", "Sample", "Review", "Update"]);
  expect(localMinute(localDate(now), now)).toBe(615);
  expect(localMinute("2027-12-31", now)).toBeNull();
});

test("numbered items, headings, plain text and source notes survive section parsing", () => {
  const parsed = sectionBlocks(
    "Intro\n\n1. **First** Collect examples\n  Include a small file\n2) Second: Look at the result\n\nSources: issue notes",
  );
  expect(parsed.blocks).toEqual([
    { kind: "text", text: "Intro" },
    { kind: "item", number: "1", lead: "First", body: "Collect examples\nInclude a small file" },
    { kind: "item", number: "2", lead: "Second", body: "Look at the result" },
  ]);
  expect(parsed.asides).toEqual(["Sources: issue notes"]);
  expect(sectionBlocks("Sources moved today.").blocks).toHaveLength(1);
});

test("sample issues cross calendar boundaries without touching cards", () => {
  const s = board();
  seedLibrary(s, now);
  expect(s.cards).toHaveLength(0);
  expect(s.briefs?.map((b) => b.date)).toEqual([
    "2027-12-26",
    "2027-12-27",
    "2027-12-28",
    "2027-12-29",
    "2027-12-30",
    "2027-12-31",
    "2028-01-01",
  ]);
  expect(s.briefs?.at(-2)?.sections[0].text).toBeTruthy();
  const issue = s.briefs!.at(-1)!;
  expect(issue.slots).toHaveLength(4);
  expect(issue.morning?.handoffs?.[0].owner).toBe("Support");
  expect(morningParts(issue.morning!).map((p) => p.kind)).toEqual([
    "prep",
    "watch",
    "money",
    "handoff",
    "wins",
    "coming",
    "weather",
  ]);
  expect(issue.morning?.weather).toContain("30% chance of rain in Port Azure");
});

test("the fictional sky follows local time and never changes the forecast", () => {
  const at = (hour: number) => sampleWeather(new Date(2028, 0, 1, hour).getTime());
  expect(at(6)).toMatchObject({ day: false, temp: 14 });
  expect(at(7)).toMatchObject({ day: true, temp: 18 });
  expect(at(12)).toMatchObject({ day: true, temp: 20 });
  expect(at(18)).toEqual(at(12));
  expect(at(19)).toEqual(at(6));
  expect(at(23)).toMatchObject({ place: "Port Azure", rain: 30, high: 21, low: 12, label: "Partly cloudy" });
});

const structured = {
  date: input.date,
  goalVersion: 1,
  lead: input.lead,
  morning: {
    prep: [{ at: "11:00", with: "Research", aim: "Pick the next pilot." }],
    handoffs: [
      { owner: "Research", title: "Notes", task: "Collect the interview notes." },
      { owner: "Research", title: "Schedule", task: "List open times next week." },
    ],
    wins: { count: 5, items: [{ by: "Research", text: "Interview notes ready." }] },
  },
};

test("a structured issue lists its populated parts and keeps handoffs separate on retry", () => {
  const s = board();
  const issue = addBrief(s, structured, now);
  expect(morningParts(issue.morning!).map((p) => p.id)).toEqual(["part-prep", "part-handoff", "part-wins"]);
  expect(issue.sections).toEqual([]);
  expect(issue.morning?.wins?.count).toBe(5);
  expect(s.cards).toHaveLength(0);
  for (const [index, entry] of issue.morning!.handoffs!.entries()) {
    const command = {
      op: "assign",
      owner: entry.owner,
      title: entry.title,
      text: entry.task,
      key: briefHandoffKey(issue.date, index),
      goalVersion: 1,
    };
    act(s, command);
    act(s, command);
  }
  expect(s.cards.map((c) => latest(c).ask.title)).toEqual(["Notes", "Schedule"]);
  act(s, { op: "goal", goal: "Another goal", goalVersion: 1 });
  expect(addBrief(s, JSON.parse(JSON.stringify(structured)), now + 1)).toBe(issue);
  expect(issue.goal).toBe(goal);
  expect(() => addBrief(s, { ...structured, morning: { focus: { move: "Other" } } }, now + 2)).toThrow(
    "already saved",
  );
});

test("structured issues reject empty, conflicting and malformed parts", () => {
  for (const change of [
    { morning: {} },
    { morning: undefined },
    { sections: input.sections },
    { morning: { prep: [{ at: "25:00", with: "Study" }] } },
    { morning: { weather: "https://example.invalid" } },
    { morning: { watch: [{ text: "Read [this](local)" }] } },
    { morning: { handoffs: [{ ...structured.morning.handoffs[0], owner: "You" }] } },
    { morning: { handoffs: [{ ...structured.morning.handoffs[0], send: true }] } },
    { morning: { handoffs: Array(4).fill(structured.morning.handoffs[0]) } },
    { morning: { wins: { count: 1, items: Array(2).fill({ text: "Done" }) } } },
    { morning: { focus: { move: "Move", goal: "Other goal" } } },
  ])
    expect(briefInput.safeParse({ ...structured, ...change }).success).toBe(false);
});

test("the issue validates every card reference before saving", () => {
  const s = board();
  const parts = [
    { focus: { move: "Look here", cardId: 1 } },
    { prep: [{ with: "Research", cardId: 1 }] },
    { money: [{ text: "Check", cardId: 1 }] },
    { watch: [{ text: "Check", cardId: 1 }] },
    { wins: { count: 1, items: [{ text: "Done", cardId: 1 }] } },
  ];
  for (const morning of parts) expect(() => addBrief(s, { ...structured, morning }, now)).toThrow("existing");
  expect(s.briefs).toBeUndefined();
  act(s, {
    op: "assign",
    key: "test",
    owner: "Research",
    title: "Check",
    text: "Confirm the results.",
    goalVersion: 1,
  });
  const issue = addBrief(s, { ...structured, morning: Object.assign({}, ...parts) }, now);
  expect(issue.morning?.focus?.cardId).toBe(1);
});

import { test, expect } from "bun:test";
import { act, latest, stack } from "../src/core.ts";
import { demo } from "../src/demo.ts";
import { visit, readLabel, timeLeft } from "../src/reading.ts";
test("mark all read does not invent a visit or tell the planner about reading habits", () => {
  const s = demo(),
    c = s.cards.find((c) => c.id === 2)!,
    ref = { id: 2, revision: latest(c).revision };
  act(s, { op: "read", items: [ref] });
  expect(c.reading).toBeUndefined();
  expect(readLabel(c.reading, false, 1, Date.now())).toBeNull();
  act(s, { op: "seen", ...ref, seen: true, opened: true });
  act(s, { op: "seen", ...ref, seen: true, opened: true });
  expect(c.reading).toMatchObject({ count: 1, revision: 1 });
  expect(stack(s).cards.find((x) => x.id === 2)).not.toHaveProperty("reading");
  expect(() => act(s, { op: "seen", ...ref, seen: false, opened: true })).toThrow();
  expect(c.seenAt).toBeDefined();
});
test("ten-minute visits distinguish unread work from revisions and use local dates", () => {
  const at = new Date(2028, 2, 11, 23, 55).getTime(),
    now = new Date(2028, 2, 12, 23, 20).getTime();
  const first = visit(undefined, at, 1);
  expect(visit(first, at + 599999, 1).count).toBe(1);
  expect(visit(first, at + 600000, 1).count).toBe(2);
  expect(readLabel(first, false, 1, now)).toBe("Read once, last yesterday");
  expect(readLabel(first, true, 2, now)).toBe("Changed since you looked");
  expect(readLabel(first, true, 1, now)).toBe("Unread");
  expect(readLabel(undefined, true, 1, now)).toBe("New");
  expect([2, 3, 15, 45].map(timeLeft)).toEqual([
    "~2 min left",
    "2–3 min left",
    "10–15 min left",
    "30–45 min left",
  ]);
});

test("estimates include email, evidence files and full comparison drafts", async () => {
  const { facts } = await import("../src/engine/judgment.ts");
  const { isQuickWin } = await import("../src/quests.ts");
  const s = demo(),
    mail = s.cards.find((c) => c.id === 2)!,
    report = s.cards.find((c) => c.id === 6)!,
    choices = s.cards.find((c) => c.id === 5)!;
  const a = latest(mail).ask,
    b = latest(report).ask,
    d = latest(choices).ask;
  if (a.body.type !== "review" || !a.body.email || d.body.type !== "decide" || !b.files)
    throw Error("Missing sample work");
  a.effort = b.effort = d.effort = "2m";
  for (const c of [mail, report, choices]) delete c.rank;
  const at = Date.now();
  expect(facts(report, s, at).minutes).toBeGreaterThanOrEqual(15);
  b.references = b.files;
  expect(facts(report, s, at).minutes).toBe(45);
  expect(facts(choices, s, at).minutes).toBeGreaterThanOrEqual(15);
  d.body.options[0].draft = "Here is the draft for comparison. ".repeat(120);
  expect(facts(choices, s, at).minutes).toBe(45);
  a.body.email.subject = "Approve the contract";
  a.files = b.files;
  expect(facts(mail, s, at).minutes).toBe(45);
  expect(isQuickWin(s, mail, at)).toBe(false);
});

import { test, expect } from "bun:test";
import { act, deliver, latest, stack, status, type Human, type State, type Card } from "../src/core.ts";
import { demo, simulate } from "../src/demo.ts";
import { attachment } from "../src/materials.ts";
import manifest from "../src/examples/files.json";

const find = (s: State, key: string) => s.cards.find((c) => latest(c).ask.key === key)!;
type Answer = Extract<Human, { op: "answer" }>["answer"];
function respond(s: State, c: Card, answer: Answer, preset?: string) {
  const revision = latest(c).revision;
  act(s, { op: "answer", answer, id: c.id, revision, modelPreset: preset });
  expect(status(c)).toBe("queued");
  simulate(s, Date.now() + 2000);
  expect(status(c)).toBe("received");
  simulate(s, Date.now() + 5500);
}
const compare = {
  action: "change",
  text: "Try different perspectives.",
  variations: { count: 5, what: "another set", lens: "mixed" },
} as const;
test("planning receives the question and timing without review or correspondence payloads", () => {
  const s = demo();
  const plan = JSON.stringify(stack(s));
  expect(plan).toContain("Which photo should introduce");
  for (const fragment of [
    "@example.org",
    "HEADER_MISSING",
    "pilot-log",
    "Three views of a fictional",
    "Hi Sage",
    "Workshop door",
    "sha256",
    "earlier in this thread",
    ...Object.keys(manifest),
    ...Object.values(manifest).map((m) => m.id),
  ])
    expect(plan).not.toContain(fragment);
  expect(stack(s).cards.find((c) => c.id === 2)?.ask.body).toEqual({ type: "review", format: "email" });
  expect(stack(s).cards.find((c) => c.id === 5)?.ask.body).toEqual({ type: "decide", format: "variations" });
});

test("photo choices keep the selected shot and show distinct cover treatments", () => {
  const s = demo(),
    c = find(s, "brand");
  respond(s, c, { ...compare, fromChoice: 2 }, "Codex");
  expect(c.history[0].modelPreset).toBe("Codex");
  const b = latest(c).ask.body;
  if (b.type !== "decide") throw Error("Expected variations");
  expect(b.options.slice(0, 3).map((o) => o.file?.name)).toEqual([
    "breakfast.jpg",
    "linen.jpg",
    "citrus.jpg",
  ]);
  expect(new Set(b.options.map((o) => o.file?.name)).size).toBe(3);
  expect(new Set(b.options.map((o) => o.draft)).size).toBe(5);
  expect(latest(c).ask.changed).toContain("At the table");
  respond(s, c, { action: "choose", choice: 4 });
  expect(status(c)).toBe("finished");
  expect(latest(c).result).toContain(b.options[3].label);
});

test("page-specific requests bring back a revised document without rewriting a previous round", () => {
  const s = demo(),
    c = find(s, "recap");
  respond(s, c, { action: "change", text: "first-import.pdf · page 2 — check the denominator" });
  const round = latest(c);
  expect(round.revision).toBe(2);
  expect(round.ask.files).toEqual([attachment.parse(manifest["import-revised.pdf"])]);
  expect(c.history[0].ask.files).toEqual([attachment.parse(manifest["first-import.pdf"])]);
  expect(c.history[0].answer).toHaveProperty("text", "first-import.pdf · page 2 — check the denominator");
  expect(c.history[0].updates).toHaveLength(1);
  respond(s, c, { action: "ok" });
  expect(status(c)).toBe("finished");
});

test("each email keeps recipients, attachments and an edited subject through revisions and approval", () => {
  for (const key of ["support", "forward", "welcome", "followup"]) {
    const s = demo(),
      c = find(s, key),
      a = latest(c).ask;
    if (a.body.type !== "review" || !a.body.email) throw Error("No mail");
    const edited = { draft: a.body.draft, subject: "Revised subject" };
    respond(s, c, { ...compare, edited });
    const versions = latest(c).ask.body;
    if (versions.type !== "decide") throw Error("No options");
    expect(versions.options).toHaveLength(5);
    expect(new Set(versions.options.map((o) => o.draft)).size).toBe(5);
    respond(s, c, { action: "choose", choice: 3 });
    const review = latest(c).ask;
    expect(review.body).toEqual({
      type: "review",
      draft: versions.options[2].draft!,
      email: { ...a.body.email, subject: edited.subject },
    });
    expect(review.files).toEqual(a.files);
    respond(s, c, { action: "ok", edited: { subject: "Final subject", draft: "I made an edit." } });
    expect(latest(c).result).toContain("No email was sent");
  }
});

test("incorrect answers and invalid file prompts leave the initial revision untouched", () => {
  const s = demo();
  for (const [key, answer] of [
    ["upload", { action: "provide", text: "No file" }],
    ["brand", { action: "choose", choice: 4 }],
    ["brand", { action: "change", text: "Try again", fromChoice: 4 }],
    ["brand", { action: "ok" }],
    ["recap", { action: "ok", edited: { subject: "not mail", draft: "hi" } }],
    ["welcome", { action: "ok", edited: { draft: "missing subject" } }],
    ["support", { action: "provide", text: "bad" }],
  ] as const) {
    const c = find(s, key),
      v = s.version;
    expect(() => act(s, { op: "answer", id: c.id, revision: 1, answer })).toThrow();
    expect(status(c)).toBe("waiting");
    expect(s.version).toBe(v);
  }
});

test("moving an existing pin and inserting a new one preserve neighboring order", () => {
  const s = demo(),
    cs = ["import", "brand", "recap", "support"].map((k) => find(s, k));
  const pin = (i: number, position: number) => act(s, { op: "pin", id: cs[i].id, revision: 1, position });
  pin(0, 0);
  pin(1, 1);
  pin(2, 2);
  pin(3, 1);
  expect(cs.map((c) => c.pin)).toEqual([0, 2, 3, 1]);
  pin(0, 3);
  expect(cs.map((c) => c.pin)).toEqual([3, 1, 2, 0]);
  pin(0, 0);
  expect(cs.map((c) => c.pin)).toEqual([0, 2, 3, 1]);
  expect(() => pin(2, 5000)).toThrow();
});

test("only worker-reported progress is retained and bounded per round", () => {
  const s = demo(),
    c = find(s, "cohorts");
  const ref = { id: c.id, revision: latest(c).revision };
  for (let i = 1; i <= 27; i++) deliver(s, c.owner, { ...ref, action: "progress", progress: "Batch " + i });
  const v = s.version;
  deliver(s, c.owner, { ...ref, action: "progress", progress: "Batch 27" });
  expect(s.version).toBe(v);
  expect(latest(c).updates).toHaveLength(20);
  expect(latest(c).updates![0].progress).toBe("Batch 8");
  expect(() => deliver(s, "Other", { ...ref, action: "progress", progress: "Waiting" })).toThrow();
  deliver(s, c.owner, { ...ref, action: "finish", result: "Finished." });
  expect(c.progress).toBeUndefined();
  expect(latest(c).updates!.at(-1)?.progress).toBe("Batch 27");
});

test("every photo has two alternate views, then a different shoot without immediate repeats", () => {
  for (const [i, names] of [
    ["carafe.jpg", "terrace.jpg", "clay.jpg"],
    ["breakfast.jpg", "linen.jpg", "citrus.jpg"],
    ["workshop.jpg", "wheel.jpg", "glazes.jpg"],
  ].entries()) {
    const s = demo(),
      c = find(s, "brand");
    const change = { ...compare, variations: { ...compare.variations, count: 3 } };
    respond(s, c, { ...change, fromChoice: i + 1 });
    const result = latest(c).ask.body;
    if (result.type !== "decide") throw Error("Expected visual options");
    expect(result.options.map((x) => x.file?.name)).toEqual(names);
    respond(s, c, change);
    const next = latest(c).ask.body;
    if (next.type !== "decide") throw Error("Expected different visual options");
    expect(next.options.every((x) => x.file && !names.includes(x.file.name))).toBe(true);
    expect(new Set(next.options.map((o) => o.file?.id)).size).toBe(3);
  }
});

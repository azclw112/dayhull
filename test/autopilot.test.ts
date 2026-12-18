import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { autopilotOf, policyFor, seedAutopilot, type Change } from "../src/autopilot.ts";
import { act, empty, type State } from "../src/core.ts";
import { storage } from "../src/storage.ts";

const draft = {
  owner: "research",
  title: "Pilot interviews",
  covers: "Summarize approved sessions.",
  area: "Product",
  alwaysAsk: "Before quoting anyone.",
};
function apply(s: State, change: Change) {
  act(s, { op: "autopilot", policyVersion: autopilotOf(s).version, change });
}
test("a human assigns descriptive preferences one step at a time", () => {
  const s = empty();
  apply(s, { kind: "add", ...draft });
  const first = autopilotOf(s).items[0];
  expect(first.level).toBe("ask");
  expect(policyFor(s, "research").responsibilities?.[0].alwaysAsk).toBe(draft.alwaysAsk);
  expect(policyFor(s, "other")).toEqual({});
  const { id } = first;
  expect(() => apply(s, { kind: "level", id, level: "independent" })).toThrow();
  apply(s, { kind: "level", id, level: "report" });
  apply(s, { kind: "level", id, level: "independent" });
  expect(autopilotOf(s).changes[0].after?.level).toBe("ask");
  expect(policyFor(s, "research").responsibilities?.[0].level).toBe("independent");
  expect(s.cards).toHaveLength(0);
  expect(s.resume).toBeUndefined();
  expect(s.chats).toBeUndefined();
  apply(s, { kind: "level", id, level: "ask" });
  expect(autopilotOf(s).items[0].level).toBe("ask");
});
test("global and individual pauses preserve saved levels but return ask guidance", () => {
  const s = empty();
  apply(s, { kind: "add", ...draft });
  const id = autopilotOf(s).items[0].id;
  const current = () => policyFor(s, "research").responsibilities?.[0];
  apply(s, { kind: "level", id, level: "report" });
  apply(s, { kind: "pause", on: true });
  expect(current()).toMatchObject({ paused: true, level: "ask" });
  expect(() => apply(s, { kind: "level", id, level: "independent" })).toThrow();
  apply(s, { kind: "pause", id, on: true });
  apply(s, { kind: "pause", on: false });
  expect(current()?.paused).toBe(true);
  apply(s, { kind: "pause", id, on: false });
  expect(current()).toMatchObject({ paused: false, level: "report" });
  apply(s, { kind: "edit", id, ...draft, owner: "editor" });
  expect(policyFor(s, "research")).toEqual({});
  expect(policyFor(s, "editor").responsibilities?.[0].level).toBe("ask");
  apply(s, { kind: "remove", id });
  expect(policyFor(s, "editor")).toEqual({});
  expect(autopilotOf(s).changes.at(-1)?.before?.owner).toBe("editor");
});
test("stale edits, duplicate titles and authority fields are refused without side effects", () => {
  const s = empty();
  apply(s, { kind: "add", ...draft });
  const snapshot = structuredClone(s);
  expect(() => act(s, { op: "autopilot", policyVersion: 0, change: { kind: "remove", id: 1 } })).toThrow();
  expect(() => apply(s, { kind: "add", ...draft, title: "PILOT INTERVIEWS" })).toThrow();
  expect(() => apply(s, { kind: "edit", id: 1, ...draft, owner: "You" })).toThrow();
  expect(() =>
    act(s, { op: "autopilot", policyVersion: 1, change: { kind: "add", ...draft, allowSend: true } }),
  ).toThrow();
  expect(s).toEqual(snapshot);
  seedAutopilot(s);
  expect(s).toEqual(snapshot);
});
test("worker context reports only its own policy after restart", () => {
  const data = mkdtempSync(join(tmpdir(), "dayhull-autopilot-"));
  try {
    const db = storage(data);
    try {
      db.write((s) => apply(s, { kind: "add", ...draft }));
    } finally {
      db.close();
    }
    const context = (name: string) => {
      const result = Bun.spawnSync(
        [process.execPath, resolve(import.meta.dir, "../src/worker.ts"), name, "context"],
        { env: { DAYHULL_DATA: data } },
      );
      expect(result.exitCode).toBe(0);
      return JSON.parse(result.stdout.toString());
    };
    expect(context("research").responsibilities[0]).toMatchObject({ level: "ask", covers: draft.covers });
    expect(context("other").responsibilities).toBeUndefined();
  } finally {
    rmSync(data, { recursive: true, force: true });
  }
});

test("paused guidance stays scoped when responsibilities overlap or change hands", () => {
  const s = empty();
  apply(s, { kind: "add", ...draft });
  apply(s, { kind: "level", id: 1, level: "report" });
  apply(s, { kind: "level", id: 1, level: "independent" });
  apply(s, { kind: "add", ...draft, title: "Interview transcript" });
  const specific = autopilotOf(s).items[1].id;
  apply(s, { kind: "pause", id: specific, on: true });
  const policy = policyFor(s, draft.owner);
  expect(policy.policyNotice).toContain("strictest");
  expect(policy.responsibilities?.map((r) => r.level)).toEqual(["independent", "ask"]);
  expect(policy.responsibilities?.[1].paused).toBe(true);
  apply(s, { kind: "pause", on: true });
  expect(policyFor(s, draft.owner).responsibilities?.every((r) => r.paused && r.level === "ask")).toBe(true);
  apply(s, { kind: "edit", id: 1, ...draft, owner: "editor", alwaysAsk: "New scope" });
  expect(JSON.stringify(policyFor(s, draft.owner))).not.toContain("New scope");
  expect(JSON.stringify(policyFor(s, "editor"))).not.toContain(draft.alwaysAsk);
  apply(s, { kind: "pause", on: false });
  expect(policyFor(s, "editor").responsibilities?.[0]).toMatchObject({ level: "ask", paused: false });
  expect(policyFor(s, draft.owner).responsibilities?.[0].paused).toBe(true);
  expect(s.resume).toBeUndefined();
});

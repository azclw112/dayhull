import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { act, ask, deliver, latest, status } from "../src/core.ts";
import { storage } from "../src/storage.ts";

const init = { op: "goal", goalVersion: 0, goal: "Test a shorter signup" };
const input = {
  key: "pilot",
  title: "Test signup",
  goalVersion: 1,
  question: "Which version?",
  why: "Testing can start.",
  ifWaits: "Testing will wait.",
  effort: "2m",
  impact: "medium",
  aligned: true,
  body: { type: "provide" },
};
const ref = { id: 1, revision: 1 };
const answer = { ...ref, op: "answer", answer: { action: "provide", text: "Version A" } } as const;

function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "dayhull-db-"));
  const file = join(dir, "board.db");
  return { dir, file, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test("a committed answer survives reopening, failed writes roll back, old snapshots stay detached", () => {
  const { dir, file, cleanup } = sandbox();
  try {
    const a = storage(dir);
    const b = storage(dir);
    try {
      expect(statSync(file).mode & 0o777).toBe(0o600);
      a.write((s) => act(s, init));
      b.write((s) => ask(s, "writer", input));
      const before = a.read();
      expect(() =>
        a.write((s) => {
          act(s, answer);
          throw Error("Abort");
        }),
      ).toThrow("Abort");
      expect(b.read()).toEqual(before);
      b.write((s) => act(s, answer));
      expect(() => a.write((s) => act(s, answer))).toThrow();
      expect(status(before.cards[0])).toBe("waiting");
    } finally {
      a.close();
      b.close();
    }
    const restarted = storage(dir);
    try {
      expect(status(restarted.read().cards[0])).toBe("queued");
      restarted.write((s) => deliver(s, "writer", { ...ref, action: "ack" }));
      const c = restarted.read().cards[0];
      expect(status(c)).toBe("received");
      expect(latest(c).answer).toEqual(answer.answer);
    } finally {
      restarted.close();
    }
  } finally {
    cleanup();
  }
});

test("reading a board after downtime commits one return and expires old judgments once", () => {
  const { dir, cleanup } = sandbox();
  const db = storage(dir);
  try {
    db.write((s) => {
      act(s, init);
      const c = ask(s, "writer", input);
      c.place = "later";
      c.snooze = { until: Date.now() - 1000, exact: true };
      c.seenAt = Date.now() - 2000;
      s.reviewAt = Date.now() - 1000;
    });
    const once = db.read();
    expect(once.version).toBe(3);
    expect(once.goalStale).toBe(true);
    expect(once.cards[0].landing?.exact).toBe(true);
    expect(once.cards[0].seenAt).toBeUndefined();
    expect(db.read()).toEqual(once);
  } finally {
    db.close();
    cleanup();
  }
});

test("relative data paths and unknown schema versions are refused", () => {
  const { dir, file, cleanup } = sandbox();
  try {
    expect(() => storage("relative")).toThrow("absolute");
    const db = new Database(file, { create: true });
    db.run("PRAGMA user_version=999");
    db.close();
    expect(() => storage(dir)).toThrow("Unsupported");
  } finally {
    cleanup();
  }
});

test("independent processes do not overwrite concurrent updates or fork a retried card", async () => {
  const { dir, cleanup } = sandbox();
  const db = storage(dir);
  try {
    db.write((s) => act(s, init));
    const module = (name: string) =>
      JSON.stringify(pathToFileURL(join(import.meta.dir, "../src", name)).href);
    const workers = Array.from({ length: 4 }, (_, n) =>
      Bun.spawn(
        [
          process.execPath,
          "-e",
          `
        import { storage } from ${module("storage.ts")};
        import { ask } from ${module("core.ts")};
        const db = storage();
        const input = ${JSON.stringify(input)};
        for (let i = 0; i < 10; i++) {
          db.write(s => ask(s, "writer", { ...input, key: "task-${n}-" + i }));
          db.write(s => ask(s, "writer", input));
        }
        db.close();
      `,
        ],
        { cwd: dir, env: { DAYHULL_DATA: dir }, stderr: "inherit" },
      ),
    );
    expect(await Promise.all(workers.map((child) => child.exited))).toEqual([0, 0, 0, 0]);
    const s = db.read();
    expect(s.cards).toHaveLength(41);
    expect(s.version).toBe(42);
    expect(new Set(s.cards.map((c) => c.id)).size).toBe(41);
  } finally {
    db.close();
    cleanup();
  }
}, 15_000);

import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { act } from "../src/core.ts";
import { storage } from "../src/storage.ts";

const script = resolve(import.meta.dir, "../src/worker.ts");
function board() {
  const data = mkdtempSync(join(tmpdir(), "dayhull-cli-"));
  const db = storage(data);
  const human = (input: unknown) => db.write((s) => act(s, input));
  human({ op: "goal", goalVersion: 0, goal: "Shorten pilot setup" });
  const run = async (args: string[], input?: unknown, fails = false) => {
    const child = Bun.spawn([process.execPath, script, ...args], {
      env: { DAYHULL_DATA: data },
      cwd: data,
      stdin: new Blob([input === undefined ? "" : JSON.stringify(input)]),
      stdout: "pipe",
      stderr: "pipe",
    });
    const [exit, out, err] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    if (fails) {
      expect(exit).not.toBe(0);
      expect(out).toBe("");
      return JSON.parse(err);
    }
    if (exit !== 0) throw Error(err);
    return JSON.parse(out);
  };
  return {
    run,
    human,
    db,
    close() {
      db.close();
      rmSync(data, { recursive: true, force: true });
    },
  };
}
const question = {
  key: "pilot",
  goalVersion: 1,
  title: "Pilot group",
  question: "Which pilot group should we use?",
  why: "Defines the scope of the test.",
  ifWaits: "No time pressure.",
  effort: "2m",
  impact: "medium",
  aligned: true,
  body: { type: "provide" },
};
test("the shell sample follows a real human choice and resumes without a model", async () => {
  const { run, human, db, close } = board();
  try {
    const [owner, cmd] = ["example", "sample"];
    const waiting = await run([owner, cmd]);
    expect(waiting.status).toBe("waiting");
    const result = run([owner, cmd, "--wait", "3"]);
    await Bun.sleep(200);
    human({ op: "answer", id: waiting.id, revision: 1, answer: { action: "choose", choice: 2 } });
    const done = await result;
    expect(done.status).toBe("finished");
    expect(done.round.result).toContain("checklist");
    expect((await run([owner, cmd])).status).toBe("finished");
    expect(db.read().cards).toHaveLength(1);
  } finally {
    close();
  }
}, 10000);

test("CLI recovery, exact waits, planner opt-in and separate worker names", async () => {
  const { run, human, db, close } = board();
  try {
    const writer = (cmd: string, input?: unknown) => run(["writer", cmd], input);
    expect((await writer("context")).goalVersion).toBe(1);
    const { id, revision } = await writer("ask", question);
    expect((await writer("ask", question)).id).toBe(id);
    expect(await run(["other", "inbox"])).toEqual([]);
    expect((await run(["other", "inbox", "--id", String(id)], undefined, true)).error).toContain(
      "unavailable",
    );
    expect((await run(["writer", "stack"], undefined, true)).error).toContain("--planner");
    const { snapshot } = await run(["editor", "stack", "--planner"]);
    const plan = {
      snapshot,
      ordered: [{ id, why: "Enables pilot setup", tier: "today", aligned: true, impact: "medium" }],
    };
    expect((await run(["editor", "rank", "--planner"], plan)).updated).toBeGreaterThan(snapshot);
    expect((await run(["writer", "inbox", "--wait", "301"], undefined, true)).error).toBeTruthy();
    const card = { id, revision };
    const args = ["writer", "inbox", "--id", String(id), "--revision", String(revision)];
    const delayed = run([...args, "--wait", "3"]);
    await Bun.sleep(200);
    human({ op: "answer", ...card, answer: { action: "provide", text: "Developers" } });
    expect((await delayed)[0].round.answer.text).toBe("Developers");
    expect((await writer("inbox"))[0].status).toBe("queued");
    expect((await run(["other", "update"], { ...card, action: "ack" }, true)).error).toBeTruthy();
    expect(
      (await run(["writer", "update"], { ...card, action: "finish", result: "Too early" }, true)).error,
    ).toBeTruthy();
    expect((await writer("update", { ...card, action: "ack" })).status).toBe("received");
    expect(
      (
        await writer("ask", {
          ...question,
          previousRevision: revision,
          question: "Which toolchain?",
          changed: "Developers selected.",
        })
      ).revision,
    ).toBe(2);
    expect((await run(args, undefined, true)).error).toContain("unavailable");
    const [next] = await run(["writer", "inbox", "--id", String(id)]);
    expect(next.previousRounds[0].answer.text).toBe("Developers");
    human({ op: "drop", id, revision: 2 });
    const [dropped] = await run(["writer", "inbox", "--id", String(id), "--wait", "3"]);
    expect(dropped.status).toBe("dropped");
    expect(dropped.round).toBeUndefined();
    expect(await writer("inbox")).toEqual([]);
    expect(db.read().cards).toHaveLength(1);
  } finally {
    close();
  }
}, 15000);

test("a timeout leaves the question available for a later process", async () => {
  const { run, human, close } = board();
  try {
    const { id, revision, status } = await run(["writer", "ask", "--wait", "1"], question);
    expect(status).toBe("waiting");
    human({ op: "answer", id, revision, answer: { action: "provide", text: "Designers" } });
    const reply = await run(["writer", "ask", "--wait", "1"], question);
    expect(reply.id).toBe(id);
    expect(reply.status).toBe("queued");
    expect(reply.round.answer.text).toBe("Designers");
    human({ op: "drop", id, revision, reason: "Scope changed." });
    expect(await run(["writer", "inbox"])).toEqual([]);
    const [closed] = await run(["writer", "inbox", "--id", String(id)]);
    expect(closed.dropReason).toBe("Scope changed.");
    expect(closed.round).toBeUndefined();
    expect((await run(["writer", "update"], { id, revision, action: "ack" }, true)).error).toBeTruthy();
  } finally {
    close();
  }
}, 10000);

test("only the planner can save a briefing and retries preserve the original", async () => {
  const { run, db, close } = board();
  try {
    const stack = ["guide", "stack", "--planner"];
    const { localDate, goalVersion, briefSaved } = await run(stack);
    expect(briefSaved).toBe(false);
    const brief = {
      date: localDate,
      goalVersion,
      lead: "Choose the pilot group.",
      sections: [{ title: "Next step", text: "The first group sets the workload." }],
    };
    expect((await run(["guide", "brief"], brief, true)).error).toContain("--planner");
    const command = ["guide", "brief", "--planner"];
    expect((await run(command, { ...brief, date: "2027-02-29" }, true)).error).toBeTruthy();
    expect((await run(command, { ...brief, goalVersion: 0 }, true)).error).toBeTruthy();
    expect(db.read().briefs ?? []).toHaveLength(0);
    const original = await run(command, brief);
    expect(original.date).toBe(localDate);
    expect(original.goalVersion).toBe(goalVersion);
    expect(await run(command, brief)).toEqual(original);
    expect((await run(stack)).briefSaved).toBe(true);
    expect((await run(command, { ...brief, lead: "Another summary." }, true)).error).toBeTruthy();
    expect(db.read().briefs).toHaveLength(1);
    expect(db.read().briefs?.[0].lead).toBe(brief.lead);
  } finally {
    close();
  }
}, 10000);

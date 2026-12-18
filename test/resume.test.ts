import { test, expect } from "bun:test";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { workerChat } from "../src/chat.ts";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { storage } from "../src/storage.ts";
import { act, ask, deliver } from "../src/core.ts";
import { createResume } from "../src/resume.ts";
import { invocation, readRoutes, clientProfile, fingerprint } from "../src/resume-adapters.ts";
import type { ResumeJob } from "../src/resume-types.ts";

const owner = "writer";
const assignment = {
  op: "assign",
  owner,
  key: "task",
  title: "Test assignment",
  text: "Private task content",
  goalVersion: 1,
};
const ref = { id: 1, revision: 1 };
const session = "01234567-aaaa-4444-9999-000000000001";
const clock = () => performance.now();
async function until(check: () => boolean) {
  const end = clock() + 5000;
  while (!check()) {
    if (clock() > end) throw Error("Timed out waiting for the test worker.");
    await Bun.sleep(30);
  }
}
function fixture(script = "exit 0") {
  const dir = mkdtempSync(join(tmpdir(), "dayhull-resume-"));
  const file = join(dir, "routes.json"),
    exe = join(dir, "test worker"),
    log = join(dir, "log");
  writeFileSync(exe, "#!/bin/sh\n/bin/cat >> log\n" + script + "\n", { mode: 0o700 });
  const route = {
    owner,
    adapter: "stdio",
    executable: exe,
    cwd: dir,
    session,
    timeoutSeconds: 2,
    presets: { quick: "test-model" },
  };
  const configure = (changes: Record<string, unknown> = {}) =>
    writeFileSync(file, JSON.stringify({ workers: [{ ...route, ...changes }] }), { mode: 0o600 });
  configure();
  const db = storage(dir);
  db.write((s) => act(s, { op: "goal", goal: "Test the handoff", goalVersion: 0 }));
  let runner = createResume(db, file, dir);
  const post = (change: unknown) => {
    db.write((s) => {
      const before = s.version;
      act(s, change);
      runner.capture(s, change, before);
    });
    runner.kick();
  };
  return {
    dir,
    db,
    file,
    post,
    configure,
    route,
    runner: () => runner,
    async restart() {
      await runner.stop();
      runner = createResume(db, file, dir);
      runner.start();
    },
    last: () => db.read().resume?.at(-1),
    log: () => (existsSync(log) ? readFileSync(log, "utf8") : ""),
    async close() {
      await runner.stop();
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

test("no runner without an explicit config, no session secrets in public choices, fixed native arguments", async () => {
  const f = fixture();
  try {
    const disabled = createResume(f.db, null, f.dir);
    expect(disabled.options()).toEqual([]);
    expect(() =>
      f.db.write((s) => {
        const before = s.version;
        const invalid = { ...assignment, modelPreset: "quick" };
        act(s, invalid);
        disabled.capture(s, invalid, before);
      }),
    ).toThrow("no model presets");
    expect(f.db.read().cards).toHaveLength(0);
    f.db.write((s) => {
      const before = s.version;
      act(s, assignment);
      disabled.capture(s, assignment, before);
    });
    expect(f.db.read().resume).toBeUndefined();
    expect(f.runner().options()).toEqual([{ owner, presets: ["quick"] }]);
    for (const [adapter, expected] of [
      ["codex", ["exec", "resume", "--model", "test-model", session, "-"]],
      ["claude", ["--print", "--resume", session, "--model", "test-model"]],
      ["hermes", ["chat", "--resume", session, "--quiet", "--query-file", "-", "--model", "test-model"]],
    ] as const) {
      f.configure({ adapter });
      const route = readRoutes(f.file).get(owner)!;
      const job: ResumeJob = {
        id: "test",
        event: "answer",
        owner,
        cardId: 3,
        revision: 2,
        status: "running",
        createdAt: Date.now(),
        binding: "test",
        modelPreset: "quick",
      };
      const { cmd, input } = invocation(route, job);
      expect(cmd).toEqual([route.executable, ...expected]);
      expect(input).toStartWith('FIRST, call dayhull_context with exactly {"deliveryId":"test"}');
      expect(input).toContain("STOP immediately");
      expect(input).toContain("dayhull_inbox");
      expect(input).toContain("stop if already received at first pickup");
      expect(input).toContain("Ask before continuing paused work");
      const chat = invocation(route, {
        ...job,
        event: "chat",
        cardId: undefined,
        revision: undefined,
        chatId: 8,
        messageId: 13,
      });
      expect(chat.input).toStartWith('FIRST, call dayhull_context with exactly {"deliveryId":"test"}');
      expect(chat.input).toContain('"chatId":8,"messageId":13');
      expect(input).not.toContain(session);
    }
    for (const changes of [
      { session: "latest" },
      { cwd: "." },
      { executable: "./agent" },
      { args: ["unsafe"] },
      { presets: { quick: "--other" } },
    ]) {
      f.configure(changes);
      expect(() => readRoutes(f.file)).toThrow("Invalid DAYHULL_RESUME");
    }
  } finally {
    await f.close();
  }
});

test("capture and dispatch are durable, scoped and idempotent across startup and restart", async () => {
  const f = fixture();
  try {
    const cmd = { ...assignment, modelPreset: "quick" };
    f.post(cmd);
    f.post(cmd);
    expect(f.db.read().resume).toHaveLength(1);
    expect(f.last()?.status).toBe("pending");
    expect(JSON.stringify(f.last())).not.toContain(session);
    await f.restart();
    const competing = createResume(f.db, f.file, f.dir);
    expect(() => competing.start()).toThrow("Another DayHull service");
    await until(() => f.last()?.status === "exited");
    const notice = JSON.parse(f.log());
    expect(notice).toMatchObject({
      deliveryId: f.last()?.id,
      owner,
      session,
      event: "assign",
      cardId: 1,
      revision: 1,
      model: "test-model",
    });
    expect(f.log()).not.toContain(assignment.text);
    expect(f.db.read().cards[0].history[0].receivedAt).toBeUndefined();
    await f.restart();
    f.post({ op: "nudge", ...ref });
    await until(() => f.last()?.status === "exited");
    expect(f.log().trim().split("\n")).toHaveLength(2);
  } finally {
    await f.close();
  }
}, 12000);

test("unapproved preset rolls back, active pickup, stale revision, drop and changed binding suppress launch", async () => {
  const f = fixture();
  try {
    expect(() => f.post({ ...assignment, modelPreset: "missing" })).toThrow();
    expect(f.db.read().cards).toHaveLength(0);
    f.post(assignment);
    f.db.write((s) => deliver(s, owner, { ...ref, action: "ack" }));
    f.runner().start();
    await until(() => f.last()?.status === "cancelled");
    f.post({ op: "note", ...ref, text: "Do check this." });
    f.db.write((s) =>
      ask(s, owner, {
        key: "task",
        previousRevision: 1,
        title: "Pilot",
        goalVersion: 1,
        question: "Which pilot?",
        why: "Changes the sample",
        ifWaits: "No delay",
        effort: "2m",
        impact: "low",
        aligned: false,
        body: { type: "provide" },
      }),
    );
    await until(() => f.last()?.status === "cancelled");
    f.post({ op: "answer", id: 1, revision: 2, answer: { action: "provide", text: "Designers" } });
    f.post({ op: "drop", id: 1, revision: 2 });
    await until(() => f.last()?.status === "cancelled");
    f.post({ ...assignment, key: "other" });
    f.configure({ session: "different" });
    await f.restart();
    await until(() => f.last()?.status === "failed");
    expect(f.log()).toBe("");
  } finally {
    await f.close();
  }
}, 12000);

test("running jobs found on restart require an explicit retry and old errors never expose output", async () => {
  const f = fixture("echo private >&2; exit 9");
  try {
    f.post(assignment);
    f.db.write((s) => {
      s.resume![0].status = "running";
      s.version++;
    });
    f.runner().start();
    expect(f.last()?.status).toBe("failed");
    expect(f.log()).toBe("");
    f.post({ op: "nudge", ...ref });
    await until(() => f.last()?.status === "failed");
    expect(f.log().trim().split("\n")).toHaveLength(1);
    expect(f.last()?.error).not.toContain("private");
  } finally {
    await f.close();
  }
}, 8000);

test("timeout terminates a stuck test worker without replay", async () => {
  const f = fixture("exec /bin/sleep 20");
  try {
    f.configure({ timeoutSeconds: 1 });
    await f.restart();
    f.post(assignment);
    await until(() => f.last()?.status === "failed");
    expect(f.last()?.error).toContain("timed out");
    expect(f.log().trim().split("\n")).toHaveLength(1);
  } finally {
    await f.close();
  }
}, 9000);

test("chats are keyed per human turn, skip answered and archived messages, and send routing data only", async () => {
  const f = fixture();
  try {
    const chat = { op: "chat", owner, key: "greeting", text: "Private chat text", modelPreset: "quick" };
    f.post(chat);
    f.post(chat);
    f.db.write((s) =>
      workerChat(s, owner, { chatId: 1, replyTo: 1, key: "answer", text: "I already answered." }),
    );
    f.post({ ...chat, key: "more", chatId: 1 });
    f.post({ ...chat, key: "unrelated" });
    f.post({ op: "chatArchive", chatId: 2, archive: true });
    f.runner().start();
    await until(
      () => f.db.read().resume?.every((j) => j.status !== "running" && j.status !== "pending") === true,
    );
    expect(f.db.read().resume?.map((j) => j.status)).toEqual(["cancelled", "exited", "cancelled"]);
    expect(JSON.parse(f.log())).toMatchObject({
      event: "chat",
      chatId: 1,
      messageId: 3,
      model: "test-model",
    });
    expect(f.log()).not.toContain(chat.text);
  } finally {
    await f.close();
  }
}, 9000);

test("dropping a running card cancels the bound process", async () => {
  const f = fixture("exec /bin/sleep 20");
  try {
    f.runner().start();
    f.post(assignment);
    await until(() => f.log().length > 0);
    expect(f.last()?.status).toBe("running");
    f.post({ op: "drop", ...ref });
    await until(() => f.last()?.status === "cancelled");
  } finally {
    await f.close();
  }
}, 9000);

test("the setup helper only writes local bindings and never runs the selected command", async () => {
  const f = fixture();
  try {
    const run = (presets = "quick=small,detail=large") =>
      Bun.spawnSync(
        [
          process.execPath,
          resolve(import.meta.dir, "../src/resume-link.ts"),
          owner,
          "stdio",
          session,
          f.route.executable,
          f.dir,
          presets,
        ],
        {
          env: { DAYHULL_DATA: f.dir },
          stdin: "ignore",
          stdout: "pipe",
          stderr: "pipe",
        },
      );
    expect(run("duplicate=one,duplicate=two").exitCode).not.toBe(0);
    expect(run("bad=--flag").exitCode).not.toBe(0);
    expect(run("bad").exitCode).not.toBe(0);
    const output = run();
    expect(output.exitCode).toBe(0);
    expect(output.stdout.toString()).not.toContain(session);
    const file = join(f.dir, "resume.json");
    expect(readRoutes(file).get(owner)?.session).toBe(session);
    expect(readRoutes(file).get(owner)?.presets).toEqual({ quick: "small", detail: "large" });
    const saved = readFileSync(file, "utf8");
    expect(run().exitCode).not.toBe(0);
    expect(readFileSync(file, "utf8")).toBe(saved);
    expect(f.log()).toBe("");
  } finally {
    await f.close();
  }
});

test("a real local stdio process retrieves the saved answer, acknowledges it and finishes", async () => {
  const shellQuote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
  const f = fixture("exec " + shellQuote(process.execPath) + " --no-env-file receive.ts");
  try {
    // Simulate a trusted adapter using the same worker API as MCP and the CLI.
    const api = JSON.stringify(resolve(import.meta.dir, "../src/worker-api.ts"));
    writeFileSync(
      join(f.dir, "receive.ts"),
      [
        "import {openWorker} from " + api + ";",
        "const signal=JSON.parse(await Bun.file('log').text());",
        "const worker=openWorker(signal.owner,false);",
        "const context=worker.context({deliveryId:signal.deliveryId});",
        "if(context.owner!==signal.owner||!context.delivery)throw Error('Missing delivery');",
        "for(const k of ['deliveryId','event','cardId','revision','chatId','messageId']){",
        " if(context.delivery[k]!==signal[k])throw Error('Wrong delivery');",
        "}",
        "const ref={id:signal.cardId,revision:signal.revision};",
        "const [item]=await worker.inbox(ref);",
        "if(item.status!=='queued')throw Error('Missing answer');",
        "worker.update({...ref,action:'ack'});",
        "worker.update({...ref,action:'finish',result:'Prepared pilot for '+item.round.answer.text});",
        "worker.close();",
      ].join("\n"),
    );
    f.db.write((s) =>
      ask(s, owner, {
        key: "pilot",
        title: "Which group?",
        question: "Which pilot group?",
        goalVersion: 1,
        why: "Determines sample size.",
        ifWaits: "No time pressure.",
        effort: "2m",
        impact: "medium",
        aligned: true,
        body: { type: "provide" },
      }),
    );
    f.runner().start();
    f.post({ op: "answer", ...ref, answer: { action: "provide", text: "Designers" } });
    await until(() => f.last()?.status === "exited");
    const round = f.db.read().cards[0].history[0];
    expect(round.receivedAt).toBeGreaterThan(0);
    expect(round.result).toBe("Prepared pilot for Designers");
    expect(f.log()).not.toContain("Designers");
    expect(JSON.parse(f.log()).event).toBe("answer");
  } finally {
    await f.close();
  }
}, 9000);

test("drop and archive cancel pending deliveries across immediate reopen and unlinked restarts", async () => {
  const f = fixture();
  try {
    const detached = createResume(f.db, null, f.dir);
    const post = (change: unknown) =>
      f.db.write((s) => {
        const before = s.version;
        act(s, change);
        detached.capture(s, change, before);
      });
    const chat = { op: "chat", owner, key: "wait", text: "Wait." };
    f.post(assignment);
    f.post(chat);
    f.post({ ...chat, chatId: 1, key: "again" });
    post({ op: "drop", ...ref });
    post({ op: "chatArchive", chatId: 1, archive: true });
    expect(f.db.read().resume?.map((j) => j.status)).toEqual(["cancelled", "cancelled", "cancelled"]);
    post({ op: "restore", ...ref });
    post({ op: "chatArchive", chatId: 1, archive: false });
    await f.restart();
    f.post({ ...chat, chatId: 1, key: "fresh" });
    await until(() => f.last()?.status === "exited");
    expect(JSON.parse(f.log())).toMatchObject({ event: "chat", chatId: 1, messageId: 3 });
  } finally {
    await f.close();
  }
}, 9000);

test("an active card cancellation survives restore, as does a queued chat behind that card", async () => {
  const f = fixture("exec /bin/sleep 20");
  try {
    f.runner().start();
    f.post(assignment);
    await until(() => f.log().length > 0);
    f.post({ op: "chat", owner, key: "busy", text: "Wait." });
    f.post({ op: "chatArchive", chatId: 1, archive: true });
    f.post({ op: "chatArchive", chatId: 1, archive: false });
    f.post({ op: "drop", ...ref });
    f.post({ op: "restore", ...ref });
    expect(f.db.read().resume?.[0].cancelRequestedAt).toBeNumber();
    expect(f.last()?.status).toBe("cancelled");
    await until(() => f.db.read().resume?.[0].status === "cancelled");
    expect(JSON.parse(f.log())).toMatchObject({ event: "assign" });
  } finally {
    await f.close();
  }
}, 9000);

test("an unlinked board can cancel a running chat, including through a restart", async () => {
  const f = fixture("exec /bin/sleep 20");
  try {
    const detached = createResume(f.db, null, f.dir);
    f.configure({ timeoutSeconds: 10 });
    await f.restart();
    f.post({ op: "chat", owner, key: "active", text: "Wait." });
    await until(() => f.log().length > 0);
    for (const archive of [true, false]) {
      const change = { op: "chatArchive", chatId: 1, archive };
      f.db.write((s) => {
        const before = s.version;
        act(s, change);
        detached.capture(s, change, before);
      });
    }
    await until(() => f.last()?.status === "cancelled");
    // Simulate a crash after a durable cancellation request but before exit.
    f.db.write((s) => {
      s.resume![0].status = "running";
      s.version++;
    });
    await f.restart();
    expect(f.last()?.status).toBe("cancelled");
    expect(f.last()?.error).toBeUndefined();
  } finally {
    await f.close();
  }
}, 9000);

test("notes and nudges preserve a pending answer’s explicit preset unless replaced", async () => {
  const f = fixture();
  try {
    f.configure({ presets: { quick: "test-model", other: "other-model" } });
    await f.restart();
    f.db.write((s) =>
      ask(s, owner, {
        key: "check",
        title: "Confirm",
        question: "Which pilot?",
        goalVersion: 1,
        why: "Chooses the pilot.",
        ifWaits: "No change.",
        effort: "2m",
        impact: "low",
        aligned: false,
        body: { type: "provide" },
      }),
    );
    f.post({ op: "answer", ...ref, modelPreset: "quick", answer: { action: "provide", text: "Designers" } });
    const first = f.last()!;
    f.post({ op: "note", ...ref, text: "Second detail." });
    expect(f.last()).toMatchObject({ event: "note", modelPreset: "quick", binding: first.binding });
    f.post({ op: "nudge", ...ref });
    expect(f.last()).toMatchObject({ event: "nudge", modelPreset: "quick", binding: first.binding });
    f.post({ op: "note", ...ref, text: "Third detail.", modelPreset: "other" });
    f.post({ op: "note", ...ref, text: "Fourth detail." });
    expect(f.last()?.modelPreset).toBe("other");
    expect(f.last()?.binding).not.toBe(first.binding);
    await until(() => f.last()?.status === "exited");
    expect(JSON.parse(f.log())).toMatchObject({ model: "other-model", event: "note" });
  } finally {
    await f.close();
  }
}, 9000);

test("delivery verification rejects another board with the same worker, card and revision", async () => {
  const first = fixture(),
    second = fixture();
  try {
    for (const f of [first, second]) {
      f.post(assignment);
      f.db.write((s) => {
        s.resume![0].status = "running";
        s.version++;
      });
    }
    const id = first.last()!.id;
    const api = JSON.stringify(resolve(import.meta.dir, "../src/worker-api.ts"));
    const code = [
      "import {openWorker} from " + api + ";",
      "const worker=openWorker(process.argv[2],false);",
      "try{console.log(JSON.stringify(worker.context({deliveryId:process.argv[3]}).delivery))}",
      "catch{console.log('rejected')}finally{worker.close()}",
    ].join("\n");
    const check = (dir: string, name = owner) => {
      const path = join(dir, "validate.ts");
      writeFileSync(path, code);
      const result = Bun.spawnSync([process.execPath, "--no-env-file", path, name, id], {
        cwd: dir,
        env: { DAYHULL_DATA: dir, HOME: dir, TMPDIR: dir },
      });
      expect(result.exitCode).toBe(0);
      return result.stdout.toString().trim();
    };
    expect(JSON.parse(check(first.dir))).toEqual({ deliveryId: id, cardId: 1, revision: 1, event: "assign" });
    expect(check(second.dir)).toBe("rejected");
    expect(check(first.dir, "other")).toBe("rejected");
    first.post({ op: "drop", ...ref });
    first.post({ op: "restore", ...ref });
    expect(check(first.dir)).toBe("rejected");
  } finally {
    await first.close();
    await second.close();
  }
});

test("failed chat retries require a click, retain the exact message and choose a fresh model", async () => {
  const f = fixture("exit 1");
  const retry = { op: "chatRetry", chatId: 1, messageId: 1 };
  try {
    f.post({ op: "chat", owner, key: "greeting", text: "A private message", modelPreset: "quick" });
    const original = f.db.read().chats;
    expect(() => f.post(retry)).toThrow();
    f.runner().start();
    await until(() => f.last()?.status === "failed");
    await f.restart();
    await Bun.sleep(900);
    expect(f.db.read().resume).toHaveLength(1);
    expect(() => f.post({ ...retry, modelPreset: "missing" })).toThrow();
    f.post(retry);
    expect(f.last()?.modelPreset).toBeUndefined();
    await until(() => f.last()?.status === "failed");
    f.post({ ...retry, modelPreset: "quick" });
    await until(() => f.last()?.status === "failed");
    const turns = f
      .log()
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(turns).toHaveLength(3);
    expect(new Set(turns.map((t) => t.deliveryId)).size).toBe(3);
    expect(turns.map((t) => t.model)).toEqual(["test-model", undefined, "test-model"]);
    for (const turn of turns) expect(turn).toMatchObject({ event: "chat", owner, chatId: 1, messageId: 1 });
    expect(f.db.read().chats).toEqual(original);
    expect(f.log()).not.toContain("A private message");
  } finally {
    await f.close();
  }
}, 10000);

test("linking a worker enables retry of an earlier open message without replaying its neighbors", async () => {
  const f = fixture();
  const bare = createResume(f.db, null, f.dir);
  function detached(change: unknown) {
    f.db.write((s) => {
      const before = s.version;
      act(s, change);
      bare.capture(s, change, before);
    });
  }
  const retry = { op: "chatRetry", chatId: 1, messageId: 1 };
  try {
    detached({ op: "chat", owner, text: "First message", key: "first" });
    detached({ op: "chat", owner, chatId: 1, text: "Later message", key: "second" });
    detached({ op: "chat", owner: "other", text: "Other worker", key: "third" });
    expect(() => detached(retry)).toThrow();
    expect(() => f.post({ ...retry, chatId: 2 })).toThrow();
    expect(() => f.post({ ...retry, messageId: 99 })).toThrow();
    expect(() => f.post({ ...retry, owner: "other" })).toThrow();
    f.post({ op: "chatArchive", chatId: 1, archive: true });
    expect(() => f.post(retry)).toThrow();
    f.post({ op: "chatArchive", chatId: 1, archive: false });
    expect(f.db.read().resume).toBeUndefined();
    f.post(retry);
    expect(f.last()).toMatchObject({ owner, event: "chat", chatId: 1, messageId: 1, status: "pending" });
    f.runner().start();
    await until(() => f.last()?.status === "exited");
    expect(JSON.parse(f.log())).toMatchObject({ owner, event: "chat", chatId: 1, messageId: 1 });
    f.db.write((s) => workerChat(s, owner, { chatId: 1, key: "answer", replyTo: 1, text: "Answered." }));
    expect(() => f.post(retry)).toThrow();
    expect(() => f.post({ ...retry, messageId: 3 })).toThrow();
    expect(f.db.read().resume).toHaveLength(1);
  } finally {
    await f.close();
  }
}, 9000);

test("a running chat delivery blocks the same retry, and a late reply cancels an unlaunched retry", async () => {
  const f = fixture("exec /bin/sleep 20");
  const retry = { op: "chatRetry", chatId: 1, messageId: 1 };
  try {
    f.post({ op: "chat", owner, key: "greeting", text: "Hello." });
    f.runner().start();
    await until(() => f.log().length > 0);
    expect(() => f.post(retry)).toThrow();
    expect(f.db.read().resume).toHaveLength(1);
    f.post({ op: "chatArchive", chatId: 1, archive: true });
    f.post({ op: "chatArchive", chatId: 1, archive: false });
    await until(() => f.last()?.status === "cancelled");
    f.post(retry);
    f.db.write((s) => workerChat(s, owner, { chatId: 1, key: "arrived", replyTo: 1, text: "I replied." }));
    await until(() => f.last()?.status === "cancelled");
    expect(f.log().trim().split("\n")).toHaveLength(1);
  } finally {
    await f.close();
  }
}, 9000);

function seedQuestion(db: ReturnType<typeof storage>) {
  db.write((s) =>
    ask(s, owner, {
      key: "review",
      title: "Confirm pilot",
      question: "Which group?",
      goalVersion: 1,
      why: "Affects timing.",
      ifWaits: "No change.",
      effort: "2m",
      impact: "low",
      aligned: false,
      body: { type: "provide" },
    }),
  );
}
const answer = { op: "answer", ...ref, answer: { action: "provide", text: "Engineering" } };

test("two browser submissions to the same round queue at most one answer and one delivery", async () => {
  const f = fixture();
  const other = storage(f.dir);
  try {
    seedQuestion(f.db);
    f.post({ ...answer, modelPreset: "quick" });
    const one = f.db.read();
    for (const text of ["Engineering", "Design"]) {
      const change = { ...answer, answer: { action: "provide", text } };
      expect(() =>
        other.write((s) => {
          const before = s.version;
          act(s, change);
          f.runner().capture(s, change, before);
        }),
      ).toThrow();
    }
    expect(other.read()).toEqual(one);
    f.runner().start();
    await until(() => f.last()?.status === "exited");
    expect(JSON.parse(f.log())).toMatchObject({
      event: "answer",
      model: "test-model",
      revision: 1,
      cardId: 1,
    });
    expect(f.db.read().resume).toHaveLength(1);
  } finally {
    other.close();
    await f.close();
  }
}, 9000);

test("an answer submitted while unlinked cancels earlier pending notes on the same question", async () => {
  const f = fixture();
  try {
    seedQuestion(f.db);
    f.post({ op: "note", ...ref, text: "Trying the shorter model", modelPreset: "quick" });
    const bare = createResume(f.db, null, f.dir);
    f.db.write((s) => {
      const before = s.version;
      act(s, answer);
      bare.capture(s, answer, before);
    });
    expect(f.last()?.status).toBe("cancelled");
    await f.restart();
    f.post({ op: "nudge", ...ref });
    await until(() => f.last()?.status === "exited");
    const out = JSON.parse(f.log());
    expect(out.event).toBe("nudge");
    expect(out.model).toBeUndefined();
  } finally {
    await f.close();
  }
}, 9000);

test("a running note turn cannot take over a subsequent answer, and a second unlinked server cannot take over the dispatcher", async () => {
  const f = fixture("if [ ! -e ready ]; then : >ready; exec /bin/sleep 15; fi");
  try {
    seedQuestion(f.db);
    f.runner().start();
    f.post({ op: "note", ...ref, text: "Discuss options.", modelPreset: "quick" });
    await until(() => existsSync(join(f.dir, "ready")));
    const bare = createResume(f.db, null, f.dir);
    bare.start();
    expect(f.last()?.status).toBe("running");
    f.post(answer);
    await until(() => f.last()?.status === "exited");
    expect(f.db.read().resume?.map((j) => j.status)).toEqual(["cancelled", "exited"]);
    const turns = f
      .log()
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(turns[0]).toMatchObject({ event: "note", model: "test-model" });
    expect(turns[1].event).toBe("answer");
    expect(turns[1].model).toBeUndefined();
  } finally {
    await f.close();
  }
}, 10000);

test("unlinked recovery exposes interrupted work without launching any pending turn", async () => {
  const f = fixture();
  try {
    f.post(assignment);
    f.post({ ...assignment, key: "second" });
    f.db.write((s) => {
      s.resume![0].status = "running";
      s.resume![1].createdAt = Date.now() + 86400000;
      s.version++;
    });
    const bare = createResume(f.db, null, f.dir);
    bare.start();
    expect(f.db.read().resume?.map((j) => j.status)).toEqual(["failed", "pending"]);
    expect(f.log()).toBe("");
    // The disabled service released the lock. A clock correction during the
    // interruption should not leave the pending turn stranded until tomorrow.
    f.runner().start();
    await until(() => f.last()?.status === "exited");
    expect(JSON.parse(f.log()).cardId).toBe(2);
  } finally {
    await f.close();
  }
}, 9000);

const stopCard = (job: ResumeJob) => ({
  op: "stop",
  deliveryId: job.id,
  cardId: job.cardId,
  revision: job.revision,
});
const stopChat = (job: ResumeJob) => ({
  op: "stop",
  deliveryId: job.id,
  chatId: job.chatId,
  messageId: job.messageId,
});

// Use a real isolated worker connection, including its long-polling inbox.
function inspectWorker(dir: string, script: string) {
  const api = JSON.stringify(resolve(import.meta.dir, "../src/worker-api.ts"));
  const body = [
    "import {openWorker} from " + api + ";",
    "const w = openWorker('writer', false);",
    "try {",
    script,
    "} finally { w.close(); }",
  ].join("\n");
  const child = Bun.spawnSync([process.execPath, "--no-env-file", "-e", body], {
    cwd: dir,
    env: { DAYHULL_DATA: dir, HOME: dir, TMPDIR: dir },
  });
  if (child.exitCode !== 0) throw Error(child.stderr.toString());
  return JSON.parse(child.stdout.toString());
}

test("stop targets one pending assignment and persists across restart until a nudge", async () => {
  const f = fixture();
  try {
    f.post(assignment);
    const stop = stopCard(f.last()!);
    const original = f.db.read();
    for (const invalid of [
      { deliveryId: "unknown" },
      { deliveryId: crypto.randomUUID() },
      { revision: 2 },
      { cardId: 2 },
      { owner },
      { chatId: 1, messageId: 1 },
      { revision: undefined },
    ])
      expect(() => f.post({ ...stop, ...invalid })).toThrow();
    expect(f.db.read()).toEqual(original);

    // Revoke from a second unlinked server before the linked one has started.
    const bare = createResume(f.db, null, f.dir);
    f.db.write((s) => {
      const before = s.version;
      act(s, stop);
      bare.capture(s, stop, before);
    });
    const stopped = f.db.read();
    expect(stopped.cards[0].droppedAt).toBeUndefined();
    expect(stopped.cards[0].stoppedAt).toBeGreaterThan(0);
    expect(stopped.cards[0].history).toEqual(original.cards[0].history);
    expect(f.last()?.status).toBe("cancelled");
    f.post(stop);
    f.post(assignment);
    expect(f.db.read()).toEqual(stopped);
    expect(() => f.db.write((s) => deliver(s, owner, { ...ref, action: "ack" }))).toThrow();
    const [list, direct] = inspectWorker(
      f.dir,
      "console.log(JSON.stringify([await w.inbox({}),await w.inbox({id:1,revision:1,waitSeconds:2})]));",
    );
    expect(list).toEqual([]);
    expect(direct).toMatchObject([{ status: "stopped", id: 1, revision: 1 }]);
    expect(direct[0].round).toBeUndefined();
    await f.restart();
    f.post({ op: "nudge", ...ref });
    f.post(stop); // A delayed second click cannot stop the replacement.
    expect(f.db.read().cards[0].stoppedAt).toBeUndefined();
    await until(() => f.last()?.status === "exited");
    expect(JSON.parse(f.log())).toMatchObject({ event: "nudge", cardId: 1 });
    expect(() => f.post(stopCard(f.last()!))).toThrow();
  } finally {
    await f.close();
  }
}, 9000);

test("stop signals a running, acknowledged process without dropping its card or undoing its answer", async () => {
  const f = fixture(
    [
      "if [ -e ready ]; then exit 0; fi",
      "trap ': >terminated; exit 0' TERM",
      ": >ready",
      "while :; do /bin/sleep 1; done",
    ].join("\n"),
  );
  try {
    f.configure({ timeoutSeconds: 15 });
    await f.restart();
    seedQuestion(f.db);
    f.post(answer);
    await until(() => existsSync(join(f.dir, "ready")));
    f.db.write((s) => deliver(s, owner, { ...ref, action: "ack" }));
    const stop = stopCard(f.last()!);
    f.post(stop);
    expect(f.last()?.cancelRequestedAt).toBeGreaterThan(0);
    expect(() => f.post({ op: "nudge", ...ref })).toThrow();
    for (const change of [
      { action: "finish", result: "stale" },
      { action: "note", text: "stale" },
      { action: "progress", progress: "stale" },
    ])
      expect(() => f.db.write((s) => deliver(s, owner, { ...ref, ...change }))).toThrow();
    await until(() => f.last()?.status === "cancelled");
    expect(existsSync(join(f.dir, "terminated"))).toBe(true);
    const round = f.db.read().cards[0].history[0];
    expect(round.receivedAt).toBeGreaterThan(0);
    expect(round.answer).toEqual({ action: "provide", text: "Engineering" });
    expect(round.result).toBeUndefined();
    expect(() => f.db.write((s) => ask(s, owner, { ...round.ask, previousRevision: 1 }))).toThrow();
    f.post({ op: "nudge", ...ref });
    await until(() => f.last()?.status === "exited");
    f.db.write((s) => deliver(s, owner, { ...ref, action: "finish", result: "resumed" }));
    expect(f.db.read().cards[0].history[0].result).toBe("resumed");
    expect(f.log().trim().split("\n")).toHaveLength(2);
  } finally {
    await f.close();
  }
}, 10000);

test("stop rejects a completed pickup race and isolates a pending note from the active turn", async () => {
  const f = fixture();
  try {
    f.post(assignment);
    const pending = stopCard(f.last()!);
    f.db.write((s) => deliver(s, owner, { ...ref, action: "ack" }));
    expect(() => f.post(pending)).toThrow();
    f.db.write((s) => {
      s.resume![0].status = "running";
      s.version++;
    });
    f.post({ op: "note", ...ref, text: "Additional detail" });
    f.post(stopCard(f.last()!));
    expect(f.db.read().resume?.map((j) => j.status)).toEqual(["running", "cancelled"]);
    expect(f.db.read().cards[0].stoppedAt).toBeUndefined();
    f.db.write((s) => deliver(s, owner, { ...ref, action: "finish", result: "already finished" }));
    expect(() => f.post(pending)).toThrow();
  } finally {
    await f.close();
  }
});

test("cancelled chat turns stay out of pickup, reject late replies, and require explicit retry", async () => {
  const f = fixture("if [ ! -e ready ]; then : >ready; exec /bin/sleep 15; fi");
  try {
    const message = { op: "chat", owner, key: "greeting", text: "Canceled private request" };
    const retry = { op: "chatRetry", chatId: 1, messageId: 1 };
    f.runner().start();
    f.post(message);
    await until(() => existsSync(join(f.dir, "ready")));
    const stop = stopChat(f.last()!);
    f.post(stop);
    expect(() => f.post(retry)).toThrow();
    await until(() => f.last()?.status === "cancelled");
    await f.restart();
    f.post(message);
    expect(f.db.read().resume).toHaveLength(1);
    expect(f.db.read().chats![0].archivedAt).toBeUndefined();
    const reply = { chatId: 1, replyTo: 1, key: stop.deliveryId, text: "late" };
    expect(() => f.db.write((s) => workerChat(s, owner, reply))).toThrow();
    expect(() => f.post({ ...retry, modelPreset: "missing" })).toThrow();
    expect(f.db.read().chats![0].messages[0].stoppedAt).toBeGreaterThan(0);
    f.post(retry);
    expect(f.db.read().chats![0].messages[0].stoppedAt).toBeUndefined();
    expect(() => f.db.write((s) => workerChat(s, owner, reply))).toThrow();
    await until(() => f.last()?.status === "exited");
    const key = f.last()!.id;
    const result = f.db.write((s) => workerChat(s, owner, { ...reply, key, text: "new reply" }));
    expect(result).toMatchObject({ messageId: 2 });
    expect(f.log().trim().split("\n")).toHaveLength(2);
  } finally {
    await f.close();
  }
}, 10000);

test("an MCP wait and writes remain bound to the stopped delivery even after a new turn", async () => {
  const f = fixture();
  try {
    f.post(assignment);
    f.db.write((s) => {
      s.resume![0].status = "running";
      deliver(s, owner, { ...ref, action: "ack" });
    });
    const id = f.last()!.id;
    const result = inspectWorker(
      f.dir,
      [
        "const {storage}=await import(" +
          JSON.stringify(resolve(import.meta.dir, "../src/storage.ts")) +
          ");",
        "const {act}=await import(" + JSON.stringify(resolve(import.meta.dir, "../src/core.ts")) + ");",
        "const db=storage();",
        "const deliveryId=" + JSON.stringify(id) + ";",
        "w.context({deliveryId});",
        "const pending=w.inbox({waitSeconds:2}).then(()=>false,()=>true);",
        "db.write(s=>act(s,{op:'stop',deliveryId,cardId:1,revision:1}));",
        "db.write(s=>{s.resume[0].status='cancelled';act(s,{op:'nudge',id:1,revision:1})});",
        "function blocked(fn){try{fn();return false;}catch{return true;}}",
        "const update={id:1,revision:1,action:'finish',result:'late'};",
        "const old=blocked(()=>w.update(update));",
        "const denied=blocked(()=>w.context({deliveryId}));",
        "w.context({});",
        "const fresh=await w.inbox({id:1});",
        "console.log(JSON.stringify({old,denied,fresh:fresh[0].status,wait:await pending}));",
        "db.close();",
      ].join("\n"),
    );
    expect(result).toEqual({ old: true, denied: true, fresh: "received", wait: true });
  } finally {
    await f.close();
  }
});

test("cancelled notes neither erase the user's question nor reawaken on identical post", async () => {
  const f = fixture();
  try {
    seedQuestion(f.db);
    const note = { op: "note", ...ref, text: "Do we have a third option?" };
    f.post(note);
    f.post(stopCard(f.last()!));
    f.post(note);
    expect(f.db.read().resume).toHaveLength(1);
    expect(f.db.read().cards[0].stoppedAt).toBeGreaterThan(0);
    f.post({ ...note, text: "Please explain the second option." });
    expect(f.db.read().cards[0].stoppedAt).toBeUndefined();
    f.post(stopCard(f.last()!));
    f.post(answer);
    expect(f.db.read().cards[0].stoppedAt).toBeUndefined();
    expect(f.db.read().resume?.map((j) => j.status)).toEqual(["cancelled", "cancelled", "pending"]);
  } finally {
    await f.close();
  }
});

test("each native adapter can bind its own profile without arbitrary environment overrides", async () => {
  const f = fixture();
  try {
    for (const [adapter, key] of [
      ["codex", "CODEX_HOME"],
      ["claude", "CLAUDE_CONFIG_DIR"],
      ["hermes", "HERMES_HOME"],
    ] as const) {
      f.configure({ adapter, clientHome: f.dir });
      const route = readRoutes(f.file).get(owner)!;
      expect(clientProfile(route)).toEqual({ [key]: f.dir });
      expect(fingerprint(route)).not.toBe(fingerprint({ ...route, clientHome: undefined }));
    }
    for (const invalid of [
      { clientHome: f.dir },
      { adapter: "codex", clientHome: "relative" },
      { adapter: "claude", clientHome: f.file },
      { adapter: "hermes", env: { EXTRA: "unused" } },
    ]) {
      f.configure(invalid);
      expect(() => readRoutes(f.file)).toThrow();
    }
  } finally {
    await f.close();
  }
});

test("profile changes cannot redirect an existing queued handoff", async () => {
  const f = fixture('echo "$CODEX_HOME" > profile');
  try {
    f.configure({ adapter: "codex", clientHome: f.dir });
    await f.restart();
    f.post(assignment);
    f.configure({ adapter: "codex", clientHome: resolve(f.dir, "..") });
    await f.restart();
    await until(() => f.last()?.status === "failed");
    expect(f.log()).toBe("");
    expect(f.last()?.error).toContain("configuration changed");
    f.configure({ adapter: "codex", clientHome: f.dir });
    await f.restart();
    f.post({ op: "nudge", ...ref });
    await until(() => f.last()?.status === "exited");
    expect(readFileSync(join(f.dir, "profile"), "utf8").trim()).toBe(f.dir);
    expect(f.log()).not.toContain(f.dir);
  } finally {
    await f.close();
  }
});

import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { storage } from "../src/storage.ts";
test("worker, planner and human share a durable board across restarts", async () => {
  const data = mkdtempSync(join(tmpdir(), "dayhull-"));
  const port = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
  const n = port.port!;
  port.stop(true);
  const origin = "http://127.0.0.1:" + n;
  const env = { DAYHULL_DATA: data, DAYHULL_PORT: String(n) };
  const start = () =>
    Bun.spawn([process.execPath, resolve(import.meta.dir, "../src/web.ts")], {
      env,
      stdout: "pipe",
      stderr: "inherit",
    });
  let web = start();
  const clients: Client[] = [];
  async function connect(...args: string[]) {
    const client = new Client({ name: "test", version: "1.0" });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [resolve(import.meta.dir, "../src/agent.ts"), ...args],
        env,
      }),
    );
    clients.push(client);
    return client;
  }
  async function call(c: Client, name: string, args: Record<string, unknown> = {}) {
    const response = await c.callTool({ name: "dayhull_" + name, arguments: args });
    const payload = (response.content as { text: string }[])[0].text;
    if (response.isError) throw Error(payload);
    return JSON.parse(payload);
  }
  let instance = "";
  const session = () => ({ "X-DayHull": "1", "X-DayHull-Instance": instance });
  const human = (data: unknown, from = origin) =>
    fetch(origin + "/board", {
      method: "POST",
      headers: { origin: from, "content-type": "application/json", ...session() },
      body: JSON.stringify(data),
    });
  try {
    await web.stdout.getReader().read();
    instance = (await fetch(origin)).headers.get("x-dayhull-instance")!;
    expect(instance).toBeTruthy();
    expect((await human({}, "https://example.org")).status).toBe(403);
    for (const path of ["/board", "/setup", "/routes", "/files/" + crypto.randomUUID()]) {
      expect((await fetch(origin + path)).status).toBe(403);
      expect(
        (await fetch(origin + path, { headers: { "X-DayHull": "1", origin: "https://example.org" } })).status,
      ).toBe(403);
      expect((await fetch(origin + path, { method: "OPTIONS" })).status).toBe(403);
    }
    const setup = await fetch(origin + "/setup", { headers: session() });
    expect(((await setup.json()) as { data: string }).data).toBe(data);
    expect(setup.headers.get("cache-control")).toBe("no-store");
    const page = await fetch(origin);
    expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(await page.text()).not.toContain(data);
    expect(await (await fetch(origin + "/demo.js")).text()).not.toContain(data);
    const current = await fetch(origin + "/board", { headers: session() });
    const unchanged = await fetch(origin + "/board", {
      headers: { ...session(), "If-None-Match": current.headers.get("etag")! },
    });
    expect(unchanged.status).toBe(304);
    expect(
      (
        await fetch(origin + "/board", {
          method: "POST",
          body: "{}",
          headers: { "X-DayHull": "1", "Content-Type": "application/json" },
        })
      ).status,
    ).toBe(403);
    expect(
      (await fetch(origin + "/board", { method: "POST", body: "{}", headers: { "X-DayHull": "1", origin } }))
        .status,
    ).toBe(403);
    expect((await human({ op: "goal", goal: "Improve activation", goalVersion: 0 })).ok).toBe(true);
    const a = await connect("writer"),
      p = await connect("planner", "--planner");
    expect((await a.listTools()).tools.length).toBe(7);
    expect((await a.listTools()).tools.map((t) => t.name)).not.toContain("dayhull_brief");
    expect((await p.listTools()).tools.map((t) => t.name)).toContain("dayhull_brief");
    expect((await call(a, "context")).goalVersion).toBe(1);
    const body = {
      key: "cohort",
      goalVersion: 1,
      title: "Pilot cohort",
      question: "Which pilot cohort goes first?",
      why: "The selected cohort sets the onboarding workload.",
      ifWaits: "Six teams stay blocked.",
      aligned: true,
      effort: "2m",
      impact: "high",
      body: { type: "decide", options: [{ label: "New teams" }, { label: "Returning teams" }], recommend: 1 },
    };
    const limits = await a.callTool({ name: "dayhull_ask", arguments: { ...body, waitSeconds: 21 } });
    expect(limits.isError).toBe(true);
    const invalid = await a.callTool({ name: "dayhull_ask", arguments: { ...body, owner: "other" } });
    expect(invalid.isError).toBe(true);
    const ticket = await call(a, "ask", body);
    expect(ticket.id).toBe(1);
    expect((await call(a, "ask", body)).id).toBe(1);
    expect(await call(p, "inbox")).toEqual([]);
    const contents = "One fictional cohort.";
    const upload = (name: string, from = origin) =>
      fetch(origin + "/files", {
        method: "POST",
        body: contents,
        headers: {
          ...session(),
          origin: from,
          "content-type": "application/octet-stream",
          "x-name": name,
          "x-worker": "writer",
        },
      });
    expect((await upload("sample.txt", "https://example.org")).status).toBe(403);
    expect((await upload("broken.pdf")).status).toBe(400);
    const staged = await upload("sample.txt");
    expect(staged.ok).toBe(true);
    const manifest = (await staged.json()) as { id: string };
    const file = origin + "/files/" + manifest.id;
    const workerRead = (client: Client) =>
      client.callTool({ name: "dayhull_file", arguments: { id: manifest.id } });
    expect((await workerRead(a)).isError).toBe(true);
    const note = {
      op: "note",
      id: 1,
      revision: 1,
      text: "Have we included returning teams?",
      files: [manifest],
    };
    expect((await human({ ...note, files: [{ ...manifest, name: "changed.txt" }] })).status).toBe(409);
    expect((await workerRead(a)).isError).toBe(true);
    expect((await human(note)).ok).toBe(true);
    expect((await workerRead(p)).isError).toBe(true);
    const attached = await call(a, "file", { id: manifest.id });
    expect(Buffer.from(attached.base64, "base64").toString()).toBe(contents);
    const download = await fetch(file, { headers: session() });
    expect(download.headers.get("content-disposition")).toBe("attachment");
    expect(await download.text()).toBe(contents);
    expect((await call(a, "inbox", { id: 1, revision: 1 }))[0].notes[0].text).toBe(note.text);
    await call(a, "update", { id: 1, revision: 1, action: "note", text: "Yes, they are option two." });
    expect((await call(a, "inbox"))[0].status).toBe("waiting");
    const stack = await call(p, "stack");
    await call(p, "rank", {
      snapshot: stack.snapshot,
      moveId: 1,
      moveWhy: "Release the first group.",
      ordered: [{ id: 1, why: "Six teams are stuck.", impact: "high", tier: "now", aligned: true }],
    });
    expect(stack.briefSaved).toBe(false);
    const brief = {
      date: stack.localDate,
      goalVersion: stack.goalVersion,
      lead: "Choose a cohort to unblock the pilot.",
      slots: [{ start: "09:00", end: "09:15", what: "Cohort review" }],
      sections: [{ title: "Where to start", text: "Six teams are waiting for the first group." }],
    };
    const saved = await call(p, "brief", brief);
    expect(saved.date).toBe(stack.localDate);
    expect(await call(p, "brief", brief)).toEqual(saved);
    expect((await call(p, "stack")).briefSaved).toBe(true);
    const revised = await p.callTool({
      name: "dayhull_brief",
      arguments: { ...brief, lead: "Replace today's entry." },
    });
    expect(revised.isError).toBe(true);
    const immediate = call(a, "ask", { ...body, waitSeconds: 3 });
    const command = { op: "answer", id: 1, revision: 1, answer: { action: "choose", choice: 2 } };
    const attempts = await Promise.all([human(command), human(command)]);
    expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await immediate).round.answer.choice).toBe(2);
    expect((await human({ op: "nudge", id: 1, revision: 1 })).ok).toBe(true);
    await a.close();
    web.kill();
    await web.exited;
    web = start();
    await web.stdout.getReader().read();
    expect((await human(command)).status).toBe(412);
    expect((await fetch(origin + "/board", { headers: session() })).status).toBe(412);
    expect((await upload("stale.txt")).status).toBe(412);
    expect((await fetch(file, { headers: session() })).status).toBe(412);
    expect(
      (await fetch(file, { method: "DELETE", headers: { ...session(), origin, "x-worker": "writer" } }))
        .status,
    ).toBe(412);
    const previous = instance;
    instance = (await fetch(origin)).headers.get("x-dayhull-instance")!;
    expect(instance).not.toBe(previous);
    expect(await (await fetch(file, { headers: session() })).text()).toBe(contents);
    // A shell worker can recover the same queued answer without consuming it.
    const shell = Bun.spawn(
      [process.execPath, resolve(import.meta.dir, "../src/worker.ts"), "writer", "inbox", "--id", "1"],
      {
        env,
        stdout: "pipe",
        stderr: "inherit",
      },
    );
    const [recovered] = await new Response(shell.stdout).json();
    expect(await shell.exited).toBe(0);
    expect(recovered.status).toBe("queued");
    expect(recovered.round.answer.choice).toBe(2);
    const b = await connect("writer");
    const inbox = await call(b, "inbox");
    expect(inbox[0].round.answer.choice).toBe(2);
    expect(inbox[0].nudgeAt).toBeGreaterThan(0);
    const receipt = { id: 1, revision: 1, action: "ack" };
    expect((await call(b, "update", receipt)).status).toBe("received");
    await call(b, "update", { ...receipt, action: "progress", progress: "Checking pilot names" });
    expect((await call(b, "inbox"))[0].progress).toBe("Checking pilot names");
    expect(
      (
        await call(b, "ask", {
          ...body,
          previousRevision: 1,
          changed: "Returning teams selected.",
          question: "Which pilot?",
          body: { type: "provide" },
        })
      ).revision,
    ).toBe(2);
    expect((await human(command)).status).toBe(409);
    const waiting = call(b, "inbox", { id: 1, revision: 2, waitSeconds: 2 });
    await Bun.sleep(100);
    expect(
      (await human({ ...command, revision: 2, answer: { action: "provide", text: "Pilot A" } })).ok,
    ).toBe(true);
    expect((await waiting)[0].round.answer.text).toBe("Pilot A");
    await call(b, "update", { ...receipt, revision: 2 });
    await call(b, "update", { id: 1, revision: 2, action: "finish", result: "Prepared pilot brief." });
    expect(await call(b, "inbox")).toEqual([]);
    const assignment = call(b, "inbox", { waitSeconds: 3 });
    expect(
      (
        await human({
          op: "assign",
          owner: "writer",
          key: "checklist",
          title: "Create a checklist",
          text: "Draft the setup steps.",
          goalVersion: 1,
        })
      ).ok,
    ).toBe(true);
    const [task] = await assignment;
    expect(task.status).toBe("queued");
    expect(task.round.origin).toBe("assignment");
    expect(task.round.answer.text).toBe("Draft the setup steps.");
    expect(await call(p, "inbox")).toEqual([]);
    const ref = { id: task.id, revision: task.revision };
    await call(b, "update", { ...ref, action: "ack" });
    await call(b, "update", { ...ref, action: "finish", result: "Drafted the setup checklist." });
    expect(await call(b, "inbox")).toEqual([]);
    const db = storage(data);
    expect(db.read().cards[0].history.length).toBe(2);
    expect(db.read().briefs).toHaveLength(1);
    expect(db.read().briefs?.[0].sections).toEqual(brief.sections);
    db.close();
  } finally {
    await Promise.allSettled(clients.map((c) => c.close()));
    web.kill();
    await web.exited;
    rmSync(data, { recursive: true, force: true });
  }
}, 15000);

import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { latest, status, type State } from "../src/core.ts";

test("the disposable HTTP board launches two separate scripted turns and cleans up on stop", async () => {
  const root = mkdtempSync(join(tmpdir(), "dayhull-launch-"));
  const unused = join(root, "do-not-open");
  const child = Bun.spawn({
    cmd: [process.execPath, "--no-env-file", resolve(import.meta.dir, "../scripts/try-resume.ts")],
    cwd: root,
    env: {
      HOME: root,
      TMPDIR: root,
      DAYHULL_DATA: unused,
      DAYHULL_PORT: "invalid",
      DAYHULL_RESUME: join(unused, "never.json"),
      CODEX_HOME: unused,
      HERMES_HOME: unused,
    },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "inherit",
  });
  const timeout = setTimeout(() => child.kill("SIGTERM"), 21000);
  const temporary = () => readdirSync(root).filter((name) => name.startsWith("dayhull-trial-"));
  try {
    const reader = child.stdout.getReader();
    let output = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) throw Error("Trial board exited before startup.");
      output += new TextDecoder().decode(value);
      if (/Open http:\/\/127\.0\.0\.1:\d+\n/.test(output)) break;
    }
    expect(output).toContain("Temporary trial");
    expect(temporary()).toHaveLength(1);
    expect(statSync(join(root, temporary()[0], "trial-worker.mjs")).mode & 0o777).toBe(0o700);
    const origin = output.match(/Open (http:\/\/127\.0\.0\.1:\d+)/)![1];
    const home = await fetch(origin);
    const instance = home.headers.get("X-DayHull-Instance");
    expect(instance).toBeTruthy();
    expect(await home.text()).toContain('data-trial="true"');
    const headers = { "X-DayHull": "1", "X-DayHull-Instance": instance!, origin };
    const get = async () => {
      const r = await fetch(origin + "/board", { headers });
      if (!r.ok) throw Error("Trial board returned HTTP " + r.status);
      return (await r.json()) as State;
    };
    const submit = async (revision: number, answer: unknown, modelPreset?: string) => {
      const response = await fetch(origin + "/board", {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ op: "answer", id: 1, revision, answer, modelPreset }),
      });
      expect(response.status).toBe(200);
      const s = (await response.json()) as State;
      expect(s.resume?.at(-1)?.status).toBe("pending");
    };
    async function turn() {
      const end = Date.now() + 8500;
      let progress = false;
      while (Date.now() < end) {
        const s = await get();
        const card = s.cards[0],
          job = s.resume!.at(-1)!;
        if (status(card) === "received" && card.progress) progress = true;
        if (job.status === "failed" || job.status === "cancelled")
          throw Error(job.error ?? "Trial cancelled.");
        if (job.status === "exited") {
          expect(progress).toBe(true);
          return s;
        }
        await Bun.sleep(100);
      }
      throw Error("No response from trial worker.");
    }
    const first = await get();
    expect(first.cards).toHaveLength(1);
    expect(first.resume).toBeUndefined();
    expect(latest(first.cards[0]).ask.body.type).toBe("decide");
    await submit(1, { action: "choose", choice: 1 }, "short");
    const second = await turn();
    expect(status(second.cards[0])).toBe("waiting");
    expect(latest(second.cards[0]).revision).toBe(2);
    expect(latest(second.cards[0]).ask.body).toEqual({
      type: "review",
      draft: "Company ID optional until checkout.",
    });
    await submit(2, { action: "ok" });
    const result = await turn();
    expect(result.resume?.map((j) => j.status)).toEqual(["exited", "exited"]);
    expect(result.resume?.[0].id).not.toBe(result.resume?.[1].id);
    expect(status(result.cards[0])).toBe("finished");
    expect(latest(result.cards[0]).result).toContain("Trial complete");
    expect(result.cards[0].history.every((r) => !!r.receivedAt)).toBe(true);
  } finally {
    clearTimeout(timeout);
    child.kill("SIGTERM");
    const code = await child.exited;
    const leftover = temporary();
    const outside = existsSync(unused);
    rmSync(root, { recursive: true, force: true });
    expect(code).toBe(0);
    expect(leftover).toEqual([]);
    expect(outside).toBe(false);
  }
}, 25000);

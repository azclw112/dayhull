import { chmodSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { act, ask } from "../src/core.ts";
import { storage } from "../src/storage.ts";
import { owner, decision } from "./trial-worker.ts";

if (process.argv.length !== 2) throw Error("Run bun run try-resume without arguments.");
const root = realpathSync(mkdtempSync(join(tmpdir(), "dayhull-trial-")));
let server: Bun.Subprocess | undefined;
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  server?.kill("SIGTERM");
}
for (const name of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(name, stop);
try {
  // Bundle just the trusted adapter and its imports. The executable never
  // comes from the board, an upload, or an installed agent profile.
  const bundle = await Bun.build({
    entrypoints: [join(import.meta.dir, "trial-worker.ts")],
    target: "bun",
    format: "esm",
    env: "disable",
  });
  if (!bundle.success || bundle.outputs.length !== 1) throw Error("Could not build the trial worker.");
  const executable = join(root, "trial-worker.mjs");
  writeFileSync(executable, "#!/usr/bin/env bun\n" + (await bundle.outputs[0].text()), { flag: "wx" });
  chmodSync(executable, 0o700);
  const session = crypto.randomUUID();
  writeFileSync(join(root, "trial.session"), session, { mode: 0o600 });
  const binding = {
    owner,
    adapter: "stdio",
    executable,
    session,
    cwd: root,
    presets: { short: "trial-short" },
    timeoutSeconds: 20,
  };
  writeFileSync(join(root, "resume.json"), JSON.stringify({ workers: [binding] }), { mode: 0o600 });
  const db = storage(root);
  try {
    db.write((s) => {
      act(s, { op: "goal", goal: "Help a fictional pilot team finish its first import.", goalVersion: 0 });
      ask(s, owner, decision);
    });
  } finally {
    db.close();
  }
  if (!stopping) {
    console.log("Temporary trial · Scripted local worker · No model or provider connected.");
    console.log(
      "Choose a signup flow, wait for the draft, then approve it. Press Ctrl+C to stop and delete this trial.",
    );
    // Give the server and its descendants a fresh home and explicit environment.
    server = Bun.spawn({
      cmd: [process.execPath, "--no-env-file", resolve(import.meta.dir, "../src/web.ts"), "--linked"],
      cwd: root,
      env: {
        HOME: root,
        TMPDIR: root,
        PATH: dirname(process.execPath) + ":/usr/bin:/bin",
        DAYHULL_DATA: root,
        DAYHULL_TRIAL: "1",
        DAYHULL_PORT: "0",
      },
      stdin: "ignore",
      stdout: "inherit",
      stderr: "inherit",
    });
    const result = await server.exited;
    if (!stopping && result !== 0) process.exitCode = 1;
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}

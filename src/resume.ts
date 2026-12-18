import { Database } from "bun:sqlite";
import { join, resolve } from "node:path";
import { dataDirectory, type storage } from "./storage.ts";
import { readRoutes } from "./resume-adapters.ts";
import { childEnv, outcome } from "./resume-child.ts";
import { cancelled, enqueue, matches, needed } from "./resume-queue.ts";
import type { State } from "./core.ts";
import type { ResumeJob } from "./resume-types.ts";

const interrupted = "DayHull stopped during this turn. Check the session before retrying.";
const changed = "Worker configuration changed. Check its session before retrying.";
function end(job: ResumeJob, status: "failed" | "cancelled" | "exited", error?: string) {
  job.status = status;
  job.endedAt = Date.now();
  if (error) job.error = error;
}

function result(job: ResumeJob, code: number) {
  switch (code) {
    case outcome.ok:
      return end(job, "exited");
    case outcome.timeout:
      return end(job, "failed", "The worker timed out. Check progress before retrying.");
    case outcome.cancelled:
      return end(job, "cancelled");
    case outcome.config:
      return end(job, "failed", changed);
    case outcome.launch:
      return end(
        job,
        "failed",
        "Could not start the worker. Check its executable, workspace and session setup.",
      );
    default:
      return end(job, "failed", "The worker exited with an error. Check its session before retrying.");
  }
}

// A different SQLite file holds only a process-lifetime exclusive lock.
// Losing the server releases it without touching the actual board's locks.
function acquire(dir: string) {
  const lease = new Database(join(dir, "resume.lock.db"), { create: true });
  try {
    lease.run("BEGIN EXCLUSIVE");
    return lease;
  } catch {
    lease.close();
    throw Error("Another DayHull service owns automatic resume for this board.");
  }
}

export function createResume(
  db: ReturnType<typeof storage>,
  file: string | null | undefined = process.env.DAYHULL_RESUME,
  dir = dataDirectory(),
) {
  const routes = readRoutes(file ?? undefined);
  const options = () =>
    Array.from(routes.values(), (r) => ({ owner: r.owner, presets: Object.keys(r.presets) }));
  const capture = (s: State, raw: unknown, before: number) => enqueue(s, raw, before, routes);
  const active = new Map<string, { job: ResumeJob; process: Bun.Subprocess; done: Promise<void> }>();
  let lock: Database | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopping = false;
  function kick(delay = 0) {
    if (!lock || stopping) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      try {
        pump();
      } catch {
        console.error("DayHull could not check pending turns. Check local board storage and restart.");
      }
    }, delay);
  }
  function finish(id: string, code: number) {
    db.write((s) => {
      const job = s.resume?.find((j) => j.id === id);
      if (!job || job.status !== "running") return;
      if (cancelled(s, job)) end(job, "cancelled");
      else if (stopping) end(job, "failed", interrupted);
      else result(job, code);
      s.version++;
    });
  }
  function launch(job: ResumeJob) {
    // The durable claim commits before launch. The child checks the fresh
    // board and the session binding again immediately before dispatch.
    const child = Bun.spawn({
      cmd: [
        process.execPath,
        "--no-env-file",
        resolve(import.meta.dir, "resume-child.ts"),
        job.id,
        String(process.pid),
      ],
      env: { ...childEnv(dir), DAYHULL_RESUME: file ?? undefined },
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
    });
    const done = child.exited
      .then((code) => finish(job.id, code))
      .catch(() => console.error("DayHull could not confirm a worker exit. Check its session and board."))
      .finally(() => {
        active.delete(job.owner);
        kick();
      });
    active.set(job.owner, { job, process: child, done });
  }

  function pump() {
    const snapshot = db.read();
    for (const { job, process: proc } of active.values()) {
      const current = snapshot.resume?.find((j) => j.id === job.id);
      if (!current || cancelled(snapshot, current)) proc.kill("SIGTERM");
    }
    if (!snapshot.resume?.some((j) => j.status === "pending")) return;
    let delay = Infinity;
    while (active.size < 4) {
      const job = db.write((s) => {
        for (const candidate of s.resume ?? []) {
          if (candidate.status !== "pending" || active.has(candidate.owner)) continue;
          if (!needed(s, candidate)) {
            end(candidate, "cancelled");
            s.version++;
            continue;
          }
          if (!matches(routes.get(candidate.owner), candidate)) {
            end(candidate, "failed", changed);
            s.version++;
            continue;
          }
          // Let an active MCP wait acknowledge before starting a second turn.
          // A clock correction between runs must not create a future timer.
          const age = Date.now() - candidate.createdAt;
          const left = age < 0 ? 0 : 750 - age;
          if (left > 0) {
            delay = Math.min(delay, left);
            continue;
          }
          candidate.status = "running";
          candidate.startedAt = Date.now();
          s.version++;
          return candidate;
        }
      });
      if (!job) break;
      try {
        launch(job);
      } catch {
        finish(job.id, outcome.launch);
      }
    }
    if (Number.isFinite(delay)) kick(delay);
  }
  function start() {
    if (lock || stopping) return;
    // An unlinked restart should still surface an interrupted turn. Never
    // reconcile while a linked server owns the dispatcher or start a pending
    // turn without an explicit binding.
    if (!routes.size && !db.read().resume?.some((j) => j.status === "running")) return;
    try {
      lock = acquire(dir);
    } catch (error) {
      if (!routes.size) return;
      throw error;
    }
    try {
      db.write((s) => {
        for (const job of s.resume ?? []) {
          if (job.status !== "running") continue;
          if (cancelled(s, job)) end(job, "cancelled");
          else end(job, "failed", interrupted);
          s.version++;
        }
      });
      if (routes.size) kick();
      else {
        lock.close();
        lock = undefined;
      }
    } catch (error) {
      lock?.close();
      lock = undefined;
      throw error;
    }
  }
  async function stop() {
    stopping = true;
    if (timer) clearTimeout(timer);
    for (const entry of active.values()) entry.process.kill("SIGTERM");
    await Promise.allSettled([...active.values()].map((entry) => entry.done));
    lock?.close();
    lock = undefined;
  }
  return { options, capture, kick, start, stop };
}

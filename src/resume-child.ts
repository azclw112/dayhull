// One short-lived supervisor per turn. If the web process disappears even
// without a shutdown hook, terminate this turn's own process group. Never
// signal a PID loaded from a previous run.
import { invocation, readRoutes, clientProfile } from "./resume-adapters.ts";
import { cancelled, needed, matches } from "./resume-queue.ts";
import { storage } from "./storage.ts";

export const outcome = { ok: 0, failed: 1, timeout: 2, cancelled: 3, config: 4, launch: 5 } as const;

// Only normal identity, localization and runtime home variables cross the
// boundary. No secrets, arbitrary CLI flags or approval settings are forwarded.
export function childEnv(dir: string) {
  const env: Record<string, string> = { DAYHULL_DATA: dir };
  for (const key of [
    "HOME",
    "USER",
    "LOGNAME",
    "LANG",
    "LC_ALL",
    "LC_CTYPE",
    "TZ",
    "PATH",
    "TMPDIR",
    "XDG_CONFIG_HOME",
    "XDG_DATA_HOME",
    "XDG_CACHE_HOME",
    "CODEX_HOME",
    "CLAUDE_CONFIG_DIR",
    "HERMES_HOME",
  ]) {
    if (process.env[key]) env[key] = process.env[key]!;
  }
  return env;
}

async function supervise() {
  const [, , id, parent] = process.argv;
  if (!id || !parent || process.ppid !== Number(parent)) return outcome.cancelled;
  const routes = readRoutes(process.env.DAYHULL_RESUME);
  const db = storage();
  try {
    const s = db.read();
    const job = s.resume?.find((j) => j.id === id);
    if (!job || job.status !== "running" || !needed(s, job)) return outcome.cancelled;
    const route = routes.get(job.owner);
    if (!matches(route, job)) return outcome.config;
    const { cmd, input } = invocation(route, job);
    if (process.ppid !== Number(parent)) return outcome.cancelled;
    // Install handlers before starting the detached process. Otherwise a
    // shutdown between spawn and registration could leave it unsupervised.
    let stopped: number | undefined;
    let force: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => stop(outcome.cancelled);
    process.on("SIGTERM", cancel);
    process.on("SIGINT", cancel);
    const child = Bun.spawn({
      cmd,
      cwd: route.cwd,
      env: { ...childEnv(process.env.DAYHULL_DATA!), ...clientProfile(route) },
      stdin: new Blob([input]),
      stdout: "ignore",
      stderr: "ignore",
      detached: true,
    });
    function signal(name: "SIGTERM" | "SIGKILL") {
      try {
        process.kill(-child.pid, name);
      } catch {
        try {
          child.kill(name);
        } catch {
          /* already gone */
        }
      }
    }
    function stop(reason: number) {
      if (stopped !== undefined) return;
      stopped = reason;
      signal("SIGTERM");
      force = setTimeout(() => signal("SIGKILL"), 1000);
    }
    let checkAt = performance.now() + 1000;
    const parentWatch = setInterval(() => {
      if (process.ppid !== Number(parent)) return cancel();
      // A second, unlinked server can revoke an already active delivery
      // without waking the dispatcher. Check only for this process's lifetime.
      if (stopped !== undefined || performance.now() < checkAt) return;
      checkAt = performance.now() + 1000;
      try {
        const current = db.read();
        const active = current.resume?.find((j) => j.id === id);
        if (!active || active.status !== "running" || cancelled(current, active)) cancel();
      } catch {
        stop(outcome.failed);
      }
    }, 300);
    const deadline = setTimeout(() => stop(outcome.timeout), route.timeoutSeconds * 1000);
    try {
      const code = await child.exited;
      // The command may have exited first, leaving grandchildren in its group.
      if (stopped !== undefined) signal("SIGKILL");
      return stopped ?? (code === 0 ? outcome.ok : outcome.failed);
    } finally {
      clearTimeout(deadline);
      clearInterval(parentWatch);
      if (force) clearTimeout(force);
    }
  } finally {
    db.close();
  }
}

if (import.meta.main) {
  process.exitCode = await supervise().catch(() => outcome.launch);
}

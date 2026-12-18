import { resolve } from "node:path";
import { dataDirectory } from "./storage.ts";
import { connection, type Client, type Paths } from "./setup.ts";

export function localPaths(): Paths {
  return {
    bun: process.execPath,
    server: resolve(import.meta.dir, "agent.ts"),
    worker: resolve(import.meta.dir, "worker.ts"),
    data: dataDirectory(),
    guide: resolve(import.meta.dir, "../AGENT.md"),
    plannerGuide: resolve(import.meta.dir, "../PLANNER.md"),
  };
}

// Print local configuration. Leave client configuration to the operator.
if (import.meta.main) {
  const paths = localPaths();
  const planner = process.argv.includes("--planner");
  const command = (who: Client) => connection(paths, who, who, planner).snippet;
  console.log(
    [
      "Pick one setup for your client. These examples target macOS and Linux.",
      "No settings have been changed.",
      ...(planner ? ["Planner enabled. Only connect a worker you trust to see all open asks."] : []),
      "",
      "Codex",
      command("codex"),
      "",
      "Claude Code",
      command("claude"),
      "",
      "Hermes · merge under mcp_servers in the chosen profile",
      command("hermes"),
      "",
      "Any shell-capable agent",
      command("writer"),
      "",
      "Choose a stable, different name for each worker. Assign tasks to that exact name.",
      "Run bun run connect --planner to grant one trusted worker access to all open asks.",
      "Give workers AGENT.md and the planner PLANNER.md. Try bun run try-resume without a model.",
      "For automatic resume in an existing session, run bun run link-worker, then restart with bun run start --linked.",
      "Linked sessions can spend credits. See docs/resume.md.",
    ].join("\n"),
  );
}

import {
  accessSync,
  constants,
  existsSync,
  mkdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve, isAbsolute } from "node:path";
import { readRoutes } from "./resume-adapters.ts";
import { dataDirectory } from "./storage.ts";

const usage =
  "bun src/resume-link.ts <owner> <codex|claude|hermes|stdio> <existing-session-id> [absolute-executable] [absolute-workspace] [label=model,label=model] [absolute-client-home]";

function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--help" || args[0] === "-h") {
    console.log(usage);
    return;
  }
  if (args.length && (args.length < 3 || args.length > 7)) throw Error(usage);
  if (!args.length && !process.stdin.isTTY) throw Error(usage);
  function ask(i: number, question: string, fallback = "") {
    const input = args.length
      ? (args[i] ?? fallback)
      : (prompt(question + (fallback ? " [" + fallback + "]" : ""))?.trim() ?? "");
    if (!input && !fallback) throw Error(usage);
    return input || fallback;
  }
  const owner = ask(0, "DayHull worker name");
  const adapter = ask(1, "Client (codex, claude, hermes or stdio)");
  if (!["codex", "claude", "hermes", "stdio"].includes(adapter)) throw Error(usage);
  const session = ask(2, "ID of the existing session for this worker");
  const executable = ask(
    3,
    "Absolute executable path",
    adapter === "stdio" ? "" : (Bun.which(adapter) ?? ""),
  );
  const cwd = ask(4, "Trusted workspace for the existing session", process.cwd());
  const selection = args.length
    ? (args[5] ?? "")
    : (prompt(
        "Optional model presets (label=model,label=model). Leave blank for the session default",
      )?.trim() ?? "");
  const clientHome =
    (args.length
      ? args[6]
      : adapter === "stdio"
        ? undefined
        : prompt(
            "Optional CLI profile directory for this session. Leave blank for the current profile",
          )?.trim()) || undefined;
  if (clientHome && (adapter === "stdio" || !isAbsolute(clientHome) || !statSync(clientHome).isDirectory()))
    throw Error("Choose an existing absolute profile directory for Codex, Claude Code or Hermes.");
  const pairs = selection
    ? selection.split(",").map((entry) => entry.split("=").map((value) => value.trim()))
    : [];
  if (
    pairs.some((pair) => pair.length !== 2 || !pair[0] || !pair[1]) ||
    new Set(pairs.map((p) => p[0])).size !== pairs.length
  )
    throw Error("Use unique preset names with one model each.");
  const presets = Object.fromEntries(pairs);
  if (
    !isAbsolute(executable) ||
    !isAbsolute(cwd) ||
    !statSync(executable).isFile() ||
    !statSync(cwd).isDirectory()
  )
    throw Error("Use an existing absolute executable and workspace.");
  accessSync(executable, constants.X_OK);
  const dir = dataDirectory();
  if (!isAbsolute(dir)) throw Error("Use an absolute DAYHULL_DATA directory.");
  const file = resolve(dir, "resume.json");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // Serialize local wizard writes. Validate the complete replacement before
  // installing it. A duplicate owner or session can never replace an old route.
  const temp = join(dir, ".resume-link.tmp");
  writeFileSync(temp, "", { flag: "wx", mode: 0o600 });
  try {
    const routes = existsSync(file) ? [...readRoutes(file).values()] : [];
    if (routes.some((r) => r.owner === owner))
      throw Error("Worker already linked. Review its existing entry in resume.json.");
    const workers = [...routes, { owner, adapter, session, executable, cwd, presets, clientHome }];
    writeFileSync(temp, JSON.stringify({ workers }, null, 2) + "\n");
    readRoutes(temp);
    renameSync(temp, file);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
  console.log("Saved the local worker binding in " + file + ". No agent was launched.");
  console.log("When ready, start or restart the board with");
  console.log("bun run start --linked");
}
try {
  main();
} catch (e) {
  console.error(e instanceof Error ? e.message : usage);
  process.exitCode = 1;
}

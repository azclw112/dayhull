import { expect, test } from "bun:test";
import { connection, type Paths } from "../src/setup.ts";
const paths: Paths = {
  bun: "/opt/example/bun",
  data: "/tmp/board's copy",
  server: "/my copy/agent.ts",
  worker: "/my copy/worker.ts",
  guide: "/my copy/AGENT.md",
  plannerGuide: "/my copy/PLANNER.md",
};

test("Every setup shares the board and uses the exact worker name", () => {
  const c = connection(paths, "codex", "writing", false);
  expect(c.snippet).toStartWith("codex mcp add dayhull -- ");
  expect(c.snippet).toEndWith("' writing");
  expect(c.prompt).toContain("dayhull_inbox");
  expect(c.prompt).toContain("AGENT.md");
  expect(c.prompt).not.toContain("PLANNER.md");
  expect(c.snippet).toContain("DAYHULL_DATA=");
  expect(c.snippet).toContain("'\\''");
  const a = connection(paths, "claude", "editing", true);
  expect(a.snippet).toEndWith("' editing --planner");
  expect(a.prompt).toContain("PLANNER.md");
  const h = connection(paths, "hermes", "triage", true);
  expect(h.snippet).toContain(JSON.stringify([paths.server, "triage", "--planner"]));
  expect(h.snippet).toContain(JSON.stringify({ DAYHULL_DATA: paths.data }));
  expect(connection(paths, "writer", "reader", false).snippet).toEndWith("' reader inbox");
});
test("Setup never treats a worker name as a command or option", () => {
  for (const bad of ["--planner", "a name", "you", "../../demo", "name;", "", "x".repeat(49)]) {
    expect(() => connection(paths, "codex", bad, false)).toThrow();
  }
});

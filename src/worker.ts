import { basename } from "node:path";
import { writeFileSync } from "node:fs";
import { maxBytes } from "./materials.ts";
import { parseArgs } from "node:util";
import { z } from "zod";
import { openWorker } from "./worker-api.ts";

const help = `DayHull worker • from the checkout, run bun run worker NAME COMMAND

  context [--delivery UUID]         Read the goal, verify an optional active handoff
  inbox [--id N --revision N]       Read active asks and assignments
  ask < question.json               Submit one prepared question
  update < update.json              Acknowledge, add a note, report progress or finish
  chats                             List open conversations
  chat < message.json               Read one chat or answer a human turn
  attach --file FILE                Import a file and print its manifest
  export --file NEW --id UUID       Save one of your attachments to a new file
  usage < measured.json             Report an increment of measured token usage
  sample                            Try a synthetic card with a real browser answer
  stack --planner                   Read all asks for priority review
  rank --planner < ranking.json     Suggest priorities for that snapshot
  brief --planner < brief.json      Save a daily briefing to the local library

Add --wait SECONDS to inbox, ask or sample (0–300). Only sample takes care of
acknowledging and finishing its own synthetic answer. Human assignments appear
as queued cards with round.origin = "assignment". Keep the same worker name
across sessions. Read AGENT.md for the JSON formats and recovery steps.`;

// CLI only. This example acts on a fixed synthetic question, never on a real assignment.
async function sample(worker: ReturnType<typeof openWorker>, wait: number) {
  const { goal, goalVersion } = worker.context();
  if (!goal) throw Error("Set or confirm a goal on the live board before trying the sample.");
  const card = await worker.ask(
    {
      goalVersion,
      key: "sample-format-" + goalVersion,
      title: "Sample · Which progress update is easier to scan?",
      question: "For this practice handoff, pick a one-line update or a short checklist.",
      why: "You can see a decision return to its original worker.",
      ifWaits: "Nothing is at risk. This is a sample.",
      unlocks: "The sample worker can prepare a local example.",
      aligned: false,
      effort: "2m",
      impact: "low",
      body: { type: "decide", options: [{ label: "One line" }, { label: "Checklist" }], recommend: 1 },
    },
    wait,
  );
  const { id, revision } = card;
  const [current] = await worker.inbox({ id, revision });
  if (!("round" in current) || !["queued", "received"].includes(current.status)) return current;
  const answer = current.round.answer;
  if (!answer) return current;
  const result =
    answer.action !== "choose"
      ? "Sample feedback recorded. No update was published."
      : answer.choice === 1
        ? "Sample update — Format chosen. The worker picked up your answer."
        : "Sample checklist\n✓ Format chosen\n✓ Answer picked up by the worker";
  worker.update({ id, revision, action: "ack" });
  worker.update({ id, revision, action: "finish", result });
  return (await worker.inbox({ id, revision }))[0];
}

async function main() {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    strict: true,
    options: {
      help: { type: "boolean", short: "h" },
      delivery: { type: "string" },
      file: { type: "string" },
      planner: { type: "boolean" },
      wait: { type: "string" },
      id: { type: "string" },
      revision: { type: "string" },
    },
  });
  const [owner, cmd] = positionals;
  if (values.help || !process.argv.slice(2).length) {
    console.log(help);
    return;
  }
  if (
    positionals.length !== 2 ||
    ![
      "context",
      "inbox",
      "ask",
      "update",
      "sample",
      "stack",
      "rank",
      "brief",
      "chat",
      "chats",
      "usage",
      "attach",
      "export",
    ].includes(cmd)
  )
    throw Error(help);
  if ((values.file !== undefined) !== ["attach", "export"].includes(cmd) || values.file === "")
    throw Error("Use --file with attach or export.");
  if (cmd === "export" && !values.id) throw Error("Choose a file using --id.");
  if (cmd !== "inbox" && ((values.id !== undefined && cmd !== "export") || values.revision !== undefined))
    throw Error("Use --id for export or inbox, and --revision for inbox only.");
  if (!["inbox", "ask", "sample"].includes(cmd) && values.wait !== undefined)
    throw Error("--wait only applies to inbox, ask or sample.");
  if (cmd !== "context" && values.delivery !== undefined) throw Error("--delivery only applies to context.");
  if (["stack", "rank", "brief"].includes(cmd) && !values.planner)
    throw Error("Planner access requires --planner.");
  const positive = z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().int())
    .optional();
  const id = cmd === "export" ? undefined : positive.parse(values.id),
    revision = positive.parse(values.revision);
  const waitSeconds = z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().max(300))
    .parse(values.wait ?? "0");

  let input: unknown;
  if (["ask", "update", "rank", "brief", "usage", "chat"].includes(cmd)) {
    const guide = cmd === "rank" || cmd === "brief" ? "PLANNER.md" : "AGENT.md";
    if (process.stdin.isTTY) throw Error("Pipe a single JSON object into " + cmd + ". See " + guide + ".");
    const raw = await Bun.stdin.text();
    try {
      input = JSON.parse(raw);
    } catch {
      throw Error("Expected one JSON object on stdin. See " + guide + ".");
    }
  }
  const worker = openWorker(owner, !!values.planner);
  try {
    let result: unknown;
    switch (cmd) {
      case "context":
        result = worker.context({ deliveryId: values.delivery });
        break;
      case "inbox":
        result = await worker.inbox({ id, revision, waitSeconds });
        break;
      case "ask":
        result = await worker.ask(input, waitSeconds);
        break;
      case "sample":
        result = await sample(worker, waitSeconds);
        break;
      case "update":
        result = worker.update(input);
        break;
      case "chats":
        result = worker.chat({});
        break;
      case "chat":
        result = worker.chat(input);
        break;
      case "usage":
        result = worker.usage(input);
        break;
      case "attach": {
        const f = Bun.file(values.file!);
        if (f.size > maxBytes) throw Error("Choose a file up to 12 MiB.");
        result = worker.attach(basename(values.file!), new Uint8Array(await f.arrayBuffer()));
        break;
      }
      case "export": {
        const { data, manifest } = worker.retrieve(values.id!);
        writeFileSync(values.file!, data, { flag: "wx", mode: 0o600 });
        result = manifest;
        break;
      }
      case "stack":
        result = worker.stack();
        break;
      case "brief":
        result = worker.brief(input);
        break;
      case "rank":
        result = worker.rank(input);
        break;
    }
    console.log(JSON.stringify(result));
  } finally {
    worker.close();
  }
}

try {
  await main();
} catch (error) {
  console.error(JSON.stringify({ error: error instanceof Error ? error.message : "Worker failed." }));
  process.exitCode = 1;
}

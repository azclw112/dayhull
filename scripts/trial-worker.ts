import { basename, join } from "node:path";
import { readFileSync, realpathSync } from "node:fs";
import { openWorker } from "../src/worker-api.ts";

// A deterministic adapter for one fictional product decision. No user text,
// filenames, tool calls or commands are ever evaluated.
export const owner = "TrialProduct";
export const decision = {
  key: "pilot-signup",
  goalVersion: 1,
  area: "Product",
  title: "Trial · ID at signup?",
  question: "When should the pilot team enter its company ID?",
  brief:
    "This temporary board uses a scripted local worker. Pick a choice to start a new process and get a draft back here. No model or external service is connected.",
  why: "A pilot team cannot start its import until it gets through signup.",
  ifWaits: "This fictional pilot stays at signup.",
  unlocks: "A review of the revised signup copy.",
  effort: "2m",
  impact: "high",
  aligned: true,
  body: {
    type: "decide",
    options: [
      { label: "Ask at checkout", note: "Let the team try an import before finding the ID." },
      { label: "Require it at signup", note: "Verify the account before the first import." },
    ],
    recommend: 1,
  },
};

async function run() {
  const dir = process.env.DAYHULL_DATA;
  if (!dir || basename(import.meta.path) !== "trial-worker.mjs" || realpathSync(dir) !== import.meta.dir)
    throw Error("Run bun run try-resume to start a temporary trial.");
  const signal = JSON.parse(await Bun.stdin.text());
  if (
    signal.version !== 1 ||
    signal.owner !== owner ||
    signal.session !== readFileSync(join(dir, "trial.session"), "utf8") ||
    typeof signal.deliveryId !== "string"
  )
    throw Error("Wrong trial session.");
  const worker = openWorker(owner, false);
  try {
    const { deliveryId, event, cardId, revision } = signal;
    function verify() {
      const context = worker.context({ deliveryId });
      const d = context.delivery;
      if (
        context.owner !== owner ||
        !d ||
        d.deliveryId !== deliveryId ||
        d.event !== event ||
        d.cardId !== cardId ||
        d.revision !== revision ||
        d.chatId !== signal.chatId ||
        d.messageId !== signal.messageId
      )
        throw Error("Trial delivery mismatch.");
      return context;
    }
    verify();
    if (cardId !== 1 || !["answer", "note", "nudge"].includes(event)) return;
    const ref = { id: cardId, revision };
    const [item] = await worker.inbox(ref);
    if (!("round" in item) || item.key !== decision.key || !item.round.answer) return;
    const { answer } = item.round;
    if (item.status === "queued") worker.update({ ...ref, action: "ack" });
    const approved = answer.action === "ok";
    worker.update({
      ...ref,
      action: "progress",
      progress: approved ? "Recording the trial approval." : "Preparing the next scripted draft.",
    });
    // Allow one browser refresh with the pickup visible before the next round.
    await Bun.sleep(2000);
    const { goalVersion } = verify();
    if (approved) {
      worker.update({
        ...ref,
        action: "finish",
        result: "Trial complete. The signup copy was approved on this board. Nothing was published or sent.",
      });
      return;
    }
    const followup = {
      ...decision,
      previousRevision: revision,
      goalVersion,
      aligned: goalVersion === decision.goalVersion,
    };
    const choice =
      answer.action === "choose"
        ? answer
        : item.previousRounds?.find((r) => r.answer?.action === "choose")?.answer;
    if (choice?.action !== "choose") {
      await worker.ask({
        ...followup,
        changed: "This scripted trial only handles the two choices below. Pick one to see the draft.",
      });
      return;
    }
    const checkout = choice.choice === 1;
    const short = signal.model === "trial-short" || answer.action === "change";
    const draft = checkout
      ? short
        ? "Company ID optional until checkout."
        : "Try your first import now. We’ll ask for your company ID at checkout."
      : short
        ? "Enter your company ID to start."
        : "Enter your company ID to verify your account before your first import.";
    await worker.ask({
      ...followup,
      title: "Trial · Review the signup copy",
      question: "Does this copy match your decision?",
      brief:
        "Approve this scripted sample to start a second worker process and see its result. Request changes to try the fixed short version.",
      unlocks: "A result on this same card.",
      changed:
        answer.action === "change"
          ? "The trial uses a fixed short version for revision requests."
          : checkout
            ? "The ID can wait until checkout."
            : "Signup now asks for an ID before import.",
      body: { type: "review", draft },
    });
  } finally {
    worker.close();
  }
}
if (import.meta.main) await run();

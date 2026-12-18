import { test, expect } from "bun:test";
import { demoAction } from "../src/examples/turns.ts";
import { demo, simulate } from "../src/demo.ts";
import { awaiting } from "../src/chat.ts";
import { latest, status } from "../src/core.ts";

test("stopping an assignment keeps the answer, then explicit resume gets the next revision", () => {
  const s = demo(),
    c = s.cards.find((c) => c.id === 1)!;
  demoAction(s, { op: "answer", id: 1, revision: 1, answer: { action: "choose", choice: 1 } });
  const job = s.resume!.at(-1)!;
  expect(job.status).toBe("running");
  demoAction(s, { op: "stop", deliveryId: job.id, cardId: 1, revision: 1 });
  simulate(s, Date.now() + 60_000);
  expect(job.status).toBe("cancelled");
  expect(c.stoppedAt).toBeDefined();
  expect(status(c)).toBe("queued");
  expect(latest(c).answer).toMatchObject({ action: "choose", choice: 1 });
  demoAction(s, { op: "nudge", id: 1, revision: 1 });
  expect(c.stoppedAt).toBeUndefined();
  simulate(s, Date.now() + 2000);
  expect(status(c)).toBe("received");
  simulate(s, Date.now() + 6000);
  expect(latest(c).revision).toBe(2);
  expect(s.resume!.map((j) => j.status)).toEqual(["cancelled", "exited"]);
});
test("different messages serialize by worker, other workers are independent and stopped messages require retry", () => {
  const s = demo();
  const worker = "Design",
    post = { op: "chat", owner: worker, key: "alpha", text: "First sample" } as const;
  demoAction(s, post);
  const t = s.chats!.at(-1)!;
  demoAction(s, { ...post, key: "beta", chatId: t.id, text: "Another sample" });
  demoAction(s, { ...post, owner: "Research" });
  demoAction(s, post);
  expect(s.resume!.map((j) => j.status)).toEqual(["running", "pending", "running"]);
  demoAction(s, { op: "stop", deliveryId: s.resume![0].id, chatId: t.id, messageId: 1 });
  expect(awaiting(t)).toEqual([2]);
  expect(s.resume!.map((j) => j.status)).toEqual(["cancelled", "running", "running"]);
  simulate(s, Date.now() + 8000);
  expect(awaiting(t)).toEqual([]);
  expect(t.messages.map((m) => m.replyTo)).toEqual([undefined, undefined, 2]);
  demoAction(s, { op: "chatRetry", chatId: t.id, messageId: 1, modelPreset: "Codex" });
  simulate(s, Date.now() + 8000);
  expect(t.messages.map((m) => m.replyTo)).toEqual([undefined, undefined, 2, 1]);
  expect(s.resume!.at(-1)).toMatchObject({ status: "exited", modelPreset: "Codex" });
});
test("a stopped note doesn't reply after an answer on a new revision", () => {
  const s = demo(),
    c = s.cards.find((c) => c.id === 1)!;
  demoAction(s, { op: "note", id: 1, revision: 1, text: "Question about a previous draft." });
  demoAction(s, { op: "answer", id: 1, revision: 1, answer: { action: "choose", choice: 1 } });
  expect(s.resume!.map((j) => j.status)).toEqual(["cancelled", "running"]);
  simulate(s, Date.now() + 2000);
  simulate(s, Date.now() + 6000);
  expect(latest(c).revision).toBe(2);
  expect(c.notes?.length).toBe(1);
});

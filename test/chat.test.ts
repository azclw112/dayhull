import { test, expect } from "bun:test";
import { act, empty } from "../src/core.ts";
import { awaiting, workerChat } from "../src/chat.ts";
import { variationCommand, variationText, variations } from "../src/materials.ts";

const prompt = {
  op: "chat",
  owner: "Design",
  text: "Show three covers.",
  key: "first",
  modelPreset: "Detail",
};
const response = {
  chatId: 1,
  replyTo: 1,
  key: "design1",
  text: "Choose a direction.",
  options: [{ label: "Light" }, { label: "Dark" }],
};
function board() {
  const s = empty();
  act(s, prompt);
  return s;
}

test("a human turn is idempotent and can only be answered by its worker", () => {
  const s = board();
  const t = s.chats![0];
  expect(awaiting(t)).toEqual([1]);
  const start = s.version;
  act(s, prompt);
  expect(s.version).toBe(start);
  expect(t.modelPreset).toBe("Detail");
  expect(() => act(s, { ...prompt, modelPreset: "Quick" })).toThrow();
  expect(() => act(s, { ...prompt, text: "Changed" })).toThrow();
  expect(() => act(s, { ...prompt, chatId: 2 })).toThrow();
  expect(() => act(s, { ...prompt, chatId: 1, owner: "Other" })).toThrow();
  expect(() => act(s, { ...prompt, owner: "yOU" })).toThrow();
  expect(workerChat(s, "Other", {})).toEqual([]);
  expect(() => workerChat(s, "Other", { chatId: 1 })).toThrow();
  expect(() => workerChat(s, "Other", response)).toThrow();
  expect(() => workerChat(s, "Design", { ...response, owner: "Other" })).toThrow();
  expect(() => workerChat(s, "Design", { chatId: 1, text: "missing reply target" })).toThrow();
  expect(() => workerChat(s, "Design", { ...response, replyTo: 2 })).toThrow();
  expect(() => workerChat(s, "Design", { ...response, options: [{ label: "Only" }] })).toThrow();
  expect(s.version).toBe(start);
  expect(workerChat(s, "Design", response)).toEqual({ chatId: 1, messageId: 2 });
  expect(awaiting(t)).toEqual([]);
  expect(t.seenAt).toBeUndefined();
  expect(() => workerChat(s, "Design", { ...response, key: "later" })).toThrow();
  expect(() => workerChat(s, "Design", { ...response, options: [{ label: "A" }, { label: "B" }] })).toThrow();
  act(s, { op: "chatArchive", chatId: 1, archive: true });
  const archived = s.version;
  expect(workerChat(s, "Design", response)).toEqual({ chatId: 1, messageId: 2 });
  expect(workerChat(s, "Design", { chatId: 1 })).toEqual({ chatId: 1, archived: true });
  expect(workerChat(s, "Design", {})).toEqual([]);
  expect(() => act(s, { ...prompt, chatId: 1, key: "third" })).toThrow();
  expect(s.version).toBe(archived);
  act(s, { op: "chatArchive", chatId: 1, archive: false });
  expect(workerChat(s, "Design", { chatId: 1 })).toMatchObject({ waiting: [], title: prompt.text });
});

test("out of order replies, bulk reads and archived messages preserve unseen turns", () => {
  const s = board(),
    t = s.chats![0];
  act(s, { ...prompt, key: "second", chatId: 1, modelPreset: undefined });
  act(s, { ...prompt, key: "first", owner: "Research" });
  expect(t.modelPreset).toBeUndefined();
  expect(awaiting(t)).toEqual([1, 2]);
  workerChat(s, "Design", { ...response, key: "answer2", replyTo: 2 });
  expect(awaiting(t)).toEqual([1]);
  workerChat(s, "Research", { ...response, chatId: 2 });
  const batch = {
    op: "chatsRead",
    items: [
      { chatId: 1, through: 3 },
      { chatId: 2, through: 2 },
    ],
  };
  workerChat(s, "Design", response);
  act(s, batch);
  expect(t.seenAt).toBeUndefined();
  expect(s.chats![1].seenAt).toBeGreaterThan(0);
  const version = s.version;
  act(s, batch);
  act(s, { op: "chatSeen", chatId: 1, through: 3, seen: true });
  expect(s.version).toBe(version);
  act(s, { op: "chatSeen", chatId: 1, through: 4, seen: true });
  expect(t.seenAt).toBeGreaterThan(0);
  act(s, { op: "chatSeen", chatId: 1, seen: false });
  expect(t.seenAt).toBeUndefined();
  expect(() => act(s, { op: "chatRetry", chatId: 1, messageId: 2 })).toThrow();
  expect(awaiting(t)).toEqual([]);
});

test("variations carry a bounded count and a single specific lens", () => {
  expect(variationCommand("/v", "photos")).toEqual({ count: 5, what: "photos", lens: "today" });
  expect(variationCommand("/v 42 rivals of subject lines", "")).toEqual({
    count: 8,
    what: "subject lines",
    lens: "rivals",
  });
  expect(variationCommand("/variations 1 wild cover", "")).toEqual({
    count: 2,
    what: "cover",
    lens: "mixed",
  });
  expect(variationCommand("/v eras", "an invitation")).toEqual({
    count: 3,
    what: "an invitation",
    lens: "eras",
  });
  expect(variationCommand("/vote", "a draft")).toBeUndefined();
  const custom = { count: 4, what: "pilot materials", lens: "custom" } as const;
  expect(variations.safeParse(custom).success).toBe(false);
  expect(variations.safeParse({ ...custom, lens: "eras", custom: "extra" }).success).toBe(false);
  expect(variationText({ ...custom, custom: "four editors" })).toContain("four editors");
});

test("stop matches exact chat, sender, and message while hiding only that turn from the worker", () => {
  const s = board();
  act(s, { ...prompt, chatId: 1, key: "other", text: "A separate request" });
  const thread = s.chats![0];
  const id = crypto.randomUUID();
  const stop = { op: "stop", deliveryId: id, chatId: 1, messageId: 1 };
  s.resume = [
    {
      id,
      owner: "Other",
      status: "pending",
      event: "chat",
      createdAt: Date.now(),
      binding: "test",
      chatId: 1,
      messageId: 1,
    },
  ];
  expect(() => act(s, stop)).toThrow();
  s.resume[0].owner = prompt.owner;
  expect(() => act(s, { ...stop, messageId: 2 })).toThrow();
  expect(() => act(s, { ...stop, chatId: 2 })).toThrow();
  act(s, stop);
  expect(awaiting(thread)).toEqual([2]);
  expect(awaiting(thread, true)).toEqual([1, 2]);
  expect(() => workerChat(s, prompt.owner, response)).toThrow();
  expect(JSON.stringify(workerChat(s, prompt.owner, {}))).not.toContain(prompt.text);
  const current = workerChat(s, prompt.owner, { chatId: 1 });
  expect(JSON.stringify(current)).not.toContain(prompt.text);
  expect(current).toMatchObject({ waiting: [2], messages: [{ id: 2, text: "A separate request" }] });
  workerChat(s, prompt.owner, { ...response, replyTo: 2 });
  expect(awaiting(thread)).toEqual([]);
  expect(thread.messages[0].text).toBe(prompt.text);
  act(s, { op: "chatArchive", chatId: 1, archive: true });
  act(s, { op: "chatArchive", chatId: 1, archive: false });
  expect(awaiting(thread)).toEqual([]);
  expect(awaiting(thread, true)).toEqual([1]);
});

import { expect, test } from "bun:test";
import { act, ask, deliver, empty, latest, tick } from "../src/core.ts";
import { addBrief } from "../src/brief.ts";
import { workerChat } from "../src/chat.ts";
import {
  claimArrivals,
  deliveries,
  failedLaunches,
  fold,
  inboxOf,
  notifyBatch,
  relativeTime,
  systemCopy,
} from "../src/notifications.ts";

const hour = 3600000;
const request = {
  key: "sample",
  goalVersion: 1,
  title: "Choose an import flow",
  question: "Which flow should I test?",
  why: "A pilot needs it.",
  ifWaits: "Testing slips a day.",
  effort: "2m",
  impact: "medium",
  aligned: true,
  body: { type: "decide", options: [{ label: "Guided" }, { label: "Manual" }] },
};
const ref = { id: 1, revision: 1 };
const owner = "Design";
function board() {
  const s = empty();
  act(s, { op: "goal", goal: "Test the new import", goalVersion: 0 });
  ask(s, owner, request);
  return s;
}
const answer = { op: "answer", ...ref, answer: { action: "choose", choice: 1 } };
const ack = { action: "ack", ...ref };

test("a question and recent notes share a row, but new notes and later rounds get new occurrences", () => {
  const s = board(),
    c = s.cards[0],
    now = Date.now();
  const original = inboxOf(s, now).fresh[0];
  expect(original.kind).toBe("ask");
  act(s, { op: "read", items: [ref] });
  expect(inboxOf(s, now).earlier[0].key).toBe(original.key);
  act(s, { op: "note", ...ref, text: "Please check." });
  expect(inboxOf(s, now).fresh).toHaveLength(0);
  deliver(s, owner, { action: "note", ...ref, text: "Checked.\nSecond line." });
  const merged = inboxOf(s, now).fresh;
  expect(merged).toHaveLength(1);
  expect(merged[0].key).not.toBe(original.key);
  expect(merged[0]).toMatchObject({ kind: "ask", count: 2, detail: "Checked." });
  latest(c).askedAt -= 2 * hour;
  expect(inboxOf(s, now).fresh[0].kind).toBe("reply");
  act(s, answer);
  deliver(s, owner, ack);
  ask(s, owner, { ...request, previousRevision: 1, changed: "New options." });
  const updated = inboxOf(s, now).fresh[0];
  expect(updated).toMatchObject({ kind: "ask", detail: "New options.", count: 1 });
  expect(updated.key).not.toBe(original.key);
  act(s, { op: "drop", id: 1, revision: 2 });
  expect(inboxOf(s, now).fresh).toHaveLength(0);
});

test("pickup, progress and results have independent read receipts", () => {
  const s = board(),
    c = s.cards[0],
    now = Date.now();
  act(s, answer);
  expect(inboxOf(s, now).fresh).toHaveLength(0);
  deliver(s, owner, ack);
  c.seenAt = now - 1000;
  const pickup = inboxOf(s, now).fresh[0];
  expect(pickup.kind).toBe("pickup");
  const read = new Set([pickup.key]);
  expect(inboxOf(s, now, { read }).fresh).toHaveLength(0);
  deliver(s, owner, { ...ref, action: "progress", progress: "Testing." });
  const progress = inboxOf(s, now, { read }).fresh[0];
  expect(progress.kind).toBe("progress");
  read.add(progress.key);
  expect(inboxOf(s, now, { read }).fresh).toHaveLength(0);
  deliver(s, owner, { ...ref, action: "finish", result: "Tested." });
  expect(inboxOf(s, now, { read }).fresh[0]).toMatchObject({ kind: "result", detail: "Tested." });
  act(s, { op: "read", items: [ref] });
  expect(inboxOf(s, now, { read }).earlier[0].kind).toBe("result");
  expect(inboxOf(s, now + 73 * hour).earlier).toHaveLength(0);
});

test("startup suppresses history except for recent exact reminders, and never replays unchanged arrivals", () => {
  const s = board(),
    now = Date.now(),
    until = now + hour;
  expect(notifyBatch(inboxOf(s, now), new Set(), true, now)).toHaveLength(0);
  act(s, { ...ref, op: "postpone", exact: true, until });
  expect(inboxOf(s, now).fresh).toHaveLength(0);
  tick(s, until);
  const known = new Set<string>(),
    rows = inboxOf(s, until);
  expect(notifyBatch(rows, known, true, until)[0]).toMatchObject({ kind: "return", urgent: true });
  expect(notifyBatch(rows, known, false, until)).toHaveLength(0);
  expect(notifyBatch(rows, new Set(), true, until + 13 * hour)).toHaveLength(0);
  expect(inboxOf(s, until + 90 * hour).fresh).toHaveLength(1);
});

test("focus holds new unrelated arrivals until release, while urgent and in-focus work gets through", () => {
  const s = board();
  ask(s, owner, { ...request, key: "other" });
  ask(s, owner, { ...request, key: "urgent", highStakes: true });
  const now = Date.now(),
    timer = { id: 1, start: now - 60000, end: now + hour };
  const known = new Set<string>(),
    rows = inboxOf(s, now, { timer });
  expect(rows.held.map((e) => e.card?.id)).toEqual([2]);
  expect(rows.fresh.map((e) => e.card?.id).sort()).toEqual([1, 3]);
  notifyBatch(rows, known, true, now);
  const released = inboxOf(s, timer.end, { timer });
  expect(notifyBatch(released, known, false, timer.end).map((e) => e.card?.id)).toEqual([2]);
  expect(notifyBatch(released, known, false, timer.end)).toHaveLength(0);
});

test("chat replies, archived conversations and daily briefs respect their own read state", () => {
  const s = empty(),
    now = Date.now();
  act(s, { op: "chat", owner, key: "ask", text: "What changed?" });
  expect(inboxOf(s, now).fresh).toHaveLength(0);
  workerChat(s, owner, { chatId: 1, replyTo: 1, key: "reply", text: "Updated." }, now);
  expect(inboxOf(s, now).fresh[0]).toMatchObject({ kind: "chat", detail: "Updated." });
  act(s, { op: "chatSeen", chatId: 1, seen: true, through: 2 });
  expect(inboxOf(s, now).earlier[0].kind).toBe("chat");
  act(s, { op: "chatArchive", chatId: 1, archive: true });
  expect(inboxOf(s, now).earlier).toHaveLength(0);
  act(s, { op: "goal", goal: "Test the import", goalVersion: 0 });
  const date = "2030-07-14";
  addBrief(
    s,
    { date, goalVersion: 1, lead: "Today’s plan", sections: [{ title: "Focus", text: "Test imports." }] },
    now,
  );
  const brief = inboxOf(s, now).fresh[0];
  expect(brief.briefDate).toBe(date);
  expect(inboxOf(s, now, { seenBriefs: [date] }).fresh).toHaveLength(0);
  expect(inboxOf(s, now, { read: new Set([brief.key]) }).fresh).toHaveLength(0);
});

test("only a current launch failure is shown, and a successful process exit is never an acknowledgement", () => {
  const s = board(),
    now = Date.now();
  act(s, answer);
  s.resume = [
    {
      id: "one",
      owner,
      binding: "private",
      error: "internal",
      event: "answer",
      cardId: 1,
      revision: 1,
      createdAt: now,
      status: "failed",
    },
  ];
  const failure = inboxOf(s, now).fresh[0];
  expect(failure.kind).toBe("failure");
  expect(JSON.stringify(failure)).not.toMatch(/private|internal/);
  expect(inboxOf(s, now, { read: new Set([failure.key]) }).fresh).toHaveLength(0);
  s.resume.push({ ...s.resume[0], id: "two", status: "exited", event: "nudge" });
  const unconfirmed = inboxOf(s, now).fresh;
  expect(unconfirmed).toHaveLength(1);
  expect(unconfirmed[0]).toMatchObject({ kind: "failure", unconfirmed: true });
  expect(unconfirmed[0].detail).toContain("MCP permissions");
  deliver(s, owner, ack);
  expect(inboxOf(s, now).fresh.some((e) => e.kind === "failure")).toBe(false);
});

test("chat launch failures survive unrelated messages and out-of-order replies", () => {
  const s = empty(),
    now = Date.now();
  act(s, { op: "chat", owner, key: "first", text: "Which format?" });
  act(s, { op: "chat", owner, key: "next", chatId: 1, text: "Which date?" });
  const job = {
    owner,
    binding: "test",
    event: "chat",
    chatId: 1,
    createdAt: now,
    status: "failed",
  } as const;
  s.resume = [{ ...job, id: "one", messageId: 1 }];
  const [first] = failedLaunches(s);
  expect(first).toMatchObject({ kind: "failure", chatId: 1 });
  s.resume.push({ ...job, id: "two", messageId: 2 });
  const failures = failedLaunches(s);
  expect(new Set(failures.map((e) => e.key)).size).toBe(2);
  expect(inboxOf(s, now, { read: new Set([first.key]) }).fresh).toHaveLength(1);
  workerChat(s, owner, { chatId: 1, replyTo: 2, key: "date", text: "Friday." }, now);
  expect(failedLaunches(s)).toEqual([first]);
  act(s, { op: "chatArchive", chatId: 1, archive: true });
  expect(failedLaunches(s)).toHaveLength(0);
  act(s, { op: "chatArchive", chatId: 1, archive: false });
  expect(failedLaunches(s)).toEqual([first]);
  workerChat(s, owner, { chatId: 1, replyTo: 1, key: "format", text: "CSV." }, now);
  expect(failedLaunches(s)).toHaveLength(0);
});

test("a successful retry clears only its exact chat turn", () => {
  const s = empty(),
    now = Date.now();
  act(s, { op: "chat", owner, key: "one", text: "First" });
  act(s, { op: "chat", owner, key: "two", chatId: 1, text: "Second" });
  act(s, { op: "chat", owner, key: "other", text: "Other chat" });
  const original = {
    id: "one",
    owner,
    binding: "test",
    event: "chat",
    chatId: 1,
    messageId: 1,
    createdAt: now,
    status: "failed",
  } as const;
  s.resume = [original, { ...original, id: "two", messageId: 2 }, { ...original, id: "other", chatId: 2 }];
  const before = failedLaunches(s);
  expect(before).toHaveLength(3);
  s.resume.push({ ...original, id: "retry", createdAt: now + 1, status: "pending" });
  const retry = s.resume.at(-1)!;
  expect(failedLaunches(s)).toEqual(before);
  retry.status = "running";
  expect(failedLaunches(s)).toEqual(before);
  retry.status = "failed";
  const [latestFailure, ...others] = failedLaunches(s);
  expect(latestFailure.key).not.toBe(before[2].key);
  expect(others).toEqual(before.slice(0, 2));
  s.resume.push({ ...original, id: "success", createdAt: now + 2, status: "exited" });
  expect(failedLaunches(s)[0]).toMatchObject({ unconfirmed: true, chatId: 1 });
  expect(failedLaunches(s).slice(1)).toEqual(others);
  workerChat(s, owner, { chatId: 1, replyTo: 1, key: "recovered", text: "Recovered." }, now + 3);
  expect(failedLaunches(s)).toEqual(others);
});

test("an overdue alert and the original question share one banner; previews are explicit", () => {
  const s = board(),
    now = Date.now(),
    card = s.cards[0];
  const alerts = [
    { card, key: "1:1:answer:" + now, why: "Overdue" },
    { card, key: "1:1:soon:" + (now + hour), why: "Soon" },
  ];
  const { fresh } = inboxOf(s, now, { alerts });
  expect(fresh).toHaveLength(2);
  const batch = fold(fresh);
  expect(batch).toHaveLength(1);
  expect(batch[0].kind).toBe("deadline");
  expect(systemCopy(batch, false)).toEqual({ title: "DayHull", body: "You have a new update." });
  expect(systemCopy(batch, true).body).toBe(request.title);
  expect(systemCopy(fresh, true).body).not.toContain(request.title);
});

test("time labels use the local day while keeping recent arrivals precise", () => {
  const noon = +new Date(2030, 0, 9, 12);
  expect(relativeTime(noon, noon)).toBe("Just now");
  expect(relativeTime(noon - 120000, noon)).toBe("2m ago");
  expect(relativeTime(noon - 24 * hour, noon)).toBe("Yesterday");
});

test("an exact reminder during quiet hours does not expose a simultaneous update", () => {
  const s = board();
  const midnight = new Date();
  const at = midnight.setHours(24, 0, 0, 0) + 60000;
  act(s, { ...ref, op: "postpone", exact: true, until: at });
  tick(s, at);
  ask(s, owner, { ...request, key: "other" });
  const batch = inboxOf(s, at).fresh;
  const { audible, muted } = deliveries(batch, true, at);
  expect(audible.flat().map((e) => e.kind)).toEqual(["return"]);
  expect(muted.flat().map((e) => e.kind)).toEqual(["ask"]);
  expect(deliveries(batch, false, at).muted).toEqual([]);
  expect(deliveries(batch, true, at + 10 * hour).muted).toEqual([]);
});

test("a merged worker note preserves the exact alarm, with one quiet-hours exception per landing", () => {
  const s = board(),
    c = s.cards[0];
  const at = new Date().setHours(0, 0, 0, 0);
  latest(c).askedAt = at - hour;
  c.landing = { at, reason: "Reminder", exact: true };
  const original = inboxOf(s, at).fresh[0];
  c.notes = [{ author: owner, text: "First update", revision: 1, at: at + 5000 }];
  const rows = inboxOf(s, at + 10000);
  const batch = notifyBatch(rows, new Set(), true, at + 10000);
  expect(batch).toHaveLength(1);
  expect(batch[0]).toMatchObject({ kind: "return", detail: "First update", reminderKey: original.key });
  const sent = new Set<string>();
  const delivered = claimArrivals(batch, sent, true);
  expect(deliveries(delivered, true, at + 10000).audible.flat()).toEqual(batch);
  expect(claimArrivals([original], sent, false)).toEqual([]);
  expect(claimArrivals(batch, sent, true)).toEqual([]);

  c.notes.push({ author: owner, text: "Second update", revision: 1, at: at + 15000 });
  const next = inboxOf(s, at + 20000).fresh;
  expect(claimArrivals(next, new Set(sent), true)).toEqual([]);
  const live = claimArrivals(next, sent, false);
  expect(live[0]).toMatchObject({ kind: "reply", detail: "Second update" });
  expect(deliveries(live, true, at + 20000).audible).toEqual([]);
  expect(deliveries(live, true, at + 20000).muted.flat()).toEqual(live);
  expect(claimArrivals(next, sent, false)).toEqual([]);

  c.landing = { at: at + hour, reason: "Reminder", exact: true };
  const nextAlarm = claimArrivals(inboxOf(s, at + hour).fresh, sent, false);
  expect(deliveries(nextAlarm, true, at + hour).audible.flat()).toHaveLength(1);
});

const noon = +new Date(2030, 0, 9, 12);
function eveningBoard() {
  const s = board();
  latest(s.cards[0]).askedAt = noon;
  act(s, { op: "side", ...ref, side: "side" });
  act(s, { op: "evening", hour: 21 });
  return s;
}

test("unread side quests stay out of the badge and delivery batch until the chosen local hour", () => {
  const s = eveningBoard();
  const known = new Set<string>();
  const day = inboxOf(s, noon);
  expect(day.eveningAt).toBe(noon + 9 * hour);
  expect(day.fresh).toEqual([]);
  expect(day.evening.map((e) => e.card?.id)).toEqual([1]);
  expect(notifyBatch(day, known, true, noon)).toEqual([]);
  const evening = inboxOf(s, day.eveningAt);
  expect(evening.evening).toEqual([]);
  expect(notifyBatch(evening, known, false, day.eveningAt)).toEqual(day.evening);
  expect(notifyBatch(evening, known, false, day.eveningAt)).toEqual([]);
  expect(inboxOf(s, noon + 17 * hour).fresh).toHaveLength(1);
  expect(inboxOf(s, noon + 18 * hour).evening).toHaveLength(1);
});

test("read receipts while peeking and previous days’ history do not create evening alerts", () => {
  const s = eveningBoard();
  const known = new Set<string>();
  const old = ask(s, owner, { ...request, key: "yesterday" });
  old.side = "side";
  latest(old).askedAt = noon - 24 * hour;
  const day = inboxOf(s, noon);
  expect(day.evening).toHaveLength(2);
  notifyBatch(day, known, true, noon);
  act(s, { op: "read", items: [ref] });
  const night = inboxOf(s, day.eveningAt);
  expect(night.earlier.map((e) => e.card?.id)).toEqual([1]);
  expect(night.fresh.map((e) => e.card?.id)).toEqual([2]);
  expect(notifyBatch(night, known, false, day.eveningAt)).toEqual([]);
});

test("a side quest stays held across a focus handoff and releases only when both holds end", () => {
  const s = eveningBoard();
  const known = new Set<string>();
  const timer = { id: 2, start: noon + 8 * hour, end: noon + 10 * hour };
  notifyBatch(inboxOf(s, noon), known, true, noon);
  const focused = inboxOf(s, timer.start, { timer });
  expect(focused.evening.map((e) => e.card?.id)).toEqual([1]);
  expect(focused.held).toEqual([]);
  const evening = inboxOf(s, focused.eveningAt, { timer });
  expect(evening.held.map((e) => e.card?.id)).toEqual([1]);
  expect(notifyBatch(evening, known, false, focused.eveningAt)).toEqual([]);
  expect(notifyBatch(inboxOf(s, timer.end, { timer }), known, false, timer.end)).toEqual(focused.evening);
  expect(inboxOf(s, timer.start, { timer: { ...timer, id: 1 } }).fresh).toHaveLength(1);
  expect(inboxOf(s, timer.start, { timer: { ...timer, pausedAt: timer.start } }).evening).toHaveLength(1);
});

test("today, important dates, urgency, reminders and failures bypass the evening hold", () => {
  const s = eveningBoard(),
    c = s.cards[0];
  act(s, { op: "miss", ...ref, day: "2030-01-11" });
  expect(inboxOf(s, noon).fresh).toHaveLength(1);
  act(s, { op: "miss", ...ref, day: null });
  c.place = "today";
  expect(inboxOf(s, noon).fresh).toHaveLength(1);
  c.place = "queue";
  const urgent = ask(s, owner, { ...request, key: "important", highStakes: true });
  urgent.side = "side";
  const reminder = ask(s, owner, { ...request, key: "alarm" });
  reminder.side = "side";
  reminder.landing = { at: noon, exact: true, reason: "Scheduled return" };
  s.resume = [
    {
      id: "failed",
      owner,
      binding: "test",
      event: "note",
      cardId: 1,
      revision: 1,
      createdAt: noon,
      status: "failed",
    },
  ];
  const alerts = [{ card: c, key: "1:1:answer:" + noon, why: "Overdue" }];
  const rows = inboxOf(s, noon, { alerts });
  expect(rows.evening.map((e) => e.card?.id)).toEqual([1]);
  expect(rows.fresh.map((e) => e.kind).sort()).toEqual(["ask", "deadline", "failure", "return"]);
  expect(notifyBatch(rows, new Set(), true, noon).map((e) => e.kind)).toEqual(["return"]);
  act(s, answer);
  deliver(s, owner, ack);
  deliver(s, owner, { ...ref, action: "finish", result: "Finished." });
  expect(inboxOf(s, noon).fresh.some((e) => e.kind === "result" && e.card?.id === 1)).toBe(true);
});

test("reopening during focus keeps older unread history quiet when the block ends", () => {
  const s = board();
  latest(s.cards[0]).askedAt = noon - hour;
  const timer = { id: 2, start: noon, end: noon + hour };
  const known = new Set<string>();
  const start = inboxOf(s, noon, { timer });
  expect(start.held).toHaveLength(1);
  notifyBatch(start, known, true, noon);
  const released = inboxOf(s, timer.end, { timer });
  expect(released.fresh).toHaveLength(1);
  expect(notifyBatch(released, known, false, timer.end)).toEqual([]);
});

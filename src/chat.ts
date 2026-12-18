import { z } from "zod";
import type { State } from "./core.ts";
import {
  files,
  modelPreset,
  take,
  variations,
  type Variations,
  type Attachment,
  type Take,
} from "./materials.ts";

const positive = z.number().int().positive();
const idempotencyKey = z.string().regex(/^[A-Za-z0-9_-]{1,48}$/);
export const humanMessage = {
  key: idempotencyKey,
  chatId: positive.optional(),
  text: z.string().trim().min(1).max(4000),
  modelPreset: modelPreset.optional(),
  files: files.optional(),
  variations: variations.optional(),
};
export const chatQuery = z.strictObject({
  chatId: positive.optional(),
  replyTo: positive.optional(),
  key: idempotencyKey.optional(),
  text: z.string().trim().min(1).max(16000).optional(),
  files: files.optional(),
  options: z.array(take).min(2).max(8).optional(),
});
export type ChatMessage = {
  id: number;
  key: string;
  at: number;
  author: string;
  text: string;
  modelPreset?: string;
  files?: Attachment[];
  replyTo?: number;
  variations?: Variations;
  options?: Take[];
  stoppedAt?: number;
};
export type ChatThread = {
  id: number;
  owner: string;
  title: string;
  messages: ChatMessage[];
  modelPreset?: string;
  archivedAt?: number;
  seenAt?: number;
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function postChat(
  s: State,
  a: z.infer<z.ZodObject<typeof humanMessage>> & { owner: string },
  now: number,
) {
  const found = s.chats?.find(
    (c) => c.owner === a.owner && c.messages.some((m) => m.author === "You" && m.key === a.key),
  );
  if (found) {
    const m = found.messages.find((m) => m.author === "You" && m.key === a.key)!;
    if (
      (a.chatId ?? (m.id === 1 ? found.id : undefined)) !== found.id ||
      m.text !== a.text ||
      m.modelPreset !== a.modelPreset ||
      !same(m.files, a.files) ||
      !same(m.variations, a.variations)
    )
      throw Error("Message key already in use.");
    return found;
  }
  let chat: ChatThread;
  if (a.chatId !== undefined) {
    const original = s.chats?.find((c) => c.id === a.chatId && c.owner === a.owner);
    if (!original || original.archivedAt !== undefined) throw Error("Reopen the original conversation.");
    chat = original;
  } else {
    chat = {
      id: (s.chats?.length ?? 0) + 1,
      owner: a.owner,
      title: a.text.replace(/\s+/g, " ").slice(0, 100),
      messages: [],
    };
    (s.chats ??= []).push(chat);
  }
  chat.messages.push({
    id: chat.messages.length + 1,
    key: a.key,
    at: now,
    author: "You",
    text: a.text,
    modelPreset: a.modelPreset,
    files: a.files,
    variations: a.variations,
  });
  chat.modelPreset = a.modelPreset;
  chat.seenAt = now;
  s.version++;
  return chat;
}

// Only the human retry control should include intentionally stopped turns.
export function awaiting(c: ChatThread, includeStopped = false) {
  const answered = new Set(c.messages.flatMap((m) => (m.replyTo ? [m.replyTo] : [])));
  return c.messages
    .filter((m) => m.author === "You" && !answered.has(m.id) && (includeStopped || m.stoppedAt === undefined))
    .map((m) => m.id);
}

// The chat title can repeat the entire first request. Withhold it as well
// as the body from future worker prompts while that request is stopped.
const workerTitle = (c: ChatThread) => (c.messages[0]?.stoppedAt === undefined ? c.title : "Stopped turn");

// Tool input never carries a worker name. Replies address the exact human turn.
// A retried write is harmless, including a retry after the conversation was archived.
export function workerChat(s: State, owner: string, raw: unknown, now = Date.now()) {
  const { chatId, replyTo, text, key, files, options } = chatQuery.parse(raw);
  const writing = !!(text || key || replyTo || files || options);
  if (writing && (!chatId || !replyTo || !text || !key))
    throw Error("Reply with chatId, replyTo, key and text.");
  const own = (s.chats ?? []).filter((c) => c.owner === owner);
  if (chatId === undefined)
    return own
      .filter((c) => c.archivedAt === undefined)
      .map((c) => ({
        chatId: c.id,
        title: workerTitle(c),
        waiting: awaiting(c),
        lastAt: c.messages.at(-1)?.at,
      }));
  const chat = own.find((c) => c.id === chatId);
  if (!chat) throw Error("Conversation unavailable.");
  if (!writing)
    return chat.archivedAt === undefined
      ? {
          ...chat,
          title: workerTitle(chat),
          waiting: awaiting(chat),
          messages: chat.messages.filter((m) => m.stoppedAt === undefined),
        }
      : { chatId, archived: true };
  const previous = chat.messages.find((m) => m.author === owner && m.key === key);
  if (previous) {
    if (
      previous.replyTo !== replyTo ||
      previous.text !== text ||
      !same(previous.files, files) ||
      !same(previous.options, options)
    )
      throw Error("Message key already in use.");
    return { chatId, messageId: previous.id };
  }
  if (chat.archivedAt !== undefined || !replyTo || !awaiting(chat).includes(replyTo))
    throw Error("Check the open turns in this chat.");
  // Native adapters use the delivery UUID as their idempotency key. A late
  // reply from a stopped process cannot count as the result of a fresh retry.
  if (
    s.resume?.some(
      (j) =>
        j.id === key &&
        j.owner === owner &&
        j.chatId === chatId &&
        j.messageId === replyTo &&
        j.cancelRequestedAt !== undefined,
    )
  )
    throw Error("This delivery was stopped.");
  const messageId = chat.messages.length + 1;
  chat.messages.push({
    id: messageId,
    at: now,
    author: owner,
    key: key!,
    replyTo,
    text: text!,
    files,
    options,
  });
  delete chat.seenAt;
  s.version++;
  return { chatId, messageId };
}

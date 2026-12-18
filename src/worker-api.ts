import { z } from "zod";
import { ask, context, deliver, latest, rank, slug, stack, status, type Card, type State } from "./core.ts";
import { addBrief, localDate } from "./brief.ts";
import { policyFor } from "./autopilot.ts";
import { awaiting, workerChat } from "./chat.ts";
import { usageReport } from "./metrics.ts";
import { storage } from "./storage.ts";

export const contextQuery = z.strictObject({
  deliveryId: z
    .uuid()
    .optional()
    .describe("For automatic resume, require this exact active delivery in the connected profile."),
});
export const waitLimit = z
  .number()
  .int()
  .min(0)
  .max(20)
  .optional()
  .describe("Seconds to wait for an answer, up to 20. Default 0. No automatic acknowledgement.");
export const inboxQuery = z.strictObject({
  id: z.number().int().positive().optional().describe("Limit to this worker's card. Includes prior rounds."),
  revision: z.number().int().positive().optional().describe("With id, require this exact revision."),
  waitSeconds: waitLimit,
});

const receipt = (c: Card) => ({
  id: c.id,
  revision: latest(c).revision,
  status: status(c),
  key: latest(c).ask.key,
});
// Progress history is an on-screen record. The current report is already
// returned separately, so avoid repeating older reports in every model call.
function forWorker({ updates: _updates, ...round }: Card["history"][number]) {
  return round;
}
function item(c: Card, includeHistory: boolean) {
  // A dropped card is a stop signal, even when it once had an answer queued.
  if (status(c) === "dropped") return { ...receipt(c), droppedAt: c.droppedAt, dropReason: c.dropReason };
  if (c.stoppedAt !== undefined) return { ...receipt(c), status: "stopped" as const, stoppedAt: c.stoppedAt };
  return {
    ...receipt(c),
    round: forWorker(latest(c)),
    previousRounds: includeHistory ? c.history.slice(0, -1).map(forWorker) : undefined,
    notes: c.notes,
    nudgeAt: c.nudgeAt,
    filing: c.filing,
    progress: c.progress,
    checkAt: c.checkAt,
    place: c.place,
    snooze: c.snooze,
  };
}

// A single implementation for stdio and shell users. No transaction spans a wait.
// Ownership is fixed by the local launcher, never by the arguments of a tool.
export function openWorker(name: string, planner: boolean) {
  const owner = slug.parse(name);
  const db = storage();
  // Keep the verified turn on this MCP connection until the next context
  // call. A pending wait retains its original UUID across a retry.
  let turn: string | undefined;
  function requireActive(s: State, id: string | undefined) {
    if (id === undefined) return;
    const job = s.resume?.find((j) => j.id === id && j.owner === owner);
    if (!job || job.status !== "running" || job.cancelRequestedAt !== undefined)
      throw Error("Wrong or inactive delivery. Stop this turn.");
    return job;
  }

  async function inbox({ id, revision, waitSeconds = 0 }: z.infer<typeof inboxQuery>, signal?: AbortSignal) {
    if (revision !== undefined && id === undefined) throw Error("Specify a card id with revision.");
    const end = performance.now() + 1000 * waitSeconds;
    const deliveryId = turn;
    let initial: string | undefined;
    for (;;) {
      signal?.throwIfAborted();
      const s = db.read();
      requireActive(s, deliveryId);
      const cards = s.cards.filter(
        (c) =>
          c.owner === owner &&
          (id !== undefined
            ? c.id === id
            : c.stoppedAt === undefined && status(c) !== "finished" && status(c) !== "dropped"),
      );
      if (id !== undefined && (!cards.length || (revision && latest(cards[0]).revision !== revision)))
        throw Error("Card or revision unavailable. Read this worker's inbox again.");
      const marker = JSON.stringify(
        cards.map((c) => [
          c.id,
          latest(c).revision,
          status(c),
          c.stoppedAt,
          c.notes?.at(-1)?.at,
          c.notes?.length,
          c.nudgeAt,
        ]),
      );
      initial ??= marker;
      const left = end - performance.now();
      if (
        left <= 0 ||
        marker !== initial ||
        cards.some(
          (c) => c.stoppedAt !== undefined || status(c) === "queued" || (id && status(c) !== "waiting"),
        )
      )
        return cards.map((c) => item(c, id !== undefined));
      await Bun.sleep(Math.min(350, Math.ceil(left)));
    }
  }

  return {
    close: db.close,
    context: (raw: unknown = {}) => {
      const { deliveryId } = contextQuery.parse(raw);
      const s = db.read();
      let delivery;
      turn = deliveryId;
      if (deliveryId !== undefined) {
        const job = requireActive(s, deliveryId)!;
        const { event, cardId, revision, chatId, messageId } = job;
        if (cardId) {
          const c = s.cards.find((c) => c.id === cardId && c.owner === owner);
          if (
            !c ||
            c.stoppedAt !== undefined ||
            latest(c).revision !== revision ||
            status(c) === "dropped" ||
            status(c) === "finished"
          )
            throw Error("Card no longer needs this turn.");
        } else {
          const chat = s.chats?.find((c) => c.id === chatId && c.owner === owner);
          if (!chat || chat.archivedAt !== undefined || !messageId || !awaiting(chat).includes(messageId))
            throw Error("Chat no longer needs this turn.");
        }
        delivery = { deliveryId, event, cardId, revision, chatId, messageId };
      }
      return { owner, delivery, ...context(s), ...policyFor(s, owner) };
    },
    inbox,
    async ask(input: unknown, waitSeconds = 0, signal?: AbortSignal) {
      const current = db.write((s) => {
        requireActive(s, turn);
        const c = ask(s, owner, input);
        db.files.validate(owner, latest(c).ask);
        return receipt(c);
      });
      if (!waitSeconds) return current;
      const [card] = await inbox({ id: current.id, revision: current.revision, waitSeconds }, signal);
      return card;
    },
    update: (input: unknown) =>
      db.write((s) => {
        requireActive(s, turn);
        return receipt(deliver(s, owner, input));
      }),
    chat: (raw: unknown) =>
      db.write((s) => {
        requireActive(s, turn);
        const result = workerChat(s, owner, raw);
        db.files.validate(owner, raw);
        return result;
      }),
    file: (raw: unknown) => {
      if (turn) requireActive(db.read(), turn);
      return db.files.tool(owner, raw);
    },
    attach: (name: string, bytes: Uint8Array) => {
      if (turn) requireActive(db.read(), turn);
      return db.files.put(owner, name, bytes);
    },
    retrieve: (id: string) => {
      if (turn) requireActive(db.read(), turn);
      return db.files.get(z.uuid().parse(id), owner);
    },
    usage: (raw: unknown) =>
      db.write((s) => {
        requireActive(s, turn);
        const data = usageReport.parse(raw);
        const old = s.usage?.find((e) => e.id === data.id && e.owner === owner);
        if (old) {
          if (
            JSON.stringify(
              usageReport.parse(
                Object.fromEntries(Object.entries(old).filter(([k]) => k !== "owner" && k !== "at")),
              ),
            ) !== JSON.stringify(data)
          )
            throw Error("That usage ID is already recorded.");
          return { id: data.id, at: old.at };
        }
        const at = Date.now();
        if (data.cardId && !s.cards.some((c) => c.id === data.cardId && c.owner === owner))
          throw Error("Card unavailable.");
        if (
          data.limit &&
          (data.limit.resetAt <= at || data.limit.resetAt - data.limit.windowMinutes * 60000 > at)
        )
          throw Error("Report the current usage window.");
        (s.usage ??= []).push({ ...data, owner, at });
        s.version++;
        return { id: data.id, at };
      }),
    stack() {
      if (!planner) throw Error("Planner access requires --planner.");
      const state = db.read();
      requireActive(state, turn);
      const today = localDate();
      return { ...stack(state), localDate: today, briefSaved: !!state.briefs?.some((b) => b.date === today) };
    },
    brief(input: unknown) {
      if (!planner) throw Error("Planner access requires --planner.");
      return db.write((s) => {
        requireActive(s, turn);
        const { date, at, goalVersion } = addBrief(s, input);
        return { date, at, goalVersion };
      });
    },
    rank(input: unknown) {
      if (!planner) throw Error("Planner access requires --planner.");
      return db.write((s) => {
        requireActive(s, turn);
        rank(s, input);
        return { updated: s.version };
      });
    },
  };
}

import { z } from "zod";
import { ask, context, deliver, latest, rank, slug, stack, status, type Card } from "./core.ts";
import { addBrief, localDate } from "./brief.ts";
import { storage } from "./storage.ts";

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
function item(c: Card, includeHistory: boolean) {
  // A dropped card is a stop signal, even when it once had an answer queued.
  if (status(c) === "dropped") return { ...receipt(c), droppedAt: c.droppedAt, dropReason: c.dropReason };
  return {
    ...receipt(c),
    round: latest(c),
    previousRounds: includeHistory ? c.history.slice(0, -1) : undefined,
    notes: c.notes,
    nudgeAt: c.nudgeAt,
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

  async function inbox({ id, revision, waitSeconds = 0 }: z.infer<typeof inboxQuery>, signal?: AbortSignal) {
    if (revision !== undefined && id === undefined) throw Error("Specify a card id with revision.");
    const end = performance.now() + 1000 * waitSeconds;
    let initial: string | undefined;
    for (;;) {
      signal?.throwIfAborted();
      const cards = db
        .read()
        .cards.filter(
          (c) =>
            c.owner === owner &&
            (id !== undefined ? c.id === id : status(c) !== "finished" && status(c) !== "dropped"),
        );
      if (id !== undefined && (!cards.length || (revision && latest(cards[0]).revision !== revision)))
        throw Error("Card or revision unavailable. Read this worker's inbox again.");
      const marker = JSON.stringify(
        cards.map((c) => [
          c.id,
          latest(c).revision,
          status(c),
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
        cards.some((c) => status(c) === "queued" || (id && status(c) !== "waiting"))
      )
        return cards.map((c) => item(c, id !== undefined));
      await Bun.sleep(Math.min(350, Math.ceil(left)));
    }
  }

  return {
    close: db.close,
    context: () => context(db.read()),
    inbox,
    async ask(input: unknown, waitSeconds = 0, signal?: AbortSignal) {
      const current = db.write((s) => receipt(ask(s, owner, input)));
      if (!waitSeconds) return current;
      const [card] = await inbox({ id: current.id, revision: current.revision, waitSeconds }, signal);
      return card;
    },
    update: (input: unknown) => db.write((s) => receipt(deliver(s, owner, input))),
    stack() {
      if (!planner) throw Error("Planner access requires --planner.");
      const state = db.read();
      const today = localDate();
      return { ...stack(state), localDate: today, briefSaved: !!state.briefs?.some((b) => b.date === today) };
    },
    brief(input: unknown) {
      if (!planner) throw Error("Planner access requires --planner.");
      return db.write((s) => {
        const { date, at, goalVersion } = addBrief(s, input);
        return { date, at, goalVersion };
      });
    },
    rank(input: unknown) {
      if (!planner) throw Error("Planner access requires --planner.");
      return db.write((s) => {
        rank(s, input);
        return { updated: s.version };
      });
    },
  };
}

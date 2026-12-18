import type { ResumeJob } from "../resume-types.ts";
import type { Board } from "./common.tsx";

export const liveTurn = (j: ResumeJob) => j.status === "pending" || j.status === "running";
export async function stopTurn(b: Board, j: ResumeJob) {
  if (b.busy || j.cancelRequestedAt !== undefined || !liveTurn(j)) return false;
  const { id, chatId, messageId, cardId, revision } = j;
  const next = await b.submit({ op: "stop", deliveryId: id, chatId, messageId, cardId, revision });
  if (!next) return false;
  const ending = next.resume?.find((r) => r.id === id)?.status === "running";
  b.toast({ text: ending ? "Stopping " + j.owner + "…" : j.owner + " · Turn stopped." });
  return true;
}
export function StopTurn({
  b,
  job,
  composer = false,
  disabled = false,
}: {
  b: Board;
  job: ResumeJob;
  composer?: boolean;
  disabled?: boolean;
}) {
  if (!liveTurn(job)) return null;
  const stopping = job.cancelRequestedAt !== undefined;
  const title =
    (stopping ? "Stopping " : "Stop ") +
    job.owner +
    " · " +
    (job.chatId ? "message " + job.messageId : job.event + " on card " + job.cardId);
  return (
    <button
      type="button"
      className={composer ? "talk-send stop-turn" : "link-inline stop-turn"}
      title={title}
      aria-label={title}
      disabled={disabled || stopping || b.busy}
      onClick={() => void stopTurn(b, job)}
    >
      <span aria-hidden className="stop-square" />
      {!composer && (stopping ? "Stopping…" : job.status === "pending" ? "Cancel queued turn" : "Stop")}
    </button>
  );
}

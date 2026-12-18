// The board contains delivery metadata only. Executables, sessions, workspaces
// and actual model identifiers stay in the local server's private configuration.
export type ResumeJob = {
  id: string;
  owner: string;
  event: "assign" | "answer" | "nudge" | "note" | "chat";
  cardId?: number;
  revision?: number;
  chatId?: number;
  messageId?: number;
  modelPreset?: string;
  binding: string;
  status: "pending" | "running" | "exited" | "failed" | "cancelled";
  createdAt: number;
  startedAt?: number;
  cancelRequestedAt?: number;
  endedAt?: number;
  error?: string;
};

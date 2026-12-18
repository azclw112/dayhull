import { useEffect, useRef, useState } from "react";
import { latest, type Card } from "../core.ts";
import { variationCommand, variationText, variations, type Variations } from "../materials.ts";
import { Modal, type Board } from "./common.tsx";
import { CheckIcon, VariationsIcon } from "./icons.tsx";
import "./controls.css";

export const roster = (b: Board) =>
  [
    ...new Set([
      ...b.routes.map((r) => r.owner),
      ...b.s.cards.map((c) => c.owner),
      ...(b.s.chats ?? []).map((c) => c.owner),
    ]),
  ].sort();

export function availablePreset(b: Board, owner: string, preset?: string) {
  return preset &&
    (b.routes.find((r) => r.owner === owner)?.presets ?? (DEMO ? b.routes[0]?.presets : []))?.includes(preset)
    ? preset
    : undefined;
}

// Scope unsent choices to their exact thread and recipient, in this tab only.
const picked = new Map<string, string | undefined>();
export function useModel(b: Board, owner: string, thread: string, initial?: string) {
  const key = owner + ":" + thread;
  const [current, update] = useState<{ key: string; value?: string }>();
  const value = current?.key === key ? current.value : picked.has(key) ? picked.get(key) : initial;
  function pick(value?: string) {
    picked.set(key, value);
    update({ key, value });
  }
  function clear() {
    picked.delete(key);
    update(undefined);
  }
  return [availablePreset(b, owner, value), pick, clear] as const;
}

export function modelName(preset?: string) {
  if (!preset) return "Default";
  const names: Record<string, string> = {
    Sonnet: "Claude Sonnet",
    Opus: "Claude Opus",
    Codex: "Codex",
    Fast: "Fast",
  };
  return DEMO && Object.hasOwn(names, preset) ? names[preset] : preset;
}
export function ModelPicker({
  b,
  owner,
  value,
  onChange,
}: {
  b: Board;
  owner: string;
  value?: string;
  onChange: (s?: string) => void;
}) {
  const options =
    b.routes.find((r) => r.owner === owner)?.presets ?? (DEMO ? b.routes[0]?.presets : undefined);
  const [open, show] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const node = list.current?.querySelector<HTMLButtonElement>("button[aria-pressed=true]");
    node?.focus({ preventScroll: true });
    node?.scrollIntoView({ block: "nearest" });
  }, [open]);
  useEffect(() => {
    function hotkey(e: KeyboardEvent) {
      const area = button.current?.closest("form,.ask-panel");
      if (
        !e.defaultPrevented &&
        !e.isComposing &&
        (e.metaKey || e.ctrlKey) &&
        (e.key === "/" || e.code === "Slash") &&
        !e.altKey &&
        area?.contains(document.activeElement) &&
        options?.length
      ) {
        e.preventDefault();
        show(true);
      }
    }
    document.addEventListener("keydown", hotkey);
    return () => document.removeEventListener("keydown", hotkey);
  }, [options]);
  if (!options?.length) return null;
  return (
    <>
      <button
        type="button"
        ref={button}
        className="model-pick"
        title="Switch model (⌘/)"
        aria-label={"Switch model · " + modelName(value)}
        aria-haspopup="dialog"
        onClick={() => show(true)}
      >
        {modelName(value)} <span aria-hidden>⌄</span>
      </button>
      {open && (
        <Modal title="Switch model" close={() => show(false)}>
          <p>
            {DEMO
              ? "Demo models simulate the next turn. No provider is contacted."
              : "Choose a configured model for the next turn with " + owner + "."}
          </p>
          <div
            className="model-list"
            ref={list}
            onKeyDown={(e) => {
              if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
              const buttons = Array.from(e.currentTarget.querySelectorAll("button"));
              const n = buttons.indexOf(document.activeElement as HTMLButtonElement);
              e.preventDefault();
              e.stopPropagation();
              buttons[(n + buttons.length + (e.key === "ArrowUp" ? -1 : 1)) % buttons.length]?.focus();
            }}
          >
            {[undefined, ...options].map((preset) => (
              <button
                type="button"
                key={preset ?? ""}
                onClick={() => {
                  onChange(preset);
                  show(false);
                }}
                aria-pressed={preset === value}
              >
                <span>
                  {modelName(preset)}
                  {!preset && <small>Use the session default</small>}
                </span>
                {preset === value && <CheckIcon />}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
const choices = [
  ["today", "Today’s experts", "Different professions, each with a point of view."],
  ["rivals", "Rival schools", "Opposing approaches within one craft."],
  ["eras", "Through the eras", "From the 1920s to today."],
  ["mixed", "Wild", "Mix professions, eras and schools of thought."],
  ["custom", "My own…", "Describe the perspectives to bring in."],
] as const;
type VariationsProps = {
  subject: string;
  owner: string;
  disabled?: boolean;
  card?: boolean;
  submit: (v: Variations, text: string) => Promise<boolean>;
};
export function VariationsButton({ subject, owner, card, disabled, submit }: VariationsProps) {
  const [open, set] = useState(false),
    [busy, lock] = useState(false);
  const [what, edit] = useState(subject.slice(0, 300)),
    [lens, pick] = useState<Variations["lens"]>("today"),
    [count, number] = useState(variationCommand("/v", subject)!.count),
    [custom, specify] = useState("");
  const request = variations.safeParse({ what, count, lens, custom: lens === "custom" ? custom : undefined });
  useEffect(() => {
    if (!card || disabled) return;
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.key.toLowerCase() !== "v" ||
        (e.target as HTMLElement)?.closest?.("textarea,input,select,[contenteditable=true]") ||
        document.querySelector("dialog[open],.side-panel,.quick-menu")
      )
        return;
      e.preventDefault();
      set(true);
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [disabled, card]);
  return (
    <>
      <button
        className="variations-trigger"
        type="button"
        disabled={disabled}
        onClick={() => {
          edit(subject.slice(0, 300));
          set(true);
        }}
        title="Ask for variations"
        aria-label="Ask for variations"
      >
        <VariationsIcon />
        {card && "Variations"}
      </button>
      {open && (
        <Modal title="Ask for variations" close={() => set(false)}>
          <div className="variation-form">
            <label>
              What should {owner} vary?
              <input value={what} maxLength={300} onChange={(e) => edit(e.target.value)} />
            </label>
            <p>How many?</p>
            <div className="v-count">
              {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                <button key={n} type="button" aria-pressed={count === n} onClick={() => number(n)}>
                  {n}
                </button>
              ))}
            </div>
            <p>Through whose eyes?</p>
            <div className="model-list">
              {choices.map(([id, label, hint]) => (
                <button key={id} type="button" aria-pressed={lens === id} onClick={() => pick(id)}>
                  <span>
                    {label}
                    <small>{hint}</small>
                  </span>
                  {lens === id && <CheckIcon />}
                </button>
              ))}
            </div>
            {lens === "custom" && (
              <label>
                Perspectives
                <input
                  autoFocus
                  maxLength={200}
                  placeholder="A product designer, a teacher and a pilot customer"
                  value={custom}
                  onChange={(e) => specify(e.target.value)}
                />
              </label>
            )}
            <p>
              {card ? "The options come back on this card." : "The options come back in this conversation."}
              {DEMO && " The demo uses prepared examples."}
            </p>
            <div className="buttons">
              <button
                type="button"
                className="btn primary"
                disabled={busy || !request.success || disabled}
                onClick={async () => {
                  if (!request.success || busy) return;
                  lock(true);
                  if (await submit(request.data, variationText(request.data))) set(false);
                  lock(false);
                }}
              >
                Ask for {count} variations
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

export function routingNote(b: Board, owner: string, card?: Card, chatId?: number, messageId?: number) {
  const chat = chatId ? b.s.chats?.find((t) => t.id === chatId) : undefined;
  const job = b.s.resume
    ?.slice()
    .reverse()
    .find(
      (j) =>
        j.owner === owner &&
        (card
          ? j.cardId === card.id && j.revision === latest(card).revision
          : chat &&
            j.chatId === chat.id &&
            (!messageId || j.messageId === messageId) &&
            !chat.messages.some((m) => m.replyTo === j.messageId)),
    );
  if (job?.cancelRequestedAt && job.status === "running") return "Stopping " + owner + "…";
  if (card?.stoppedAt || chat?.messages.some((m) => m.id === messageId && m.stoppedAt))
    return "You stopped " + owner + ".";
  if (DEMO && job?.status !== "cancelled")
    return job?.status === "pending"
      ? "Demo · Waiting for " + owner + "’s current turn."
      : "Demo · " + owner + " is working on it.";
  if (job?.status === "failed") return job.error || "Resume failed. Check this session before retrying.";
  if (!b.routes.some((r) => r.owner === owner)) return "No session linked. Saved for the worker.";
  if (job?.status === "running")
    return "Running in the linked session" + (job.modelPreset ? " · " + job.modelPreset : "") + ".";
  if (job?.status === "pending") return "Resuming " + owner + "…";
  if (job?.status === "exited")
    return "Session ended. Check MCP permissions and recent work before retrying.";
  if (job?.status === "cancelled") return "This turn was cancelled.";
  return "Waiting for " + owner + " to pick this up.";
}

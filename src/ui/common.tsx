import { createPortal } from "react-dom";
import { useEffect, useId, useRef, useState, useCallback, useSyncExternalStore, type ReactNode } from "react";
import { latest, status, type Card, type State, type Human, type Round } from "../core.ts";
import { facts } from "../engine/index.ts";
import { namespace } from "./session.ts";
import { CloseIcon } from "./icons.tsx";

export type Page =
  "side" | "today" | "team" | "later" | "review" | "inbox" | "library" | "usage" | "autopilot";
export type Panel =
  "inbox" | "working" | "chats" | { chatId: number } | { to: string; draft?: string } | null;
export type Routing = { owner: string; presets: string[] };
export const names: Record<Page, string> = {
  today: "Today",
  team: "Team",
  later: "Later",
  side: "Side quests",
  review: "Review",
  inbox: "Inbox",
  library: "Library",
  usage: "Usage",
  autopilot: "Autopilot",
};
export type Run = { label: string; ids: number[] };
export type Sheet =
  | "evening"
  | "goal"
  | "settings"
  | "task"
  | "help"
  | "connect"
  | { type: "postpone" | "block" | "similar" | "miss"; id: number; revision: number };
export type Timer = { id: number; start: number; end: number; revision: number; pausedAt?: number };
export type Toast = { text: string; action?: () => void; label?: string };
export type Board = {
  s: State;
  panel: (p: Panel) => void;
  routes: Routing[];
  now: number;
  busy: boolean;
  alerts: { key: string; card: Card; why: string }[];
  dismiss: (key: string) => void;
  submit: (change: Human) => Promise<State | undefined>;
  open: (card: Card, group?: Card[], label?: string, seed?: string) => void;
  go: (page: Page, date?: string) => void;
  seenBriefs: string[];
  show: (dialog: Sheet | null) => void;
  toast: (notice: Toast | null) => void;
  move: (card: Card, to: Card["place"]) => void;
  postpone: (card: Card, until: number, exact: boolean) => Promise<void>;
  drop: (card: Card) => void;
  toggleRead: (card: Card) => void;
  read: (cards: Card[]) => void;
  pin: (card: Card, pos: number | null) => void;
  timer: Timer | null;
  setTimer: (t: Timer | null) => void;
};
export function useBoardSetting<T>(key: string, initial: T) {
  const name = namespace + key;
  const [v, set] = useState<T>(() => {
    try {
      const raw = DEMO ? null : localStorage.getItem(name);
      return raw === null ? initial : JSON.parse(raw);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    if (!DEMO)
      try {
        localStorage.setItem(name, JSON.stringify(v));
      } catch {}
  }, [v, name]);
  return [v, set] as const;
}
export function ref(c: Card) {
  return { id: c.id, revision: latest(c).revision };
}
export function age(ms: number, now = Date.now()) {
  const min = Math.floor((now - ms) / 60000);
  return min < 1
    ? "just now"
    : min < 60
      ? min + "m ago"
      : min < 1440
        ? Math.floor(min / 60) + "h ago"
        : Math.floor(min / 1440) + "d ago";
}
export const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
export const date = (ms: number) =>
  new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
export const day = (ms: number) =>
  new Date(ms).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
export const when = (ms: number) => date(ms) + " · " + clock(ms);
export function tomorrow(now: number) {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
}
export function localInput(ms: number) {
  return new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export function deadline(c: Card) {
  const a = latest(c).ask;
  return Math.min(
    ...[status(c) === "waiting" ? a.answerBy : undefined, a.due].map((d) => (d ? Date.parse(d) : Infinity)),
  );
}
export function labelOf(c: Card) {
  const b = latest(c).ask.body;
  if (b.type === "review") return b.email ? "Email" : b.kind === "report" ? "Report" : "Review";
  if (b.type === "provide")
    return b.kind === "access" ? "Access" : b.kind === "errand" ? "Errand" : "Provide";
  return b.compare ? "Variations" : "Decide";
}
export function stateLabel(c: Card) {
  if (c.stoppedAt !== undefined && ["queued", "received"].includes(status(c))) return "Stopped";
  return {
    waiting: c.snooze
      ? "Coming back"
      : c.place === "later"
        ? "In Later"
        : c.history.length > 1
          ? "Back with you"
          : "Needs you",
    queued: "Waiting for pickup",
    received: "Received",
    finished: "Result reported",
    dropped: "Dropped",
  }[status(c)];
}
export function answered(r: Round) {
  const a = r.answer,
    b = r.ask.body;
  if (!a) return "";
  if (a.action === "choose" && b.type === "decide") return b.options[a.choice - 1].label;
  if (a.action === "ok" && a.edited) return [a.edited.subject, a.edited.draft].filter(Boolean).join("\n\n");
  if (a.action === "ok" && b.type === "review" && b.email)
    return "Approved draft for " + b.email.to.join(", ");
  return "text" in a ? a.text : "Looks good";
}
export function estimate(c: Card, s: State, now: number) {
  const f = facts(c, s, now);
  return [
    f.impact ? f.impact[0].toUpperCase() + f.impact.slice(1) + " impact" : null,
    f.aligned ? "Moves your goal" : null,
    f.minutes + " min",
    c.history.length > 1 ? "Round " + c.history.length : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function Avatar({ c, size = 24 }: { c: Pick<Card, "owner">; size?: number }) {
  const initials = c.owner
    .split(/[-_ ]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p.charAt(0).toUpperCase())
    .join("");
  const palette = ["#3c65a5", "#33786b", "#865bb0", "#9c5744", "#3e799c", "#865770", "#956a23", "#5f6b85"];
  const index = Array.from(c.owner).reduce((total, ch) => (total * 31 + ch.charCodeAt(0)) | 0, 0);
  return (
    <span
      className="avatar"
      aria-hidden
      title={c.owner}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.44,
        background: palette[Math.abs(index) % palette.length],
        color: "white",
      }}
    >
      {initials || "•"}
    </span>
  );
}
export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const el = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const d = el.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return createPortal(
    <dialog
      ref={el}
      className="modal"
      aria-labelledby={heading}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
        }
      }}
    >
      <header>
        <h2 id={heading}>{title}</h2>
        <button type="button" className="quick-btn" onClick={close} aria-label="Close">
          <CloseIcon />
        </button>
      </header>
      {children}
    </dialog>,
    document.body,
  );
}

// Drafts survive switching between cards, never a reload or a new revision.
const writing = new Map<string, string>();
export function hasDraft(prefix: string) {
  return [...writing.keys()].some((k) => k === prefix || k.startsWith(prefix + "-"));
}
// A quick reply in Inbox and the thread below it can both be mounted.
// Subscribe both to the same draft so sending in either clears the other.
const draftViews = new Map<string, Set<() => void>>();
export function useDraft(key: string, initial = "") {
  const subscribe = useCallback(
    (changed: () => void) => {
      const list = draftViews.get(key) ?? new Set<() => void>();
      draftViews.set(key, list);
      list.add(changed);
      return () => {
        list.delete(changed);
        if (!list.size) draftViews.delete(key);
      };
    },
    [key],
  );
  const value = useSyncExternalStore(subscribe, () => writing.get(key) ?? initial);
  return [
    value,
    (text: string) => {
      if (text === initial) writing.delete(key);
      else writing.set(key, text);
      draftViews.get(key)?.forEach((f) => f());
    },
  ] as const;
}

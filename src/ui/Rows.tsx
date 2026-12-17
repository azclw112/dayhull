import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { latest, status, type Card } from "../core.ts";
import { facts } from "../engine/index.ts";
import { age, Avatar, deadline, estimate, ref, stateLabel, tomorrow, when, type Board } from "./common.tsx";
import { MoreIcon, PriorityIcon } from "./icons.tsx";
import { SwipeHints, useSwipe } from "./swipe.tsx";

export type RowGroup = { cards: Card[]; label: string };
type At = { x: number; y: number };

function Menu({ at, close, children }: { at: At; close: () => void; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = el.current!,
      r = node.getBoundingClientRect();
    node.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, at.x)) + "px";
    node.style.top = Math.max(8, Math.min(innerHeight - r.height - 8, at.y)) + "px";
    const focused = document.activeElement;
    node.querySelector("button")?.focus({ preventScroll: true });
    const pointer = (e: Event) => {
      if (!node.contains(e.target as Node)) close();
    };
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
        if (focused instanceof HTMLElement) focused.focus();
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        const buttons = [...node.querySelectorAll("button")];
        const from = buttons.findIndex((b) => b === document.activeElement);
        buttons[(from + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
      }
      if (e.key === "Tab") close();
    };
    document.addEventListener("pointerdown", pointer, true);
    document.addEventListener("keydown", keys, true);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", pointer, true);
    return () => {
      document.removeEventListener("pointerdown", pointer, true);
      document.removeEventListener("keydown", keys, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", pointer, true);
    };
  }, []);
  return createPortal(
    <>
      <div className="menu-shade" onClick={close} />
      <div className="quick-menu pop" ref={el} role="group" aria-label="Card actions" onClick={close}>
        {children}
      </div>
    </>,
    document.body,
  );
}

export function CardMenu({
  b,
  c,
  onOpen,
  at,
  setAt,
}: {
  b: Board;
  c: Card;
  onOpen?: () => void;
  at: At | null;
  setAt: (v: At | null) => void;
}) {
  const phase = status(c),
    waiting = phase === "waiting",
    underway = phase === "queued" || phase === "received",
    active = waiting || underway;
  return (
    <>
      <button
        className="quick-btn"
        data-more
        aria-label={"More actions for " + latest(c).ask.title}
        title="More actions"
        aria-expanded={!!at}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt(at ? null : { x: r.right - 240, y: r.bottom + 4 });
        }}
      >
        <MoreIcon />
      </button>
      {at && (
        <Menu at={at} close={() => setAt(null)}>
          {onOpen && (
            <button onClick={onOpen}>
              Open <kbd>Enter</kbd>
            </button>
          )}
          {phase !== "dropped" && (
            <button onClick={() => b.submit({ op: "seen", ...ref(c), seen: !c.seenAt })}>
              {c.seenAt ? "Mark as unread" : "Mark as read"}
            </button>
          )}
          {active && (
            <>
              <div className="quick-sep" />
              {c.place !== "today" && (
                <button onClick={() => b.move(c, "today")}>
                  Move to Today <kbd>1</kbd>
                </button>
              )}
              {waiting && (
                <button onClick={() => b.move(c, c.place === "first" ? "today" : "first")}>
                  {c.place === "first" ? "Remove from First" : "Do first"}
                  <kbd>P</kbd>
                </button>
              )}
              {waiting && c.place !== "queue" && (
                <button onClick={() => b.move(c, "queue")}>Move to New</button>
              )}
              {waiting && (
                <button onClick={() => b.show({ type: "postpone", ...ref(c) })}>
                  Later… <kbd>2</kbd>
                </button>
              )}
              {underway && c.place !== "later" && (
                <button onClick={() => b.move(c, "later")}>Later until their reply</button>
              )}
              {underway && <button onClick={() => nudge(b, c)}>Nudge {c.owner}</button>}
              {waiting && c.pin != null && <button onClick={() => b.pin(c, null)}>Unpin in Focus</button>}
              <div className="quick-sep" />
              <button className="danger" onClick={() => b.drop(c)}>
                Drop card <kbd>X</kbd>
              </button>
            </>
          )}
          {phase === "dropped" && (
            <button onClick={() => b.submit({ op: "restore", ...ref(c) })}>Restore card</button>
          )}
        </Menu>
      )}
    </>
  );
}

export async function nudge(b: Board, c: Card) {
  if (await b.submit({ op: "nudge", ...ref(c) }))
    b.toast({ text: "Nudge queued for " + c.owner + ". They’ll see it on pickup." });
}

export function Row({
  b,
  c,
  group,
  position,
  reason,
  chip,
  warn,
}: {
  b: Board;
  c: Card;
  group: RowGroup;
  position?: number;
  reason?: string;
  chip?: string;
  warn?: string;
}) {
  const [at, setAt] = useState<At | null>(null);
  const r = latest(c),
    a = r.ask,
    f = facts(c, b.s, b.now);
  const phase = status(c),
    waiting = phase === "waiting",
    fresh = phase !== "dropped" && c.seenAt == null;
  const past = phase === "finished" || phase === "dropped";
  const by = deadline(c),
    soon = !past && by - b.now < 3 * 86400000;
  const open = () => b.open(c, group.cards, group.label);
  const swipe = useSwipe(
    () => b.move(c, "today"),
    () => (waiting ? b.postpone(c, tomorrow(b.now), false) : b.move(c, "later")),
  );
  const held = !waiting && !past;
  const subtitle = past
    ? [c.owner, c.dropReason || r.result].filter(Boolean).join(" · ")
    : held
      ? c.owner + " · " + (c.progress || stateLabel(c))
      : reason ||
        (position
          ? estimate(c, b.s, b.now)
          : [c.owner, a.area === c.owner ? null : a.area, age(r.askedAt, b.now)].filter(Boolean).join(" · "));
  const changed = waiting && a.changed && "Changed · " + a.changed;
  const note =
    warn ||
    (fresh && !changed && c.landing?.reason) ||
    (waiting && c.placedAt && c.place === "today" && b.now - c.placedAt > 3 * 86400000
      ? "Carried over " + Math.floor((b.now - c.placedAt) / 86400000) + " days"
      : null);
  return (
    <li
      ref={past ? undefined : swipe.bind}
      className={["row-card", fresh ? "fresh" : "", held ? "held" : "", position ? "placed" : ""].join(" ")}
      data-row={"ask:" + c.id}
      {...(past ? {} : swipe.handlers)}
      onContextMenu={(e) => {
        if (e.shiftKey) return;
        e.preventDefault();
        setAt({ x: e.clientX, y: e.clientY });
      }}
    >
      <SwipeHints dx={swipe.dx} right="Today" left={waiting ? "Tomorrow" : "Later"} />
      <div
        className="row-card-inner"
        style={swipe.dx ? { transform: "translateX(" + swipe.dx + "px)" } : undefined}
      >
        <button
          className="row-open quiet"
          data-open
          onClick={open}
          draggable={!past}
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("application/x-dayhull", String(c.id));
            e.currentTarget.closest("li")?.classList.add("dragging");
          }}
          onDragEnd={(e) => e.currentTarget.closest("li")?.classList.remove("dragging")}
        >
          {fresh && <span className="row-dot" role="img" aria-label="Unread" />}
          {position ? (
            <span className={"row-place" + (c.pin != null ? " pinned" : "")}>{position}</span>
          ) : (
            <span className="row-priority" title={f.why}>
              <PriorityIcon tier={c.place === "first" ? "now" : (c.rank?.tier ?? null)} />
            </span>
          )}
          <Avatar c={c} />
          <span className="row-main">
            <span className="row-line">
              <span className="row-title">{a.title}</span>
              {waiting && r.revision > 1 && <span className="lane-chip">Back · {r.revision}</span>}
              {chip ? (
                <span className="lane-chip">{chip}</span>
              ) : (
                !held && f.aligned && <span className="goal-tag">Goal</span>
              )}
            </span>
            <span className="row-sub row-meta">
              <span className="row-id">#{c.id}</span>
              <span className="row-reason">{subtitle}</span>
            </span>
            {changed && (
              <span className="row-reason" title={a.changed}>
                {changed}
              </span>
            )}
            {note && <span className="row-warn">{note}</span>}
          </span>
          {soon && (
            <span className={"row-due" + (by < b.now ? " late" : "")} title={when(by)}>
              {by < b.now
                ? "Overdue"
                : by - b.now < 86400000
                  ? "Due soon"
                  : new Date(by).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
            </span>
          )}
        </button>
        <span className={"quick" + (at ? " open" : "")}>
          {past ? (
            phase === "dropped" ? (
              <button className="quick-lane" onClick={() => b.submit({ op: "restore", ...ref(c) })}>
                Restore
              </button>
            ) : (
              <button className="quick-lane" onClick={open}>
                View result
              </button>
            )
          ) : (
            <>
              {c.place !== "today" && c.place !== "first" && (
                <button className="quick-lane" onClick={() => b.move(c, "today")}>
                  Today
                </button>
              )}
              {held ? (
                <button className="quick-lane" onClick={() => nudge(b, c)}>
                  Nudge
                </button>
              ) : (
                <button className="quick-lane" onClick={() => b.show({ type: "postpone", ...ref(c) })}>
                  {c.place === "later" ? "Reschedule" : "Later"}
                </button>
              )}
            </>
          )}
          <CardMenu b={b} c={c} at={at} setAt={setAt} onOpen={open} />
        </span>
      </div>
    </li>
  );
}

export function dropZone(b: Board, action: Card["place"] | number) {
  function handle(e: DragEvent, kind: "over" | "leave" | "drop") {
    if (!e.dataTransfer.types.includes("application/x-dayhull")) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.classList.toggle("drop-over", kind === "over");
    if (kind !== "drop") return;
    const c = b.s.cards.find((c) => c.id === Number(e.dataTransfer.getData("application/x-dayhull")));
    if (c) {
      if (typeof action === "number") b.pin(c, action);
      else b.move(c, action);
    }
  }
  return {
    onDragOver: (e: DragEvent) => handle(e, "over"),
    onDragLeave: (e: DragEvent) => handle(e, "leave"),
    onDrop: (e: DragEvent) => handle(e, "drop"),
  };
}

const ROW = '.home [data-row^="ask:"]';
const TYPING = "input,textarea,select,[contenteditable]";
const BUSY = "dialog[open],.quick-menu,.row-card.dragging";

export function useRowKeys(b: Board, focusOrder: number[], visible: boolean) {
  useEffect(() => {
    if (!visible) return;
    // Scrolling can put another row under a still pointer. Wait for a real mouse move.
    let last = "";
    function hover(e: PointerEvent) {
      if (e.pointerType !== "mouse" || e.buttons || !(e.target instanceof Element)) return;
      const point = e.screenX + "," + e.screenY;
      if (point === last) return;
      last = point;
      const target = e.target.closest(ROW)?.querySelector<HTMLElement>("[data-open]");
      if (!target || target === document.activeElement || e.target.closest(".quick,.fx-now-actions")) return;
      if (document.activeElement?.closest(TYPING) || document.querySelector(BUSY)) return;
      target.focus({ preventScroll: true });
    }
    document.addEventListener("pointermove", hover);
    return () => document.removeEventListener("pointermove", hover);
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    function handle(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.isComposing ||
        document.querySelector(BUSY) ||
        (e.target as Element)?.closest?.(TYPING)
      )
        return;
      const rows = Array.from(document.querySelectorAll<HTMLElement>(ROW)).filter((el) => el.offsetWidth > 0);
      const index = rows.findIndex((el) => el.contains(document.activeElement));
      const key = e.key;
      function select(el?: HTMLElement) {
        const button = el?.querySelector<HTMLElement>("[data-open]");
        button?.focus({ preventScroll: true });
        button?.scrollIntoView({ block: "nearest" });
      }
      if (!e.altKey && ["j", "k", "ArrowDown", "ArrowUp"].includes(key)) {
        if (!rows.length || (index < 0 && key.startsWith("Arrow"))) return;
        e.preventDefault();
        const dir = key === "j" || key === "ArrowDown" ? 1 : -1;
        const next =
          index < 0 ? (dir === 1 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, index + dir));
        select(rows[next]);
        return;
      }
      const row = rows[index];
      const c = b.s.cards.find((c) => c.id === Number(row?.dataset.row?.slice(4)));
      if (!row || !c) return;
      if (e.altKey) {
        const pos = focusOrder.indexOf(c.id);
        if (pos >= 0 && (key === "ArrowUp" || key === "ArrowDown")) {
          e.preventDefault();
          b.pin(c, Math.min(focusOrder.length - 1, Math.max(0, pos + (key === "ArrowUp" ? -1 : 1))));
        }
        return;
      }
      // Enter and Space activate the actual focused button, including actions in Now.
      if (key === ".") {
        const more = row.querySelector<HTMLButtonElement>("[data-more]");
        if (more) {
          e.preventDefault();
          more.click();
        }
        return;
      }
      if (e.repeat || status(c) === "finished" || status(c) === "dropped") return;
      const waiting = status(c) === "waiting";
      const away = () => select(rows[index + 1] ?? rows[index - 1]);
      switch (key) {
        case "1":
          if (c.place === "today" || c.place === "first") return;
          away();
          b.move(c, "today");
          break;
        case "2":
          if (waiting) {
            away();
            b.show({ type: "postpone", ...ref(c) });
          } else if (c.place !== "later") {
            away();
            b.move(c, "later");
          }
          break;
        case "h":
          if (waiting) {
            away();
            void b.postpone(c, tomorrow(b.now), false);
          }
          break;
        case "p":
          if (waiting) {
            away();
            b.move(c, c.place === "first" ? "today" : "first");
          }
          break;
        case "x":
          away();
          b.drop(c);
          break;
        default:
          return;
      }
      e.preventDefault();
    }
    document.addEventListener("keydown", handle);
    return () => document.removeEventListener("keydown", handle);
  }, [b, focusOrder, visible]);
}

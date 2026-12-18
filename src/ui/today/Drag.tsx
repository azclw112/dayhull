import { useEffect, useState, type DragEvent } from "react";
import { createPortal } from "react-dom";
import { latest, status, type Card } from "../../core.ts";
import { facets } from "../../filing.ts";
import { tomorrow, type Board } from "../common.tsx";
import { fileUnder } from "./Filing.tsx";

const format = "application/x-dayhull";
let lifted: { card: Card; token: string } | null = null;
export function draggableCard(c: Card, enabled = true) {
  if (!enabled) return { draggable: false };
  return {
    draggable: true,
    onDragStart(e: DragEvent) {
      // Only accept drags that originated on this page and revision.
      const token = crypto.randomUUID();
      lifted = { card: c, token };
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData(format, token);
      e.currentTarget.closest("[data-row]")?.classList.add("dragging");
    },
    onDragEnd(e: DragEvent) {
      e.currentTarget.closest("[data-row]")?.classList.remove("dragging");
    },
  };
}

type Action = Card["place"] | "tomorrow" | "week" | { area: string } | ((card: Card) => void);
function fits(c: Card, target: Action) {
  if (typeof target === "object") return facets(c).area !== target.area;
  if (typeof target === "function") return status(c) === "waiting" && !c.snooze && c.place !== "later";
  if (status(c) !== "waiting" && target !== "today" && target !== "later") return false;
  return c.place !== target;
}

export function dropZone(b: Board, action: Action) {
  function handle(e: DragEvent, kind: "over" | "leave" | "drop") {
    if (!lifted || !e.dataTransfer.types.includes(format)) return;
    e.stopPropagation();
    const before = lifted.card;
    const valid = fits(before, action);
    if (valid) e.preventDefault();
    if (kind === "leave" && e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))
      return;
    e.currentTarget.classList.toggle("drop-over", valid && kind === "over");
    if (!valid || kind !== "drop" || e.dataTransfer.getData(format) !== lifted.token) return;
    const card = b.s.cards.find((c) => c.id === before.id);
    if (
      !card ||
      status(card) !== status(before) ||
      latest(card).revision !== latest(before).revision ||
      card.place !== before.place ||
      card.placedAt !== before.placedAt ||
      card.pin !== before.pin ||
      JSON.stringify(card.filing) !== JSON.stringify(before.filing)
    ) {
      b.toast({ text: "The card changed during the drag. Check its current position." });
      return;
    }
    if (typeof action === "object") void fileUnder(b, card, action);
    else if (typeof action === "function") action(card);
    else if (action === "tomorrow" || action === "week") {
      const day = new Date(tomorrow(b.now));
      if (action === "week") day.setDate(day.getDate() + 6);
      void b.postpone(card, +day, false);
    } else b.move(card, action);
  }
  return {
    onDragOver: (e: DragEvent) => handle(e, "over"),
    onDragLeave: (e: DragEvent) => handle(e, "leave"),
    onDrop: (e: DragEvent) => handle(e, "drop"),
  };
}

export function DragDock({ b }: { b: Board }) {
  const [moving, show] = useState<Card | null>(null);
  useEffect(() => {
    let frame = 0;
    const start = () => {
      frame = requestAnimationFrame(() => show(lifted?.card ?? null));
    };
    const end = () => {
      cancelAnimationFrame(frame);
      document
        .querySelectorAll(".drop-over,.row-card.dragging,.fx-now.dragging")
        .forEach((el) => el.classList.remove("drop-over", "dragging"));
      lifted = null;
      show(null);
    };
    window.addEventListener("dragstart", start);
    window.addEventListener("dragend", end);
    window.addEventListener("drop", end);
    return () => {
      cancelAnimationFrame(frame);
      lifted = null;
      window.removeEventListener("dragstart", start);
      window.removeEventListener("dragend", end);
      window.removeEventListener("drop", end);
    };
  }, []);
  if (!moving) return null;
  const choices = [
    ["first", "First"],
    ["today", "Today"],
    ["tomorrow", "Tomorrow"],
    ["week", "In a week"],
    ["later", "Later"],
  ] as const;
  return createPortal(
    <div className="drag-dock today-dock" aria-hidden>
      {choices.map(
        ([action, label]) =>
          fits(moving, action) && (
            <span key={action} className="dock-target" {...dropZone(b, action)}>
              {label}
            </span>
          ),
      )}
    </div>,
    document.body,
  );
}

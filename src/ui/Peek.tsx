import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { latest, status, type Card } from "../core.ts";
import { facets } from "../filing.ts";
import { age, labelOf, stateLabel } from "./common.tsx";
const FINE_POINTER = matchMedia("(hover: hover) and (pointer: fine)").matches;
import { peekPlace } from "./peekPlace.ts";

const ROW = '.home [data-row^="ask:"]';
/** Resting this long on a row opens its peek; passing over rows doesn't. */
const HOVER_MS = 400;
/** Within this long of a peek closing, the next row's opens at once. */
const WARM_MS = 300;
/** Leaving a row waits this long, so moving to the next one doesn't close it. */
const HIDE_MS = 120;
/** How long the peek takes to fade out. */
const LEAVE_MS = 100;
/** While any of these is open, a peek would only be in the way. */
const BUSY = ".quick.open, .row-card.dragging,.fx-now.dragging, dialog[open], .quick-menu, .side-panel";
const PEEK_ID = "card-peek";

type Shown = { loopId: number; row: HTMLElement; glide: boolean };

const rowOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>(ROW) : null);
const loopOf = (row: HTMLElement) => Number(row.dataset.row?.slice("ask:".length));
const busy = () => document.querySelector(BUSY) !== null;
/** Names the peek in the row's description, alongside any other descriptions. */
const describe = (row: HTMLElement, on: boolean) => {
  const open = row.querySelector("[data-open]");
  if (!open) return;
  const ids = (open.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((id) => id && id !== PEEK_ID);
  if (on) ids.push(PEEK_ID);
  if (ids.length > 0) open.setAttribute("aria-describedby", ids.join(" "));
  else open.removeAttribute("aria-describedby");
};

/**
 * Which row on Today has its peek open: the one the mouse has rested on, or the one j/k (or Tab) moved to. Escape,
 * a click, a menu or a drag closes it, and it stays closed on that row until the pointer leaves it.
 */
function useCardPeek() {
  const [shown, setShown] = useState<Shown | null>(null);
  const [leaving, setLeaving] = useState(false);
  const active = useRef<Shown | null>(null);
  const rendered = useRef(false);
  const hovered = useRef<HTMLElement | null>(null);
  const softClosed = useRef(0);
  const timers = useRef({ show: 0, hide: 0, leave: 0 });

  const clear = () => {
    clearTimeout(timers.current.show);
    clearTimeout(timers.current.hide);
  };
  const show = (row: HTMLElement) => {
    clear();
    clearTimeout(timers.current.leave);
    const prev = active.current;
    if (prev?.row === row) return;
    if (prev) describe(prev.row, false);
    const next = { loopId: loopOf(row), row, glide: rendered.current };
    active.current = next;
    rendered.current = true;
    describe(row, true);
    setShown(next);
    setLeaving(false);
  };
  /** Soft is leaving the row, after which the next row opens at once; otherwise it was closed deliberately. */
  const hide = (soft: boolean) => {
    clear();
    const prev = active.current;
    if (!prev) return;
    describe(prev.row, false);
    active.current = null;
    softClosed.current = soft ? Date.now() : 0;
    setLeaving(true);
    timers.current.leave = window.setTimeout(() => {
      rendered.current = false;
      setShown(null);
      setLeaving(false);
    }, LEAVE_MS);
  };
  const latest = useRef({ show, hide });
  latest.current = { show, hide };

  useEffect(() => {
    const t = timers.current;
    /** Only keyboard focus opens a peek. */
    let keyed = false;
    const byKeys = (el: Element) => keyed || el.matches(":focus-visible");
    const keyboardIn = (row: HTMLElement) => {
      const el = document.activeElement;
      return el !== null && row.contains(el) && byKeys(el);
    };
    const later = (row: HTMLElement) => {
      clearTimeout(t.hide);
      t.hide = window.setTimeout(() => active.current?.row === row && latest.current.hide(true), HIDE_MS);
    };
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !FINE_POINTER) return;
      const row = rowOf(e.target);
      if (!row || row === hovered.current) return;
      hovered.current = row;
      clearTimeout(t.show);
      if (busy()) return;
      if (active.current || Date.now() - softClosed.current < WARM_MS) latest.current.show(row);
      else
        t.show = window.setTimeout(
          () => hovered.current === row && !busy() && latest.current.show(row),
          HOVER_MS,
        );
    };
    const onOut = (e: PointerEvent) => {
      const row = rowOf(e.target);
      if (!row || (e.relatedTarget instanceof Node && row.contains(e.relatedTarget))) return;
      if (hovered.current === row) hovered.current = null;
      clearTimeout(t.show);
      if (active.current?.row === row && !keyboardIn(row)) later(row);
    };
    const onFocusIn = (e: FocusEvent) => {
      if ((e.target as Element).closest(".quick-menu,.side-panel,dialog[open]")) {
        dismiss();
        return;
      }
      const row = rowOf(e.target);
      if (!row || !byKeys(e.target as Element) || busy()) return;
      latest.current.show(row);
    };
    const onFocusOut = (e: FocusEvent) => {
      const row = rowOf(e.target);
      if (!row || active.current?.row !== row || hovered.current === row) return;
      if (e.relatedTarget instanceof Node && row.contains(e.relatedTarget)) return;
      later(row);
    };
    const dismiss = () => {
      clearTimeout(t.show);
      latest.current.hide(false);
    };
    const onPointerDown = () => {
      keyed = false;
      dismiss();
    };
    const onKeyFirst = () => {
      keyed = true;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    document.addEventListener("pointerover", onOver);
    document.addEventListener("pointerout", onOut);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    document.addEventListener("keydown", onKeyFirst, true);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("click", dismiss, true);
    window.addEventListener("blur", dismiss);
    return () => {
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("keydown", onKeyFirst, true);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("click", dismiss, true);
      window.removeEventListener("blur", dismiss);
      clearTimeout(t.show);
      clearTimeout(t.hide);
      clearTimeout(t.leave);
      if (active.current) describe(active.current.row, false);
    };
  }, []);

  return { shown, leaving, hide };
}

/**
 * A card at a glance, beside its row on Today while the mouse rests on it or the keyboard is on it: its whole title,
 * where it stands, what it's about and what it needs from you, and nothing the card itself is for. One for the whole
 * page; it reads what the row already has, so it never waits on the network.
 */
export function CardPeek({ asks }: { asks: Card[] }) {
  const { shown, leaving, hide } = useCardPeek();
  const box = useRef<HTMLDivElement>(null);
  const ask = shown ? (asks.find((a) => a.id === shown.loopId) ?? null) : null;
  const gone = shown !== null && ask === null;
  useEffect(() => {
    if (gone) hide(false);
  }, [gone]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!shown || !el) return;
    let frame = 0;
    const place = (glide: boolean) => {
      frame = 0;
      const row = shown.row.isConnected
        ? shown.row
        : document.querySelector<HTMLElement>(`.home [data-row="ask:${shown.loopId}"]`);
      if (!row) return hide(false);
      const r = row.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return hide(false);
      const lane = (row.closest(".lane") ?? row).getBoundingClientRect();
      el.style.removeProperty("--peek-room");
      const at = peekPlace(
        r,
        lane,
        { width: el.offsetWidth, height: el.offsetHeight },
        { width: innerWidth, height: innerHeight },
      );
      el.dataset.glide = glide ? "on" : "";
      el.dataset.side = at.side;
      el.style.setProperty("--peek-room", `${Math.floor(at.room)}px`);
      el.style.transform = `translate3d(${Math.round(at.x)}px, ${Math.round(at.y)}px, 0)`;
    };
    place(shown.glide);
    const follow = () => {
      if (!frame) frame = requestAnimationFrame(() => place(false));
    };
    addEventListener("scroll", follow, true);
    addEventListener("resize", follow);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", follow, true);
      removeEventListener("resize", follow);
    };
  }, [shown, ask]);

  if (!shown || !ask) return null;
  return createPortal(
    <div className={`card-peek${leaving ? " leaving" : ""}`} ref={box} id={PEEK_ID} role="tooltip">
      <div className="card-peek-card">
        <PeekBody key={ask.id} ask={ask} />
      </div>
    </div>,
    document.body,
  );
}

function PeekBody({ ask: card }: { ask: Card }) {
  const r = latest(card);
  const { area, stream, matter } = facets(card);
  return (
    <section className="peek-body">
      <h3 className="peek-title">{r.ask.title}</h3>
      <p className="peek-status">
        <b>{card.owner}</b>
        <span>{labelOf(card)}</span>
        <span>{stateLabel(card)}</span>
        <span>{age(r.askedAt)}</span>
      </p>
      {(area || stream || matter) && (
        <p className="peek-brief">{[area, stream, matter].filter(Boolean).join(" › ")}</p>
      )}
      {status(card) === "waiting" && r.ask.changed && (
        <p className="peek-brief">
          <b>Changed</b> · {r.ask.changed}
        </p>
      )}
      <p className="peek-brief">
        {card.dropReason || card.progress || r.result || r.ask.brief || card.rank?.why || r.ask.why}
      </p>
      {status(card) === "waiting" && (
        <section className="peek-ask">
          <span className="peek-label">Needs from you</span>
          <p>{r.ask.question}</p>
        </section>
      )}
    </section>
  );
}

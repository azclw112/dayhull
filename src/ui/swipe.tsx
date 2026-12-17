import {
  useState,
  useCallback,
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
const SWIPE_PX = 88,
  AXIS_PX = 10;
/**
 * A finger's swipe on a row: right for Today, left for the other way. The first few pixels decide whether it is
 * sideways or a scroll; once sideways, the page holds still until the finger lifts. A tap after a swipe doesn't
 * open the card, and a swipe can't start on the row's menu.
 */
export function useSwipe(right: () => void, left: () => void) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const axis = useRef<"x" | "y" | null>(null);
  const dxNow = useRef(0);
  const swiped = useRef(false);
  const el = useRef<HTMLElement | null>(null);
  const [dx, setDx] = useState(0);
  const reset = () => {
    start.current = null;
    axis.current = null;
    dxNow.current = 0;
    setDx(0);
  };
  useEffect(() => {
    const row = el.current;
    if (!row) return;
    const hold = (e: TouchEvent) => {
      if (axis.current === "x" && e.cancelable) e.preventDefault();
    };
    row.addEventListener("touchmove", hold, { passive: false });
    return () => row.removeEventListener("touchmove", hold);
  }, []);
  const bind = useCallback((node: HTMLElement | null) => {
    el.current = node;
  }, []);
  return {
    dx,
    bind,
    handlers: {
      onPointerDown: (e: ReactPointerEvent) => {
        if (e.pointerType !== "touch" || (e.target as Element).closest(".quick, .quick-menu")) return;
        start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        axis.current = null;
        swiped.current = false;
      },
      onPointerMove: (e: ReactPointerEvent) => {
        const s = start.current;
        if (!s || e.pointerId !== s.id) return;
        const x = e.clientX - s.x;
        const y = e.clientY - s.y;
        if (axis.current === null) {
          if (Math.hypot(x, y) < AXIS_PX) return;
          if (Math.abs(x) <= Math.abs(y) * 1.2) {
            start.current = null;
            axis.current = "y";
            return;
          }
          axis.current = "x";
          swiped.current = true;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // The browser already took the gesture; it ends with a pointercancel.
          }
        }
        if (axis.current !== "x") return;
        dxNow.current = x;
        setDx(x);
      },
      onPointerUp: () => {
        if (!start.current) return;
        const moved = dxNow.current;
        reset();
        if (moved > SWIPE_PX) right();
        else if (moved < -SWIPE_PX) left();
      },
      onPointerCancel: reset,
      onClickCapture: (e: ReactMouseEvent) => {
        if (!swiped.current) return;
        e.preventDefault();
        e.stopPropagation();
        swiped.current = false;
      },
    },
  };
}

/** What shows under a row as it is swiped. */
export function SwipeHints({ dx, right, left }: { dx: number; right: string; left: string }) {
  if (dx === 0) return null;
  return (
    <span
      className={`swipe-hint ${dx > 0 ? "right" : "left"}${Math.abs(dx) > SWIPE_PX ? " armed" : ""}`}
      aria-hidden
    >
      {dx > 0 ? right : left}
    </span>
  );
}

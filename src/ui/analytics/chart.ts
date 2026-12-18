import { type KeyboardEvent, useLayoutEffect, useRef, useState } from "react";

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return;
    setWidth(ref.current.clientWidth);
    const observer = new ResizeObserver(([entry]) => entry && setWidth(Math.round(entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

export const GOAL = "var(--r-goal)";
export const REST = "var(--r-rest)";
const GOAL_SHADES = ["var(--r-goal)", "var(--r-g2)", "var(--r-g3)"];
const OTHER_SHADES = ["var(--r-c1)", "var(--r-c2)", "var(--r-c3)", "var(--r-c4)", "var(--r-c5)"];

export function streamColours(streams: readonly { key: string; goal: boolean }[]): Map<string, string> {
  let goal = 0;
  let other = 0;
  return new Map(
    streams.map((s) => [
      s.key,
      s.key === "rest"
        ? REST
        : s.goal
          ? GOAL_SHADES[goal++ % GOAL_SHADES.length]!
          : OTHER_SHADES[other++ % OTHER_SHADES.length]!,
    ]),
  );
}

const date = (day: string) => new Date(`${day}T12:00:00`);

export const shortDay = (day: string) =>
  date(day).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export const weekday = (day: string) => date(day).toLocaleDateString("en-GB", { weekday: "short" });

export const longDay = (day: string) =>
  date(day).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export function niceMax(value: number): number {
  if (value <= 5) return 5;
  const step = 10 ** Math.floor(Math.log10(value));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * step).find((m) => m >= value) ?? value;
}

export function labelEvery(count: number, width: number, labelPx = 44): number {
  return Math.max(1, Math.ceil(count / Math.max(1, Math.floor(width / labelPx))));
}

// A single tab stop per chart keeps a long history navigable. Arrow keys
// traverse populated points in chronological order, including across weeks.
export function useChartButtons(keys: string[]) {
  const [picked, pick] = useState<string>();
  const active = picked && keys.includes(picked) ? picked : keys.at(-1);
  return (key: string, label: string, action?: () => void) =>
    action
      ? {
          role: "button",
          tabIndex: key === active ? 0 : -1,
          onFocusCapture: () => pick(key),
          "aria-label": label,
          onClick: action,
          onKeyDown: (e: KeyboardEvent) => {
            if (e.metaKey || e.altKey || e.ctrlKey) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              e.stopPropagation();
              action();
              return;
            }
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
            const buttons = e.currentTarget.closest("svg")?.querySelectorAll<SVGElement>('[role="button"]');
            if (!buttons) return;
            const index = keys.indexOf(key);
            const next =
              e.key === "Home"
                ? 0
                : e.key === "End"
                  ? keys.length - 1
                  : index + (e.key === "ArrowLeft" ? -1 : 1);
            e.preventDefault();
            buttons[next]?.focus();
          },
        }
      : {};
}

const positions = new Map<string, number>();
export function useChartPage(key: string) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const frame = requestAnimationFrame(() => {
      el.scrollTop = positions.get(key) ?? 0;
    });
    return () => {
      cancelAnimationFrame(frame);
      positions.set(key, el.scrollTop);
    };
  }, [key]);
  return ref;
}

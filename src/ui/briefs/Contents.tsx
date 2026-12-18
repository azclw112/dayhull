import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { SectionIcon, type IssueKind } from "./Icons.tsx";

const positions = new Map<string, number>();
export function useReadingPosition(key: string) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.scrollTop = positions.get(key) ?? 0;
    return () => {
      positions.set(key, el.scrollTop);
    };
  }, [key]);
  return ref;
}

export type Part = { id: string; title: string; kind: IssueKind };
const scrollMode = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
export function Contents({ parts, page }: { parts: Part[]; page: RefObject<HTMLElement | null> }) {
  const key = parts.map((p) => p.id).join("|");
  const [active, setActive] = useState(parts[0]?.id);
  const locked = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = page.current;
    if (!el) return;
    const nodes = key
      .split("|")
      .map((id) => document.getElementById(id))
      .filter((node): node is HTMLElement => !!node);
    const observe = () => {
      if (locked.current || !nodes.length) return;
      const limit = el.getBoundingClientRect().top + Math.min(180, el.clientHeight * 0.3);
      let first = nodes[0];
      for (const node of nodes) {
        if (node.getBoundingClientRect().top > limit) break;
        first = node;
      }
      if (el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 2) first = nodes.at(-1)!;
      setActive(first.id);
    };
    const release = () => {
      locked.current = false;
    };
    const keyboard = (e: KeyboardEvent) => {
      if (["PageUp", "PageDown", "ArrowUp", "ArrowDown", "Home", "End", " "].includes(e.key)) release();
    };
    el.addEventListener("scroll", observe, { passive: true });
    el.addEventListener("pointerdown", release);
    el.addEventListener("wheel", release, { passive: true });
    el.addEventListener("keydown", keyboard);
    const watcher = new ResizeObserver(observe);
    watcher.observe(el);
    const firstFrame = requestAnimationFrame(observe);
    return () => {
      cancelAnimationFrame(firstFrame);
      clearTimeout(timer.current);
      watcher.disconnect();
      el.removeEventListener("scroll", observe);
      el.removeEventListener("pointerdown", release);
      el.removeEventListener("wheel", release);
      el.removeEventListener("keydown", keyboard);
    };
  }, [key, page]);
  useEffect(() => {
    const chip = ref.current?.querySelector<HTMLElement>(".active"),
      toc = ref.current;
    if (!chip || !toc || toc.scrollWidth <= toc.clientWidth) return;
    const x = chip.offsetLeft - toc.scrollLeft;
    if (x < 12 || x + chip.offsetWidth > toc.clientWidth - 12)
      toc.scrollTo({ left: chip.offsetLeft - 16, behavior: scrollMode() });
  }, [active]);
  function jump(id: string) {
    const node = document.getElementById(id);
    if (!node) return;
    locked.current = true;
    setActive(id);
    page.current?.querySelector(".picked")?.classList.remove("picked");
    clearTimeout(timer.current);
    node.classList.add("picked");
    node.scrollIntoView({ behavior: scrollMode(), block: "start" });
    timer.current = window.setTimeout(() => node.classList.remove("picked"), 1400);
  }
  return (
    <nav className="issue-toc" aria-label="In this issue" ref={ref}>
      <span className="issue-toc-title">In this issue</span>
      {parts.map((p) => (
        <button
          key={p.id}
          className={"issue-toc-item k-" + p.kind + (active === p.id ? " active" : "")}
          aria-current={active === p.id ? "location" : undefined}
          aria-controls={p.id}
          onClick={() => jump(p.id)}
        >
          <span className="issue-icon small">
            <SectionIcon kind={p.kind} size={14} />
          </span>
          <span>{p.title}</span>
        </button>
      ))}
    </nav>
  );
}

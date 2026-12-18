import { useLayoutEffect, useRef, useState, type RefObject } from "react";

// Keep up with media loading and live replies, but never pull a reader back
// down merely because a new message arrived.
export function useLatest(element: RefObject<HTMLElement | null>, sequence: number, own: boolean) {
  const follow = useRef(true);
  const [attached, setAttached] = useState(true);
  const jump = () => {
    follow.current = true;
    setAttached(true);
    const el = element.current;
    if (el) el.scrollTop = el.scrollHeight;
  };
  useLayoutEffect(() => {
    const root = element.current;
    if (!root) return;
    let last = root.scrollTop;
    const update = () => {
      // A deferred image can increase scrollHeight between a programmatic
      // scroll and its event. Only detach for a real move toward older text.
      const next = root.scrollTop;
      const near = root.scrollHeight - root.clientHeight - next < 75;
      if (near || next < last - 1) {
        follow.current = near;
        setAttached(near);
      }
      last = next;
    };
    const end = () => {
      if (follow.current) {
        root.scrollTop = root.scrollHeight;
        last = root.scrollTop;
      }
    };
    if (own) jump();
    end();
    root.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(end);
    observer.observe(root);
    for (const node of Array.from(root.children)) observer.observe(node);
    return () => {
      root.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [sequence, element, own]);
  return { attached, jump };
}

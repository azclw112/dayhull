import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
type Item = {
  id: string;
  label: string;
  icon: ReactNode;
  count: number;
  badge: number;
  current?: "page" | "inside";
  pressed?: boolean;
  title?: string;
  run: () => void;
};
import { namespace } from "./session.ts";
const SIDEBAR_KEY = namespace + "sidebar";
/** The sidebar's widths: dragged between min and max, folded to the rail when dragged below snap. */
const SIDEBAR = { base: 216, min: 184, max: 320, rail: 64, snap: 120, step: 16 } as const;

type SidebarState = { collapsed: boolean; width: number };

export type Sidebar = SidebarState & {
  /** The width it takes now: the rail when collapsed. */
  shown: number;
  dragging: boolean;
  toggle: () => void;
  /** Drag to a width, as the pointer would leave it: below snap it folds to the rail. */
  drag: (width: number) => void;
  setDragging: (dragging: boolean) => void;
};

const clampWidth = (width: number) => Math.round(Math.min(SIDEBAR.max, Math.max(SIDEBAR.min, width)));

function storedSidebar(): SidebarState {
  if (DEMO) return { collapsed: false, width: SIDEBAR.base };
  try {
    const kept = JSON.parse(localStorage.getItem(SIDEBAR_KEY) ?? "null") as Partial<SidebarState> | null;
    return {
      collapsed: kept?.collapsed === true,
      width: typeof kept?.width === "number" ? clampWidth(kept.width) : SIDEBAR.base,
    };
  } catch {
    return { collapsed: false, width: SIDEBAR.base };
  }
}

/** The sidebar's width and whether it's folded to the rail, kept per device; ⌘\ folds and unfolds it. */
export function useSidebar(): Sidebar {
  const [state, setState] = useState(storedSidebar);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    try {
      if (!DEMO) localStorage.setItem(SIDEBAR_KEY, JSON.stringify(state));
    } catch {
      // Private browsing: it stays as set for this visit.
    }
  }, [state]);
  const toggle = useCallback(() => setState((s) => ({ ...s, collapsed: !s.collapsed })), []);
  const drag = useCallback(
    (width: number) =>
      setState((s) =>
        width < SIDEBAR.snap ? { ...s, collapsed: true } : { collapsed: false, width: clampWidth(width) },
      ),
    [],
  );
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key === "\\") {
        e.preventDefault();
        toggle();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [toggle]);
  return {
    ...state,
    shown: state.collapsed ? SIDEBAR.rail : state.width,
    dragging,
    toggle,
    drag,
    setDragging,
  };
}

/** The sidebar's edge: drag it wider or narrower, past the narrowest to fold it; double-click or Enter folds and unfolds it. */
export function ResizeHandle({ sidebar }: { sidebar: Sidebar }) {
  const start = useRef<{ x: number; width: number } | null>(null);
  const { drag, setDragging, toggle, collapsed, width, shown } = sidebar;
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, width: shown };
    setDragging(true);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (start.current) drag(start.current.width + e.clientX - start.current.x);
  };
  const up = () => {
    start.current = null;
    setDragging(false);
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    switch (e.key) {
      case "ArrowLeft":
        drag(collapsed ? SIDEBAR.rail : width - SIDEBAR.step < SIDEBAR.min ? 0 : width - SIDEBAR.step);
        break;
      case "ArrowRight":
        drag(collapsed ? width : width + SIDEBAR.step);
        break;
      case "Enter":
        toggle();
        break;
      default:
        return;
    }
    e.preventDefault();
  };
  return (
    <div
      className="nav-resize"
      role="separator"
      aria-orientation="vertical"
      aria-label="Sidebar width"
      tabIndex={0}
      aria-valuemin={SIDEBAR.rail}
      aria-valuemax={SIDEBAR.max}
      aria-valuenow={shown}
      title="Drag to resize · double-click to fold"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={toggle}
      onKeyDown={key}
    />
  );
}

export function NavItem({ item }: { item: Item }) {
  const said = [
    item.label,
    item.count > 0 ? String(item.count) : "",
    item.badge > 0 ? `${item.badge} new` : "",
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <button
      className={`nav-item nav-${item.id}`}
      onClick={item.run}
      title={item.title ?? item.label}
      aria-label={said}
      aria-current={item.current === "page" ? "page" : item.current === "inside" ? "true" : undefined}
      aria-pressed={item.pressed}
    >
      <span className="nav-icon" aria-hidden>
        {item.icon}
        {item.badge > 0 ? (
          <span className="nav-badge">{item.badge}</span>
        ) : (
          item.count > 0 && <span className="nav-badge quiet">{item.count}</span>
        )}
      </span>
      <span className="nav-label" aria-hidden>
        {item.label}
      </span>
      {item.count > 0 && (
        <span className="nav-count" aria-hidden>
          {item.count}
        </span>
      )}
    </button>
  );
}

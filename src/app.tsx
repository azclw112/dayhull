import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import { latest, status, type Card, type State, type Human } from "./core.ts";
import { later, slips } from "./engine/index.ts";
import {
  names,
  ref,
  useBoardSetting,
  when,
  type Board,
  type Run,
  type Page,
  type Sheet,
  type Timer,
  type Toast,
} from "./ui/common.tsx";
import { useData } from "./ui/data.ts";
import { Library } from "./ui/Library.tsx";
import { Home } from "./ui/Home.tsx";
import { unread, PageView } from "./ui/Pages.tsx";
import { Detail } from "./ui/Detail.tsx";
import { Sheets } from "./ui/Sheets.tsx";
import { useSidebar, NavItem, ResizeHandle } from "./ui/sidebar.tsx";
import {
  TodayIcon,
  LibraryIcon,
  LaterIcon,
  TeamIcon,
  ReviewIcon,
  BellIcon,
  SettingsIcon,
  SidebarIcon,
  ComposeIcon,
  CloseIcon,
} from "./ui/icons.tsx";
import "./app.css";

type Route = { page: Page; date?: string; id?: number; run?: Run; seed?: string };
function readRoute(): Route {
  const [, page, id] = location.hash.split("/");
  if (page === "library") return { page, date: id };
  if (page === "card" && Number.isSafeInteger(Number(id)))
    return { page: history.state?.page || "today", id: Number(id), run: history.state?.run };
  return { page: Object.hasOwn(names, page) ? (page as Page) : "today" };
}
function App() {
  const data = useData();
  if (!data.s)
    return (
      <main className="page-loading" role="status">
        {data.offline ? "Reconnecting to your local DayHull server…" : "Opening DayHull…"}
      </main>
    );
  return <Shell data={data} s={data.s} />;
}
function Shell({ data, s }: { data: ReturnType<typeof useData>; s: State }) {
  const { busy, offline, submit, error, warn, now, updated } = data;
  const [route, setRoute] = useState<Route>(readRoute);
  const { page, run } = route;
  const c = s.cards.find((c) => c.id === route.id);
  const [sheet, show] = useState<Sheet | null>(null),
    [notice, toast] = useState<Toast | null>(null);
  const [timer, updateTimer] = useState<Timer | null>(null);
  function setTimer(next: Timer | null) {
    if (timer && !next) {
      const items = s.cards.filter(
        (x) =>
          x.id !== timer.id &&
          status(x) === "waiting" &&
          !x.seenAt &&
          x.place !== "later" &&
          (x.landing?.at ?? latest(x).askedAt) >= timer.start,
      );
      if (items.length)
        toast({
          text: "While you focused · " + items.length + " new",
          label: "Go through them",
          action: () => open(items[0], items, "While you focused"),
        });
      else toast({ text: "Focus block ended." });
    }
    updateTimer(next);
  }

  const [seenBriefs, see] = useBoardSetting<string[]>("briefs", []);
  useEffect(() => {
    if (route.date && !seenBriefs.includes(route.date) && s.briefs?.some((x) => x.date === route.date))
      see([...seenBriefs, route.date]);
  }, [route.date, s.briefs]);
  const [layout, changeLayout] = useBoardSetting<"lanes" | "focus">("layout", "lanes");
  const [dismissed, dismiss] = useBoardSetting<string[]>("dismissed", []);
  const sidebar = useSidebar();
  const held = s.cards.filter((c) => ["queued", "received"].includes(status(c)));
  const alerts = slips(s, now).filter((a) => !dismissed.includes(a.key));
  const messages = unread(s);
  const index = run && c ? run.ids.indexOf(c.id) : -1;
  const lastFocus = useRef<HTMLElement | null>(null);
  function navigate(next: Route, replace = false) {
    const hash = "#/" + (next.id ? "card/" + next.id : next.page + (next.date ? "/" + next.date : ""));
    const h = { page: next.page, run: next.run };
    if (replace || location.hash === hash) history.replaceState(h, "", hash);
    else history.pushState(h, "", hash);
    setRoute(next);
    show(null);
  }
  function go(to: Page, date?: string) {
    navigate({ page: to, date }, !!route.id);
  }
  function back() {
    if (history.state?.run) history.back();
    else go(page);
  }
  const open: Board["open"] = (card, cards, label, seed) => {
    if (!route.id && document.activeElement instanceof HTMLElement)
      lastFocus.current = document.activeElement;
    navigate(
      {
        page,
        id: card.id,
        run: { label: label || names[page], ids: (cards || [card]).map((c) => c.id) },
        seed,
      },
      !!route.id,
    );
  };
  function step(i: number) {
    const id = run?.ids[i];
    if (id && s.cards.some((c) => c.id === id)) navigate({ page, id, run }, true);
  }
  useEffect(() => {
    const change = () => {
      setRoute(readRoute());
      show(null);
    };
    addEventListener("popstate", change);
    addEventListener("hashchange", change);
    return () => {
      removeEventListener("popstate", change);
      removeEventListener("hashchange", change);
    };
  }, []);
  useEffect(() => {
    if (c && !c.seenAt && status(c) !== "dropped") void submit({ op: "seen", ...ref(c), seen: true });
    if (c) document.querySelector<HTMLElement>(".card-title")?.focus({ preventScroll: true });
    else if (lastFocus.current) {
      lastFocus.current.focus({ preventScroll: true });
      lastFocus.current = null;
    }
  }, [c?.id, c && latest(c).revision, c && latest(c).finishedAt]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => toast(null), notice.action ? 7200 : 4200);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!timer) return;
    const card = s.cards.find((card) => card.id === timer.id);
    if (
      !card ||
      status(card) !== "waiting" ||
      ref(card).revision !== timer.revision ||
      card.place === "later"
    ) {
      setTimer(null);
      return;
    }
    if (!timer.pausedAt && timer.end <= now) {
      setTimer(null);
    }
  }, [timer, now, s]);
  function view(card: Card, text: string) {
    toast({ text, label: "View", action: () => open(card) });
  }
  // Follow one handoff without interrupting the next decision or a timed block.
  const prior = useRef(s);
  useEffect(() => {
    const previous = prior.current;
    prior.current = s;
    if (previous === s || timer || sheet || notice?.label === "Undo") return;
    const arrivals = s.cards.filter((x) => {
      const before = previous.cards.find((y) => y.id === x.id);
      if (!before || x.seenAt || c?.id === x.id) return false;
      return (
        latest(x).revision > latest(before).revision ||
        (status(x) === "finished" && status(before) !== "finished")
      );
    });
    if (arrivals.length > 1) {
      toast({
        text: arrivals.length + " updates from your team.",
        label: "Inbox",
        action: () => go("inbox"),
      });
      return;
    }
    const arrived = arrivals[0];
    if (arrived) {
      view(
        arrived,
        arrived.owner + (status(arrived) === "finished" ? " reported a result." : " needs you again."),
      );
      return;
    }
    if (notice?.label === "View" && notice.text.startsWith("Handed back to ")) {
      const pickup = s.cards.find(
        (x) =>
          status(x) === "received" &&
          previous.cards.some((y) => y.id === x.id && status(y) === "queued") &&
          notice.text.startsWith("Handed back to " + x.owner + "."),
      );
      if (pickup) view(pickup, pickup.owner + " picked up your answer.");
    }
  }, [s]);

  async function answer(card: Card, response: Extract<Human, { op: "answer" }>["answer"]) {
    const next = await submit({ op: "answer", ...ref(card), answer: response });
    if (!next) return false;
    const fresh = next.cards.find((x) => x.id === card.id)!;
    const nextIndex = run?.ids.findIndex(
      (id, i) =>
        i > index &&
        next.cards.some(
          (x) => x.id === id && status(x) === "waiting" && (x.place !== "later" || page === "later"),
        ),
    );
    // Keep a deliberate run in its original order, even while the planner moves other rows.
    if (
      nextIndex != null &&
      nextIndex >= 0 &&
      !timer &&
      (!DEMO ||
        run?.label === "Quick decisions" ||
        run?.label === "New decisions" ||
        run?.label === "Undecided")
    )
      step(nextIndex);
    else back();
    view(fresh, "Handed back to " + card.owner + ". Waiting for pickup.");
    return true;
  }
  function changed(card: Card, text: string, undo: () => Promise<unknown>) {
    if (c?.id === card.id) back();
    show(null);
    toast({ text, action: () => void undo(), label: "Undo" });
  }
  async function putBack(card: Card) {
    const original = ref(card);
    if (card.snooze && card.snooze.until > Date.now())
      return submit({ op: "postpone", ...original, ...card.snooze });
    if (!(await submit({ op: "place", ...original, place: card.place }))) return;
    if (card.pin != null) await submit({ op: "pin", ...original, position: card.pin });
    if (!card.seenAt) await submit({ op: "seen", ...original, seen: false });
  }
  const b: Board = {
    s,
    now,
    busy,
    submit,
    alerts,
    dismiss: (key) => dismiss([...dismissed.slice(-99), key]),
    go,
    open,
    show,
    toast,
    timer,
    setTimer,
    seenBriefs,
    async read(cards) {
      for (let i = 0; i < cards.length; i += 500)
        if (!(await submit({ op: "read", items: cards.slice(i, i + 500).map(ref) }))) return;
      toast({ text: "Marked " + cards.length + " as read." });
    },
    async move(card, place) {
      if (await submit({ op: "place", ...ref(card), place }))
        changed(
          card,
          "Moved to " + { today: "Today", first: "First", queue: "New", later: "Later" }[place] + ".",
          () => putBack(card),
        );
    },
    async postpone(card, until, exact) {
      if (await submit({ op: "postpone", until, exact, ...ref(card) }))
        changed(card, "Back " + when(until) + ".", () => putBack(card));
    },
    async pin(card, position) {
      if (await submit({ op: "pin", ...ref(card), position }))
        toast({
          text: position == null ? "Unpinned." : "Pinned in Focus.",
          label: "Undo",
          action: () => void submit({ op: "pin", ...ref(card), position: card.pin ?? null }),
        });
    },
    async drop(card) {
      if (await submit({ op: "drop", ...ref(card) }))
        changed(card, "Dropped. Find this card in Review.", () => submit({ op: "restore", ...ref(card) }));
    },
  };
  function activateNotice() {
    const action = notice?.action;
    toast(null);
    action?.();
  }
  function newTask() {
    show(s.goal && !s.goalStale ? "task" : "goal");
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (e.defaultPrevented || sheet || document.querySelector(".quick-menu")) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        newTask();
        return;
      }
      if (
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        (e.target as Element)?.closest?.("input,textarea,select,[contenteditable]")
      )
        return;
      if (e.key === "?") show("help");
      if (e.key === "z" && notice?.label === "Undo") activateNotice();
      if (!c) return;
      if (e.key === "Escape") back();
      if (e.key === "n" || e.key === "ArrowRight") step(index + 1);
      if (e.key === "p" || e.key === "ArrowLeft") step(index - 1);
    }
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  });
  const nav = (id: Page, icon: React.ReactNode, count = 0, badge = 0) => (
    <NavItem
      item={{
        id,
        label: names[id],
        icon,
        count,
        badge,
        current: page === id ? (route.id ? "inside" : "page") : undefined,
        run: () => go(id),
      }}
    />
  );
  const mark = sidebar.collapsed ? "mark" : "dayhull";
  const waiting = s.cards.filter((c) => status(c) === "waiting" && c.place !== "later").length;
  return (
    <div
      className={"frame" + (route.id ? " detail" : "") + (sidebar.dragging ? " resizing" : "")}
      style={{ "--sidebar-w": sidebar.shown + "px" } as CSSProperties}
    >
      <nav className={"nav" + (sidebar.collapsed ? " collapsed" : "")} aria-label="Workspace">
        <div className="nav-top">
          <button className="nav-brand" aria-label="DayHull home" onClick={() => go("today")}>
            <picture>
              <source media="(prefers-color-scheme: dark)" srcSet={BRAND[mark + "-white"]} />
              <img src={BRAND[mark + "-black"]} alt="DayHull" />
            </picture>
          </button>
          <button
            className="nav-toggle"
            onClick={sidebar.toggle}
            aria-label={sidebar.collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title="Toggle sidebar"
          >
            <SidebarIcon size={17} />
          </button>
        </div>
        <button className="nav-item nav-compose" onClick={newTask} aria-label="New task" title="New task">
          <span className="nav-icon nav-compose-mark">
            <ComposeIcon size={18} />
          </span>
          <span className="nav-label">New task</span>
          <kbd className="nav-keys">⌘ K</kbd>
        </button>
        {nav("today", <TodayIcon size={18} />, waiting, alerts.length)}
        {nav("later", <LaterIcon size={18} />, later(s, now).flatMap((g) => g.cards).length)}
        {nav("team", <TeamIcon size={18} />, held.length)}
        {nav("library", <LibraryIcon size={18} />)}
        {nav("review", <ReviewIcon size={18} />)}
        <NavItem
          item={{
            id: "settings",
            label: "Settings",
            icon: <SettingsIcon size={18} />,
            count: 0,
            badge: 0,
            run: () => show("settings"),
          }}
        />
        <ResizeHandle sidebar={sidebar} />
      </nav>
      <div className="frame-main">
        <header className="topbar">
          <div className="topbar-lead">
            {route.id ? (
              <div className="detail-top titled">
                <button className="back" onClick={back}>
                  <span className="back-chev">‹</span> {names[page]}
                </button>
                <div className="detail-top-title">
                  <span className="detail-top-id">#{route.id}</span>
                  {c && latest(c).ask.title}
                </div>
                {run && run.ids.length > 1 && (
                  <div className="card-flow">
                    <button
                      title="Previous"
                      aria-label="Previous card"
                      disabled={index <= 0}
                      onClick={() => step(index - 1)}
                    >
                      ‹
                    </button>
                    <span>
                      {index + 1} of {run.ids.length}
                    </span>
                    <button
                      aria-label="Next card"
                      title="Next"
                      disabled={index === run.ids.length - 1}
                      onClick={() => step(index + 1)}
                    >
                      ›
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <h2 className="topbar-title">{names[page]}</h2>
            )}
          </div>
          <div className="topbar-tools">
            {updated && (
              <button className="topbar-working" onClick={() => location.reload()}>
                Update ready · Reload
              </button>
            )}
            {DEMO && !route.id && (
              <a
                className="demo-link"
                href="https://github.com/azclw112/dayhull"
                target="_blank"
                rel="noopener noreferrer"
              >
                Get DayHull ↗
              </a>
            )}
            {DEMO && !route.id && (
              <button
                className="topbar-working reset"
                title="Start the demo again"
                onClick={() => {
                  go("today");
                  location.reload();
                }}
              >
                Demo · Reset
              </button>
            )}
            {!route.id && held.length > 0 && (
              <button className="topbar-working working" onClick={() => go("team")}>
                {held.length} with team
              </button>
            )}
            <button
              className="topbar-btn"
              aria-label={"Inbox, " + messages.length + " unread"}
              title="Inbox"
              aria-pressed={page === "inbox"}
              onClick={() => go("inbox")}
            >
              <BellIcon size={19} />
              {!!messages.length && <span className="topbar-badge">{messages.length}</span>}
            </button>
            <button
              className="topbar-btn mobile-settings"
              aria-label="Settings"
              onClick={() => show("settings")}
            >
              <SettingsIcon size={18} />
            </button>
          </div>
        </header>
        {offline && (
          <div className="connection" role="status">
            Reconnecting to your local server. Changes will need a connection.
          </div>
        )}
        {error && !sheet && (
          <button className="connection" role="alert" onClick={() => warn("")}>
            {error} ×
          </button>
        )}
        <div className="frame-body">
          <div className="home-stage" hidden={!!route.id || page !== "today"}>
            <Home b={b} visible={!route.id && page === "today"} layout={layout} changeLayout={changeLayout} />
          </div>
          {route.id ? (
            c ? (
              <Detail
                key={c.id + "-" + latest(c).revision}
                b={b}
                c={c}
                seed={route.seed}
                answer={(a) => answer(c, a)}
              />
            ) : (
              <p className="card-empty">This card isn’t on your board.</p>
            )
          ) : page === "library" ? (
            <Library b={b} date={route.date} key={route.date || "index"} />
          ) : page !== "today" ? (
            <PageView b={b} page={page} key={page} />
          ) : null}
        </div>
      </div>
      {sheet && (
        <Sheets sheet={sheet} b={b} key={typeof sheet === "string" ? sheet : sheet.type} error={error} />
      )}
      {notice && !sheet && (
        <aside role="status" className="notice">
          <span>{notice.text}</span>
          {notice.action && <button onClick={activateNotice}>{notice.label}</button>}
          <button aria-label="Dismiss" onClick={() => toast(null)}>
            <CloseIcon />
          </button>
        </aside>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

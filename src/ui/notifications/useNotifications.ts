import { createContext, useContext, useEffect, useRef, useState } from "react";
import { deliveries, inboxOf, localRead, notifyBatch, threadKey, type Arrival } from "../../notifications.ts";
import { ref, type Board } from "../common.tsx";
import {
  chime,
  claim,
  desktopState,
  ids,
  keys,
  preferences,
  save,
  systemNotice,
  unlockSound,
  type Preferences,
} from "./browser.ts";

type View = { cardId?: number; chatId?: number; paused?: boolean; offline?: boolean };
const active = () => !document.hidden && document.hasFocus();
export function useNotifications(b: Board, view: View = {}) {
  const [prefs, setPrefs] = useState(preferences);
  const [readKeys, remember] = useState(() => ids(keys.read));
  const [banners, show] = useState<Arrival[][]>([]);
  const [desktopError, report] = useState(false);
  const [foreground, front] = useState(active);
  const known = useRef(new Set<string>());
  const initial = useRef(true);
  const native = useRef(new Map<Notification, Arrival[]>());
  const scheduled = useRef(new Set<ReturnType<typeof setTimeout>>());
  const previousTitle = useRef(document.title);
  const rows = inboxOf(b.s, b.now, {
    alerts: b.alerts,
    timer: b.timer,
    read: new Set(readKeys),
    seenBriefs: b.seenBriefs,
  });
  const unread = rows.fresh.length;

  function configure(change: Partial<Preferences>) {
    const value = { ...prefs, ...change };
    save(keys.prefs, value);
    setPrefs(value);
    if (change.desktop !== undefined) report(false);
  }

  useEffect(() => {
    const refresh = () => front(active());
    const sync = (e: StorageEvent) => {
      if (e.key === keys.prefs) setPrefs(preferences());
      if (e.key === keys.read) remember(ids(keys.read));
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("blur", refresh);
    if (!DEMO) window.addEventListener("storage", sync);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("blur", refresh);
      window.removeEventListener("storage", sync);
      for (const n of native.current.keys()) n.close();
    };
  }, []);
  useEffect(() => {
    document.title = (unread ? "(" + unread + ") " : "") + previousTitle.current;
    return () => {
      document.title = previousTitle.current;
    };
  }, [unread]);
  useEffect(() => {
    if (!prefs.sound) return;
    window.addEventListener("pointerdown", unlockSound, { once: true });
    window.addEventListener("keydown", unlockSound, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlockSound);
      window.removeEventListener("keydown", unlockSound);
    };
  }, [prefs.sound]);
  useEffect(() => {
    if (!prefs.banners) show([]);
    if (!prefs.desktop || !prefs.previews || foreground) {
      for (const n of native.current.keys()) n.close();
      native.current.clear();
    }
  }, [prefs.banners, prefs.desktop, prefs.previews, foreground]);

  function markLocal(items: Arrival[]) {
    const keysToAdd = items.filter(localRead).map((x) => x.key);
    if (!keysToAdd.length) return;
    const updated = [...new Set([...readKeys, ...ids(keys.read), ...keysToAdd])].slice(-1500);
    save(keys.read, updated);
    remember(updated);
  }
  async function mark(items: Arrival[]) {
    markLocal(items);
    const cards = items.flatMap((e) => (e.card && !localRead(e) ? [ref(e.card)] : []));
    for (let i = 0; i < cards.length; i += 500)
      if (!(await b.submit({ op: "read", items: cards.slice(i, i + 500) }))) return;
    for (const e of items)
      if (e.chatId && !localRead(e)) {
        const through = b.s.chats?.find((c) => c.id === e.chatId)?.messages.at(-1)?.id;
        if (through) await b.submit({ op: "chatSeen", chatId: e.chatId, seen: true, through });
      }
  }
  function open(items: Arrival[]) {
    const e = items[0];
    if (items.length !== 1) {
      b.panel("inbox");
      return;
    }
    markLocal(items);
    if (e.card) {
      const card = b.s.cards.find((c) => c.id === e.card?.id);
      if (!card) return;
      b.panel(null);
      b.open(card);
    } else if (e.chatId) b.panel({ chatId: e.chatId });
    else if (e.briefDate) {
      b.panel(null);
      b.go("library", e.briefDate);
    }
  }
  const inView = (e: Arrival) =>
    foreground &&
    !view.paused &&
    ((!!view.cardId && e.card?.id === view.cardId) || (!!view.chatId && e.chatId === view.chatId));
  const newKeys = rows.fresh.map((e) => e.key).join(",");
  useEffect(() => {
    const visible = rows.fresh.filter((e) => inView(e) && (e.kind === "pickup" || e.kind === "progress"));
    if (visible.length) markLocal(visible);
  }, [newKeys, view.cardId, view.chatId, foreground, view.paused]);

  // Delayed deliveries and clicks must use the current route and read state.
  const current = useRef({ rows, view, prefs, open, inView });
  current.current = { rows, view, prefs, open, inView };
  useEffect(() => {
    const timers = scheduled.current;
    return () => {
      for (const t of timers) clearTimeout(t);
    };
  }, []);
  useEffect(() => {
    if (view.offline || view.paused) return;
    const startup = initial.current;
    const batch = notifyBatch(rows, known.current, startup, b.now);
    initial.current = false;
    if (!batch.length) return;
    const pending = new Set(batch.map((e) => e.key));
    // A card can move to Side quests while a hidden tab or another tab has
    // priority. Check again inside the lock. Held items get another chance.
    const eligible = () => {
      const latest = current.current;
      if (latest.view.offline || latest.view.paused) {
        for (const key of pending) known.current.delete(key);
        return [];
      }
      for (const item of [...latest.rows.held, ...latest.rows.evening])
        if (pending.has(item.key)) known.current.delete(item.key);
      return latest.rows.fresh.filter(
        (e) => pending.has(e.key) && (!latest.inView(e) || e.kind === "failure" || e.kind === "deadline"),
      );
    };
    const deliver = () => {
      claim(eligible, startup, (items) => {
        const { prefs } = current.current;
        const { audible, muted } = deliveries(items, prefs.quiet, Date.now());
        if (prefs.sound && audible.length) chime(audible[0][0].kind);
        function banner(group: Arrival[]) {
          if (!current.current.prefs.banners) return;
          const visible = new Set(current.current.rows.fresh.map((e) => e.key));
          group = group.filter((e) => visible.has(e.key));
          if (!group.length) return;
          const replaced = new Set(group.map(threadKey));
          show((old) =>
            [group, ...old.filter((xs) => !xs.some((x) => replaced.has(threadKey(x))))].slice(0, 8),
          );
        }
        for (const group of muted.reverse()) banner(group);
        for (const group of audible.reverse()) {
          if (active() || !prefs.desktop || desktopState() !== "granted") {
            banner(group);
            continue;
          }
          const notification = systemNotice(
            group,
            prefs.previews,
            () => current.current.open(group),
            () => {
              report(true);
              banner(group);
            },
          );
          if (notification) {
            native.current.set(notification, group);
            notification.onclose = () => native.current.delete(notification);
          }
        }
      });
    };
    if (active()) deliver();
    else {
      const t = setTimeout(() => {
        scheduled.current.delete(t);
        deliver();
      }, 2000);
      scheduled.current.add(t);
    }
  }, [newKeys, b.s.version, view.offline, view.paused]);

  // Once read or superseded, a banner cannot launch an outdated reply.
  const visible = new Set(rows.fresh.map((e) => e.key));
  useEffect(() => {
    for (const [notification, group] of native.current) {
      if (group.every((e) => visible.has(e.key))) continue;
      notification.close();
      native.current.delete(notification);
    }
    show((old) =>
      old.some((items) => items.some((e) => !visible.has(e.key)))
        ? old.map((items) => items.filter((e) => visible.has(e.key))).filter((items) => items.length)
        : old,
    );
  }, [newKeys]);

  const dismiss = (group: Arrival[]) => show((old) => old.filter((items) => items !== group));
  return {
    b,
    rows,
    unread,
    banners,
    dismiss,
    clear: () => show([]),
    prefs,
    configure,
    mark,
    open,
    desktopError,
    paused: view.paused,
  };
}

type Center = ReturnType<typeof useNotifications>;
export const CenterContext = createContext<Center | null>(null);
export function useCenter() {
  const center = useContext(CenterContext);
  if (!center) throw Error("Mount the notifications provider first.");
  return center;
}

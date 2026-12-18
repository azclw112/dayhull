import { claimArrivals, systemCopy, threadKey, type Arrival } from "../../notifications.ts";

import { namespace } from "../session.ts";
export const defaults = { banners: true, sound: false, desktop: false, previews: false, quiet: false };
export type Preferences = typeof defaults;
export const keys = {
  prefs: namespace + "notify.prefs",
  read: namespace + "notify.read",
  sent: namespace + "notify.shown",
};
function load(key: string): unknown {
  if (DEMO) return;
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return;
  }
}
export function save(key: string, value: unknown) {
  if (DEMO) return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Storage can be disabled. */
  }
}
export function preferences(): Preferences {
  const raw = load(keys.prefs),
    prefs = { ...defaults };
  if (raw && typeof raw === "object") {
    for (const k of Object.keys(defaults) as (keyof Preferences)[]) {
      const value = (raw as Partial<Preferences>)[k];
      if (typeof value === "boolean") prefs[k] = value;
    }
  }
  return prefs;
}
export function ids(key: string): string[] {
  const raw = load(key);
  return Array.isArray(raw) ? raw.filter((x) => typeof x === "string") : [];
}

// Store only opaque occurrence identifiers. A focused tab has first chance
// to claim a batch before a background tab considers a system notification.
let localClaims: string[] = [];
export function claim(current: () => Arrival[], startup: boolean, show: (batch: Arrival[]) => void) {
  const run = () => {
    const sent = new Set([...localClaims, ...ids(keys.sent)]);
    const batch = claimArrivals(current(), sent, startup);
    if (!batch.length) return;
    localClaims = [...sent].slice(-1500);
    save(keys.sent, localClaims);
    show(batch);
  };
  if (!DEMO && navigator.locks) void navigator.locks.request(keys.sent, run).catch(() => {});
  else run();
}

export function desktopState() {
  if (
    DEMO ||
    !window.isSecureContext ||
    typeof Notification === "undefined" ||
    !Notification.requestPermission
  )
    return "unavailable";
  return Notification.permission;
}

// Called directly by the settings button. Never request permission on load.
export async function enableDesktop() {
  if (desktopState() === "default") await Notification.requestPermission();
  return desktopState();
}

export function systemNotice(batch: Arrival[], previews: boolean, open: () => void, failed: () => void) {
  if (desktopState() !== "granted") return;
  try {
    const { title, body } = systemCopy(batch, previews);
    const n = new Notification(title, {
      body,
      tag: namespace + (batch.length === 1 ? threadKey(batch[0]) : "summary"),
      silent: true,
    });
    n.onclick = () => {
      n.close();
      window.focus();
      open();
    };
    n.onerror = failed;
    return n;
  } catch {
    failed();
    return;
  }
}

let context: AudioContext | undefined;
export function unlockSound() {
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume().catch(() => {});
  } catch {
    /* Web Audio is optional. */
  }
}
export function chime(kind: Arrival["kind"]) {
  const ctx = context;
  if (!ctx || ctx.state === "closed") return;
  const notes =
    kind === "ask" || kind === "return" || kind === "deadline" || kind === "failure"
      ? [1046.5, 1568]
      : kind === "result"
        ? [784]
        : [1318.5];
  notes.forEach((frequency, i) => {
    const start = ctx.currentTime + 0.03 + i * 0.2;
    for (const [ratio, peak, decay] of [
      [1, 0.085, 1.8],
      [2.76, 0.025, 0.9],
      [5.4, 0.009, 0.4],
    ]) {
      const oscillator = ctx.createOscillator(),
        gain = ctx.createGain();
      oscillator.frequency.value = frequency * ratio;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + decay);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start(start);
      oscillator.stop(start + decay + 0.05);
    }
  });
}

import { useEffect, useRef, useState } from "react";
import { act, type State, type Human } from "../core.ts";
import { demo, demoRank, simulate } from "../demo.ts";

const requestHeaders = { "X-DayHull": "1", "Content-Type": "application/json" };

export function useData() {
  const [s, set] = useState<State | null>(() => (DEMO ? demo() : null));
  const [now, time] = useState(Date.now);
  const [error, warn] = useState(""),
    [offline, down] = useState(false),
    [busy, lock] = useState(false),
    [updated, flag] = useState(false);
  const current = useRef(s),
    sequence = useRef(0),
    queue = useRef(Promise.resolve());
  function accept(next: State) {
    current.current = next;
    set(next);
  }
  useEffect(() => {
    let stopped = false,
      etag = "",
      reading = false;
    const build = document.querySelector<HTMLScriptElement>("script[data-build]")?.dataset.build;
    async function refresh() {
      if (reading || stopped || document.hidden) return;
      if (DEMO) {
        const state = current.current!,
          next = structuredClone(state);
        simulate(next, Date.now());
        if (next.version !== state.version) accept(next);
        return;
      }
      const start = sequence.current;
      reading = true;
      try {
        const res = await fetch("/board", {
          headers: { ...requestHeaders, ...(etag ? { "If-None-Match": etag } : {}) },
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok && res.status !== 304) throw Error();
        if (build && res.headers.get("x-dayhull-build") !== build) flag(true);
        const data = res.status === 304 ? null : ((await res.json()) as State);
        if (stopped || start !== sequence.current) return;
        if (data) {
          etag = res.headers.get("etag") || "";
          accept(data);
        }
        down(false);
      } catch {
        if (!stopped) down(true);
      } finally {
        reading = false;
      }
    }
    refresh();
    const interval = setInterval(refresh, DEMO ? 500 : 1600),
      clock = setInterval(() => time(Date.now()), 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      stopped = true;
      clearInterval(interval);
      clearInterval(clock);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  function submit(command: Human) {
    const send = async () => {
      sequence.current++;
      lock(true);
      warn("");
      try {
        if (DEMO) {
          const next = structuredClone(current.current!);
          act(next, command);
          if (command.op === "goal") demoRank(next);
          accept(next);
          return next;
        }
        const res = await fetch("/board", {
          method: "POST",
          headers: requestHeaders,
          body: JSON.stringify(command),
          signal: AbortSignal.timeout(12000),
        });
        if (!res.ok) {
          warn("Could not save. Check the current card and try again.");
          return;
        }
        const next = (await res.json()) as State;
        accept(next);
        down(false);
        return next;
      } catch {
        warn("Could not confirm the change. Check the board before retrying.");
      } finally {
        sequence.current++;
        lock(false);
      }
    };
    const result = queue.current.then(send);
    queue.current = result.then(() => {});
    return result;
  }
  return { s, submit, error, warn, offline, busy, now, updated };
}

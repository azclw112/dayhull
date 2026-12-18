import { useState } from "react";
import { createPortal } from "react-dom";
import { clock, Modal, type Board } from "../common.tsx";
import { briefGaps, dayEnd, dayStart, localTime, openings, type Window } from "./plan.ts";

export type WindowControls = { windows?: Window[]; setWindows: (windows?: Window[]) => void };
const hhmm = (at: number) =>
  new Date(at - new Date(at).getTimezoneOffset() * 60000).toISOString().slice(11, 16);
export const range = (w: Window) => clock(w.start) + "–" + clock(w.end);
export function Windows({ b, windows, setWindows, close }: WindowControls & { b: Board; close: () => void }) {
  const [day] = useState(dayStart(b.now));
  const [slots, update] = useState(() =>
    (windows ?? []).map((w) => ({ start: hhmm(w.start), end: hhmm(w.end) })),
  );
  const [error, warn] = useState("");
  const gaps = briefGaps(b.s, b.now).filter(
    (w) => !slots.some((s) => s.start === w.start && s.end === w.end),
  );
  const add = () => {
    const last = localTime(b.now, slots.at(-1)?.end ?? "");
    const start = last && last + 60000 < dayEnd(b.now) ? Math.max(b.now, last) : b.now;
    update([
      ...slots,
      { start: hhmm(start), end: hhmm(Math.min(dayEnd(b.now) - 60000, start + 45 * 60000)) },
    ]);
  };
  function save() {
    if (day !== dayStart(b.now)) return warn("It’s a new day. Reopen this form for today.");
    const times = slots.map(({ start, end }) => ({
      start: localTime(b.now, start),
      end: localTime(b.now, end),
    }));
    if (times.some((w) => !(w.start < w.end))) return warn("Each end time must be later on the same day.");
    if (!openings(times, b.now).length) return warn("Include at least one opening that hasn’t ended yet.");
    setWindows(openings(times, day));
    close();
  }
  return createPortal(
    <Modal title="Today’s openings" close={close}>
      <form
        className="today-file"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <p>
          Enter the times you’re free today. Focus fits each decision into one uninterrupted opening. No
          calendar access is needed.
        </p>
        {gaps.length > 0 && slots.length < 10 && (
          <>
            <p>Possible gaps in today’s saved brief. Check each time before adding it.</p>
            <div className="scope-streams">
              {gaps.map((g) => (
                <button
                  type="button"
                  className="scope-btn"
                  key={g.start}
                  onClick={() => update([...slots, g])}
                >
                  + {g.start}–{g.end}
                </button>
              ))}
            </div>
          </>
        )}
        {slots.map((w, i) => (
          <div className="opening-input" key={i}>
            {(["start", "end"] as const).map((field) => (
              <label key={field}>
                {field === "start" ? "From" : "Until"}
                <input
                  type="time"
                  required
                  value={w[field]}
                  onChange={(e) =>
                    update(slots.map((slot, j) => (j === i ? { ...slot, [field]: e.target.value } : slot)))
                  }
                />
              </label>
            ))}
            <button
              className="btn small plain"
              type="button"
              aria-label={"Remove opening " + (i + 1)}
              onClick={() => update(slots.filter((_, j) => i !== j))}
            >
              Remove
            </button>
          </div>
        ))}
        {slots.length < 10 && (
          <button type="button" className="btn small secondary" onClick={add}>
            + Add opening
          </button>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="buttons">
          <button className="btn primary" disabled={!slots.length}>
            Use openings
          </button>
          {windows && (
            <button
              type="button"
              className="btn plain"
              onClick={() => {
                setWindows();
                close();
              }}
            >
              Use a minute budget
            </button>
          )}
        </div>
      </form>
    </Modal>,
    document.body,
  );
}

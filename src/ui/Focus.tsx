import { useState } from "react";
import { latest, status, type Card } from "../core.ts";
import { facts, focus } from "../engine/index.ts";
import { estimate, ref, stateLabel, tomorrow, type Board } from "./common.tsx";
import { Row, dropZone } from "./Rows.tsx";
import { Fold } from "./Lanes.tsx";

export function TimerBar({ b, held }: { b: Board; held: Card[] }) {
  const t = b.timer;
  if (!t) return null;
  const paused = t.pausedAt != null;
  const left = Math.max(0, Math.ceil((t.end - (t.pausedAt ?? b.now)) / 1000));
  const title = b.s.cards.find((c) => c.id === t.id);
  return (
    <section className={"fb-bar" + (paused ? "" : " running")}>
      <div className="fb-line">
        <b className="fb-time">
          {paused ? "Paused" : "Focusing"} · {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
        </b>
        {title && (
          <button className="fb-quiet" onClick={() => b.open(title)}>
            {latest(title).ask.title}
          </button>
        )}
      </div>
      <div className="fb-actions">
        {!!held.length && <span className="fb-held">{held.length} held for later</span>}
        <span className="spacer" />
        <button
          className="btn"
          onClick={() =>
            b.setTimer(
              paused
                ? { ...t, pausedAt: undefined, end: t.end + Date.now() - t.pausedAt! }
                : { ...t, pausedAt: Date.now() },
            )
          }
        >
          {paused ? "Resume" : "Pause"}
        </button>
        <button className="btn plain" onClick={() => b.setTimer(null)}>
          End block
        </button>
      </div>
    </section>
  );
}
export function Focus({
  b,
  scoped,
  plan,
  minutes,
  setMinutes,
}: {
  b: Board;
  scoped: Card[];
  plan: ReturnType<typeof focus>;
  minutes: number;
  setMinutes: (n: number) => void;
}) {
  const [notNow, toggle] = useState(false);
  const [showAll, expand] = useState([false, false]);
  const { now: c, justIn, next, below, blocked, quick, held } = plan;
  const f = c && facts(c, b.s, b.now),
    a = c && latest(c).ask;
  const running = b.timer && !b.timer.pausedAt;
  const order = [...(c ? [c] : []), ...justIn, ...next, ...below];
  const flight = scoped.filter((c) => ["queued", "received"].includes(status(c)));
  const back = order.filter((x) => x.history.length > 1 && !x.seenAt);
  const open = (seed?: string) => {
    if (c) b.open(c, order, "Focus", seed);
  };
  function rows(cards: Card[]) {
    return (
      <ul className="rows fx-rows">
        {cards.map((x) => {
          const fact = facts(x, b.s, b.now),
            index = plan.order.indexOf(x.id);
          return (
            <li className="focus-drop" key={x.id} {...dropZone(b, index)}>
              <ul>
                <Row
                  b={b}
                  c={x}
                  group={{ cards: order, label: "Focus" }}
                  position={order.indexOf(x) + 1}
                  chip={fact.urgent ?? undefined}
                  warn={x.pin != null && below.includes(x) ? "Pinned, but outside this window" : undefined}
                />
              </ul>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <div className={"fx" + (running ? " focusing" : "")}>
      <TimerBar b={b} held={held} />
      {!running && (
        <>
          <div className="fx-since">
            <div className="fx-since-line">
              <label>
                Time available{" "}
                <select
                  aria-label="Time available"
                  value={minutes}
                  onChange={(e) => setMinutes(Number(e.target.value))}
                >
                  {[5, 15, 30, 45, 60, 90, 120, 180, 240].map((n) => (
                    <option key={n} value={n}>
                      {n} min
                    </option>
                  ))}
                </select>
              </label>
              <span className="fx-since-item">{plan.used} min planned</span>
              <span className="spacer" />
              {quick.length > 1 && (
                <button className="btn secondary" onClick={() => b.open(quick[0], quick, "Quick decisions")}>
                  {quick.length} quick decisions →
                </button>
              )}
            </div>
          </div>
          {(flight.length > 0 || back.length > 0) && (
            <div className="fx-flight">
              <h2 className="fx-label">
                In flight <span className="fx-fits">{flight.length + back.length}</span>
              </h2>
              <div className="fx-flight-groups">
                {[back, flight].map(
                  (xs, i) =>
                    xs.length > 0 && (
                      <div className="fx-flight-group" key={i}>
                        <h3 className="fx-flight-head">
                          {i ? "With agents" : "Back to you"} · {xs.length}
                        </h3>
                        {(showAll[i] ? xs : xs.slice(0, 3)).map((x) => (
                          <button
                            key={x.id}
                            className="fx-flight-item"
                            onClick={() => b.open(x, xs, i ? "With agents" : "Back to you")}
                          >
                            <span className="fx-flight-title">{latest(x).ask.title}</span>
                            <span className="fx-flight-fact">
                              {x.owner} · {stateLabel(x)}
                            </span>
                          </button>
                        ))}
                        {xs.length > 3 && (
                          <button
                            className="lane-more"
                            onClick={() =>
                              expand((prev) => prev.map((shown, j) => (i === j ? !shown : shown)))
                            }
                          >
                            {showAll[i] ? "Show fewer" : "See all"}
                          </button>
                        )}
                      </div>
                    ),
                )}
              </div>
            </div>
          )}
        </>
      )}
      {c && a && f ? (
        <section
          className={"fx-now" + (c.seenAt ? "" : " fresh")}
          aria-label="Now"
          data-row={"ask:" + c.id}
          {...dropZone(b, 0)}
        >
          <h2 className="fx-label">Now{c.pin != null && <span className="fx-pin">placed by you</span>}</h2>
          <button className="fx-now-open" data-open onClick={() => open()}>
            <span className="fx-now-main">
              <span className="fx-now-title">{a.title}</span>
              {a.changed && (
                <span className="fx-now-why">
                  <b>Changed</b> · {a.changed}
                </span>
              )}
              <span className="fx-now-why">{f.why}</span>
              <span className="fx-now-summary">
                {f.urgent && <b>{f.urgent} · </b>}
                {c.owner} · {estimate(c, b.s, b.now)}
              </span>
            </span>
          </button>
          <div className="fx-now-actions">
            <button className="btn primary" onClick={() => open()}>
              {a.body.type === "decide" ? "Decide" : a.body.type === "review" ? "Review draft" : "Answer"}
            </button>
            {!b.timer && (
              <button className="btn secondary" onClick={() => b.show({ type: "block", ...ref(c) })}>
                Start focus
              </button>
            )}
            <span className="fx-notnow">
              <button className="btn plain" aria-expanded={notNow} onClick={() => toggle(!notNow)}>
                Not now ▾
              </button>
              {notNow && (
                <>
                  <div className="catcher" onClick={() => toggle(false)} />
                  <div className="quick-menu" onClick={() => toggle(false)}>
                    <button onClick={() => open("Before I decide, I need ")}>I need more information</button>
                    <button onClick={() => open("What would you recommend, and why?")}>
                      I’m not sure what to do
                    </button>
                    <button onClick={() => b.postpone(c, tomorrow(b.now), false)}>No time today</button>
                    <button onClick={() => b.show({ type: "postpone", ...ref(c) })}>Set it aside…</button>
                  </div>
                </>
              )}
            </span>
            {c.pin != null && (
              <button className="btn plain" onClick={() => b.pin(c, null)}>
                Unpin
              </button>
            )}
          </div>
        </section>
      ) : (
        <p className="lane-empty">
          {below.length ? "Nothing fits this window." : "Nothing ready for you right now."}
        </p>
      )}
      {!!justIn.length && (
        <section className="fx-justin">
          <h2 className="fx-label">
            Just in <span className="fx-fits">Time sensitive</span>
          </h2>
          {rows(justIn)}
        </section>
      )}
      {!running && (
        <>
          {!!next.length && (
            <section>
              <h2 className="fx-label">
                Next <span className="fx-fits">Drag to reorder · Alt + ↑ / ↓</span>
              </h2>
              {rows(next)}
            </section>
          )}
          {!!below.length && (
            <section>
              <div className="fx-cut">Outside this window</div>
              {rows(below)}
            </section>
          )}
          {!!blocked.length && (
            <Fold label={blocked.length + " waiting on a prerequisite"}>
              <ul className="rows">
                {blocked.map((x) => (
                  <Row
                    key={x.id}
                    c={x}
                    b={b}
                    group={{ cards: blocked, label: "Waiting" }}
                    warn={"Waiting on " + facts(x, b.s, b.now).blockedBy}
                  />
                ))}
              </ul>
            </Fold>
          )}
          <button className="lane-more" onClick={() => b.go("later")}>
            See what you set aside →
          </button>
        </>
      )}
    </div>
  );
}

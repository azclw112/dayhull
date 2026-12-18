import { useEffect, useRef, useState } from "react";
import { latest, status, type Card } from "../../core.ts";
import { currentPlan } from "../../engine/judgment.ts";
import { awayFromDay } from "../../quests.ts";
import { clock, ref, tomorrow, useBoardSetting, when, type Board } from "../common.tsx";
import { useCenter } from "../notifications/useNotifications.ts";
import { dayStart, sweepDate, unresolved, type Plan } from "./plan.ts";

export function useCatchUp(b: Board, visible: boolean, held: Card[]) {
  const [last, remember] = useBoardSetting("today.left", 0);
  const [since, from] = useState(last || b.now - 12 * 3600000);
  const [recap, record] = useState<number[]>([]);
  const previous = useRef<number[] | undefined>(undefined);
  const left = useRef(last);
  useEffect(() => {
    if (!visible) return;
    function change() {
      if (document.hidden) {
        left.current = Date.now();
        remember(left.current);
      } else if (left.current) from(left.current);
    }
    change();
    document.addEventListener("visibilitychange", change);
    return () => {
      document.removeEventListener("visibilitychange", change);
      left.current = Date.now();
      remember(left.current);
    };
  }, [visible]);
  useEffect(() => {
    if (b.timer && !b.timer.pausedAt && b.timer.end > b.now) {
      const active = b.s.cards.find((c) => c.id === b.timer!.id);
      if (
        active &&
        status(active) === "waiting" &&
        active.place !== "later" &&
        latest(active).revision === b.timer.revision
      )
        previous.current = held.map((c) => c.id);
    }
    if (!b.timer && previous.current) {
      record(previous.current);
      previous.current = undefined;
    }
  }, [b.timer, b.now, b.s, held]);
  return { since, recap: unresolved(b.s, recap) };
}

type Props = {
  b: Board;
  scoped: Card[];
  plan: Plan;
  catchUp: ReturnType<typeof useCatchUp>;
  filtered: boolean;
};

export function CatchUp({ b, scoped, plan, catchUp: { since, recap }, filtered }: Props) {
  const { rows, open } = useCenter();
  const [swept, sweep] = useBoardSetting("today.swept", 0);
  const [ignored, ignore] = useBoardSetting<string[]>("today.kept", []);
  const [expand, toggle] = useState(false);
  const allowed = new Set(scoped.map((c) => c.id));
  const entries = rows.fresh.filter((x) =>
    filtered ? x.card && allowed.has(x.card.id) : !x.card || !awayFromDay(b.s, x.card, b.now),
  );
  const triage = entries.flatMap((x) =>
    x.card &&
    ["ask", "return", "reply"].includes(x.kind) &&
    status(x.card) === "waiting" &&
    x.card.place !== "later"
      ? [x.card]
      : [],
  );
  const first = entries.filter((x) => x.kind !== "deadline" && x.at >= since);
  const slips = b.alerts.filter((x) => allowed.has(x.card.id));
  const kept = recap.filter((c) => allowed.has(c.id));
  const later = scoped.filter((c) => status(c) === "waiting" && c.place === "later" && !c.snooze);
  const flagKey = (c: Card) =>
    [b.s.goalVersion, b.s.rankExpiresAt, c.id, latest(c).revision, c.rank?.tier, c.rank?.order].join("/");
  const flags = currentPlan(b.s, b.now)
    ? later.filter((c) => c.rank && ["now", "today"].includes(c.rank.tier) && !ignored.includes(flagKey(c)))
    : [];
  const pinned = plan.below.filter((c) => c.pin != null);
  const warnings = slips.length + flags.length + pinned.length;
  const sweeping = !filtered && swept < sweepDate(b.now) && later.length > 0;
  return (
    <section className="fx-since" aria-label="Since you last looked">
      <div className="fx-since-line">
        <span className="fx-since-at">Since {since < dayStart(b.now) ? when(since) : clock(since)}</span>
        {first.length ? (
          <button
            className="fx-since-item"
            title={first.map((x) => x.headline).join("\n")}
            onClick={() => open(first)}
          >
            {first.length} new {first.length === 1 ? "update" : "updates"}
          </button>
        ) : (
          <span className="fx-since-quiet">No new updates</span>
        )}
        {warnings > 0 && (
          <button className="fx-since-item strong" aria-expanded={expand} onClick={() => toggle(!expand)}>
            {warnings} {warnings === 1 ? "warning" : "warnings"} {expand ? "▴" : "▾"}
          </button>
        )}
        {kept.length > 0 && (
          <button className="fx-since-item strong" onClick={() => b.open(kept[0], kept, "While you focused")}>
            {kept.length} while you focused
          </button>
        )}
        {triage.length > 0 && (
          <span className="fx-since-runs">
            <button className="btn" onClick={() => b.open(triage[0], triage, "New decisions")}>
              Triage {triage.length}
            </button>
          </span>
        )}
      </div>
      {expand && (
        <>
          {slips.map(({ card: c, why, key }) => (
            <p className="fx-flag" key={key}>
              <span>
                <b>{latest(c).ask.title}</b> · {why}
              </span>
              <button className="btn plain" onClick={() => b.open(c)}>
                Open
              </button>
              <button className="btn plain" onClick={() => b.dismiss(key)}>
                Got it
              </button>
            </p>
          ))}
          {flags.map((c) => (
            <p className="fx-flag" key={flagKey(c)}>
              <span>
                The planner recommends <b>{latest(c).ask.title}</b> for {c.rank!.tier}. {c.rank!.why}
              </span>
              <button className="btn plain" onClick={() => b.move(c, "today")}>
                Bring back
              </button>
              <button className="btn plain" onClick={() => ignore([...ignored.slice(-99), flagKey(c)])}>
                Keep in Later
              </button>
            </p>
          ))}
          {pinned.map((c) => (
            <p className="fx-flag" key={c.id}>
              <span>
                <b>{latest(c).ask.title}</b> is pinned outside your available time.
              </span>
              <button className="btn plain" onClick={() => b.open(c)}>
                Open
              </button>
            </p>
          ))}
        </>
      )}
      {sweeping && (
        <p className="fx-flag">
          <span>Weekly review · {later.length} in Later without a return time</span>
          <button
            className="btn plain"
            onClick={() => {
              sweep(b.now);
              b.open(later[0], later, "Weekly Later review");
            }}
          >
            Review
          </button>
          <button className="btn plain" onClick={() => sweep(b.now)}>
            Skip this week
          </button>
        </p>
      )}
    </section>
  );
}

export function CloseDay({ b, plan }: { b: Board; plan: Plan }) {
  const day = dayStart(b.now);
  const [closed, close] = useBoardSetting("today.closed", -1);
  const [expanded, toggle] = useState(false);
  const [confirm, ask] = useState("");
  const [moving, setMoving] = useState(false);
  const cards = [...(plan.now ? [plan.now] : []), ...plan.justIn, ...plan.next];
  const key = cards.map((c) => c.id + "." + latest(c).revision).join("/");
  const until = tomorrow(b.now);
  async function send() {
    if (!key || confirm !== key) return ask(key);
    setMoving(true);
    let moved = 0;
    for (const c of cards) {
      if (!(await b.submit({ op: "postpone", ...ref(c), until, exact: false }))) break;
      moved++;
    }
    if (moved === cards.length) close(day);
    b.toast({
      text:
        moved === cards.length
          ? "Set aside until tomorrow at " + clock(until) + "."
          : moved + " confirmed. Check the remaining cards.",
    });
    setMoving(false);
    ask("");
  }
  if (closed === day || !cards.length || new Date(b.now).getHours() < 17 || b.timer) return null;
  return (
    <section className="fx-since" aria-label="Close the day">
      <div className="fx-since-line">
        <button className="fx-since-item strong" aria-expanded={expanded} onClick={() => toggle(!expanded)}>
          Close the day {expanded ? "▴" : "▾"}
        </button>
        <span className="fx-since-quiet">{cards.length} above the line</span>
        <span className="spacer" />
        <button className="fx-since-item" onClick={() => close(day)}>
          Leave for today
        </button>
      </div>
      {expanded && (
        <>
          {cards.map((c) => (
            <div key={c.id} className="fx-flag">
              <span>
                <button className="link-inline" onClick={() => b.open(c)}>
                  {latest(c).ask.title}
                </button>
              </span>
              <button className="btn plain" disabled={moving} onClick={() => b.postpone(c, until, false)}>
                Tomorrow
              </button>
              <button
                className="btn plain"
                disabled={moving}
                onClick={() => b.show({ type: "postpone", ...ref(c) })}
              >
                Later…
              </button>
              <button
                className="btn plain"
                disabled={moving}
                onClick={() => b.open(c, undefined, undefined, "Before I decide, please ")}
              >
                Ask {c.owner}…
              </button>
            </div>
          ))}
          {cards.length > 1 && (
            <div className="buttons">
              <button disabled={moving || b.busy} className="btn small secondary" onClick={() => void send()}>
                {confirm === key
                  ? "Confirm all " + cards.length + " for tomorrow at " + clock(until)
                  : "All to tomorrow"}
              </button>
              {confirm === key && (
                <button disabled={moving} className="btn small plain" onClick={() => ask("")}>
                  Cancel
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

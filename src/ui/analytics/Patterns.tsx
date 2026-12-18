import type { ReactNode } from "react";
import type { ReviewView } from "../../metrics.ts";
import { ActivityGrid } from "./ActivityGrid.tsx";
import { GOAL, REST, streamColours } from "./chart.ts";
import { DayBars } from "./DayBars.tsx";
import { FlowChart } from "./FlowChart.tsx";
import { HourGrid } from "./HourGrid.tsx";
import { Meters } from "./Meter.tsx";

function Panel({
  title,
  note,
  wide = false,
  children,
}: {
  title: string;
  note: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={`r-panel${wide ? " wide" : ""}`}>
      <h3>{title}</h3>
      <p className="r-note">{note}</p>
      {children}
    </section>
  );
}

export function Patterns({
  view,
  pick,
}: {
  view: ReviewView;
  pick: (field: "day" | "flow" | "kind" | "speed" | "stream" | "hour", key: string) => void;
}) {
  const colours = streamColours(view.streams);
  const fast = view.speed.find((s) => s.key === "hour");
  const answered = view.speed.reduce((n, s) => ({ goal: n.goal + s.goal, other: n.other + s.other }), {
    goal: 0,
    other: 0,
  });
  return (
    <>
      <h2 className="group-label r-patterns-head">Patterns</h2>
      <div className="r-panels">
        <Panel
          wide
          title="Every day so far"
          note="Darker for more cards, bluer when more of them were linked to the goal. A ring is a day you answered the goal move."
        >
          <ActivityGrid onDay={(day) => pick("day", day)} days={view.history} />
        </Panel>

        <Panel title="When you work" note="Cards you worked on, by weekday and hour.">
          <HourGrid onHour={(day, hour) => pick("hour", day + "-" + hour)} hours={view.hours} />
        </Panel>

        <Panel
          title="On you"
          note="Incoming cards above the axis and outgoing below. Each card counts once in each direction per day. The line tracks what still needed you each night."
        >
          <FlowChart onDay={(day) => pick("flow", day)} days={view.days} />
        </Panel>

        <Panel
          wide
          title="Where it went"
          note="Grouped by current stream or area. Blue means most cards in that group were linked to the goal."
        >
          <DayBars
            onDay={(day) => pick("day", day)}
            label="Cards by stream and area each day"
            height={190}
            bars={view.days.map((d) => ({
              day: d.day,
              segments: view.streams.map((s) => ({
                key: s.key,
                colour: colours.get(s.key) ?? REST,
                value: d.streams[s.key] ?? 0,
              })),
              note:
                view.streams
                  .filter((s) => (d.streams[s.key] ?? 0) > 0)
                  .map((s) => `${s.name} ${d.streams[s.key]}`)
                  .join(", ") || "nothing",
            }))}
          />
          <ul className="r-key">
            {view.streams.map((s) => (
              <li key={s.key}>
                <button onClick={() => pick("stream", s.key)}>
                  <i style={{ background: colours.get(s.key) }} />
                  {s.name}
                </button>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Kind of work" note="Cards by what they asked of you.">
          <Meters
            onPick={(key) => pick("kind", key)}
            rows={view.kinds.map((k) => ({
              key: k.key,
              label: k.label,
              parts: [{ key: "cards", label: k.label, value: k.cards, colour: "var(--text-2)" }],
            }))}
          />
        </Panel>

        <Panel
          title="How fast you answer"
          note={
            fast && answered.goal + answered.other > 0
              ? `How long cards waited on you before your first answer in this period. ${speedNote(fast.goal, answered.goal)}`
              : "How long cards waited on you before your first answer in this period."
          }
        >
          <Meters
            onPick={(key) => pick("speed", key)}
            rows={view.speed.map((s) => ({
              key: s.key,
              label: s.label,
              parts: [
                { key: "goal", label: "On the goal", value: s.goal, colour: GOAL },
                { key: "other", label: "Everything else", value: s.other, colour: REST },
              ],
            }))}
          />
          <ul className="r-key">
            <li>
              <i style={{ background: GOAL }} />
              On the goal
            </li>
            <li>
              <i style={{ background: REST }} />
              Everything else
            </li>
          </ul>
        </Panel>
      </div>
    </>
  );
}

function speedNote(fastGoal: number, goal: number): string {
  if (goal === 0) return "No goal cards answered yet.";
  return `${Math.round((fastGoal / goal) * 100)}% of goal cards inside an hour.`;
}

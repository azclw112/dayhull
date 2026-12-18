import { useLayoutEffect, type CSSProperties } from "react";
import type { ReviewDay } from "../../metrics.ts";
import { longDay, useChartButtons, useWidth } from "./chart.ts";

const GAP = 4;
const LEFT = 30;
const TOP = 18;

const CELL = { min: 12, max: 30 };
const ROWS = ["Mon", "", "Wed", "", "Fri", "", "Sun"];

const weekdayOf = (day: string) => (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;

function level(cards: number, top: number): number {
  if (cards === 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((cards / Math.max(1, top)) * 4)));
}

export function ActivityGrid({ days, onDay }: { days: ReviewDay[]; onDay: (day: string) => void }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const active = days.filter((d) => d.cards).map((d) => d.day);
  const selectable = useChartButtons(active);
  useLayoutEffect(() => {
    const node = ref.current;
    if (node && width) node.scrollLeft = node.scrollWidth - node.clientWidth;
  }, [width, days.length, ref]);
  if (days.length === 0) return null;
  const top = Math.max(...days.map((d) => d.cards));
  const lead = weekdayOf(days[0]!.day);
  const cells = [...Array<null>(lead).fill(null), ...days];
  const weeks = Math.ceil(cells.length / 7);
  const cell = Math.max(CELL.min, Math.min(CELL.max, Math.floor((width - LEFT) / weeks) - GAP));
  const svgWidth = LEFT + weeks * (cell + GAP);
  let lastLabel = -Infinity;
  return (
    <div className="r-grid-wrap" ref={ref}>
      {width > 0 && (
        <svg
          width={svgWidth}
          height={TOP + 7 * (cell + GAP)}
          role={active.length ? "toolbar" : "img"}
          aria-label={
            active.length
              ? "Cards you worked on each day. Use left and right arrows to change day."
              : "No activity yet."
          }
        >
          {ROWS.map(
            (r, i) =>
              r && (
                <text key={r} className="r-axis" x={0} y={TOP + i * (cell + GAP) + cell / 2 + 4}>
                  {r}
                </text>
              ),
          )}
          {cells.map((d, i) => {
            if (!d) return null;
            const x = LEFT + Math.floor(i / 7) * (cell + GAP);
            const y = TOP + (i % 7) * (cell + GAP);
            const share = d.cards > 0 ? d.goalCards / d.cards : 0;
            const month = (d.day.endsWith("-01") || i === lead) && x - lastLabel >= 32 && x + 24 <= svgWidth;
            if (month) lastLabel = x;
            return (
              <g
                key={d.day}
                {...selectable(
                  d.day,
                  longDay(d.day) +
                    ", " +
                    d.cards +
                    " cards, " +
                    d.goalCards +
                    " on the goal" +
                    (d.moveDone ? ", goal move done" : ""),
                  d.cards ? () => onDay(d.day) : undefined,
                )}
                className="r-cell"
                style={{ "--i": i } as CSSProperties}
              >
                {month && (
                  <text className="r-axis" x={x} y={10}>
                    {new Date(`${d.day}T12:00:00`).toLocaleDateString("en-GB", { month: "short" })}
                  </text>
                )}
                <rect
                  x={x}
                  y={y}
                  width={cell}
                  height={cell}
                  rx={cell / 4}
                  className={`r-lvl l${level(d.cards, top)}`}
                  style={{ "--goal-share": `${Math.round(share * 100)}%` } as CSSProperties}
                />
                {d.moveDone && (
                  <rect
                    x={x - 1.5}
                    y={y - 1.5}
                    width={cell + 3}
                    height={cell + 3}
                    rx={cell / 4 + 1}
                    className="r-move-ring"
                  />
                )}
                <title>{`${longDay(d.day)}: ${d.cards} card${d.cards === 1 ? "" : "s"}, ${d.goalCards} on the goal${d.moveDone ? ", goal move done" : ""}`}</title>
              </g>
            );
          })}
        </svg>
      )}
      <div className="r-legend">
        <span>Less</span>
        {[0, 1, 2, 3, 4].map((l) => (
          <i key={l} className={`r-lvl-key l${l}`} />
        ))}
        <span>More</span>
        <span className="r-legend-gap" />
        <i className="r-lvl-key l3 goal" />
        <span>On the goal</span>
        <i className="r-lvl-key ring" />
        <span>Goal move done</span>
      </div>
    </div>
  );
}

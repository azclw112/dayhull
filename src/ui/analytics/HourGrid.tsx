import type { CSSProperties } from "react";
import { useChartButtons, useWidth } from "./chart.ts";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LEFT = 34;
const ROW = 20;

const LATE_FROM = 22;

export function HourGrid({ hours, onHour }: { hours: number[][]; onHour: (d: number, h: number) => void }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const selectable = useChartButtons(
    hours.flatMap((row, d) => row.flatMap((v, h) => (v ? [d + "-" + h] : []))),
  );
  const top = Math.max(1, ...hours.flat());
  const total = hours.flat().reduce((n, v) => n + v, 0);
  const late = hours.reduce(
    (n, row) =>
      n + row.slice(LATE_FROM).reduce((m, v) => m + v, 0) + row.slice(0, 2).reduce((m, v) => m + v, 0),
    0,
  );
  const cell = Math.max(6, (width - LEFT) / 24);
  return (
    <div className="r-chart" ref={ref}>
      {width > 0 && (
        <svg
          width={width}
          height={ROW * 7 + 22}
          role={total ? "toolbar" : "img"}
          aria-label={
            total
              ? "Cards you worked on by weekday and hour. Use left and right arrows to change hour."
              : "No activity by hour."
          }
        >
          <rect
            className="r-late"
            x={LEFT + LATE_FROM * cell}
            y={0}
            width={2 * cell}
            height={ROW * 7}
            rx={4}
          />
          <rect className="r-late" x={LEFT} y={0} width={2 * cell} height={ROW * 7} rx={4} />
          {hours.map((row, d) => (
            <g key={DAYS[d]}>
              <text className="r-axis" x={0} y={d * ROW + 14}>
                {DAYS[d]}
              </text>
              {row.map((v, h) => (
                <rect
                  key={h}
                  {...selectable(
                    d + "-" + h,
                    DAYS[d] + " " + h + ":00, " + v + " cards",
                    v ? () => onHour(d, h) : undefined,
                  )}
                  className="r-hour"
                  x={LEFT + h * cell + 1}
                  y={d * ROW + 2}
                  width={cell - 2}
                  height={ROW - 4}
                  rx={3}
                  style={{ "--heat": v / top, "--i": d * 24 + h } as CSSProperties}
                >
                  <title>{`${DAYS[d]} ${String(h).padStart(2, "0")}:00: ${v} card${v === 1 ? "" : "s"}`}</title>
                </rect>
              ))}
            </g>
          ))}
          {[0, 6, 12, 18].map((h) => (
            <text key={h} className="r-axis" x={LEFT + h * cell} y={ROW * 7 + 16}>
              {String(h).padStart(2, "0")}
            </text>
          ))}
        </svg>
      )}
      {total > 0 && (
        <p className="r-foot">{Math.round((late / total) * 100)}% of it between 22:00 and 2:00.</p>
      )}
    </div>
  );
}

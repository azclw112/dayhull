import { useState, type CSSProperties } from "react";
import type { ReviewDay } from "../../metrics.ts";
import { labelEvery, longDay, niceMax, shortDay, useChartButtons, useWidth, weekday } from "./chart.ts";

const HEIGHT = 200;
const PAD = { top: 18, right: 44, bottom: 24, left: 8 };

export function FlowChart({ days, onDay }: { days: ReviewDay[]; onDay: (day: string) => void }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const selectable = useChartButtons(days.map((d) => d.day));
  const [hover, setHover] = useState<number | null>(null);
  const reach = niceMax(Math.max(1, ...days.flatMap((d) => [d.landed, d.cleared])));
  const pileTop = niceMax(Math.max(1, ...days.map((d) => d.pile)));
  const inner = { w: Math.max(0, width - PAD.left - PAD.right), h: HEIGHT - PAD.top - PAD.bottom };
  const mid = PAD.top + inner.h / 2;
  const half = inner.h / 2 - 2;
  const slot = days.length > 0 ? inner.w / days.length : 0;
  const barW = Math.max(0.5, Math.min(28, slot * 0.56));
  const cx = (i: number) => PAD.left + i * slot + slot / 2;
  const pileY = (v: number) => PAD.top + inner.h - (v / pileTop) * inner.h;
  const line = days
    .map((d, i) => `${i === 0 ? "M" : "L"}${cx(i).toFixed(1)},${pileY(d.pile).toFixed(1)}`)
    .join("");
  const every = labelEvery(days.length, inner.w, days.length <= 7 ? 32 : 44);
  const last = days.at(-1);
  const shown = hover !== null ? days[hover] : null;
  return (
    <div className="r-chart" ref={ref}>
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="toolbar"
          aria-label="Cards that came to you and left you each day, and the pile on you. Use left and right arrows to change day."
          onPointerLeave={() => setHover(null)}
        >
          <line className="r-grid strong" x1={PAD.left} x2={width - PAD.right} y1={mid} y2={mid} />
          {days.map((d, i) => (
            <g
              key={d.day}
              {...selectable(
                d.day,
                longDay(d.day) + ", " + d.landed + " in, " + d.cleared + " out, " + d.pile + " on you",
                () => onDay(d.day),
              )}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              className={`r-bar${hover === i ? " on" : ""}`}
              style={{ "--i": i } as CSSProperties}
              onPointerEnter={() => setHover(i)}
            >
              <rect className="r-hit" x={PAD.left + i * slot} y={PAD.top} width={slot} height={inner.h} />
              {d.landed > 0 && (
                <rect
                  className="r-landed"
                  x={cx(i) - barW / 2}
                  width={barW}
                  y={mid - (d.landed / reach) * half}
                  height={(d.landed / reach) * half}
                  rx={3}
                />
              )}
              {d.cleared > 0 && (
                <rect
                  className="r-cleared"
                  x={cx(i) - barW / 2}
                  width={barW}
                  y={mid + 1}
                  height={(d.cleared / reach) * half}
                  rx={3}
                />
              )}
              {(days.length - 1 - i) % every === 0 && (
                <text className="r-axis" x={Math.max(20, cx(i))} y={HEIGHT - 6} textAnchor="middle">
                  {days.length <= 7 ? weekday(d.day) : shortDay(d.day)}
                </text>
              )}
            </g>
          ))}
          <path className="r-pile" d={line} />
          {days.map((d, i) => (
            <circle
              key={d.day}
              className={`r-pile-dot${hover === i ? " on" : ""}`}
              cx={cx(i)}
              cy={pileY(d.pile)}
              r={hover === i ? 4 : 2.5}
            />
          ))}
          {last && (
            <text className="r-pile-label" x={cx(days.length - 1) + 8} y={pileY(last.pile) + 4}>
              {last.pile}
            </text>
          )}
          <text className="r-axis" x={PAD.left} y={PAD.top - 6}>
            came to you ↑
          </text>
          <text className="r-axis" x={PAD.left} y={HEIGHT - PAD.bottom + 2}>
            left you ↓
          </text>
        </svg>
      )}
      {shown && (
        <div
          className="r-tip"
          style={{ left: Math.min(Math.max(0, cx(hover ?? 0) - 90), Math.max(0, width - 180)) }}
        >
          <b>{longDay(shown.day)}</b>
          <span>
            {shown.landed} came to you, {shown.cleared} left you
          </span>
          <span>{shown.pile} on you at the end of the day</span>
        </div>
      )}
    </div>
  );
}

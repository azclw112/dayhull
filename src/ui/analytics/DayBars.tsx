import { useState, type CSSProperties } from "react";
import { labelEvery, longDay, niceMax, shortDay, useChartButtons, useWidth, weekday } from "./chart.ts";

export type Segment = { key: string; colour: string; value: number };

export type Bar = { day: string; segments: Segment[]; note: string; mark?: boolean };

const PAD = { top: 14, right: 8, bottom: 24, left: 40 };

const whole = (v: number) => String(Math.round(v));

export function DayBars({
  bars,
  height = 168,
  label,
  format = whole,
  onDay,
}: {
  onDay: (day: string) => void;
  bars: Bar[];
  height?: number;
  label: string;
  format?: (v: number) => string;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const selectable = useChartButtons(bars.map((b) => b.day));
  const [hover, setHover] = useState<number | null>(null);
  const top = niceMax(Math.max(1, ...bars.map((b) => b.segments.reduce((n, s) => n + s.value, 0))));
  const inner = { w: Math.max(0, width - PAD.left - PAD.right), h: height - PAD.top - PAD.bottom };
  const slot = bars.length > 0 ? inner.w / bars.length : 0;
  const barW = Math.max(0.5, Math.min(36, slot * 0.68));
  const y = (v: number) => PAD.top + inner.h - (v / top) * inner.h;
  const every = labelEvery(bars.length, inner.w, bars.length <= 7 ? 32 : 44);
  const shown = hover !== null ? bars[hover] : null;
  return (
    <div className="r-chart" ref={ref}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="toolbar"
          aria-label={label + ". Use left and right arrows to change day."}
          onPointerLeave={() => setHover(null)}
        >
          {[0, Math.floor(top / 2), top].map((v) => (
            <g key={v}>
              <line className="r-grid" x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} />
              <text className="r-axis" x={PAD.left - 6} y={y(v) + 4} textAnchor="end">
                {format(v)}
              </text>
            </g>
          ))}
          {bars.map((bar, i) => {
            const x = PAD.left + i * slot + (slot - barW) / 2;
            let base = 0;
            return (
              <g
                key={bar.day}
                {...selectable(
                  bar.day,
                  longDay(bar.day) + ", " + bar.note + (bar.mark ? ", goal move done" : ""),
                  () => onDay(bar.day),
                )}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className={`r-bar${hover === i ? " on" : ""}`}
                style={{ "--i": i } as CSSProperties}
                onPointerEnter={() => setHover(i)}
              >
                <rect className="r-hit" x={PAD.left + i * slot} y={PAD.top} width={slot} height={inner.h} />
                {bar.segments.map((s) => {
                  if (s.value <= 0) return null;
                  const from = base;
                  base += s.value;
                  return (
                    <rect
                      key={s.key}
                      x={x}
                      width={barW}
                      y={y(base)}
                      height={Math.max(1, y(from) - y(base) - 1)}
                      rx={Math.min(4, barW / 4)}
                      fill={s.colour}
                    />
                  );
                })}
                {bar.mark && <circle className="r-mark" cx={x + barW / 2} cy={y(base) - 7} r={3} />}
                {(bars.length - 1 - i) % every === 0 && (
                  <text
                    className="r-axis"
                    x={Math.min(width - 20, x + barW / 2)}
                    y={height - 6}
                    textAnchor="middle"
                  >
                    {bars.length <= 7 ? weekday(bar.day) : shortDay(bar.day)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {shown && (
        <div
          className="r-tip"
          style={{
            left: Math.min(
              Math.max(0, PAD.left + (hover ?? 0) * slot + slot / 2 - 90),
              Math.max(0, width - 180),
            ),
          }}
        >
          <b>{longDay(shown.day)}</b>
          <span>{shown.note}</span>
        </div>
      )}
    </div>
  );
}

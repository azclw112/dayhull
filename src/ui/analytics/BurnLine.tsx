import { useState, type PointerEvent } from "react";
import type { UsageLimit } from "../../metrics.ts";
import { when } from "../common.tsx";
import { useWidth } from "./chart.ts";
const BURN_PAD = { top: 10, right: 18, bottom: 22, left: 36 };

export function BurnLine({ limit, height = 150 }: { limit: UsageLimit; height?: number }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const start = limit.start;
  const end = limit.resetAt;
  const inner = {
    w: Math.max(0, width - BURN_PAD.left - BURN_PAD.right),
    h: height - BURN_PAD.top - BURN_PAD.bottom,
  };
  const x = (t: number) => BURN_PAD.left + ((t - start) / (end - start)) * inner.w;
  const y = (p: number) => BURN_PAD.top + inner.h - (Math.min(100, p) / 100) * inner.h;
  const points = limit.history.map((h) => `${x(h.at).toFixed(1)},${y(h.usedPercent).toFixed(1)}`);
  const last = limit.history.at(-1);
  const lastAt = last ? last.at : start;
  const ahead =
    limit.rate !== null && last && limit.usedPercent < 100
      ? limit.runsOutAt
        ? { t: limit.runsOutAt, p: 100 }
        : { t: end, p: limit.atReset ?? limit.usedPercent }
      : null;
  const allTicks = dayTicks(start, end);
  const step = Math.max(1, Math.ceil((allTicks.length * 56) / inner.w));
  const ticks = allTicks.filter((_, i) => i % step === 0);
  const [picked, setPicked] = useState<number | null>(null);
  const endIndex = limit.history.length - 1;
  const index = Math.min(picked ?? endIndex, endIndex);
  const reading = limit.history[index];
  const sample = picked == null ? undefined : reading;
  const summary = when(reading.at) + ", " + reading.usedPercent + "% used";
  const label = limit.owner + " · " + limit.name + " limit history";
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const dx = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setPicked(
      limit.history.reduce(
        (best, h, i, rows) => (Math.abs(x(h.at) - dx) < Math.abs(x(rows[best].at) - dx) ? i : best),
        0,
      ),
    );
  };
  return (
    <div className="r-chart u-burn" ref={ref}>
      {width > 0 && (
        <svg
          onPointerMove={move}
          onPointerDown={move}
          onPointerLeave={() => setPicked(null)}
          width={width}
          height={height}
          role={endIndex > 0 ? "slider" : "img"}
          aria-label={endIndex > 0 ? label : label + ", " + summary}
          aria-valuemin={endIndex > 0 ? 1 : undefined}
          aria-valuemax={endIndex > 0 ? endIndex + 1 : undefined}
          aria-valuenow={endIndex > 0 ? index + 1 : undefined}
          aria-valuetext={endIndex > 0 ? summary : undefined}
          tabIndex={endIndex > 0 ? 0 : undefined}
          onFocus={() => setPicked((i) => i ?? endIndex)}
          onBlur={() => setPicked(null)}
          onKeyDown={(e) => {
            if (e.altKey || e.metaKey || e.ctrlKey) return;
            switch (e.key) {
              case "ArrowRight":
              case "ArrowUp":
                setPicked(Math.min(endIndex, index + 1));
                break;
              case "ArrowLeft":
              case "ArrowDown":
                setPicked(Math.max(0, index - 1));
                break;
              case "Home":
                setPicked(0);
                break;
              case "End":
                setPicked(endIndex);
                break;
              case "Escape":
                setPicked(null);
                break;
              default:
                return;
            }
            e.preventDefault();
          }}
        >
          {[0, 50, 100].map((p) => (
            <g key={p}>
              <line
                className={`r-grid${p === 100 ? " strong" : ""}`}
                x1={BURN_PAD.left}
                x2={width - BURN_PAD.right}
                y1={y(p)}
                y2={y(p)}
              />
              <text className="r-axis" x={BURN_PAD.left - 6} y={y(p) + 4} textAnchor="end">
                {p}%
              </text>
            </g>
          ))}
          {ticks.map((t) => (
            <text key={t.at} className="r-axis" x={x(t.at)} y={height - 6} textAnchor="middle">
              {t.label}
            </text>
          ))}
          <line className="u-even-line" x1={x(start)} y1={y(0)} x2={x(end)} y2={y(100)} />
          {ahead && (
            <line
              className={`u-ahead${limit.runsOutAt ? " hot" : ""}`}
              x1={x(lastAt)}
              y1={y(limit.usedPercent)}
              x2={x(ahead.t)}
              y2={y(ahead.p)}
            />
          )}
          {points.length > 1 && <polyline className="u-line" points={points.join(" ")} />}
          {last && <circle className="u-now" cx={x(lastAt)} cy={y(last.usedPercent)} r={4} />}
          {limit.runsOutAt && <circle className="u-out" cx={x(limit.runsOutAt)} cy={y(100)} r={4} />}
          {sample && <circle className="u-now" cx={x(sample.at)} cy={y(sample.usedPercent)} r={5} />}
        </svg>
      )}
      {sample && (
        <div
          className="r-tip"
          style={{ left: Math.min(Math.max(0, x(sample.at) - 90), Math.max(0, width - 180)) }}
        >
          <b>{when(sample.at)}</b>
          <span>{sample.usedPercent}% used</span>
        </div>
      )}
    </div>
  );
}

function dayTicks(start: number, end: number): { at: number; label: string }[] {
  const hours = (end - start) / 3600_000;
  if (hours <= 24) {
    const step = hours < 1 / 3 ? 1 / 60 : hours < 2 ? 1 / 6 : hours <= 6 ? 1 : 3;
    const out: { at: number; label: string }[] = [];
    for (let t = Math.ceil(start / (step * 3600_000)) * step * 3600_000; t <= end; t += step * 3600_000) {
      out.push({
        at: t,
        label: new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      });
    }
    return out;
  }
  const out: { at: number; label: string }[] = [];
  const first = new Date(start);
  first.setHours(12, 0, 0, 0);
  if (first.getTime() < start) first.setDate(first.getDate() + 1);
  for (let d = new Date(first); d.getTime() <= end; d.setDate(d.getDate() + 1)) {
    out.push({
      at: d.getTime(),
      label: d.toLocaleDateString(
        "en-GB",
        hours > 24 * 8 ? { day: "numeric", month: "short" } : { weekday: "short" },
      ),
    });
  }
  return out;
}

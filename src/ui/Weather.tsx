import type { CSSProperties } from "react";
import { sampleWeather } from "../examples/weather.ts";

const RAYS = Array.from({ length: 8 }, (_, i) => i * 45);
const CLOUD = "M19 46a9 9 0 0 1-.6-18 13 13 0 0 1 25.2-3.4A10.5 10.5 0 1 1 45.5 46z";

function Sun({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g className="sun">
      <g className="rays" style={{ transformOrigin: `${x}px ${y}px` } as CSSProperties}>
        {RAYS.map((deg) => {
          const a = (deg * Math.PI) / 180;
          return (
            <line
              key={deg}
              x1={x + Math.cos(a) * (r + 4)}
              y1={y + Math.sin(a) * (r + 4)}
              x2={x + Math.cos(a) * (r + 8.5)}
              y2={y + Math.sin(a) * (r + 8.5)}
            />
          );
        })}
      </g>
      <circle className="sun-disc" cx={x} cy={y} r={r} />
    </g>
  );
}

function Moon({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <path className="moon" d={`M${x + 4} ${y - 13}a13 13 0 1 0 10 21a10.5 10.5 0 0 1-10-21z`} />
      <circle className="star" cx={x + 20} cy={y - 10} r="1.3" style={{ "--d": "0s" } as CSSProperties} />
      <circle className="star" cx={x + 24} cy={y + 2} r="1" style={{ "--d": "1.1s" } as CSSProperties} />
      <circle className="star" cx={x - 12} cy={y - 14} r="1" style={{ "--d": "2.2s" } as CSSProperties} />
    </g>
  );
}

export function SampleWeather({ now }: { now: number }) {
  const w = sampleWeather(now);
  return (
    <div
      className={w.day ? "weather sky-partly day" : "weather sky-partly night"}
      title="Fictional demo forecast · No location access"
      role="img"
      aria-label={`Sample weather in ${w.place}. ${w.label}, ${w.temp} degrees Celsius. High ${w.high}, low ${w.low}. ${w.rain}% chance of rain.`}
    >
      <svg className="sky" viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
        {w.day ? <Sun x={24} y={24} r={8} /> : <Moon x={24} y={24} />}
        <g className="drift">
          <path className="cloud" d={CLOUD} transform="translate(0 4)" />
        </g>
      </svg>
      <div className="weather-text">
        <span className="weather-temp">{w.temp}°</span>
        <span className="weather-label">
          {w.label} · {w.place}
        </span>
        <span className="weather-range">
          H {w.high}° L {w.low}° · {w.rain}% rain
        </span>
      </div>
    </div>
  );
}

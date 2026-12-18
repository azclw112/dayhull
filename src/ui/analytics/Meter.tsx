import type { CSSProperties } from "react";

export type MeterPart = { key: string; label: string; value: number; colour: string };

const whole = (v: number) => String(v);

export function Meters({
  rows,
  format = whole,
  onPick,
}: {
  onPick: (key: string) => void;
  rows: { key: string; label: string; parts: MeterPart[] }[];
  format?: (v: number) => string;
}) {
  const top = Math.max(1, ...rows.map((r) => r.parts.reduce((n, p) => n + p.value, 0)));
  return (
    <ul className="r-meters">
      {rows.map((r, i) => {
        const total = r.parts.reduce((n, p) => n + p.value, 0);
        return (
          <li key={r.key} style={{ "--i": i } as CSSProperties}>
            <button
              onClick={() => onPick(r.key)}
              title={r.label}
              aria-label={[
                r.label,
                format(total),
                ...(r.parts.length > 1 ? r.parts.map((p) => p.label + " " + format(p.value)) : []),
              ].join(", ")}
            >
              <span className="r-meter-label">{r.label}</span>
              <span className="r-meter-track">
                {r.parts.map(
                  (p) =>
                    p.value > 0 && (
                      <span
                        key={p.key}
                        className="r-meter-fill"
                        style={{ width: `${(p.value / top) * 100}%`, background: p.colour }}
                        title={`${p.label}: ${format(p.value)}`}
                      />
                    ),
                )}
              </span>
              <span className="r-meter-value">{format(total)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function SplitBar({
  parts,
  label,
  format = whole,
  onPick,
}: {
  onPick: (key: string) => void;
  parts: MeterPart[];
  label: string;
  format?: (v: number) => string;
}) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  return (
    <div className="r-split" role="group" aria-label={label}>
      <div className="r-split-bar">
        {total > 0 &&
          parts.map(
            (p) =>
              p.value > 0 && (
                <span
                  key={p.key}
                  onClick={() => onPick(p.key)}
                  style={{ flexGrow: p.value, background: p.colour }}
                  title={`${p.label}: ${format(p.value)}`}
                />
              ),
          )}
      </div>
      <ul className="r-key">
        {parts.map((p) => (
          <li key={p.key}>
            <button onClick={() => onPick(p.key)}>
              <i style={{ background: p.colour }} />
              {p.label}
              <b>{format(p.value)}</b>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

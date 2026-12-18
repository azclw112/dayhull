import { status, type Card } from "../../core.ts";
import { historyCounts } from "./work.ts";

export type Lens = "push" | "queued" | "received";

function Trend({ values }: { values: number[] }) {
  const min = Math.min(...values),
    max = Math.max(...values);
  const delta = values.at(-1)! - values[0];
  const points = values
    .map((n, i) => [i * 9, min === max ? 9 : 16 - ((n - min) / (max - min)) * 14].join(","))
    .join(" ");
  return (
    <span className="pulse-foot" title="Open handoffs at this time each day">
      <span>{delta === 0 ? "Same as last week" : (delta > 0 ? "+" : "") + delta + " vs last week"}</span>
      <svg aria-hidden="true" width="64" height="18" viewBox="0 0 64 18">
        <polyline
          points={points}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function Pulse({
  cards,
  now,
  push,
  lens,
  pick,
}: {
  cards: Card[];
  now: number;
  push: number;
  lens: Lens | null;
  pick: (lens: Lens | null) => void;
}) {
  const history = historyCounts(cards, now);
  const chips: [Lens, string, number, string][] = [
    ["push", push === 1 ? "Needs a push" : "Need a push", push, "Late, stalled or failed"],
    [
      "queued",
      "Awaiting pickup",
      cards.filter((c) => c.stoppedAt === undefined && status(c) === "queued").length,
      "Answer or task sent",
    ],
    [
      "received",
      "In progress",
      cards.filter((c) => c.stoppedAt === undefined && status(c) === "received").length,
      "Agent acknowledged",
    ],
  ];
  return (
    <div className="pulse-chips" role="group" aria-label="Team pulse">
      {chips.map(([kind, label, count, hint]) => (
        <button
          key={kind}
          className="pulse-chip"
          aria-pressed={lens === kind}
          onClick={() => pick(lens === kind ? null : kind)}
        >
          <span className="pulse-top">
            <b>{count}</b>
            {label}
          </span>
          {kind !== "push" && history ? (
            <Trend values={history.map((day) => day[kind])} />
          ) : (
            <span className="pulse-foot">{hint}</span>
          )}
        </button>
      ))}
    </div>
  );
}

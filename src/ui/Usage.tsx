import { useMemo, useState, type CSSProperties } from "react";
import { latest } from "../core.ts";
import {
  tokensIn,
  usageKinds,
  usageOf,
  type UsageKind,
  type UsageLimit,
  type UsageReport,
  type UsageSlice,
  type UsageTokens,
  type UsageView,
  type UsageWindow,
} from "../metrics.ts";
import { Modal, when, type Board } from "./common.tsx";
import { longDay, REST, useChartPage } from "./analytics/chart.ts";
import { DayBars } from "./analytics/DayBars.tsx";
import { Meters } from "./analytics/Meter.tsx";
import { Block, Tile, plural, useChartSetting } from "./analytics/Parts.tsx";
import { BurnLine } from "./analytics/BurnLine.tsx";
import "./analytics/review.css";
import "./analytics/usage.css";

type Split = "kind" | "agent";
const shades = ["var(--r-goal)", "var(--r-c1)", "var(--r-c4)", "var(--r-c2)", "var(--r-c3)", "var(--r-g2)"];
const colours: Record<UsageKind, string> = {
  scheduled: shades[1],
  card: shades[0],
  chat: shades[2],
  subagent: shades[4],
  other: REST,
};
const parts = [
  { key: "fresh", label: "Fresh input", colour: shades[0] },
  { key: "cached", label: "Read from cache", colour: shades[5] },
  { key: "output", label: "Output", colour: shades[1] },
] as const;
const percent = (n: number) => (n > 99 && n < 100 ? ">99%" : n > 0 && n < 1 ? "<1%" : Math.round(n) + "%");
const share = (part: number, all: number) => (all ? percent((part / all) * 100) : "–");
const exact = (n: number) => n.toLocaleString();
const tokens = (n: number) => {
  const unit =
    n >= 1e9
      ? ([1e9, "B"] as const)
      : n >= 1e6
        ? ([1e6, "M"] as const)
        : n >= 1e3
          ? ([1e3, "K"] as const)
          : null;
  if (!unit) return String(Math.round(n));
  const value = n / unit[0];
  return Number(value.toFixed(value >= 10 ? 0 : 1)) + unit[1];
};
function span(ms: number) {
  const min = Math.round(Math.max(ms, 0) / 60000);
  if (min >= 1440) return Math.floor(min / 1440) + "d " + Math.floor((min % 1440) / 60) + "h";
  if (min >= 60) return Math.floor(min / 60) + "h " + (min % 60) + "m";
  if (min < 1) return Math.round(Math.max(0, ms) / 1000) + "s";
  return min + "m";
}
type Field = "day" | "agents" | "agentRows" | "kinds" | "models" | "jobs" | "runs" | "period" | "tokens";
type Pick = (field: Field, key?: string) => void;

export function Usage({ b }: { b: Board }) {
  const [window, setWindow] = useChartSetting<UsageWindow>("usage.window", 7);
  const [split, setSplit] = useChartSetting<Split>("usage.split", "kind");
  const [selection, set] = useState<{ field: Field; key: string } | null>(null);
  const pick: Pick = (field, key = "") => set({ field, key });
  const minute = Math.floor(b.now / 60000);
  const v = useMemo(
    () => usageOf(b.s, window === 30 ? 30 : 7, Date.now()),
    [b.s, b.s.version, minute, window],
  );
  const page = useChartPage("usage:" + v.window);
  const total = tokensIn(v.total);
  const limits = v.limits.filter((l) => l.resetAt > b.now);
  return (
    <main ref={page} className="page">
      <div className="page-inner wide review usage">
        <header className="page-head review-head">
          <div>
            <div className="r-page-title">
              <h1>Usage</h1>
              <button onClick={() => b.go("review")}>Review →</button>
            </div>
            <p>Tokens, calls and limits reported by your agents.</p>
          </div>
          <div className="seg" role="group" aria-label="How far back">
            {([7, 30] as const).map((w) => (
              <button key={w} aria-pressed={v.window === w} onClick={() => setWindow(w)}>
                {w} days
              </button>
            ))}
          </div>
        </header>
        <Block
          title="Subscription limits"
          note={
            limits.length
              ? "Latest readings by agent. The dashed projection uses the recent rate between readings."
              : "No current limits reported."
          }
        >
          {limits.length > 0 && (
            <div className="u-limits">
              {limits.map((limit, i) => (
                <LimitCard key={limit.key} limit={limit} i={i} now={b.now} />
              ))}
            </div>
          )}
        </Block>
        {!v.reports.length ? (
          <Block
            title="Tokens per day"
            note={
              "No usage reports in the last " +
              v.window +
              " days. Token counts appear when a worker submits usage for a model call."
            }
          >
            {!v.since && (
              <button className="btn secondary" onClick={() => b.show("connect")}>
                Connect an agent
              </button>
            )}
          </Block>
        ) : (
          <>
            <Tiles view={v} pick={pick} />
            <Block
              title="Tokens per day"
              note={`Total tokens by ${split === "agent" ? "agent" : "kind of work"}. Select a day to inspect its reports.`}
              aside={
                <div className="seg small" role="group" aria-label="Split by">
                  {(["kind", "agent"] as const).map((s) => (
                    <button key={s} aria-pressed={split === s} onClick={() => setSplit(s)}>
                      {s === "kind" ? "By kind" : "By agent"}
                    </button>
                  ))}
                </div>
              }
            >
              <DayChart view={v} split={split} pick={pick} />
            </Block>
            <div className="r-pair">
              <Block title="By kind of work" note="Work type reported for each call.">
                <SliceMeters slices={v.kinds} onPick={(k) => pick("kinds", k)} />
              </Block>
              <Block title="By agent" note="Each agent’s reported token use.">
                <SliceMeters slices={v.agentRows} onPick={(k) => pick("agentRows", k)} />
              </Block>
            </div>
            <Block
              title="Scheduled jobs"
              note={
                v.jobs.length
                  ? "Highest token totals by job and agent."
                  : "No named jobs reported in this period."
              }
            >
              {v.jobs.length > 0 && (
                <ul className="r-rows">
                  {v.jobs.slice(0, 10).map((j) => (
                    <li className="r-row u-row" key={j.key}>
                      <button className="r-row-main" onClick={() => pick("jobs", j.key)}>
                        <span className="r-row-title">{j.name}</span>
                        <span className="r-row-meta">
                          {j.owner} ·{" "}
                          {j.runs
                            ? plural(j.runs, "run") + " · " + tokens(tokensIn(j.tokens) / j.runs) + " a run"
                            : plural(j.tokens.calls, "call")}{" "}
                          · {tokens(j.tokens.fresh)} fresh
                        </span>
                      </button>
                      <Amount
                        value={tokensIn(j.tokens)}
                        note={total ? share(tokensIn(j.tokens), total) + " of all" : ""}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Block>
            <Block
              title="Biggest single runs"
              note={
                v.runs.length
                  ? "Reports grouped by agent and session, within this period."
                  : "No session IDs reported in this period."
              }
            >
              {v.runs.length > 0 && (
                <ul className="r-rows">
                  {v.runs.slice(0, 10).map((r) => (
                    <li className="r-row u-row" key={r.key}>
                      <button className="r-row-main" onClick={() => pick("runs", r.key)}>
                        <span className="r-row-title">{r.title}</span>
                        <span className="r-row-meta">
                          {[
                            r.owner,
                            usageKinds[r.kind],
                            when(r.at),
                            plural(r.tokens.calls, "call"),
                            tokens(r.tokens.fresh) + " fresh",
                          ].join(" · ")}
                        </span>
                      </button>
                      <Amount
                        value={tokensIn(r.tokens)}
                        note={tokens(tokensIn(r.tokens) / r.tokens.calls) + " a call"}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Block>
            <Block title="By model" note="Fresh input, cached input and output by model.">
              <SliceMeters slices={v.models} onPick={(k) => pick("models", k)} />
            </Block>
          </>
        )}
        {v.since && (
          <p className="r-updated">
            Local days. First usage report on {longDay(v.since)}. Totals include only calls reported to this
            board.
          </p>
        )}
        {selection && (
          <Breakdown
            view={v}
            b={b}
            field={selection.field}
            selected={selection.key}
            close={() => set(null)}
          />
        )}
      </div>
    </main>
  );
}

function LimitCard({ limit: l, i, now }: { limit: UsageLimit; i: number; now: number }) {
  const elapsed = Math.max(0, Math.min(100, ((now - l.start) / (l.resetAt - l.start)) * 100));
  const hot = l.runsOutAt != null || l.usedPercent - elapsed > 10 || l.usedPercent >= 100;
  const projection =
    l.usedPercent >= 100
      ? "Limit reached."
      : l.runsOutAt != null && l.runsOutAt <= now
        ? "The projected limit time has passed. Check for a newer reading."
        : l.runsOutAt != null
          ? "At the last measured pace, projected to reach 100% by " + when(l.runsOutAt) + "."
          : l.atReset != null
            ? "At the last measured pace, about " + percent(l.atReset) + " by reset."
            : "Waiting for more readings to estimate pace.";
  return (
    <div className={"r-panel u-limit" + (hot ? " hot" : "")} style={{ "--i": i } as CSSProperties}>
      <div className="u-limit-head">
        <span className="r-tile-label">
          {l.owner} · {l.name}
        </span>
        <span className="u-limit-value">
          {percent(l.usedPercent)}
          <small> used</small>
        </span>
      </div>
      <div
        className="u-track"
        role="img"
        aria-label={percent(l.usedPercent) + " used with " + percent(elapsed) + " of the time gone"}
      >
        <span className="u-fill" style={{ width: l.usedPercent + "%" }} />
        <span className="u-even" style={{ left: elapsed + "%" }} title={"Even pace · " + percent(elapsed)} />
      </div>
      <p className="u-limit-line">
        Resets {when(l.resetAt)} in {span(l.resetAt - now)}. An even pace would be {percent(elapsed)}.
      </p>
      <p className={"u-limit-pace" + (hot ? " hot" : "")}>{projection}</p>
      <BurnLine limit={l} />
      <p className="r-foot">Last reading · {when(l.at)}</p>
    </div>
  );
}
function Tiles({ view: v, pick }: { view: UsageView; pick: Pick }) {
  const n = tokensIn(v.total);
  const input = v.total.cached + v.total.fresh;
  const active = v.days.filter((d) => d.reports.length).length;
  const today = v.days.at(-1)!;
  return (
    <div className="r-tiles">
      <Tile
        i={0}
        label={v.window + " days"}
        value={tokens(n)}
        sub={tokens(n / active) + " per reporting day"}
        onClick={() => pick("period")}
      />
      <Tile
        i={1}
        label="Today"
        value={today.reports.length ? tokens(tokensIn(today.tokens)) : "–"}
        sub={today.reports.length ? "so far, local time" : "No reports"}
        onClick={() => pick("day", today.day)}
      />
      {parts.map((p, i) => (
        <Tile
          key={p.key}
          i={i + 2}
          label={p.label}
          value={tokens(v.total[p.key])}
          sub={
            p.key === "output"
              ? plural(v.total.calls, "model call")
              : input
                ? share(v.total[p.key], input) + " of input"
                : "No input"
          }
          onClick={() => pick("tokens", p.key)}
        />
      ))}
    </div>
  );
}
function SliceMeters({ slices, onPick }: { slices: UsageSlice[]; onPick: (key: string) => void }) {
  return (
    <div className="r-panel">
      <Meters
        format={tokens}
        onPick={onPick}
        rows={slices.map((s) => ({
          key: s.key,
          label: s.label,
          parts: parts.map((p) => ({ ...p, value: s.tokens[p.key] })),
        }))}
      />
      <ul className="r-key">
        {parts.map((p) => (
          <li key={p.key}>
            <i style={{ background: p.colour }} />
            {p.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
function DayChart({ view: v, split, pick }: { view: UsageView; split: Split; pick: Pick }) {
  const series =
    split === "kind"
      ? v.kinds.map((k) => ({ key: k.key as string, label: k.label, colour: colours[k.key] }))
      : v.agents.slice(0, shades.length).map((a, i) => ({ key: a.key, label: a.label, colour: shades[i] }));
  const named = new Set(series.map((s) => s.key));
  if (split === "agent" && v.agents.length > series.length)
    series.push({ key: "*others", label: "Everyone else", colour: REST });
  return (
    <div className="r-panel">
      <DayBars
        format={tokens}
        height={190}
        label="Tokens the agents used each day"
        onDay={(day) => pick("day", day)}
        bars={v.days.map((d) => {
          const counts = split === "agent" ? d.byAgent : d.byKind;
          const segments = series.map((s) => ({
            ...s,
            value:
              s.key === "*others"
                ? [...d.byAgent].reduce((n, [k, x]) => (named.has(k) ? n : n + x), 0)
                : (counts.get(s.key) ?? 0),
          }));
          const top = segments
            .filter((s) => s.value > 0)
            .sort((a, b) => b.value - a.value)
            .slice(0, 3)
            .map((s) => s.label + " " + tokens(s.value));
          return {
            day: d.day,
            segments,
            note: d.reports.length
              ? [tokens(tokensIn(d.tokens)) + " in all", ...top].join(" · ")
              : "No reports",
          };
        })}
      />
      <ul className="r-key">
        {series.map((k) => (
          <li key={k.key}>
            <button onClick={() => pick(split === "kind" ? "kinds" : "agents", k.key)}>
              <i style={{ background: k.colour }} />
              {k.label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
function Amount({ value, note }: { value: number; note: string }) {
  return (
    <span className="u-amount">
      <b>{tokens(value)}</b>
      {note && <small>{note}</small>}
    </span>
  );
}

function details(v: UsageView, field: Field, key: string): { title: string; reports: UsageReport[] } {
  if (field === "day")
    return { title: longDay(key), reports: v.days.find((d) => d.day === key)?.reports ?? [] };
  if (field === "period") return { title: "Last " + v.window + " days", reports: v.reports };
  if (field === "tokens")
    return {
      title: parts.find((p) => p.key === key)!.label,
      reports: v.reports.filter((r) => r[key as keyof UsageTokens] > 0),
    };
  if (field === "agents" && key === "*others")
    return { title: "Everyone else", reports: v.agents.slice(shades.length).flatMap((a) => a.reports) };
  const found = v[field].find((s) => s.key === key);
  const title =
    field === "runs"
      ? v.runs.find((r) => r.key === key)?.title
      : field === "jobs"
        ? v.jobs.find((j) => j.key === key)?.name
        : found?.label;
  return { title: title ?? "Usage", reports: found?.reports ?? [] };
}

function Breakdown({
  view,
  b,
  field,
  selected,
  close,
}: {
  view: UsageView;
  b: Board;
  field: Field;
  selected: string;
  close: () => void;
}) {
  const { title, reports } = details(view, field, selected);
  const rows = [...reports].sort((a, b) => b.at - a.at);
  const [shown, show] = useState(40);
  const cards = new Map(b.s.cards.map((c) => [c.id, c]));
  const sum = (k: keyof UsageTokens | "calls") => rows.reduce((n, r) => n + r[k], 0);
  const total =
    field === "tokens" ? sum(selected as keyof UsageTokens) : rows.reduce((n, r) => n + tokensIn(r), 0);
  return (
    <Modal title={title} close={close}>
      {rows.length === 0 ? (
        <p>No matching reports.</p>
      ) : (
        <>
          <p>
            {exact(total)} {field === "tokens" ? title.toLowerCase() + " " : ""}tokens ·{" "}
            {plural(sum("calls"), "call")}
          </p>
          {field !== "tokens" && (
            <p className="hint">
              {parts.map((p) => exact(sum(p.key)) + " " + p.label.toLowerCase()).join(" · ")}
            </p>
          )}
          <ul className="r-rows r-details">
            {rows.slice(0, shown).map((r) => {
              const card = r.cardId ? cards.get(r.cardId) : null;
              const content = (
                <>
                  <span className="r-row-title">
                    {card ? latest(card).ask.title : (r.job ?? usageKinds[r.kind])}
                  </span>
                  <span className="r-row-meta">
                    {r.owner} · {r.model} · {when(r.at)}
                  </span>
                  <span className="r-row-meta">
                    {exact(r.fresh)} fresh · {exact(r.cached)} cached · {exact(r.output)} output
                  </span>
                  <span className="r-row-meta">
                    {[plural(r.calls, "call"), r.durationMs != null ? span(r.durationMs) : null, r.session]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </>
              );
              return (
                <li className="r-row" key={r.owner + "/" + r.id}>
                  {card ? (
                    <button
                      className="r-row-main"
                      onClick={() => {
                        close();
                        b.open(card);
                      }}
                    >
                      {content}
                      <span className="r-open-card">Open card →</span>
                    </button>
                  ) : (
                    <div className="r-row-main">{content}</div>
                  )}
                </li>
              );
            })}
          </ul>
          {rows.length > shown && (
            <button className="btn plain" onClick={() => show((n) => n + 40)}>
              Show more reports
            </button>
          )}
        </>
      )}
    </Modal>
  );
}

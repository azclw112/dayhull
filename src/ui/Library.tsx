import { useId } from "react";
import { localDate, type Brief } from "../brief.ts";
import { type Board } from "./common.tsx";
import { DayDial } from "./DayDial.tsx";
import { clock } from "./common.tsx";
const fullDate = (value: string) =>
  new Date(value + "T12:00:00").toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

type BriefEntry = Brief & { issue: number };
const MASTHEAD = "The Morning";
const briefMonth = (date: string) =>
  new Date(date + "T12:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" });
const briefShort = (date: string) =>
  new Date(date + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
function sorted(b: Board): BriefEntry[] {
  return (b.s.briefs || [])
    .map((entry, i) => ({ ...entry, issue: i + 1 }))
    .sort((a, c) => c.date.localeCompare(a.date));
}
export function BriefMark({ b }: { b: Board }) {
  const latest = sorted(b)[0];
  if (!latest) return null;
  const today = latest.date === localDate(b.now),
    fresh = today && !b.seenBriefs.includes(latest.date);
  return (
    <button
      className={`brief-mark${fresh ? " fresh" : ""}`}
      onClick={() => b.go("library", latest.date)}
      aria-label={`${MASTHEAD}, issue ${latest.issue}${fresh ? ", unread" : today ? "" : ", the last issue"}`}
    >
      <span className="brief-mark-swing" aria-hidden>
        <span className="brief-mark-pin" />
        <span className="brief-mark-thread" />
        <span className="brief-mark-print">
          <span className="brief-mark-cover">
            <Print date={latest.date} />
            <span className="brief-mark-head">{MASTHEAD}</span>
          </span>
          <span className="brief-mark-caption">No. {latest.issue}</span>
          {fresh && <span className="brief-mark-glow" />}
        </span>
      </span>
    </button>
  );
}

function MagCover({ issue, date, size }: { issue: number; date: string; size: "large" | "shelf" }) {
  return (
    <span className={"mag mag-shown " + size}>
      <Print date={date} />
      <span className="mag-head" aria-hidden>
        {MASTHEAD}
      </span>
      <span className="mag-foot" aria-hidden>
        <span>No. {issue}</span>
        <span>{briefShort(date)}</span>
      </span>
    </span>
  );
}
function PagerLink({ entry, dir, open }: { entry: BriefEntry; dir: "older" | "newer"; open: () => void }) {
  return (
    <button className={`issue-pager-link ${dir}`} onClick={open}>
      <span className="issue-pager-thumb">
        <Print date={entry.date} />
      </span>
      <span className="issue-pager-text">
        <span>{dir === "older" ? "‹ Previous" : "Next ›"}</span>
        <b>
          No. {entry.issue} · {briefShort(entry.date)}
        </b>
      </span>
    </button>
  );
}

function Latest({ entry, fresh, open }: { entry: BriefEntry; fresh: boolean; open: () => void }) {
  return (
    <section className="mag-latest">
      <button
        className="mag-latest-cover"
        onClick={open}
        aria-label={`Read issue ${entry.issue}, ${fullDate(entry.date)}`}
      >
        <MagCover issue={entry.issue} date={entry.date} size="large" />
      </button>
      <div className="mag-latest-text">
        <span className="issue-kicker">
          {fresh ? <b className="mag-new">New</b> : <b>Latest</b>} · No. {entry.issue}
        </span>
        <h2>{fullDate(entry.date)}</h2>
        <p className="mag-latest-lead">{entry.lead || "A light day."}</p>
        <span className="issue-credit">
          {entry.slots?.length ? entry.slots.length + " planned" : "No timed items"}
        </span>
        <button className="btn primary" onClick={open}>
          Read the issue
        </button>
      </div>
    </section>
  );
}

export function Library({ b, date }: { b: Board; date?: string }) {
  const board = b,
    list = sorted(b);
  const i = list.findIndex((x) => x.date === date);
  const entry = list[i],
    older = list[i + 1],
    newer = list[i - 1];
  if (entry)
    return (
      <main className="page issue-page">
        <article className="page-inner wide issue">
          <button className="back" onClick={() => b.go("library")}>
            ‹ All issues
          </button>
          <header className="issue-head">
            <MagCover issue={entry.issue} date={entry.date} size="large" />
            <div className="issue-title">
              <span className="issue-kicker">
                <b>{MASTHEAD}</b> · No. {entry.issue} · {clock(entry.at)}
              </span>
              <h1>{fullDate(entry.date)}</h1>
              <div className="issue-note">
                <p>{entry.lead}</p>
              </div>
              <span className="issue-credit">Goal · {entry.goal}</span>
            </div>
          </header>
          <section className="issue-day">
            <h2 className="issue-label">Your day</h2>
            <DayDial slots={entry.slots || []} date={entry.date} now={b.now} />
            {!entry.slots?.length && <p className="hint">No planned times for this issue.</p>}
          </section>
          {entry.sections.map((s, i) => (
            <section key={i} className="issue-section">
              <h2 className="issue-label">{s.title}</h2>
              <p>{s.text}</p>
            </section>
          ))}
          <nav className="issue-pager" aria-label="Other issues">
            {older ? (
              <PagerLink entry={older} dir="older" open={() => b.go("library", older.date)} />
            ) : (
              <span />
            )}
            <button className="btn plain" onClick={() => b.go("library")}>
              All issues
            </button>
            {newer ? (
              <PagerLink entry={newer} dir="newer" open={() => b.go("library", newer.date)} />
            ) : (
              <span />
            )}
          </nav>
        </article>
      </main>
    );
  const [latest, ...rest] = list;
  const months: [string, BriefEntry[]][] = [];
  for (const b of rest) {
    const month = briefMonth(b.date);
    const shelf = months.at(-1);
    if (shelf?.[0] === month) shelf[1].push(b);
    else months.push([month, [b]]);
  }
  return (
    <main className="page">
      <div className="page-inner wide library">
        <header className="page-head">
          <h1>Library</h1>
          <p>
            <span className="mag-name">{MASTHEAD}</span> · Daily briefs from your planner.
          </p>
        </header>
        {!latest ? (
          <p className="team-empty">
            Ask your planner to prepare a brief using PLANNER.md. Each issue keeps the goal and plan for that
            day.
          </p>
        ) : (
          <>
            <Latest
              entry={latest}
              fresh={latest.date === localDate(b.now) && !b.seenBriefs.includes(latest.date)}
              open={() => b.go("library", latest.date)}
            />
            {months.map(([month, entries]) => (
              <section key={month} className="mag-month">
                <h2 className="issue-label">{month}</h2>
                <ul className="mag-shelf">
                  {entries.map((b) => (
                    <li key={b.date}>
                      <button
                        className="mag-shelf-item"
                        onClick={() => board.go("library", b.date)}
                        aria-label={`Issue ${b.issue}, ${fullDate(b.date)}`}
                      >
                        <MagCover issue={b.issue} date={b.date} size="shelf" />
                        <span className="mag-shelf-lead">{b.lead || "A light day."}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </div>
    </main>
  );
}

function Print({ date }: { date: string }) {
  const id = useId(),
    n = Number(date.slice(-2));
  const [sky, haze, middle, water, ink] = [
    ["#6698b4", "#f4dac2", "#7d9bac", "#6aa6ac", "#18394a"],
    ["#eda077", "#f9d79c", "#bd7964", "#438897", "#243d55"],
    ["#7772a5", "#ffc3a5", "#876e90", "#526c8d", "#1b2b48"],
    ["#609fa6", "#f6d5aa", "#649592", "#5a8b8b", "#163d43"],
  ][n % 4];
  const sun = 406 + (n % 5) * 60;
  return (
    <svg className="print" viewBox="225 -170 600 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id={id + "sky"} x2="0" y2="1">
          <stop stopColor={sky} />
          <stop offset="1" stopColor={haze} />
        </linearGradient>
        <linearGradient id={id + "sea"} x2="0" y2="1">
          <stop stopColor={water} />
          <stop offset="1" stopColor={ink} />
        </linearGradient>
      </defs>
      <rect y="-175" width="1050" height="445" fill={"url(#" + id + "sky)"} />
      <circle cx={sun} cy="126" r="79" fill="#fff3cd" />
      <path
        fill={haze}
        opacity=".35"
        d="M142 83l173-7 46 3-30 4zm473 38 134-12 167 15H563zM29 163l106-19 171 18H39z"
      />
      <path
        fill={middle}
        opacity=".55"
        d="M0 265V149l99 30 39-2 197 54 87 4 116-36 58 26 44-1 75 29 141-77 194-39v138z"
      />
      <path fill={middle} d="M0 260V196l145 22 82 13 130 27zm548 0 102-17 72-31 63-4 144-57 121-77v195z" />
      <rect y="260" width="1050" height="376" fill={"url(#" + id + "sea)"} />
      <path
        fill={ink}
        d="M0 290V170l105 38 62 32 155 32-76 9zm1050 27-209-34-72-6 69-22 35 1 101-64 76-20z"
      />
      <g stroke={haze} strokeWidth={2} opacity=".2">
        {Array.from({ length: 60 }, (_, i) => {
          const left = 184 + ((i * 193) % 650),
            y = 276 + ((i * 379) % 350);
          return <path key={i} d={"M" + left + " " + y + " h" + (16 + (i % 7) * 9)} />;
        })}
      </g>
      <g fill="#fbe8bf" opacity=".8">
        {Array.from({ length: 51 }, (_, i) => (
          <rect
            key={i}
            x={sun - 54 + Math.sin(7 * i) * 47}
            y={266 + i * 6}
            width={90 - i * 1.6}
            height={(i % 3) + 1}
            rx="2"
            opacity={1 - i / 53}
          />
        ))}
      </g>
      <g
        fill="none"
        stroke={ink}
        strokeWidth="3"
        strokeLinecap="round"
        transform={"translate(" + (n % 2 ? 325 : 656) + " 34)"}
      >
        <path d="M0 0q13-7 23 5 5-12 24-12M59 22q10-7 17 2 4-9 16-11M-22 32q7-4 13 1 4-8 12-8" />
      </g>
      <g transform={"translate(" + (n % 2 ? 650 : 420) + " 227) scale(1.33)"}>
        <path d="M-66 109h125l-22 16h-88z" fill={ink} />
        <path d="M-49 104 8-11 0 99Z" fill="#fff2d6" />
        <path d="M14 12q-3 62 33 90l-38-3Z" fill={haze} />
        <path d="M-80 134h116m-60 6h50" stroke={ink} opacity=".55" strokeWidth="4" />
      </g>
    </svg>
  );
}

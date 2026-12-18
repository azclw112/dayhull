import { useState, useMemo } from "react";
import { DayFlow } from "./DayFlow.tsx";
import { Print, coverName } from "./briefs/Print.tsx";
import { SectionIcon } from "./briefs/Icons.tsx";
import { sectionBlocks, sectionKind, move, morningParts } from "./briefs/sections.ts";
import { FocusPart, MorningSection } from "./briefs/MorningParts.tsx";
import { Section, type PartWithContent } from "./briefs/Section.tsx";
import { Contents, useReadingPosition, type Part } from "./briefs/Contents.tsx";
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
  const [latest, before] = sorted(b);
  if (!latest) return null;
  const today = latest.date === localDate(b.now),
    fresh = today && !b.seenBriefs.includes(latest.date);
  return (
    <button
      className={`brief-mark${fresh ? " fresh" : ""}`}
      onClick={() => b.go("library", latest.date)}
      aria-label={`${MASTHEAD}, issue ${latest.issue}${fresh ? ", unread" : today ? "" : ", the last issue"}`}
    >
      <span className="brief-mark-stack" aria-hidden>
        {before && (
          <span className="brief-mini underneath">
            <Print date={before.date} />
            <span className="brief-mini-head">{MASTHEAD}</span>
          </span>
        )}
        <span className="brief-mini front">
          <Print date={latest.date} />
          <span className="brief-mini-head">{MASTHEAD}</span>
        </span>
        {fresh && <span className="brief-mark-glow" />}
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
          {entry.slots?.length ? entry.slots.length + " planned" : "No timed items"} · Cover by DayHull ·{" "}
          {coverName(entry.date)}
        </span>
        <button className="btn primary" onClick={open}>
          Read the issue
        </button>
      </div>
    </section>
  );
}

function Issue({
  entry,
  older,
  newer,
  b,
}: {
  entry: BriefEntry;
  older?: BriefEntry;
  newer?: BriefEntry;
  b: Board;
}) {
  const page = useReadingPosition("issue-" + entry.date);
  const [dial, change] = useState(false);
  const { sections, asides } = useMemo(() => {
    const asides = entry.coverage ? [entry.coverage] : [];
    const sections: PartWithContent[] = [];
    entry.sections.forEach((section, index) => {
      const parsed = sectionBlocks(section.text);
      asides.push(...parsed.asides);
      const kind = section.kind ?? (section.handoff ? "handoff" : sectionKind(section.title));
      if (parsed.blocks.length || section.cardId || section.handoff)
        sections.push({
          id: "part-" + index,
          title: section.title,
          kind,
          section,
          index,
          blocks: parsed.blocks,
        });
    });
    return { sections, asides };
  }, [entry.coverage, entry.sections]);
  const focus = sections.find((part) => part.kind === "focus");
  const remaining = sections.filter((part) => part !== focus);
  const { morning } = entry;
  const structured = morning ? morningParts(morning) : [];
  const parts: Part[] = [
    ...(morning?.focus ? [move] : focus ? [focus] : []),
    { id: "part-day", title: "Your day", kind: "day" },
    ...structured,
    ...remaining,
  ];
  if (asides.length) parts.push({ id: "part-about", title: "About this issue", kind: "about" });
  const schedule = { slots: entry.slots ?? [], date: entry.date, now: b.now };
  return (
    <main className="page issue-page" ref={page}>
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
            <span className="issue-credit">
              {!focus && !morning?.focus && <>Goal · {entry.goal} · </>}Cover by DayHull ·{" "}
              {coverName(entry.date)}
            </span>
          </div>
        </header>
        <div className="issue-body-grid">
          <Contents parts={parts} page={page} />
          <div className="issue-main">
            {focus && <Section entry={entry} part={focus} b={b} />}
            {morning?.focus && <FocusPart entry={entry} focus={morning.focus} b={b} />}
            <section id="part-day" className="issue-section k-day">
              <header className="issue-section-head">
                <span className="issue-icon">
                  <SectionIcon kind="day" />
                </span>
                <h2>Your day</h2>
                {schedule.slots.length > 0 && (
                  <div className="seg" role="group" aria-label="Schedule view">
                    <button aria-pressed={!dial} onClick={() => change(false)}>
                      Timeline
                    </button>
                    <button aria-pressed={dial} onClick={() => change(true)}>
                      Dial
                    </button>
                  </div>
                )}
              </header>
              {dial ? <DayDial {...schedule} /> : <DayFlow {...schedule} />}
            </section>
            {morning &&
              structured.map((part) => (
                <MorningSection key={part.id} entry={entry} part={part} morning={morning} b={b} />
              ))}
            {remaining.map((part) => (
              <Section key={part.id} entry={entry} part={part} b={b} />
            ))}
            {asides.length > 0 && (
              <aside id="part-about" className="issue-about k-about">
                <span className="issue-icon small">
                  <SectionIcon kind="about" size={14} />
                </span>
                <div>
                  {asides.map((note, i) => (
                    <p key={i}>{note}</p>
                  ))}
                </div>
              </aside>
            )}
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
          </div>
        </div>
      </article>
    </main>
  );
}

export function Library({ b, date }: { b: Board; date?: string }) {
  const page = useReadingPosition(date ? "opening" : "library");
  const list = sorted(b);
  if (date) {
    const i = list.findIndex((e) => e.date === date);
    if (i < 0)
      return (
        <main className="page">
          <div className="page-inner wide">
            <button className="back" onClick={() => b.go("library")}>
              ‹ All issues
            </button>
            <p className="team-empty">No issue for this date.</p>
          </div>
        </main>
      );
    return <Issue key={date} entry={list[i]} older={list[i + 1]} newer={list[i - 1]} b={b} />;
  }
  const [latest, ...rest] = list;
  const months: [string, BriefEntry[]][] = [];
  for (const b of rest) {
    const month = briefMonth(b.date);
    const shelf = months.at(-1);
    if (shelf?.[0] === month) shelf[1].push(b);
    else months.push([month, [b]]);
  }
  return (
    <main ref={page} className="page">
      <div className="page-inner wide library">
        <header className="page-head">
          <h1>Library</h1>
          <p>
            <span className="mag-name">{MASTHEAD}</span> · Daily briefs from your planner.{" "}
            {list.length > 0 && list.length + (list.length === 1 ? " issue." : " issues.")}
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
                  {entries.map((item) => (
                    <li key={item.date}>
                      <button
                        className="mag-shelf-item"
                        onClick={() => b.go("library", item.date)}
                        aria-label={`Issue ${item.issue}, ${fullDate(item.date)}`}
                      >
                        <MagCover issue={item.issue} date={item.date} size="shelf" />
                        <span className="mag-shelf-lead">{item.lead || "A light day."}</span>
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

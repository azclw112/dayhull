import { useState } from "react";
import { localDate } from "../../brief.ts";
import { latest, type Card } from "../../core.ts";
import { facts } from "../../engine/index.ts";
import { awayFromDay, dontMiss, eveningStarts, isEvening } from "../../quests.ts";
import { clock, type Board } from "../common.tsx";
import { SideQuestIcon } from "../icons.tsx";
import { CardMenu, type At } from "../Rows.tsx";
import { draggableCard } from "./Drag.tsx";
import { dayEnd } from "./plan.ts";

function missDay(day: string, now: number) {
  const today = localDate(now);
  if (day === today) return "today";
  if (day === localDate(dayEnd(now))) return "by tomorrow";
  const due = new Date(day + "T12:00:00");
  if (day < today) return "was due " + due.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return "by " + due.toLocaleDateString(undefined, { weekday: "long" });
}

function MissLine({ b, c, cards }: { b: Board; c: Card; cards: Card[] }) {
  const [at, setAt] = useState<At | null>(null);
  const miss = dontMiss(b.s, c, b.now);
  if (!miss) return null;
  const open = () => b.open(c, cards, "Don't miss");
  const title = latest(c).ask.title;
  const detail = [missDay(miss.day, b.now), miss.why, facts(c, b.s, b.now).minutes + " min"].join(" · ");
  return (
    <li
      data-row={"ask:" + c.id}
      onContextMenu={(e) => {
        if (e.shiftKey) return;
        e.preventDefault();
        setAt({ x: e.clientX, y: e.clientY });
      }}
    >
      <button
        className="miss-line"
        data-open
        onClick={open}
        title={title + " · " + detail}
        {...draggableCard(c)}
      >
        <span className="miss-label">Don't miss</span>
        <span className="miss-title">{title}</span>
        <span className="miss-sum">{detail}</span>
      </button>
      <CardMenu b={b} c={c} at={at} setAt={setAt} onOpen={open} />
    </li>
  );
}

export function MissLines({ b, cards }: { b: Board; cards: Card[] }) {
  if (!cards.length) return null;
  return (
    <ul className="miss-lines" aria-label="Don't miss">
      {cards.map((c) => (
        <MissLine key={c.id} b={b} c={c} cards={cards} />
      ))}
    </ul>
  );
}

export function SideLine({ b, cards }: { b: Board; cards: Card[] }) {
  if (!cards.length) return null;
  const open = cards.filter((c) => c.place !== "later" && !c.snooze);
  const evening = isEvening(b.now, b.s.eveningHour);
  const summary = !open.length
    ? "Set aside in Later"
    : evening
      ? "In Today this evening"
      : open.some((c) => awayFromDay(b.s, c, b.now))
        ? "Back in Today at " + clock(eveningStarts(b.now, b.s.eveningHour))
        : "Already in Today";
  return (
    <button
      className="later-line-btn side-line"
      onClick={() => b.go("side")}
      title="Side projects return in the evening. Urgent work still comes through."
    >
      <span className="lane-icon" aria-hidden>
        <SideQuestIcon />
      </span>
      <span className="later-line-title">Side quests</span>
      {open.length > 0 && <span className="lane-count">{open.length}</span>}
      <span className="later-line-sum">{summary}</span>
      <span className="chev" aria-hidden>
        ›
      </span>
    </button>
  );
}

import { useEffect, useRef, useState, type ReactNode } from "react";
import { latest, status, type Card } from "../core.ts";
import { facets } from "../filing.ts";
import { later, team } from "../engine/index.ts";
import { dayStart, byOwner, needsPush, search } from "./team/work.ts";
import { List, sweep } from "./team/Cards.tsx";
import { Pulse, type Lens } from "./team/Pulse.tsx";
import { Timeline } from "./team/Timeline.tsx";
import { Avatar, type Board } from "./common.tsx";
import { desktopState } from "./notifications/browser.ts";
import { useCenter } from "./notifications/useNotifications.ts";
import "./team/team.css";

function Section({
  title,
  cards,
  children,
  sub,
}: {
  title: string;
  cards: Card[];
  children: ReactNode;
  sub?: string;
}) {
  return (
    <section className="group">
      <h2 className="group-label">
        {title}
        <span className="team-count">{cards.length}</span>
      </h2>
      {sub && <p className="coming-sub">{sub}</p>}
      {children}
    </section>
  );
}

function Later({ b, cards }: { b: Board; cards: Card[] }) {
  const { prefs } = useCenter();
  const groups = later({ ...b.s, cards }, b.now);
  const reminders = cards.some((c) => c.snooze);
  return (
    <>
      {reminders && (
        <p className="coming-note">
          {DEMO
            ? "Reminders appear inside the demo."
            : prefs.desktop && desktopState() === "granted"
              ? "Keep DayHull open for desktop reminders."
              : "Reminders appear inside DayHull. Turn on desktop alerts in Settings to see them while another app is active."}
        </p>
      )}
      {groups.map((g) => (
        <Section
          key={g.label}
          cards={g.cards}
          title={g.label === "No date" ? "No way back yet" : g.label}
          sub={
            g.label === "No date"
              ? "Set a time to bring these back, or let them go."
              : g.label === "Waiting for a reply"
                ? "A new question from the agent brings the card back to New."
                : g.label === "Overdue"
                  ? "A date has passed while these cards were set aside."
                  : undefined
          }
        >
          <List b={b} cards={g.cards} later />
        </Section>
      ))}
    </>
  );
}

function Roster({ b, cards, owners }: { b: Board; cards: Card[]; owners: string[] }) {
  return (
    <section className="group">
      <h2 className="group-label">
        Everyone <span className="team-count">{owners.length}</span>
      </h2>
      <ul className="group-list">
        {owners.map((owner) => {
          const work = cards.filter((c) => c.owner === owner);
          const waiting = work.filter((c) => status(c) === "waiting").length;
          const carrying = work.filter((c) => ["queued", "received"].includes(status(c))).length;
          const done = work.filter((c) => (latest(c).finishedAt ?? 0) >= dayStart(b.now, -6)).length;
          return (
            <li key={owner} className="team-row">
              <button className="team-row-open" onClick={() => b.go("team", owner)}>
                <Avatar c={{ owner }} size={36} />
                <span className="ask-body">
                  <span className="ask-title">{owner}</span>
                  <span className="ask-why">
                    {[
                      carrying ? carrying + " in hand" : null,
                      waiting ? waiting + " with you" : null,
                      done ? done + " done in seven days" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Nothing open"}
                  </span>
                </span>
              </button>
              <button className="btn small plain" onClick={() => b.panel({ to: owner })}>
                Chat
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Teams({
  b,
  cards,
  lens,
  owners,
  reasons,
}: {
  b: Board;
  cards: Card[];
  lens: Lens | null;
  owners: string[];
  reasons: Map<number, string>;
}) {
  const work = team({ ...b.s, cards }, b.now).flatMap((g) => g.cards);
  const push = work.filter((c) => reasons.has(c.id));
  const stopped = work.filter((c) => c.stoppedAt !== undefined);
  const sections: [string, Card[], string][] = [
    ["Needs a push", push, "No missed check-ins, stalled handoffs or failed launches."],
    [
      "In their hands",
      work.filter((c) => c.stoppedAt === undefined && !reasons.has(c.id)),
      "Nothing else is with the team.",
    ],
  ];
  if (stopped.length) sections.push(["Stopped by you", stopped, ""]);
  const filtered: [string, Card[], string] = [
    lens === "push" ? "Needs a push" : lens === "received" ? "In progress" : "Awaiting pickup",
    lens === "push" ? push : work.filter((c) => c.stoppedAt === undefined && status(c) === lens),
    "No handoffs here.",
  ];
  return (
    <>
      {(lens ? [filtered] : sections).map(([title, items, empty]) => (
        <Section key={title} title={title} cards={items}>
          {items.length === 0 ? (
            <p className="team-empty">{empty}</p>
          ) : (
            byOwner(items).map(([owner, group]) => (
              <section key={owner} className="tm-bundle">
                <div className="tm-who">
                  <button onClick={() => b.go("team", owner)}>
                    <Avatar c={{ owner }} size={28} />
                    <b>{owner}</b>
                    <span>{group.length}</span>
                  </button>
                  {group.length > 1 && (
                    <button
                      className="btn small secondary"
                      data-sweep={owner}
                      onClick={() => sweep(b, group)}
                    >
                      Discuss all {group.length}
                    </button>
                  )}
                </div>
                <List cards={group} b={b} reasons={reasons} limit={4} />
              </section>
            ))
          )}
        </Section>
      ))}
      {!lens && owners.length > 0 && <Roster b={b} cards={cards} owners={owners} />}
    </>
  );
}

function Member({
  b,
  cards,
  reasons,
  owner,
}: {
  b: Board;
  cards: Card[];
  reasons: Map<number, string>;
  owner: string;
}) {
  const active = b.s.resume?.filter((j) => j.owner === owner && j.status === "running") ?? [];
  const push = cards.filter((c) => reasons.has(c.id));
  const columns: [string, Card[]][] = [
    ["With you", cards.filter((c) => status(c) === "waiting")],
    ["In progress", cards.filter((c) => c.stoppedAt === undefined && status(c) === "received")],
    ["Awaiting pickup", cards.filter((c) => c.stoppedAt === undefined && status(c) === "queued")],
    [
      "Done in the last seven days",
      cards
        .filter((c) => status(c) === "finished" && latest(c).finishedAt! >= dayStart(b.now, -6))
        .sort((a, b) => latest(b).finishedAt! - latest(a).finishedAt!),
    ],
  ];
  const stopped = cards.filter(
    (c) => c.stoppedAt !== undefined && ["queued", "received"].includes(status(c)),
  );
  if (stopped.length) columns.push(["Stopped by you", stopped]);
  return (
    <>
      {active.length > 0 && (
        <button className="btn small secondary tm-running" onClick={() => b.panel("working")}>
          {active.length} running now ›
        </button>
      )}
      {push.length > 0 && (
        <button className="btn small secondary tm-running" data-sweep={owner} onClick={() => sweep(b, push)}>
          {push.length === 1 ? "Discuss this handoff" : "Discuss all " + push.length + " stalled handoffs"}
        </button>
      )}
      <div className="tm-board">
        {columns.map(([label, group]) => (
          <Section key={label} title={label} cards={group}>
            {group.length ? (
              <List cards={group} b={b} reasons={reasons} />
            ) : (
              <p className="team-empty">Nothing here.</p>
            )}
          </Section>
        ))}
      </div>
    </>
  );
}

const modes = ["Overview", "Agenda", "Week"] as const;
export function PageView({ b, page, owner }: { b: Board; page: "team" | "later"; owner?: string }) {
  const [help, toggle] = useState(false);
  const [query, find] = useState("");
  const [area, select] = useState("");
  const [mode, view] = useState<(typeof modes)[number]>("Overview");
  const [lens, pick] = useState<Lens | null>(null);
  const root = useRef<HTMLElement>(null);
  const saved = page === "later";
  const all = saved
    ? later(b.s, b.now).flatMap((g) => g.cards)
    : b.s.cards.filter((c) => !owner || c.owner === owner);
  const areas = [
    ...new Set(
      all.flatMap((c) => {
        const area = facets(c).area;
        return area ? [area] : [];
      }),
    ),
  ].sort();
  const filtered = search(all, query, area);
  const owners = [...new Set([...b.s.cards, ...b.routes, ...(b.s.chats ?? [])].map((c) => c.owner))].sort();
  const roster = owners.filter(
    (name) =>
      filtered.some((c) => c.owner === name) ||
      (!area && name.toLowerCase().includes(query.trim().toLowerCase())),
  );
  const work = team({ ...b.s, cards: filtered }, b.now).flatMap((g) => g.cards);
  const reasons = needsPush(b.s, work, b.now);
  const shown = work.filter(
    (c) => !lens || (lens === "push" ? reasons.has(c.id) : c.stoppedAt === undefined && status(c) === lens),
  );
  const waiting = saved ? all.filter((c) => status(c) !== "waiting").length : 0;
  const undated = saved
    ? (later({ ...b.s, cards: all }, b.now).find((g) => g.label === "No date")?.cards.length ?? 0)
    : 0;

  useEffect(() => {
    find("");
    select("");
    pick(null);
    view("Overview");
    toggle(false);
    root.current?.scrollTo(0, 0);
  }, [owner]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.repeat ||
        document.querySelector(".has-panel,dialog[open],.quick-menu") ||
        (e.target as Element)?.closest?.("input,textarea,select,[contenteditable]")
      )
        return;
      const el = root.current;
      if (!el) return;
      const buttons = [...el.querySelectorAll<HTMLButtonElement>(".team-row[data-owner] .team-row-open")];
      const row = (e.target as Element)?.closest?.<HTMLElement>(".team-row[data-owner]");
      if (e.key === "j" || e.key === "k") {
        const index = buttons.findIndex((btn) => row?.contains(btn));
        const next =
          e.key === "j"
            ? Math.min(buttons.length - 1, index + 1)
            : index < 0
              ? buttons.length - 1
              : Math.max(index - 1, 0);
        buttons[next]?.focus();
      } else if (e.key === "?") toggle((v) => !v);
      else if (e.key === "Escape" && help) toggle(false);
      else if (e.key === "/") el.querySelector("input")?.focus();
      else if (e.key === "t") b.go("today");
      else if (row && ["d", "n", "l"].includes(e.key))
        row.querySelector<HTMLButtonElement>('[data-key="' + e.key + '"]')?.click();
      else if (e.key === "s" && row)
        (row.closest(".tm-bundle") ?? el).querySelector<HTMLButtonElement>("[data-sweep]")?.click();
      else return;
      e.preventDefault();
    }
    document.addEventListener("keydown", keys, true);
    return () => document.removeEventListener("keydown", keys, true);
  }, [b, help]);

  if (owner && !owners.includes(owner))
    return (
      <main className="page tm-page">
        <div className="page-inner wide">
          <button className="tm-back" onClick={() => b.go("team")}>
            ‹ Team
          </button>
          <p className="team-empty">No agent named {owner} is on this board.</p>
        </div>
      </main>
    );

  const subtitle = saved
    ? [
        all.length - waiting - undated + " with a date",
        waiting + " waiting for a reply",
        undated + " without a date",
      ].join(" · ")
    : owner
      ? [
          work.length + " in hand",
          reasons.size + (reasons.size === 1 ? " needs" : " need") + " a push",
          DEMO
            ? "Demo agent"
            : b.routes.some((r) => r.owner === owner)
              ? "Session linked"
              : "No session linked",
        ].join(" · ")
      : work.length +
        " open handoff" +
        (work.length === 1 ? "" : "s") +
        " · " +
        work.filter((c) => c.stoppedAt === undefined && status(c) === "queued").length +
        " awaiting pickup";
  return (
    <main className="page tm-page" ref={root}>
      <div className="page-inner wide">
        {owner && (
          <button className="tm-back" onClick={() => b.go("team")}>
            ‹ Team
          </button>
        )}
        <header className="page-head tm-head">
          {owner && <Avatar c={{ owner }} size={54} />}
          <div>
            <h1>{owner ?? (saved ? "Later" : "Your team")}</h1>
            <p>{subtitle}</p>
          </div>
          <div className="tm-controls">
            <button className="btn small plain" aria-expanded={help} onClick={() => toggle(!help)}>
              Shortcuts <kbd>?</kbd>
            </button>
            {saved ? (
              <button className="btn small secondary" onClick={() => b.show("settings")}>
                Notifications
              </button>
            ) : owner ? (
              <button className="btn small primary" onClick={() => b.panel({ to: owner })}>
                Chat with {owner}
              </button>
            ) : (
              <>
                <button className="btn small secondary" onClick={() => b.go("autopilot")}>
                  Autopilot
                </button>
                <button
                  className="btn small primary"
                  onClick={() => b.show(b.s.goal && !b.s.goalStale ? "task" : "goal")}
                >
                  New task
                </button>
              </>
            )}
          </div>
        </header>
        {help && (
          <div className="tm-keys">
            <span>
              <kbd>j</kbd> <kbd>k</kbd> Move through cards
            </span>
            <span>
              <kbd>Enter</kbd> Open
            </span>
            <span>
              <kbd>n</kbd> Nudge
            </span>
            <span>
              <kbd>l</kbd> {saved ? "Set a time" : "Change follow-up"}
            </span>
            <span>
              <kbd>d</kbd> Drop
            </span>
            <span>
              <kbd>z</kbd> Undo
            </span>
            {!saved && (
              <span>
                <kbd>s</kbd> Discuss group
              </span>
            )}
            <span>
              <kbd>/</kbd> Search
            </span>
            <span>
              <kbd>t</kbd> Today
            </span>
          </div>
        )}
        {!saved && !owner && (
          <Pulse cards={filtered} now={b.now} push={reasons.size} lens={lens} pick={pick} />
        )}
        <div className="tm-filters">
          <div className="seg">
            {modes.map((m) => (
              <button key={m} aria-pressed={mode === m} onClick={() => view(m)}>
                {m}
              </button>
            ))}
          </div>
          <input
            type="search"
            aria-label="Search cards and agents"
            placeholder="Search"
            value={query}
            onChange={(e) => find(e.target.value)}
          />
          {(areas.length > 0 || area) && (
            <select aria-label="Area" value={area} onChange={(e) => select(e.target.value)}>
              <option value="">All areas</option>
              {areas.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          )}
        </div>
        {mode !== "Overview" ? (
          <Timeline b={b} cards={saved ? filtered : shown} later={saved} week={mode === "Week"} />
        ) : owner ? (
          <Member b={b} owner={owner} cards={filtered} reasons={reasons} />
        ) : saved ? (
          filtered.length ? (
            <Later b={b} cards={filtered} />
          ) : (
            <p className="team-empty">
              {all.length
                ? "Nothing matches your filters."
                : "Nothing set aside. Press 2 on a card to choose a return time."}
            </p>
          )
        ) : (
          <Teams b={b} cards={filtered} owners={roster} lens={lens} reasons={reasons} />
        )}
        {!saved && !owner && (
          <div className="buttons">
            <button className="btn secondary" onClick={() => b.panel("working")}>
              Work in progress
            </button>
            <button className="btn plain" onClick={() => b.show("connect")}>
              Connect an agent
            </button>
          </div>
        )}
      </div>
    </main>
  );
}

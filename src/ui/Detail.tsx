import { useEffect, useRef, useState } from "react";
import { latest, status } from "../core.ts";
import { isSide } from "../quests.ts";
import { facts } from "../engine/index.ts";
import { Avatar, age, answered, estimate, ref, stateLabel, useDraft, when } from "./common.tsx";

import { CardMenu, nudge } from "./Rows.tsx";
import { ClockIcon, TargetIcon } from "./icons.tsx";

import { Timeline } from "./Timeline.tsx";
import { liveTurn, stopTurn, StopTurn } from "./StopTurn.tsx";
import { Markdown } from "./Markdown.tsx";
import { useLatest } from "./useLatest.ts";
import { Response, RecordBody, type Props } from "./Response.tsx";
import { Files, useAttachments } from "./Files.tsx";
import { modelName, ModelPicker, routingNote, useModel } from "./Controls.tsx";
import { variationCommand, variationText, type Attachment } from "../materials.ts";
import { facets } from "../filing.ts";

function Conversation({
  b,
  c,
  seed,
  offer,
  answer,
}: Pick<Props, "b" | "c" | "seed" | "answer"> & { offer: number }) {
  const { revision } = latest(c),
    key = c.id + "-" + revision + "-note";
  const [text, write] = useDraft(key, seed);
  const input = useRef<HTMLTextAreaElement>(null),
    thread = useRef<HTMLOListElement>(null);
  const active = !["dropped", "finished"].includes(status(c));
  const [preset, pick, clearModel] = useModel(b, c.owner, key);
  const files = useAttachments(c.owner, b.busy);
  const messages: {
    author: string;
    text: string;
    at: number;
    label?: string;
    modelPreset?: string;
    files?: Attachment[];
  }[] = [];
  for (const r of c.history) {
    if (!r.origin)
      messages.push({
        author: c.owner,
        at: r.askedAt,
        label: "Round " + r.revision,
        text: [r.ask.changed, r.ask.question].filter(Boolean).join("\n"),
      });
    if (r.answer)
      messages.push({
        author: "You",
        at: r.answeredAt!,
        text: answered(r),
        modelPreset: r.modelPreset,
        files: r.origin ? r.ask.files : "files" in r.answer ? r.answer.files : undefined,
        label: r.origin ? "Assignment" : r.answer.action === "change" ? "Changes requested" : "Answer",
      });
    if (r.receivedAt)
      messages.push({
        author: c.owner,
        at: r.receivedAt,
        text: "Picked up your " + (r.origin ? "task." : "answer."),
      });
    if (r.result) messages.push({ author: c.owner, at: r.finishedAt!, text: r.result, label: "Result" });
  }
  messages.push(...(c.notes || []));
  messages.sort((a, b) => a.at - b.at);
  useLatest(thread, messages.length, messages.at(-1)?.author === "You");
  const suggestions = [
    "What do you recommend?",
    "What happens if I wait?",
    ...(latest(c).ask.files ? ["Summarize the files for me."] : []),
  ];
  useEffect(() => {
    if (offer && !text)
      write(
        "Could you reduce this to a one-minute decision? Bring me your recommendation and the one thing I need to check.",
      );
    if (seed || offer) {
      input.current?.focus();
      input.current?.setSelectionRange(text.length, text.length);
    }
  }, [seed, offer]);
  return (
    <aside className="card-chat" aria-label="Conversation">
      <div className="chat-head">
        <Avatar c={c} size={29} />
        <div>
          <b>{c.owner}</b>
          <div>{stateLabel(c)}</div>
        </div>
        <Timeline b={b} card={c} />
      </div>
      <ol className="thread" ref={thread}>
        {messages.map((m, i) => (
          <li className={m.author === "You" ? "mine" : ""} key={i}>
            <div className="note-meta" title={when(m.at)}>
              {m.label || m.author} · {age(m.at, b.now)}
              {m.modelPreset ? " · " + modelName(m.modelPreset) : ""}
            </div>
            <div className="bubble">{m.author === "You" ? m.text : <Markdown text={m.text} />}</div>
            {m.files && <Files compact files={m.files} />}
          </li>
        ))}
      </ol>
      {status(c) === "waiting" && !c.notes?.length && !text && (
        <div className="chat-suggestions">
          {suggestions.map((s) => (
            <button
              type="button"
              key={s}
              onClick={() => {
                write(s);
                input.current?.focus();
              }}
            >
              {s}
            </button>
          ))}
        </div>
      )}
      {active && (
        <form
          className="composer"
          {...files.dropzone}
          onSubmit={async (e) => {
            e.preventDefault();
            if (files.loading || b.busy) return;
            if (!files.files && text.trim().toLowerCase() === "/stop") {
              const job = b.s.resume?.find(
                (j) => j.cardId === c.id && j.revision === revision && liveTurn(j),
              );
              if (!job) {
                b.toast({ text: "No linked turn is running on this card." });
                return;
              }
              if (await stopTurn(b, job)) write("");
              return;
            }
            const variation =
              status(c) === "waiting" && !files.files
                ? variationCommand(text, latest(c).ask.title)
                : undefined;
            if (variation) {
              if (
                await answer(
                  { action: "change", variations: variation, text: variationText(variation) },
                  preset,
                )
              )
                write("");
              return;
            }
            if (
              (text.trim() || files.files) &&
              (await b.submit({
                op: "note",
                ...ref(c),
                text: text.trim() || "See the attached files.",
                modelPreset: preset,
                files: files.files,
              }))
            ) {
              write("");
              files.clear();
              clearModel();
              b.toast({ text: "Note added for " + c.owner + "." });
            }
          }}
        >
          <textarea
            aria-label="Add a note"
            readOnly={b.busy}
            ref={input}
            rows={2}
            maxLength={4000}
            value={text}
            onChange={(e) => write(e.target.value)}
            placeholder={"Add a note for " + c.owner + "…"}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) e.currentTarget.form?.requestSubmit();
            }}
          />
          {files.list}
          <div className="send-line">
            {files.button}
            <ModelPicker b={b} owner={c.owner} value={preset} onChange={pick} />
            <button
              className="btn primary"
              disabled={b.busy || files.loading || (!text.trim() && !files.files)}
            >
              Add note
            </button>
          </div>
        </form>
      )}
    </aside>
  );
}

export function Detail(props: Props) {
  const { b, c } = props;
  const r = latest(c),
    a = r.ask,
    f = facts(c, b.s, b.now),
    phase = status(c);
  const [at, menu] = useState<{ x: number; y: number } | null>(null);
  const waiting = phase === "waiting",
    underway = phase === "queued" || phase === "received";
  const jobs = (b.s.resume ?? []).filter(
    (job) =>
      job.cardId === c.id &&
      job.revision === r.revision &&
      liveTurn(job) &&
      (job.status !== "pending" || phase !== "received" || !["answer", "assign"].includes(job.event)),
  );
  const { area, stream, matter } = facets(c);
  const [offer, request] = useState(0);
  return (
    <main className="card-screen">
      <div className="card-layout">
        <article
          className="card"
          onContextMenu={(e) => {
            if (window.getSelection()?.toString() || (e.target as Element).closest("input,textarea,button"))
              return;
            e.preventDefault();
            menu({ x: e.clientX, y: e.clientY });
          }}
        >
          <header className="card-head">
            <div className="card-chips">
              <span className="card-id">#{c.id}</span>
              {area && (
                <span className="focus-kind">{[area, stream, matter].filter(Boolean).join(" / ")}</span>
              )}
              {waiting && b.s.moveId === c.id && <span className="move-tag">Today’s move</span>}
              <span className="card-chip-note">{waiting ? estimate(c, b.s, b.now) : stateLabel(c)}</span>
              {waiting && isSide(b.s, c) && (
                <button type="button" className="lane-chip" onClick={() => b.go("side")}>
                  Side quest
                </button>
              )}
              {waiting && c.missBy && (
                <button
                  type="button"
                  className="lane-chip"
                  onClick={() => b.show({ type: "miss", ...ref(c) })}
                >
                  Don’t miss · {c.missBy}
                </button>
              )}
              {a.highStakes && <span className="card-due late">High stakes</span>}
            </div>
            <div className="card-title-row">
              <h1 tabIndex={-1} className="card-title">
                {a.title}
              </h1>
              <div className="quick card-more">
                <CardMenu b={b} c={c} at={at} setAt={menu} />
              </div>
            </div>
            {a.changed && (
              <p className="card-stopped">
                <strong>What changed</strong> · {a.changed}
              </p>
            )}
            {a.brief && <Markdown className="card-brief" text={a.brief} />}
            {waiting && (
              <p className="impact-line">
                <TargetIcon />
                <span>{b.s.moveId === c.id ? b.s.moveWhy || f.why : f.why}</span>
              </p>
            )}
            {f.blockedBy && waiting && <p className="card-stopped">Waiting on {f.blockedBy}</p>}
          </header>
          {(waiting || underway) &&
            jobs.map((j) => (
              <div className="card-delivery" key={j.id}>
                <span>
                  {j.cancelRequestedAt
                    ? "Stopping " + c.owner + "…"
                    : j.status === "pending"
                      ? "Queued for " + c.owner
                      : (DEMO ? "Demo · " : "") + c.owner + " is working"}
                  {j.modelPreset ? " · " + modelName(j.modelPreset) : ""}
                </span>
                <StopTurn b={b} job={j} />
              </div>
            ))}
          {waiting && c.stoppedAt !== undefined && (
            <p className="hint">You stopped this turn. Send a new note or an answer to continue.</p>
          )}
          {waiting ? (
            c.snooze ? (
              <section className="card-result">
                <p>{a.question}</p>
                <p className="hint">Set to return {when(c.snooze.until)}</p>
                <div className="buttons">
                  <button className="btn secondary" onClick={() => b.move(c, "today")}>
                    Bring back to Today
                  </button>
                </div>
              </section>
            ) : (
              <Response {...props} />
            )
          ) : (
            <>
              <section className="card-result">
                <div className="ask-panel-kind">{r.origin ? "Your assignment" : "Your answer"}</div>
                <p>{r.answer ? answered(r) : "No decision recorded"}</p>
                {r.origin && <Files files={a.files} />}
                {underway && (
                  <div className="card-owner">
                    <Avatar c={c} />
                    <span>
                      {phase === "queued" || c.stoppedAt !== undefined
                        ? routingNote(b, c.owner, c)
                        : c.owner + " picked this up " + age(r.receivedAt!, b.now)}
                    </span>
                    {!jobs.length && (
                      <button className="card-chase" onClick={() => nudge(b, c)}>
                        {c.stoppedAt !== undefined ? "Resume" : "Nudge"}
                      </button>
                    )}
                  </div>
                )}
                {underway &&
                  phase === "received" &&
                  b.s.resume
                    ?.slice()
                    .reverse()
                    .find((j) => j.cardId === c.id && j.revision === r.revision)?.status === "failed" && (
                    <p className="validation">{routingNote(b, c.owner, c)}</p>
                  )}
                {r.modelPreset && <p className="hint">Model · {modelName(r.modelPreset)}</p>}
                {c.stoppedAt === undefined && c.progress && underway && <p className="hint">{c.progress}</p>}
                {c.stoppedAt === undefined && c.checkAt && underway && (
                  <p className="hint">Check back {when(c.checkAt)}</p>
                )}
                {phase === "dropped" && (
                  <button className="btn secondary" onClick={() => b.submit({ op: "restore", ...ref(c) })}>
                    Restore card
                  </button>
                )}
              </section>
              {r.result && (
                <section className="card-section">
                  <h2 className="card-section-title">Result from {c.owner}</h2>
                  <Markdown className="finished-text" text={r.result} />
                </section>
              )}
            </>
          )}
          {waiting && (
            <div className="buttons decide-later">
              <button className="btn plain" onClick={() => b.show({ type: "postpone", ...ref(c) })}>
                <ClockIcon /> Later…
              </button>
              {c.place !== "today" && c.place !== "first" && (
                <button className="btn plain" onClick={() => b.move(c, "today")}>
                  Keep in Today
                </button>
              )}
              {(c.postponements ?? 0) >= 3 && (
                <button className="btn plain" onClick={() => request((n) => n + 1)}>
                  Ask for a simpler decision
                </button>
              )}
            </div>
          )}
          {!r.origin && (
            <section className="card-section">
              <h2 className="card-section-title">Why this matters</h2>
              <dl className="facts">
                <dt>Goal</dt>
                <dd>
                  {r.goalAtAsk}
                  {r.goalAtAsk !== b.s.goal && " (at the time)"}
                </dd>
                {(!waiting || a.why !== f.why) && (
                  <>
                    <dt>Impact</dt>
                    <dd>{a.why}</dd>
                  </>
                )}
                <dt>If it waits</dt>
                <dd>{a.ifWaits}</dd>
                {a.unlocks && (
                  <>
                    <dt>Unblocks</dt>
                    <dd>{a.unlocks}</dd>
                  </>
                )}
                {a.answerBy && (
                  <>
                    <dt>Answer by</dt>
                    <dd>{when(Date.parse(a.answerBy))}</dd>
                  </>
                )}
                {a.due && (
                  <>
                    <dt>Due</dt>
                    <dd>{when(Date.parse(a.due))}</dd>
                  </>
                )}
              </dl>
            </section>
          )}
          {!!a.evidence?.length && (
            <section className="card-section">
              <h2 className="card-section-title">Evidence</h2>
              <dl className="facts">
                {a.evidence.map((e, i) => (
                  <div className="evidence" key={i}>
                    <dt>{e.source}</dt>
                    <dd>{e.finding}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {c.history
            .filter((x) => x.answer && !x.origin)
            .map((x) => (
              <HistoryRound key={x.revision} round={x} />
            ))}
        </article>
        <Conversation b={b} c={c} seed={props.seed} offer={offer} answer={props.answer} />
      </div>
    </main>
  );
}
function HistoryRound({ round: x }: { round: import("../core.ts").Round }) {
  const [open, set] = useState(false);
  return (
    <details className="previous" onToggle={(e) => set(e.currentTarget.open)}>
      <summary>
        Round {x.revision} · {x.ask.title}
      </summary>
      {open && (
        <>
          <p>{x.ask.question}</p>
          <RecordBody r={x} />
          <p>
            <b>You</b> · {answered(x)}
          </p>
          {x.answer?.action === "change" && x.answer.edited && (
            <div className="draft">
              {[x.answer.edited.subject, x.answer.edited.draft].filter(Boolean).join("\n\n")}
            </div>
          )}
        </>
      )}
    </details>
  );
}

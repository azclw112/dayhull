import { useEffect, useRef, useState } from "react";
import { latest, status, type Card, type Round } from "../core.ts";
import { facts } from "../engine/index.ts";
import {
  Avatar,
  age,
  answered,
  estimate,
  labelOf,
  ref,
  stateLabel,
  useDraft,
  when,
  type Board,
} from "./common.tsx";
import { Decide } from "./Decide.tsx";
import { CardMenu, nudge } from "./Rows.tsx";
import { CheckIcon, ClockIcon, TargetIcon } from "./icons.tsx";

type Answer = NonNullable<Round["answer"]>;
type Props = { b: Board; c: Card; answer: (value: Answer) => Promise<boolean>; seed?: string };
function Response({ b, c, answer }: Props) {
  const { ask: a, revision } = latest(c);
  const key = c.id + "-" + revision + "-response";
  const [text, write] = useDraft(key),
    [edits, edit] = useState(!!text);
  const [sending, lock] = useState(false);
  const busy = sending || b.busy;
  async function send(a: Answer) {
    if (busy) return;
    lock(true);
    if (await answer(a)) write("");
    lock(false);
  }
  const review = a.body.type === "review";
  return (
    <section className="ask-panel">
      <div className="ask-panel-kind">
        {labelOf(c)} · {c.owner} needs you
      </div>
      <h2 className="ask-panel-question">{a.question}</h2>
      <div className="ask-panel-body">
        {a.body.type === "decide" ? (
          <Decide body={a.body} busy={busy} answer={send} draftKey={key} />
        ) : (
          <>
            {a.body.type === "review" && <div className="draft">{a.body.draft}</div>}
            {review && !edits ? (
              <div className="buttons">
                <button className="btn primary" disabled={busy} onClick={() => send({ action: "ok" })}>
                  <CheckIcon /> Looks good
                </button>
                <button className="btn secondary" onClick={() => edit(true)}>
                  Request changes
                </button>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (text.trim()) void send({ action: review ? "change" : "provide", text });
                }}
              >
                <textarea
                  aria-label={review ? "Requested changes" : "Your answer"}
                  rows={3}
                  maxLength={4000}
                  value={text}
                  onChange={(e) => write(e.target.value)}
                  placeholder={review ? "What should change?" : "Your answer"}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) e.currentTarget.form?.requestSubmit();
                  }}
                />
                <div className="buttons">
                  <button className="btn primary" disabled={busy || !text.trim()}>
                    {review ? "Send changes" : "Hand back"}
                  </button>
                  {review && (
                    <button type="button" className="btn plain" onClick={() => edit(false)}>
                      Back to review
                    </button>
                  )}
                </div>
              </form>
            )}
          </>
        )}
      </div>
      <div className="ask-panel-foot">
        Your answer goes to {c.owner}.{a.highStakes && " Check the evidence before handing this back."}
      </div>
    </section>
  );
}

function Conversation({ b, c, seed, offer }: Pick<Props, "b" | "c" | "seed"> & { offer: number }) {
  const { revision } = latest(c),
    key = c.id + "-" + revision + "-note";
  const [text, write] = useDraft(key, seed);
  const input = useRef<HTMLTextAreaElement>(null),
    thread = useRef<HTMLOListElement>(null);
  const active = !["dropped", "finished"].includes(status(c));
  const messages: { author: string; text: string; at: number; label?: string }[] = [];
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
  useEffect(() => {
    const list = thread.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages.length]);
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
      </div>
      <ol className="thread" ref={thread}>
        {messages.map((m, i) => (
          <li className={m.author === "You" ? "mine" : ""} key={i}>
            <div className="note-meta" title={when(m.at)}>
              {m.label || m.author} · {age(m.at, b.now)}
            </div>
            <div className="bubble">{m.text}</div>
          </li>
        ))}
      </ol>
      {active && (
        <form
          className="composer"
          onSubmit={async (e) => {
            e.preventDefault();
            if (text.trim() && !b.busy && (await b.submit({ op: "note", ...ref(c), text }))) {
              write("");
              b.toast({ text: "Note added for " + c.owner + "." });
            }
          }}
        >
          <textarea
            aria-label="Add a note"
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
          <div className="send-line">
            <span>Notes leave the decision open.</span>
            <button className="btn primary" disabled={b.busy || !text.trim()}>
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
              {a.area && <span className="focus-kind">{a.area}</span>}
              {waiting && b.s.moveId === c.id && <span className="move-tag">Today’s move</span>}
              <span className="card-chip-note">{waiting ? estimate(c, b.s, b.now) : stateLabel(c)}</span>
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
            {a.brief && <p className="card-brief">{a.brief}</p>}
            {waiting && (
              <p className="impact-line">
                <TargetIcon />
                <span>{b.s.moveId === c.id ? b.s.moveWhy || f.why : f.why}</span>
              </p>
            )}
            {f.blockedBy && waiting && <p className="card-stopped">Waiting on {f.blockedBy}</p>}
          </header>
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
                {underway && (
                  <div className="card-owner">
                    <Avatar c={c} />
                    <span>
                      {phase === "queued"
                        ? "Waiting for " + c.owner + " to pick this up"
                        : c.owner + " picked this up " + age(r.receivedAt!, b.now)}
                    </span>
                    <button className="card-chase" onClick={() => nudge(b, c)}>
                      Nudge
                    </button>
                  </div>
                )}
                {c.progress && underway && <p className="hint">{c.progress}</p>}
                {c.checkAt && underway && <p className="hint">Check back {when(c.checkAt)}</p>}
                {phase === "dropped" && (
                  <button className="btn secondary" onClick={() => b.submit({ op: "restore", ...ref(c) })}>
                    Restore card
                  </button>
                )}
              </section>
              {r.result && (
                <section className="card-section">
                  <h2 className="card-section-title">Result from {c.owner}</h2>
                  <p className="finished-text">{r.result}</p>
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
              <details className="previous" key={x.revision}>
                <summary>
                  Round {x.revision} · {x.ask.title}
                </summary>
                <p>{x.ask.question}</p>
                {x.ask.body.type === "review" && <div className="draft">{x.ask.body.draft}</div>}
                {x.ask.body.type === "decide" &&
                  x.ask.body.options.map((o, i) => (
                    <p className="hint" key={i}>
                      {o.label} {o.note}
                    </p>
                  ))}
                <p>
                  <b>You</b> · {answered(x)}
                </p>
              </details>
            ))}
        </article>
        <Conversation b={b} c={c} seed={props.seed} offer={offer} />
      </div>
    </main>
  );
}

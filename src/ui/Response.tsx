import { useEffect, useRef, useState } from "react";
import { latest, type Ask, type Card, type Round } from "../core.ts";
import { type Attachment, variationCommand } from "../materials.ts";
import { labelOf, useDraft, when, type Board } from "./common.tsx";
import { Files, FileDetails, useAttachments } from "./Files.tsx";
import { ModelPicker, VariationsButton, useModel } from "./Controls.tsx";
import { Markdown } from "./Markdown.tsx";
import { Decide } from "./Decide.tsx";
import { Variants } from "./Variants.tsx";
import { CheckIcon } from "./icons.tsx";
import "./response.css";

export type Answer = NonNullable<Round["answer"]>;
export type Props = {
  b: Board;
  c: Card;
  answer: (value: Answer, preset?: string) => Promise<boolean>;
  seed?: string;
};
type Review = Extract<Ask["body"], { type: "review" }>;
type Edit = {
  subject: string;
  draft: string;
  setSubject: (s: string) => void;
  setDraft: (s: string) => void;
};
function Email({
  body,
  files,
  edit,
  comment,
}: {
  body: Review;
  files?: Attachment[];
  edit?: Edit;
  comment?: (s: string) => void;
}) {
  const mail = body.email!;
  return (
    <>
      {!!mail.thread?.length && (
        <details className="mail-previous">
          <summary>
            {mail.kind === "forward" ? "Original message" : "Earlier in this thread"} · {mail.thread.length}
          </summary>
          {mail.thread.map((m, i) => (
            <div key={i}>
              <p>
                <b>{m.from}</b>
                <br />
                {m.to?.length ? "To " + m.to.join(", ") + " · " : ""}
                {when(Date.parse(m.sentAt))}
              </p>
              <p>{m.text}</p>
            </div>
          ))}
        </details>
      )}
      <section className="mail-card">
        <div className="mail-kind">
          {{ new: "New message", reply: "Reply", forward: "Forward", "follow-up": "Follow-up" }[mail.kind]} ·
          Draft
        </div>
        <dl className="mail-head">
          <dt>From</dt>
          <dd>{mail.from}</dd>
          <dt>To</dt>
          <dd>{mail.to.join(", ")}</dd>
          {!!mail.cc?.length && (
            <>
              <dt>Cc</dt>
              <dd>{mail.cc.join(", ")}</dd>
            </>
          )}
          {!!mail.bcc?.length && (
            <>
              <dt>Bcc</dt>
              <dd>{mail.bcc.join(", ")}</dd>
            </>
          )}
          <dt>Subject</dt>
          <dd>
            {edit ? (
              <input
                aria-label="Email subject"
                value={edit.subject}
                maxLength={280}
                onChange={(e) => edit.setSubject(e.target.value)}
              />
            ) : (
              mail.subject
            )}
          </dd>
        </dl>
        {edit ? (
          <textarea
            aria-label="Email body"
            className="mail-body"
            value={edit.draft}
            rows={Math.min(16, Math.max(7, edit.draft.split("\n").length + 3))}
            maxLength={16000}
            onChange={(e) => edit.setDraft(e.target.value)}
          />
        ) : (
          <div className="draft">{body.draft}</div>
        )}
        {files && <FileDetails label="Attached" files={files} comment={comment} />}
      </section>
    </>
  );
}

function subjectOf(a: Ask) {
  if (a.body.type === "review" && a.body.email) return "this email";
  if (
    a.files?.every((f) => f.type.startsWith("image/")) ||
    (a.body.type === "decide" && a.body.options.some((o) => o.file?.type.startsWith("image/")))
  )
    return "these pictures";
  return a.body.type === "review" ? "this draft" : "ideas for “" + a.title + "”";
}
export function Response({ b, c, answer }: Props) {
  const { ask: a, revision } = latest(c);
  const key = c.id + "-" + revision + "-response",
    body = a.body;
  const review = body.type === "review" ? body : undefined;
  const [text, write] = useDraft(key),
    [edits, edit] = useState(!!text);
  const [draft, setDraft] = useDraft(key + "-draft", review?.draft),
    [subject, setSubject] = useDraft(key + "-subject", review?.email?.subject);
  const mail = review?.email;
  const edited =
    review && (draft !== review.draft || (mail && subject !== mail.subject))
      ? { draft, subject: mail ? subject : undefined }
      : undefined;
  const [refining, refine] = useState(!!edited);
  const [sending, lock] = useState(false);
  const [preset, pick, clearModel] = useModel(b, c.owner, key);
  const files = useAttachments(c.owner, b.busy || sending);
  const busy = sending || b.busy || files.loading;
  const feedback = useRef<HTMLTextAreaElement>(null);
  const invalid = review && (!draft.trim() || (!!mail && !subject.trim()));
  const kind = body.type === "provide" ? body.kind : undefined;
  const fileRequired = kind === "file";
  const subjectLine = subjectOf(a);
  useEffect(() => {
    if (edits) feedback.current?.focus();
  }, [edits]);
  function reset() {
    setDraft(review?.draft ?? "");
    setSubject(mail?.subject ?? "");
    refine(false);
  }
  async function send(a: Answer) {
    if (busy) return false;
    lock(true);
    const ok = await answer(a, preset);
    if (ok) {
      clearModel();
      write("");
      setDraft(review?.draft ?? "");
      setSubject(mail?.subject ?? "");
      files.clear();
    }
    lock(false);
    return ok;
  }
  function comment(s: string) {
    edit(true);
    write((text ? text + "\n" : "") + s);
    feedback.current?.focus();
  }
  const v = (
    <VariationsButton
      card
      subject={subjectLine}
      owner={c.owner}
      disabled={!!invalid || busy}
      submit={(variations, text) => send({ action: "change", variations, text, edited, files: files.files })}
    />
  );
  return (
    <section className="ask-panel">
      <div className="ask-panel-kind ask-role">
        <span>
          {labelOf(c)} · {c.owner} needs you
        </span>
        <ModelPicker b={b} owner={c.owner} value={preset} onChange={pick} />
      </div>
      <h2 className="ask-panel-question">{a.question}</h2>
      <div className="ask-panel-body">
        {a.files && !mail && (
          <>
            {c.history.length > 1 && (
              <div className="version-marker">
                Latest version · Round {revision} <small>Earlier rounds below</small>
              </div>
            )}
            <Files files={a.files} comment={body.type === "review" ? comment : undefined} />
          </>
        )}
        {a.references && <FileDetails label="For reference" files={a.references} />}
        {body.type === "decide" ? (
          <>
            {body.compare || body.options.some((o) => o.file || o.draft) ? (
              <Variants body={body} busy={busy} answer={send} draftKey={key} />
            ) : (
              <Decide body={body} busy={busy} answer={send} draftKey={key} />
            )}
            <div className="inline-variations">{v}</div>
          </>
        ) : (
          <>
            {review &&
              (mail ? (
                <Email
                  body={review}
                  files={a.files}
                  edit={{ draft, setDraft, subject, setSubject }}
                  comment={comment}
                />
              ) : refining ? (
                <textarea
                  maxLength={16000}
                  aria-label="Edit draft"
                  rows={8}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
              ) : (
                <Markdown className="draft" text={review.draft} />
              ))}
            {review && (edited || refining) && (
              <p className="hint">
                {edited && "Edited · "}
                <button className="link-inline" onClick={reset}>
                  Undo edits
                </button>
              </p>
            )}
            {review && !edits ? (
              <div className="buttons">
                <button
                  className="btn primary"
                  disabled={busy || !!invalid}
                  onClick={() => send({ action: "ok", edited })}
                >
                  <CheckIcon />
                  {mail
                    ? edited
                      ? "Approve edited draft"
                      : "Approve draft"
                    : edited
                      ? "Approve edits"
                      : "Looks good"}
                </button>
                <button className="btn secondary" onClick={() => edit(true)}>
                  Request changes
                </button>
                {!mail && !refining && (
                  <button className="btn plain" onClick={() => refine(true)}>
                    Edit draft
                  </button>
                )}
                {v}
              </div>
            ) : (
              <form
                {...files.dropzone}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (fileRequired && !files.files) return;
                  const words = text.trim() || (files.files ? "See the attached files." : "");
                  if (!words) return;
                  const variations = variationCommand(words, subjectLine);
                  if (variations || review)
                    void send({ action: "change", text: words, files: files.files, variations, edited });
                  else void send({ action: "provide", text: words, files: files.files });
                }}
              >
                {(kind === "access" || kind === "errand") && (
                  <>
                    <p className="hint">
                      {kind === "access"
                        ? "Sign in directly with the service. Keep passwords, codes and tokens out of DayHull."
                        : "Tell " + c.owner + " when the step is complete, or describe what’s in the way."}
                    </p>
                    <div className="buttons">
                      <button
                        type="button"
                        className="btn primary"
                        disabled={busy || !!text || !!files.files}
                        onClick={() =>
                          send({
                            action: "provide",
                            text:
                              kind === "access"
                                ? "I’ve signed in. Please verify access."
                                : "Done. You can continue.",
                          })
                        }
                      >
                        <CheckIcon />
                        {kind === "access" ? "I’ve signed in" : "Mark done"}
                      </button>
                      <button
                        type="button"
                        className="btn plain"
                        disabled={busy}
                        onClick={() => comment("I’m blocked by ")}
                      >
                        I’m blocked…
                      </button>
                    </div>
                  </>
                )}
                <textarea
                  ref={feedback}
                  aria-label={review ? "Requested changes" : "Your answer"}
                  rows={3}
                  maxLength={4000}
                  value={text}
                  onChange={(e) => write(e.target.value)}
                  placeholder={
                    review
                      ? "What should change?"
                      : fileRequired
                        ? "Attach the file and add an optional note."
                        : "Your answer"
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) e.currentTarget.form?.requestSubmit();
                  }}
                />
                {files.list}
                <div className="buttons">
                  {files.button}
                  <button
                    className="btn primary"
                    disabled={
                      busy || !!invalid || (!text.trim() && !files.files) || (fileRequired && !files.files)
                    }
                  >
                    {review ? "Send changes" : "Hand back"}
                  </button>
                  {review ? (
                    <button
                      type="button"
                      className="btn plain"
                      disabled={busy}
                      onClick={() => {
                        write("");
                        files.discardAll();
                        edit(false);
                      }}
                    >
                      {text || files.files ? "Discard feedback" : "Back to review"}
                    </button>
                  ) : (
                    v
                  )}
                </div>
              </form>
            )}
          </>
        )}
      </div>
      <div className="ask-panel-foot">
        {mail
          ? "Approval returns the draft to " + c.owner + ". DayHull does not send mail."
          : DEMO || b.routes.some((r) => r.owner === c.owner)
            ? "Your answer resumes " + c.owner + (DEMO ? " in this demo." : ".")
            : "Your answer is saved for " + c.owner + ". "}
        {!DEMO && !b.routes.some((r) => r.owner === c.owner) && (
          <button className="link-inline" onClick={() => b.show("connect")}>
            Link a session to resume automatically
          </button>
        )}
        {a.highStakes && " Check the evidence before handing this back."}
      </div>
    </section>
  );
}
export function RecordBody({ r }: { r: Round }) {
  const a = r.ask,
    body = a.body;
  const chosen = r.answer?.action === "choose" ? r.answer.choice : undefined;
  return (
    <>
      {body.type === "review" && body.email ? (
        <Email body={body} files={a.files} />
      ) : (
        <>
          <Files files={a.files} />
          {body.type === "review" && <Markdown className="draft" text={body.draft} />}
        </>
      )}
      {a.references && <Files files={a.references} />}
      {body.type === "decide" &&
        (body.compare || body.options.some((o) => o.file || o.draft) ? (
          <Variants body={body} chosen={chosen} draftKey={"round-" + r.revision} />
        ) : (
          body.options.map((o, i) => (
            <p className="hint" key={i}>
              {o.label} {o.note}
            </p>
          ))
        ))}
      {r.answer && "files" in r.answer && <Files files={r.answer.files} />}
    </>
  );
}

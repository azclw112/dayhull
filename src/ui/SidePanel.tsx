import { Fragment, useEffect, useRef, useState } from "react";
import { StopTurn, liveTurn, stopTurn } from "./StopTurn.tsx";
import { latest, status, slug, type Card } from "../core.ts";
import { awaiting, type ChatThread } from "../chat.ts";
import { Timeline } from "./Timeline.tsx";
import { Markdown } from "./Markdown.tsx";
import { useLatest } from "./useLatest.ts";
import { variationCommand, variationText, type Variations, type Take } from "../materials.ts";
import { Inbox } from "./Inbox.tsx";
import { age, Avatar, ref, stateLabel, useDraft, when, type Board, type Panel } from "./common.tsx";
import { useModel, ModelPicker, modelName, roster, routingNote, VariationsButton } from "./Controls.tsx";
import { Files, Thumbnail, useAttachments } from "./Files.tsx";
import { ChatIcon, CloseIcon, ComposeIcon, FileIcon, SendIcon } from "./icons.tsx";
import "./panels.css";

export function SidePanel({ b, side }: { b: Board; side: NonNullable<Panel> }) {
  const panel = useRef<HTMLElement>(null);
  const chat =
    typeof side === "object" && "chatId" in side ? b.s.chats?.find((c) => c.id === side.chatId) : undefined;
  useEffect(() => {
    const focus = document.activeElement;
    const target = panel.current!;
    if (!target.contains(focus)) target.focus({ preventScroll: true });
    return () => {
      if (focus instanceof HTMLElement && focus.isConnected && target.contains(document.activeElement))
        focus.focus({ preventScroll: true });
    };
  }, []);
  return (
    <aside
      className="side-panel"
      tabIndex={-1}
      aria-label={side === "inbox" ? "Inbox" : side === "working" ? "Working now" : "Chats"}
      ref={panel}
    >
      {side === "inbox" ? (
        <Inbox b={b} />
      ) : side === "working" ? (
        <Working b={b} />
      ) : chat ? (
        <Conversation b={b} chat={chat} key={"chat" + chat.id} />
      ) : typeof side === "object" && "to" in side ? (
        <Conversation b={b} key={"new" + side.to + (side.draft ?? "")} to={side.to} draft={side.draft} />
      ) : (
        <List b={b} />
      )}
    </aside>
  );
}
const close = (b: Board) => (
  <button type="button" className="panel-icon panel-x" onClick={() => b.panel(null)} aria-label="Close panel">
    <CloseIcon />
  </button>
);
const compose = (b: Board) => (
  <button
    type="button"
    className="panel-icon"
    onClick={() => b.panel({ to: "" })}
    title="New chat (⌘K)"
    aria-label="New chat"
  >
    <ComposeIcon size={17} />
  </button>
);
function List({ b }: { b: Board }) {
  const [q, edit] = useState(""),
    [who, choose] = useState(""),
    [filter, pick] = useState("all");
  const [show, more] = useState(25);
  const rows = [
    ...(b.s.chats ?? []).map((t) => {
      const last = t.messages.at(-1)!;
      return {
        id: "chat-" + t.id,
        owner: t.owner,
        title: t.title,
        text: last.text,
        at: last.at,
        unread: !t.seenAt,
        archive: !!t.archivedAt,
        state: "chat",
        label: awaiting(t).length ? "Waiting for a reply" : "Chat",
        content: t.messages.map((m) => m.text).join(" "),
        open: () => b.panel({ chatId: t.id }),
      };
    }),
    ...b.s.cards.map((c) => {
      const r = latest(c),
        last = c.notes?.at(-1),
        at = Math.max(
          r.finishedAt ?? 0,
          r.askedAt,
          r.answeredAt ?? 0,
          c.progressAt ?? 0,
          last?.at ?? 0,
          c.droppedAt ?? 0,
        );
      return {
        id: "card-" + c.id,
        owner: c.owner,
        title: r.ask.title,
        text: last?.at === at ? last.text : r.result || c.progress || r.ask.changed || r.ask.question,
        at,
        unread: false,
        archive: false,
        state: status(c),
        label: stateLabel(c),
        content: [r.ask.question, r.ask.area, c.notes?.map((n) => n.text).join(" ")].join(" "),
        open: () => b.open(c),
      };
    }),
  ]
    .filter(
      (row) =>
        (!who || row.owner === who) &&
        row.archive === (filter === "archive") &&
        (filter === "all" ||
          filter === "archive" ||
          (filter === "unread" && row.unread) ||
          (filter === "cards" && row.state !== "chat") ||
          (filter === "working" && ["queued", "received"].includes(row.state)) ||
          filter === row.state) &&
        [row.title, row.owner, row.text, row.content]
          .join(" ")
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
    )
    .sort((x, y) => y.at - x.at);
  const unread = (b.s.chats ?? []).filter((t) => t.archivedAt === undefined && !t.seenAt);
  const active = new Set(rows.filter((r) => r.unread).map((r) => r.id));
  const batch = unread
    .filter((t) => active.has("chat-" + t.id))
    .slice(0, 500)
    .map((t) => ({ chatId: t.id, through: t.messages.at(-1)!.id }));
  const day = (at: number) => new Date(at).toDateString();
  const yesterday = new Date(b.now);
  yesterday.setDate(yesterday.getDate() - 1);
  const group = (at: number) =>
    day(at) === day(b.now)
      ? "Today"
      : day(at) === day(yesterday.valueOf())
        ? "Yesterday"
        : new Date(at).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            year: new Date(at).getFullYear() === new Date(b.now).getFullYear() ? undefined : "numeric",
          });
  return (
    <>
      <header className="panel-head">
        <input
          type="search"
          className="convo-search"
          placeholder="Search conversations"
          aria-label="Search conversations"
          value={q}
          onChange={(e) => edit(e.target.value)}
        />
        {compose(b)}
        {close(b)}
      </header>
      <div className="convo-filters">
        <select aria-label="Filter by agent" value={who} onChange={(e) => choose(e.target.value)}>
          <option value="">All agents</option>
          {roster(b).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select aria-label="Filter conversations" value={filter} onChange={(e) => pick(e.target.value)}>
          {Object.entries({
            all: "Everything",
            unread: "Unread" + (unread.length ? " · " + unread.length : ""),
            chat: "Chats",
            cards: "Cards",
            waiting: "Needs you",
            working: "With the team",
            finished: "Done",
            dropped: "Dropped",
            archive: "Archived chats",
          }).map(([v, label]) => (
            <option value={v} key={v}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {filter === "unread" && batch.length > 0 && (
        <div className="convo-filters">
          <span>{batch.length} unread</span>
          <button type="button" disabled={b.busy} onClick={() => b.submit({ op: "chatsRead", items: batch })}>
            {batch.length === unread.length ? "Mark all read" : "Mark matching chats read"}
          </button>
        </div>
      )}
      <div className="panel-scroll">
        {rows.slice(0, show).map((r, i) => (
          <Fragment key={r.id}>
            {(i === 0 || day(rows[i - 1].at) !== day(r.at)) && <h3 className="chat-day">{group(r.at)}</h3>}
            <button className={"convo-row" + (r.unread ? " unseen" : "")} onClick={r.open}>
              <Avatar c={r} size={34} />
              <span className="convo-body">
                <span className="convo-meta">
                  {r.state === "chat" ? <ChatIcon /> : <FileIcon />}
                  {r.owner}
                  <i>·</i>
                  {r.label}
                  <time title={when(r.at)}>{age(r.at, b.now)}</time>
                </span>
                <b>{r.title}</b>
                <span>{r.text}</span>
              </span>
            </button>
          </Fragment>
        ))}
        {!rows.length && (
          <div className="panel-empty">
            <h3>
              {filter === "unread" && !unread.length
                ? "You’re all caught up"
                : q || filter !== "all"
                  ? "No matches"
                  : "Start a conversation"}
            </h3>
            <p>Chats and decision threads appear here.</p>
            <button className="btn secondary" onClick={() => b.panel({ to: "" })}>
              New chat
            </button>
          </div>
        )}
        {rows.length > show && (
          <button className="btn plain" onClick={() => more(show + 25)}>
            Show more
          </button>
        )}
      </div>
    </>
  );
}

function Conversation({ b, chat, to, draft }: { b: Board; chat?: ChatThread; to?: string; draft?: string }) {
  const owners = roster(b);
  const [worker, choose] = useState(
    to ||
      (DEMO ? "Product" : b.routes.length === 1 ? b.routes[0].owner : owners.length === 1 ? owners[0] : ""),
  );
  const owner = chat?.owner || worker.trim();
  const valid = slug.safeParse(owner).success;
  const [preset, pick, clearModel] = useModel(
      b,
      owner,
      chat ? "chat-" + chat.id : "new-chat",
      chat?.modelPreset,
    ),
    [busy, lock] = useState(false);
  const [text, write] = useDraft(
    chat ? "chat-" + chat.id : "chat-new-" + owner + (draft ? "-prepared-" + draft : ""),
    to === owner ? draft : "",
  );
  const files = useAttachments(owner, busy || b.busy);
  const actions = useRef<HTMLTextAreaElement>(null),
    scroll = useRef<HTMLDivElement>(null);
  const bottom = chat?.messages.at(-1),
    archived = !!chat?.archivedAt;
  const need = chat ? awaiting(chat, true) : [];
  const latestChoices = chat?.messages
    .slice()
    .reverse()
    .find((m) => m.options)?.id;
  const jobs = chat
    ? (b.s.resume ?? []).filter(
        (job) => job.chatId === chat.id && liveTurn(job) && need.includes(job.messageId!),
      )
    : [];
  const current = jobs.find((j) => j.status === "running") ?? jobs[0];
  const draftKey = useRef<string>(crypto.randomUUID());
  const disabled = busy || b.busy || files.loading || !valid || archived;
  const subject = bottom?.text.slice(0, 120) || "your first answer";
  const { attached, jump } = useLatest(scroll, bottom?.id ?? 0, bottom?.author === "You");
  useEffect(() => {
    async function read() {
      if (attached && chat && !archived && !chat.seenAt && bottom && !document.hidden)
        await b.submit({ op: "chatSeen", chatId: chat.id, seen: true, through: bottom.id });
    }
    void read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [attached, chat?.id, chat?.seenAt, bottom?.id, archived]);
  useEffect(() => {
    if (valid && matchMedia("(hover:hover)").matches) actions.current?.focus();
  }, [chat?.id]);
  async function send(content: string, variation?: Variations) {
    if (disabled || (!content.trim() && !files.files)) return false;
    if (!files.files && !variation && content.trim().toLowerCase() === "/stop") {
      if (!current) {
        b.toast({ text: "No linked turn is running in this chat." });
        return false;
      }
      lock(true);
      const stopped = await stopTurn(b, current);
      lock(false);
      if (stopped) write("");
      return stopped;
    }
    const message =
      content.trim() ||
      (files.files?.length === 1 && files.files[0].type.startsWith("audio/")
        ? "See the attached voice note."
        : "See the attached files.");
    const key = draftKey.current;
    lock(true);
    const next = await b.submit({
      op: "chat",
      chatId: chat?.id,
      owner,
      key,
      text: message,
      files: files.files,
      modelPreset: preset,
      variations: variation,
    });
    lock(false);
    if (!next) return false;
    draftKey.current = crypto.randomUUID();
    clearModel();
    write("");
    files.clear();
    const thread = next.chats?.find(
      (c) => c.owner === owner && c.messages.some((m) => m.author === "You" && m.key === key),
    );
    if (!chat && thread) b.panel({ chatId: thread.id });
    return true;
  }
  function quick(s: string) {
    write(s);
    actions.current?.focus();
  }
  return (
    <>
      <header className="panel-head">
        <button className="panel-icon panel-back" onClick={() => b.panel("chats")} aria-label="All chats">
          ‹
        </button>
        {valid && <Avatar c={{ owner }} size={30} />}
        <span className="panel-title">
          <b>{chat?.title ?? "New chat"}</b>
          <span>
            {valid ? owner : "Choose a worker"}
            {archived
              ? " · Archived"
              : DEMO
                ? " · Demo"
                : b.routes.some((r) => r.owner === owner)
                  ? " · Linked"
                  : " · Inbox only"}
          </span>
        </span>
        {chat && compose(b)}
        {close(b)}
      </header>
      {chat ? (
        <div className="convo-filters">
          <Timeline b={b} chat={chat} />
          <button
            onClick={async () => {
              if (await b.submit({ op: "chatArchive", chatId: chat.id, archive: !archived }))
                b.panel(archived ? { chatId: chat.id } : "chats");
            }}
          >
            {archived ? "Reopen chat" : "Archive chat"}
          </button>
          {!archived && (
            <button
              onClick={() => {
                b.panel("chats");
                void b.submit({ op: "chatSeen", chatId: chat.id, seen: false, through: bottom?.id });
              }}
            >
              Mark unread
            </button>
          )}
        </div>
      ) : (
        <label className="recipient">
          To
          <input
            readOnly={busy}
            list="chat-workers"
            maxLength={48}
            aria-label="Worker name"
            placeholder="Exact worker name"
            value={worker}
            onChange={(e) => {
              choose(e.target.value);
            }}
          />
          <datalist id="chat-workers">
            {owners.map((w) => (
              <option key={w} value={w} />
            ))}
          </datalist>
        </label>
      )}
      <div className="panel-scroll" ref={scroll}>
        {!chat && (
          <div className="panel-empty">
            <ChatIcon size={28} />
            <h3>What’s on your mind?</h3>
            <p>
              {DEMO
                ? "Try a prepared conversation or ask for variations. The demo stays in this tab."
                : !b.routes.some((r) => r.owner === owner)
                  ? "Link a session to resume automatically. Otherwise this worker can read your message with dayhull_chat."
                  : "Your message goes to the linked session."}
            </p>
            {DEMO && (
              <div className="chat-suggestions">
                {[
                  "What should I unblock first?",
                  "/v 3 rivals subject lines for the pilot invitation",
                  "Compare three photos for the sample catalog",
                ].map((s) => (
                  <button key={s} onClick={() => quick(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            {!DEMO && !b.routes.length && (
              <button className="btn secondary" onClick={() => b.show("connect")}>
                Connect an agent
              </button>
            )}
          </div>
        )}
        <ol className="chat-log" aria-live="polite">
          {chat?.messages.map((m) => (
            <li className={m.author === "You" ? "mine" : ""} key={m.id}>
              {m.replyTo && m.replyTo !== m.id - 1 && (
                <div className="reply-context" title={"In reply to message " + m.replyTo}>
                  ↳ {chat.messages[m.replyTo - 1]?.text.slice(0, 120)}
                </div>
              )}
              <span title={when(m.at)}>
                {m.author} · {age(m.at, b.now)}
                {m.modelPreset ? " · " + modelName(m.modelPreset) : ""}
              </span>
              <div className="bubble">{m.author === "You" ? m.text : <Markdown text={m.text} />}</div>
              <Files files={m.files} compact />
              {m.options && (
                <ChatOptions
                  options={m.options}
                  disabled={disabled}
                  pick={archived || m.id !== latestChoices ? undefined : quick}
                />
              )}
            </li>
          ))}
        </ol>
        {!archived &&
          need.map((id) => {
            const lastJob = b.s.resume
              ?.slice()
              .reverse()
              .find((j) => j.chatId === chat!.id && j.messageId === id);
            const canRetry =
              (DEMO || b.routes.some((r) => r.owner === owner)) && (!lastJob || !liveTurn(lastJob));
            return (
              <div key={id} role="status" className="turn-status">
                {need.length > 1 && <b>Message {id} · </b>}
                {routingNote(b, owner, undefined, chat!.id, id)}
                {lastJob && liveTurn(lastJob) && (lastJob !== current || !!text.trim() || !!files.files) && (
                  <StopTurn b={b} job={lastJob} disabled={disabled} />
                )}
                {canRetry && (
                  <button
                    type="button"
                    className="link-inline"
                    disabled={disabled}
                    onClick={async () => {
                      if (
                        await b.submit({
                          op: "chatRetry",
                          chatId: chat!.id,
                          messageId: id,
                          modelPreset: preset,
                        })
                      )
                        b.toast({ text: "Resuming " + owner + "…" });
                    }}
                  >
                    Retry message {id}
                  </button>
                )}
              </div>
            );
          })}
      </div>
      {!attached && chat && (
        <button type="button" className="jump-last" onClick={jump}>
          {chat.seenAt ? "Jump to latest ↓" : "New message ↓"}
        </button>
      )}
      {!archived && (
        <form
          className="talk-box"
          {...files.dropzone}
          onSubmit={(e) => {
            e.preventDefault();
            const v = variationCommand(text, subject);
            void send(v ? variationText(v) : text, v);
          }}
        >
          {files.list}
          <textarea
            aria-label="Message"
            ref={actions}
            readOnly={busy}
            maxLength={4000}
            value={text}
            placeholder={
              current ? "Add a follow-up or /stop" : valid ? "Message " + owner + "…" : "Write a message…"
            }
            rows={3}
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                (e.ctrlKey || e.metaKey || matchMedia("(hover:hover)").matches)
              ) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <div className="talk-actions">
            {files.button}
            <VariationsButton
              subject={text.trim() || subject}
              owner={owner}
              disabled={disabled}
              submit={(v, s) => send(s, v)}
            />
            <ModelPicker b={b} owner={owner} value={preset} onChange={pick} />
            {current && !text.trim() && !files.files ? (
              <StopTurn composer job={current} b={b} disabled={disabled} />
            ) : (
              <button
                className="talk-send"
                type="submit"
                disabled={disabled || (!text.trim() && !files.files)}
                aria-label="Send message"
                title={current ? "Queue after this turn" : "Send message"}
              >
                <SendIcon />
              </button>
            )}
          </div>
        </form>
      )}
    </>
  );
}

function Working({ b }: { b: Board }) {
  const cards = b.s.cards.filter(
    (c) => c.stoppedAt === undefined && ["queued", "received"].includes(status(c)),
  );
  const chats = (b.s.chats ?? []).filter((t) => t.archivedAt === undefined && awaiting(t).length);
  const [who, filter] = useState("");
  const count = cards.length + chats.length;
  function item(c: Card) {
    const r = latest(c);
    return (
      <div key={c.id} className="working-item">
        <button className="convo-row" onClick={() => b.open(c)}>
          <Avatar c={c} size={32} />
          <span className="convo-body">
            <span className="convo-meta">
              {c.owner} · {status(c) === "queued" ? "Awaiting pickup" : "Received"}
            </span>
            <b>{r.ask.title}</b>
            <span>{c.progress || routingNote(b, c.owner, c)}</span>
          </span>
        </button>
        <div>
          <button onClick={() => b.open(c)}>Open card</button>
          <Timeline b={b} card={c} />
          <button
            disabled={b.busy}
            onClick={async () => {
              if (await b.submit({ op: "nudge", ...ref(c) })) b.toast({ text: "Nudged " + c.owner + "." });
            }}
          >
            Nudge
          </button>
        </div>
      </div>
    );
  }
  return (
    <>
      <header className="panel-head">
        <h2 className="panel-title">Working now</h2>
        {close(b)}
      </header>
      {count > 0 && (
        <div className="convo-filters">
          <select aria-label="Working agent" onChange={(e) => filter(e.target.value)} value={who}>
            <option value="">All agents</option>
            {[...new Set([...cards, ...chats].map((t) => t.owner))].map((w) => (
              <option key={w}>{w}</option>
            ))}
          </select>
          <button onClick={() => b.go("team")}>See team ›</button>
        </div>
      )}
      <div className="panel-scroll">
        {count === 0 && (
          <div className="panel-empty">
            <h3>Nothing in progress</h3>
            <p>Work appears here when you hand back a decision or start a conversation.</p>
          </div>
        )}
        {chats
          .filter((t) => !who || who === t.owner)
          .map((t) => (
            <button key={t.id} className="convo-row" onClick={() => b.panel({ chatId: t.id })}>
              <Avatar c={t} size={32} />
              <span className="convo-body">
                <span className="convo-meta">{t.owner} · Chat</span>
                <b>{t.title}</b>
                <span>{routingNote(b, t.owner, undefined, t.id)}</span>
              </span>
            </button>
          ))}
        {cards.filter((c) => !who || who === c.owner).map(item)}
      </div>
    </>
  );
}

function ChatOptions({
  options,
  pick,
  disabled,
}: {
  options: Take[];
  pick?: (s: string) => void;
  disabled: boolean;
}) {
  const [index, show] = useState(0);
  const option = options[index];
  const letter = (i: number) => String.fromCharCode(65 + i);
  const cycle = (steps: number) => show((index + steps + options.length) % options.length);
  return (
    <section className="chat-option" aria-label="Compare options">
      <div className="chat-flip">
        <button type="button" aria-label="Previous option" onClick={() => cycle(-1)}>
          ‹
        </button>
        <div>
          {options.map((t, i) => (
            <button
              type="button"
              key={i}
              aria-pressed={i === index}
              aria-label={"Show " + letter(i) + " · " + t.label}
              onClick={() => show(i)}
            >
              {t.file?.type.startsWith("image/") ? <Thumbnail file={t.file} /> : letter(i)}
            </button>
          ))}
        </div>
        <button type="button" aria-label="Next option" onClick={() => cycle(1)}>
          ›
        </button>
      </div>
      <div aria-live="polite">
        {option.file && <Files files={[option.file]} key={index} compact />}
        <strong>
          {letter(index)} · {option.label}
        </strong>
        {option.lens && <small>{option.lens}</small>}
        {option.draft && <Markdown text={option.draft} />}
        {option.note && <small>{option.note}</small>}
      </div>
      {!pick && <small>Earlier options</small>}
      {pick && (
        <button
          type="button"
          className="btn small secondary"
          disabled={disabled}
          onClick={() => pick("Use option " + letter(index) + " — " + option.label + ".")}
        >
          Use this
        </button>
      )}
    </section>
  );
}

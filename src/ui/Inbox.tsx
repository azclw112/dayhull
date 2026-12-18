import { useEffect, useRef, useState, type ReactNode } from "react";
import { status } from "../core.ts";
import { relativeTime, type Arrival } from "../notifications.ts";
import { Avatar, clock, ref, useDraft, when, type Board } from "./common.tsx";
import { ModelPicker, useModel } from "./Controls.tsx";
import { useAttachments } from "./Files.tsx";
import { BellIcon, CheckIcon, ClockIcon, CloseIcon, LibraryIcon, TargetIcon } from "./icons.tsx";
import { useSwipe } from "./swipe.tsx";
import { CenterContext, useCenter, useNotifications } from "./notifications/useNotifications.ts";
import { chime, desktopState, enableDesktop, unlockSound } from "./notifications/browser.ts";
import "./notifications/inbox.css";
export { useNotifications };

export function Notifications({
  value,
  children,
}: {
  value: ReturnType<typeof useNotifications>;
  children: ReactNode;
}) {
  return (
    <CenterContext.Provider value={value}>
      {children}
      <BannerStack />
    </CenterContext.Provider>
  );
}

const filters = ["All", "Decisions", "Updates", "Chats"] as const;
function category(e: Arrival) {
  if (e.chatId) return "Chats";
  return e.kind === "ask" || e.kind === "return" || e.kind === "deadline" ? "Decisions" : "Updates";
}
function HeldUpdates({
  label,
  summary,
  children,
}: {
  label: string;
  summary: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div role="group" aria-label={label}>
      <div className="dh-held">
        <span>{summary}</span>
        <button className="btn small plain" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Hide" : "Peek"}
        </button>
      </div>
      {open && children}
    </div>
  );
}
export function Inbox({ b }: { b: Board }) {
  const center = useCenter();
  const [filter, set] = useState<(typeof filters)[number]>("All");
  const [limit, more] = useState(15);
  const { running, eveningAt } = center.rows;
  const filterRow = (e: Arrival) => filter === "All" || category(e) === filter;
  const fresh = center.rows.fresh.filter(filterRow),
    held = center.rows.held.filter(filterRow),
    evening = center.rows.evening.filter(filterRow),
    earlier = center.rows.earlier.filter(filterRow);
  function entries(items: Arrival[]) {
    return (
      <ul className="dh-inbox-list">
        {items.map((e) => (
          <li key={e.key}>
            <Row item={e} onOpen={() => center.open([e])} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <section className="dh-inbox" aria-label="Inbox">
      <header>
        <h2>Inbox</h2>
        <span className="spacer" />
        {fresh.length > 0 && (
          <button className="btn small plain" disabled={b.busy} onClick={() => void center.mark(fresh)}>
            {filter === "All" ? "Mark all read" : "Mark read"}
          </button>
        )}
        <button title="Close" aria-label="Close Inbox" className="quick-btn" onClick={() => b.panel(null)}>
          <CloseIcon />
        </button>
      </header>
      <div className="seg" role="group" aria-label="Filter inbox">
        {filters.map((label) => (
          <button
            key={label}
            aria-pressed={filter === label}
            onClick={() => {
              set(label);
              more(15);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="dh-inbox-scroll">
        <h3>New{fresh.length > 0 && <span>{fresh.length}</span>}</h3>
        {fresh.length > 0 && entries(fresh)}
        {!fresh.length && !held.length && !evening.length && (
          <p>{filter === "All" ? "You’re up to date." : "Nothing new here."}</p>
        )}
        {held.length > 0 && running && (
          <HeldUpdates
            key={filter + "-focus-" + running.start}
            label="Focus block"
            summary={held.length + " held for your focus block until " + clock(running.end)}
          >
            {entries(held)}
          </HeldUpdates>
        )}
        {evening.length > 0 && (
          <HeldUpdates
            key={filter + "-evening-" + eveningAt}
            label="Evening updates"
            summary={
              <>
                {evening.length} from{" "}
                <button
                  className="link-inline"
                  onClick={() => {
                    b.panel(null);
                    b.go("side");
                  }}
                >
                  Side quests
                </button>{" "}
                held until {clock(eveningAt)}
              </>
            }
          >
            {entries(evening)}
          </HeldUpdates>
        )}
        {earlier.length > 0 && !running && (
          <>
            <h3>Earlier</h3>
            {entries(earlier.slice(0, limit))}
            {earlier.length > limit && (
              <button className="btn small plain" onClick={() => more(limit + 15)}>
                Show earlier updates
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function Badge({ item: e }: { item: Arrival }) {
  const icon =
    e.kind === "result" || e.kind === "pickup" ? (
      <CheckIcon />
    ) : e.kind === "deadline" || e.kind === "return" ? (
      <ClockIcon />
    ) : e.kind === "ask" ? (
      <TargetIcon />
    ) : e.kind === "brief" ? (
      <LibraryIcon />
    ) : e.kind === "failure" ? (
      <b>!</b>
    ) : e.kind === "chat" ? (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M3 2.5h10q1 0 1 1v7q0 1-1 1H7l-4 3v-3q-1 0-1-1v-7q0-1 1-1z" />
      </svg>
    ) : (
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M6 3 2 7l4 4M2 7h6q6 0 6 6" />
      </svg>
    );
  return (
    <span aria-hidden className="dh-portrait">
      {e.card && <Avatar c={e.card} size={32} />}
      <span>{icon}</span>
    </span>
  );
}

function Row({
  item: e,
  onOpen,
  close,
  editing,
  onEdit,
}: {
  item: Arrival;
  onOpen: () => void;
  close?: () => void;
  editing?: boolean;
  onEdit?: (on: boolean) => void;
}) {
  const { b, mark } = useCenter();
  const [active, toggle] = useState(false);
  const writing = editing ?? active,
    set = onEdit ?? toggle;
  const chat = b.s.chats?.find((c) => c.id === e.chatId);
  const owner = e.card?.owner ?? chat?.owner;
  const canReply = owner && e.kind !== "failure" && (!e.card || status(e.card) !== "finished");
  const banner = !!close;
  return (
    <div
      className={"dh-row" + (writing ? " editing" : "") + (!e.unread ? " earlier" : "")}
      data-kind={e.kind}
    >
      <button
        className="dh-read"
        onClick={onOpen}
        title={e.title}
        aria-label={e.headline + ". " + e.title + ". Open"}
      >
        <Badge item={e} />
        <span className="dh-copy">
          <span className="dh-head">
            <span>
              {e.headline}
              {e.count && e.count > 1 ? " · " + e.count + " updates" : ""}
            </span>
            <time dateTime={new Date(e.at).toISOString()} title={when(e.at)}>
              {relativeTime(e.at, b.now)}
            </time>
          </span>
          <span className="dh-title">{e.title}</span>
          {e.detail && <span className="dh-detail">{e.detail}</span>}
        </span>
      </button>
      {(canReply || (!banner && e.unread)) && (
        <div className="dh-row-actions">
          {canReply && (
            <button className="btn small secondary" aria-expanded={writing} onClick={() => set(!writing)}>
              {writing ? "Close" : "Reply"}
            </button>
          )}
          {!banner && e.unread && (
            <button
              className="quick-btn"
              aria-label="Mark read"
              title="Mark read"
              disabled={b.busy}
              onClick={() => void mark([e])}
            >
              <CheckIcon />
            </button>
          )}
          {!banner && e.alertKey && (
            <button
              className="quick-btn"
              aria-label="Dismiss alert"
              title="Dismiss alert"
              onClick={() => b.dismiss(e.alertKey!)}
            >
              <CloseIcon />
            </button>
          )}
        </div>
      )}
      {writing && canReply && (
        <QuickReply
          item={e}
          owner={owner}
          onClose={() => set(false)}
          onSent={() => {
            set(false);
            if (e.card) void mark([e]);
            close?.();
            b.toast({ text: e.card ? "Note added for " + owner + "." : "Message queued for " + owner + "." });
          }}
        />
      )}
      {close && (
        <button className="dh-close" aria-label="Dismiss notification" onClick={close}>
          <CloseIcon />
        </button>
      )}
    </div>
  );
}

function QuickReply({
  item,
  owner,
  onClose,
  onSent,
}: {
  item: Arrival;
  owner: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const { b, open } = useCenter();
  const card = item.card;
  const chat = b.s.chats?.find((c) => c.id === item.chatId);
  const target = useRef(owner);
  const current = card && b.s.cards.find((c) => c.id === card.id);
  const valid =
    target.current === owner &&
    (card
      ? current &&
        current.owner === owner &&
        ref(current).revision === ref(card).revision &&
        status(current) !== "dropped" &&
        status(current) !== "finished"
      : chat && chat.owner === owner && chat.archivedAt === undefined);
  const draft = card ? card.id + "-" + ref(card).revision + "-note" : "chat-" + item.chatId;
  const [text, write] = useDraft(draft);
  const [invalid, warn] = useState(false);
  const [posting, setPosting] = useState(false);
  const [modelPreset, pick, clearModel] = useModel(b, owner, draft, chat?.modelPreset);
  const blocked = posting || b.busy || !valid;
  const files = useAttachments(owner, blocked);
  const stop = text.trim().toLowerCase() === "/stop";
  const disabled = blocked || files.loading || stop || (!text.trim() && !files.files?.length);
  const request = useRef<{ body: string; key: string } | null>(null);
  async function send() {
    if (disabled) return;
    warn(false);
    setPosting(true);
    // Only send newly staged files. Never copy attachments from a previous
    // turn or the card underneath the notice.
    const words =
      text.trim() ||
      (files.files?.length === 1 && files.files[0].type.startsWith("audio/")
        ? "See the attached voice note."
        : "See the attached files.");
    const reply = { text: words, modelPreset, files: files.files };
    const body = JSON.stringify(reply);
    if (request.current?.body !== body) request.current = { body, key: crypto.randomUUID() };
    const result = card
      ? await b.submit({ op: "note", ...ref(card), ...reply })
      : chat && (await b.submit({ op: "chat", owner, chatId: chat.id, key: request.current.key, ...reply }));
    setPosting(false);
    if (!result) {
      warn(true);
      return;
    }
    files.clear();
    clearModel();
    write("");
    onSent();
  }
  return (
    <form
      className="dh-reply"
      {...files.dropzone}
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <textarea
        autoFocus
        aria-label={"Reply to " + owner}
        rows={2}
        placeholder={card ? "Add a note for " + owner : "Reply to " + owner}
        value={text}
        readOnly={posting}
        maxLength={4000}
        onChange={(event) => write(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            if (!posting) onClose();
          }
          if (event.key === "Enter" && !event.shiftKey && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
      {files.list}
      {invalid || !valid ? (
        <small role="alert">Couldn’t save. Check the thread.</small>
      ) : stop ? (
        <small role="status">
          <button type="button" className="link-inline" onClick={() => open([item])}>
            Open the thread
          </button>{" "}
          to stop a running turn.
        </small>
      ) : (
        card && status(card) === "waiting" && <small>A note leaves the decision open.</small>
      )}
      <div className="dh-reply-controls">
        {files.button}
        <ModelPicker b={b} owner={owner} value={modelPreset} onChange={pick} />
        <button type="submit" className="btn small primary" disabled={disabled}>
          {card ? "Add note" : "Send"}
        </button>
      </div>
    </form>
  );
}

function BannerStack() {
  const { banners, clear, paused } = useCenter();
  const [hover, hovered] = useState(false),
    [focus, focused] = useState(false);
  const [editing, edit] = useState("");
  const [hidden, hide] = useState(document.hidden);
  useEffect(() => {
    const update = () => hide(document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  const expanded = hover || focus || banners.some((g) => g[0].key === editing);
  useEffect(() => {
    if (!banners.length) {
      hovered(false);
      focused(false);
      edit("");
    }
  }, [banners.length]);
  if (!banners.length || paused) return null;
  return (
    <aside
      aria-label="Notifications"
      className={"dh-stack" + (expanded ? " expanded" : "")}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") hovered(true);
      }}
      onPointerLeave={() => hovered(false)}
      onFocus={() => focused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) focused(false);
      }}
    >
      {banners.slice(0, expanded ? 5 : 3).map((group, i) => (
        <Banner
          group={group}
          key={group[0].key}
          behind={i > 0 && !expanded}
          paused={hidden || expanded}
          editing={editing === group[0].key}
          onEdit={(on) => edit(on ? group[0].key : "")}
        />
      ))}
      {expanded && banners.length > 1 && (
        <div className="dh-clear">
          <span>{banners.length} notifications</span>
          <button onClick={clear}>Clear all</button>
        </div>
      )}
    </aside>
  );
}
function Banner({
  group,
  behind,
  paused,
  editing,
  onEdit,
}: {
  group: Arrival[];
  behind: boolean;
  paused: boolean;
  editing: boolean;
  onEdit: (on: boolean) => void;
}) {
  const { dismiss, open, b } = useCenter();
  const e = group[0];
  const summary = group.length > 1;
  const close = () => dismiss(group);
  const swipe = useSwipe(close, close);
  const remaining = useRef(e.kind === "ask" || e.kind === "return" ? 12000 : summary ? 10000 : 8000);
  useEffect(() => {
    if (paused || behind || (!summary && e.kind === "failure")) return;
    const at = performance.now();
    const timeout = setTimeout(close, remaining.current);
    return () => {
      clearTimeout(timeout);
      remaining.current -= performance.now() - at;
    };
  }, [paused, behind, group]);
  return (
    <div
      role={e.kind === "failure" ? "alert" : "status"}
      inert={behind}
      className="dh-banner"
      ref={swipe.bind}
      {...(editing ? {} : swipe.handlers)}
      style={swipe.dx ? { transform: "translateX(" + swipe.dx + "px)" } : undefined}
    >
      {summary ? (
        <div className="dh-row">
          <button
            className="dh-read"
            onClick={() => {
              b.panel("inbox");
              close();
            }}
          >
            <BellIcon size={22} />
            <span className="dh-title">{group.length} updates in your Inbox</span>
          </button>
          <button className="dh-close" aria-label="Dismiss notification" onClick={close}>
            <CloseIcon />
          </button>
        </div>
      ) : (
        <Row
          item={e}
          close={close}
          onOpen={() => {
            open(group);
            close();
          }}
          editing={editing}
          onEdit={onEdit}
        />
      )}
    </div>
  );
}

export function NotificationSettings({ b }: { b: Board }) {
  const { prefs, configure, desktopError } = useCenter();
  const [permission, set] = useState(desktopState);
  const [asking, busy] = useState(false);
  const [failed, warn] = useState(false);
  const enabled = permission === "granted" && prefs.desktop;
  async function toggle() {
    if (enabled) {
      configure({ desktop: false, previews: false });
      return;
    }
    busy(true);
    warn(false);
    try {
      const answer = await enableDesktop();
      set(answer);
      if (answer === "granted") configure({ desktop: true, previews: false });
    } catch {
      warn(true);
    } finally {
      busy(false);
    }
  }
  return (
    <section className="dh-preferences" aria-label="Notification settings">
      <h3>Notifications</h3>
      <label className="check">
        <input
          type="checkbox"
          checked={prefs.banners}
          onChange={(e) => configure({ banners: e.target.checked })}
        />
        Show banners in DayHull
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={prefs.sound}
          onChange={(e) => {
            const sound = e.target.checked;
            configure({ sound });
            if (sound) {
              unlockSound();
              chime("ask");
            }
          }}
        />
        Play a chime for new activity
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={prefs.quiet}
          onChange={(e) => configure({ quiet: e.target.checked })}
        />
        Quiet hours · 22:00–08:30
      </label>
      {prefs.quiet && (
        <p className="hint">
          Only reminders you set for an exact time use sound or desktop alerts during quiet hours.
        </p>
      )}
      <div className="dh-desktop">
        <strong>Desktop alerts</strong>
        {permission !== "unavailable" && permission !== "denied" && (
          <button
            type="button"
            className="btn secondary small"
            disabled={asking || b.busy}
            aria-pressed={enabled}
            onClick={toggle}
          >
            {enabled ? "Turn off" : "Turn on"}
          </button>
        )}
      </div>
      <p className="hint">
        {DEMO
          ? "Desktop alerts are available in the local app."
          : permission === "unavailable"
            ? "Desktop alerts aren’t available in this browser. You can still use the Inbox and banners."
            : permission === "denied"
              ? "Desktop alerts are blocked. Allow notifications in your browser settings to turn them on."
              : "Keep DayHull open. When you switch away, this browser can show alerts. Background tabs may be delayed."}
      </p>
      {enabled && (
        <label className="check">
          <input
            type="checkbox"
            checked={prefs.previews}
            onChange={(e) => configure({ previews: e.target.checked })}
          />
          Show names and titles in desktop alerts
        </label>
      )}
      {(failed || desktopError) && (
        <p role="alert" className="hint">
          This browser couldn’t show desktop alerts. Check the Inbox for updates.
        </p>
      )}
    </section>
  );
}

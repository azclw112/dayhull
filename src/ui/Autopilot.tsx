import { useState } from "react";
import {
  autopilotOf,
  levels,
  trustMeans,
  trustWords,
  type Responsibility,
  type Change,
  type Draft,
  type Level,
} from "../autopilot.ts";
import { Avatar, Modal, when, type Board } from "./common.tsx";
import { Block, plural } from "./analytics/Parts.tsx";
import { Editor, recurring } from "./autopilot/Editor.tsx";
import "./analytics/review.css";
import "./autopilot/autopilot.css";

type Dialog =
  | { kind: "edit"; draft: Draft; id?: number }
  | { kind: "remove"; item: Responsibility }
  | { kind: "raise"; item: Responsibility; level: Level };
const blank = { owner: "", title: "", covers: "" };
export function Autopilot({ b }: { b: Board }) {
  const a = autopilotOf(b.s);
  const [dialog, open] = useState<(Dialog & { version: number }) | null>(null);
  const show = (d: Dialog) => open({ ...d, version: a.version });
  const close = () => open(null);
  const owners = [...new Set(a.items.map((i) => i.owner))];
  const repeated = recurring(b);
  const counts = { ask: "ask first", report: "report after", independent: "independent" };
  const summary = levels
    .map((level) => {
      const count = a.items.filter((i) => (a.paused || i.paused ? "ask" : i.level) === level).length;
      return count ? count + " " + counts[level] : "";
    })
    .filter(Boolean)
    .join(" · ");
  async function save(change: Change) {
    const next = await b.submit({ op: "autopilot", policyVersion: dialog?.version ?? a.version, change });
    if (next) {
      close();
      b.toast({
        text:
          change.kind === "remove" ? "Responsibility removed." : "Guidance saved for the next context check.",
      });
    }
    return !!next;
  }
  return (
    <main className="page">
      <div className="page-inner wide review autopilot">
        <header className="page-head review-head">
          <div>
            <h1>Autopilot</h1>
            <p>{summary || "Decide when your agents should check in."}</p>
          </div>
          {(a.items.length > 0 || a.paused) && (
            <button
              className={"btn small " + (a.paused ? "primary" : "secondary")}
              disabled={b.busy}
              onClick={() => void save({ kind: "pause", on: !a.paused })}
            >
              {a.paused ? "Resume guidance" : "Pause all guidance"}
            </button>
          )}
        </header>
        {a.paused && (
          <p className="ap-banner" role="status">
            Guidance paused. Agents will be asked to check with you first when they next read their context.
            Running work continues.
          </p>
        )}
        <Block
          title="Responsibilities"
          note="Agents read your guidance when they check DayHull. You control permissions in each agent’s client. Nothing here starts a task or approves an action."
          aside={
            <button className="btn small primary" onClick={() => show({ kind: "edit", draft: blank })}>
              Add responsibility
            </button>
          }
        >
          {!owners.length && (
            <div className="r-panel ap-empty">
              <h3>What keeps coming back to you?</h3>
              <p>
                Start with something you already hand over regularly, like preparing a pilot report. Choose
                who owns it and which decisions still need you.
              </p>
              <button
                className="btn small secondary"
                onClick={() =>
                  show({
                    kind: "edit",
                    draft: {
                      ...blank,
                      title: "Pilot report",
                      covers: "Compare pilot cohorts using the agreed activation event.",
                      alwaysAsk: "Ask before changing the metric or sharing the report.",
                    },
                  })
                }
              >
                Start with this example
              </button>
            </div>
          )}
          {owners.map((owner) => {
            const items = a.items.filter((i) => i.owner === owner);
            return (
              <section className="ap-agent" key={owner}>
                <div className="ap-agent-head">
                  <Avatar c={{ owner }} size={32} />
                  <h3>
                    {owner} <span>{items.length}</span>
                  </h3>
                  <button className="ap-link" onClick={() => b.panel({ to: owner })}>
                    Chat
                  </button>
                </div>
                <ul className="ap-rows">
                  {items.map((r) => (
                    <li key={r.id} className="ap-row">
                      <div className="ap-row-head">
                        <div className="ap-row-text">
                          <div className="ap-row-title">
                            {r.title}
                            {r.area && <span className="ap-chip">{r.area}</span>}
                            {(a.paused || r.paused) && <span className="ap-chip ap-hold">Paused</span>}
                          </div>
                          <span className="ap-row-covers">{r.covers}</span>
                        </div>
                        <div className="ap-actions">
                          <button
                            className="ap-link"
                            onClick={() => show({ kind: "edit", id: r.id, draft: r })}
                          >
                            Edit
                          </button>
                          <button
                            className="ap-link"
                            disabled={b.busy}
                            onClick={() => void save({ kind: "pause", id: r.id, on: !r.paused })}
                          >
                            {r.paused ? "Resume" : "Pause"}
                          </button>
                          <button
                            className="ap-link ap-remove"
                            onClick={() => show({ kind: "remove", item: r })}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                      {r.alwaysAsk && (
                        <p className="ap-boundary">
                          <b>Always ask</b> {r.alwaysAsk}
                        </p>
                      )}
                      <div className="ap-level">
                        <div className="seg" role="group" aria-label={"Check-ins for " + r.title}>
                          {levels.map((level, index) => {
                            const delta = index - levels.indexOf(r.level);
                            const blocked = delta > 1 || ((a.paused || r.paused) && delta > 0);
                            return (
                              <button
                                key={level}
                                aria-pressed={level === r.level}
                                disabled={b.busy || blocked}
                                title={delta > 1 ? "Move up one level at a time" : trustMeans[level]}
                                onClick={() => {
                                  if (delta > 0) show({ kind: "raise", item: r, level });
                                  else if (delta < 0) void save({ kind: "level", id: r.id, level });
                                }}
                              >
                                {trustWords[level]}
                              </button>
                            );
                          })}
                        </div>
                        <span className="ap-level-means">
                          {a.paused || r.paused ? "Ask before continuing while paused." : trustMeans[r.level]}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </Block>
        {repeated.length > 0 && (
          <Block
            title="Work that keeps coming back"
            note="Five or more cards in the same area in the past 30 days. Choose the scope yourself."
          >
            <ul className="ap-rows">
              {repeated.map(({ owner, area, count }) => (
                <li key={owner + "-" + area} className="ap-repeat">
                  <Avatar c={{ owner }} />
                  <span>
                    {owner} · {area} · {plural(count, "card")}
                  </span>
                  <button
                    className="ap-link"
                    onClick={() => show({ kind: "edit", draft: { ...blank, owner, area } })}
                  >
                    Define scope
                  </button>
                </li>
              ))}
            </ul>
          </Block>
        )}
        {a.changes.length > 0 && (
          <Block title="Change history">
            <ol className="ap-changes">
              {a.changes
                .slice()
                .reverse()
                .map((entry, index) => {
                  const item = entry.after ?? entry.before;
                  return (
                    <li key={a.changes.length - index}>
                      <time dateTime={new Date(entry.at).toISOString()}>{when(entry.at)}</time>
                      <span>
                        {item && (
                          <b>
                            {item.owner} · {item.title}{" "}
                          </b>
                        )}
                        {entry.description}
                      </span>
                    </li>
                  );
                })}
            </ol>
          </Block>
        )}
        {dialog && (
          <Modal
            title={
              dialog.kind === "edit"
                ? dialog.id
                  ? "Edit responsibility"
                  : "Add responsibility"
                : dialog.kind === "remove"
                  ? "Remove responsibility?"
                  : "Change check-ins?"
            }
            close={close}
          >
            {dialog.version !== a.version ? (
              <p role="alert">
                Your settings changed in another window. Close and reopen this form to review them.
              </p>
            ) : dialog.kind === "edit" ? (
              <Editor b={b} draft={dialog.draft} id={dialog.id} close={close} save={save} />
            ) : (
              <div className="ap-confirm">
                <h3>
                  {dialog.item.owner} · {dialog.item.title}
                </h3>
                <p>
                  {dialog.kind === "remove"
                    ? "This guidance will disappear from the agent’s next context check. Existing cards and running work stay in place."
                    : trustMeans[dialog.level]}
                </p>
                {dialog.kind === "raise" && <p>Existing exceptions and client permissions still apply.</p>}
                <div className="ap-actions">
                  <button className="btn small plain" onClick={close}>
                    Cancel
                  </button>
                  <button
                    className="btn small primary"
                    disabled={b.busy}
                    onClick={() =>
                      void save(
                        dialog.kind === "remove"
                          ? { kind: "remove", id: dialog.item.id }
                          : { kind: "level", id: dialog.item.id, level: dialog.level },
                      )
                    }
                  >
                    {dialog.kind === "remove" ? "Remove" : "Use “" + trustWords[dialog.level] + "”"}
                  </button>
                </div>
              </div>
            )}
          </Modal>
        )}
      </div>
    </main>
  );
}

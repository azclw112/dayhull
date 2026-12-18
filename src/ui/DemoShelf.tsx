import { useState } from "react";
import { latest, status } from "../core.ts";
import { Modal, type Board } from "./common.tsx";
import { sampleURL } from "./Files.tsx";
import { ChatIcon, ReviewIcon, VariationsIcon } from "./icons.tsx";
import "./examples.css";

export function DemoShelf({ b }: { b: Board }) {
  const [menu, show] = useState(false),
    [hidden, hide] = useState(false),
    [more, explore] = useState(false);
  const find = (key: string) => b.s.cards.find((c) => latest(c).ask.key === key)!;
  const proof = find("proofs");
  const photos = latest(proof).ask.files ?? proof.history[0].ask.files;
  const emailKeys = ["support", "welcome", "forward", "followup"];
  function open(key: string, keys: string[] = [key]) {
    show(false);
    explore(false);
    const c = find(key);
    b.open(c, keys.map(find), "Demo examples");
  }
  function panel() {
    const chat = b.s.chats?.find((c) => c.owner === "Design" && !c.archivedAt);
    b.panel(chat ? { chatId: chat.id } : { to: "Design" });
  }
  if (hidden)
    return (
      <button className="restore-demo" onClick={() => hide(false)}>
        Explore the demo ›
      </button>
    );
  const main = find("import"),
    progress = status(main);
  const label =
    progress === "waiting"
      ? latest(main).revision === 1
        ? "Unblock Product"
        : "Review the update"
      : progress === "finished"
        ? "See the result"
        : "Follow the handoff";
  return (
    <>
      <section className="demo-shelf" aria-label="Interactive examples">
        <div className="demo-scroll">
          <button
            className="run-example"
            onClick={() => open("import")}
            title="Try the company ID decision and see Product return with revised copy"
          >
            {label} <span>→</span>
          </button>
          <button onClick={() => open("recap")}>
            <span className="pdf-badge">PDF</span>Review PDF
          </button>
          <button onClick={() => open("brand", ["brand", "proofs"])}>
            {photos && <img src={sampleURL(photos[0])} alt="" />}Photos
          </button>
          <button onClick={() => show(true)}>
            <span className="envelope" aria-hidden />
            Emails <em>4</em>
          </button>
          <button onClick={() => open("variants")}>
            <VariationsIcon />
            Variations
          </button>
          <button onClick={panel}>
            <ChatIcon size={16} />
            Chat & models
          </button>
          <button onClick={() => b.go("review")}>
            <ReviewIcon size={16} />
            Analytics
          </button>
          <button onClick={() => explore(true)}>More examples…</button>
        </div>
        <button
          className="hide-demo"
          onClick={() => hide(true)}
          title="Hide interactive examples"
          aria-label="Hide interactive examples"
        >
          ×
        </button>
      </section>
      {more && (
        <Modal title="More examples" close={() => explore(false)}>
          <p>Try a different way to unblock the team. This demo keeps everything in the current tab.</p>
          <div className="model-list">
            {["proofs", "sandbox", "print", "upload"].map((key, i) => (
              <button type="button" key={key} onClick={() => open(key)}>
                <span>
                  {["Image gallery", "Confirm access", "Quick errand", "Provide a file"][i]}
                  <small>{latest(find(key)).ask.title}</small>
                </span>
                <span>›</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                explore(false);
                b.go("side");
              }}
            >
              <span>
                Side quests<small>See which decisions can wait until your evening</small>
              </span>
              <span>›</span>
            </button>
            <button
              type="button"
              onClick={() => {
                explore(false);
                b.go("usage");
              }}
            >
              <span>
                Agent usage<small>Compare models, sessions and token limits</small>
              </span>
              <span>›</span>
            </button>
            <button
              type="button"
              onClick={() => {
                explore(false);
                b.panel("inbox");
              }}
            >
              <span>
                Inbox<small>Reply without leaving Today</small>
              </span>
              <span>›</span>
            </button>
          </div>
        </Modal>
      )}
      {menu && (
        <Modal title="Email reviews" close={() => show(false)}>
          <p>
            Inspect a thread, edit a subject or request a rewrite. Approvals go to a simulated agent. Nothing
            gets mailed.
          </p>
          <div className="model-list">
            {emailKeys.map((key, i) => {
              const c = find(key),
                original = c.history[0].ask.body;
              return (
                <button key={key} type="button" onClick={() => open(key, emailKeys)}>
                  <span>
                    {["Reply", "New message", "Forward with PDF", "Follow-up"][i]}
                    <small>{original.type === "review" && original.email?.subject}</small>
                  </span>
                  <span>›</span>
                </button>
              );
            })}
          </div>
        </Modal>
      )}
    </>
  );
}

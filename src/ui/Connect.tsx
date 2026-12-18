import { useEffect, useState } from "react";
import { api } from "./session.ts";
import type { Board } from "./common.tsx";
import { slug } from "../core.ts";
import { clients, connection, type Client, type Paths } from "../setup.ts";

function Copy({ text, label }: { text: string; label: string }) {
  const [state, set] = useState("");
  useEffect(() => {
    set("");
  }, [text]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      set("Copied");
    } catch {
      set("Select the text above to copy");
    }
  }
  return (
    <div className="copy-piece">
      <code className="snippet">{text}</code>
      <button className="link-inline" onClick={() => void copy()}>
        {state || label}
      </button>
    </div>
  );
}

export function Connect({ b }: { b: Board }) {
  const [paths, save] = useState<Paths | null>(null);
  const [failed, fail] = useState(false);
  const [client, choose] = useState<Client>("codex"),
    [name, title] = useState("codex"),
    [planner, enable] = useState(false);
  useEffect(() => {
    if (DEMO) return;
    const ctrl = new AbortController();
    void api("/setup", { signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw Error();
        save(await res.json());
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail(true);
      });
    return () => ctrl.abort();
  }, []);
  if (DEMO || failed)
    return (
      <>
        <p>
          {DEMO
            ? "This is an isolated demo. Start the local DayHull app to receive real work."
            : "Could not load your local commands. Run this in the DayHull folder."}
        </p>
        <Copy text="bun run connect" label="Copy setup command" />
        <p>
          Choose Codex, Claude Code, Hermes or a shell worker. Give it the instructions in{" "}
          <code>AGENT.md</code>. Use a different name for each worker.
        </p>
        <p>
          Want to see an actual worker resume? Start a disposable local trial from the DayHull folder. It
          needs no model account.
        </p>
        <Copy text="bun run try-resume" label="Copy trial command" />
        <p>
          Once your agent is connected, run <code>bun run link-worker</code> and start DayHull with{" "}
          <code>bun run start --linked</code> to resume a specific session whenever you answer.
        </p>
      </>
    );
  const valid = slug.safeParse(name).success;
  const linked = b.routes.find((r) => r.owner === name);
  const recipe = paths && valid && connection(paths, client, name, planner);
  return (
    <>
      <p>
        Run the agent on the same computer and give each worker a distinct name. Use that exact name to assign
        it work. The setup command registers one worker as <code>dayhull</code>. For multiple workers in one
        client, use separate client profiles with their own MCP setup.
      </p>
      <div className="seg narrow client-choice">
        {(Object.keys(clients) as Client[]).map((id) => (
          <button
            key={id}
            aria-pressed={client === id}
            onClick={() => {
              choose(id);
              if (Object.hasOwn(clients, name)) title(id);
            }}
          >
            {clients[id]}
          </button>
        ))}
      </div>
      <label>
        Worker name
        <input
          value={name}
          onChange={(e) => title(e.target.value)}
          maxLength={48}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      {!valid && <p className="validation">Use letters, digits, _ or internal hyphens. “You” is reserved.</p>}
      <label className="check">
        <input type="checkbox" checked={planner} onChange={(e) => enable(e.target.checked)} /> Let this worker
        plan across all cards
      </label>
      {planner && (
        <p className="hint">
          Only enable this for one trusted planner. It can read all waiting questions and their planning
          details, suggest priorities and add daily briefs. Email threads and attachments are excluded from
          planning.
        </p>
      )}
      {recipe && (
        <>
          <h3>1 · Connect {clients[client]}</h3>
          <p className="hint">
            {client === "hermes"
              ? "Merge this into the chosen Hermes profile. Keep any existing mcp_servers entries."
              : client === "writer"
                ? "Use this command in a terminal to check the inbox."
                : "Run this from your project directory in a terminal. It registers a local MCP server named dayhull."}
          </p>
          <Copy text={recipe.snippet} label={client === "hermes" ? "Copy configuration" : "Copy command"} />
          <h3>2 · Give {name} the workflow</h3>
          <p className="hint">Start a fresh session with your agent. Include this with its first task.</p>
          <Copy text={recipe.prompt} label="Copy instructions" />
          <h3>3 · Resume automatically</h3>
          <p className="hint">
            Try a harmless assignment first. Look for actual pickup in Steps.{" "}
            {client === "claude"
              ? "Claude Code may need permission to call individual DayHull tools in this profile. "
              : ""}
            If pickup is missing, check tool access before retrying.
          </p>
          {linked ? (
            <p className="hint">
              {name} is linked. Answer a card or send a chat to start a turn.
              {linked.presets.length > 0 && " Model choices include " + linked.presets.join(", ") + "."}
            </p>
          ) : (
            <>
              <p className="hint">
                Run this once in your DayHull folder. Enter <strong>{name}</strong>, the{" "}
                {client === "writer" ? "stdio" : client} adapter, the existing session ID, executable and
                trusted project folder. You can add model choices as label=model pairs. Use a separate session
                for each worker. If you have a separate client profile, supply its directory when prompted.
              </p>
              <Copy text="bun run link-worker" label="Copy link command" />
              <p className="hint">
                Restart the board with the same data directory and reload this tab. Assignments, answers,
                nudges, notes and chat messages can start paid turns. Keep your client’s normal approval
                checks.
              </p>
              <Copy text="bun run start --linked" label="Copy start command" />
            </>
          )}
        </>
      )}
      <p className="hint">
        {b.routes.length
          ? "Linked workers · " + b.routes.map((r) => r.owner).join(", ")
          : "No worker sessions are linked. The board saves answers for inbox pickup."}{" "}
        See docs/resume.md for turn delivery and model presets.
      </p>
    </>
  );
}

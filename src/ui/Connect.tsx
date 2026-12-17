import { useEffect, useState } from "react";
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

export function Connect() {
  const [paths, save] = useState<Paths | null>(null);
  const [failed, fail] = useState(false);
  const [client, choose] = useState<Client>("codex"),
    [name, title] = useState("codex"),
    [planner, enable] = useState(false);
  useEffect(() => {
    if (DEMO) return;
    const ctrl = new AbortController();
    void fetch("/setup", { headers: { "X-DayHull": "1" }, signal: ctrl.signal })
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
        <p>After saving a goal on the live board, try a handoff without a model from a second terminal.</p>
        <Copy text="bun run worker demo sample --wait 120" label="Copy sample command" />
      </>
    );
  const valid = slug.safeParse(name).success;
  const recipe = paths && valid && connection(paths, client, name, planner);
  return (
    <>
      <p>
        Run the agent on the same computer and give each worker a distinct name. Use that exact name to assign
        it work.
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
          Only enable this for one trusted planner. It can read every waiting question and draft, suggest
          priorities and add daily briefs.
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
        </>
      )}
      <p className="hint">
        A worker must be running to pick up your answer. If it stops, your answer stays queued for its next
        check.
      </p>
    </>
  );
}

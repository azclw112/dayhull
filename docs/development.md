# Developing DayHull

The product is the loop from a goal to a decision to an outcome. You can connect an existing agent without changing the interface.

## Where to start

| Concern | Entry point |
| --- | --- |
| UI shell, navigation, updates, shortcuts | [app.tsx](../src/app.tsx), [data.ts](../src/ui/data.ts) |
| The day, triage and focus | [Home](../src/ui/Home.tsx), [Lanes](../src/ui/Lanes.tsx), [Focus](../src/ui/Focus.tsx), [Rows](../src/ui/Rows.tsx) |
| One question and its history | [Detail](../src/ui/Detail.tsx), [Decide](../src/ui/Decide.tsx) |
| Priorities, effort, deadlines, Later and Team | [engine](../src/engine) |
| Commands, validation and state changes | [core.ts](../src/core.ts), [brief.ts](../src/brief.ts) |
| Shared SQLite state | [storage.ts](../src/storage.ts) |
| Local HTTP server and browser bundle | [web.ts](../src/web.ts), [build.ts](../src/build.ts) |
| Worker behavior and transports | [worker-api.ts](../src/worker-api.ts), [agent.ts](../src/agent.ts), [worker.ts](../src/worker.ts) |
| Fictional examples and offline demo | [demo.ts](../src/demo.ts), [preview.ts](../src/preview.ts) |

## The handoff

The human submits a goal with the last known goal version. A worker reads that version, researches a task and files one prepared question. The worker name and task key identify an ongoing piece of work. The card ID and revision identify exactly what a person is answering.

```text
worker asks      → waiting   → human answers → queued
human assigns    → queued
queued           → worker acknowledges       → received
received         → worker reports a result   → finished
received         → worker needs more input   → waiting on the same card, new revision
```

An answer and its queued state are stored in one transaction. A second answer or an update for a superseded revision is refused. Repeating an identical question with the same key returns the existing card while that round is current. The worker should checkpoint before acknowledgement and reconcile prior work before retrying outside actions.

A worker can read its own active inbox or request an exact card. Finished and dropped cards are omitted by default. A dropped card is a stop signal. Updating a note leaves the question open. If a host is offline, the session can resume with the same worker name. For payloads and wait semantics see [AGENT.md](../AGENT.md).

## What to change

- **New runtime** — Connect over stdio MCP. For shell access, read the worker CLI’s JSON output. Both use the same logic. Keep API keys, host permissions and process management in your runtime. Do not script clicks or write directly to SQLite.
- **New priority policy** — Start in [judgment.ts](../src/engine/judgment.ts). The engine projects a day from the current state and time. It does not interpret a free-text goal. Workers supply an impact judgment. An optional [planner](../PLANNER.md) can compare all waiting questions against a complete snapshot.
- **New presentation** — Keep the ID and revision attached to every action. Use the same state transitions in the demo and live board. Show a result only when the worker actually reports one.

The board is one versioned JSON state in SQLite. Writers use an immediate transaction. The browser polls for changes using an ETag. Reads also settle expired goals, daily rankings and scheduled returns. A reminder appears when the board is next read. This deliberately favors a small local board. There is no hosted sync, background scheduler, model routing or multi-user access control.

## Verification

```sh
bun install --frozen-lockfile --ignore-scripts
bun run check
bun test
bun run preview
```

The tests use temporary directories. They include actual stdio MCP and HTTP processes, competing writes, stale decisions, restarts, local calendar boundaries, planner permissions and worker retries. To repeat the optional UI smoke test, use a Python environment with Playwright and its Chromium browser installed, then run `python3 scripts/browser_smoke.py` after building the preview.

For a fresh local session with sample data, use `/demo` on the local server. The standalone preview uses system fonts and embeds its code, bundled library notices and fictional fixture data. It has no connection to a live board.

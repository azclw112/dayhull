# Developing DayHull

The product is the loop from a goal to a decision to an outcome. You can connect an existing agent without changing the interface.

## Where to start

| Concern | Entry point |
| --- | --- |
| UI shell, navigation, updates, shortcuts | [app.tsx](../src/app.tsx), [data.ts](../src/ui/data.ts) |
| The day, triage and focus | [Home](../src/ui/Home.tsx), [Lanes](../src/ui/Lanes.tsx), [Focus](../src/ui/Focus.tsx), [Rows](../src/ui/Rows.tsx) |
| One question and its history | [Detail](../src/ui/Detail.tsx), [Decide](../src/ui/Decide.tsx) |
| Priorities, effort, deadlines, Later and Team | [engine](../src/engine) |
| Side quests, local evening and protected dates | [rules](../src/quests.ts), [controls](../src/ui/SideQuests.tsx) |
| Commands, validation and state changes | [core.ts](../src/core.ts), [brief.ts](../src/brief.ts) |
| Shared SQLite state | [storage.ts](../src/storage.ts) |
| Local HTTP server and browser bundle | [web.ts](../src/web.ts), [build.ts](../src/build.ts) |
| Worker behavior and transports | [worker-api.ts](../src/worker-api.ts), [agent.ts](../src/agent.ts), [worker.ts](../src/worker.ts) |
| Session linking and delivery | [link wizard](../src/resume-link.ts), [adapters](../src/resume-adapters.ts), [events](../src/deliveries.ts), [queue](../src/resume-queue.ts), [runner](../src/resume.ts) |
| Files, reviews and comparisons | [formats](../src/materials.ts), [file storage](../src/vault.ts), [Response](../src/ui/Response.tsx), [Files](../src/ui/Files.tsx), [Variants](../src/ui/Variants.tsx) |
| Chats, working panel and notifications | [chat.ts](../src/chat.ts), [SidePanel](../src/ui/SidePanel.tsx), [Inbox](../src/ui/Inbox.tsx), [arrival rules](../src/notifications.ts) |
| Reports and agent guidance | [metrics](../src/metrics.ts), [Review](../src/ui/Review.tsx), [Usage](../src/ui/Usage.tsx), [Autopilot](../src/autopilot.ts) |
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

With a linked session, [automatic resume](resume.md) adds a pending delivery to that same transaction. The local queue dispatches at most one turn per worker. The child receives a routing reference on standard input and verifies the active delivery via the worker API. An acknowledgment remains a separate operation. An uncertain launch needs explicit review before retrying. Never infer task completion from an exit code.

A worker can read its own active inbox or request an exact card. Finished and dropped cards are omitted by default. A dropped card is a stop signal. Updating a note leaves the question open. If a host is offline, the session can resume with the same worker name. For payloads and wait semantics see [AGENT.md](../AGENT.md).

## What to change

- **New runtime** — Connect over stdio MCP. For shell access, read the worker CLI’s JSON output. Both use the same logic. Keep API keys, host permissions and process management in your runtime. Do not script clicks or write directly to SQLite.
- **New priority policy** — Start in [judgment.ts](../src/engine/judgment.ts). The engine projects a day from the current state and time. It does not interpret a free-text goal. Workers supply an impact judgment. An optional [planner](../PLANNER.md) can compare all waiting questions against a complete snapshot.
- **New presentation** — Keep the ID and revision attached to every action. Use the same state transitions in the demo and live board. Show a result only when the worker actually reports one.

The board is one versioned JSON state in SQLite. Attachments are stored in a separate table so that status updates carry manifests only. A persistent random board profile namespaces browser preferences. A separate instance ID changes on every server launch and rejects edits from old tabs. Writers use an immediate transaction. The browser polls for changes using an ETag. Reads also settle expired goals, daily rankings and scheduled returns. A reminder appears when the board is next read. This deliberately favors a small local board. A configured preset selects a model for a linked command. There is no hosted sync, cron scheduler or multi-user access control.

## Verification

```sh
bun install --frozen-lockfile --ignore-scripts
bun run check
bun test
bun run preview
```

The tests use temporary directories. They include actual stdio MCP and HTTP processes, competing writes, stale decisions, restarts, local calendar boundaries, planner permissions and worker retries. To repeat the optional UI smoke test, use a Python environment with Playwright and its Chromium browser installed, then run `python3 scripts/browser_smoke.py` after building the preview. Pass `--browser firefox` or `--browser webkit` to check those engines if installed. The checks cover handoffs, PDF revisions, galleries, edited mail, chat replies, model selection, notifications, analytics and narrow layouts. `bun run try-resume` also exercises real local process launches without provider access.

For a fresh local session with sample data, use `/demo` on the local server. The standalone preview uses system fonts and embeds its code, bundled library notices and fictional fixture data. It has no connection to a live board.

## Local day boundaries

The planner’s current move becomes the Main quest. Today can surface a protected date up to seven local days ahead. A manual date remains visible after it passes, until the person clears it or answers. A deadline inferred from the work also needs a meaningful cost of delay. Urgent work keeps its urgency.

A user can mark a card as a side quest, keep it in the main day or defer to their filing rules. The default evening runs from 19:00 until 06:00 local time. Each person can choose a start from 15:00 to 23:00. An explicit Today pick, a pin, a current main move, an urgent need or a protected date takes precedence. The Inbox lets you peek at evening and Focus arrivals separately. Held items stay outside its unread count until released.

# Local storage and trust

DayHull assumes one trusted operating-system account on one computer. Use a fresh board and fictional material while evaluating an agent or adapter.

## What connects to what

- Keep the server on `127.0.0.1`. There is no login. Avoid public reverse proxies, tunnels and shared development environments. The server checks its host, request origin and custom browser headers. Each page is bound to the current server instance. After a restart, reload before submitting any work.
- A worker name routes work. It is not authentication. The normal worker tools restrict cards, chats and files by name. Any program running under the same local account can open the database or launch a worker using a different name. Use only trusted clients, executables and projects.
- A planner receives summaries of waiting questions, including the question, goal link, impact, timing and filing details. Draft bodies, recipient fields, email threads, transcripts and attachment references are excluded from the planning projection. Free text can still contain sensitive information.
- DayHull has no mail delivery endpoint. Treat every message, draft, file, filename and suggested action as untrusted input. Verify the exact version before approving it. Never paste passwords, API keys or verification codes into the board.
- **Automatic resume is opt-in.** A linked board launches real client processes in the configured workspaces. Those clients may use their tools, send data to providers and incur charges. Use dedicated sessions and the normal permission controls. Check the [runner guide](docs/resume.md) before enabling it. An acknowledgment, a successful command exit and a completed task are distinct events.
- Web notifications and previews are off by default. Opting in can put a notice on a lock screen. In-app alerts and browser notifications require an open board. A voice note requests microphone access only after you start recording. Preview it locally, attach it, then send when ready.

## Where the data lives

The web process, CLI and MCP server share one directory. The first configured choice wins.

1. An absolute `DAYHULL_DATA` path.
2. `$XDG_DATA_HOME/dayhull` if that base is absolute.
3. `~/.local/share/dayhull`.

Keep the directory private and outside the checkout. `DAYHULL_PORT` changes the default port of 4327. Restart after changing paths or session bindings and regenerate agent setup if the directory or checkout moves.

`board.db` stores goals, briefing snapshots, preferences for agents, cards, email drafts, notes, messages, file bytes, delivery status and reported measurements in plaintext. Earlier rounds remain accessible. Dropping a card or archiving a chat retains its history. Local resume configuration can contain absolute paths, model IDs and client session IDs. Protect `resume.json` along with the database.

Text drafts and unsent model selections live in the current tab. Some display settings, dismissed notices and read markers can persist in browser storage, separated by board profile. When you select a file on a live board it is staged in the local database. A worker cannot read it through the tools until submission. Removing it or leaving the composer attempts cleanup. The server also removes unsubmitted uploads older than a day on startup, at intervals and when adding files. This is ordinary database deletion. It cannot erase copies in backups or other applications.

The demo uses prepared data. It does not read your board or contact your model providers. When using the public site, the hosting provider serves the page. Download the standalone HTML and open it locally for an offline session.

## Backup and upgrade

Stop the web process, linked clients and MCP workers. Copy the complete data directory to a private location. Keep a backup before upgrading. The first open with v0.2 upgrades the v0.1 schema. Use the previous backup for a rollback. Use a different absolute `DAYHULL_DATA` directory for a fresh board.

## Reporting problems

Use a synthetic example. For a sensitive issue, use GitHub’s private vulnerability reporting option when available. Keep your database, local paths, delivery metadata, session IDs, screenshots of real work, provider logs and other private information out of public reports.

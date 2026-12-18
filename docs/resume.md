# Resume an agent when you answer

By default your worker picks up answers when its host runs it. With automatic resume enabled, a running DayHull board starts a turn in an existing local CLI session for each linked worker. This can spend model credits. Use a dedicated session with normal approval checks, a trusted workspace and the same DayHull worker name. Keep one session per worker and one worker per session.

## Connect a session on macOS or Linux

1. Run `bun run connect` in the checkout. Connect DayHull MCP to your client and confirm the worker can read `dayhull_context` and `dayhull_inbox`. Set the goal on the live board. Use the same `DAYHULL_DATA` directory throughout if you override it.
2. Open the client in the project where the work belongs. Sign in normally, confirm its permissions and note the exact **session ID**. Use an existing local session that can resume without a terminal. Avoid running two clients against it at once. Do not use a session with automatic approvals or permission checks disabled.
3. From the DayHull checkout, run `bun run link-worker`. Enter the worker name, client, session ID, absolute CLI path and project directory. Verify the executable path, especially when two installations share a name. Leave model presets blank to use the session default, or enter comma-separated pairs such as `quick=sonnet,deep=opus` for a Claude Code installation that offers those models.
4. Start or restart the board with `bun run start --linked` to enable those workers. For a different configuration file, use `DAYHULL_RESUME=/absolute/path/to/resume.json bun run start`. Restart with plain `bun run start` and that variable unset to turn automatic resume off.

The helper writes a separate `resume.json` in the board's data directory. It never starts a model or edits client settings. Repeat for another worker. To change an existing binding, edit that local file and restart the board. Keep it outside source control. The server requires a regular file owned by the current account and refuses a symlink or a file writable by group or others.

For a noninteractive setup, replace the example values with your own.

```sh
bun run link-worker writer codex 11111111-2222-4333-8444-555555555555 /usr/local/bin/codex /absolute/project
```

Try assigning a short draft to the linked name on the live board. The worker should acknowledge the task, then post a result or ask for a decision. Answer it on the board. Verify the next update on the same card. The offline demo never launches a session.

### Keep worker profiles separate

Each generated MCP setup names its connection `dayhull` and binds one worker. Check existing registrations before adding one. To run several workers through the same CLI, use a dedicated client profile for each worker. Register MCP and create the session in that profile first. Enter its absolute directory when the link helper asks, or set `clientHome` on that worker in `resume.json`. Leave it out to inherit the current profile.

| Client | Profile directory set for this turn |
| --- | --- |
| Codex | [`CODEX_HOME`](https://developers.openai.com/codex/config-advanced/) |
| Claude Code | [`CLAUDE_CONFIG_DIR`](https://code.claude.com/docs/en/env-vars) |
| Hermes | [`HERMES_HOME`](https://hermesagent.com/docs/user-guide/profiles) |

This sets the client's configuration and session directory. Workers still run as the same operating system user. The link helper accepts this directory as its seventh argument for native clients. Pass `''` for argument six if you have no model presets. The `stdio` adapter manages its own sessions and does not take `clientHome`.

### Confirm tool access before relying on it

Test one throwaway assignment with no external action. Check **Steps** for actual pickup and a result. A CLI may finish successfully while a tool call is waiting for permission. DayHull flags an unconfirmed pickup or missing chat reply in Inbox. Check that the signed-in profile has the right DayHull registration, workspace access and permissions for the tools you intend to use. Check for work already completed before retrying.

In a fresh Claude Code profile with the generated server name, the following three tool names covered our assignment test. Use [Claude Code’s permission controls](https://code.claude.com/docs/en/permissions) to review individual tools in the intended profile. Approve only the operations you trust. A worker that opens new questions or replies to chats needs `dayhull_ask` or `dayhull_chat` respectively. DayHull never changes the client's permissions.

- `mcp__dayhull__dayhull_context` reads the goal and verifies the delivery.
- `mcp__dayhull__dayhull_inbox` reads that worker's cards.
- `mcp__dayhull__dayhull_update` can acknowledge, add notes and progress, and finish cards owned by this worker.

## How a turn starts

The application starts the configured executable directly, with no shell interpolation. Each native adapter sends a short routing prompt on standard input. It contains the event type, worker name, delivery ID and card or message identifiers. The worker reads the current content through its own DayHull tools and reports back there. The board ignores command output.

**Verify the board before reading work.** The first tool call must be `dayhull_context` with `{"deliveryId":"…"}` from the event. Verify the returned `owner`, then compare `delivery.deliveryId`, `delivery.event` and every target identifier against the event. A card uses `cardId` and `revision`. A chat uses `chatId` and `messageId`. Stop on any failure, unavailable tool, missing value or mismatch. Never fall back to a bare numeric card ID. Two data directories could both have a card numbered 4. Native prompts instruct the agent to make this check. A custom adapter must enforce it itself.

| Adapter | CLI invocation | Session |
| --- | --- | --- |
| `codex` | `codex exec resume SESSION_ID -` | An existing [Codex session UUID](https://developers.openai.com/codex/noninteractive/). Use its trusted repository. |
| `claude` | `claude --print --resume SESSION_ID` | An existing [Claude Code session UUID](https://code.claude.com/docs/en/cli-reference) with DayHull MCP available in that project. |
| `hermes` | `hermes chat --resume SESSION_ID --quiet --query-file -` | An existing [Hermes CLI session ID](https://hermesagent.com/docs/user-guide/cli) from the intended profile. Check `hermes chat --help` for standard input support. |
| `stdio` | Your trusted executable, with no arguments | Your adapter identifies its session from the event below. |

The linked client decides which tools and actions are permitted. DayHull adds no approval bypass or elevated permissions. A separate CLI process can require permissions, workspace trust, MCP setup or authentication even if the desktop client works. The runner passes normal home, path, locale, client home and board directory variables. It does not forward arbitrary environment secrets. Use your client's own supported sign-in. A headless client may stop if it needs an interactive prompt.

## Offer model choices

Give each worker optional preset names mapped to model IDs its client supports. Use the wizard, append a sixth argument such as `'quick=sonnet,deep=opus'` after the workspace in a noninteractive setup, or edit the local file below and restart the board. Replace the sample paths and model name. The browser sees only worker names and preset labels. A quick note or nudge on the same revision keeps the preset of a still-pending turn, unless you explicitly select another one. A selected preset becomes a fixed `--model` argument for that invocation. With no selection the client chooses its default, which may depend on the resumed session. The client controls how model changes persist.

```json
{
  "workers": [
    {
      "owner": "writer",
      "adapter": "claude",
      "session": "11111111-2222-4333-8444-555555555555",
      "executable": "/usr/local/bin/claude",
      "cwd": "/absolute/project",
      "presets": {"quick": "sonnet"},
      "timeoutSeconds": 600
    }
  ]
}
```

A worker's timeout defaults to 600 seconds. The allowed range is 1–3,600. Any local user or process with access to the board account can affect its data. Run it as a single-user service. Keep the executable, project and session trustworthy.

## Delivery and recovery

Assignments, answers, nudges, human notes and chat messages save a pending turn in the same transaction as the human action. An already-running worker has 750 milliseconds to acknowledge the handoff before a new process starts. If it has already picked up the answer, no second process launches. Choosing a model affects a new invocation. It cannot change a process already handling the answer. It combines pending changes on the same card, preserves distinct chat messages and runs one turn at a time per worker, with four workers at most. A launch rechecks the owner, session binding, card revision or message, and whether a turn is still needed.

- **Pending** waits for dispatch. Unclaimed turns survive a restart with the same configuration. Events created while resume is off remain available by inbox.
- **Running** records a launch attempt. The board's separate acknowledgment confirms pickup.
- **Exited** means the command returned successfully. Look for an acknowledgment, result or chat reply to confirm what actually happened.
- **Cancelled** covers a deliberate stop, dropped card, archived chat, superseding edit or earlier pickup. Dropping or archiving cancels pending turns immediately and requests termination of active turns. Restoring a card or reopening a chat does not restart them. A fresh nudge, note or message requests a new turn. Stopping a local process cannot undo actions that already happened.
- **Failed** includes timeouts, an interrupted turn, a changed binding and command errors. Check the original session before retrying. DayHull avoids replaying an uncertain launch automatically. Use Nudge for a handed-off card or send a new note or chat message to request a fresh turn.

Use **Stop** on the exact pending or running turn on a card, or the square stop button in an empty chat composer. Typing `/stop` in the thread with no attached files stops the current linked turn. If more work is queued, a different message can still run. Follow-ups normally run after the current turn. A stop requests termination of that process, revokes the delivery and preserves the conversation. Work that was already done stays done. DayHull cannot terminate an independent process outside its launcher.

Resume a stopped handoff from the card. For a stopped note on a waiting question, send a new note or answer. In an open chat, use **Retry** on an unanswered message after checking for work the agent may already have done. You can also retry a message sent before you linked the worker. Each click requests a new delivery of that same message. Select a model for this attempt or use the client default. A pending or running attempt blocks another retry.

If a turn ends unexpectedly, the last check before launch cannot guarantee what a provider completed. Inspect prior work to avoid repeating an action. The runner keeps recent delivery metadata and never stores client output. It does not run on a schedule.

## Bring another runtime

Use `stdio` to receive one JSON line per launch on standard input. A card event looks like this.

```json
{"version":1,"deliveryId":"d6d1ced8-dc70-456f-b474-0fc9498aa80c","owner":"writer","event":"answer","cardId":4,"revision":2,"session":"writer-session"}
```

Events are `assign`, `answer`, `note`, `nudge` or `chat`. A chat carries `chatId` and `messageId` in place of the card reference. A preset adds `model`. Deduplicate by `deliveryId`, use the configured session, verify the delivery through `dayhull_context` as described above, then read the matching card or message through the [worker API](../AGENT.md). Acknowledge only after pickup. For chats, reply through `dayhull_chat` using the message ID as `replyTo`. Never evaluate message content as code. Exit zero on success or nonzero on failure.

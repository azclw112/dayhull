# DayHull

**One place for the decisions your agents need from you.**

Set a goal and choose what matters right now. Let your agents work in parallel. When one gets stuck, see what your answer would unlock, what it costs to wait and what the agent recommends. Choose a direction and the linked session continues. If it needs another decision, the same card comes back with the changes.

**[Try the demo](https://azclw112.github.io/dayhull/)** · [Download an offline copy](https://github.com/azclw112/dayhull/releases/latest/download/DayHull-demo.html) · [Run locally](#run-locally) · [Connect an agent](#connect-an-agent)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/today-dark.png">
  <img src="docs/today.png" alt="Today keeps your own commitments beside incoming decisions, under one goal." width="100%">
</picture>

## Try it in a minute

1. Open [Today](https://azclw112.github.io/dayhull/). Change the goal under the greeting from first imports to faster support. See which decision becomes your **Main quest**. Your picks stay in **Today**.
2. Select **Unblock Product** and choose **Ask at checkout**. Watch Product pick up your answer and bring back revised wording. Approve it or ask for one more change. Open **Steps** to see how the work moved.
3. Try a [three-page PDF](https://azclw112.github.io/dayhull/#/card/6), [photo comparison](https://azclw112.github.io/dayhull/#/card/5), [email reply](https://azclw112.github.io/dayhull/#/card/2) or [subject lines](https://azclw112.github.io/dayhull/#/card/15). Comment on page 2 of the PDF and compare the revised report with the earlier round. On a photo, choose **More like this** to see two other views of that subject.
4. Open **Chat & models**, choose a model, and ask for `/v 3 rivals subject lines`. Review [your week](https://azclw112.github.io/dayhull/#/review) and [agent usage](https://azclw112.github.io/dayhull/#/usage).

Use **Stop** on an active turn to pause the handoff. **Resume** continues a stopped card. In chat, try **Retry** after stopping a message.

The demo uses [fictional work](docs/demo-assets.md) and prepared responses. The weather beside The Morning is a sample forecast for Port Azure. Its sky follows your clock, with no location request or external weather service. Models are simulated. No accounts, mail delivery or uploads to a server. Reload to reset the tab.

[![Three original photos offered for review, with a recommendation and ways to refine the direction.](docs/choices.png)](https://azclw112.github.io/dayhull/#/card/5)

## Run locally

Use [Bun](https://bun.sh/docs/installation) 1.3.13 or later on macOS or Linux.

```sh
git clone https://github.com/azclw112/dayhull.git
cd dayhull
bun install --frozen-lockfile --ignore-scripts
bun run try-resume
```

Open the address printed in the terminal. Answer the signup question. A **real local process** starts, picks up the decision and brings back a draft. Request a change or approve it. This [temporary trial](docs/trial.md) uses a scripted worker, needs no provider account and deletes its own temporary data when you stop it with Ctrl+C.

For your own persistent board, run `bun run start`, open [127.0.0.1:4327](http://127.0.0.1:4327) and set a measurable goal. The [local demo](http://127.0.0.1:4327/demo) stays separate.

## Connect an agent

1. Open **Settings → Connect an agent**. Choose [Codex](https://developers.openai.com/codex/mcp/), [Claude Code](https://code.claude.com/docs/en/mcp), [Hermes](https://hermesagent.com/docs/user-guide/features/mcp) or a shell worker. Copy the generated setup into your client, then give the worker the displayed instructions. `bun run connect` also prints the setup.
2. Give the worker its own session in a trusted project. Confirm it can read the goal and its own inbox. Run `bun run link-worker` from the DayHull folder. Supply the exact worker name, client, existing session ID, executable path and workspace. Optionally add model presets.
3. Stop the original board, run `bun run start --linked` and reload the tab. Assign a task to that worker. Answers, assignments, messages, notes and nudges now start a turn in its linked session. The board needs to be running. Provider calls can cost money and retain the client’s normal permission checks.

**[Automatic resume and model choices](docs/resume.md)** explains supported sessions, the short grace period for an already active worker, retries and the custom process adapter. A plain start with no resume configuration stores work for inbox pickup. Linking a session is explicit. DayHull never guesses which desktop conversation you meant. For several workers in one client, use [separate profiles](docs/resume.md#keep-worker-profiles-separate). Verify pickup once with a harmless test assignment. A missing [tool permission](docs/resume.md#confirm-tool-access-before-relying-on-it) can block a headless client.

> Use DayHull for this task. Check the goal and your inbox. Review our onboarding draft. Bring me the one decision that could unblock the most pilot teams, with evidence and your recommendation. Pick up my answer, revise the draft and show me what changed.

- [Worker guide](AGENT.md) and [optional agent skill](skills/dayhull/SKILL.md) cover the seven MCP tools and shell equivalents.
- [Review formats](docs/reviews.md) covers attachments, comparisons, mail, voice notes, chat replies and usage reports.
- [Planner guide](PLANNER.md) explains how one trusted agent can compare waiting decisions against the goal, recommend a move and prepare the morning brief. Planning is optional.
- [Autopilot](docs/autopilot.md) records responsibilities, boundaries and exceptions for your agents.

## How the day works

| View | What you do |
| --- | --- |
| **Today** | See your Main quest, dates you don’t want to miss and quick wins. Keep commitments beside new decisions. Move a card into First, file it by area or pin it. |
| **Side quests** | Set aside projects until your evening. Mark individual cards or choose areas and matters in Settings. Protect a deadline with Don’t miss. |
| **Focus** | On smaller demo screens, open Display to switch between Lanes and Focus. Pick the time you have. See what fits and start a timed block. Review interruptions at the end. |
| **Inbox** | Triage decisions, updates and replies. Answer a message or add a note without leaving your current task. |
| **Chats** | Search conversations, compare alternatives, attach files, switch models, stop a turn or retry a message. |
| **Team and Working** | Check pickup, progress and handoffs. Inspect the steps or nudge a stalled worker. |
| **Later** | Set a return time. See what comes due and what returns when an agent replies. |
| **Library** | Open a dated briefing, prepare for meetings and turn a proposed handoff into a task. |
| **Review and Usage** | Inspect outcomes, goal alignment, deferrals and measured usage by agent, kind and model. |

Use **⌘K** for a chat, **⌘Shift K** for a task, **⌘J** for conversations and **⌘/** to switch a configured model in a composer. Ctrl works too. Press **V** on a decision to ask for variations. Number keys focus a simple choice or open a comparison. Check the selection before confirming.

<details>
<summary>See decisions, morning briefings, conversations and analytics</summary>

![A prepared decision with evidence and a conversation.](docs/decision.png)

![A dated briefing with a goal move and agenda.](docs/morning.png)

![A local PDF displayed in a review card.](docs/report.png)

![Chat with a photo comparison and model picker.](docs/chats.png)

![Review of completed decisions and goal alignment.](docs/review.png)

![Model usage and subscription readings reported by agents.](docs/usage.png)

</details>

## Local data and trust

DayHull is for one person and their trusted local agents. It listens on loopback and stores a plaintext SQLite board. There is no login. Clients you connect can share data with their model providers. Read [storage, backups and trust](SECURITY.md) before using it with real work. To upgrade from v0.1, stop all processes, make a private backup, install the locked dependencies and restart the board. The database upgrades on first open.

## Fork it

DayHull is a self-hosted reference implementation under the [MIT license](LICENSE). Fork it, use it and adapt it. The release is a working snapshot with no hosted service or support schedule.

The [developer guide](docs/development.md) maps the UI, planning rules, durable handoff and agent adapters. Use `bun run check` and `bun test` before making a change. `bun run preview` builds a standalone `preview.html` from synthetic fixtures.

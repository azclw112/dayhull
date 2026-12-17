# DayHull

**One place for the decisions your agents need from you.**

You set a goal. Your agents work in parallel and bring you the questions only you can answer. Each card explains what your answer unlocks, what happens if you wait, and what the agent recommends. Answer once, move on, and see what came back.

**[Try the interactive demo](https://azclw112.github.io/dayhull/)** · [Download the offline demo](https://github.com/azclw112/dayhull/releases/latest/download/DayHull-demo.html) · [Run locally](#run-locally) · [Connect an agent](#connect-an-agent)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/today-dark.png">
  <img src="docs/today.png" alt="DayHull with your chosen work in Today, agent decisions in New, a goal, and a morning brief." width="100%">
</picture>

## Try it in a minute

1. Open the demo and select the goal under the greeting. Switch from pilot imports to faster support. Save it. The first decision in **New** changes, while your own picks in **Today** stay put.
2. Open **Let teams skip the company ID?** and choose **Ask at checkout**. Watch Product pick up your answer.
3. A few seconds later, the same card returns with new copy. Review it, choose **Looks good**, then read the result. Both rounds stay together.

The demo uses fictional work and two example plans. Every change stays in the tab. Reload to reset.

## Run locally

Use [Bun](https://bun.sh/docs/installation) 1.3.13 or later. The setup commands target macOS and Linux.

```sh
git clone https://github.com/azclw112/dayhull.git
cd dayhull
bun install --frozen-lockfile --ignore-scripts
bun run start
```

Open [127.0.0.1:4327](http://127.0.0.1:4327) and set a goal. Give it a measurable target. For example, “Get ten teams through their first import by Friday.”

**Test a real handoff without a model.** In another terminal in the DayHull folder, run the following command and answer the sample question on your live board.

```sh
bun run worker demo sample --wait 120
```

The sample worker acknowledges your answer and reports a result. If it times out first, rerun the same command after answering. The [local demo](http://127.0.0.1:4327/demo) is separate from your live board.

## Connect an agent

Open **Settings → Connect an agent**. Choose [Codex](https://developers.openai.com/codex/mcp/), [Claude Code](https://code.claude.com/docs/en/mcp), [Hermes](https://hermesagent.com/docs/user-guide/features/mcp), or **Shell**. Give each worker a stable, distinct name. Copy the generated command or configuration into your client, then give your agent the instructions shown beneath it. You can also print the setup with `bun run connect`.

A good first task might read like this.

> Use DayHull for this task. Check the goal and your inbox. Review our onboarding draft and find the one decision that could unblock the most pilot teams. Bring me the evidence and your recommendation there. Pick up my answer, revise the draft, and show me what changed.

- **Workers** use [four MCP tools or the equivalent CLI](AGENT.md). The optional [DayHull skill](skills/dayhull/SKILL.md) teaches a connected agent the workflow. You can also assign work from **New task** using its exact worker name.
- **A planner** is optional. Give one trusted worker [the planner instructions](PLANNER.md) and enable planning in the setup screen. Ask it to compare the whole queue, suggest today’s move or prepare a morning brief. It can read all waiting questions and drafts.

**An answer waits until its worker checks in.** DayHull records the handoff immediately. An active worker can wait for an answer or poll between tasks. If the session ends, have the same worker read its inbox when it resumes. DayHull does not start agent processes, send messages, call models or schedule jobs.

<details>
<summary>What a decision looks like</summary>

![A prepared choice with the recommended option, evidence, consequences, and a thread for notes.](docs/decision.png)

</details>

<details>
<summary>The Morning and its daily agenda</summary>

![The Morning with a dated cover, the goal at the time, an arc of planned commitments and the current time.](docs/morning.png)

</details>

## How the day works

| View | What you do |
| --- | --- |
| **Today** | Keep your commitments on the left. Work through new decisions on the right. Drag a card into First or put it aside. |
| **Focus** | Pick the time you have. See what fits and start a timed block. Review interruptions at the end. |
| **Later** | Set a return time or leave a card for later. Earlier deadlines are flagged. |
| **Team** | Distinguish queued answers from work an agent has picked up. See progress, follow-ups and missed checks. |
| **Library** | Read *The Morning*, a collection of dated briefs and daily agendas supplied by your planner. |
| **Review** | Compare reported results with your target. See how many answers agents linked to your goal at decision time. |

Workers judge their own questions against your goal. DayHull uses those assessments, your picks, real dates and available time. Editing the goal clears old judgments from the current plan. A planner can reassess existing cards. Its daily ranking expires at local midnight. A goal link is an estimate. Look at the actual results to tell whether the target moved.

Press **?** for shortcuts. Use **J / K** to move between rows, **1** to choose Today, **2** to set a return time and **Enter** to open a card. Inside a decision, a number focuses an option and Enter confirms it.

## Local data and trust

DayHull is for one person and their trusted local agents. The web server listens on `127.0.0.1`. The board is stored as plaintext in SQLite. There is no login. Leave it on your machine, and keep private work out of screenshots and public reports. See [local storage and trust](SECURITY.md) for paths, backups and limits.

## Fork it

DayHull is a small, self-hosted reference implementation released under the [MIT license](LICENSE). Fork it, use it and adapt it. The release is a working snapshot with no hosted service or support schedule.

The [developer guide](docs/development.md) maps the UI, planning rules, durable handoff and agent adapters. Run `bun run check` and `bun test` before making a change. `bun run preview` builds a standalone `preview.html` from synthetic fixtures.

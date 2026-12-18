# Autopilot

Set expectations for how often an agent should check in about recurring work. These preferences apply to work already within the user's instructions and the agent's permissions. DayHull does not start tasks, schedule jobs or approve actions from this page.

## Set a responsibility

Open **Autopilot → Add responsibility**. Use the exact worker name from setup. Give the responsibility a short title, describe the work it covers and name any exceptions. For example, an analyst can summarize approved pilot interviews and ask first before using a direct quote.

| Level | How the agent should check in |
| --- | --- |
| Asks first | Propose an approach and wait for the person to decide. |
| Tells you after | Handle routine steps within the original scope. Report what changed after each step. |
| Independent | Summarize the result at completion. Exceptions still need a decision. |

Every responsibility starts at **Asks first**. You can raise the level one step at a time or lower it immediately. Editing its scope or owner returns it to **Asks first**. A local change history records edits. When five cards from one worker in the same area appear within 30 days, DayHull can suggest defining a scope. You choose whether to add one.

## How agents receive it

When your worker calls `dayhull_context` or runs `bun run worker NAME context`, DayHull includes only the responsibilities for that name. Each entry supplies the scope, exceptions and current guidance. Read it again on the next task or after a change. Ask if responsibilities overlap or instructions conflict. Keep external actions subject to separate authorization.

Pausing one responsibility or all guidance tells agents to ask first on their next context check. Resuming restores saved levels and leaves any individual pauses in place. A running process continues until stopped in its host. The agent's own client enforces its permissions. Automatic [session resume](resume.md) is a separate setting.

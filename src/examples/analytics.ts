import type { Ask, Round, State } from "../core.ts";
import type { UsageReport } from "../metrics.ts";

const minute = 60000,
  hour = 60 * minute;
const topics = [
  ["Product", "Setup", "column mapping", true],
  ["Research", "Interviews", "usability notes", false],
  ["Design", "Setup", "upload instructions", true],
  ["Data", "Reporting", "weekly funnel", false],
  ["Support", "Help desk", "error messages", true],
  ["Engineering", "Setup", "duplicate rows", true],
  ["Growth", "Outreach", "welcome letter", false],
  ["Data", "Setup", "sample data", true],
  ["Support", "Help desk", "handoff notes", false],
  ["Product", "Setup", "file preview", true],
] as const;

function task(
  topic: string,
  index: number,
): { title: string; question: string; body: Ask["body"]; answer: Round["answer"]; result: string } {
  const subject = topic.charAt(0).toUpperCase() + topic.slice(1);
  if (index % 3 === 0) {
    const title = ["clarify the next step", "check the summary", "review the test notes"][(index % 9) / 3];
    const draft = [
      "If a step is unclear, stop here and save a copy before trying again.",
      "The first pass covered the standard case. An unusual file format still needs a second look.",
      "The new instructions worked on the first attempt. Two people asked for another example.",
    ][(index % 9) / 3];
    return {
      title: subject + " · " + title,
      question: "Does this capture what we learned about " + topic + "?",
      body: { type: "review", draft },
      answer: { action: "ok" },
      result: "Added the approved wording to the " + topic + " notes.",
    };
  }
  if (index % 3 === 1) {
    const label = ["two pilot teams", "the support group", "a new user"][Math.floor((index % 9) / 3)];
    return {
      title: subject + " · choose a test with " + label,
      question: "What should we test with " + label + "?",
      body: {
        type: "decide",
        options: [{ label: "A guided walkthrough" }, { label: "An unassisted first try" }],
      },
      answer: { action: "choose", choice: 2 },
      result: "Prepared a self-guided test for " + label + " using the latest " + topic + " examples.",
    };
  }
  const item = ["checklist", "training exercise", "issue log"][Math.floor((index % 9) / 3)];
  return {
    title: subject + " · " + item,
    question: "What belongs at the top of our " + topic + " " + item + "?",
    body: { type: "provide" },
    answer: { action: "provide", text: "Start with what a first-time user is trying to do." },
    result: "Updated the " + topic + " " + item + " with the first-time user’s perspective.",
  };
}

export function seedAnalytics(s: State, now = Date.now()): void {
  const events = (s.events ??= []),
    usage = (s.usage ??= []);
  let seed = 3621;
  const int = (max: number) => {
    seed = (seed * 16807) % 2147483647;
    return seed % max;
  };
  function report(at: number, owner: string, kind: UsageReport["kind"], extra: Partial<UsageReport>) {
    const calls = 1 + int(9);
    const model = ["Compact", "General", "Reasoning"][int(3)];
    const row: UsageReport = {
      id: "sample-" + (usage.length + 1),
      at,
      owner,
      kind,
      model,
      calls,
      fresh: calls * (420 + int(1600)),
      cached: calls * (600 + int(4800)),
      output: calls * (140 + int(500)),
      durationMs: calls * (1700 + int(14000)),
      ...extra,
    };
    usage.push(row);
    return row;
  }
  let index = 0;
  for (let back = 35; back >= 1; back--) {
    const date = new Date(now);
    date.setDate(date.getDate() - back);
    date.setHours(8, 0, 0, 0);
    const count = back % 9 === 0 ? 0 : 1 + int(4);
    let picked = false;
    for (let n = 0; n < count; n++, index++) {
      const [owner, area, topic, aligned] = topics[index % topics.length];
      const id = s.cards.length + 1;
      const answeredAt = +date + (int(110) + n * 160) * minute;
      const waited =
        back % 6 === 0 && n === 0 ? 4 * 24 * 60 : back % 4 === 0 && n === 0 ? 28 * 60 : 1 + int(95);
      const askedAt = answeredAt - waited * minute;
      const receivedAt = answeredAt + minute,
        finishedAt = receivedAt + 6 * minute;
      const { title, question, body, answer, result } = task(topic, index);
      const ask: Ask = {
        title,
        question,
        body,
        key: "example-" + id,
        area,
        goalVersion: s.goalVersion,
        effort: "2m",
        impact: aligned ? "high" : "medium",
        aligned,
        highStakes: false,
        why: aligned
          ? "This removes a first-run obstacle for pilot teams."
          : "This will help the next planning session.",
        ifWaits: "The team can use the current version until tomorrow.",
      };
      const round: Round = {
        revision: 1,
        ask,
        askedAt,
        goalAtAsk: s.goal,
        goalAtAnswer: { goalVersion: s.goalVersion, goal: s.goal, target: s.target },
        alignedAtAnswer: aligned,
        answer,
        answeredAt,
        receivedAt,
        finishedAt,
        result,
      };
      s.cards.push({
        id,
        owner,
        place: "today",
        placedAt: answeredAt,
        seenAt: finishedAt + minute,
        history: [round],
      });
      const base = { cardId: id, revision: 1, aligned };
      if (aligned && !picked) {
        events.push({ ...base, kind: "move", at: askedAt });
        picked = true;
      }
      if (waited >= 60 && index % 3 === 0) {
        const until = answeredAt - 5 * minute;
        events.push(
          { ...base, kind: "postpone", at: askedAt + minute, exact: true, until },
          { ...base, kind: "return", at: until + int(90) * 1000, exact: true, until },
        );
      }
      const session = "task-" + id;
      report(askedAt, owner, "card", { session, cardId: id });
      report(finishedAt, owner, "card", { session, cardId: id });
      if (index % 4 === 0) report(answeredAt, owner, "subagent", { session: "check-" + id, cardId: id });
    }
    report(+date + 2 * hour, "Research", "chat", { session: "notes-" + back });
    report(+date + 9 * hour, "Support", "scheduled", { job: "Ticket digest", session: "digest-" + back });
  }
  for (const [name, windowMinutes, elapsed, interval, capacity] of [
    ["5 hours", 300, 180, 15, 410000],
    ["Weekly", 10080, 5820, 240, 850000],
  ] as const) {
    const resetAt = now + (windowMinutes - elapsed) * minute;
    let spent = 0;
    for (let ago = elapsed - interval; ago >= 0; ago -= interval) {
      const at = now - ago * minute;
      const short = windowMinutes === 300;
      const row = report(at, "Data", "scheduled", {
        job: short ? "Check new files" : "Update pilot counts",
        session: "scan-" + windowMinutes + "-" + ago,
      });
      spent += row.fresh + row.cached + row.output;
      row.limit = {
        name,
        windowMinutes,
        resetAt,
        usedPercent: Math.min(100, Math.round((spent / capacity) * 1000) / 10),
      };
    }
  }
  usage.sort((a, b) => a.at - b.at);
  events.sort((a, b) => a.at - b.at);
}

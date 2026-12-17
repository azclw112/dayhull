import { addBrief, localDate } from "./brief.ts";
import {
  act,
  ask,
  deliver,
  empty,
  latest,
  rank,
  status,
  tick,
  type Ask,
  type Card,
  type State,
} from "./core.ts";

// The offline tour has two explicit planning examples. It never calls a model.
export const goals = [
  {
    goal: "Get ten pilot teams through their first import.",
    target: "10 completed imports by Friday",
    goalWhy: "The pilot only works if teams can use their own data.",
  },
  {
    goal: "Cut the first support response to one hour.",
    target: "Median first reply under 60 minutes",
    goalWhy: "A slow reply is costing teams their entire onboarding session.",
  },
];
const hour = 3600000;
const options = (a: string, b: string): Ask["body"] => ({
  type: "decide",
  options: [{ label: a }, { label: b }],
  recommend: 1,
});
const stamp = (delta: number) => new Date(Date.now() + delta * hour).toISOString();

export function demo() {
  const s = empty();
  act(s, { op: "goal", ...goals[0], goalVersion: 0 });
  function file(
    owner: string,
    key: string,
    area: string,
    title: string,
    question: string,
    why: string,
    ifWaits: string,
    body: Ask["body"],
    other: Partial<Ask> = {},
  ) {
    const c = ask(s, owner, {
      key,
      area,
      title,
      question,
      why,
      ifWaits,
      body,
      goalVersion: 1,
      effort: "2m",
      impact: "medium",
      aligned: false,
      ...other,
    });
    latest(c).askedAt -= c.id * 11 * 60000;
    return c;
  }
  const place = (c: Card, to: Card["place"]) => act(s, { op: "place", id: c.id, revision: 1, place: to });
  file(
    "Product",
    "import",
    "Product",
    "Let teams skip the company ID?",
    "Should we wait until checkout to ask for a company ID?",
    "Six stalled teams could finish setup without waiting for billing details.",
    "The next group would see the same blocker tomorrow.",
    {
      type: "decide",
      recommend: 1,
      options: [
        { label: "Ask at checkout", note: "Keep the field on paid plans only." },
        { label: "Make it optional", note: "Show the field on all plans and let teams skip it." },
      ],
    },
    {
      brief: "Six of nine stalled pilots stopped here. Billing only needs this information on paid plans.",
      impact: "high",
      aligned: true,
      unlocks: "The onboarding team can test the revised flow today.",
      evidence: [
        {
          source: "Pilot sessions",
          finding:
            "Six teams stopped on the company ID screen. Three of them asked support if an ID was required.",
        },
        { source: "Billing rules", finding: "Only paid accounts need a company ID at checkout." },
      ],
    },
  );
  file(
    "Support",
    "support",
    "Support",
    "Review the reply to failed imports",
    "Is this a useful first reply for the support team?",
    "A shared troubleshooting step could speed up 14 open conversations.",
    "The team will keep writing the same instructions by hand.",
    {
      type: "review",
      draft:
        "Thanks for flagging this. Please check that the first row of your file contains column names, then try importing again. If it still fails, tell us the error code. Please leave customer data out of your reply.",
    },
    {
      effort: "15m",
      unlocks: "Support can test the draft on the next three tickets.",
      evidence: [
        { source: "Support queue", finding: "Ten of the last fourteen failed imports were missing headers." },
      ],
    },
  );
  place(
    file(
      "Research",
      "interviews",
      "Research",
      "Choose a pilot for the usability study",
      "Which team should I observe, and what should I watch for?",
      "An unfinished setup will tell us where the instructions fail.",
      "We can use tomorrow’s session if we miss this one.",
      { type: "provide" },
      {
        aligned: true,
        brief:
          "Northwind abandoned a first import. Oak Street got through with help. Either team is available.",
      },
    ),
    "first",
  );
  place(
    file(
      "Engineering",
      "example",
      "Product",
      "Pick the sample file for onboarding",
      "Which file should the first-run guide use?",
      "The right sample lets a pilot test the import before committing its data.",
      "The guide will still use a blank template.",
      options("A small file with 20 example rows", "An empty template with column names"),
      { aligned: true, unlocks: "Engineering can finish the sample importer." },
    ),
    "today",
  );
  file(
    "Design",
    "brand",
    "Product",
    "Choose a homepage direction",
    "Which route should I explore in detail?",
    "This affects future acquisition. Current pilots are already inside the product.",
    "No launch depends on this yet.",
    options("Lead with a product walkthrough", "Lead with customer stories"),
    { effort: "deep", impact: "low" },
  );
  file(
    "Growth",
    "recap",
    "Research",
    "Review the pilot recap",
    "Does this capture what we learned?",
    "A shared recap will help the research team compare notes.",
    "The next review is several days away.",
    {
      type: "review",
      draft:
        "Seven pilot teams tested the import flow this week. Three finished on their first try. The others needed a clearer example file and guidance about company IDs.",
    },
    { effort: "15m" },
  );
  const pending = file(
    "Support",
    "coverage",
    "Support",
    "Cover the next support shift",
    "Who should cover the handover?",
    "A named backup keeps new questions moving.",
    "The afternoon shift starts without cover.",
    options("Keep the current pairing", "Rotate the backup"),
  );
  place(pending, "today");
  const deferred = file(
    "Design",
    "icons",
    "Product",
    "Review the new import icons",
    "Which set reads better at a glance?",
    "The icons should make CSV and spreadsheet formats easier to distinguish.",
    "The next design review is next week.",
    options("Show labels and symbols", "Show only labels"),
  );
  act(s, { op: "postpone", id: deferred.id, revision: 1, until: Date.now() + 25 * hour, exact: true });
  place(
    file(
      "Research",
      "survey",
      "Research",
      "Trim the follow-up survey",
      "Which question can we remove?",
      "Shorter surveys get more complete answers.",
      "We have another week before the next batch.",
      { type: "provide" },
    ),
    "later",
  );
  const comparison = file(
    "Data",
    "cohorts",
    "Product",
    "Compare pilot cohorts",
    "Which event should count as activation?",
    "A signup does not tell us whether the import worked.",
    "The report would count signups.",
    options("First successful import", "Account created"),
    { aligned: true },
  );
  const result = file(
    "Data",
    "report",
    "Product",
    "Set the baseline for pilots",
    "Which period should I check?",
    "A baseline makes it possible to spot a real improvement.",
    "We would have no comparison.",
    options("Last seven days", "Previous month"),
    { aligned: true },
  );
  for (const c of [comparison, result]) {
    act(s, { op: "answer", id: c.id, revision: 1, answer: { action: "choose", choice: 1 } });
    deliver(s, c.owner, { action: "ack", id: c.id, revision: 1 });
    latest(c).answeredAt = Date.now() - hour;
    latest(c).receivedAt = Date.now() - hour + 60000;
  }
  deliver(s, comparison.owner, {
    action: "progress",
    id: comparison.id,
    revision: 1,
    progress: "Matching successful imports to each pilot team.",
    checkAt: stamp(3),
  });
  deliver(s, result.owner, {
    action: "finish",
    id: result.id,
    revision: 1,
    result:
      "Four of the ten pilots imported at least one file in the last seven days. The report now uses this as the baseline.",
  });
  latest(result).finishedAt = Date.now() - 32 * 60000;
  act(s, { op: "seen", id: result.id, revision: 1, seen: true });
  const d = new Date();
  d.setDate(d.getDate() - 1);
  addBrief(
    s,
    {
      date: localDate(+d),
      goalVersion: 1,
      lead: "Watch the first import from a new team’s point of view.",
      sections: [
        {
          title: "What to look for",
          text: "When people have to leave setup to find an ID, do they manage to come back? Ask Research to check the latest pilot sessions.",
        },
      ],
    },
    +d,
  );
  addBrief(s, {
    date: localDate(),
    goalVersion: 1,
    lead: "One billing field is holding up six teams. You can unblock them before your first call.",
    slots: [
      { start: "09:00", end: "10:15", what: "Clear the import blockers" },
      { start: "11:00", end: "12:00", what: "Pilot interview" },
      { start: "14:00", end: "15:45", what: "Test the revised setup" },
      { start: "16:00", what: "Check with Support" },
    ],
    sections: [
      {
        title: "The one decision",
        text: "Six of the nine stalled pilots stopped at the company ID field. Product recommends asking for it at checkout. Once you decide, the team can revise the copy.",
      },
      {
        title: "What can wait",
        text: "Design has two homepage directions. Both are for new visitors, so neither changes this week’s pilot results.",
      },
      {
        title: "How we’ll know",
        text: "Four teams have imported a file. Ask Data for a fresh count after the next group tries the revised flow.",
      },
    ],
  });
  demoRank(s);
  return s;
}

export function demoRank(s: State) {
  const k = goals.findIndex((g) => g.goal === s.goal);
  if (k === -1 || s.goalStale) return;
  const keys =
    k === 0
      ? ["import", "interviews", "example", "support", "coverage"]
      : ["support", "coverage", "import", "interviews", "example"];
  const score = (c: Card) => {
    const i = keys.indexOf(latest(c).ask.key);
    return i < 0 ? 100 : i;
  };
  const cards = s.cards.filter((c) => status(c) === "waiting").sort((a, b) => score(a) - score(b));
  const lead = cards.find((c) => c.place === "queue" && !c.snooze && score(c) < 3);
  const ordered = cards.map((c) => {
    const a = latest(c).ask,
      i = score(c);
    return {
      id: c.id,
      why: a.why,
      tier: i === 0 ? "now" : i < 5 ? "today" : "week",
      impact: i === 0 ? "high" : i >= 5 ? "low" : "medium",
      aligned: i < (k ? 2 : 3),
      verdict: i >= 5 ? "can_wait" : "today",
    };
  });
  rank(s, { snapshot: s.version, moveId: lead?.id, moveWhy: lead && latest(lead).ask.why, ordered });
}

// Use the real lifecycle for receipts and returns. Each tick is idempotent.
export function simulate(s: State, now: number) {
  tick(s, now);
  for (const c of s.cards) {
    const r = latest(c),
      a = r.ask;
    const token = { id: c.id, revision: r.revision };
    if (status(c) === "queued" && now - r.answeredAt! >= 1500) {
      deliver(s, c.owner, { ...token, action: "ack" });
      deliver(s, c.owner, {
        ...token,
        action: "progress",
        progress: "Preparing a follow-up based on your answer.",
      });
    } else if (status(c) === "received" && a.key !== "cohorts" && now - r.receivedAt! >= 2500) {
      if (a.key === "import" && r.revision === 1 && r.answer?.action === "choose") {
        const draft =
          r.answer.choice === 1
            ? "Start your first import. We’ll ask for your company ID only if you upgrade."
            : "Company ID (optional). You can add this later in billing settings.";
        ask(s, c.owner, {
          ...a,
          goalVersion: s.goalVersion,
          previousRevision: r.revision,
          title: "Check the revised onboarding copy",
          brief: "Here is how the first step now reads.",
          question: "Does the new wording match your decision?",
          changed:
            r.answer.choice === 1
              ? "Moved billing details to checkout."
              : "Kept the field visible and made it optional.",
          why: "Six pilot teams would see this wording when they return.",
          body: { type: "review", draft },
        });
      } else
        deliver(s, c.owner, {
          ...token,
          action: "finish",
          result:
            a.key === "import"
              ? "The revised copy is ready for the pilot. No one has been contacted."
              : "Demo complete. Your direction is recorded on this card. No external action was taken.",
        });
    }
  }
}

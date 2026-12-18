import { addBrief, localDate } from "../brief.ts";
import type { State } from "../core.ts";
import { sampleForecast } from "./weather.ts";
const earlier = [
  [
    "The first pilot arrives tomorrow. Walk through setup once with a new file.",
    "Try the short checklist",
    "Start with an empty workspace. Note each time the guide assumes you already know the next step.",
  ],
  [
    "A blank screen after upload makes a successful test look like a failure.",
    "Check the preview",
    "Ask the team to show the row count immediately after upload, even when the file contains only headers.",
  ],
  [
    "Two teams finished their trial with a little help from Support.",
    "What made the difference",
    "1. A working sample gave them an example of a valid file.\n2. A short note explained which field was required.",
  ],
  [
    "A second attempt should keep the work people already did.",
    "Watch the retry",
    "Test a file with one invalid row. Try again after fixing it and look for duplicate entries.",
  ],
  [
    "The smallest useful example fits in a dozen rows.",
    "Before the walkthrough",
    "Compare the short file with a blank template. Ask participants which feels easier to change.",
  ],
  [
    "Watch the first import from a new team’s point of view.",
    "What to look for",
    "When people have to leave setup to find an ID, do they manage to come back? Ask Research to check the latest pilot sessions.",
  ],
];
export function seedLibrary(s: State, now = Date.now()) {
  const { goalVersion } = s;
  for (const [i, [lead, title, text]] of earlier.entries()) {
    const d = new Date(now);
    d.setDate(d.getDate() + i - earlier.length);
    d.setHours(8, 0, 0, 0);
    addBrief(
      s,
      {
        date: localDate(+d),
        goalVersion,
        lead,
        slots: [
          { start: "09:30", end: "10:15", what: title },
          { start: "14:00", end: "14:30", what: "Pilot team call" },
        ],
        sections: [{ title, text }],
      },
      +d,
    );
  }
  const card = (key: string) => s.cards.find((c) => c.history[0].ask.key === key)?.id;
  addBrief(
    s,
    {
      date: localDate(now),
      goalVersion,
      lead: "Four of thirteen teams have completed their first import. One billing field is holding up six more.",
      slots: [
        {
          start: "09:00",
          end: "10:15",
          what: "Clear the import blockers. Start with the company ID question.",
        },
        { start: "11:00", end: "12:00", what: "Pilot interview. Watch an unassisted first attempt." },
        { start: "14:00", end: "15:45", what: "Test the revised setup" },
        { start: "16:00", what: "Check with Support" },
      ],
      morning: {
        weather: `There’s a ${sampleForecast.rain}% chance of rain in ${sampleForecast.place} today. Keep the catalog shoot under cover on the terrace.`,
        focus: {
          move: "Decide whether to ask for a company ID at **checkout**. Six of the nine stalled pilots stopped at this field. Product can test the change today.",
          cardId: card("import"),
        },
        prep: [
          {
            at: "11:00",
            with: "Pilot interview",
            who: "Research can invite a team that stopped midway through setup or one that finished with help.",
            last: "The second team finished once Support showed them a working file.",
            aim: "Find the first point where the participant asks for help. Let them choose how to proceed.",
            cardId: card("interviews"),
          },
          {
            at: "16:00",
            with: "Support check-in",
            last: "Ten of fourteen failed imports involved missing column names.",
            aim: "Agree on a first reply to test on the next three tickets.",
            cardId: card("support"),
          },
        ],
        watch: [
          {
            lead: "Pilot report ready",
            text: "Check page two for where the nine pilots stopped. Page three explains how to measure the checkout experiment.",
            cardId: card("recap"),
          },
          {
            lead: "What can wait",
            text: "Design has three photos for the sample catalog. The plain cover is already usable, so picking a photo can wait until after the pilot test.",
            cardId: card("brand"),
          },
        ],
        money: [
          {
            text: "Only paid accounts need a company ID. Keep the billing check in place at checkout during the pilot.",
            cardId: card("import"),
          },
        ],
        handoffs: [
          {
            owner: "Support",
            title: "Collect recurring setup questions",
            why: "Support can find the steps that still trip people up before the next interview.",
            task: "Group the last ten setup questions by the step that caused them. Return the three most common patterns without personal details.",
          },
        ],
        wins: {
          count: 2,
          items: [
            {
              by: "Data",
              text: "Data confirmed the baseline. Four of thirteen pilot teams imported a file in the last seven days.",
              cardId: card("report"),
            },
            {
              text: "You chose the first successful import as the measure of activation.",
              cardId: card("cohorts"),
            },
          ],
        },
        coming: [
          { when: "After the test", text: "Check how many teams imported a file without help." },
          { when: "Friday", text: "We need six more teams to reach ten completions." },
        ],
      },
      coverage:
        "Based on the pilot notes, the support queue and the latest reported count. Times come from this issue’s plan.",
    },
    now,
  );
}

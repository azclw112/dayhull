import { act, ask, deliver, latest, status, type Ask, type Card, type State } from "../core.ts";
import { demoChatTurn, demoTurn } from "./turns.ts";
import { awaiting, workerChat } from "../chat.ts";
import { attachment, type Take, type Variations } from "../materials.ts";
import { localDate } from "../brief.ts";
import manifest from "./files.json";

const guide = attachment.parse(manifest["first-import.pdf"]);
const revised = attachment.parse(manifest["import-revised.pdf"]);
const photos = [manifest["carafe.jpg"], manifest["breakfast.jpg"], manifest["workshop.jpg"]].map((f) =>
  attachment.parse(f),
);
const shots: Take[] = [
  {
    label: "The carafe",
    lens: "Product first",
    note: "A single silhouette stays legible at thumbnail size. The blue wall leaves room for a title.",
    file: photos[0],
  },
  {
    label: "At the table",
    lens: "Editorial",
    note: "The most playful shot. Use it when the whole collection matters more than a single item.",
    file: photos[1],
  },
  {
    label: "Inside the workshop",
    lens: "Behind the scenes",
    note: "A sense of place and craft. The individual objects are harder to distinguish.",
    file: photos[2],
  },
];
// Each visual direction has three independently composed photographs. Keep
// the selected picture as a control and show two new views of that subject.
function view(name: keyof typeof manifest, label: string, lens: string, note: string): Take {
  return { file: attachment.parse(manifest[name]), label, lens, note };
}
const studies = [
  [
    shots[0],
    view(
      "terrace.jpg",
      "On the terrace",
      "Setting",
      "The horizon leaves space for a title. The orange silhouette still reads on a phone.",
    ),
    view(
      "clay.jpg",
      "An arc of clay",
      "Detail",
      "Low side light shows the grain of the glaze. The close crop hides the full shape.",
    ),
  ],
  [
    shots[1],
    view(
      "linen.jpg",
      "A stack in sunlight",
      "Table height",
      "The blue edges show the profile of every plate. Keep the title above the stack.",
    ),
    view(
      "citrus.jpg",
      "The citrus spiral",
      "Overhead",
      "The peel leads the eye across the plate. The fruit may compete with the ceramics.",
    ),
  ],
  [
    shots[2],
    view(
      "wheel.jpg",
      "At the wheel",
      "Process",
      "Wet clay catches the light and shows how the piece was made.",
    ),
    view(
      "glazes.jpg",
      "Six glazes",
      "Palette",
      "An overhead grid makes it easy to compare finishes. The room drops out of view.",
    ),
  ],
];
function photoPool(anchor: Take | undefined, previous: Take[] | undefined, first: number) {
  const group = anchor?.file && studies.find((g) => g.some((x) => x.file?.id === anchor.file!.id));
  if (group) {
    const selected = group.find((x) => x.file!.id === anchor!.file!.id)!;
    return [{ ...selected, lens: "Your starting point" }, ...group.filter((x) => x !== selected)];
  }
  const all = [0, 1, 2].flatMap((round) => studies.map((group) => group[round]));
  const prior = new Set(previous?.map((o) => o.file?.id));
  const start = first % all.length;
  const pool = [...all.slice(start), ...all.slice(0, start)];
  return pool.sort((a, b) => Number(prior.has(a.file?.id)) - Number(prior.has(b.file?.id)));
}

const hour = 3600000;
const ago = (hours: number) => new Date(Date.now() - hours * hour).toISOString();
const choices = [
  [
    "The short one",
    "Try your first import with a sample file",
    "Starts with an action and makes the sample explicit.",
  ],
  ["The reassurance", "See how imports work before using your data", "Answers a common objection first."],
  [
    "The invitation",
    "Ready to build your first catalog together?",
    "Feels personal, useful for a small pilot.",
  ],
  ["The promise", "A working catalog in three steps", "Gives the process a clear shape."],
  ["The question", "Where did your first upload get stuck?", "Invites a reply from teams that tried once."],
  [
    "The proof",
    "Four teams have already made their first import",
    "Uses a concrete result without overstating success.",
  ],
  [
    "The preview",
    "Meet the three pieces in your sample catalog",
    "Puts the product in front of the process.",
  ],
  [
    "The offer",
    "Can I walk you through your first upload?",
    "Opens a direct conversation instead of asking for a click.",
  ],
] as const;
const voices = {
  today: ["Editor", "Support lead", "Host", "Teacher", "Researcher", "Analyst", "Curator", "Concierge"],
  rivals: [
    "Minimalism",
    "Risk reduction",
    "Relationship building",
    "Direct response",
    "Discovery",
    "Social proof",
    "Storytelling",
    "Service design",
  ],
  eras: ["1920s", "1940s", "1960s", "1970s", "1980s", "1990s", "2000s", "Today"],
  mixed: [
    "Sign painter",
    "Lifeguard",
    "Dinner host",
    "Architect",
    "Detective",
    "Scorekeeper",
    "Exhibition guide",
    "Coach",
  ],
  custom: [],
};
const titles = [
  ["The index", "The Tableware Collection", "A catalog title says exactly what’s inside."],
  ["The invitation", "Set the table", "An invitation to picture the pieces at home."],
  ["The detail", "Clay, glaze and a little light", "A tactile headline that pairs well with a close view."],
  ["The collection", "Three forms for everyday use", "Names the size of the sample and suggests a purpose."],
  ["The question", "What will you put on the table?", "Gives the viewer a role in the collection."],
  ["The edition", "Objects for the table · No. 01", "Frames the sample like the first in a series."],
  ["The maker", "From the studio to the table", "Makes the connection between making and using clear."],
  ["The place", "A morning in the ceramics studio", "Places the objects in the story of a single day."],
];
const emailPaths = {
  new: [
    "Hi Sage,",
    "Your pilot workspace is ready. Open the sample catalog and select Import.",
    "You can make your first import with the sample pieces, before you use your own catalog.",
    "Can we try the three-piece catalog together this week? Your pilot workspace is ready.",
    "Start by opening the sample, checking the headings and selecting Import.",
    "Which part of importing your first catalog would you like to try together?",
    "Four teams have completed their first import. You can try it with just our sample file.",
    "Your sample includes a carafe, a bowl and a cup. Select Import to see how they appear.",
    "Reply with a time that suits you and I’ll walk you through your first import.",
  ],
  reply: [
    "Hi River,",
    "Put the column names back in the first row and move the carafe to the second row. Try Import again.",
    "You can keep the file private. The error means row one needs labels. Move your first item to row two.",
    "Could we try one change together? Use the first row for headings and start your items on the second.",
    "Open the file, insert the original column names in the first row, and try the import again.",
    "Is the carafe in row one? If so, move it down one row and put your column headings at the top.",
    "The sample uses row one for column names. Give your file that same first row and try again.",
    "The importer expects headings before the carafe. Insert a row above it and restore the sample column names.",
    "Try restoring the column headings first. If it still stops, the error code alone is enough for us to help.",
  ],
  forward: [
    "Hi team,",
    "Please check page 2 of the attached pilot report. Can we move company ID to checkout?",
    "The proposed test keeps paid checkout intact. Could you check the free pilot path on page 3?",
    "Can we review the billing step together? The attached report shows where pilots stopped.",
    "Please read page 2, review the test on page 3 and flag any risk to the paid path.",
    "What would convince us that company ID is the problem? The proposed test is on page 3.",
    "Six of nine stalled pilots stopped at company ID. Could you check the test in the attached report?",
    "The chart on page 2 is the reason to revisit the first screen. How would you simplify that step?",
    "Could someone review the proposed pilot flow before we bring it back to the team?",
  ],
  "follow-up": [
    "Hi Oak Street team,",
    "Did the next file import without help? A quick yes or no is enough.",
    "There’s no need to send your file. Did the second import work with the headings in place?",
    "Thanks for trying again. How did the next import go for you?",
    "Did the column headings fix the next upload too? Tell us only the error code if it stopped.",
    "Where, if anywhere, did you get stuck the second time?",
    "You got the first file through after restoring the headings. Did the next one work on the first attempt?",
    "When you switched from the sample to your own catalog, what felt different?",
    "Would you like help with the next upload? A short reply is enough.",
  ],
};
type MailKind = keyof typeof emailPaths;
const reportPoints = [
  "Test moving company ID to checkout for free pilots.",
  "Keep paid checkout unchanged while testing a shorter first import.",
  "Invite the six teams who stopped at company ID to try again.",
  "Measure the number of returning teams that complete an import within seven days.",
  "Do more teams succeed when company ID moves to checkout?",
  "Four of 13 teams completed an import. Six of the nine others stopped at company ID.",
  "The biggest group of incomplete imports stopped at billing. Test this step first.",
  "Offer the six teams a second attempt and ask what still gets in their way.",
];
function takes(
  v: Variations,
  context: {
    mail?: MailKind;
    photo?: Take;
    previous?: Take[];
    visual?: boolean;
    offset?: number;
    report?: boolean;
    anchor?: Take;
  } = {},
): Take[] {
  const visual = context.visual || /\b(pictures?|photos?|images?|pics?|posters?|covers?)\b/i.test(v.what);
  const first =
    (context.offset ?? 0) + (v.lens === "eras" ? 3 : v.lens === "mixed" ? 6 : v.lens === "rivals" ? 1 : 0);
  const pool =
    visual && !context.mail && !context.report ? photoPool(context.photo, context.previous, first) : null;
  return Array.from({ length: v.count }, (_, i) => {
    const j = (i + first) % choices.length,
      [label, copy, note] = choices[j];
    const lens = v.custom?.split(/[,;]/)[i]?.trim().slice(0, 120) || voices[v.lens][j] || label;
    if (pool) {
      const shot = pool[i % pool.length];
      const [caption, draft, reason] = titles[j];
      if (i < pool.length) return { ...shot, draft, lens: v.lens === "custom" ? lens : shot.lens };
      return { label: caption, lens, file: shot.file, draft, note: reason };
    }
    if (context.mail) {
      const paths = emailPaths[context.mail];
      return {
        label,
        lens,
        draft:
          paths[0] +
          "\n\n" +
          paths[1 + j] +
          "\n\n" +
          (context.mail === "forward" ? "Product" : "The pilot team"),
      };
    }
    if (context.report) return { label, lens, draft: reportPoints[j] };
    if (context.anchor?.draft) {
      const stem = context.anchor.draft.split(/[—?]/)[0].slice(0, 70).trim();
      const suffix = [
        "in one step",
        "without sharing your data",
        "with us",
        "in three steps",
        "with a sample file",
        "in the pilot",
        "with three pieces",
        "on a quick call",
      ][j];
      return {
        label,
        lens,
        draft: stem + " — " + suffix,
        note: "Keeps the wording you picked and changes the invitation.",
      };
    }
    return { label, lens, draft: copy, note };
  });
}
const product = "Product <product@example.org>";
export function seedShowcase(s: State, now = Date.now()) {
  const askOf = (key: string) => latest(s.cards.find((c) => latest(c).ask.key === key)!).ask;
  const reply = askOf("support");
  if (reply.body.type === "review") {
    reply.body.draft = "Hi River,\n\n" + reply.body.draft + "\n\nThanks,\nThe pilot team";
    reply.body.email = {
      kind: "reply",
      from: "Pilot support <help@example.org>",
      to: ["River <river@example.org>"],
      subject: "Re: Upload stops at row one",
      thread: [
        {
          from: "River <river@example.org>",
          text: "We’re testing the ceramics catalog. The upload stops on the first row. Can we share the file with you?",
          sentAt: ago(2),
        },
        {
          from: "Pilot support <help@example.org>",
          text: "Could you share the error code only? Please leave any customer data out.",
          sentAt: ago(1.7),
        },
        {
          from: "River <river@example.org>",
          text: "The code is HEADER_MISSING. We used the first line for the carafe.",
          sentAt: ago(0.8),
        },
      ],
    };
    reply.stream = "First replies";
  }
  Object.assign(askOf("brand"), {
    title: "Pick a cover for the sample catalog",
    question: "Which photo should introduce the new sample collection?",
    why: "The right photo makes it clear what the pilot will import.",
    ifWaits: "The sample still works with a plain cover.",
    brief:
      "Three views of a fictional ceramics studio. The cover has to work on a phone as well as a large screen.",
    body: { type: "decide", compare: true, options: shots, recommend: 1 },
    stream: "Sample catalog",
  });
  Object.assign(askOf("recap"), {
    title: "Review the three-page pilot report",
    question: "Do the numbers support testing a later billing step?",
    why: "A clear read on why teams stopped helps us choose the next experiment.",
    brief: "Check the breakdown on page 2 and the success measure on page 3.",
    body: {
      type: "review",
      kind: "report",
      draft:
        "Four teams completed the import and six more stopped at company ID. We can test removing that step for pilots while keeping it at checkout.",
    },
    files: [guide],
    stream: "Pilot reporting",
  });
  function add(
    owner: string,
    key: string,
    title: string,
    question: string,
    why: string,
    body: Ask["body"],
    extra: Partial<Ask> = {},
  ) {
    const c = ask(s, owner, {
      key,
      title,
      question,
      why,
      body,
      goalVersion: s.goalVersion,
      effort: "2m",
      impact: "low",
      aligned: false,
      area: "Product",
      ifWaits: "The next pilot round is still being prepared.",
      ...extra,
    });
    latest(c).askedAt = now - (20 + c.id * 2) * 60000;
    return c;
  }
  add(
    "Growth",
    "welcome",
    "Invite a studio to the pilot",
    "Is this invitation clear about the first step?",
    "A new pilot can try the sample before sharing its own catalog.",
    {
      type: "review",
      email: {
        kind: "new",
        from: product,
        to: ["Sage <sage@example.org>"],
        bcc: ["Pilot log <pilot-log@example.org>"],
        subject: "A first look at your sample catalog",
      },
      draft:
        "Hi Sage,\n\nYour pilot workspace is ready. Open the sample catalog and select Import to try the workflow with three example pieces. You can switch to your own file whenever you’re ready.\n\nWould you like a short walkthrough this week?\n\nThe pilot team",
    },
    { stream: "Invitations" },
  );
  add(
    "Research",
    "forward",
    "Forward the pilot report to the design team",
    "Are the findings and recipients right?",
    "Design needs the actual breakdown before changing the first screen.",
    {
      type: "review",
      email: {
        kind: "forward",
        from: product,
        to: ["Design leads <design@example.org>"],
        cc: ["Research <research@example.org>"],
        subject: "Fwd: Pilot readout and next test",
        thread: [
          {
            from: "Research <research@example.org>",
            to: [product],
            sentAt: ago(4),
            text: "The attached report covers all thirteen attempts. Six of the nine teams who stopped were missing a company ID.",
          },
        ],
      },
      draft:
        "Hi team,\n\nThe clearest opening is on page 2. Can we try moving company ID to checkout and leave the paid path intact?\n\nPlease flag any issue with the test on page 3 before we set it up.\n\nProduct",
    },
    { area: "Research", stream: "Pilot reporting", files: [guide] },
  );
  add(
    "Support",
    "followup",
    "Follow up after a successful test",
    "Would you ask for feedback this way?",
    "This will tell us if the pilot can repeat the import independently.",
    {
      type: "review",
      email: {
        kind: "follow-up",
        from: "Pilot support <help@example.org>",
        to: ["Oak Street <oak@example.org>"],
        subject: "How did the second import go?",
        thread: [
          {
            from: "Oak Street <oak@example.org>",
            sentAt: ago(48),
            text: "The sample worked once we put the column names back. Thank you!",
          },
        ],
      },
      draft:
        "Good to hear the sample worked. Did your next file import without help?\n\nA quick yes or no is enough. If it stopped, the error code will help us narrow it down.\n\nThe pilot team",
    },
    { area: "Support", stream: "Follow-ups" },
  );
  add(
    "Growth",
    "variants",
    "Choose an invitation subject line",
    "Which line should lead the next pilot invitation?",
    "We need a first step people can recognize in their inbox.",
    {
      type: "decide",
      compare: true,
      recommend: 2,
      options: takes({ what: "the subject line", lens: "today", count: 3 }),
    },
    { stream: "Invitations" },
  );
  add(
    "Design",
    "proofs",
    "Check the images before import",
    "Do these crops leave enough room for the product names?",
    "A crop that cuts off a product makes the sample harder to understand.",
    {
      type: "review",
      draft:
        "The carafe is the lead photo. The table setting shows the collection, and the workshop provides context. Check the edges before I prepare the thumbnails.",
    },
    { files: photos, stream: "Sample catalog", effort: "15m" },
  );
  add(
    "Engineering",
    "sandbox",
    "Confirm access to the pilot sandbox",
    "Is the test workspace open?",
    "Engineering can check the first import in a clean workspace.",
    { type: "provide", kind: "access" },
    {
      stream: "Test workspace",
      brief: "This is a fictional sign-in request. Try confirming access without opening another app.",
    },
  );
  add(
    "Design",
    "print",
    "Check the printed sample",
    "Can you check whether the product names are legible at postcard size?",
    "We need to know if a printed copy needs larger type.",
    { type: "provide", kind: "errand" },
    { files: [photos[0]], stream: "Sample catalog" },
  );
  add(
    "Research",
    "upload",
    "Share a sample header row",
    "Can you attach a tiny fictional CSV or text file?",
    "This gives Research a second set of headings to compare with the template.",
    { type: "provide", kind: "file" },
    {
      stream: "Usability study",
      brief:
        "Use a throwaway file without personal information. Files stay in this tab and disappear on reload.",
    },
  );
  const workshop = add(
    "Design",
    "weekend",
    "Pick a cover for the weekend class",
    "Which picture would you use for our ceramics workshop?",
    "A cover helps participants recognize the room and the pieces they’ll make.",
    { type: "decide", compare: true, recommend: 3, options: shots },
    {
      area: "Ceramics",
      stream: "Weekend classes",
      effort: "15m",
      ifWaits: "The class is next week. This can wait until tonight.",
    },
  );
  add(
    "Design",
    "shelf",
    "Write a label for the studio shelf",
    "Does this caption make sense beside the new pots?",
    "Visitors can tell which pieces are still drying.",
    { type: "review", draft: "Still drying. Please leave these pieces on the shelf until the next firing." },
    { area: "Ceramics", stream: "Weekend classes", ifWaits: "The shelf stays closed until tomorrow." },
  );
  act(s, { op: "evening", hour: 19, areas: ["Ceramics"] });
  act(s, { op: "side", id: workshop.id, revision: 1, side: "side" });
  const nextReview = new Date(now);
  nextReview.setDate(nextReview.getDate() + 2);
  const reminder = s.cards.find((c) => latest(c).ask.key === "forward")!;
  act(s, { op: "miss", id: reminder.id, revision: 1, day: localDate(nextReview.getTime()) });
  const conversations = [
    [
      "Product",
      "What deserves my attention first?",
      "Six teams stopped at company ID. Decide whether to defer it to checkout. That gives the pilot a chance to reach ten successful imports.",
    ],
    [
      "Design",
      "Can I see the sample catalog photos together?",
      "Here are three directions. I’d use the carafe for its simple silhouette and the workshop for the closing page.",
    ],
    [
      "Growth",
      "Show me different ways to invite the next pilot.",
      "I tried three angles. The second one addresses the concern about sharing data.",
    ],
  ];
  conversations.forEach(([owner, text, reply], i) => {
    act(s, { op: "chat", owner, key: "demo-question-" + i, text, modelPreset: i === 1 ? "Opus" : "Sonnet" });
    const t = s.chats!.at(-1)!;
    t.messages[0].at = now - (8 + i * 12) * 60000;
    workerChat(
      s,
      owner,
      {
        chatId: t.id,
        replyTo: 1,
        key: "demo-answer-" + i,
        text: reply,
        options:
          i === 1 ? shots : i === 2 ? takes({ what: "subject lines", count: 3, lens: "rivals" }) : undefined,
      },
      now - (6 + i * 12) * 60000,
    );
    if (i !== 1) t.seenAt = now - 3 * 60000;
  });
}
export function simulateDiscussions(s: State, now: number) {
  for (const t of s.chats ?? []) {
    if (t.archivedAt) continue;
    for (const id of awaiting(t)) {
      const m = t.messages[id - 1];
      const job = demoChatTurn(s, t.id, id);
      if (job && job.status !== "running") continue;
      if (now - (job?.startedAt ?? m.at) < ((job ? job.modelPreset : m.modelPreset) === "Fast" ? 600 : 1800))
        continue;
      const visual = /photos?|catalog pictures|images?/i.test(m.text);
      const pick = /^Use option ([A-H])/i.exec(m.text);
      const choices = pick
        ? undefined
        : m.variations
          ? takes(m.variations, { offset: Math.floor(id / 2) })
          : visual
            ? shots
            : undefined;
      const text = choices
        ? "Here are **" +
          choices.length +
          " prepared directions** for the pilot. Choose one to keep working on it."
        : pick
          ? "I’ve kept option " + pick[1] + " in this conversation. The sample catalog hasn’t been published."
          : m.files
            ? "I received " +
              m.files.length +
              " attachment" +
              (m.files.length === 1 ? "" : "s") +
              ". The demo keeps files in this tab and doesn’t analyze them."
            : s.goal.toLowerCase().includes("support")
              ? "Start with the failed import reply. One reusable answer can help with fourteen conversations."
              : "I’d unblock the company ID test first. Six teams got stuck there. The next step is to check the revised wording and see how many finish.";
      workerChat(s, t.owner, { chatId: t.id, replyTo: id, key: "demo-" + id, text, options: choices }, now);
    }
  }
  for (const c of s.cards) {
    const last = c.notes?.at(-1);
    const job = demoTurn(s, c.id, latest(c).revision);
    if (
      c.stoppedAt !== undefined ||
      job?.status === "pending" ||
      (!!job && job.event !== "note") ||
      last?.author !== "You" ||
      (last.revision !== undefined && last.revision !== latest(c).revision) ||
      now - Math.max(job?.startedAt ?? 0, last.at) < 1800 ||
      ["finished", "dropped"].includes(status(c))
    )
      continue;
    const a = latest(c).ask;
    const rec = a.body.type === "decide" ? a.body.options[(a.body.recommend ?? 1) - 1] : undefined;
    const reply = last.text.includes("if I wait")
      ? a.ifWaits
      : last.text.includes("recommend")
        ? rec
          ? "I’d choose **" + rec.label + "**. " + (rec.note ?? a.why)
          : a.why
        : last.text.includes("Summarize")
          ? a.body.type === "review" && !a.body.email
            ? a.body.draft
            : (a.brief ?? a.why)
          : "I’ve added your note to this round. " + (a.unlocks ?? a.why);
    deliver(s, c.owner, {
      id: c.id,
      revision: latest(c).revision,
      action: "note",
      text: reply.slice(0, 4000),
    });
  }
}
export function simulateFollowup(s: State, c: Card) {
  const r = latest(c),
    a = r.ask,
    answer = r.answer;
  const revision = { ...a, goalVersion: s.goalVersion, previousRevision: r.revision };
  const prior = c.history
    .slice()
    .reverse()
    .find((x) => x.ask.body.type === "review" && !!x.ask.body.email);
  const mail = prior?.ask.body.type === "review" ? prior.ask.body.email : undefined;
  const subject = prior?.answer?.action === "change" ? prior.answer.edited?.subject : undefined;
  if (answer?.action === "change" && (answer.variations || (a.body.type === "decide" && a.body.compare))) {
    const v = answer.variations ?? { what: "the previous set", count: 3, lens: "mixed" };
    const anchor =
      a.body.type === "decide" && answer.fromChoice ? a.body.options[answer.fromChoice - 1] : undefined;
    const visual = a.key === "brand" || a.key === "proofs" || a.key === "weekend";
    const options = takes(v, {
      mail: mail?.kind,
      photo: anchor?.file ? anchor : undefined,
      previous: a.body.type === "decide" ? a.body.options : undefined,
      visual,
      anchor,
      report: a.key === "recap",
      offset: r.revision * 2 - 1,
    });
    ask(s, c.owner, {
      ...revision,
      title: "Compare " + v.count + " variations",
      question: "Which direction do you want to keep?",
      changed: anchor
        ? "Kept the direction of “" + anchor.label.slice(0, 140) + "” and tried " + v.count + " treatments."
        : "Prepared " + v.count + " takes on " + v.what.slice(0, 140) + ".",
      brief: visual
        ? anchor
          ? v.count === 2
            ? "Compare your pick with another view of the same subject."
            : v.count === 3
              ? "Your pick is first. Compare the framing and light in two other views of the same subject."
              : "Compare three views of the subject. The remaining options try different cover lines on those photos."
          : "Compare new views from the sample shoot. Open a photo and use the arrows to switch between covers."
        : mail
          ? "Compare complete drafts. You’ll see the chosen email with its recipients before approval."
          : "Choose a favorite or ask for another set. These are sample approaches for the pilot.",
      body: { type: "decide", options, recommend: 2, compare: true },
      files: undefined,
    });
    return true;
  }
  if (answer?.action === "choose" && a.body.type === "decide" && a.body.compare) {
    const chosen = a.body.options[answer.choice - 1];
    if (prior && mail && chosen.draft) {
      ask(s, c.owner, {
        ...revision,
        title: "Check the selected email draft",
        question: "Does this version work?",
        changed: "Using the selected variation, " + chosen.label.slice(0, 160) + ".",
        body: { type: "review", email: { ...mail, subject: subject ?? mail.subject }, draft: chosen.draft },
        files: prior.ask.files,
      });
    } else if (a.key === "recap" && chosen.draft) {
      ask(s, c.owner, {
        ...revision,
        title: "Check the report summary",
        question: "Does this line reflect the evidence?",
        changed: "Added your preferred summary to the review.",
        body: { type: "review", kind: "report", draft: chosen.draft },
        files: [guide],
      });
    } else
      deliver(s, c.owner, {
        id: c.id,
        revision: r.revision,
        action: "finish",
        result:
          "Kept “" +
          chosen.label +
          "” for the sample. " +
          (chosen.draft ?? "The image selection is saved here."),
      });
    return true;
  }
  if (a.body.type === "review" && a.body.email) {
    if (answer?.action === "change" && r.revision < 6) {
      const path = emailPaths[a.body.email.kind];
      const draft =
        path[0] +
        "\n\n" +
        path[1 + ((r.revision - 1) % 8)] +
        "\n\n" +
        (a.key === "forward" ? "Product" : "The pilot team");
      ask(s, c.owner, {
        ...revision,
        changed: "Shortened the request to one step. The demo uses prepared copy.",
        question: "Does this shorter version work?",
        body: { ...a.body, email: { ...a.body.email, subject: subject ?? a.body.email.subject }, draft },
      });
    } else
      deliver(s, c.owner, {
        id: c.id,
        revision: r.revision,
        action: "finish",
        result:
          answer?.action === "ok"
            ? "Your " + (answer.edited ? "edited " : "") + "draft is ready. No email was sent."
            : "Saved your feedback for another draft. No email was sent.",
      });
    return true;
  }
  if (a.key === "recap" && answer?.action === "change" && a.files?.[0]?.id === guide.id) {
    ask(s, c.owner, {
      ...revision,
      title: "Review the updated pilot report",
      question: "Is this a fairer account of the drop-off?",
      changed:
        "The prepared revision separates observation from cause, accounts for all 13 pilots and measures the next seven days.",
      brief: "Compare page 2 with the earlier draft below. Page 3 gives the new test window.",
      body: {
        type: "review",
        kind: "report",
        draft:
          "Six of nine stalled pilots stopped at company ID. We’ll test whether moving it to checkout helps those six teams complete an import within seven days.",
      },
      files: [revised],
    });
    return true;
  }
  if (a.key === "proofs" && answer?.action === "change" && r.revision === 1) {
    ask(s, c.owner, {
      ...revision,
      title: "Choose the lead shot",
      question: "Which image gives the title room to breathe?",
      changed: "Brought the photos back side by side for a final comparison.",
      body: { type: "decide", compare: true, options: shots, recommend: 1 },
      files: undefined,
    });
    return true;
  }
  if (answer?.action === "change" && a.key === "import" && a.body.type === "review" && r.revision === 2) {
    ask(s, c.owner, {
      ...revision,
      question: "Does this shorter copy work?",
      changed: "Reduced the first step to one line in this sample.",
      body: {
        type: "review",
        draft:
          c.history[0].answer?.action === "choose" && c.history[0].answer.choice === 2
            ? "Company ID is optional. Add it later in billing."
            : "Import now. Add your company ID at checkout.",
      },
    });
    return true;
  }
  return false;
}

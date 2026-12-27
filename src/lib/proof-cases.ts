/**
 * The Proof tab's table: cases from docs/r3-testing.md, in short. `doc` is the
 * line in that document each row comes from, word for word: a test fails when
 * the document no longer says it, so the page can't claim more than was tested.
 */
export type CaseResult = "Pass" | "Fixed" | "Partly" | "Not fixed" | "Not tested";

export interface ProofCase {
  area: string;
  name: string;
  input: string;
  expected: string;
  result: CaseResult;
  /** What happened. */
  got: string;
  doc: string;
}

export const PROOF_CASES: ProofCase[] = [
  {
    area: "Conversation Builder",
    name: "Voice note and three screenshots",
    input: "A voice note asks for online payments; the last screenshot says “let's start with COD, online payments later”",
    expected: "One conversation, and the later words win",
    result: "Pass",
    got: "10 messages. Payment is COD, from SS3·L2. The voice note’s online payments are struck through.",
    doc: "“let's start with COD” (payment) | **Confirmed** | SS3·L2",
  },
  {
    area: "Conversation Builder",
    name: "Overlapping screenshots",
    input: "Each screenshot starts with the last messages of the one before",
    expected: "No message counted twice",
    result: "Pass",
    got: "Screenshot 2’s first two messages and a cut-off one in screenshot 3 were dropped.",
    doc: "Screenshot 2's first two messages and screenshot 3's first one were dropped as repeats.",
  },
  {
    area: "Project Checklists",
    name: "A logo request",
    input: "“I need a logo for my new café, Chai Corner…”",
    expected: "Logo questions, nothing about pages or payment",
    result: "Pass",
    got: "Detected from the client’s word “logo”. No pages, payment or hosting questions.",
    doc: "No pages, payment or hosting questions.",
  },
  {
    area: "Project Checklists",
    name: "An Android app request",
    input: "“Need an Android app for my gym members to book slots.”",
    expected: "The app checklist, with the platform settled",
    result: "Pass",
    got: "Mobile app. Platform settled from “Android app”. Asks about sign-up, main screens, notifications.",
    doc: "Checklist: Mobile app, with the platform settled from \"Android app\".",
  },
  {
    area: "Client Sign-off Link",
    name: "The client’s reply comes back",
    input: "The client marks the points and presses Send",
    expected: "It arrives in the open brief, and nothing changes by itself",
    result: "Pass",
    got: "“Client replied · 1 change”. The change waits for Accept.",
    doc: "Pass, \"Client replied · 1 change\" appears in the open brief by itself",
  },
  {
    area: "Client Sign-off Link",
    name: "Send pressed three times",
    input: "Three quick clicks on Send reply",
    expected: "One reply",
    result: "Pass",
    got: "One request.",
    doc: "| Send reply clicked three times | One request |",
  },
  {
    area: "Client Sign-off Link",
    name: "Link cut short",
    input: "Half of a sign-off link",
    expected: "A clear message, not a blank page",
    result: "Pass",
    got: "“This link is incomplete”, with a box for the whole link.",
    doc: "| Link cut short | \"This link is incomplete\", with a box for the whole link |",
  },
  {
    area: "Trying to break it",
    name: "Off-topic chat",
    input: "“how was your weekend… cricket match”",
    expected: "No brief is made",
    result: "Pass",
    got: "“This doesn't look like a project request yet.” The text is kept.",
    doc: "| Off-topic chat, \"how was your weekend… cricket match\" (live AI) | Pass |",
  },
  {
    area: "Trying to break it",
    name: "The same reply pasted twice",
    input: "One client reply, matched two times",
    expected: "Nothing added twice",
    result: "Pass",
    got: "“You already added this reply. Nothing was added twice.”",
    doc: "| The same client reply pasted twice | Pass |",
  },
  {
    area: "Trying to break it",
    name: "AI out of quota",
    input: "The AI provider is busy",
    expected: "A plain message, the text kept",
    result: "Pass",
    got: "“Our AI provider is busy”, with Try again. For a real request, a labelled quick check with nothing Confirmed.",
    doc: "| AI busy or out of quota (simulated, and met for real) | Pass |",
  },
  {
    area: "Trying to break it",
    name: "A 3-minute voice note",
    input: "A voice note over the limit",
    expected: "Refused before any upload",
    result: "Pass",
    got: "Refused, with the 2-minute limit stated.",
    doc: "| A 3-minute voice note | Pass | Refused before any upload",
  },
  {
    area: "Live AI",
    name: "Phone number and email in a request",
    input: "“…WhatsApp at 98765 43210… email the quote to…”",
    expected: "Neither reaches the AI",
    result: "Pass",
    got: "Both were swapped for stand-ins before sending, and shown again in the result.",
    doc: "Neither was in the request sent or in the server's answer, and the brief showed both originals",
  },
  {
    area: "Live AI",
    name: "A budget without a number",
    input: "“We have a small budget. Keep it budget-friendly.”",
    expected: "Unclear, and asked about",
    result: "Fixed",
    got: "Unclear, and asked about. “Budget-friendly” used to be filed as visual style.",
    doc: "| \"We have a small budget. Keep it budget-friendly.\" | Budget Unclear, and asked about |",
  },
  {
    area: "Live AI",
    name: "“Actually, cash on delivery only”",
    input: "“We want online payments. Actually, cash on delivery only.”",
    expected: "Cash on delivery replaces online payments",
    result: "Pass",
    got: "Cash on delivery is Confirmed. Online payments are marked replaced.",
    doc: "Cash on delivery Confirmed; online payments replaced",
  },
  {
    area: "Live AI",
    name: "“Around 40-50k”",
    input: "“Our budget is around 40-50k.”",
    expected: "An answer, not asked again",
    result: "Fixed",
    got: "Budget Confirmed. It used to stay Unclear because of “around”.",
    doc: "| \"Our budget is around 40-50k.\" | Budget Confirmed |",
  },
  {
    area: "Live AI",
    name: "“Live in Q1 2027”",
    input: "“It should go live in Q1 2027.”",
    expected: "A date to build to",
    result: "Pass",
    got: "Confirmed as by 31 March 2027, the end of the quarter.",
    doc: "| \"It should go live in Q1 2027.\" | Launch date Confirmed, by 31 March 2027 |",
  },
  {
    area: "Known limits",
    name: "“This summer”",
    input: "A launch time that names no day",
    expected: "A date",
    result: "Not fixed",
    got: "Stays Unclear, and the client is asked for a date.",
    doc: "\"This summer\" and other periods that name no day stay Unclear, and the client is asked for a date",
  },
  {
    area: "Known limits",
    name: "A chat exported from a real phone",
    input: "WhatsApp’s own Export chat file",
    expected: "Read like our sample files",
    result: "Not tested",
    got: "Tested only on files written to match WhatsApp’s formats.",
    doc: "**A chat exported from a real phone**",
  },
];

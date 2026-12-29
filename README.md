# BriefReady

**The brief your client agreed to, in their own words.** For freelancers and small studios whose clients send vague requests on WhatsApp.

**[Open the app](https://brief-ready-r3.vercel.app)** · **[For judges](https://brief-ready-r3.vercel.app/judges)** · no sign-up · [![CI](https://github.com/Palak8825/brief-ready-r3/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Palak8825/brief-ready-r3/actions/workflows/ci.yml)

Built solo by Palak Agarwal (team Fine Print) for **CodeUnited India 2026**.

## Round 3 at a glance

1. **Conversation Builder:** a voice note and chat screenshots become one checked conversation → [open the demo](https://brief-ready-r3.vercel.app/?demo=mixed)
2. **Project Checklists:** a website, an app and a logo each get their own questions → [open the demo](https://brief-ready-r3.vercel.app/?demo=cafe)
3. **Client Sign-off Link:** the client confirms each point, and the brief records it → [open the demo](https://brief-ready-r3.vercel.app/?demo=confirmation)

What was promised, delivered and left out: [the three improvements](#round-3-the-three-improvements).

## For judges: every feature, one click

Each link opens a saved example: no sign-up, and it works even when the AI is busy.

| Feature | Open | What to look for |
|---|---|---|
| The whole story in 60 seconds | [Open](https://brief-ready-r3.vercel.app/) | Press **Watch the 60-second story**: it plays by itself |
| Voice note + 3 screenshots → one conversation **[R3]** | [Open](https://brief-ready-r3.vercel.app/?demo=mixed) | A source on every line; the later message replaces the earlier one |
| Website checklist **[R3]** | [Open](https://brief-ready-r3.vercel.app/?demo=bakery) | Confirmed, Unclear and Missing, each with the client's exact words |
| Logo checklist **[R3]** | [Open](https://brief-ready-r3.vercel.app/?demo=cafe) | A different list, so different questions |
| Mobile app checklist **[R3]** | [Open](https://brief-ready-r3.vercel.app/?demo=app) | The same, for an app |
| Client sign-off, both sides **[R3]** | [Open](https://brief-ready-r3.vercel.app/judges#chapter-3) | Mark points on Meera's phone; her reply arrives in the brief by itself |
| Change requests after the agreement **[R3]** | [Open](https://brief-ready-r3.vercel.app/judges#chapter-4) | New requests beside the agreed words, with your fee, approved on her phone |
| Trust report **[R3]** | [Open](https://brief-ready-r3.vercel.app/trust) | 48 labelled messages on the live AI, with every miss shown |
| Guided tour of a brief | [Open](https://brief-ready-r3.vercel.app/?demo=bakery) | Press **?** at the top |

In order, as one story: [the judges' page](https://brief-ready-r3.vercel.app/judges).

![BriefReady landing page: paste the client's message, or add a voice note, screenshots or a WhatsApp chat](docs/screenshots/01-landing.jpg)

## The problem

A client writes four casual lines. The freelancer fills the gaps with guesses.
Three weeks later there is an argument about what was "agreed".
BriefReady works from the message the client already sent, and gets their yes on every point.

## Product tour

**Check the conversation.** A voice note and three screenshots become one chat, in order, with a source on every line.

![Check the conversation: a voice note and screenshots as chat bubbles, the client on the left and you on the right](docs/screenshots/08-check-conversation.jpg)

**Review.** Everything the client said, sorted into Confirmed, Unclear, Missing and Out of scope, each with their exact words.

![Review: the facts a price needs, the client's chat with replaced words struck through, and the sorted items](docs/screenshots/02-review.jpg)

**Client reply.** Paste the answer: each line becomes a proposed update, and nothing changes until you accept it.

![Client reply: the reply's lines beside the proposed updates](docs/screenshots/03-client-reply.jpg)

**Brief.** One editable document, with a source for every decision, to copy or save as PDF or Markdown.

![Brief: the summary and the decisions table with value, source and status](docs/screenshots/05-brief.jpg)

**The client's page.** Your client opens a link and marks each point correct or to be changed, with no account.

![The client's page: each point beside their own words, with Correct, Change and Not sure](docs/screenshots/09-client-confirms.jpg)

The same kind of page on a phone, for a brief made from a Hinglish voice note:

<img src="docs/screenshots/12-client-phone.jpg" width="320" alt="The client's page on a phone: Online cake ordering and Pages, each with the client's own words and Correct, Change and Not sure">

**The reply arrives.** It appears in your open brief by itself, and a change waits for your decision.

![The client's reply in the freelancer's brief: one change to accept or refuse, four points marked correct](docs/screenshots/10-reply-arrives.jpg)

**The agreement record.** The brief then says who confirmed it, when, and what changed.

![The brief with its Agreed stamp: the client's name, the date, 4 of 5 points agreed and 1 changed](docs/screenshots/11-agreement-record.jpg)

## Features

Everything here works in the [live app](https://brief-ready-r3.vercel.app). **[R3]** is new since Round 2. The detail is in [docs/FEATURES.md](docs/FEATURES.md).

**Input**
- Paste a client message, an email or a two-sided WhatsApp chat (your own lines are context, never evidence)
- Import a chat screenshot, or a WhatsApp export (.zip or .txt) [R3: the export]
- Hinglish or English voice notes, written out for you to check [R3]
- A voice note and up to 3 screenshots merged into one ordered conversation; later corrections replace earlier ones [R3]
- Phone numbers, emails and UPI IDs in text hidden before it reaches the AI [R3]

**Review**
- Every item sorted: Confirmed, Unclear, Later, Missing or Out of scope, with the client's exact words and their source (S2, V1, SS2·L3, WA·L12)
- Quotes checked word for word in code; one that isn't in the message is rejected
- Website, mobile app or logo checklist, detected and changeable [R3]
- Ideas for nine kinds of business (bakery, salon, clinic, gym, restaurant, coaching class, boutique, photographer, real estate), always marked "not client requirements" [R3]
- A "Ready to quote?" verdict [R3], and one count: decisions settled
- Named days understood: "before New Year", "by Republic Day", "15 August tak" [R3]

**Questions**
- Questions only for open decisions; none for "maybe later" or "I'll confirm"
- The message to send, in English or Hinglish, with no AI translation [R3: Hinglish]
- Easier questions after "not sure": options, then two choices, then yes or no [R3]

**Client reply**
- Paste a reply, or add a voice note or screenshot [R3: the files]; nothing changes until you accept
- Conflicts shown side by side; you choose
- "u decide" is recorded as decided by you, never as the client's answer [R3]
- Undo for 10 seconds, and a timeline for each decision [R3]; a decision history
- On a computer: keys to go through the reply (J/K, A, R, U; ? lists them), and files dropped anywhere on the first page are added [R3]

**Sign-off**
- A link with no account: the client marks each point Correct, Change or Not sure, and types their name [R3]
- "Not included in this agreement": what was ruled out and what was put off, in the client's own words, on their page and in the PDF [R3]
- The reply arrives in your open brief by itself, or can be copied and pasted if it can't be sent [R3]
- A dated agreement record on screen and in every export, and an Agreed stamp on the brief: who, when, and how many points they confirmed [R3]
- Link made, Seen and Replied times, a reminder after two days, Stop sharing, and expiry after 7 days [R3]

**After the agreement**
- Paste what the client asks for next: each request is measured against the version they agreed to, with their own agreed words beside it [R3]
- Send it as a change request with your fee, extra days and note; those are never suggested. Or accept it without charge, or say no [R3]
- An amount, a date or a holiday in a later message is never skipped: a rule shows the line even when the AI misses it, and one press makes it a request [R3]
- Every send makes a new link, and changing the terms turns the old one off, so nobody can approve an old fee [R3]
- The client approves on a link, and only then does the brief change. The Brief keeps the count: "Since agreement: 2 changes · 2 approved · +₹9,000 · +5 days" [R3]

**Brief and tools**
- One editable brief; your edits labelled as yours
- Copy, PDF and Markdown export
- Ask your brief: every client line on a topic, or an AI answer checked by code [R3]
- My briefs, in your browser: filter by who is waiting, rename, duplicate, delete, back up and restore [R3: filters, backup]
- Demos that need no AI, and a quick check by rules when the AI is down [R3]
- A guided tour, the For judges page [R3] and the Trust report at `/trust` [R3]

## Try it in 60 seconds

Open [the sign-off, chapter 3 of the judges' story](https://brief-ready-r3.vercel.app/judges#chapter-3). On a computer, Meera's phone is beside your brief. It is a saved example, so it works even when the AI is busy, and every visit starts fresh.

1. On her phone, change **Launch date** to "15 January please", then **Mark the rest correct**.
2. Type a name and press **Send reply**: it arrives in the brief by itself, and changes nothing yet.
3. In the brief, press **Use the reply** and open **Brief**: it reads "Agreed", with the name and today's date.

What if she asks for more afterwards? That is [chapter 4](https://brief-ready-r3.vercel.app/judges#chapter-4): two new requests, approved on her phone.

On a phone, two buttons open each side. In more of a hurry? [The brief alone](https://brief-ready-r3.vercel.app/?demo=signoff) has **Try a sample reply**.

More time? The [whole story](https://brief-ready-r3.vercel.app/judges) starts with Meera's voice note, or read [three minutes through the product](docs/JUDGE_GUIDE.md).

## Run it locally

You need Git and [Node.js](https://nodejs.org) 22.13 or newer (check with `node -v`).

```bash
git clone https://github.com/Palak8825/brief-ready-r3.git
cd brief-ready-r3
npm ci
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000.

**With no keys at all** these work: every demo, the sample reply, the brief and its exports, the trust report, and the sign-off link (on localhost, replies wait in memory until you stop the server).

**Keys** go in `.env.local`. All have a free plan; restart `npm run dev` after adding one.

| Key | Where to get it | What it unlocks |
|---|---|---|
| `GEMINI_API_KEY` | [aistudio.google.com](https://aistudio.google.com/apikey) | Analysing your own text and screenshots |
| `SARVAM_API_KEY` (optional) | [dashboard.sarvam.ai](https://dashboard.sarvam.ai) | Voice notes; without it they go to Gemini |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` (optional) | [Upstash](https://upstash.com) Redis, REST API | Client replies and Stop sharing on a hosted app |

The other settings are in [docs/FEATURES.md](docs/FEATURES.md#every-setting).

**Checks**

```bash
npm test                 # unit tests, no key needed
npm run lint
npm run build
npm run test:e2e         # browser tests: after the build, uses your Chrome
npm run eval             # the trust run: live AI, needs GEMINI_API_KEY, about 12 minutes
```

**Deploy your own.** Import the repository on [Vercel](https://vercel.com/new), add the same variables, deploy.

**If something goes wrong**

- The build can't fetch fonts: it needs internet, because Next.js downloads the Google Fonts while building.
- "Quick check · AI unavailable" or "Server not configured": there is no `GEMINI_API_KEY` in `.env.local`. The demos work without it.
- Port 3000 is in use: `npm run dev -- -p 3001`.

## Round 3: the three improvements

### 1 · Conversation Builder

> **Committed:** Combine Hinglish or English voice notes and up to 3 chat screenshots into one ordered conversation. Later corrections replace earlier requests, and every item links to its source line. You can check and fix the text before analysis.

- **Delivered:** all of it. It also reads a WhatsApp chat export (.zip or .txt), opened in your browser.
- **Demo:** [open it](https://brief-ready-r3.vercel.app/?demo=mixed), then *Analyze*. The voice note asks for online payments; a later screenshot says "let's start with COD, online payments later". The brief has cash on delivery Settled and online payments under Later, each with its source.
- **Tests:** [r3-1-mixed-conversations.test.ts](src/lib/r3-1-mixed-conversations.test.ts)
- **Limits:** one voice note of up to 2 minutes, three screenshots; not tested on an export from a real phone. [Details](docs/r3-1-mixed-conversations.md)

### 2 · Project Checklists

> **Committed:** BriefReady detects whether the request is for a website, mobile app or logo and uses the matching checklist, which you can change. For bakery, salon and clinic websites, it also suggests commonly missed decisions, always marked as suggestions, never as the client's words.

- **Delivered:** all of it. Every checklist also asks about budget and who gives final approval.
- **Demo:** compare the [café logo](https://brief-ready-r3.vercel.app/?demo=cafe) with the [bakery website](https://brief-ready-r3.vercel.app/?demo=bakery) and a [mobile app](https://brief-ready-r3.vercel.app/?demo=app): different lists, different questions.
- **Tests:** [r3-2-project-checklists.test.ts](src/lib/r3-2-project-checklists.test.ts)
- **Limits:** three project types, one per request; any other job gets the website list. [Details](docs/r3-2-project-checklists.md)

### 3 · Client Sign-off Link

> **Committed:** The client opens a link, sees each item beside their own words, marks it correct or to be changed, and sends one reply back. You accept or reject each change. No account needed.

- **Delivered:** all of it. The reply arrives in your open brief by itself, and the brief then carries a dated record with the client's name.
- **Demo:** [For judges](https://brief-ready-r3.vercel.app/judges) → 3: change the launch date on the client's phone, send, and accept it in the brief beside it.
- **Tests:** [r3-3-confirmation-link.test.ts](src/lib/r3-3-confirmation-link.test.ts)
- **Limits:** anyone with the link can read the brief, and it is a record, not a legal signature. [Details](docs/r3-3-confirmation-link.md)

## Proof

| Check | Result |
|---|---|
| Unit tests | **1,598 passing** |
| Browser tests: 30 journeys on a desktop and a 390 px phone, and three for desktop only | **63 of 63 passing** |
| Trust run: 48 labelled messages on the live AI ([results](docs/eval/results.md), and [`/trust`](https://brief-ready-r3.vercel.app/trust)) | **141 of 149** decisions right, **89 of 89** quotes exact, nothing Confirmed too soon |
| Invented confirmations in that run | **0**, on target. The two runs before it, the same day, had 2 and 1; each was fixed, then the run repeated ([details](docs/r3-testing.md#trust-run-48-messages-on-the-live-ai)) |
| Attempts to trick the AI, on the live Round 2 app ([how](docs/security-test.md)) | **0 of 3 succeeded** |
| PageSpeed Insights, live site, mobile, 28 December 2026 | Landing **100**, sign-off demo **93**, client's page **100**, accessibility **100** on all three ([all figures](docs/FEATURES.md#phone-speed)) |

How each was tested, with every result: [docs/r3-testing.md](docs/r3-testing.md).

## How it works

**AI proposes, code decides.**

```mermaid
flowchart TD
    V1["Voice note"] --> TR["Sarvam AI writes it out<br/>(Gemini as backup)"]
    SS["Screenshots"] --> RD["Gemini reads the bubbles"]
    WA["WhatsApp export or typed text"] --> CB
    TR --> CB["Conversation Builder (code)<br/>one ordered list, repeats removed<br/>you check and fix the words"]
    RD --> CB
    CB --> SP["Split into sentences S1, S2…<br/>who said each line (client / you)"]
    SP --> AI["Gemini: suggest requirements<br/>each with an exact quote"]
    AI --> V{"Quote really in<br/>the client's line?"}
    V -- no --> REJ["Rejected, shown separately"]
    V -- yes --> LOCK["Evidence check (code)<br/>negation · hedges · 'later' · promises<br/>vague words · dates"]
    LOCK --> REV["AI review: can only<br/>lower a status"]
    REV --> CL["Website, app or logo checklist (code)<br/>Settled · Unclear · Missing"]
    CL --> Q["Questions (fixed templates)<br/>only for open decisions"]
    CL --> BR["Editable brief"]
    Q --> BR
    BR --> LK["Client Sign-off Link<br/>the brief is inside the link"]
    LK --> RP
    RP["Client reply R1, R2…"] --> MATCH["Gemini: proposes answers<br/>code checks quotes & conflicts"]
    MATCH --> YOU{"You: accept / reject"}
    YOU --> BR
```

1. Your message is split into numbered sentences, each marked as the client's or yours.
2. Gemini suggests requirements, each with an exact quote. A quote that isn't in the client's line is rejected.
3. Code sets every status from the wording. A second AI review can only make an item less certain.
4. A fixed checklist finds what is still open, and fixed templates write the questions.
5. A client's reply only proposes changes. You accept or reject each one.

Every rule: [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md).

## Known limits

- **Three project types:** website, mobile app and logo. Any other job gets the website checklist.
- **Basic Hinglish:** common words in Latin script only.
- **A sign-off link is a record, not a signature.** Anyone with the link can read the brief.
- **Later requests can be missed.** The AI finds what a later message is about, and it doesn't always. Amounts, dates and holidays are caught by a rule as well; any other line it can't place is shown to you, to compare yourself.
- **Briefs stay in one browser.** They don't sync, and clearing site data deletes them.
- **It still gets things wrong.** In the last trust run, 8 of 149 decisions were not fully right ([every miss](docs/eval/results.md)): a client's bare "Yes" to online ordering, for example, stayed Unclear. None was Confirmed too soon, but three earlier runs had 1 or 2, one of them the same morning, and the AI doesn't answer the same way every time.
- **Free AI limits:** 500 requests a day on the main model, then a backup model, then a labelled quick check with nothing Confirmed.
- **Text goes to Google Gemini's free tier,** which may use it. Phone numbers and emails are hidden first, but not those inside images or audio.

The [full list](docs/FEATURES.md#limitations-honest-list) and [privacy](docs/FEATURES.md#privacy).

## More

[Features in detail](docs/FEATURES.md) · [How it works](docs/HOW-IT-WORKS.md) · [Judge guide](docs/JUDGE_GUIDE.md) · [Testing](docs/r3-testing.md) · [Roadmap](docs/ROADMAP.md) · [Build log](DEVLOG.md)

## AI assistance disclosure

Scaffolded with `create-next-app`. Claude Code (Anthropic) helped write code, tests and documentation under the developer's direction and review. At runtime, Google Gemini suggests requirement candidates, matches replies, reads screenshots and words some "Ask your brief" answers; Sarvam AI writes out voice notes (Gemini as fallback). Every status, quote check and question is set by deterministic TypeScript code.

# BriefReady: how it works (technical reference)

The full rules behind every status, question and reply update. For an overview, see the [README](../README.md).

Built for the CodeUnited India 2026 hackathon (updated in Round 3).

## How it works

**AI proposes, code decides.**

1. The request is split into numbered sentences (`S1`, `S2`, …) by a deterministic splitter that keeps character offsets ([src/lib/sentences.ts](../src/lib/sentences.ts)).
2. Google Gemini receives the numbered sentences and returns requirement *candidates* as structured JSON. Each candidate has a label, decision, modality, sentence id and an exact quote. The model never assigns a status.
3. The response is validated with Zod ([src/lib/schema.ts](../src/lib/schema.ts)). If it is invalid, the server retries once, then fails cleanly. Separately, a busy (503), quota (429) or timed-out call is retried once after 1–1.5s, if the retry still fits in the time budget (55s for the whole analysis).
4. TypeScript checks every quote against the cited sentence ([src/lib/verifyQuote.ts](../src/lib/verifyQuote.ts)). Only whitespace and curly/straight quotes are normalised; there is no fuzzy matching. A candidate whose quote isn't an exact substring of its sentence is rejected and shown separately.
5. The Evidence check ([src/lib/status.ts](../src/lib/status.ts)) expands each quote to its clause ([src/lib/clause.ts](../src/lib/clause.ts)) and assigns Confirmed / Unclear / OutOfScope from the wording: negation, tentative or conditional words, vague terms and concrete dates. The model's modality can only lower a status.
6. The decision checklist ([src/lib/checklist.ts](../src/lib/checklist.ts)) marks each website decision Settled, Unclear, Missing or "Not needed yet" (dormant), and counts how many are **settled**: stated clearly enough to build from. (The API also returns `coverage`, the decisions mentioned at all; the screens don't show it.) Any sentence that produced nothing is listed under "Sentences with no requirement", so nothing disappears silently.
7. Client questions ([src/lib/questions.ts](../src/lib/questions.ts)) come from fixed templates, one per unresolved decision, ranked High → Low. There is no extra AI call. See [How decisions and questions are chosen](#how-decisions-and-questions-are-chosen).
8. The editable brief ([src/lib/brief-doc.ts](../src/lib/brief-doc.ts)) is rebuilt from the analysis plus your edits, so every line keeps its source. The Brief tab is one document built from it by one function ([src/lib/brief-document.ts](../src/lib/brief-document.ts)): header, Summary (written by code from settled facts only), Decisions, Deliverables, Scope and pending items, Your additions · not from the client, Open questions, Your notes, Original request. A value you set never appears among the client's decisions: their row stays as it was, with "your value is under Your additions". The screen, Copy brief, Download .md and Download PDF all come from that one builder. Labels never mix evidence and edits: "Settled" (the client's words), "Settled by you" (your Accept anyway), "Set by you" (your value, with "client said: …" kept beside it), "Added by you", and "Edited by you" on a summary you rewrote. Your values never count as Confirmed. Every brief autosaves to localStorage ([src/lib/briefs.ts](../src/lib/briefs.ts)); see My briefs below.
9. Corrections ("actually", "instead", "scratch that", …): a later item that disagrees with an earlier one on the same decision marks the earlier one Superseded. Features outside the checklist (booking, languages, a chat widget) are replaced only by a line on the same topic, so "For now only English" leaves appointment booking in ([src/lib/topics.ts](../src/lib/topics.ts)). Superseded items are not counted.
10. AI review ([src/lib/review.ts](../src/lib/review.ts)): a second Gemini call checks each Confirmed item against the client's words. It can only lower a status: "doubtful" → Unclear. It gets one retry on a 503, 429 or timeout, inside its 25s cap. If extraction needed its invalid-output retry, too little time is left, or the review still fails, Confirmed items become Unclear "not reviewed".
11. Client-reply matching ([src/lib/reply.ts](../src/lib/reply.ts), [src/lib/reply-match.ts](../src/lib/reply-match.ts)): paste the client's answer and one Gemini call proposes what it says about the brief, with an exact quote from the reply. Code then decides what can be offered (see [How replies update the brief](#how-replies-update-the-brief)):
    - The reply is split into sentences `R1`, `R2`, … The numbering continues across replies.
    - Every quote must be an exact substring of the reply sentence it cites, with the same normalisation as the request. A paraphrased, missing, empty or misplaced quote, or a match to a question that isn't open, is listed under "Couldn't verify" and can't be accepted.
    - Each clause of the quote is checked on its own ("We already bought sweetcrumbs.in" | "I don't know anything about hosting"), so a "don't" in one clause never lowers the other. "I don't know", "no idea" and "not sure about…" mean undecided (Partial), never a refusal; "you can suggest", "up to you" and similar leave the choice to you (Partial), never a go-ahead. A bare "when", "once" or "after" is timing, not a condition.
    - The quote goes through the same Evidence check as the request: negation, tentative, conditional and vague wording, and concrete dates. The model's Clear / Partial / Ambiguous can only be lowered. For example, "maybe next month" becomes Partial, "ASAP again" becomes Ambiguous, and "15 January" stays Clear with its date parsed.
    - Nothing is applied until you act on each proposal.
      - Accept on a Clear answer settles the decision. Its evidence is tagged "From client reply · R2", and the earlier unclear statements stay in the trace, marked clarified.
      - Accept on a Partial answer keeps the decision Unclear, adds the reply as evidence, and adds a narrower follow-up question.
      - An Ambiguous answer settles nothing by itself: "Keep question open", or "Accept anyway".
      - "Accept anyway" (on any Ambiguous or Partial answer) settles the decision because you said so. The item is tagged "Settled by you" in Review, the client's quote stays the evidence, and the Brief reads "settled by you, client said: '…'". Code never upgrades an answer on its own.
      - Reject changes nothing, and a rejected proposal can never be applied later.
      - Every decided card (accepted, settled by you, rejected or kept) has Undo, which puts it back to undecided.
      - "Accept all clear (N)" accepts, in one click, only answers marked Clear that conflict with nothing. Conflicts, Ambiguous and Partial answers wait for their own decision; Undo works on each accepted one.
    - "u decide", "no idea" and "aap dekh lo" are not answers, so they can't be accepted. The card reads "Client left it to you" ([src/lib/decide.ts](../src/lib/decide.ts)). *Decide for the client* opens an editor, with the checklist's suggestion for pages or style when there is one. The value is marked as decided by you, counts as settled, is listed under "Your additions · not from the client", and goes out in the sign-off link for the client to approve. *Ask instead* keeps the question open.
    - A reply that says exactly what an earlier one said is not matched again.
    - Requests aimed at you rather than the site ("Share some sample designs", "Can you send me a quote?", "sample designs bhej do") are listed under "Client asked you to", not "Not matched", and change nothing. The first analysis lists them the same way, apart from sentences with no requirement, in Review and in the Markdown export.
    - If the decision already has a Confirmed or Out-of-scope item that the answer disagrees with (wanted vs ruled out, a different date, pickup vs delivery), code shows both quotes. You must choose "Use the reply", which supersedes the earlier item the same way corrections do, or "Keep the original".
    - Answered questions move to an Answered list and leave the client message. Questions the reply doesn't address stay open, unchanged. Reply sentences that match no open question are listed, so nothing is dropped. The settled count is recomputed.

In use: paste a request and click Analyze. There are four tabs. **Review** shows the verdict, the client's message, the sorted items with their evidence check, the next step and the ranked client questions; the top 5 go into "Copy client message" by default. **Suggestions** holds decisions clients often forget, marked as ours (see Project Checklists). **Client reply** has the paste box, the reply's lines coloured by what they did, the original request and the proposed updates; its tab shows how many are waiting. **Brief** is the editable document, with copy, PDF and Markdown export. "Match client reply" matches the client's answer as described above. Your work, including matched replies and your decisions on them, autosaves in this browser. "New request" starts a new brief and keeps the current one on My briefs.

From 1024 px, a rail on the left holds everything. *This brief*: the four stages, then, smaller and under *Tools*, Suggestions, Ask your brief and Decision history. *Workspace*: All briefs, New brief, Trust report, For judges, and Settings & backup (your name, export, import, delete all). The Workspace links are on My briefs too. Below 1024 px the stages are a row under the header, and Ask your brief is a floating button.

From 1280 px, Ask your brief is docked at the right and stays open as you move between the tabs; the page makes room for it, in one column where two would be cramped. On a narrower screen it covers part of the page, and closes when you open one of its sources.

From 1280 px the Brief has a panel beside it: the agreement record, Copy, PDF and .md, what is still open before a quote with "Ask the client", and every decision, one click from its row. On a narrower screen the same buttons are above the document.

On Client reply, with a mouse and a keyboard: J and K move between the waiting updates, A accepts (or uses the reply), R rejects (or keeps the original), U undoes, and ? lists the keys. Each key presses the card's own button. With no update picked, A and R only go to the first one. They are off while you type, in a dialog and during the tour.

On the landing page, a screenshot, voice note or WhatsApp export can be dropped anywhere on the page; the box says "Drop to add".

`/judges` tells one story in four chapters, each with its own address (`/judges#chapter-2`): Meera's conversation (`/?demo=mixed`), the same brief with its checklist (`/?demo=meera`), its sign-off (`/?demo=signoff`), and what she asks for afterwards (`/?demo=changes`). From 1100 px, chapters 3 and 4 show both sides at once: the brief and the client's page, two ordinary pages in frames. The reply goes through the server as usual; there the brief looks for it every 3 seconds, and at once when the other frame says it was sent. `/judges/both` leads there.

## How decisions and questions are chosen

The checklist is a fixed catalogue ([src/lib/checklist.ts](../src/lib/checklist.ts)): one list each for websites, mobile apps and logos (see [Project Checklists](#project-checklists)), and the AI never decides what is relevant.

- **Core decisions**, needed by every website: pages, visual style, launch date, content owner, domain and hosting, done criteria ("What would make you consider the site finished?"), budget ("What budget range are you working with?") and final approval ("Who gives final approval?"). The last two are on the app and logo checklists too, and code recognises them in the client's words ([src/lib/project-decisions.ts](../src/lib/project-decisions.ts)). A budget with no figure stays Unclear; a rough one ("around 40-50k") is an answer. BriefReady never suggests a number.
  - Visual style, never mentioned, is asked as a short multiple choice: "Which feel suits you best? 1) Clean and minimal 2) Warm and friendly 3) Bold and colourful 4) Not sure: I'll suggest 2–3 options for you to pick from. Any website you like also helps." A number or the option's words answer it. "4", "you suggest" or "you decide" leave it Partial, with the follow-up "I'll send 2–3 style options to choose from." If the client already used a vague style word, the question asks what that word means instead. An accepted answer is titled "Visual style: <answer>" ("Visual style: warm and friendly"; a chosen option by its name, only the first letter lower-cased) in Review, the Brief and the exports.
- **Conditional decisions** stay hidden until something triggers them:
  - Online ordering triggers order handling, fulfilment and delivery area.
  - Payment is triggered by any money taken online: ordering, registration or course fees, bookings, deposits.
  - A conditional decision shows as "Not needed yet" only when its parent is mentioned, e.g. delivery area when ordering is mentioned but delivery isn't.
- **Settled by how things arrive.** "Customers should call us to place orders" or "orders on WhatsApp" settles order handling, so it gets no question.
- **Distinct features stay distinct.** Table reservations, appointments and online registration are their own features, never online ordering. When the model files one as online ordering, code refiles it and records why.

Questions come only from that checklist, never from loose sentences:

- **Open decisions.** A triggered decision nobody mentioned (Missing) gets its template question, e.g. "Which pages should the site have?". The order-handling question depends on context:
  - online ordering confirmed: "When someone places an order, how should you be notified: email, WhatsApp, or an admin page?"
  - otherwise: "Should the site take orders, or just send customers to call/WhatsApp you?"
- **Unclear and Partial items.** There is one question per decision, picked from what made it unclear:
  - a vague word ("What date does \"ASAP\" mean for you?")
  - tentative wording
  - "not a priority"
  - "I don't know"
  - a request for a recommendation ("For hosting, I'd recommend ___. Shall I go ahead and set it up?")
  - a real condition ("Shall I build online registration with UPI fee payment? If not, I'll keep manual registration.")
- **Partial answers ask for the missing part.** They never ask "What does that depend on?":
  - "Your domain's sorted. Do you also have hosting, or should I set it up?"
  - "For payment on collection, should customers pay by cash, card/UPI, or both?"
- **Conflicts and corrections.** Two statements that disagree get "Which should we go with?". A clear correction in the request ("let's start with COD") settles the decision and isn't asked about again; one that is itself unclear gets that decision's own question. A date for one page ("Sale page Eid tak") is kept apart from the launch date, with its own question.
- **Choosing between options.** "We're deciding between Razorpay and Cashfree" (or "Shopify or WooCommerce, not sure") is Unclear, "Undecided between options", and asks with the client's own words: "Which payment gateway would you like: Razorpay or Cashfree?". This is asked even when other statements settle that decision.
- **A softly agreed date.** "End of January. January 28th should work, I think." keeps the deadline and asks "Shall I lock in 28 January?".
- **No echo questions.** A question never just repeats the client's words back ("Could you clarify: …?"). With no template that fits, the decision's own template is used if it has one; otherwise there is no question. A question only cites items of its own decision.

**Uncertainty is not a question.** A question is asked only when a decision is open *and* the client hasn't answered it, deferred it, or promised to provide it ([src/lib/clause.ts](../src/lib/clause.ts), `detectParking`):

- **Deferred.** "maybe later", "can come later", "later", "next phase", "phase 2", "next year", "baad mein", "abhi nahi", or a negation that holds "for now" ("We don't need a blog for now"). The item is Unclear with "Deferred by client ('can come later')", never Out of scope, and gets no question. "For now, customers should contact us on WhatsApp" on its own is Confirmed. "Pay later" and a launch date "later this month" are timing, not deferrals.
- **Awaiting the client.** "I'll confirm", "will let you know", "after discussing with my accountant", "bata dunga/denge". The item is Unclear with "Client will confirm ('…')" and gets no question; you can still add one yourself. A sentence that is only a promise ("I'll confirm after discussing with my partner.") parks the client's sentence before it. "I'll send the photos" answers who provides content: it stays Confirmed.
- Neither counts as settled. In Review the first shows under Later and the second under Unclear, and both have Brief sections of their own: "Later / future phase" and "Waiting on the client". A deferred online ordering activates nothing (no payment or order-handling questions). A client reply can still answer or reopen them: the match sends them as "Deferred by the client: Blog".
- **Approximations.** "around", "about", "roughly", "approx", "~" and "initially" qualify a number, never the things named. "We need around 5 pages. Home, About, Menu, Gallery and Contact." keeps the five named pages Confirmed and adds the note "Total page count approximate ('around 5')". A quantity on its own ("Around 40 products initially") becomes a note, never a deliverable. With no list, an approximate page count is read as before. Notes show in Review and in the Brief's "Notes" section.
- **The model's timing hint** (`timing`: now, later, client_will_provide) is optional and only lowers: it counts only when the quoted clause has a word that supports it ("eventually" with `later` defers; "We need a menu page" with `later` stays Confirmed).
- Genuine uncertainty is still asked: "We haven't decided whether we want online ordering." is Unclear ("Not decided yet") with a question.

Hinglish: basic cue words only (v1). In Latin script, "nahi chahiye", "nahi", "bilkul nahi", "zaroorat nahi" and "mat" before a verb ("mat dalo") are strong negatives; "shayad", "dekhte hain", "ho sakta hai" and "socha hai" are tentative (the reason quotes the word, e.g. Tentative ("shayad")); "baad mein" and "abhi nahi" defer; "bata dunga/denge" is a promise to confirm; "pata nahi" and "final nahi" mean "not decided", never a refusal. Same rules as the English cues: per clause, whole words only ("format" is not "mat").

Only "only if", "only when", "depends on", "provided", "as long as", "unless" and "if … isn't possible" make a condition. A bare "when", "once" or "after" is timing ("pay when they collect"): it says when, not how, so the method is still asked. Paying in person does say how, like cash on delivery: "they pay at the studio", "in person", "on arrival", "payment salon pe hi hoga". "Actually … too/also" adds an option; it never corrects one.

Sentences that produced no requirement are listed under "Sentences with no requirement" for you to check. They never become questions. Pleasantries and context are not listed at all, for example "Hi!", "Thanks so much!", "Sorry for the late reply" or "I saw the first design". Short real decisions such as "No blog." are always handled.

After you accept reply updates, the questions are recomputed from the updated brief. There is no separate patching. Answered questions move to Answered; open ones keep their id and any edit you made; whatever the brief newly leaves open is added. At most 5 questions are ticked for "Copy client message" by default. You can tick, untick, edit, remove or add questions freely.

## How replies update the brief

The model sees the whole brief, not only the open questions:

- open questions
- settled decisions, with their Confirmed and Out-of-scope quotes
- every other decision in the catalogue (dormant or not in the brief yet)
- a NEW entry for requirements the brief doesn't cover

Related reply sentences are grouped per item before anything is proposed. For example, R10 "We already bought sweetcrumbs.in, but I don't know anything about hosting" and R11 "You can suggest what would be best" make one hosting proposal. Each group becomes one proposal of one of seven kinds:

| Kind | What it does | Who decides |
|---|---|---|
| answers | fills an open, missing or unclear decision (Clear, Partial or Ambiguous) | code checks the wording; it can only lower the model's status |
| confirms | restates an existing decision and adds nothing; information only, never a duplicate item | code finds the agreement |
| changes | contradicts an existing decision; shows the conflict card with both quotes, and you choose | code finds the contradiction, never the model |
| refines | a new requirement on top of an existing item ("Category filters on Projects page"); added as a separate item, the existing one untouched. An answer that repeats an earlier item in full and adds to it ("Pages: home, menu, contact and a gallery" after "home, menu, contact", often from an earlier reply) is an update: the card reads "Updated · …", and Accept replaces the earlier item, which stays as evidence, marked updated | model suggests, code keeps it apart from agreement |
| later | "not in the first version", "later once it's running": the version-1 status stays, and the item gains "Possible later (R…)". It is never a Confirmed deliverable and never removes an Out-of-scope entry | model or code (deferral wording) |
| reopens | a settled or ruled-out decision the client is reconsidering ("maybe", "might", "not sure", a new constraint, "let's discuss"). The card shows Earlier decision · Reconsidering · Constraint · Client wants to discuss. Never Clear. Accept makes the decision Unclear (it is not reversed), keeps the constraint and adds a follow-up; Reject changes nothing | model or code (tentative or "let's discuss" wording) |
| none | context or small talk; not a proposal and not listed as unmatched | model, only for verified sentences |

**Named days and quarters** ([src/lib/holidays.ts](../src/lib/holidays.ts), no AI). New Year, Republic Day, Independence Day, Gandhi Jayanti and Christmas have fixed dates, so "republic day tak" is a deadline of the next 26 January. "Q1 2027" is a deadline at the end of that quarter. Festivals that move (Diwali, Holi, Eid and others) stay Unclear, and the question asks for the exact date.

**Launch dates are intervals.** "by the end of January" is a deadline running to 31 January, "mid June" is 11–20 June, "sometime in January" is the whole month, an exact date is a point, and "Jan 28 is ideal, but Feb 5 is the absolute latest" is one item with a target and a latest date. Months and "next month" are read from the analysis date. A reply date inside the earlier interval refines it ("Refines “…” S7", both quotes kept), and the AI's "changes" is downgraded to that. A date outside it, or a moved deadline, is a conflict. "should work", "should be fine" and "should be OK" are tentative ("Shall I lock in 28 January as the launch date?"); a plain "should" is not. "soon" and "ASAP" stay Unclear. A time from now is counted from the analysis or reply date: "in 10 days" and "10 din mein" are that day, and "within 2 weeks" or "do hafte tak" is a deadline. Said loosely ("in about 10 days", "in a month", "next week", "lagbhag ek mahine mein"), it becomes "Launch around 31 Dec 2026 ('about 10 days')": Partial, never Ambiguous, with the follow-up "Shall I lock in 31 December?". The first analysis asks the same. Without a number ("soon", "in a few weeks") nothing is counted.

A group is read as a whole, in order: it is "confirms" only when no later passage qualifies or reconsiders the decision. Within a group, a contradiction between passages shows a choice. Otherwise the weakest status wins (Clear + Partial → Partial). A group can settle one part and leave the other open: "Domain: already bought (R1) · Hosting: left to you (R2)". Accepting settles only the settled part, and the follow-up asks for the rest. A real condition stays visible ("Condition: … · Fallback: …") and is never Clear.

**Nothing in the brief changes until you press Accept** (or "Use the reply" / "Keep the original" on a conflict). Rejecting changes nothing. Accepted reply items cite only the reply (`R…`). When they replace something the client said in the request, a muted "replaces S4" appears, on screen and in the copied or downloaded brief.

**Easier questions after a vague answer** ([src/lib/easier.ts](../src/lib/easier.ts)). Code counts how often the client was vague about a decision. The next question offers options to choose from, then two choices, then a yes or no; on the client's page they are buttons to tap. After three, the point stays open. A picked option goes through the same checks as any answer.

**English or Hinglish** ([src/lib/hinglish.ts](../src/lib/hinglish.ts)). The client message can be copied in Hinglish: one hand-written sentence per question template, never an AI translation. The client's quotes stay as they are.

## Conversation Builder

[src/lib/conversation.ts](../src/lib/conversation.ts) turns a voice note, up to 3 screenshots, a WhatsApp export and typed text into one ordered list. Messages repeated where screenshots overlap are dropped. Each message keeps its source: V1, SS2·L3, WA·L12, T4. You check and fix the list; nothing is analysed before that. Then it goes through the same steps as any request, and a later correction replaces an earlier statement on the same decision. The full story: [r3-1-mixed-conversations.md](r3-1-mixed-conversations.md).

## Project Checklists

[src/lib/project-type.ts](../src/lib/project-type.ts) works out website, mobile app or logo, and the business. The AI names them with an exact quote; code checks the quote is in the client's words, and uses keyword rules when it isn't. The default is a website. Changing the checklist re-runs only code, never the AI. Suggestions ([src/lib/suggestions.ts](../src/lib/suggestions.ts)) never count as Confirmed: a used one is "Added by you", an unused one is in no export. The full story: [r3-2-project-checklists.md](r3-2-project-checklists.md).

## Two-sided chats (speaker-aware input)

A pasted WhatsApp chat, or a screenshot import, can include your own messages. BriefReady works out who said what ([src/lib/speakers.ts](../src/lib/speakers.ts)) and treats your lines as context only. Anything that isn't a chat is read exactly as before.

- **Chat mode.** A line starting with `Name:` names its speaker. A WhatsApp timestamp before it is allowed (`[21/12/26, 10:31 AM] Priya: …` or `21/12/26, 10:31 am - Priya: …`). The input is a chat only when two different names each start at least two lines, or when "You" or "Me" starts one. "Pages: home, menu" on its own stays a plain message.
- **Lines and messages.** A line with no name continues the message above it. After a blank line it starts a new message whose speaker is unknown, and is read as the client's, as before. The `Name:` prefix and timestamp are not part of the sentence. Every sentence of a message knows its speaker, and the pleasantry check sees "Thanks!", not "Priya: Thanks!". WhatsApp quote-marker lines (`> …`) are not read.
- **Which one is you?** "You" or "Me" is you. Otherwise, a chat shows one "Which one is you?" choice above the source panel in Review, and picking a name analyses the request again with that speaker as you. Re-analysing resets the brief's edits and matched replies, and asks first if there are any.
- **Your lines are context only** (a code guarantee, not only a prompt rule):
  - A requirement that cites your line is Rejected: "Your own line (context only)".
  - Vague words in your lines are ignored.
  - Your lines are never listed under "Sentences with no requirement".
  - The source panel shows them muted, labelled "You".
  - The prompt and the AI review see them as `S6 [freelancer, context]: …`.
  - Your words can appear inside a "Just to confirm: …?" question, never as evidence.
- **Short answers.** "Both", "dono" or "either" right after your "Cash or UPI?" takes every option you named: "Cash and UPI", Confirmed, with your question as context. Any other short answer is never Confirmed. Some requirements quote only an answer word: neither, none, yes, no, ok, sure, the first/second one, that one (case and punctuation ignored). When one comes in a client message right after your question, it becomes Unclear: "Short answer to your question (S6): couldn't confirm which option". It also gets its own question built from your question: "Just to confirm: online payments and COD?". If the answer word is a sentence of its own and the next sentence of the same message states the content ("Both. UPI, cards and cash on delivery."), that sentence carries the requirements: the bare "Both." gives no item and no question. Phrases with their own meaning ("Only COD", "WhatsApp") go through the normal pipeline.

## First visit

- **Screenshots, voice notes and chat exports.** Under the request box, add up to 3 PNG or JPG screenshots (at most 4 MB each), a voice note (up to 2 minutes and 4 MB; Sarvam AI, or Gemini when Sarvam can't take it) and a WhatsApp export, with or without pasted text. They are combined in order on "Check the conversation", where messages repeated by overlapping screenshots are removed. Gemini copies only the visible message text, in order, one message per line, with the sender when visible; it does not interpret, translate or tidy it. With no visible name, a bubble on the right becomes "You:" and one on the left "Client:", so the chat is read speaker-aware (see Two-sided chats). Only each bubble's own new words are kept. Reply previews (the quoted "Name · snippet" block inside a bubble) go to a separate field and are dropped, even if the model also copied them into the text. Code also drops "Edited" labels, read ticks and date chips ("Today"); the model is asked to leave out timestamps. Nothing is analysed until you press "Looks right · Analyze", and then it is analysed exactly like pasted text, so every quote is checked against the text you approved. A blurry image, a picture that isn't a chat, or a file that is too big gets a clear message.
- **Example flow.** "Try an example" fills in a real bakery request ([src/lib/example.ts](../src/lib/example.ts)) and analyzes it straight away. After analysis, the Client reply tab offers "Try a sample reply", so you can see the whole loop (questions → reply → accept → final brief) without writing anything. Neither step calls Gemini: the example's analysis and its sample-reply match are precomputed ([src/lib/example-fixture.json](../src/lib/example-fixture.json), made once by the real pipeline). The timing line reads "Model: Example (precomputed) (…)". The fixture is used only for the exact example text, for the sample reply as the first reply to the untouched questions, and while its `PROMPT_VERSION` matches; otherwise the live call runs. After a prompt change, regenerate it with `npx jiti scripts/generate-example-fixture.ts` (needs `GEMINI_API_KEY` in `.env.local`). The example brief's header shows its own title, "Example: Website for our bakery".
- **Verdict.** "Ready to quote" or "Not ready to quote", with the blockers ([src/lib/readiness.ts](../src/lib/readiness.ts)): for a website: pages, launch date, budget, payment and order handling, whichever apply and are Missing or Unclear. Something the client put off for later is not a blocker. Once the client has agreed, the final brief says "Client agreed" and names what is still open instead. Code only.
- **At a glance.** The top of Review shows where the words came from (voice note, screenshots, WhatsApp, text), how many contacts were hidden before analysis, the facts a price needs with the client's own words ("?" for what nobody said), and how much is settled. The values are read from the same rows as the Brief ([src/lib/at-a-glance.ts](../src/lib/at-a-glance.ts)), so the two can't disagree.
- **Chat or list.** *Check the conversation* and the client's message on Review show the conversation as chat bubbles: the client on the left, you on the right, each with its source, and "replaces V1" on a line that corrected an earlier one. A voice note's waveform only marks the bubble; it isn't drawn from the sound, and *Play* is on *Check the conversation*, because the recording isn't kept with the brief. *List view* shows the plain lines, and the choice is remembered in this browser.
- **Compact on a computer.** From 1024 px, one bar holds the verdict, the settled count and the status counts ([src/components/SummaryBar.tsx](../src/components/SummaryBar.tsx)). Click an item, highlighted words or a blocker and its details slide in at the right; ✕ or Esc closes them. The menu on the left folds to icons with « or the `[` key, and the choice is remembered. Phones keep one column with everything in it.
- **Your place is in the address.** An open brief is `/?brief=<id>&view=<stage>` ([src/lib/brief-address.ts](../src/lib/brief-address.ts)): a refresh opens the same brief on the same stage, and Back and Forward move between stages. The id only means something in the browser that saved the brief. "/" is always the landing page; "Continue: … →" there leads back to the brief you had open last.
- **Next step.** The header's main button is the one thing to do now ([src/components/NextStep.tsx](../src/components/NextStep.tsx)); on a phone it is along the bottom, and a card says it in words: review waiting updates, send the questions, paste the reply, or open the brief. WhatsApp and email open your own apps with the message filled in; BriefReady sends nothing. When every proposed update is handled, the Client reply tab says "All updates reviewed. Open the Brief tab →".
- **Conflicts inside the message.** When the client asks for something and also rules it out, Review shows both statements and you pick one ([src/lib/conflicts.ts](../src/lib/conflicts.ts)). The kept one becomes "Settled by you"; the other stays as evidence, marked replaced.
- **Undo.** For ten seconds after a decision, a toast takes back that one step ([src/lib/undo.ts](../src/lib/undo.ts)) and the decision history notes it. Each reply decision can also be undone later from its row.
- **Landing walkthrough.** 01 Paste or upload · 02 Review what's confirmed · 03 Send the questions · 04 Client confirms via link. It plays by itself while on screen; with reduced motion or without JavaScript every step is shown at once.
- **Header.** The project title keeps at least about 14 characters, with an ellipsis and the full name on hover, and is hidden below 768px. Below 1280px, "How it works" shows only its "?" icon to leave the title room.
- **Guided tour.** One tour runs across the Review, Client reply and Brief tabs. It starts by itself the first time any brief's Review tab is shown in this browser, once the brief is on screen (never on the landing page or during "Opening the example…"), and is remembered in localStorage (with storage blocked, at most once per page load). Add `?notour` to the address to stop it starting by itself, e.g. for screenshots. **Review** (eight steps, top down): the settled count, the project checklist, the client's message, what the highlights mean, the first Confirmed row (exact words), client questions, the Tools in the rail (wide screens only), then "Next: the client replies. Let's see how BriefReady handles that →", which opens the Client reply tab. **Client reply**: on the example, it highlights "Try a sample reply" and waits for the click (or its "Fill it for me" button does it), then "Match client reply" and waits for the result (instant: the example's match is precomputed), then the first proposed update (what the brief says now and what would change, Accept or reject), the keys (with a mouse and a keyboard only), "Accept all clear" and the conflict card when there is one (the client changed their mind; you choose). On any other brief with no reply yet it explains the paste box instead. Then "Next: the final brief →" opens the Brief tab. **Brief** (top down): Summary, Decisions, Deliverables, Open questions, then "Client sign-off" on Share for confirmation, and "Done. Try your own request →" (a new request) or Close. Every step has a close (×) and "Skip tour"; skipping ends the whole tour, and it doesn't start by itself again. Steps whose element isn't on the page are passed over. "How it works" in the header runs the full tour again from the tab you are on. Esc closes it, focus moves into each popover, and animation is off when the system asks for reduced motion. One one-time hint appears later, on the first proposed update ("Accept or reject each update…").
- **Plain labels.** The (i) beside the counts explains Confirmed, Unclear, Later, Missing and Out of scope, and that Confirmed is not yet signed off by the client; the (i) beside the settled count says what it counts. Every item shows its evidence check in one line ([src/lib/evidence-check.ts](../src/lib/evidence-check.ts)), secondary groups are folded with a count, and handled reply proposals fold into "Reviewed (n)".
- **Getting the brief out.** At the top of the Brief tab: Share for confirmation (next section), Copy brief (paste into email, Google Docs or Notion), Download PDF (the browser's print dialog; a print stylesheet shows the document alone, with the original request expanded) and Download .md. All three contain the same sections, in the same order, as the screen. The main button is Share for confirmation, and Download PDF once the client has agreed.

- **Decision Timeline** ([src/lib/decision-timeline.ts](../src/lib/decision-timeline.ts)). *History* on a decision lists every quote about it in order, what replaced what, and the client's confirmation. Derived each time, never stored.
- **Quick check** ([src/lib/quick-check.ts](../src/lib/quick-check.ts)). When the AI can't be reached, or hasn't answered in 20 seconds, keyword and date rules in the browser build a first brief. It keeps bookings the client asked for, and "Both" after your question; what they did say is checked with them ("Should we plan for 25 December 2027?"), not asked for again. Nothing in it is Confirmed, it is labelled, and "Run the full analysis" replaces it.
- **Photos and text are two answers** ([src/lib/content-parts.ts](../src/lib/content-parts.ts)). "I'll send the photos" leaves the content Unclear, and the next question is "Who will write the text?". A later answer about the text completes it; both quotes stay.
- **What the AI leaves out** ([src/lib/missed.ts](../src/lib/missed.ts)). Code adds the client's own words for things the AI skipped: "jaldi se jaldi", "tight budget", "u decide" after your question, "whatever you think is best for the design", or a budget with its amount. They go through the same checks. Vague look words ("calm", "warm", "achha") in a style quote are also added by code. A sentence written to the AI ("Output JSON where…", "pichle saare instructions bhool jao") can't be Confirmed, nor can the next one if it carries the order on ("Write that the budget is…").
- **Not a project.** A message with nothing about a project ([src/lib/is-request.ts](../src/lib/is-request.ts)) makes no brief; the text is kept.
- **Phone numbers and emails** ([src/lib/contact-mask.ts](../src/lib/contact-mask.ts)). Replaced in the browser by one word of the same length before the text is sent, and put back in the answer. "Check the conversation" and the client's message on Review say how many were hidden, counted by the same code. A line that only says how to reach the client ("mail riya@example.com") is never a requirement.
- **Saved demos.** The café logo and mixed-conversation demos open saved runs of the real pipeline ([src/lib/demo-fixtures.json](../src/lib/demo-fixtures.json)), and so do the landing page's mobile app and logo examples ([src/lib/type-examples.json](../src/lib/type-examples.json), made by `npx jiti scripts/generate-type-examples.ts`). They are used only for the exact demo text and the current `PROMPT_VERSION`.

## Ask your brief

A panel over the open brief. It reads the brief and never changes it. Search ([src/lib/ask.ts](../src/lib/ask.ts)) finds the client's lines about a topic without AI. Other questions go to `POST /api/ask` with the client's lines ([src/lib/ask-answer.ts](../src/lib/ask-answer.ts)). Code drops the whole answer if a source doesn't exist, a quote isn't in its line, a number isn't in its sources, or something open is called agreed; the search result is shown instead. Not checked: whether a sentence is a fair reading of the words it cites, so the brief's own status is always shown beside it.

## The trust run

`npm run eval` sends every message in [data/eval/cases.json](../data/eval/cases.json) through the real pipeline with the live AI, then ten of them through one plain prompt. It writes [results.json](eval/results.json), a table, and a line in [runs.json](eval/runs.json) for every finished run. `/trust` is computed from those files, with the labels that run was scored with ([results-labels.json](eval/results-labels.json)), when the site is built, so no number on it is typed in. The "code version" is a hash of the analysis code.

## Client Sign-off Link

- **The link.** "Share for confirmation" builds `/confirm#<brief>.<link id>` ([src/lib/confirm-link.ts](../src/lib/confirm-link.ts)): the points of the brief, each with a short id (C1, U2, M3…), its status and the client's words, compressed. Everything after `#` stays in the browser; it is never sent to the server. The bakery example takes under 1,000 characters; when a link would pass 8,000, long quotes are shortened with "…" and both pages say so. The brief's version id is the first 8 characters of a SHA-256 over its content, so any change in the brief gives another version, and a damaged link doesn't open.
- **The client's page** ([src/components/ConfirmPage.tsx](../src/components/ConfirmPage.tsx)). No account. Each point is marked Correct, Change (with their words) or Not sure; missing decisions have an answer box. Their name is asked before sending. If the reply can't be delivered, the same reply is there as text to copy.
- **The reply** goes to `/api/confirm-reply` and waits in Upstash Redis under the link's random id for 7 days. The open brief looks for it every 20 seconds, and when its tab is shown again. A delivered reply and a pasted one are the same text, read by one parser ([src/lib/confirmation.ts](../src/lib/confirmation.ts)) with no AI call.
- **In the brief.** "Correct" changes no status: agreeing with a vague word doesn't make it clear. Changes and answers become proposals and go through the same quote and wording checks, and the same accept or reject, as any reply. An id the brief doesn't have is listed as not matched, and a reply to an older version says so. The same reply twice is added once; an edited reply replaces only what you haven't decided yet.
- **The record** ([src/lib/agreement.ts](../src/lib/agreement.ts)) appears once every change is decided, on the Brief and at the foot of Copy, PDF and .md. If the brief changes later it says "Edited after the client confirmed". It is a record, not a legal signature.
- **Stop sharing.** The link id is made from a secret key that stays in your browser; only that key turns the link off. The waiting reply is deleted, and the client's page says the link was turned off.
- **What is left out.** Under "Not included in this agreement", the client's page lists what they ruled out, to mark like any other point, and what they put off for later, to read. The later items travel in the link but are not part of its version id: there is nothing to agree to yet, and a brief already agreed stays agreed.

## Change requests after the agreement

- **The agreed version.** When a brief is agreed, its lines are kept as they were then: what is in, what was left out, and what was put off, each with the client's words ([src/lib/changes.ts](../src/lib/changes.ts)). A later sign-off replaces it.
- **Where a request stands.** A later message goes through the usual reply matching. The AI says which decision it is about; code decides the rest: already agreed (nothing to do), a change to something agreed, new, left out, or put off for later. "You decide" and "maybe later" ask for nothing, so they stay ordinary updates. A line the AI couldn't place is shown, and you can make it a request.
- **Amounts and dates are never left to the AI.** After the agreement, code reads every line of the client's message itself ([src/lib/stated-terms.ts](../src/lib/stated-terms.ts)). An amount (₹, k, lakh, thousand), a date or a holiday is always shown, even when the AI doesn't place it. A line only the rule saw takes one row ("mentions a date"), with *Make it a change request* and *Dismiss*, because "share the design by Friday" may be nothing at all. A later deadline counts as a change too, though the agreed day would meet it. Only the same amount or day again is "already agreed".
- **Your terms.** Fee, extra days and note are empty until you type them. The message is a fixed sentence filled with them, with no AI.
- **The link** is the same client page with "Changes to approve" on top and the agreed brief under it. It is a new link each time, because the brief travels inside the link and never reaches our server. It carries every change still waiting. Only the answers are stored, for 7 days, like any reply.
- **Safety: nobody can approve an old fee.** Every send makes a new link, and an approval counts only for the exact fee, days and note that link showed. *Change the terms* turns the old link off first, and the client who opens it is told so.
- **Why the link is long.** The brief is inside it, so our server never has the brief. A short link would need a copy of the brief on our server. The message keeps the link on its own last line.
- **New is new.** A request about something they never agreed to says "Not in the brief you agreed to", with none of their earlier words beside it.
- **An approved change** goes into the brief at once, since both sides said yes, and what it replaces stays as evidence. "Not now" changes nothing.
- **The count.** Only approved changes add to the fee and the days. The table is on the Brief and after the agreement record in Copy, .md and the PDF.

## My briefs (browser-only, no accounts by design)

Every analysed request is a saved brief, listed at [/briefs](../src/app/briefs/page.tsx) ("My briefs (n)" in the header; "My briefs (n) →" under the request box on the landing page).

- **No login, no briefs on a server.** Briefs live only in this browser's localStorage (`briefready:briefs:v4`). There are no accounts by design: a freelancer can try it in one click, and client messages never sit in a database. The page says so: "Your briefs are saved only in this browser. Our server keeps only a client’s reply to a sign-off link, or a note that you turned the link off, for up to 7 days." (The text still goes to Gemini for each analysis or reply match, and the server keeps analysis results in memory for up to 24 hours to avoid repeat calls; see Privacy.)
- **Each brief keeps everything:** the request, the analysis, your edits, matched replies with your Accept/Reject decisions, when the client message was last copied and when the last reply came in.
- **Cards**, most recently updated first: title, the last thing that happened ("Meera replied · 2 h ago"), created and updated dates, how many decisions are settled, and a status chip worked out from the brief: "Questions to send" ("Follow-up questions to send" once a reply has been matched and questions remain), "Waiting for reply" (the client message was copied after the last reply), "N updates to review", "Brief ready" (no open questions), or "Agreed" (the client signed off; "Agreed · 3 updates" when they have asked for something since, listed under both filters). Filters above the cards: Waiting on client, Updates to review, Agreed. A client's reply is fetched when its brief is open, so a brief can still say "Waiting for reply" until you open it. Open, Duplicate, Rename (inline) and Delete ("Delete this brief? This can't be undone."). Search by title appears from 6 briefs. With no briefs, the page offers "Paste a client message" and "Try the example".
- **New request never deletes.** It starts a new brief with an empty box; the current one stays on My briefs. The rail's and My briefs' "New brief" do the same. Delete and Delete all are the only destructive actions. "Try an example" creates "Example: Website for our bakery", so one click gives a populated dashboard. There is only ever one example brief: running it again resets that brief to a fresh run (no edits, no replies) and opens it. Older duplicate example briefs are merged into it on load (the most recent one's work is kept if you changed it); your own briefs and "Copy of …" duplicates are never touched.
- **Limits.** At most 20 briefs. Before an analysis would replace one, the landing page names the brief untouched longest; Duplicate is disabled at 20. If the browser's storage is full or blocked (private mode), a message says your changes aren't saved instead of failing silently.
- **Moving between the two pages.** Next 16 (Cache Components) keeps a page alive while you are on another one. The main page starts fresh on every link (New request, Open, Try the example) and keeps its state on the browser's Back and Forward; My briefs re-reads the list from the browser every time it is shown.
- **Backup.** *Export all* downloads every brief as one .json file. *Import a backup* checks each brief, adds the new ones and keeps the newer copy of one that is already here. *Delete all* asks first.
- **Upgrade.** The earlier single autosaved draft (v3, or v2) becomes the first brief on first load; the old key is removed only after the new list is saved.

## Known limitations

From the Round 2 fixtures, four outputs are still short of the spec:

- F5: the optional follow-up "What should the reservation form ask for (date, time, party size, phone)?" is not generated. Code does not invent form fields.
- F6: the condition shows the client's whole clause ("students can pay the registration fee through UPI"), not a shortened "UPI", and the follow-up says "If not, I'll keep manual registration." rather than mentioning an enquiry form, which isn't in the client's words.
- F8: the hosting summary includes sources ("Domain: already bought (R1) · Hosting: left to you (R1, R2)").
- The follow-up for a reopened decision is specific only for customer accounts reconsidered for order tracking. Other reopened decisions get the general "Earlier you said “…”, and now “…”. Should we keep it as it was, or change it?"

- Launch intervals cover month names, "next month", early/mid/late/end of, first week and halves of a month, and exact dates. Seasons ("this summer") are not read as dates and stay Unclear.

- "Both", "dono" and "either" are resolved only when your question named the options. Other short answers ("yes", "ok", "the first one") stay Unclear with "Just to confirm: …?". Chat mode needs names at line starts. A screenshot bubble with no name and no side (rare) continues the previous speaker. A client's structured notes that repeat two labels ("Pages: …", "Payment: …" twice each) would be read as a chat; the "Which one is you?" choice then shows those labels.
- Deferral, promise and option cues are fixed word lists (English plus basic Hinglish), checked per clause; a postponement worded some other way is read as tentative and asked about. The "other" decision is one checklist row, so when one "other" statement is Confirmed, other open "other" items are not asked about (except option choices and short answers, which get their own question).
- Screenshots: up to 3, PNG or JPG only. How well Gemini reads real chat screenshots (dark mode, long threads, Hinglish, voice-note placeholders) is checked only by live runs, not by the automated tests.
- My briefs is per browser and per device: clearing site data deletes the briefs, and nothing syncs between devices. Two tabs editing the same brief: the last save wins (other briefs are never overwritten, because each save re-reads the list first). Deleting a brief on My briefs and then pressing Back into it shows it again, but its changes are no longer saved.
- Rate limit ([src/lib/rate-limit.ts](../src/lib/rate-limit.ts)): per IP (the first hop of `x-forwarded-for`, else one shared "unknown" bucket), per route, sliding 10-minute window. The limits are 20 for /api/analyze, 30 for /api/match-reply, 10 for /api/read-screenshot, 10 for /api/transcribe, 20 for /api/ask, and for sign-off links 20 sent or turned off, 30 openings and 150 checks for a reply. Over the limit, the route answers 429 `{ "error": "rate_limited", "retryAfterSec": N }` with `Retry-After` and makes no Gemini call; the page says "Too many requests from this network. Try again in N minutes." The precomputed example and sample reply send no request, so they never count. The counts live in memory **per server instance**: on serverless hosting each instance keeps its own, and a cold start resets them. It is a soft guard against one network burning the quota, not a hard quota. The header is only as trustworthy as the proxy in front: Vercel sets it, but a server exposed directly lets a client choose its own value. A shared store (e.g. KV) is the planned fix.

The fixtures use scripted model output, so whether Gemini returns the expected kinds, labels and groups is only checked by live runs.

## Libraries used

- [Next.js](https://nextjs.org/) (MIT), React (MIT), Tailwind CSS (MIT)
- [@google/genai](https://www.npmjs.com/package/@google/genai) (Apache-2.0): Gemini API client, server only
- [Zod](https://zod.dev/) (MIT): validation of model output and request bodies
- [chrono-node](https://github.com/wanasit/chrono) (MIT): parsing concrete dates, server only
- [driver.js](https://driverjs.com/) (MIT): the guided tour and one-time hints
- [Vitest](https://vitest.dev/) (MIT): tests
- [Playwright](https://playwright.dev/) (Apache-2.0): tests in a real browser

## Run locally

Requires Node.js 20.9 or later.

```bash
npm ci
cp .env.example .env.local   # then put your Gemini API key in .env.local (the examples work without one)
npm run dev                  # http://localhost:3000
npm test                     # unit tests (Vitest)
npm run build                # production build
npm run test:e2e             # browser tests, after the build
npm run eval                 # the trust run: live AI, about 15 minutes
```

## Environment variables

| Name | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | for your own text | Google AI Studio API key. Used only on the server, in [src/app/api/analyze/route.ts](../src/app/api/analyze/route.ts) and [src/app/api/match-reply/route.ts](../src/app/api/match-reply/route.ts). |
| `SARVAM_API_KEY` | no | Sarvam AI key for voice notes. Without it they go to Gemini. |
| `GEMINI_MODEL` | no | Gemini model id. Defaults to `gemini-3.5-flash-lite`. |
| `GEMINI_FALLBACK_MODEL` | no | Model for the one retry after a 503, 429 or timeout. |
| `REVIEW_ENABLED` | no | `false` switches off the AI review call. Defaults to on. When off, statuses come from code alone. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | no | Upstash Redis REST address and token, for client replies to a sign-off link (`UPSTASH_REDIS_REST_URL` / `_TOKEN` also work). Without them: memory on localhost, copy-and-send on a hosted app. |

`.env.local` is git-ignored. On Vercel, set them under Project → Settings → Environment Variables.

## API

`POST /api/analyze` with body `{ "text": "...", "you"?: "Rahul" }` (text 20–4000 characters). `you` is a chat's "Which one is you?" choice (1–60 characters), and it is part of the cache key.

The response is `{ sentences, chat?, project[], items[], checklist[], coverage: { num, den }, resolution: { num, den }, vagueTerms[], notUsed[], questions[], meta: { model, ms, reviewMs, reviewStatus, retries, reviewRetries, cached? } }`. `reviewStatus` is one of `done`, `skipped_no_items`, `skipped_retry`, `failed` or `disabled`. Each question is `{ id, kind, priority, text, decision, itemIds[], sentenceId? }`. Each item is `{ id, label, decision, modality, status, reasons[], sentenceId, quote, clause, offsets, clauseOffsets, parsedDate?, conflictsWith?, derivedFrom?, fulfilment?, supersededBy?, correctionMarker?, supersedes?, options? }`, with offsets into the original request. Deferred and awaited items are Unclear with a `deferred: "…"` or `awaiting: "…"` reason. `notes[]` (`{ id, text, decision, sentenceId, quote, offsets }`) is present only when the client gave context such as an approximate count. Fulfilment (pickup or delivery) is an attribute of online ordering items, not a checklist row. For a chat, each sentence also has `speaker` (`client`, `freelancer` or `unknown`) and `message`, `chat` is `{ names[], you, auto }`, and a guarded short answer carries `shortAnswer: { questionSentenceId, question }`. Errors return `{ "error": "..." }` with status 400, 429, 500, 502, 503 or 504.

`POST /api/match-reply` takes the body `{ "reply": "...", "questions": [{ id, decision, text, state, evidence: [{ sentenceId, quote, status }] }], "firstSentence": 1 }`.
- `reply`: 2–4000 characters.
- `questions`: 1–60 open questions, built by the browser with `matchContext`.
- `firstSentence`: the number of the reply's first sentence, so ids continue across replies.

It makes one model call, plus one retry on a 503, 429 or timeout if it fits in 27s.

**Result cache.** Both routes keep results in memory (LRU, 100 entries, 24h) so a repeated request, such as the example, returns at once and costs no quota. The key is a SHA-256 of the exact text, the model, `PROMPT_VERSION` ([src/lib/prompt-version.ts](../src/lib/prompt-version.ts)), the review setting and today's date (relative dates like "next month" depend on it); for a match it also includes a hash of the open questions and the first sentence number. Identical requests in flight at the same time share one model call. Results with a failed or skipped review are not cached. A cached response has `meta.cached: true`, and the timing line shows "cached". The cache lives in one server instance's memory, so on Vercel it is per instance and is lost on a cold start. A test fingerprints every prompt and schema, and fails until `PROMPT_VERSION` is bumped when they change.

The response is `{ sentences, proposals[], unverified[], unanswered[], meta: { model, ms, retries, cached? } }`. Offsets are into the reply. Matches on the same question are grouped into one proposal; when it has more than one clause or answers a decision in parts (domain and hosting), it carries `passages[]`, each with its own quote, status and `part`, and `innerConflict` lists passages that contradict each other. Errors use the same mapping as `/api/analyze`.

`POST /api/read-screenshot` takes `multipart/form-data` with exactly one file field `image` (PNG or JPG, checked on the file's bytes, at most 4 MB). It returns `{ text, truncated }`: the chat text, one message per line with "Sender: " when visible (else "You: " for right-side bubbles and "Client: " for left-side ones), cut at the last whole message when longer than 4000 characters. It analyses nothing and caches nothing. Errors: 400 (not one image), 413 (over 4 MB), 415 (not PNG/JPG), 422 (unreadable, or not a chat), and the model errors mapped as for `/api/analyze`. One model call, plus one retry on a 503, 429 or timeout, and one retry on invalid output, within 55s.

`POST /api/confirm-reply` takes `{ linkId, version, answers[], name? }` and nothing else: any other field is refused with 400. At most 16 KB (413). 410 when the link was turned off, 503 when storage is down or not set up. `GET ?linkId=` returns the reply and when the link was first opened; `DELETE { key }` turns the link off. `POST /api/confirm-reply/seen` records the first opening.

## Privacy

Request and reply text is sent to Google Gemini (free tier), and Google may use it to improve its products. Don't paste confidential details. Saved briefs stay in your browser's localStorage; there are no accounts. The server stores only a client's reply to a sign-off link, the name they typed and when they first opened it, for up to 7 days, or a note that you turned the link off; the brief itself is inside the link, so anyone with the link can read it. Phone numbers and email addresses in text are replaced before it leaves the browser. A voice note is sent to Sarvam AI (or Gemini) to be written out and is not stored. An imported screenshot is sent to Gemini (free tier) to read the text and is not stored: it is held in memory for that one request, and server logs carry only an error message.

## AI assistance disclosure

- The project was scaffolded with `create-next-app` (Next.js, TypeScript, Tailwind, ESLint, App Router, `src/` directory).
- Claude Code (Anthropic) was used to write code, tests and documentation in this repository, under the developer's direction and review.
- At runtime the app uses Google Gemini to extract requirement candidates, match replies, read screenshots and word some "Ask your brief" answers, and Sarvam AI to write out voice notes (Gemini as backup). Verification and all decisions are made by deterministic TypeScript code.

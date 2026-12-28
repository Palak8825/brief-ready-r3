# Round 3 · 2: Project Checklists

> BriefReady detects whether the request is for a website, mobile app or logo and uses the matching checklist, which you can change. For bakery, salon and clinic websites, it also suggests commonly missed decisions, always marked as suggestions, never as the client's words.

## What it does

A logo doesn't need a payment page, and an app needs a store account. BriefReady works out what the client wants made and checks the message against that job's list. What the client never mentioned shows as Missing, with a question to send.

**Try it (no AI call):** For judges → 2 → *Open Meera's brief*, then *Compare with a café logo*.

## How it works

1. **Detection** ([project-type.ts](../src/lib/project-type.ts)). The AI names the type and the business with an exact quote. Code checks the quote is in the client's words; if it isn't, keyword rules decide. With no match, it is a website.
2. **The lists** ([checklist.ts](../src/lib/checklist.ts)). Budget, final approval, the deadline and what counts as finished are on all three.
   - Website: pages, style, content, hosting, plus payment and ordering when they matter.
   - Mobile app: platforms, accounts, screens, admin, offline use, notifications, store account, content.
   - Logo: versions, colours, lettering, style, file formats, where it is used, rights, rounds of changes.
3. **Changing it.** *change* beside "Checklist: Logo" at the top of Review switches the list. Only code runs again: the client's words stay the same and no AI is called.
4. **Suggestions.** The Suggestions tab lists decisions clients often forget, and a look to propose. One you use is labelled "Added by you" everywhere. One you don't use never reaches the brief.

## Tests

- [r3-2-project-checklists.test.ts](../src/lib/r3-2-project-checklists.test.ts): detection, a made-up quote refused, each list, switching, suggestions, "u decide".
- [journeys.spec.ts](../e2e/journeys.spec.ts): switching the list in a real browser makes no AI call.
- Live runs: [r3-testing.md](r3-testing.md#2--project-checklists).

## Limits

- Three project types. Any other job gets the website list.
- One type per request: "a logo and a website" gets one list.
- Suggestions for the business cover websites only: the promised bakery, salon and clinic, and six added later (gym, restaurant or café, coaching class, boutique, photographer, real estate), which are recognised by keywords, not by the AI.
- Budget and final approval are recognised from fixed phrases.

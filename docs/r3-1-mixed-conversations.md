# Round 3 · 1: Conversation Builder

> Combine Hinglish or English voice notes and up to 3 chat screenshots into one ordered conversation. Later corrections replace earlier requests, and every item links to its source line. You can check and fix the text before analysis.

## What it does

A client rarely says everything in one message. Add a voice note, up to three screenshots, a WhatsApp chat export and typed text together. BriefReady puts them in one ordered conversation, you check the words, and it writes one brief from all of it.

**Try it (no AI call):** For judges → 1 → *Open Meera's conversation*. The voice note asks for online payments; a later screenshot says "let's start with COD, online payments later". The brief ends with cash on delivery Settled, online payments under Later, and the voice note's request struck through.

## How it works

1. **Reading.** Sarvam AI writes out the voice note in Latin script, with Gemini as backup. Gemini reads each screenshot's bubbles and who sent them. A WhatsApp export is read by code in your browser.
2. **Putting it in order** ([conversation.ts](../src/lib/conversation.ts)). Messages repeated where screenshots overlap are dropped. Each message gets a source: V1 (voice note), SS2·L3 (screenshot 2, line 3), WA·L12 (export), T4 (typed).
3. **Your check.** Play the voice note, fix words, change who said a line, move or delete it. Nothing is analysed before you press *Looks right · Analyze*.
4. **The brief.** The AI proposes, and code checks every quote against the client's lines. Your own lines are context, never evidence.
5. **Corrections.** After "actually", "instead", "no wait" or "abhi ke liye", a later line replaces an earlier one on the same decision. "For now X, Y later" gives X settled and Y later.

## Tests

- [r3-1-mixed-conversations.test.ts](../src/lib/r3-1-mixed-conversations.test.ts): order, repeats, sources, corrections, transcription and its backup, WhatsApp exports.
- [journeys.spec.ts](../e2e/journeys.spec.ts): the mixed demo in a real browser, on desktop and phone.
- Live run with timings: [r3-testing.md](r3-testing.md#1--conversation-builder).

## Limits

- One voice note of up to 2 minutes, 4 MB. Three screenshots, PNG or JPG.
- A very short repeated message ("Ok") at the top of a screenshot can be dropped by mistake. *Show* lists what was removed.
- WhatsApp export: one chat at a time, and the photos and voice notes inside it are not read. It was tested on files written to match WhatsApp's formats, not on one from a real phone.
- In a group chat you name one client; everyone else is context.
- The demo voice note and screenshots are made up.

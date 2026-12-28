# Round 3 · 3: Client Sign-off Link

> The client opens a link, sees each item beside their own words, marks it correct or to be changed, and sends one reply back. You accept or reject each change. No account needed.

## What it does

A brief only helps if the client agrees with it. *Share for confirmation* makes a link. The client marks each point Correct, Change or Not sure, types a name and sends one reply. It appears in your open brief by itself, and nothing changes until you accept it. The brief then has a dated record of what was agreed.

**Try it (no AI call):** For judges → 3. On the client's phone, change Launch date and send; accept it in the brief beside it. On a small screen, two buttons open each side.

## How it works

1. **The link** ([confirm-link.ts](../src/lib/confirm-link.ts)). The brief is compressed into the part after `#`, which browsers don't send to a server. It has a short version id, so a reply to an older version says so.
2. **The reply** ([confirm-reply.ts](../src/lib/confirm-reply.ts)). Only the client's marks, words and name go to the server, for up to 7 days. Anything else is refused.
3. **Reading it.** Code reads the reply, with no AI call. A change goes through the same checks as any client message, then waits for you.
4. **After "Not sure"** ([easier.ts](../src/lib/easier.ts)). The next link asks an easier question with answers to tap.
5. **The record** ([agreement.ts](../src/lib/agreement.ts)). Once you have decided every change, the screen, PDF, copy and .md file say who confirmed which version, when, and how many points were agreed or changed. A later edit is noted.
6. **Ending it.** Links stop after 7 days. *Stop sharing* ends one at once and deletes a waiting reply.

If the reply can't be delivered, the client copies it as text and you paste it into Client reply.

## Tests

- [r3-3-confirmation-link.test.ts](../src/lib/r3-3-confirmation-link.test.ts): the link, damaged and old links, the client's page, sending, arriving, turning off, the record.
- [journeys.spec.ts](../e2e/journeys.spec.ts): the whole path, with the client in a separate browser.
- Case by case: [r3-testing.md](r3-testing.md#3--client-sign-off-link).

## Limits

- Anyone with the link can read the brief, because the brief is inside it. Turning a link off closes our page, not a copy of the link's content.
- It is not a legal signature: nobody checks who typed the name.
- The client's page takes text only.
- The reply arrives only in the browser that made the link. One not collected in 7 days is gone.
- A hosted app needs Upstash Redis for replies to arrive by themselves. [Tested on the deployed site](r3-testing.md#the-deployed-site).

import { buildBriefDoc, EMPTY_EDITS } from "./brief-doc";
import { agreementOf, currentSnapshot, makePayload, parseConfirmationReply, readConfirmationReply, type ConfirmationState } from "./confirmation";
import { stampReply } from "./agreement";
import { MEERA, sampleClientReply } from "./judge-demo";
import { addMatchResult, applyReplyAction, clearToAccept, EMPTY_REPLIES, matchContext, timed, withReplies, type MatchQuestion, type ReplyState } from "./reply";
import type { AnalyzeResponse } from "./types";

/**
 * Chapter 4's start: Meera's brief as chapter 3 leaves it, agreed. Built by the
 * same code as a real reply from the link, never typed in. No AI call.
 */

export interface AgreedDemo {
  replies: ReplyState;
  confirmation: ConfirmationState;
}

export function agreedMeera(analysis: AnalyzeResponse, title: string, at: string): AgreedDemo {
  const snap = (replies: ReplyState) => {
    const effective = withReplies(analysis, replies);
    const doc = buildBriefDoc(effective, EMPTY_EDITS);
    return { effective, doc, ...currentSnapshot({ title, analysis: effective, doc, edits: EMPTY_EDITS, replies }) };
  };
  const now = snap(EMPTY_REPLIES);
  const version = makePayload(title, now.items).h;
  const reply = sampleClientReply({ h: version, items: now.refs }, MEERA);
  const shares = [{ version, sentAt: at, refs: now.refs, receivedAt: at }];
  const read = readConfirmationReply(parseConfirmationReply(reply)!, { reply, effective: now.effective, shares, currentVersion: version, currentRefs: now.refs, firstSentence: 1 });
  let replies = timed(EMPTY_REPLIES, addMatchResult(EMPTY_REPLIES, now.effective, reply, read.result, { version, mismatch: false, notMatched: [], other: [], receivedAt: at }), at);
  replies = clearToAccept(replies, analysis).length ? applyReplyAction(replies, analysis, { type: "acceptClear" }) : replies;
  for (const p of replies.proposals.filter((x) => x.state === "pending")) {
    for (const type of ["useReply", "accept"] as const) replies = applyReplyAction(replies, analysis, { type, id: p.id });
  }
  const state: ConfirmationState = { shares, replies: [{ ...read.record, receivedAt: at, round: 1, viaLink: true, seen: true }] };
  return { replies, confirmation: stampReply(state, replies, snap(replies).version) };
}

/** The questions Meera's later message is read against. */
export function laterQuestions(analysis: AnalyzeResponse, demo: AgreedDemo): MatchQuestion[] {
  const effective = withReplies(analysis, demo.replies);
  const shown = new Map(buildBriefDoc(effective, EMPTY_EDITS).questions.map((q) => [q.id, q.text]));
  return matchContext(effective, (id) => shown.get(id));
}

export const isAgreed = (d: AgreedDemo) => agreementOf(d.confirmation, d.replies).stage === "Agreed";

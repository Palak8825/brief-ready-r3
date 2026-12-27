"use client";

import { use, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { browser } from "react-dom";
import { useSearchParams } from "next/navigation";
import { AppHeader, viewTitle, type View } from "@/components/AppHeader";
import { AskBrief } from "@/components/AskBrief";
import { BriefScreen } from "@/components/BriefScreen";
import { ExampleBanner } from "@/components/ExampleBanner";
import { InputScreen } from "@/components/InputScreen";
import { QuickCheckNote } from "@/components/QuickCheckNote";
import { hideTourStep, showHint, showTourStep } from "@/components/tour";
import { ReplyScreen } from "@/components/ReplyScreen";
import { ReviewScreen } from "@/components/ReviewScreen";
import { showProposalCard } from "@/components/ClientMessage";
import { PrecomputedNote } from "@/components/ui";
import { UndoToast } from "@/components/UndoToast";
import { createAutoTourGate, HINT_TEXT, NOTOUR_PARAM, recordTourEnd, takeHint, tourSelector, type Hint } from "@/lib/tour";
import {
  advanceTour,
  guidedSteps,
  startIndexFor,
  type ReplyTourCommand,
  type TourEffect,
  type TourEvent,
  type TourState,
} from "@/lib/guided-tour";
import { applyEdit, buildBriefDoc, EMPTY_EDITS, type BriefEdits, type EditAction } from "@/lib/brief-doc";
import { browserStorage } from "@/lib/draft";
import { briefIdFor, capVictim, createBrief, defaultTitle, headerTitle, renameBrief, openingState, startNewRequest, readStore, SAVE_ERROR, updateBrief, updateStore, type SaveResult } from "@/lib/briefs";
import { EXAMPLE_REQUEST, isExampleRequest, SAMPLE_REPLY } from "@/lib/example";
import { conversationText, labelSentences, type ConversationMessage } from "@/lib/conversation";
import { dismissExampleBanner, showExampleBanner, startExample } from "@/lib/example-intro";
import {
  addMatchResult,
  applyReplyAction,
  EMPTY_REPLIES,
  tourConflictAction,
  matchContext,
  withReplies,
  type ReplyAction,
  type ReplyState,
} from "@/lib/reply";
import type { AnalyzeResponse } from "@/lib/types";
import { analyzeText, ApiError, matchText } from "@/lib/api-client";
import { askBook } from "@/lib/ask";
import { decisionRows } from "@/lib/brief-document";
import { plainError } from "@/lib/errors";
import { QUICK_CHECK_AFTER_MS } from "@/lib/quick-notice";
import { choicesMade, withChosen } from "@/lib/conflicts";
import { sourceLabel } from "@/lib/conversation";
import { decisionName } from "@/lib/copy";
import { useScreenTitle } from "@/lib/screen-title";
import { takeBack, undoLabel, type UndoStep } from "@/lib/undo";
import { buildDecisionHistory, type HistoryBrief } from "@/lib/decision-history";

const later = (ms: number) => new Promise<"slow">((resolve) => setTimeout(() => resolve("slow"), ms));

/**
 * The full analysis, or (the AI is down, or silent for 20 seconds) the quick
 * check: keyword and date rules in this browser, clearly labelled. When the
 * rules recognise nothing, the plain error is said instead.
 */
async function analyzeOrQuick(input: string): Promise<AnalyzeResponse> {
  // Loaded beside the call, so it is here even if the connection goes.
  const rules = import("@/lib/quick-check").catch(() => null);
  const live = analyzeText(input);
  try {
    const first = await Promise.race([live, later(QUICK_CHECK_AFTER_MS)]);
    if (first !== "slow") return first;
    live.catch(() => {});
    return (await rules)?.quickCheck(input) ?? (await live);
  } catch (e) {
    const quick = e instanceof ApiError && e.aiDown ? (await rules)?.quickCheck(input) : null;
    if (quick) return quick;
    throw e;
  }
}

const timesOf = (b: HistoryBrief): HistoryBrief => ({
  createdAt: b.createdAt,
  ...(b.messageCopiedAt && { messageCopiedAt: b.messageCopiedAt }),
  ...(b.lastReplyAt && { lastReplyAt: b.lastReplyAt }),
});

/** One per page load: with storage blocked, the guided tour still auto-starts at most once per load. */
const autoTour = createAutoTourGate();

/** Renders only in the browser: it restores the draft from localStorage on first render. */
export default function BriefApp() {
  use(browser("The draft is restored from localStorage."));

  // From My briefs: /?brief=<id> opens a brief, /?new starts a new request, /?example runs the example.
  const params = useSearchParams();
  // The saved briefs (v4; a v3 draft is migrated on first read). The open brief is restored.
  // A fresh navigation remounts this component (keyed on bfcacheId in FreshBriefApp), so this runs each time.
  const [store] = useState(() => readStore(browserStorage()));
  const [opening] = useState(() => openingState(store, params));
  const { intent, brief: initial } = opening;
  const fromLink = Boolean(intent.open || intent.fresh);
  const [currentId, setCurrentId] = useState<string | null>(initial?.id ?? null);
  // The open brief's stored title (the header shows it for the example brief).
  const [briefTitle, setBriefTitle] = useState<string | null>(initial?.title ?? null);
  const [text, setText] = useState(opening.text);
  const [result, setResult] = useState<AnalyzeResponse | null>(initial?.analysis ?? null);
  const [edits, setEdits] = useState<BriefEdits>(initial?.edits ?? EMPTY_EDITS);
  const [replies, setReplies] = useState<ReplyState>(initial?.replies ?? EMPTY_REPLIES);
  const [restored, setRestored] = useState(opening.restored);
  const [briefCount, setBriefCount] = useState(store.briefs.length);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [atCap, setAtCap] = useState(() => capVictim(store));

  // The open brief's saved timestamps, for the Decision history (read from the store, never written from here).
  const [times, setTimes] = useState<HistoryBrief | null>(initial ? timesOf(initial) : null);

  /** Every write goes through the latest saved list; a failure shows a clear message instead of failing silently. */
  function persist(change: Parameters<typeof updateStore>[1]): SaveResult {
    const { store: next, result: saved } = updateStore(browserStorage(), change);
    const open = next.briefs.find((b) => b.id === next.currentId);
    setTimes(open ? timesOf(open) : null);
    setSaveError(saved.ok ? null : SAVE_ERROR[saved.reason]);
    setAtCap(capVictim(next));
    setBriefCount(next.briefs.length);
    return saved;
  }
  const [loading, setLoading] = useState(false);
  // "Try an example": the example text shows in the box briefly before its brief opens.
  const [openingExample, setOpeningExample] = useState(false);
  // Example brief only: the intro banner, until dismissed (remembered per brief).
  const [bannerDismissed, setBannerDismissed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("review");
  const [replyOpen, setReplyOpen] = useState(false);

  // One guided tour across the tabs: Review → Client reply → Brief. It starts by itself once per browser,
  // the first time a brief's Review tab is on screen; "How it works" runs it again from the current tab.
  // ?notour (screenshots) stops it starting by itself. Skipping on any step ends the whole tour.
  const [notour] = useState(() => params.has(NOTOUR_PARAM));
  const [tour, setTourState] = useState<TourState | null>(null);
  // driver.js buttons call back long after their render: they read the tour from here.
  const tourRef = useRef<TourState | null>(null);
  // The tour's "Fill it for me" / "Match it for me", passed to the reply box.
  const [replyCommand, setReplyCommand] = useState<ReplyTourCommand | null>(null);

  function setTour(next: TourState | null) {
    tourRef.current = next;
    setTourState(next);
  }

  function beginTour(auto: boolean) {
    if (!result) return;
    const confirmed = withReplies(result, replies).items.find((i) => i.status === "Confirmed" && i.offsets);
    const example = isExampleRequest(text);
    const steps = guidedSteps({
      sampleAvailable: example,
      hasReply: replies.texts.length > 0,
      isExample: example,
      confirmedSentenceId: confirmed?.sentenceId,
    });
    setTour({ steps, index: auto ? 0 : startIndexFor(steps, view), auto });
  }

  /** "How it works": the full tour, from the tab on screen. */
  function requestTour() {
    hideTourStep();
    beginTour(false);
  }

  function runTourEffect(effect: TourEffect, auto: boolean) {
    switch (effect.type) {
      case "switchTab":
        setView(effect.to);
        return;
      case "fillSample":
      case "match": {
        const kind = effect.type === "fillSample" ? "fill" : "match";
        setReplyCommand((prev) => ({ kind, n: (prev?.n ?? 0) + 1 }));
        return;
      }
      case "acceptClear":
        replyAction({ type: "acceptClear" });
        return;
      case "useReply": {
        const action = effective && tourConflictAction(replies, effective);
        if (action) replyAction(action);
        return;
      }
      case "navigate":
        window.location.assign(effect.href);
        return;
      case "ended":
        hideTourStep();
        // A skip at any step (auto or replay) turns off every automatic overlay; see recordTourEnd.
        recordTourEnd(browserStorage(), { auto, completed: effect.completed });
        return;
    }
  }

  function sendTourEvent(event: TourEvent) {
    const current = tourRef.current;
    if (!current) return;
    const { state, effects } = advanceTour(current, event);
    if (state !== current) setTour(state);
    for (const effect of effects) runTourEffect(effect, current.auto);
  }
  // Effects (and the driver.js buttons they create) see the latest tour, text and replies through these.
  const onTourEvent = useEffectEvent((event: TourEvent) => sendTourEvent(event));
  const autoStartTour = useEffectEvent(() => beginTour(true));

  // The first time any brief's Review tab is shown in this browser, once the brief is on screen
  // (never during "Opening the example…": that is the landing page). Remembered before it runs.
  useEffect(() => {
    if (view !== "review" || !result || loading || tourRef.current) return;
    if (!autoTour.shouldStart(browserStorage(), { notour })) return;
    autoTour.started(browserStorage());
    // Starting the tour is this effect's outcome: the first step shows after the next render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    autoStartTour();
  }, [view, result, loading, notour]);

  // Shows the current step once its tab has rendered (two frames). A step whose element is missing is passed over.
  const shownTour = useRef<TourState | null>(null);
  useEffect(() => {
    if (!tour || shownTour.current === tour) return;
    const step = tour.steps[tour.index];
    if (step.tab !== view) {
      // The tour moved to another tab's steps (a step there was skipped): open that tab first.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setView(step.tab);
      return;
    }
    let cancelled = false;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        if (cancelled) return;
        shownTour.current = tour;
        const action = step.action;
        const shown = showTourStep(step, {
          primary: action.kind === "next" ? "Next" : action.label,
          onPrimary: () => onTourEvent({ type: "primary" }),
          secondary: action.kind === "finish" ? action.closeLabel : undefined,
          onClose: () => onTourEvent({ type: "close" }),
        });
        if (!shown) onTourEvent({ type: "missing" });
      });
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [tour, view]);

  // A reply was matched (by the visitor, or by "Match it for me"): the waiting step moves on.
  const replyCount = useRef(replies.texts.length);
  useEffect(() => {
    const before = replyCount.current;
    replyCount.current = replies.texts.length;
    if (replies.texts.length > before) onTourEvent({ type: "matched" });
  }, [replies.texts.length]);

  // Leaving the page (another brief, My briefs): no popover is left behind.
  useEffect(() => () => hideTourStep(), []);

  /** A one-time hint, only once its element is on the page. */
  function hintOnce(hint: Hint) {
    const { anchor, title, text: hintText } = HINT_TEXT[hint];
    if (!document.querySelector(tourSelector(anchor))) return;
    if (takeHint(browserStorage(), hint)) showHint(anchor, title, hintText);
  }

  // After the first reply match: point at the first Accept button.
  useEffect(() => {
    if (replies.texts.length > 0 && view === "reply" && !tour) hintOnce("accept");
  }, [replies.texts.length, view, tour]);

  // Autosave the open brief (or the request being written): localStorage is the external system being synchronised.
  // persist() records the write's outcome (saved, full, blocked) in state: the external system reporting back.
  // React bails out when the outcome is unchanged, so this does not cascade.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (currentId && result) persist((s) => ({ ...updateBrief(s, currentId, { request: text, analysis: result, edits, replies }), currentId }));
    else persist((s) => ({ ...s, currentId: null, pendingRequest: text }));
  }, [currentId, text, result, edits, replies]);

  // The analysis plus accepted reply answers: what both screens and the brief show.
  // Your pick between two statements in the message comes first: replies are read against it.
  const base = useMemo(() => (result ? withChosen(result, edits) : null), [result, edits]);
  const effective = useMemo(() => (base ? withReplies(base, replies) : null), [base, replies]);
  const doc = useMemo(() => (effective ? buildBriefDoc(effective, edits) : null), [effective, edits]);

  // What "Ask your brief" reads: the client's lines and what the brief says, the same as on the Brief tab. Made when it is opened.
  const readBook = useCallback(
    () => askBook({ analysis: effective!, decisions: decisionRows(effective!, edits), replies, questions: doc!.questions, createdAt: times?.createdAt, lastReplyAt: times?.lastReplyAt }),
    [effective, doc, edits, replies, times],
  );

  // A second click before React re-renders the disabled button must not send a second request.
  const analyzing = useRef(false);

  // The link's intent is read once; the address bar goes back to "/" and "Try the example" runs.
  const intentHandled = useRef(false);
  useEffect(() => {
    if (intentHandled.current || !fromLink) return;
    intentHandled.current = true;
    window.history.replaceState(null, "", "/");
    if (intent.example) runExample();
  });

  /** "Check the conversation": the checked list as one chat; each sentence keeps where it came from (V1, SS2·L3, T4). */
  async function analyzeConversation(messages: ConversationMessage[]) {
    const { text: chat, spans } = conversationText(messages);
    await analyze(chat, spans);
  }

  /** `input`: the example passes its text, because the state isn't updated until the next render. `spans`: a mixed conversation's sources. */
  async function analyze(input: string = text, spans?: ReturnType<typeof conversationText>["spans"]) {
    if (analyzing.current) return;
    analyzing.current = true;
    setLoading(true);
    setError(null);
    try {
      // The example never calls Gemini: its committed precomputed analysis is used (live call if stale).
      const raw = await analyzeOrQuick(input);
      const analysis = spans ? { ...raw, sentences: labelSentences(raw.sentences, spans) } : raw;
      // The box keeps what was typed until the conversation's brief opens: a failed try can be checked and sent again.
      if (spans) setText(input);
      // Each analysis is a new saved brief, and the open one.
      // The example always reuses its one brief (reset to a fresh run); any other request gets a new one.
      const id = briefIdFor(input);
      persist((s) => createBrief(s, { request: input, analysis }, new Date(), id).store);
      setCurrentId(id);
      setBriefTitle(defaultTitle(input, analysis));
      setResult(analysis);
      setEdits(EMPTY_EDITS);
      setReplies(EMPTY_REPLIES);
      setReplyOpen(false);
      setRestored(false);
      setView("review");
      setUndo(null);
    } catch (e) {
      setError(plainError(e));
    } finally {
      analyzing.current = false;
      setLoading(false);
    }
  }

  // The quick check on screen: "Run the full analysis" replaces it in place.
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  async function retryFull() {
    if (!result || retrying) return;
    const hasWork = JSON.stringify(edits) !== JSON.stringify(EMPTY_EDITS) || replies.texts.length > 0;
    if (hasWork && !window.confirm("The full analysis replaces this quick check, with your edits on it. Continue?")) return;
    setRetrying(true);
    setRetryError(null);
    try {
      const analysis = keepSources(await analyzeText(text));
      if (currentId && briefTitle === defaultTitle(text, result)) renameOpenBrief(defaultTitle(text, analysis));
      setResult(analysis);
      setEdits(EMPTY_EDITS);
      setReplies(EMPTY_REPLIES);
      setUndo(null);
    } catch (e) {
      setRetryError(plainError(e));
    } finally {
      setRetrying(false);
    }
  }

  /** The same text analysed again: a mixed conversation keeps its V1 / SS2·L3 labels. */
  function keepSources(raw: AnalyzeResponse): AnalyzeResponse {
    const sourceAt = new Map(result?.sentences.map((s) => [s.start, s.source]));
    return { ...raw, sentences: raw.sentences.map((s) => (sourceAt.get(s.start) ? { ...s, source: sourceAt.get(s.start) } : s)) };
  }

  /** "Try an example": the example text fills the box (visible), "Opening the example…", then its precomputed brief. */
  function runExample() {
    if (openingExample || analyzing.current) return;
    void startExample(EXAMPLE_REQUEST, { setText, setOpening: setOpeningExample, analyze });
  }

  // "Accepted · Undo": the edits and replies as they were before the last decision.
  const [undo, setUndo] = useState<(UndoStep & { n: number }) | null>(null);
  const undoCount = useRef(0);
  function offerUndo(label: string | null, about?: string) {
    setUndo(label ? { label, ...(about && { about }), edits, replies, n: ++undoCount.current } : null);
  }
  function undoLast() {
    if (!undo) return;
    const back = takeBack(undo, new Date().toISOString());
    setEdits(back.edits);
    setReplies(back.replies);
    setUndo(null);
  }

  function dispatch(action: EditAction) {
    if (!effective) return;
    const item = "id" in action ? effective.items.find((i) => i.id === action.id) : undefined;
    offerUndo(undoLabel(action), item && decisionName(item.decision, item.label));
    setEdits((prev) => applyEdit(prev, buildBriefDoc(effective, prev), action));
  }

  /**
   * A chat's "Which one is you?": analyse the same request again with that
   * speaker's lines as context only. The brief keeps its id and title; its
   * edits and matched replies belong to the old reading, so they are reset
   * (after a confirm, when there are any). A failure throws to the selector.
   */
  async function chooseYou(name: string) {
    const hasWork = JSON.stringify(edits) !== JSON.stringify(EMPTY_EDITS) || replies.texts.length > 0;
    if (hasWork && !window.confirm("Analysing again resets your edits and matched replies on this brief. Continue?")) return;
    setResult(keepSources(await analyzeText(text, fetch, name)));
    setEdits(EMPTY_EDITS);
    setReplies(EMPTY_REPLIES);
    setUndo(null);
  }

  async function matchClientReply(reply: string) {
    if (!result || !effective || !doc) return;
    const shown = new Map(doc.questions.map((q) => [q.id, q.text]));
    const questions = matchContext(effective, (id) => shown.get(id));
    if (questions.length === 0) throw new Error("There are no open questions to match this reply against.");
    const matched = await matchText(reply, questions, replies.sentences.length + 1);
    setUndo(null);
    setReplies((prev) => addMatchResult(prev, effective, reply, matched));
  }

  function replyAction(action: ReplyAction) {
    if (!base) return;
    const next = applyReplyAction(replies, base, action);
    const changed = next !== replies;
    if (changed) {
      const p = "id" in action ? replies.proposals.find((x) => x.id === action.id) : undefined;
      const accepted = (s: ReplyState) => s.proposals.filter((x) => x.state === "accepted").length;
      offerUndo(undoLabel(action, accepted(next) - accepted(replies)), p && decisionName(p.decision, p.label));
    }
    setReplies((prev) => applyReplyAction(prev, base, action));
    // The guided tour waits on these two (clicked by the visitor, or by its own button).
    if (!changed) return;
    if (action.type === "acceptClear") sendTourEvent({ type: "acceptedClear" });
    if (action.type === "useReply" || action.type === "keepOriginal" || action.type === "choose") sendTourEvent({ type: "conflictChosen" });
  }

  /** The Brief's heading: the saved brief's title, as on My briefs. */
  function renameOpenBrief(title: string) {
    if (!currentId) return;
    persist((s) => renameBrief(s, currentId, title));
    const clean = title.trim().replace(/\s+/g, " ").slice(0, 120);
    if (clean) setBriefTitle(clean);
  }

  /** Copy client message: the questions went out (the dashboard then reads "Waiting for reply"). */
  function messageWasCopied() {
    if (currentId) persist((s) => updateBrief(s, currentId, { messageCopiedAt: new Date().toISOString() }));
  }

  /** New request: a new brief. The open one stays on My briefs, so nothing is lost (and nothing to confirm). */
  function startOver() {
    persist(startNewRequest);
    setCurrentId(null);
    setText("");
    setResult(null);
    setEdits(EMPTY_EDITS);
    setReplies(EMPTY_REPLIES);
    setReplyOpen(false);
    setError(null);
    setRestored(false);
    setUndo(null);
  }

  // Each tab names itself in the browser tab; the landing page keeps the page's own title.
  useScreenTitle(result && doc ? viewTitle(view, headerTitle(currentId, briefTitle, doc)) : null);

  const restoredNotice = restored && (
    <p role="status" className="mt-6 flex flex-wrap items-center gap-3 self-start rounded-xl print:hidden border border-line bg-white px-4 py-2 text-body">
      Restored your last draft from this browser.
      <button type="button" className="min-h-11 px-2 font-medium text-ink underline-offset-4 hover:underline" onClick={() => setRestored(false)}>
        Dismiss
      </button>
    </p>
  );

  const saveNotice = saveError && (
    <p role="alert" className="mt-6 self-start rounded-xl border border-out-line bg-out-card px-4 py-3 text-out-fg print:hidden">
      {saveError}
    </p>
  );

  if (!result || !effective || !doc) {
    return (
      <InputScreen
        text={text}
        onTextChange={setText}
        onExample={runExample}
        openingExample={openingExample}
        savedBriefs={briefCount}
        onAnalyze={() => void analyze()}
        onAnalyzeConversation={(messages) => void analyzeConversation(messages)}
        onLeaveConversation={() => setError(null)}
        loading={loading}
        error={error}
        notice={
          <>
            {saveNotice}
            {restoredNotice}
          </>
        }
        capWarning={atCap ? { title: atCap.title, updatedAt: atCap.updatedAt } : null}
      />
    );
  }

  const pending = replies.proposals.filter((p) => p.state === "pending").length;
  // "Chose S3 over S1 · Payment · by you", for the decision history.
  const labelOf = (id: string) => sourceLabel([...effective.sentences, ...replies.sentences], id);
  const choices = choicesMade(effective.items, edits).map((c) => ({
    title: `Chose ${labelOf(c.kept.sentenceId)} over ${c.over.map((o) => labelOf(o.sentenceId)).join(", ")} · ${decisionName(c.kept.decision, c.kept.label)} · by you`,
    at: c.at,
  }));

  // Reply words on the Review tab: open the Client reply tab at that proposal (unfolding "Reviewed" if it is there).
  const openProposal = (id: string) => {
    setView("reply");
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        showProposalCard(id);
      }),
    );
  };

  /** A source in "Ask your brief": the line, on Review, outlined for a moment. */
  const openLine = (id: string) => {
    setView("review");
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const line = document.querySelector<HTMLElement>(`[data-sentence="${id}"]`);
        line?.scrollIntoView({ block: "center" });
        line?.animate([{ outline: "3px solid #0d0d0d", outlineOffset: "3px" }, { outline: "3px solid transparent", outlineOffset: "3px" }], { duration: 2600, easing: "ease-in" });
      }),
    );
  };

  return (
    <div className="flex flex-1 flex-col">
      <AppHeader project={headerTitle(currentId, briefTitle, doc)} view={view} onView={setView} onNewRequest={startOver} onHowItWorks={requestTour} pendingReplies={pending} briefCount={briefCount} />
      <div className="mx-auto flex w-full max-w-[1404px] flex-col px-[3%] pb-24 break-words print:p-0">
        {saveNotice}
        {restoredNotice}
        <div className="flex flex-col gap-4 pt-3 print:gap-0 print:pt-0">
          {view === "review" && currentId && bannerDismissed !== currentId && showExampleBanner(browserStorage(), currentId) && (
            <ExampleBanner
              onDismiss={() => {
                dismissExampleBanner(browserStorage(), currentId);
                setBannerDismissed(currentId);
              }}
            />
          )}
          {result.meta.quick && <QuickCheckNote busy={retrying} error={retryError} onRetry={() => void retryFull()} />}
          {view === "review" && result.meta.precomputed && <PrecomputedNote />}
          {view === "review" && (
            <ReviewScreen
              result={effective}
              title={headerTitle(currentId, briefTitle, doc)}
              doc={doc}
              edits={edits}
              dispatch={dispatch}
              replySentences={replies.sentences}
              onMessageCopied={messageWasCopied}
              onChooseYou={chooseYou}
              proposals={replies.proposals}
              onOpenProposal={openProposal}
              onReplyAction={replyAction}
              pendingReplies={pending}
              messageCopied={Boolean(times?.messageCopiedAt)}
              onOpenReply={() => {
                setView("reply");
                setReplyOpen(pending === 0);
              }}
              onOpenBrief={() => setView("brief")}
            />
          )}
          {view === "reply" && (
            <ReplyScreen
              result={effective}
              reply={{
                replies,
                replyOpen,
                onReplyOpenChange: setReplyOpen,
                onMatchReply: matchClientReply,
                onReplyAction: replyAction,
                onOpenBrief: () => setView("brief"),
                sampleReply: isExampleRequest(text) ? SAMPLE_REPLY : undefined,
                onSampleFilled: () => sendTourEvent({ type: "sampleFilled" }),
                tourCommand: replyCommand,
              }}
            />
          )}
          {view === "brief" && (
            <BriefScreen
              result={effective}
              doc={doc}
              edits={edits}
              dispatch={dispatch}
              // The same title as the header; renaming it here renames the saved brief (My briefs too).
              title={headerTitle(currentId, briefTitle, doc)}
              onRename={renameOpenBrief}
              date={new Date()}
              replies={replies}
              pendingReplies={pending}
              onMatchReply={() => {
                setView("reply");
                setReplyOpen(true);
              }}
              onMessageCopied={messageWasCopied}
              history={times ? buildDecisionHistory(times, replies, choices) : undefined}
            />
          )}
        </div>
      </div>
      <AskBrief
        key={`ask-${currentId}`}
        book={readBook}
        onOpenLine={openLine}
        onOpenReview={() => setView("review")}
        onAddQuestion={(question) => dispatch({ type: "addQuestion", text: question })}
        raised={undo !== null}
      />
      {undo && <UndoToast key={undo.n} label={undo.label} onUndo={undoLast} onDone={() => setUndo(null)} />}
    </div>
  );
}

"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { browser } from "react-dom";
import { useSearchParams } from "next/navigation";
import { AskBrief, openAsk, type AskState } from "@/components/AskBrief";
import { ReviewScreen, unclearCount } from "@/components/ReviewScreen";
import { AppHeader, viewTitle, type View } from "@/components/AppHeader";
import { nextStep } from "@/components/NextStep";
import { BriefNote, noteParts } from "@/components/SummaryBar";
import { StageBar, StageRail, useWide } from "@/components/StageRail";
import { ExampleBanner } from "@/components/ExampleBanner";
import { hideTourStep, loadTour } from "@/components/tour-later";
import { askPart, inputPart, TAB_PARTS } from "@/components/app-parts";
import { SETTLE_MS, whenIdle } from "@/components/later-part";
import { ChecklistBar } from "@/components/ProjectChecklist";
import { showProposalCard } from "@/components/ClientMessage";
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
import { askBook } from "@/lib/ask";
import { buildBriefDocument } from "@/lib/brief-document";
import { suggestTitle, UNTITLED } from "@/lib/brief-title";
import { plainError } from "@/lib/errors";
import { carriesRequest, clearlySmallTalk, NO_DETAILS, NOT_A_REQUEST } from "@/lib/is-request";
import { btnPrimary, btnQuiet, Pill, PrecomputedNote, STAGE_ICONS, STAGE_TONE } from "@/components/ui";
import { readiness } from "@/lib/readiness";
import { TitleOffer } from "@/components/TitleOffer";
import { applyEdit, buildBriefDoc, EMPTY_EDITS, type BriefEdits, type EditAction } from "@/lib/brief-doc";
import { browserStorage } from "@/lib/draft";
import { readName, writeName } from "@/lib/my-name";
import { SAMPLE_ANSWERED_KEY } from "@/lib/sample-link";
import { chapterHref, keptChapter } from "@/lib/judge-story";
import { addressOf, forgetLast, lastBrief, readAddress, rememberLast, type BriefView } from "@/lib/brief-address";
import { briefIdFor, capVictim, createBrief, defaultTitle, DEMO_IDS, headerTitle, renameBrief, openingState, startNewRequest, readStore, SAVE_ERROR, updateBrief, updateStore, type SavedBrief, type SaveResult } from "@/lib/briefs";
import { EXAMPLE_REQUEST, isExampleRequest, SAMPLE_REPLY } from "@/lib/example";
import { conversationText, labelSentences, type ConversationMessage } from "@/lib/conversation";
import { useScreenTitle } from "@/lib/screen-title";
import { TYPE_EXAMPLES, typeExampleOf, type TypeExample } from "@/lib/type-examples";
import { CAFE_LOGO_REQUEST, confirmationDemo, DEMO_FROM, MEERA, sampleClientReply, sampleLink, type JudgeDemo } from "@/lib/judge-demo";
import { precomputedAnalysis } from "@/lib/example-precomputed";
import { briefNoteDismissed, dismissExampleBanner, showExampleBanner, startExample } from "@/lib/example-intro";
import {
  addMatchResult,
  applyReplyAction,
  EMPTY_REPLIES,
  isRepeatedReply,
  REPEATED_REPLY,
  tourConflictAction,
  timed,
  matchContext,
  withReplies,
  type ReplyAction,
  type ReplyState,
} from "@/lib/reply";
import type { AnalyzeResponse } from "@/lib/types";
import { labelReply, type ReplySource } from "@/lib/reply-media";
import { analyzeText, ApiError, OFFLINE, matchText } from "@/lib/api-client";
import { choicesMade, withChosen } from "@/lib/conflicts";
import { QuickCheckNote } from "@/components/QuickCheckNote";
import { UndoToast } from "@/components/UndoToast";
import { takeBack, undoLabel, type UndoStep } from "@/lib/undo";
import { QUICK_CHECK_AFTER_MS } from "@/lib/quick-notice";
import { reminderFor } from "@/lib/reminder";
import { decisionName } from "@/lib/copy";
import { sourceLabel } from "@/lib/conversation";
import { withoutRepeat } from "@/lib/limits";
import { buildDecisionHistory, type HistoryBrief } from "@/lib/decision-history";
import { withDecided } from "@/lib/decide";
import { suggestionCount, withProjectType, withSuggestions } from "@/lib/suggestions";
import { typeOf, type ProjectType } from "@/lib/project-type";
import {
  agreementOf,
  ALREADY_APPLIED,
  buildLinkPayload,
  confirmUrl,
  currentSnapshot,
  EMPTY_CONFIRMATION,
  isAlreadyApplied,
  linkExpiry,
  linkIdOf,
  newLinkKey,
  parseConfirmationReply,
  readConfirmationReply,
  replaceEarlierReply,
  replySummary,
  type ChangeLink,
  type ConfirmShare,
  type ConfirmationState,
} from "@/lib/confirmation";
import { withStatedTerms } from "@/lib/stated-terms";
import { asRequest, placeTerms, raiseRequest, changeEvents, changeMessage, changesOf, changeTable, dropRecord, isLaterRequest, keepAgreed, linkChange, onNextLink, putRecord, readChangeAnswers, restamp, settleSame, applyView, waitingForYou, withdrawLink, type ChangeTerms, type ChangeView } from "@/lib/changes";
import { formatDay } from "@/lib/briefs";
import { LATER_MESSAGE } from "@/lib/change-match";
import { STORY_CHANGE_KEY } from "@/lib/sample-link";
import { agreementRecord, linkStatus, stampReply } from "@/lib/agreement";
import { fetchLink, isNewReply, linksToCheck, BESIDE_POLL_MS, POLL_MS, replyTextOf, stopSharing, type StopResult, type StoredReply } from "@/lib/confirm-reply";

const InputScreen = inputPart.Part;
const SuggestionsScreen = TAB_PARTS.suggestions.Part;
const ReplyScreen = TAB_PARTS.reply.Part;
const BriefScreen = TAB_PARTS.brief.Part;
export const TAB_FAILED = "That tab couldn’t load. Check your connection and try again. Nothing in your brief is lost.";

type ConversationSpans = ReturnType<typeof conversationText>["spans"];

const later = (ms: number) => new Promise<"slow">((resolve) => setTimeout(() => resolve("slow"), ms));

/**
 * The full analysis, or (the AI is down, or silent for 20 seconds) the quick
 * check: keyword and date rules in this browser, clearly labelled. When the
 * AI answers with "too slow" and the rules recognise nothing, both are said.
 */
async function analyzeOrQuick(input: string, waitForAi: boolean): Promise<AnalyzeResponse> {
  // Loaded beside the call, so it is here even if the connection goes.
  const rules = import("@/lib/quick-check").catch(() => null);
  const live = analyzeText(input);
  try {
    const first = await (waitForAi ? live : Promise.race([live, later(QUICK_CHECK_AFTER_MS)]));
    if (first !== "slow") return first;
    live.catch(() => {});
    return (await rules)?.quickCheck(input) ?? (await live);
  } catch (e) {
    const quick = e instanceof ApiError && e.aiDown ? (await rules)?.quickCheck(input) : null;
    if (quick) return quick;
    if (e instanceof ApiError && e.aiDown && e.message !== OFFLINE && (await rules)) throw new Error(NO_DETAILS);
    throw e;
  }
}

const timesOf = (b: HistoryBrief): HistoryBrief => ({
  createdAt: b.createdAt,
  ...(b.messageCopiedAt && { messageCopiedAt: b.messageCopiedAt }),
  ...(b.lastReplyAt && { lastReplyAt: b.lastReplyAt }),
});

/** The freelancer's name on their links ("Palak · freelance designer"), remembered in this browser. */

const ANALYZING_KEY = "briefready:analyzing";
export const INTERRUPTED = "The analysis was interrupted before it finished. Your text is still here: press Analyze to run it again.";

/** A yes/no for this tab only: read without `on`, set or cleared with it. */
function sessionFlag(key: string, on?: boolean): boolean {
  try {
    if (on === undefined) return window.sessionStorage.getItem(key) !== null;
    if (on) window.sessionStorage.setItem(key, "1");
    else window.sessionStorage.removeItem(key);
  } catch {
    // Storage blocked: only the message is lost.
  }
  return false;
}

/** Beside the client's page, on the judges' split screen. */
const beside = () => window.parent !== window;
const isSignoff = (demo: JudgeDemo | null) => demo === "confirmation" || demo === "signoff";

/** This tab opened a sign-off demo: the guided tour is offered, never started by itself. */
const OFFER_TOUR_KEY = "briefready:offer-tour";

/** One per page load: with storage blocked, the guided tour still auto-starts at most once per load. */
const autoTour = createAutoTourGate();

/** Renders only in the browser: it restores the draft from localStorage on first render. */
export default function BriefApp() {
  use(browser("The draft is restored from localStorage."));

  // From My briefs: /?brief=<id> opens a brief, /?new starts a new request, /?example runs the example.
  const params = useSearchParams();
  // The saved briefs (v4; a v3 draft is migrated on first read).
  // A fresh navigation remounts this component (keyed on bfcacheId in FreshBriefApp), so this runs each time.
  const [store] = useState(() => readStore(browserStorage()));
  const [opening] = useState(() => openingState(store, params));
  const { intent, brief: initial } = opening;
  const [currentId, setCurrentId] = useState<string | null>(initial?.id ?? null);
  // The open brief's stored title (the header shows it for the example brief).
  const [briefTitle, setBriefTitle] = useState<string | null>(initial?.title ?? null);
  const [text, setText] = useState(opening.text);
  const [result, setResult] = useState<AnalyzeResponse | null>(initial?.analysis ?? null);
  const [edits, setEdits] = useState<BriefEdits>(initial?.edits ?? EMPTY_EDITS);
  const [replies, setReplies] = useState<ReplyState>(initial?.replies ?? EMPTY_REPLIES);
  // Confirmation links made for this brief, and the replies read from them (saved with the brief).
  const [confirmation, setConfirmation] = useState<ConfirmationState>(initial?.confirmation ?? EMPTY_CONFIRMATION);
  // Null until asked, the first time a brief is shared; "" when skipped.
  const [myName, setMyName] = useState(readName);
  // Bumped when Settings changes the name, so an open Brief picks it up.
  const [nameSet, setNameSet] = useState(0);
  /** The Ask panel, for the brief it was opened on. */
  const [ask, setAsk] = useState<{ brief: string | null; state: AskState }>({ brief: null, state: "closed" });
  const [restored, setRestored] = useState(opening.restored);
  // A link to a brief this browser doesn't have: said until a brief is opened or made.
  const [missing, setMissing] = useState(opening.missing);
  // The offer to name an untitled brief, after its first reply: "Not now" holds until the page is closed.
  const [titleLater, setTitleLater] = useState<string | null>(null);
  const [briefCount, setBriefCount] = useState(store.briefs.length);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Screenshot import: fills the box only; the user checks the text and presses Analyze.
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
  // A demo link, or "Try the example" on My briefs, opens a brief straight away: the landing page isn't fetched on the way.
  const [shape] = useState(() => document.getElementById("brief-shell")?.innerHTML ?? "");
  const [demoOpening, setDemoOpening] = useState(intent.example || (intent.demo !== null && intent.demo !== "mixed"));
  // "Try an example": the example text shows in the box briefly before its brief opens.
  const [openingExample, setOpeningExample] = useState(false);
  // Example brief only: the intro banner, until dismissed (remembered per brief).
  const [bannerDismissed, setBannerDismissed] = useState<string | null>(null);
  // Refreshed while an analysis ran: say so, with the text still in the box.
  const [error, setError] = useState<string | null>(() => (!initial && opening.text.trim() && sessionFlag(ANALYZING_KEY) ? INTERRUPTED : null));
  useEffect(() => void sessionFlag(ANALYZING_KEY, false), []);
  // The address names the stage too: a refresh reopens the brief where it was.
  const [view, setShownView] = useState<View>(() => (initial && readAddress(params)?.view) || "review");
  const [replyOpen, setReplyOpen] = useState(false);
  const [tabFailed, setTabFailed] = useState(false);
  // A tab was switched: only then does the page fade in, never on the first load.
  const [moved, setMoved] = useState(false);
  // The last tab asked for: one that arrives after you went elsewhere doesn't take over.
  const wanted = useRef<View>(view);

  /** Opens a tab: at once when its code is here (it nearly always is), otherwise as soon as it has arrived. */
  function setView(next: View, then?: () => void) {
    wanted.current = next;
    const show = () => {
      if (wanted.current !== next) return;
      setTabFailed(false);
      setMoved(true);
      setShownView(next);
      then?.();
    };
    const part = next === "review" ? null : TAB_PARTS[next];
    if (!part || part.ready()) show();
    else part.load().then(show, () => wanted.current === next && setTabFailed(true));
  }
  // The rest of the app, fetched quietly once this screen is up. On the landing page: at the first touch or key.
  const hasBrief = result !== null;
  useEffect(() => whenIdle([askPart.load, loadTour, TAB_PARTS.reply.load, TAB_PARTS.brief.load, TAB_PARTS.suggestions.load, inputPart.load], hasBrief ? SETTLE_MS : null), [hasBrief]);

  // A brief that opens on this page (from the conversation or the request box) starts at its top, with the client's message in sight.
  const openBrief = result ? currentId : null;
  const wasOpen = useRef(openBrief);
  useLayoutEffect(() => {
    if (openBrief && openBrief !== wasOpen.current) window.scrollTo(0, 0);
    wasOpen.current = openBrief;
  }, [openBrief]);

  // One guided tour across the tabs: Review → Client reply → Brief. It starts by itself once per browser,
  // the first time a brief's Review tab is on screen; "How it works" runs it again from the current tab.
  // ?notour (screenshots) stops it starting by itself. Skipping on any step ends the whole tour.
  // Nor on a link that names what it opens: a saved brief, or the sign-off demo, which is about its Client reply tab.
  const [notour] = useState(() => params.has(NOTOUR_PARAM) || intent.open !== null);
  // The sign-off demo offers the tour in a link instead, also after a refresh of this tab.
  const [offerTour, setOfferTour] = useState(() => !beside() && (sessionFlag(OFFER_TOUR_KEY, intent.fresh ? isSignoff(intent.demo) : undefined) || isSignoff(intent.demo)));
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
      projectType: typeOf(result),
    });
    setTour({ steps, index: auto ? 0 : startIndexFor(steps, view === "suggestions" ? "review" : view), auto });
  }

  /** "How it works": the full tour, from the tab on screen. */
  function requestTour() {
    setOfferTour(false);
    sessionFlag(OFFER_TOUR_KEY, false);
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
    if (!autoTour.shouldStart(browserStorage(), { notour: notour || offerTour })) return;
    autoTour.started(browserStorage());
    // Starting the tour is this effect's outcome: the first step shows after the next render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    autoStartTour();
  }, [view, result, loading, notour, offerTour]);

  // Shows the current step once its tab has rendered (two frames). A step whose element is missing is passed over.
  const shownTour = useRef<TourState | null>(null);
  useEffect(() => {
    if (!tour || shownTour.current === tour) return;
    const step = tour.steps[tour.index];
    if (step.tab !== view) {
      // The tour moved to another tab's steps (a step there was skipped): open that tab first.
      setView(step.tab);
      return;
    }
    let cancelled = false;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        loadTour().then(
          ({ showTourStep }) => {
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
          },
          // No connection: no tour this time. The page works without it.
          () => !cancelled && setTour(null),
        );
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
    if (takeHint(browserStorage(), hint)) loadTour().then(({ showHint }) => showHint(anchor, title, hintText), () => {});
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
    if (currentId && result) persist((s) => ({ ...updateBrief(s, currentId, { request: text, analysis: result, edits, replies, confirmation }), currentId }));
    else persist((s) => ({ ...s, currentId: null, pendingRequest: text }));
  }, [currentId, text, result, edits, replies, confirmation]);

  // The analysis plus accepted reply answers: what both screens and the brief show.
  // Used business suggestions count in the scores (settled by you); unused ones change nothing.
  // What you decided on the original message comes first: replies are read against it.
  const base = useMemo(() => (result ? withDecided(withChosen(result, edits), edits) : null), [result, edits]);
  const effective = useMemo(() => (base ? withSuggestions(withReplies(base, replies), edits) : null), [base, replies, edits]);
  const doc = useMemo(() => (effective ? buildBriefDoc(effective, edits) : null), [effective, edits]);

  // What "Ask your brief" reads: the client's lines and what the brief says, the same as on the Brief tab. Made when it is opened.
  const readBook = useCallback(() => {
    const history = { replies, confirmation, ...(times?.createdAt && { createdAt: times.createdAt }), ...(times?.lastReplyAt && { lastReplyAt: times.lastReplyAt }) };
    return askBook(buildBriefDocument({ title: "", date: new Date(), analysis: effective!, doc: doc!, edits, replies, history }), effective!, replies, doc!.questions, times?.createdAt);
  }, [effective, doc, edits, replies, confirmation, times]);

  // A wide screen: the stage rail beside the page.
  const wide = useWide();

  // A second click before React re-renders the disabled button must not send a second request.
  const analyzing = useRef(false);

  // The link's intent is read once. /?new and the mixed demo are the landing page; the others become their brief's address.
  const intentHandled = useRef(false);
  useEffect(() => {
    if (intentHandled.current || !intent.fresh) return;
    intentHandled.current = true;
    if (!intent.example && (!intent.demo || intent.demo === "mixed")) window.history.replaceState(null, "", "/");
    if (intent.example) openExample();
    else if (intent.demo) runJudgeDemo(intent.demo);
  });

  /** Back, Forward or a link: the brief and stage that address names, from the saved briefs, or the landing page. */
  const adopt = useEffectEvent(() => {
    const asked = window.location.search;
    const query = new URLSearchParams(asked);
    if (query.has("new")) return startOver();
    const at = readAddress(query);
    if (at && at.id === currentId && result) return setView(at.view);
    const saved = readStore(browserStorage());
    const brief = at && saved.briefs.find((b) => b.id === at.id);
    if (at && !brief) setMissing(true);
    const next = brief ? at!.view : "review";
    const show = () => window.location.search === asked && showBrief(brief || null, next, saved.pendingRequest);
    // Its stage's code first: brief and stage change together, so the address isn't written for a stage on the way.
    if (next === "review" || TAB_PARTS[next].ready()) show();
    else TAB_PARTS[next].load().then(show, show);
  });

  // The open brief and its stage are in the address. Opening one or changing the stage is a step Back can undo;
  // the first one after a link takes the link's place. Beside the client's page (an iframe) nothing is added to Back.
  const address = result && currentId ? addressOf({ id: currentId, view }) : "/";
  const written = useRef<string | null>(null);
  const fromLink = useRef(intent.fresh);
  const syncAddress = useEffectEvent(() => {
    if (window.location.pathname !== "/" || (missing && !result)) return;
    const query = new URLSearchParams(window.location.search);
    const here = addressOf(readAddress(query));
    const first = written.current === null;
    if (here !== address) {
      // Nothing changed here, so the address did: this page is back on screen.
      if (written.current === address) return adopt();
      const step = !first && !fromLink.current && !beside();
      window.history[step ? "pushState" : "replaceState"](null, "", address);
      fromLink.current = false;
    }
    // "/?new" has done its work: a refresh must not clear what is typed next.
    if (address === "/" && query.has("new")) window.history.replaceState(null, "", "/");
    written.current = address;
    if (result && currentId) rememberLast(browserStorage(), { id: currentId, view });
  });
  // `params` too: a link to another brief, or to /?new, may keep this page and change only its address.
  useEffect(() => syncAddress(), [address, params]);
  useEffect(() => {
    const onBack = () => {
      if (window.location.pathname === "/") adopt();
    };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);

  /** `input`: the example passes its text, because the state isn't updated until the next render. */
  // The one-click demos (/?demo=…): the mixed example's start signal, and the bakery sign-off demo's sample reply.
  const [mixedDemo, setMixedDemo] = useState(0);
  const [replySample, setReplySample] = useState<string | null>(null);

  /**
   * An example with its confirmation link already shared, and the sample
   * client's reply ready behind "Try a sample reply". Built from a committed
   * precomputed analysis: no AI call.
   */
  function openShared({ request, analysis, title }: { request: string; analysis: AnalyzeResponse; title: string }, id: string) {
    const demo = confirmationDemo(analysis, title);
    const sample = sampleLink(Date.now(), id === DEMO_IDS.mixed ? "story" : "bakery");
    persist((s) => createBrief(s, { request, analysis }, new Date(), id).store);
    setCurrentId(id);
    setBriefTitle(title);
    setText(request);
    setResult(analysis);
    setEdits(EMPTY_EDITS);
    setReplies(EMPTY_REPLIES);
    setConfirmation({ ...EMPTY_CONFIRMATION, shares: [{ version: demo.version, sentAt: sample.madeAt, refs: demo.refs, linkId: sample.id }] });
    // Meera's reply is read from the link itself (below), so it is there after a refresh too.
    setReplySample(id === DEMO_IDS.mixed ? null : demo.replyText);
    setRestored(false);
    // Beside the client's page the box doesn't take the focus: the first step is on the other side.
    setReplyOpen(!beside());
    setView("reply");
    setMoved(false);
  }

  function runConfirmationDemo() {
    const analysis = precomputedAnalysis(EXAMPLE_REQUEST);
    if (!analysis) return runExample();
    openShared({ request: EXAMPLE_REQUEST, analysis, title: defaultTitle(EXAMPLE_REQUEST, analysis) }, briefIdFor(EXAMPLE_REQUEST));
  }

  /** The judges' story: Meera's brief as it was left (chapter 2), or fresh and shared with her (chapter 3). */
  async function runMeera(shared: boolean) {
    const kept = shared ? null : readStore(browserStorage()).briefs.find((b) => b.id === DEMO_IDS.mixed);
    if (kept) return showBrief(kept, "review");
    const [{ meeraBrief }] = await Promise.all([import("@/lib/demo-precomputed"), ...(shared ? [TAB_PARTS.reply.load()] : [])]);
    const meera = await meeraBrief();
    // The saved result couldn't be read: her conversation still opens, on the landing page.
    if (!meera) {
      setDemoOpening(false);
      return runJudgeDemo("mixed");
    }
    if (shared) return openShared(meera, DEMO_IDS.mixed);
    const { store, brief } = createBrief(readStore(browserStorage()), meera, new Date(), DEMO_IDS.mixed);
    persist(() => store);
    showBrief(brief, "review");
  }

  /** Chapter 4: Meera's brief as chapter 3 leaves it, agreed; her next message is ready in the box. */
  async function runChanges() {
    const [{ meeraBrief }, { agreedMeera }] = await Promise.all([import("@/lib/demo-precomputed"), import("@/lib/change-demo"), TAB_PARTS.reply.load()]);
    const meera = await meeraBrief();
    if (!meera) throw new Error("No saved brief");
    const { request, analysis, title } = meera;
    const { store, brief } = createBrief(readStore(browserStorage()), { request, analysis }, new Date(), DEMO_IDS.changes);
    persist(() => store);
    showBrief({ ...brief, ...agreedMeera(analysis, title, new Date().toISOString()) }, "reply");
    setReplyOpen(!beside());
    setMoved(false);
  }

  function runJudgeDemo(demo: JudgeDemo) {
    setReplySample(null);
    if (demo === "mixed") {
      if (result) startOver();
      setMixedDemo((n) => n + 1);
      // At once: a scroll still moving when the conversation opens would carry that page down with it.
      setTimeout(() => document.getElementById("mixed")?.scrollIntoView({ block: "start", behavior: "instant" }), 50);
    } else if (demo === "bakery") openExample();
    else if (demo === "cafe") {
      setText(CAFE_LOGO_REQUEST);
      void analyze(CAFE_LOGO_REQUEST);
    } else if (demo === "app" || demo === "logo") {
      setText(TYPE_EXAMPLES[demo].request);
      void analyze(TYPE_EXAMPLES[demo].request);
    } else if (demo === "meera" || demo === "signoff" || demo === "changes") {
      (demo === "changes" ? runChanges() : runMeera(demo === "signoff")).catch(() => {
        setDemoOpening(false);
        setError("Couldn’t open this example. Check your connection and reload the page.");
      });
    } else {
      // Its tab's code first, so it opens there at once and Review isn't drawn on the way.
      const { ready, load } = TAB_PARTS.reply;
      if (ready()) runConfirmationDemo();
      else void load().then(runConfirmationDemo, runConfirmationDemo);
    }
  }


  /** A checked mixed conversation: its chat text through the same analysis, then each sentence labelled with its source. */
  function analyzeConversation(messages: ConversationMessage[]) {
    const { text: chat, spans } = conversationText(messages);
    void analyze(chat, spans);
  }

  async function analyze(typed: string = text, spans?: ConversationSpans) {
    if (analyzing.current) return;
    // A message pasted twice is read once. The saved request and its offsets follow the text that was read.
    const input = spans ? typed : withoutRepeat(typed);
    if (input !== typed) setText(input);
    analyzing.current = true;
    setLoading(true);
    setError(null);
    sessionFlag(ANALYZING_KEY, true);
    try {
      // "Hey bro, how was the match?": code can tell, so the answer is at once and no AI call is spent.
      if (clearlySmallTalk(input)) throw new Error(NOT_A_REQUEST);
      // The example never calls Gemini: its committed precomputed analysis is used (live call if stale).
      const raw = await analyzeOrQuick(input, false);
      // Mixed conversation: evidence shows "V1" / "SS2·L3" instead of S-numbers.
      // Small talk, or only emoji: nothing to build from, so no brief is made or saved.
      if (!carriesRequest(raw)) throw new Error(NOT_A_REQUEST);
      const analysis = spans ? { ...raw, sentences: labelSentences(raw.sentences, spans) } : raw;
      // The box keeps what was typed until the conversation's brief opens: a failed try can be checked and sent again.
      if (spans) setText(input);
      // Each analysis is a new saved brief, and the open one.
      // The example and the demos reuse their one brief (reset to a fresh run); any other request gets a new one.
      const id = briefIdFor(input, raw.meta.precomputed ? (typeExampleOf(input) ?? (input === CAFE_LOGO_REQUEST ? "cafe" : "mixed")) : null);
      persist((s) => createBrief(s, { request: input, analysis }, new Date(), id).store);
      setCurrentId(id);
      setBriefTitle(defaultTitle(input, analysis));
      setResult(analysis);
      setEdits(EMPTY_EDITS);
      setReplies(EMPTY_REPLIES);
      setConfirmation(EMPTY_CONFIRMATION);
      setReplySample(null);
      setReplyOpen(false);
      setRestored(false);
      setMissing(false);
      setView("review");
    } catch (e) {
      setError(plainError(e));
    } finally {
      analyzing.current = false;
      sessionFlag(ANALYZING_KEY, false);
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
      const raw = await analyzeText(text);
      // The same text, split the same way: a mixed conversation keeps its V1 / SS2·L3 labels.
      const labels = new Map(result.sentences.map((s) => [s.id, s]));
      const analysis: AnalyzeResponse = { ...raw, sentences: raw.sentences.map((s) => (labels.get(s.id)?.source ? { ...s, source: labels.get(s.id)!.source } : s)) };
      if (currentId && briefTitle === defaultTitle(text, result)) renameOpenBrief(defaultTitle(text, analysis));
      setResult(analysis);
      setEdits(EMPTY_EDITS);
      setReplies(EMPTY_REPLIES);
      setConfirmation(EMPTY_CONFIRMATION);
      setUndo(null);
    } catch (e) {
      setRetryError(plainError(e));
    } finally {
      setRetrying(false);
    }
  }

  // "Accepted · Undo": the edits and replies as they were before the last decision.
  const [undo, setUndo] = useState<(UndoStep & { n: number; confirmation?: ConfirmationState }) | null>(null);
  const undoCount = useRef(0);
  function offerUndo(label: string | null, about?: string, before?: ConfirmationState) {
    setUndo(label ? { label, ...(about && { about }), edits, replies, n: ++undoCount.current, ...(before && { confirmation: before }) } : null);
  }
  function undoLast() {
    if (!undo) return;
    const back = takeBack(undo, new Date().toISOString());
    setEdits(back.edits);
    setReplies(back.replies);
    if (undo.confirmation) setConfirmation(undo.confirmation);
    setUndo(null);
  }

  /** From a link there is no request box to show the example in, so nothing to wait for. */
  function openExample() {
    setText(EXAMPLE_REQUEST);
    void analyze(EXAMPLE_REQUEST);
  }

  /** "Try an example": the example text fills the box (visible), "Opening the example…", then its precomputed brief. */
  function runExample(which?: TypeExample) {
    if (openingExample || analyzing.current) return;
    void startExample(which ? TYPE_EXAMPLES[which].request : EXAMPLE_REQUEST, { setText, setOpening: setOpeningExample, analyze });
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
    const analysis = await analyzeText(text, fetch, name);
    setResult(analysis);
    setEdits(EMPTY_EDITS);
    setReplies(EMPTY_REPLIES);
    setConfirmation(EMPTY_CONFIRMATION);
  }

  /** The brief as a confirmation link would carry it now: its version and item refs. */
  function snapshotNow() {
    if (!effective || !doc) return null;
    return currentSnapshot({ title: headerTitle(currentId, briefTitle, doc), analysis: effective, doc, edits, replies });
  }

  /** Your name, on your links, the client's page and the PDF: kept in this browser for every brief. */
  function saveName(name: string) {
    if (name === myName) return;
    setMyName(name);
    writeName(name);
  }

  /** Share for confirmation: a new link (the brief in its fragment), remembered with its item refs. */
  async function shareForConfirmation(from: string): Promise<{ url: string; trimmed: boolean }> {
    const now = snapshotNow();
    if (!now || !doc) throw new Error("No brief to share");
    saveName(from);
    const { payload, fragment } = await buildLinkPayload(headerTitle(currentId, briefTitle, doc), now.items, from, undefined, { later: now.later });
    // The same brief keeps its link id, so a copy already sent still reaches you. A link you turned off stays off.
    const same = confirmation.shares.find((s) => s.version === payload.h && !s.revokedAt);
    const key = same?.linkId ? same.key : newLinkKey();
    const linkId = same?.linkId ?? linkIdOf(key!);
    setConfirmation((prev) => ({
      ...prev,
      shares: [...prev.shares.filter((s) => s.version !== payload.h), { ...same, version: payload.h, sentAt: new Date().toISOString(), refs: now.refs, linkId, fragment, ...(key && { key }) }],
    }));
    return { url: confirmUrl(window.location.origin, fragment, linkId), trimmed: !!payload.trimmed };
  }

  /** Stop sharing: every link of this brief still out is turned off. */
  async function stopLinks(): Promise<StopResult> {
    const out = confirmation.shares.filter((s) => s.key && !s.revokedAt && Date.now() < linkExpiry(s.sentAt));
    const results = await Promise.all(out.map((s) => stopSharing(s.key!)));
    const off = new Set(out.filter((_, i) => results[i] === "ok").map((s) => s.linkId));
    const at = new Date().toISOString();
    if (off.size) setConfirmation((prev) => ({ ...prev, shares: prev.shares.map((s) => (off.has(s.linkId) ? { ...s, revokedAt: at } : s)) }));
    // Links with changes to approve are this brief's links too.
    for (const l of liveChangeLinks()) {
      const result = await stopSharing(l.key!);
      results.push(result);
      if (result === "ok") setConfirmation((prev) => withdrawLink(prev, l.linkId, at));
    }
    return results.find((r) => r !== "ok") ?? "ok";
  }

  // The agreement record: stamped with the brief's version once every update in the client's reply is decided.
  const versionNow = useMemo(
    () => (effective && doc ? currentSnapshot({ title: headerTitle(currentId, briefTitle, doc), analysis: effective, doc, edits, replies }).version : ""),
    [effective, doc, currentId, briefTitle, edits, replies],
  );
  const stamped = versionNow ? keepAgreed(stampReply(confirmation, replies, versionNow), replies, versionNow, () => snapshotNow()!, effective!) : confirmation;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (stamped !== confirmation) setConfirmation(stamped);
  }, [stamped, confirmation]);
  const record = agreementRecord(stamped, replies, versionNow);

  // What the client asked for after they agreed: each request beside their signed words (changes.ts).
  const requests: ChangeView[] = effective ? changesOf(stamped, replies, effective) : [];
  const [changeNews, setChangeNews] = useState<string | null>(null);
  // A shared example went out in the invented freelancer's name, as the client's page says. Your own link: your own name.
  const sampleBy = result?.meta.precomputed && confirmation.shares.length > 0 && !confirmation.shares.at(-1)!.key ? DEMO_FROM : undefined;

  /** The change is in the brief, and the agreement record stays true: both sides said yes to it. */
  function commitChange(next: ReplyState, state: ConfirmationState) {
    if (!result || !base) return;
    const after = withSuggestions(withReplies(base, next), edits);
    const afterDoc = buildBriefDoc(after, edits);
    const { version } = currentSnapshot({ title: headerTitle(currentId, briefTitle, afterDoc), analysis: after, doc: afterDoc, edits, replies: next });
    setReplies(next);
    setConfirmation(restamp(state, versionNow, version));
  }

  /** Links with changes that still work. */
  function liveChangeLinks(): ChangeLink[] {
    return (confirmation.changeLinks ?? []).filter((l) => l.key && !l.revokedAt && Date.now() < linkExpiry(l.sentAt));
  }

  /** "Send for approval": a link of its own, with this change and any other still waiting. */
  async function sendChange(id: string, terms: ChangeTerms) {
    const now = snapshotNow();
    const view = requests.find((v) => v.proposal.id === id);
    if (!now || !doc || !view || !stamped.agreed) throw new Error("No change to send");
    const on = onNextLink(requests, id).map((v) => ({ view: v, terms: v === view ? terms : (v.record ?? {}) }));
    const changes = on.map((c) => linkChange(c.view, c.terms));
    const { name, at } = stamped.agreed;
    const { payload, fragment } = await buildLinkPayload(headerTitle(currentId, briefTitle, doc), now.items, sampleBy ?? myName ?? "", undefined, { changes, agreed: { at, ...(name && { name }) } });
    const key = newLinkKey();
    const linkId = linkIdOf(key);
    const sentAt = new Date().toISOString();
    const link: ChangeLink = { linkId, key, version: payload.h, sentAt, fragment, terms: changes.map((c, i) => ({ id: c.id, proposalId: on[i].view.proposal.id, ...(c.fee !== undefined && { fee: c.fee }), ...(c.days !== undefined && { days: c.days }), ...(c.note && { note: c.note }) })) };
    setUndo(null);
    setChangeNews(null);
    setConfirmation((prev) => {
      const next = putRecord({ ...prev, agreed: prev.agreed ?? stamped.agreed }, view, { ...terms, state: "sent", sentAt });
      return { ...next, changeLinks: [...(next.changeLinks ?? []), link] };
    });
    // Meera's example: the phone beside this screen opens her link by itself.
    if (currentId === DEMO_IDS.changes) {
      try {
        localStorage.setItem(STORY_CHANGE_KEY, confirmUrl(window.location.origin, fragment, linkId));
      } catch {
        // Storage blocked: "Open as client" is under the message.
      }
    }
  }

  /** The client's answers to a change link: approved changes go into the brief at once, on the terms they approved. */
  function readChangeReply(link: ChangeLink, answers: StoredReply["answers"], who: { name?: string; at: string }): boolean {
    if (!base) return false;
    const read = readChangeAnswers(link, answers, who, { confirmation: stamped, replies, base, views: requests });
    if (read.approved + read.notNow === 0) return false;
    const by = who.name ?? stamped.agreed?.name ?? "The client";
    const said = [read.approved > 0 && `approved ${read.approved} ${read.approved === 1 ? "change" : "changes"}`, read.notNow > 0 && `said “not now” to ${read.notNow}`].filter(Boolean).join(" and ");
    setUndo(null);
    setChangeNews(`${by} ${said}.${read.approved > 0 ? " The brief is updated." : ""}`);
    commitChange(read.replies, read.confirmation);
    return true;
  }

  const changeActions = {
    onSend: sendChange,
    onDraft: (id: string, terms: ChangeTerms) => {
      const view = requests.find((v) => v.proposal.id === id);
      if (view && stamped.agreed) setConfirmation((prev) => (prev.changes?.some((c) => c.proposalId === id && c.state !== "draft") ? prev : putRecord({ ...prev, agreed: prev.agreed ?? stamped.agreed }, view, { ...terms, state: "draft" })));
    },
    onFree: (id: string) => {
      const view = requests.find((v) => v.proposal.id === id);
      if (!view || !base) return;
      const next = applyView(replies, base, view);
      if (next === replies) return;
      offerUndo("Accepted without charge", view.label, stamped);
      commitChange(next, putRecord(stamped, view, { state: "free", at: new Date().toISOString() }));
    },
    onDecline: (id: string) => {
      const view = requests.find((v) => v.proposal.id === id);
      if (!view || !base) return;
      const { fee, days, note, sentAt } = view.record ?? {};
      offerUndo("Not doing this", view.label, stamped);
      setReplies(applyReplyAction(replies, base, { type: "reject", id }));
      setConfirmation(putRecord(stamped, view, { ...(fee !== undefined && { fee }), ...(days !== undefined && { days }), ...(note && { note }), ...(sentAt && { sentAt }), state: "declined", at: new Date().toISOString() }));
    },
    onRaise: (id: string) => (setUndo(null), setReplies((prev) => raiseRequest(prev, id))),
    onDismiss: (id: string) => replyAction({ type: "reject", id }),
    onBringBack: (id: string) => {
      if (!base) return;
      setUndo(null);
      setReplies(applyReplyAction(replies, base, { type: "undo", id }));
      setConfirmation(dropRecord(stamped, id));
    },
    onWithdraw: async (id: string): Promise<string | void> => {
      const view = requests.find((v) => v.proposal.id === id);
      if (!view?.record) return;
      const { fee, days, note } = view.record;
      const out = liveChangeLinks().filter((l) => l.terms.some((t) => t.proposalId === id));
      for (const l of out) if ((await stopSharing(l.key!)) === "failed") return "Couldn’t turn the link off. Check your connection and try again.";
      const at = new Date().toISOString();
      setUndo(null);
      setConfirmation((prev) => putRecord(out.reduce((s, l) => withdrawLink(s, l.linkId, at), prev), view, { ...(fee !== undefined && { fee }), ...(days !== undefined && { days }), ...(note && { note }), state: "draft" }));
    },
  };

  /** The client pressed Send: their answers, read exactly like the same reply pasted by hand. */
  const receiveLinkReply = useEffectEvent((share: ConfirmShare, stored: StoredReply) => {
    if (!confirmation.shares.some((s) => s.linkId === share.linkId && isNewReply(stored, s))) return;
    readLinkReply(replyTextOf(stored, share), stored.at);
    setConfirmation((prev) => ({ ...prev, shares: prev.shares.map((s) => (s.linkId === share.linkId ? { ...s, receivedAt: stored.at } : s)) }));
  });

  const receiveChangeReply = useEffectEvent((link: ChangeLink, stored: StoredReply) => {
    if (stored.version !== link.version || !confirmation.changeLinks?.some((l) => l.linkId === link.linkId && isNewReply(stored, l))) return;
    readChangeReply(link, stored.answers, { at: stored.at, ...(stored.name && { name: stored.name }) });
    setConfirmation((prev) => ({ ...prev, changeLinks: prev.changeLinks?.map((l) => (l.linkId === link.linkId ? { ...l, receivedAt: stored.at } : l)) }));
  });

  // A shared brief looks for its reply: when it opens, when its tab is shown again (a client can edit
  // their reply), and every 20 s while the tab is visible until the reply is here (3 s beside the client's page).
  const links = linksToCheck(confirmation.shares);
  const changeLinks = linksToCheck(confirmation.changeLinks ?? []);
  const linkKey = [...links, ...changeLinks].map((s) => s.linkId).join(" ");
  const waitingForReply = links.some((s) => !s.receivedAt);
  const waitingForLink = waitingForReply || changeLinks.some((l) => !l.receivedAt);
  const currentLinks = useEffectEvent(() => linksToCheck(confirmation.shares));
  const currentChangeLinks = useEffectEvent(() => linksToCheck(confirmation.changeLinks ?? []));
  useEffect(() => {
    if (!currentId || !linkKey) return;
    let cancelled = false;
    let asking = false;
    const check = async () => {
      if (asking || document.visibilityState !== "visible") return;
      asking = true;
      for (const share of currentLinks()) {
        const { reply: stored, seenAt } = await fetchLink(share.linkId!);
        if (cancelled) return;
        if (seenAt && share.seenAt !== seenAt) setConfirmation((prev) => ({ ...prev, shares: prev.shares.map((s) => (s.linkId === share.linkId ? { ...s, seenAt } : s)) }));
        if (stored) receiveLinkReply(share, stored);
      }
      for (const link of currentChangeLinks()) {
        const { reply: stored, seenAt } = await fetchLink(link.linkId);
        if (cancelled) return;
        if (seenAt && link.seenAt !== seenAt) setConfirmation((prev) => ({ ...prev, changeLinks: prev.changeLinks?.map((l) => (l.linkId === link.linkId ? { ...l, seenAt } : l)) }));
        if (stored) receiveChangeReply(link, stored);
      }
      asking = false;
    };
    void check();
    const timer = waitingForLink ? setInterval(() => void check(), beside() ? BESIDE_POLL_MS : POLL_MS) : null;
    const onVisible = () => void check();
    document.addEventListener("visibilitychange", onVisible);
    // The sample client, in another tab or beside this one, just sent their reply: no need to wait for the next look.
    const onSample = (e: StorageEvent) => {
      if (e.key === SAMPLE_ANSWERED_KEY) void check();
    };
    window.addEventListener("storage", onSample);
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("storage", onSample);
    };
  }, [currentId, linkKey, waitingForLink]);

  // The Client reply tab is open: its new reply has been seen, and the "Client replied" chip goes.
  const lastReply = confirmation.replies.at(-1);
  const unseen = lastReply?.viaLink && !lastReply.seen ? lastReply : null;
  useEffect(() => {
    if (view !== "reply" || !unseen) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setConfirmation((prev) => ({ ...prev, replies: prev.replies.map((r) => (r.viaLink && !r.seen ? { ...r, seen: true } : r)) }));
  }, [view, unseen]);

  /**
   * A confirmation-link reply ("BriefReady confirmation · v…"), received or
   * pasted: read by code alone, no AI call. Null when the text isn't one.
   */
  function readLinkReply(reply: string, receivedAt?: string): "read" | "already" | null {
    const parsed = parseConfirmationReply(reply);
    const now = snapshotNow();
    if (!parsed || !now || !effective || !doc) return null;
    // Copied from a link with changes: their answers, not a new sign-off.
    const changeLink = confirmation.changeLinks?.find((l) => l.version === parsed.version && !l.revokedAt);
    if (changeLink) {
      const answers = parsed.lines.flatMap((l): StoredReply["answers"] => (l.kind === "confirm" || l.kind === "unsure" ? [{ id: l.id, kind: l.kind }] : []));
      return readChangeReply(changeLink, answers, { at: new Date().toISOString(), ...(parsed.name && { name: parsed.name }) }) ? "read" : "already";
    }
    if (isAlreadyApplied(parsed, replies.texts)) return "already";
    const shown = new Map(doc.questions.map((q) => [q.id, q.text]));
    // Edited and sent again: it takes the place of what is still undecided from the earlier copy.
    const { state, decided } = replaceEarlierReply(parsed, replies, confirmation.replies);
    const read = readConfirmationReply(parsed, {
      reply,
      effective,
      questions: matchContext(effective, (id) => shown.get(id)),
      shares: confirmation.shares,
      currentVersion: now.version,
      currentRefs: now.refs,
      firstSentence: replies.sentences.length + 1,
      decided,
    });
    const round = replies.texts.length + 1;
    const { version, mismatch, notMatched, unsure, skipped, already } = read;
    setUndo(null);
    setReplies(timed(state, addMatchResult(state, effective, reply, read.result, { version, mismatch, notMatched, other: parsed.other, unsure, skipped, already, ...(receivedAt && { receivedAt }) }), receivedAt ?? new Date().toISOString()));
    setConfirmation((prev) => ({ ...prev, replies: [...prev.replies, { ...read.record, receivedAt: receivedAt ?? new Date().toISOString(), round, ...(receivedAt && { viaLink: true }) }] }));
    return "read";
  }

  /**
   * "Change ▾" on the checklist: the same items with another type's checklist
   * and questions. Code only, no AI call. Question ids are renumbered, so edits
   * and matched replies (which point at them) are reset, after a confirm.
   */
  function changeProjectType(type: ProjectType) {
    if (!result) return;
    const hasWork = JSON.stringify(edits) !== JSON.stringify(EMPTY_EDITS) || replies.texts.length > 0;
    if (hasWork && !window.confirm(`Changing the checklist clears your work on this brief: your edits, the suggestions you used${replies.texts.length > 0 ? " and the matched replies" : ""}. The client’s words stay. Continue?`)) return;
    setResult(withProjectType(result, type));
    setEdits(EMPTY_EDITS);
    setReplies(EMPTY_REPLIES);
    setConfirmation(EMPTY_CONFIRMATION);
  }

  /** A pasted reply. Returns a line to show when there was nothing to add. */
  async function matchClientReply(reply: string, sources: readonly ReplySource[] = []): Promise<string | void> {
    if (!result || !effective || !doc) return;
    const link = readLinkReply(reply);
    if (link) return link === "already" ? ALREADY_APPLIED : undefined;
    // The same reply pasted again: matching it twice would only propose everything a second time.
    if (isRepeatedReply(reply, replies.texts)) return REPEATED_REPLY;
    const shown = new Map(doc.questions.map((q) => [q.id, q.text]));
    const questions = matchContext(effective, (id) => shown.get(id));
    if (questions.length === 0) throw new Error("There are no open questions to match this reply against.");
    const read = await matchText(reply, questions, replies.sentences.length + 1);
    // After the agreement, code makes sure no amount or date is missed.
    const matched = stamped.agreed ? withStatedTerms(reply, read, questions) : read;
    setUndo(null);
    setChangeNews(null);
    setReplies((prev) => {
      const added = addMatchResult(prev, effective, reply, { ...matched, sentences: labelReply(matched.sentences, sources) }, undefined, !!stamped.agreed);
      const next = timed(prev, stamped.agreed ? placeTerms(added) : added, new Date().toISOString());
      // "15 January, right?" after the agreement says nothing new: nothing waits for you.
      return base ? settleSame(next, changesOf(stamped, next, effective)) : next;
    });
  }

  function replyAction(action: ReplyAction) {
    if (!base) return;
    const act = (from: ReplyState): ReplyState => {
      const later = action.type === "acceptClear" ? from.proposals.filter((p) => isLaterRequest(p, stamped.agreed)) : [];
      if (!later.length) return applyReplyAction(from, base, action);
      // Requests after the agreement wait for the client's approval: "Accept all clear" leaves them alone.
      const kept = new Map(later.map((p) => [p.id, p]));
      const done = applyReplyAction({ ...from, proposals: from.proposals.filter((p) => !kept.has(p.id)) }, base, action);
      const by = new Map(done.proposals.map((p) => [p.id, p]));
      return { ...done, proposals: from.proposals.map((p) => kept.get(p.id) ?? by.get(p.id) ?? p) };
    };
    const next = act(replies);
    const changed = next !== replies;
    if (changed) {
      const p = "id" in action ? replies.proposals.find((x) => x.id === action.id) : undefined;
      const accepted = (s: ReplyState) => s.proposals.filter((x) => x.state === "accepted").length;
      offerUndo(undoLabel(action, accepted(next) - accepted(replies)), p && decisionName(p.decision, p.label));
    }
    setReplies(act);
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

  /** Puts a saved brief on screen as it was saved, or none: the landing page with the request being typed. */
  function showBrief(brief: SavedBrief | null, next: BriefView, typed = "") {
    setDemoOpening(false);
    setUndo(null);
    setCurrentId(brief?.id ?? null);
    setBriefTitle(brief?.title ?? null);
    setText(brief?.request ?? typed);
    setResult(brief?.analysis ?? null);
    setEdits(brief?.edits ?? EMPTY_EDITS);
    setReplies(brief?.replies ?? EMPTY_REPLIES);
    setConfirmation(brief?.confirmation ?? EMPTY_CONFIRMATION);
    setReplySample(null);
    setChangeNews(null);
    setReplyOpen(false);
    setError(null);
    setRestored(false);
    if (brief) setMissing(false);
    setView(next);
  }

  /** New request: a new brief. The open one stays on My briefs, so nothing is lost (and nothing to confirm). */
  function startOver() {
    persist(startNewRequest);
    showBrief(null, "review");
    setMissing(false);
  }

  // Each tab names itself in the browser tab; the landing page keeps the page's own title.
  useScreenTitle(result && doc ? viewTitle(view, headerTitle(currentId, briefTitle, doc)) : null);

  // On the landing page: the brief this browser had open last.
  const [dismissed, setDismissed] = useState(false);
  const last = !result && !dismissed ? lastBrief(browserStorage(), readStore(browserStorage()).briefs) : null;

  const restoredNotice = restored && (
    <p role="status" className="mt-6 flex flex-wrap items-center gap-3 self-start rounded-xl print:hidden border border-line bg-white px-4 py-2 text-body">
      Restored your last draft from this browser.
      <button type="button" className="min-h-11 px-2 font-medium text-ink underline-offset-4 hover:underline" onClick={() => setRestored(false)}>
        Dismiss
      </button>
    </p>
  );

  const missingNotice = missing && (
    <p role="alert" data-brief-missing className="mt-6 flex flex-wrap items-center gap-x-3 self-start rounded-xl border border-unclear-line bg-unclear-bg px-4 py-2 text-unclear-fg print:hidden">
      That brief isn’t in this browser. Briefs open only where they were saved.
      <Link href="/briefs" className="inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4">
        My briefs
      </Link>
    </p>
  );

  const saveNotice = saveError && (
    <p role="alert" className="mt-6 self-start rounded-xl border border-out-line bg-out-card px-4 py-3 text-out-fg print:hidden">
      {saveError}
    </p>
  );

  // The grey shape the page came with stays up: plain HTML, so a slow phone builds only the real page.
  if (!result && demoOpening && !error) return <div className="flex w-full flex-1 flex-col" dangerouslySetInnerHTML={{ __html: shape }} />;

  if (!result || !effective || !doc) {
    return (
      <>
      <InputScreen
        text={text}
        onTextChange={setText}
        onExample={() => runExample()}
        onTypeExample={runExample}
        openingExample={openingExample}
        savedBriefs={briefCount}
        last={last}
        onDismissLast={() => {
          forgetLast(browserStorage());
          setDismissed(true);
        }}
        onAnalyze={() => void analyze()}
        onAnalyzeConversation={analyzeConversation}
        onLeaveConversation={() => setError(null)}
        mixedExample={mixedDemo}
        loading={loading}
        error={error}
        notice={
          <>
            {missingNotice}
            {saveNotice}
            {restoredNotice}
          </>
        }
        capWarning={atCap ? { title: atCap.title, updatedAt: atCap.updatedAt } : null}
      />
      </>
    );
  }

  // Meera's brief, once it is shared: her reply to that link.
  const shared = currentId === DEMO_IDS.mixed ? confirmation.shares.at(-1) : undefined;
  const meeraReply = shared && sampleClientReply({ h: shared.version, items: shared.refs }, MEERA);
  // Opened from the judges' page: the way back to the chapter.
  const chapter = result.meta.precomputed && !beside() ? keptChapter() : null;

  // Waiting for you: ordinary updates, and requests after the agreement you haven't answered. One out with the client isn't.
  const asked = new Set(requests.map((v) => v.proposal.id));
  const yours = new Set(waitingForYou(requests).map((v) => v.proposal.id));
  const forYou = replies.proposals.filter((p) => p.state === "pending" && (!asked.has(p.id) || yours.has(p.id)));
  const pending = forYou.length;
  const outLink = confirmation.changeLinks?.findLast((l) => !l.revokedAt && !l.receivedAt && Date.now() < linkExpiry(l.sentAt));
  const onLink = outLink ? requests.filter((v) => v.record?.state === "sent" && outLink.terms.some((t) => t.proposalId === v.proposal.id)) : [];
  const outUrl = outLink?.fragment && onLink.length > 0 ? confirmUrl(window.location.origin, outLink.fragment, outLink.linkId) : null;
  const agreement = agreementOf(confirmation, replies);
  const questions = doc.questions.filter((q) => q.included).length;
  const messageCopied = Boolean(times?.messageCopiedAt);

  /** The questions, on Review. */
  const openQuestions = () => setView("review", () => requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("client-questions")?.scrollIntoView({ block: "start" }))));
  /** The paste box, on Client reply, ready to type in. */
  const openReplyBox = () => {
    setReplyOpen(true);
    setView("reply", () => requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("reply")?.focus())));
  };

  // Reply words on the Review tab: open the Client reply tab at that proposal (unfolding "Reviewed" if it is there).
  const openProposal = (id: string) => {
    setView("reply", () =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          showProposalCard(id);
        }),
      ),
    );
  };

  /** The main action where the screen has no button of its own for it. Review and the Brief bring theirs. */
  function mainAction(): [label: string, go: () => void] | null {
    if (view === "review" || view === "brief") return null;
    const firstPending = forYou[0];
    if (firstPending) return [`Review ${pending} update${pending === 1 ? "" : "s"}`, () => openProposal(firstPending.id)];
    if (view === "reply") {
      if (replies.texts.length > 0) return ["Open the final brief", () => setView("brief")];
      // No reply yet: the box and its own button are right there.
      return null;
    }
    const step = nextStep({ questions, pendingReplies: pending, messageCopied });
    if (step === "send") return ["Go to the questions", openQuestions];
    return step === "reply" ? ["Paste the client’s reply", openReplyBox] : ["Open the final brief", () => setView("brief")];
  }
  /** The Decision history, open, at the foot of the Brief. */
  const openHistory = () =>
    setView("brief", () =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const history = document.querySelector<HTMLDetailsElement>("[data-decision-history]");
          if (!history) return;
          history.open = true;
          history.scrollIntoView({ block: "start" });
          history.querySelector("summary")?.focus({ preventScroll: true });
        }),
      ),
    );
  const dismissNote = () => {
    if (!currentId) return;
    dismissExampleBanner(browserStorage(), currentId);
    setBannerDismissed(currentId);
  };
  const askState = ask.brief === currentId ? ask.state : "closed";
  const docked = wide && askState === "open";
  const setAskState = (state: AskState) => setAsk({ brief: currentId, state });
  const action = mainAction();
  const stages = {
    view,
    status: {
      unclear: unclearCount(effective),
      questions,
      sent: messageCopied || confirmation.shares.length > 0,
      ready: readiness(effective, edits).ready,
      replies: replies.texts.length,
      pending,
      agreed: agreement.stage === "Agreed",
      suggestions: suggestionCount(effective, edits),
    },
    onView: (next: View) => setView(next),
    onSend: openQuestions,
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
    // --bar: how much of the screen's bottom the main action and Ask your brief take, for the toasts above them.
    // data-docked: Ask your brief is open at the right (AskPanel, 380 px wide); from 1280 px the page makes room for it.
    <div data-docked={docked || undefined} className={`flex flex-1 flex-col ${beside() ? "[--bar:4rem]" : "[--bar:7rem]"} lg:[--bar:0rem] ${docked ? "[--dock:380px]" : ""}`}>
      <AppHeader
        project={headerTitle(currentId, briefTitle, doc)}
        onRename={renameOpenBrief}
        onNewRequest={startOver}
        onHowItWorks={requestTour}
        briefCount={briefCount}
        checklist={view === "review" && <ChecklistBar result={effective} onChange={changeProjectType} />}
        wide={wide}
        agreement={
          wide && (
            <Pill tone={STAGE_TONE[agreement.stage]} icon={STAGE_ICONS[agreement.stage]}>
              {agreement.stage}
            </Pill>
          )
        }
        action={
          action && (
            <button type="button" className={btnPrimary} onClick={action[1]}>
              {action[0]} <span aria-hidden>→</span>
            </button>
          )
        }
      />
      {!wide && <StageBar {...stages} />}
      <div className={wide ? `mx-auto flex w-full items-start gap-4 px-6 pt-3 print:block print:p-0 ${docked ? "max-w-[1820px] xl:pr-[404px]" : "max-w-[1440px]"}` : "contents"}>
      {wide && (
        <StageRail
          {...stages}
          onNewBrief={startOver}
          briefCount={briefCount}
          ask={askState}
          onAsk={() => openAsk(setAskState)}
          onHistory={times ? openHistory : undefined}
          onName={(name) => {
            setMyName(name);
            setNameSet((n) => n + 1);
          }}
        />
      )}
      <div className={wide ? "flex min-w-0 flex-1 flex-col pb-40 break-words print:p-0" : "mx-auto flex w-full max-w-[1404px] flex-col px-[3%] pb-40 break-words print:p-0"}>
        {saveNotice}
        {tabFailed && (
          <p role="alert" data-tab-failed className="mt-6 self-start rounded-xl border border-out-line bg-out-card px-4 py-3 text-out-fg print:hidden">
            {TAB_FAILED}
          </p>
        )}
        {restoredNotice}
        {currentId && briefTitle === UNTITLED && replies.texts.length > 0 && titleLater !== currentId && (
          <TitleOffer key={currentId} suggested={suggestTitle(effective, doc)} onSave={renameOpenBrief} onDismiss={() => setTitleLater(currentId)} />
        )}
        <div role="status" className="print:hidden">
          {unseen && view !== "reply" && (
            <button
              type="button"
              data-client-replied
              className="fade-in mt-4 inline-flex min-h-11 items-center gap-x-2.5 rounded-xl border border-ok-dot/40 bg-ok-bg px-4 text-left text-[15px] font-medium text-ok-fg hover:border-ok-dot pointer-fine:min-h-9"
              onClick={() => setView("reply")}
            >
              <span aria-hidden className="size-2 shrink-0 rounded-full bg-ok-dot" />
              <span>
                Client replied · {replySummary(unseen)}{" "}
                <span className="ml-1 whitespace-nowrap underline underline-offset-4">
                  See the reply <span aria-hidden>→</span>
                </span>
              </span>
            </button>
          )}
        </div>
        <div key={view} className={`${moved ? "fade-in " : ""}${wide ? "flex flex-col gap-3 print:gap-0" : "flex flex-col gap-4 pt-3 print:gap-0 print:pt-0"}`}>
          {offerTour && !tour && autoTour.shouldStart(browserStorage()) && (
            <p className="text-sm text-muted print:hidden">
              New here?{" "}
              <button type="button" data-offer-tour className="inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4 pointer-fine:min-h-7" onClick={requestTour}>
                Take the 1-minute tour
              </button>
            </p>
          )}
          {wide && view === "review" && currentId && bannerDismissed !== currentId && !briefNoteDismissed(browserStorage(), currentId) && (
            <BriefNote own={!!result.meta.precomputed} chapter={chapter} parts={noteParts(effective)} onDismiss={dismissNote} />
          )}
          {!wide && chapter && (
            <a href={chapterHref(chapter)} data-story-back className={`${btnQuiet} -my-2 self-start px-0 print:hidden`}>
              <span aria-hidden>←</span>&nbsp;Back to chapter {chapter}
            </a>
          )}
          {!wide && view === "review" && currentId && bannerDismissed !== currentId && showExampleBanner(browserStorage(), currentId) && (
            <ExampleBanner onDismiss={dismissNote} />
          )}
          {result.meta.quick && <QuickCheckNote busy={retrying} error={retryError} onRetry={() => void retryFull()} />}
          {!wide && view === "review" && result.meta.precomputed && <PrecomputedNote />}
          {view === "review" && (
            <ReviewScreen
              wide={wide}
              result={effective}
              title={headerTitle(currentId, briefTitle, doc)}
              doc={doc}
              dispatch={dispatch}
              replySentences={replies.sentences}
              onMessageCopied={messageWasCopied}
              onChooseYou={chooseYou}
              proposals={replies.proposals}
              requests={asked}
              onOpenProposal={openProposal}
              edits={edits}
              onOpenSuggestions={() => setView("suggestions")}
              onReplyAction={replyAction}
              pendingReplies={pending}
              messageCopied={messageCopied}
              onOpenReply={() => {
                setView("reply");
                setReplyOpen(pending === 0);
              }}
              onOpenBrief={() => setView("brief")}
            />
          )}
          {view === "suggestions" && <SuggestionsScreen result={effective} edits={edits} dispatch={dispatch} />}
          {view === "reply" && (
            <ReplyScreen
              result={effective}
              reply={{
                replies,
                waitingForReply,
                replyOpen,
                onReplyOpenChange: setReplyOpen,
                onMatchReply: matchClientReply,
                onReplyAction: replyAction,
                onOpenBrief: () => setView("brief"),
                ...(stamped.agreed && {
                  changes: {
                    views: requests,
                    agreed: stamped.agreed,
                    news: changeNews,
                    message: outUrl
                      ? {
                          url: outUrl,
                          message: changeMessage(onLink.map((v) => ({ view: v, terms: v.record! })), stamped.agreed, outUrl),
                          subject: `${headerTitle(currentId, briefTitle, doc).replace(/[.\s]+$/, "")} · please approve`,
                          numbers: `${onLink.length > 1 ? "Changes" : "Change"} ${onLink.map((v) => v.n).join(" and ")}`,
                          until: formatDay(new Date(linkExpiry(outLink!.sentAt)).toISOString()),
                          seen: !!outLink!.seenAt,
                        }
                      : null,
                    ...changeActions,
                    onRequest: (sentenceId: string) => (setUndo(null), setReplies((prev) => asRequest(prev, sentenceId))),
                  },
                }),
                sampleReply: (currentId === DEMO_IDS.changes && !isRepeatedReply(LATER_MESSAGE, replies.texts) ? LATER_MESSAGE : undefined) ?? meeraReply ?? replySample ?? (isExampleRequest(text) ? SAMPLE_REPLY : undefined),
                onSampleFilled: () => sendTourEvent({ type: "sampleFilled" }),
                tourCommand: replyCommand,
              }}
            />
          )}
          {view === "brief" && (
            <BriefScreen
              key={nameSet}
              wide={wide}
              onAskClient={openQuestions}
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
              history={
                times
                  ? buildDecisionHistory(
                      times,
                      replies,
                      stamped.replies,
                      choicesMade(effective.items, edits).map((c) => ({ title: `Chose ${sourceLabel([...effective.sentences, ...replies.sentences], c.kept.sentenceId)} over ${c.over.map((o) => sourceLabel([...effective.sentences, ...replies.sentences], o.sentenceId)).join(", ")} · ${decisionName(c.kept.decision, c.kept.label)} · by you`, at: c.at })),
                      changeEvents(stamped),
                    )
                  : undefined
              }
              replyState={replies}
              saved={times ? { createdAt: times.createdAt, ...(times.lastReplyAt && { lastReplyAt: times.lastReplyAt }) } : undefined}
              confirmation={{
                agreement,
                onShare: shareForConfirmation,
                ...(myName !== null && { from: myName }),
                ...(sampleBy ? { by: sampleBy } : { onName: saveName }),
                link: linkStatus(confirmation.shares),
                reminder: reminderFor(confirmation.shares),
                state: stamped,
                changes: changeTable(stamped, requests),
                onStop: stopLinks,
                record,
              }}
            />
          )}
        </div>
      </div>
      </div>
      <AskBrief
        key={`ask-${currentId}`}
        state={askState}
        onState={setAskState}
        // Beside the client's page the frame is small: the brief has the room, and no button lies over it.
        floating={!wide && !beside()}
        book={readBook}
        onOpenLine={openLine}
        onOpenReview={() => setView("review")}
        onAddQuestion={(question) => dispatch({ type: "addQuestion", text: question })}
        raised={undo !== null}
      />
      {undo && <UndoToast key={undo.n} strip={beside()} label={undo.label} onUndo={undoLast} onDone={() => setUndo(null)} />}
    </div>
  );
}

"use client";

import { AlignLeft, Image, MessagesSquare, Mic, type Icon } from "@/components/icons";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChatChoice } from "@/components/ChatChoice";
import { UndoToast } from "@/components/UndoToast";
import { btnPrimary, btnQuiet, btnSecondary, card, monoLabel, pageTitle, PrecomputedNote, Wordmark } from "@/components/ui";
import {
  buildConversation,
  conversationSummary,
  editConversation,
  extendConversation,
  repeatedMessages,
  type ConversationEdit,
  type ConversationMessage,
  type ConversationPart,
} from "@/lib/conversation";
import { OFFLINE } from "@/lib/api-client";
import { CHAT_ACCEPT, EXPORT_ERRORS, exportedMessages, MAX_EXPORT_BYTES, parseWhatsAppExport, sentAt, type WhatsAppExport } from "@/lib/whatsapp-export";
import { audioSeconds, readScreenshotBubbles, transcribeVoiceNote } from "@/lib/conversation-client";
import { bubble, ChatViewToggle, useChatView, Waveform } from "@/components/ChatView";
import { HiddenContacts } from "@/components/HiddenContacts";
import { CONTACTS_HIDDEN, hiddenContacts } from "@/lib/contact-mask";
import { demoConversation } from "@/lib/demo-precomputed";
import { useScreenTitle } from "@/lib/screen-title";
import { SCREENSHOT_TYPES } from "@/lib/screenshot-limits";
import { AUDIO_ACCEPT, DEVANAGARI_FLAG, hasDevanagari, MAX_SCREENSHOTS } from "@/lib/transcribe-limits";

/** One thing added: a transcribed voice note or a read screenshot, with what the reader said about it. */
export interface AddedPart {
  part: ConversationPart;
  /** "0:18 · written out by Sarvam", "4 messages". */
  detail: string;
  /** The voice note itself, kept in this page only so it can be played while the words are checked. */
  audio?: File;
}

export const DEMO_FILES = {
  voice: "/demo/voice-note.wav",
  screenshots: ["/demo/chat-1.png", "/demo/chat-2.png", "/demo/chat-3.png"],
};

const ENGINE_NAMES = { sarvam: "Sarvam", gemini: "Gemini" } as const;

export async function fetchFile(url: string, name: string, type: string): Promise<File> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Couldn't load the example file ${name}.`);
  return new File([await res.blob()], name, { type });
}

const sampleVoice = () => fetchFile(DEMO_FILES.voice, "voice-note.wav", "audio/wav");
const sampleScreenshots = () => Promise.all(DEMO_FILES.screenshots.map((url, i) => fetchFile(url, `chat-${i + 1}.png`, "image/png")));

/** "0:18" */
const clock = (seconds: number) => `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, "0")}`;

/** "0:18 · written out by Sarvam" */
export const voiceDetail = (seconds: number | null, engine: keyof typeof ENGINE_NAMES) => [seconds ? clock(seconds) : null, `written out by ${ENGINE_NAMES[engine]}`].filter(Boolean).join(" · ");

const ofKind = (parts: readonly AddedPart[], kind: ConversationPart["kind"]) => parts.filter((p) => p.part.kind === kind);

/** V1, V2…, SS1–SS3 and WA: the name a part has on the evidence. */
export function partName(parts: readonly AddedPart[], index: number): string {
  const { kind } = parts[index].part;
  if (kind === "whatsapp") return "WA";
  return `${kind === "voice" ? "V" : "SS"}${ofKind(parts.slice(0, index + 1), kind).length}`;
}

/**
 * A voice note, up to 3 screenshots and the request box, combined into one
 * ordered list for "Check the conversation". Nothing is analysed until the
 * freelancer presses "Analyze" there.
 */
export function useMixedConversation({ text, autoExample = 0 }: {
  /** The request box: included as typed lines (T1, T2…) before the other parts when it has text. */
  text: string;
  /** The judges' page: a new number starts the mixed example once. */
  autoExample?: number;
}) {
  const [parts, setParts] = useState<AddedPart[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  // A WhatsApp export with more than one name: waiting for "Which one is your client?".
  const [chat, setChat] = useState<WhatsAppExport | null>(null);
  // The mixed example, exactly as saved: any change to it is read by the live AI.
  const [precomputed, setPrecomputed] = useState(false);
  const [messages, setMessagesState] = useState<ConversationMessage[]>([]);
  const [deleted, setDeleted] = useState<{ n: number; message: ConversationMessage; precomputed: boolean } | null>(null);
  // The latest list, also for an edit made on blur just before "Analyze" is clicked.
  const latest = useRef<ConversationMessage[]>([]);
  // What that list was built from, so adding one more thing keeps the fixes already made.
  const built = useRef<{ text: string; parts: AddedPart[]; ids: string[] } | null>(null);

  const setMessages = (next: ConversationMessage[]) => {
    latest.current = next;
    setMessagesState(next);
  };

  async function addVoice(file: File, list: AddedPart[]): Promise<AddedPart[] | null> {
    setBusy("Writing out the voice note…");
    const seconds = await audioSeconds(file);
    const outcome = await transcribeVoiceNote(file, fetch, seconds);
    setBusy(null);
    if (!outcome.ok) {
      setError(outcome.error);
      return null;
    }
    const next = [...list, { part: { kind: "voice" as const, transcript: outcome.text }, detail: voiceDetail(seconds, outcome.engine), audio: file }];
    setParts(next);
    return next;
  }

  async function addScreenshots(files: File[], list: AddedPart[]): Promise<AddedPart[] | null> {
    let next = list;
    const room = Math.max(0, MAX_SCREENSHOTS - ofKind(next, "screenshot").length);
    if (files.length > room) setError(`Up to ${MAX_SCREENSHOTS} screenshots: ${room === 0 ? "remove one to add another" : `only the first ${room === 1 ? "one was" : `${room} were`} added`}.`);
    for (const file of files.slice(0, room)) {
      setBusy(`Reading screenshot ${ofKind(next, "screenshot").length + 1}…`);
      const outcome = await readScreenshotBubbles(file);
      if (!outcome.ok) {
        setBusy(null);
        setError(outcome.error);
        // The ones already read stay.
        return next === list ? null : next;
      }
      const n = outcome.bubbles.length;
      next = [...next, { part: { kind: "screenshot", bubbles: outcome.bubbles }, detail: `${n} message${n === 1 ? "" : "s"}` }];
      setParts(next);
    }
    setBusy(null);
    return next === list ? null : next;
  }

  /** The chat's messages join the parts, once the client is known. */
  function withChat(file: WhatsAppExport, client: string, list: AddedPart[]): AddedPart[] {
    const { messages: kept, left } = exportedMessages(file, client);
    const detail = [
      `${kept.length} message${kept.length === 1 ? "" : "s"}`,
      left > 0 && `the latest; ${left} earlier left out`,
      file.skipped > 0 && `${file.skipped} photo, voice or deleted skipped`,
    ].filter(Boolean).join(" · ");
    const next = [...list, { part: { kind: "whatsapp" as const, messages: kept }, detail }];
    setParts(next);
    return next;
  }

  /** WhatsApp's "Export chat" file: read here, never uploaded. Two names or more: you say who the client is. */
  async function addChat(file: File, list: AddedPart[]): Promise<AddedPart[] | null> {
    const problem = (e: keyof typeof EXPORT_ERRORS) => {
      setError(EXPORT_ERRORS[e]);
      return null;
    };
    if (ofKind(list, "whatsapp").length > 0) return problem("second");
    let raw: string;
    if (/\.zip$/i.test(file.name)) {
      // Only for a .zip, so its reader isn't part of the page's first load.
      const zip = await import("@/lib/whatsapp-zip").catch(() => null);
      if (!zip) {
        setError(OFFLINE);
        return null;
      }
      const inside = await zip.chatFromZip(file);
      if ("error" in inside) return problem(inside.error);
      raw = inside.text;
    } else {
      if (file.size > MAX_EXPORT_BYTES) return problem("too_large");
      raw = await file.text();
    }
    const read = parseWhatsAppExport(raw);
    if (!read) return problem("not_whatsapp");
    if (read.names.length === 0) return problem("empty");
    if (read.names.length === 1) return withChat(read, read.names[0], list);
    setChat(read);
    return null;
  }

  function chooseClient(name: string) {
    if (!chat) return;
    const list = withChat(chat, name, parts);
    setChat(null);
    if (checking) build(list, built.current?.text ?? text);
  }

  /** The list for these parts: extended when they only add to the last one, built again otherwise. */
  function build(list: AddedPart[], typed: string) {
    const all = buildConversation([...(typed.trim() ? [{ kind: "text" as const, text: typed }] : []), ...list.map((p) => p.part)]);
    const before = built.current;
    const extends_ = before !== null && before.text === typed && before.parts.every((p, i) => p === list[i]);
    setMessages(extends_ ? extendConversation(latest.current, before.ids, all) : all);
    built.current = { text: typed, parts: list, ids: all.map((m) => m.id) };
  }

  /** Images are screenshots, a .txt or .zip is a WhatsApp chat, anything else a voice note (the readers check type and size). */
  async function add(files: File[]) {
    setError(null);
    setPrecomputed(false);
    setDeleted((d) => d && { ...d, precomputed: false });
    const images = files.filter((f) => f.type.startsWith("image/"));
    let list = parts;
    const chats = files.filter((f) => /\.(?:txt|zip)$/i.test(f.name));
    for (const file of chats) list = (await addChat(file, list)) ?? list;
    for (const file of files.filter((f) => !images.includes(f) && !chats.includes(f))) list = (await addVoice(file, list)) ?? list;
    if (images.length) list = (await addScreenshots(images, list)) ?? list;
    // On the check page the new messages join the list at its end.
    if (checking && list !== parts) build(list, built.current?.text ?? text);
  }

  /** The mixed example from its saved reading (demo-precomputed.ts): no AI call, so it works when the AI is down. */
  async function openSavedExample(): Promise<boolean> {
    const saved = await demoConversation();
    if (!saved) return false;
    // Only for Play: the example works without it.
    const voice = await sampleVoice().catch(() => null);
    const list: AddedPart[] = saved.parts.map((part) => ({
      part,
      detail: part.kind === "voice" ? voiceDetail(saved.seconds, saved.engine) : part.kind === "screenshot" ? `${part.bubbles.length} messages` : "",
      ...(part.kind === "voice" && voice && { audio: voice }),
    }));
    setParts(list);
    setPrecomputed(true);
    setBusy(null);
    build(list, "");
    setChecking(true);
    return true;
  }

  /** "Use a sample": the voice note or the screenshots alone, through the same path as an upload. */
  async function addSample(kind: "voice" | "screenshots") {
    setError(null);
    try {
      setBusy("Loading the sample…");
      const files = await (kind === "voice" ? sampleVoice() : sampleScreenshots());
      await add([files].flat());
    } catch (e) {
      setBusy(null);
      setError(e instanceof Error ? e.message : "Couldn't load the sample.");
    }
  }

  async function tryExample() {
    setError(null);
    setChecking(false);
    setPrecomputed(false);
    setParts([]);
    try {
      setBusy("Loading the mixed example…");
      if (await openSavedExample()) return;
      const voice = await sampleVoice();
      const images = await sampleScreenshots();
      const withVoice = await addVoice(voice, []);
      if (!withVoice) return;
      const all = await addScreenshots(images, withVoice);
      if (!all || all.length < 1 + images.length) return;
      // The example ignores the request box: the conversation is the voice note and the screenshots.
      build(all, "");
      setChecking(true);
    } catch (e) {
      setBusy(null);
      setError(e instanceof Error ? e.message : "Couldn't load the mixed example.");
    }
  }

  // The judges' page asks for the example: run it once per request (the uploads are the external system here).
  const started = useRef(0);
  useEffect(() => {
    if (!autoExample || started.current === autoExample) return;
    started.current = autoExample;
    void tryExample();
  });

  return {
    parts,
    busy,
    error,
    checking,
    messages,
    latest,
    chatNames: chat?.names ?? null,
    chooseClient,
    cancelChat: () => setChat(null),
    add,
    addSample,
    tryExample,
    remove: (index: number) => {
      setPrecomputed(false);
      setParts(parts.filter((_, i) => i !== index));
    },
    precomputed,
    /** The message just deleted, for "Undo". */
    deleted,
    undoDelete: () => {
      if (!deleted) return;
      setMessages(editConversation(latest.current, { type: "restore", id: deleted.message.id, message: deleted.message }));
      if (deleted.precomputed) setPrecomputed(true);
      setDeleted(null);
    },
    forgetDeleted: () => setDeleted(null),
    edit: (e: ConversationEdit) => {
      const message = e.type === "delete" ? latest.current.find((m) => m.id === e.id) : undefined;
      // Any other edit after a delete: the example is no longer as saved, so Undo can't say it is.
      setDeleted((d) => (message ? { n: (d?.n ?? 0) + 1, message, precomputed } : d && { ...d, precomputed: false }));
      const next = editConversation(latest.current, e);
      // A box left as it was changes nothing.
      if (JSON.stringify(next) !== JSON.stringify(latest.current)) setPrecomputed(false);
      setMessages(next);
    },
    check: () => {
      setError(null);
      build(parts, text);
      setChecking(true);
    },
    close: () => {
      setError(null);
      setDeleted(null);
      setChecking(false);
    },
  };
}

/** A small line icon for a source (24px grid, currentColor). */
const SOURCE_ICONS: Record<ConversationPart["kind"], Icon> = { voice: Mic, screenshot: Image, whatsapp: MessagesSquare, text: AlignLeft };
export function SourceIcon({ kind }: { kind: ConversationPart["kind"] }) {
  const Icon = SOURCE_ICONS[kind];
  return <Icon aria-hidden className="size-4 shrink-0" />;
}

/** A link inside a line of text: a tall target that doesn't push the lines apart. */
const rowLink = "-my-3 inline-block py-3 font-medium underline underline-offset-2 disabled:opacity-40 pointer-fine:my-0 pointer-fine:py-0";

/** Plays the voice note, so the words can be checked against it. */
export function PlayButton({ file, name }: { file: File; name: string }) {
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(
    () => () => {
      if (!audio.current) return;
      audio.current.pause();
      URL.revokeObjectURL(audio.current.src);
      audio.current = null;
    },
    [file],
  );
  function toggle() {
    if (!audio.current) {
      const el = new Audio(URL.createObjectURL(file));
      el.onplay = () => setPlaying(true);
      el.onpause = () => setPlaying(false);
      el.onended = () => setPlaying(false);
      audio.current = el;
    }
    if (playing) audio.current.pause();
    else audio.current.play().catch(() => setPlaying(false));
  }
  return (
    <button type="button" className={rowLink} aria-label={`${playing ? "Pause" : "Play"} ${name}`} onClick={toggle}>
      {playing ? "Pause" : "Play"}
    </button>
  );
}

/** "1 voice note and 3 screenshots" */
function sentenceList(summary: string): string {
  const items = summary.split(" · ");
  return items.length < 2 ? summary : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

const moveButton =
  "inline-flex size-11 items-center justify-center rounded-md border border-line bg-white text-[10px] text-ink hover:bg-field disabled:cursor-not-allowed disabled:opacity-30 pointer-fine:h-[22px] pointer-fine:w-[26px]";

/**
 * "Check the conversation", a page of its own: fix the text, flip the speaker,
 * move or delete a message. Sources never change.
 */
export function CheckConversation({
  messages,
  parts = [],
  disabled = false,
  busy = null,
  status,
  precomputed = false,
  onEdit,
  deleted = null,
  onUndoDelete,
  onDeleteDone,
  onAnalyze,
  onAdd,
  onClose,
  chatNames = null,
  onChooseClient,
  onCancelChat,
}: {
  /** A WhatsApp export waiting for "Which one is your client?". */
  chatNames?: readonly string[] | null;
  onChooseClient?: (name: string) => void;
  onCancelChat?: () => void;
  /** The mixed example as saved: labelled, and analysed without an AI call. */
  precomputed?: boolean;
  messages: readonly ConversationMessage[];
  /** What was added, for the Sources card and Play. */
  parts?: readonly AddedPart[];
  disabled?: boolean;
  /** "Reading screenshot 2…" while something more is being added. */
  busy?: string | null;
  /** The analysis' progress or error. */
  status?: ReactNode;
  onEdit: (e: ConversationEdit) => void;
  deleted?: { n: number; message: ConversationMessage } | null;
  onUndoDelete?: () => void;
  onDeleteDone?: () => void;
  onAnalyze: () => void;
  onAdd?: (files: File[]) => void;
  onClose?: () => void;
}) {
  const [showRepeated, setShowRepeated] = useState(false);
  const [view, setView] = useChatView();
  const chatting = view === "chat";
  useScreenTitle("Check the conversation");
  const words = messages.map((m) => m.text).join("\n");
  // Not on the saved example: nothing of it is sent.
  const contacts = precomputed ? "" : hiddenContacts(words);
  const devanagari = messages.some((m) => hasDevanagari(m.text));
  const clientLines = messages.filter((m) => m.speaker === "client").length;
  const typed = messages.filter((m) => m.kind === "text").length;
  const voices = ofKind(parts, "voice");
  const shots = ofKind(parts, "screenshot").length;
  const chat = ofKind(parts, "whatsapp")[0];
  const repeated = repeatedMessages(parts.map((p) => p.part));
  const off = disabled || busy !== null;

  const heading = useRef<HTMLHeadingElement | null>(null);
  // A new page to the reader: start at its top, with the title focused for screen readers.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div data-check-conversation className="flex flex-1 flex-col">
      {deleted && !off && <UndoToast key={deleted.n} label="Message deleted" onUndo={() => onUndoDelete?.()} onDone={() => onDeleteDone?.()} />}
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2.5 sm:px-6">
          <Wordmark size="md" />
          {onClose && (
            <button type="button" className={btnQuiet} disabled={off} onClick={onClose}>
              <span aria-hidden className="mr-1.5">←</span> Back<span className="max-sm:sr-only">&nbsp;to your message</span>
            </button>
          )}
          <a href="/judges" className={`${btnSecondary} ml-auto text-sm`}>
            For judges
          </a>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1320px] px-4 pt-8 pb-16 break-words sm:px-[3%]">
        <h1 ref={heading} tabIndex={-1} className={`${pageTitle} text-[38px] leading-[1.1] outline-none! sm:text-[46px]`}>
          Check the conversation
        </h1>
        {precomputed && <PrecomputedNote className="mt-3" />}
        <p className="mt-2 text-[15px] leading-relaxed text-muted">
          {messages.length > 0 && `${sentenceList(conversationSummary(messages))}, combined in order. `}
          Fix anything before it’s analysed: nothing here is a requirement yet.
        </p>

        <div className="mt-5 grid items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
          <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <section aria-labelledby="sources-heading" className={`${card} flex flex-col gap-3 p-4`}>
              <h2 id="sources-heading" className={`${monoLabel} text-muted`}>
                Sources
              </h2>
              <ul className="flex flex-col gap-3">
                {typed > 0 && <Source kind="text" title="Typed text" detail={`${typed} line${typed === 1 ? "" : "s"} from the request box`} />}
                {voices.map((p, i) => (
                  <Source key={i} kind="voice" title={`V${i + 1} · Voice note`} detail={p.detail} />
                ))}
                {chat && <Source kind="whatsapp" title="WA · WhatsApp chat" detail={chat.detail} />}
                {shots > 0 && (
                  <Source kind="screenshot" title={shots === 1 ? "SS1 · Screenshot" : `SS1–SS${shots} · Screenshots`} detail={shots === 1 ? "1 image" : "in the order you added them"} />
                )}
              </ul>
              {repeated.length > 0 && (
                <div data-repeated className="rounded-lg bg-field px-3 py-2.5 text-sm leading-relaxed text-body">
                  {repeated.length} repeated message{repeated.length === 1 ? "" : "s"} removed where screenshots overlapped.{" "}
                  <button type="button" className={`${rowLink} text-ink`} aria-expanded={showRepeated} onClick={() => setShowRepeated(!showRepeated)}>
                    {showRepeated ? "Hide" : "Show"}
                  </button>
                  {showRepeated && (
                    <ul className="mt-1.5 flex flex-col gap-1 border-t border-line-soft pt-1.5 text-muted">
                      {repeated.map((r) => (
                        <li key={r.source}>
                          {r.source}: “{r.text}”
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>
            <section className={`${card} p-4`}>
              <h2 className="text-sm font-semibold text-ink">What happens next</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-body">
                Client lines become evidence. Your lines are context only. Later messages can replace earlier ones.
              </p>
            </section>
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            {devanagari && (
              <p role="status" className="rounded-xl border border-unclear-line bg-unclear-bg px-4 py-3 text-sm text-unclear-fg">
                {DEVANAGARI_FLAG}
              </p>
            )}
            <div className={`${card} overflow-hidden`}>
              <div className="flex items-center justify-end border-b border-line-soft px-2">
                <ChatViewToggle view={view} onChange={setView} />
              </div>
              <ol className={chatting ? "flex flex-col gap-3 px-3 py-4 sm:px-4" : "divide-y divide-line-soft"}>
                {messages.map((m, i) => {
                  const you = m.speaker === "you";
                  const audio = m.kind === "voice" ? voices[Number(m.source.slice(1)) - 1]?.audio : undefined;
                  const field = `message-${i}`;
                  return (
                    <li
                      key={m.id}
                      data-message={m.source}
                      data-bubble={chatting ? (you ? "you" : "client") : undefined}
                      className={
                        chatting
                          ? // The same controls in both views, in the same order for the keyboard: above the bubble here, beside the line there.
                            `grid w-[93%] max-w-[42rem] sm:w-full grid-cols-[auto_auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 ${you ? "self-end" : "self-start"}`
                          : `grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 px-4 py-3 ${m.kind === "voice" ? "bg-[#fffaf0]" : ""}`
                      }
                    >
                      <span className={`flex gap-0.5 ${chatting ? "" : "sm:row-span-2 pointer-fine:flex-col"}`}>
                        <button type="button" className={moveButton} disabled={off || i === 0} aria-label={`Move ${m.source} up`} onClick={() => onEdit({ type: "move", id: m.id, by: -1 })}>
                          ▲
                        </button>
                        <button type="button" className={moveButton} disabled={off || i === messages.length - 1} aria-label={`Move ${m.source} down`} onClick={() => onEdit({ type: "move", id: m.id, by: 1 })}>
                          ▼
                        </button>
                      </span>
                      <button
                        type="button"
                        title="Click to switch who said this"
                        aria-label={`Speaker: ${you ? "You" : "Client"}. Switch`}
                        className={`inline-flex min-h-11 w-16 items-center justify-center rounded-full text-[13px] font-medium hover:ring-1 hover:ring-line-strong disabled:opacity-40 pointer-fine:min-h-6 ${you ? "bg-missing-bg text-missing-fg" : "bg-ok-bg text-ok-fg"}`}
                        disabled={off}
                        onClick={() => onEdit({ type: "flip", id: m.id })}
                      >
                        {you ? "You" : "Client"}
                      </button>
                      <span className="col-start-4 flex items-center justify-end gap-1">
                        <span className="rounded-md bg-missing-bg px-1.5 py-0.5 text-xs font-medium text-muted">{m.source}</span>
                        <button
                          type="button"
                          className="inline-flex size-11 items-center justify-center rounded-md text-base text-muted hover:bg-field hover:text-ink disabled:opacity-40 pointer-fine:size-6"
                          disabled={off}
                          title="Delete this message"
                          aria-label={`Delete ${m.source}`}
                          onClick={() => onEdit({ type: "delete", id: m.id })}
                        >
                          <span aria-hidden>×</span>
                        </button>
                      </span>
                      <div className={`col-span-4 row-start-2 min-w-0 ${chatting ? bubble(you) : "sm:col-span-1 sm:col-start-3 sm:row-start-1"}`}>
                        {chatting && m.kind === "voice" && (
                          <span className="mb-1 flex items-center gap-2">
                            <Mic aria-hidden className="size-4 shrink-0 text-muted" />
                            <Waveform />
                          </span>
                        )}
                        <textarea
                          id={field}
                          aria-label={`Text of ${m.source}`}
                          className={`-mx-2 -my-0.5 block field-sizing-content w-[calc(100%+1rem)] resize-none rounded-md border border-transparent bg-transparent px-2 py-0.5 text-[15px] leading-relaxed hover:border-line focus:border-line-strong focus:bg-white ${you ? "text-muted" : "text-ink"}`}
                          rows={Math.max(1, Math.ceil(m.text.length / 80))}
                          defaultValue={m.text}
                          disabled={off}
                          onBlur={(e) => {
                            if (e.currentTarget.value !== m.text) onEdit({ type: "text", id: m.id, text: e.currentTarget.value });
                          }}
                        />
                        {m.at && <p className="mt-0.5 text-[13px] text-muted">{sentAt(m.at)}</p>}
                        {m.kind === "voice" && (
                          <p className="mt-0.5 text-[13px] text-unclear-fg">
                            Transcript · check the words before analysing <span aria-hidden>·</span>{" "}
                            <button type="button" className={rowLink} disabled={off} aria-label={`Edit ${m.source}`} onClick={() => document.getElementById(field)?.focus()}>
                              Edit
                            </button>
                            {audio && (
                              <>
                                {" "}
                                <span aria-hidden>·</span> <PlayButton file={audio} name={m.source} />
                              </>
                            )}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
              <div className="flex flex-wrap items-center gap-3 border-t border-line-soft bg-[#fcfbf9] px-4 py-3.5">
                <p className="mr-auto text-sm text-muted">
                  {messages.length} message{messages.length === 1 ? "" : "s"} · {clientLines} from the client · {messages.length - clientLines} yours (context only)
                </p>
                {onAdd && (
                  <label className={`${btnSecondary} cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink ${off ? "pointer-events-none opacity-50" : ""}`}>
                    Add another
                    <input
                      type="file"
                      multiple
                      accept={`${SCREENSHOT_TYPES.join(",")},${AUDIO_ACCEPT},${CHAT_ACCEPT}`}
                      className="sr-only"
                      disabled={off}
                      aria-label="Add another voice note, screenshot or WhatsApp chat"
                      onChange={(e) => {
                        const files = [...(e.currentTarget.files ?? [])];
                        e.currentTarget.value = "";
                        if (files.length) onAdd(files);
                      }}
                    />
                  </label>
                )}
                {contacts ? (
                  <HiddenContacts text={words} className="order-last basis-full text-[13px] font-medium text-ink" />
                ) : (
                  <p className="order-last basis-full text-[13px] text-muted">{CONTACTS_HIDDEN} in this text.</p>
                )}
                {clientLines === 0 && !busy && (
                  <p id="needs-client" role="status" className="w-full text-sm font-medium text-unclear-fg">
                    Mark at least one line as Client to analyze it.
                  </p>
                )}
                <button type="button" data-analyze-conversation className={btnPrimary} disabled={off || clientLines === 0} aria-describedby={clientLines === 0 ? "needs-client" : undefined} onClick={onAnalyze}>
                  Looks right · Analyze <span aria-hidden>→</span>
                </button>
              </div>
            </div>
            {chatNames && onChooseClient && onCancelChat && <ChatChoice names={chatNames} onPick={onChooseClient} onCancel={onCancelChat} />}
            {busy && <Busy>{busy}</Busy>}
            {status}
          </div>
        </div>
      </div>
    </div>
  );
}

function Source({ kind, title, detail }: { kind: ConversationPart["kind"]; title: string; detail: string }) {
  return (
    <li className="flex items-center gap-3">
      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-missing-bg text-missing-fg">
        <SourceIcon kind={kind} />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-ink">{title}</span>
        <span className="block text-[13px] text-muted">{detail}</span>
      </span>
    </li>
  );
}

/** A pulsing dot and what is happening. */
export function Busy({ children }: { children: ReactNode }) {
  return (
    <p role="status" aria-live="polite" className="flex items-center gap-3 text-[15px] text-body">
      <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-ink" />
      {children}
    </p>
  );
}

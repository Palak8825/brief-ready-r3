import { amountsIn } from "./amounts";
import type { BriefEdits } from "./brief-doc";
import { decisionRows, rowValueShown, type DecisionKey, type DecisionRow } from "./brief-document";
import { sourceLabel } from "./conversation";
import { hiddenContactCount, hiddenContacts } from "./contact-mask";
import { typeDecisionName, typeOf, type ProjectType } from "./project-type";
import type { Decision } from "./schema";
import { upperFirst } from "./shown-value";
import { parkedKind } from "./status";
import type { AnalyzeResponse } from "./types";

/**
 * The top of Review in one look: where the words came from, the few facts a
 * price needs, and how much is settled. Display only: every value is read from
 * the same rows as the Brief, so the two can't disagree.
 */

export type SourceChip = { kind: "voice" | "screenshot" | "whatsapp" | "text"; label: string };
export type TileState = "settled" | "unclear" | "later" | "missing";

export interface FactTile {
  key: DecisionKey;
  name: string;
  state: TileState;
  /** What the brief says; null when nothing was said. */
  value: string | null;
  /** The client's words, or what is known about them when the value already is their words. */
  words: string | null;
  /** `words` is a quote. */
  quoted: boolean;
}

export interface Glance {
  sources: SourceChip[];
  /** Contacts hidden before analysis: how many, and which kinds. */
  hidden: { count: number; what: string } | null;
  tiles: FactTile[];
  bar: { settled: number; later: number; unclear: number; total: number; line: string };
}

const TILES: Record<ProjectType, readonly DecisionKey[]> = {
  website: ["pages", "launch_date", "payment", "budget"],
  mobile_app: ["platforms", "core_screens", "launch_date", "budget"],
  logo: ["logo_deliverables", "launch_date", "budget"],
};

/** Shorter than the row's own name, to fit a tile. */
const SHORT: Partial<Record<DecisionKey, string>> = { launch_date: "Launch" };

function sourcesOf(analysis: Pick<AnalyzeResponse, "sentences">): SourceChip[] {
  const seen = new Map<string, SourceChip>();
  for (const { source } of analysis.sentences) {
    const [head] = (source ?? "").split("·");
    const chip: SourceChip = /^V\d+$/.test(head)
      ? { kind: "voice", label: head }
      : /^SS\d+$/.test(head)
        ? { kind: "screenshot", label: head }
        : head === "WA"
          ? { kind: "whatsapp", label: "WA" }
          : { kind: "text", label: "Text" };
    if (!seen.has(chip.label)) seen.set(chip.label, chip);
  }
  return [...seen.values()];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const CURRENCY = /[₹$€£]|\b(?:rs|inr|rupees?|rupaye?|usd|dollars?|eur|euros?|gbp|pounds?|aed|dirhams?)\b/i;
/** "around 30k" → "Around ₹30k", "8000" → "₹8,000": an amount the client gave without a currency is in rupees. A value you typed stays as typed. */
function rupees(value: string): string {
  const at = CURRENCY.test(value) ? undefined : amountsIn(value).find((a) => /\d/.test(value[a.start]));
  return at ? upperFirst(`${value.slice(0, at.start)}₹${value.slice(at.start)}`).replace(/\b\d{4,7}\b/g, (n) => Number(n).toLocaleString("en-IN")) : value;
}

function tileOf(row: DecisionRow, analysis: AnalyzeResponse, sentences: Parameters<typeof sourceLabel>[0]): FactTile {
  const items = (analysis.checklist.find((r) => r.decision === row.key)?.itemIds ?? []).flatMap((id) => analysis.items.find((i) => i.id === id) ?? []);
  const later = row.status === "Unclear" && items.length > 0 && items.every((i) => parkedKind(i));
  const state: TileState = row.status === "Missing" ? "missing" : row.status === "Unclear" ? (later ? "later" : "unclear") : "settled";
  const said = row.quote ?? row.clientSaid[0] ?? (state === "settled" ? null : (items.at(-1)?.quote ?? null));
  const value = rowValueShown(row) ?? (state === "missing" ? null : said);
  const base = { key: row.key, name: typeDecisionName(row.key as Decision, typeOf(analysis)) ?? SHORT[row.key] ?? row.name, state, value: value && row.key === "budget" && !/by you$/.test(row.status) ? rupees(value) : value };
  if (state === "missing") return { ...base, words: "Not said yet", quoted: false };
  if (said && !(value && same(said, value))) return { ...base, words: said, quoted: true };
  const from = row.sources[0] ?? items.at(-1)?.sentenceId;
  return { ...base, words: said ? `Their words${from ? `, ${sourceLabel(sentences, from)}` : ""}` : row.status, quoted: false };
}

export function atAGlance(analysis: AnalyzeResponse, edits: Pick<BriefEdits, "decisions" | "suggestions">, toAsk: number, replySentences: AnalyzeResponse["sentences"] = []): Glance {
  const rows = decisionRows(analysis, edits);
  const text = analysis.sentences.map((s) => s.text).join("\n");
  const count = analysis.meta.precomputed ? 0 : hiddenContactCount(text);
  const byId = new Map(analysis.items.map((i) => [i.id, i]));
  const open = analysis.checklist.filter((r) => r.state === "Unclear");
  const later = open.filter((r) => r.itemIds.length > 0 && r.itemIds.every((id) => byId.has(id) && parkedKind(byId.get(id)!))).length;
  const { num, den } = analysis.resolution;
  return {
    sources: sourcesOf(analysis),
    hidden: count ? { count, what: hiddenContacts(text) } : null,
    tiles: TILES[typeOf(analysis)].flatMap((key) => {
      const row = rows.find((r) => r.key === key);
      return row ? [tileOf(row, analysis, [...analysis.sentences, ...replySentences])] : [];
    }),
    bar: { settled: num, later, unclear: open.length - later, total: den, line: [`${num} of ${den} settled`, ...(toAsk ? [`${toAsk} to ask`] : [])].join(" · ") },
  };
}

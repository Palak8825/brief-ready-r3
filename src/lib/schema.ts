import { Type, type Schema } from "@google/genai";
import { z } from "zod";

/**
 * Shape of the model's output. The model only proposes candidates with quotes;
 * it never assigns a status ("AI proposes, code decides").
 */

/** Website decisions. "project" is the whole-project statement, never a checklist row. Order kept: the website schema's enum. */
export const WEBSITE_DECISIONS = [
  "project",
  "online_ordering",
  "order_handling",
  "payment",
  "fulfilment",
  "delivery_area",
  "pages",
  "visual_style",
  "launch_date",
  "content_owner",
  "domain_hosting",
  "done_criteria",
  "blog",
  "analytics",
  "other",
] as const;

/** Every decision: the website ones, plus a mobile app's and a logo's (project-type.ts). */
export const DECISIONS = [
  "project",
  "online_ordering",
  "order_handling",
  "payment",
  "fulfilment",
  "delivery_area",
  "pages",
  "visual_style",
  "launch_date",
  "content_owner",
  "domain_hosting",
  "done_criteria",
  "blog",
  "analytics",
  // Mobile app decisions (project-type.ts).
  "platforms",
  "user_accounts",
  "core_screens",
  "admin_panel",
  "offline_mode",
  "notifications",
  "store_account",
  // Logo decisions. A logo's look is visual_style and its deadline launch_date.
  "logo_deliverables",
  "colours",
  "typography",
  "file_formats",
  "logo_usage",
  "usage_rights",
  "revision_rounds",
  // Every project: named by code from the client's words (project-decisions.ts), never asked of the model.
  "budget",
  "approval",
  "other",
] as const;

/** What is being made, and (websites) the client's business: the model may name them with an exact quote. Code verifies it. */
export const PROJECT_TYPE_VALUES = ["website", "mobile_app", "logo"] as const;
export const BUSINESS_TYPE_VALUES = ["bakery", "salon", "clinic"] as const;

export const MODALITIES = [
  "required",
  "preferred",
  "tentative",
  "excluded",
  "weak_negative",
  "conditional",
] as const;

/** When the client wants it: now, later (postponed), or they will provide the answer themselves. A hint only. */
export const TIMINGS = ["now", "later", "client_will_provide"] as const;

export const candidateSchema = z.object({
  label: z.string().trim().min(1),
  decision: z.enum(DECISIONS),
  modality: z.enum(MODALITIES),
  sentenceId: z.string().regex(/^S\d+$/),
  quote: z.string().min(1),
  /** Optional hint; code accepts it only when the quoted clause has a word that supports it. */
  timing: z.enum(TIMINGS).optional(),
});

export const vagueTermSchema = z.object({
  term: z.string().trim().min(1),
  sentenceId: z.string().regex(/^S\d+$/),
});

const typeClaim = <T extends readonly [string, ...string[]]>(values: T) =>
  z.object({ type: z.enum(values), sentenceId: z.string().regex(/^S\d+$/), quote: z.string().min(1) });

export const modelOutputSchema = z.object({
  candidates: z.array(candidateSchema),
  vagueTerms: z.array(vagueTermSchema),
  /** Optional: what is being made, with the client's exact words. Ignored unless the quote is verified. */
  projectType: typeClaim(PROJECT_TYPE_VALUES).optional(),
  /** Optional, websites: a bakery, salon or clinic, with the client's exact words. Ignored unless verified. */
  businessType: typeClaim(BUSINESS_TYPE_VALUES).optional(),
});

export type Decision = (typeof DECISIONS)[number];
export type Modality = (typeof MODALITIES)[number];
export type Candidate = z.infer<typeof candidateSchema>;
export type VagueTerm = z.infer<typeof vagueTermSchema>;
export type ModelOutput = z.infer<typeof modelOutputSchema>;

/** Gemini `responseSchema` mirroring `modelOutputSchema`. Keep the two in sync. */
export const geminiResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    candidates: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING, description: "Short requirement name" },
          decision: { type: Type.STRING, format: "enum", enum: [...WEBSITE_DECISIONS] },
          modality: { type: Type.STRING, format: "enum", enum: [...MODALITIES] },
          sentenceId: { type: Type.STRING, description: "Sentence id, e.g. S2" },
          quote: {
            type: Type.STRING,
            description: "Exact substring copied from that sentence",
          },
          timing: { type: Type.STRING, format: "enum", enum: [...TIMINGS] },
        },
        required: ["label", "decision", "modality", "sentenceId", "quote"],
        propertyOrdering: ["label", "decision", "modality", "sentenceId", "quote", "timing"],
      },
    },
    vagueTerms: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          term: { type: Type.STRING },
          sentenceId: { type: Type.STRING },
        },
        required: ["term", "sentenceId"],
        propertyOrdering: ["term", "sentenceId"],
      },
    },
  },
  required: ["candidates", "vagueTerms"],
  propertyOrdering: ["candidates", "vagueTerms"],
};

/** The same schema for a mobile app or a logo: every decision in the enum (TYPE_SYSTEM_INSTRUCTION). */
export const typeResponseSchema: Schema = structuredClone(geminiResponseSchema);
((typeResponseSchema.properties!.candidates.items!.properties!.decision) as Schema).enum = DECISIONS.filter((d) => d !== "budget" && d !== "approval");

const claimSchema = (values: readonly string[], what: string): Schema => ({
  type: Type.OBJECT,
  properties: {
    type: { type: Type.STRING, format: "enum", enum: [...values] },
    sentenceId: { type: Type.STRING, description: "Sentence id, e.g. S1" },
    quote: { type: Type.STRING, description: `Exact substring of that sentence that ${what}` },
  },
  required: ["type", "sentenceId", "quote"],
  propertyOrdering: ["type", "sentenceId", "quote"],
});

/** The classification call (CLASSIFY_INSTRUCTION): both fields optional. */
export const classifyOutputSchema = z.object({
  projectType: typeClaim(PROJECT_TYPE_VALUES).optional(),
  businessType: typeClaim(BUSINESS_TYPE_VALUES).optional(),
});
export type ClassifyOutput = z.infer<typeof classifyOutputSchema>;

export const geminiClassifySchema: Schema = {
  type: Type.OBJECT,
  properties: {
    projectType: claimSchema(PROJECT_TYPE_VALUES, "says what is being made"),
    businessType: claimSchema(BUSINESS_TYPE_VALUES, "names the business"),
  },
  propertyOrdering: ["projectType", "businessType"],
};

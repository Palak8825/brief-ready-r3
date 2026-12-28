/** One example per checklist beside the bakery website: opened from saved results (demo-precomputed.ts), so they work with no AI. */
export const TYPE_EXAMPLES = {
  app: {
    name: "Mobile app",
    request: "Need an Android app for my gym members to book slots. Members should log in with their phone number. Launch by Republic Day. Budget around 60k.",
  },
  logo: {
    name: "Logo",
    request: 'Hi, mere naye cafe "Chai Tapri" ke liye logo chahiye. Minimal sa, colours aap dekh lo. PNG aur SVG dono chahiye. 15 August tak ready ho jaye.',
  },
} as const;
export type TypeExample = keyof typeof TYPE_EXAMPLES;

/** The example this text is, word for word; null for anything else. */
export const typeExampleOf = (text: string): TypeExample | null => (Object.keys(TYPE_EXAMPLES) as TypeExample[]).find((k) => TYPE_EXAMPLES[k].request === text) ?? null;

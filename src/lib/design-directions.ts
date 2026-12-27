import { isFreelancerLine, type Sentence } from "./sentences";
import type { ProjectType } from "./project-type";

/**
 * Design directions: a starting look for the freelancer to propose, picked by
 * code from words the client used ("bakery" → warm and sweet; "portfolio",
 * "startup" → sleek and techy). Always BriefReady's suggestion, never the
 * client's words: the reason names the word that triggered it, and nothing
 * changes in the brief until you use one ("Added by you").
 */

export type StyleProfile = "warm" | "elegant" | "calm" | "techy" | "bold" | "simple";

export interface Swatch {
  name: string;
  hex: string;
}

export interface DesignDirection {
  /** Stable: "design:warm". */
  id: string;
  profile: StyleProfile;
  name: string;
  /** One line on the feel. */
  mood: string;
  /** Four colours, in role order: background, accent, text, extra. */
  palette: Swatch[];
  fonts: { heading: string; body: string };
  /** Layout ideas for this kind of project. */
  layout: string[];
  /** Where to browse ready-made templates and references (search pages, not endorsements). */
  templates: { label: string; url: string }[];
  /** Why it was suggested: "The client mentioned “bakery”" or "A neutral starting point". */
  reason: string;
}

const PROFILE_WORDS: [StyleProfile, RegExp][] = [
  ["warm", /(?<![\p{L}\p{N}])(bakery|bakeries|bakers?|cakes?|cupcakes?|caf[eé]s?|coffee|chai|tea\s+(?:shop|house|room)|desserts?|sweets?|mithai|patisserie|ice\s*cream|cookies?|home\s*baker|kitchen|restaurant|food)(?![\p{L}\p{N}])/iu],
  ["elegant", /(?<![\p{L}\p{N}])(salons?|spa|beauty|boutique|jewell?e?ry|bridal|wedding|fashion|makeup|nail\s+studio|parlou?r|florist|interior)(?![\p{L}\p{N}])/iu],
  ["calm", /(?<![\p{L}\p{N}])(clinics?|doctors?|dental|dentists?|hospital|physio(?:therapy)?|pharmacy|diagnostic|therapy|therapist|yoga|wellness|counsell?ing|ngo|school|tuition|coaching)(?![\p{L}\p{N}])/iu],
  ["techy", /(?<![\p{L}\p{N}])(portfolio|agency|start-?up|tech|software|developers?|saas|studio|ai|fintech|consultancy|consulting|freelancer|photography|photographer|architect)(?![\p{L}\p{N}])/iu],
  ["bold", /(?<![\p{L}\p{N}])(gym|fitness|crossfit|sports?|football|cricket|esports|gaming|events?|music|band|dj|club)(?![\p{L}\p{N}])/iu],
];

const LOOKS: Record<StyleProfile, Omit<DesignDirection, "id" | "profile" | "layout" | "templates" | "reason">> = {
  warm: {
    name: "Warm and sweet",
    mood: "Friendly, cosy and a little playful: feels hand-made.",
    palette: [
      { name: "Cream", hex: "#FFF4E6" },
      { name: "Strawberry", hex: "#F28B82" },
      { name: "Cocoa", hex: "#6B4226" },
      { name: "Butter", hex: "#FFD580" },
    ],
    fonts: { heading: "Fredoka", body: "Nunito" },
  },
  elegant: {
    name: "Soft and elegant",
    mood: "Calm, premium and personal: lots of space, fine type.",
    palette: [
      { name: "Blush", hex: "#F6E1DF" },
      { name: "Taupe", hex: "#A38F85" },
      { name: "Charcoal", hex: "#2E2A28" },
      { name: "Gold", hex: "#C9A66B" },
    ],
    fonts: { heading: "Playfair Display", body: "Lato" },
  },
  calm: {
    name: "Calm and trustworthy",
    mood: "Clear, reassuring and easy to read for everyone.",
    palette: [
      { name: "Sky", hex: "#E6F2FA" },
      { name: "Ocean", hex: "#1F6FB2" },
      { name: "Slate", hex: "#2B3A4A" },
      { name: "Mint", hex: "#5FBFA0" },
    ],
    fonts: { heading: "Source Sans 3", body: "Source Sans 3" },
  },
  techy: {
    name: "Sleek and techy",
    mood: "Modern and confident: dark surfaces, one bright accent, sharp type.",
    palette: [
      { name: "Graphite", hex: "#111318" },
      { name: "Electric", hex: "#5B5BF7" },
      { name: "Mist", hex: "#F4F5F7" },
      { name: "Cyan", hex: "#22D3EE" },
    ],
    fonts: { heading: "Space Grotesk", body: "Inter" },
  },
  bold: {
    name: "Bold and energetic",
    mood: "Loud, fast and high-contrast: big type, strong colour.",
    palette: [
      { name: "Black", hex: "#0B0B0C" },
      { name: "Flame", hex: "#FF5A1F" },
      { name: "Volt", hex: "#D4FF3A" },
      { name: "Steel", hex: "#8A8F98" },
    ],
    fonts: { heading: "Bebas Neue", body: "Inter" },
  },
  simple: {
    name: "Clean and simple",
    mood: "Neutral and uncluttered: a safe start the client can react to.",
    palette: [
      { name: "White", hex: "#FFFFFF" },
      { name: "Blue", hex: "#2563EB" },
      { name: "Ink", hex: "#1F2937" },
      { name: "Fog", hex: "#E5E7EB" },
    ],
    fonts: { heading: "Inter", body: "Inter" },
  },
};

/** A second, contrasting direction to show beside the matched one. */
const ALTERNATIVE: Record<StyleProfile, StyleProfile> = { warm: "simple", elegant: "simple", calm: "simple", techy: "simple", bold: "techy", simple: "techy" };

const LAYOUTS: Record<ProjectType, Record<StyleProfile, string[]>> = {
  website: {
    warm: ["Big product photos up top", "A menu grid with prices", "A sticky “Order” or “WhatsApp us” button"],
    elegant: ["Full-width hero photo", "Services with prices in a simple list", "“Book now” always in the header"],
    calm: ["Doctor or team cards with timings", "One clear “Book appointment” button", "Address, map and phone on every page"],
    techy: ["A dark hero with one strong line", "A project grid that opens case studies", "A short “About” and a contact form"],
    bold: ["Huge headline type", "Class timetable or schedule", "Membership plans side by side"],
    simple: ["A clear hero with one call to action", "Three short sections", "Contact details in the footer"],
  },
  mobile_app: {
    warm: ["Photo-led home feed", "Rounded cards and soft shadows", "A friendly empty state"],
    elegant: ["Lots of white space", "Thin icons, one accent colour", "A calm booking flow"],
    calm: ["Large, readable text", "Clear step-by-step booking", "Reminders and confirmations"],
    techy: ["Dark mode first", "A dashboard home", "Bottom tab bar with four tabs"],
    bold: ["High-contrast cards", "Big progress numbers", "A one-tap “Book slot” button"],
    simple: ["Bottom tab bar", "Lists before grids", "One primary action per screen"],
  },
  logo: {
    warm: ["A rounded wordmark", "A small hand-drawn icon (cup, cake, whisk)", "Works on a kraft-paper bag"],
    elegant: ["A fine serif wordmark", "A monogram for small sizes", "Gold or one-colour foil version"],
    calm: ["A simple symbol with soft curves", "A clear sans-serif name", "Reads well in one colour"],
    techy: ["A geometric mark", "A tight sans-serif wordmark", "An icon that works as an app icon"],
    bold: ["A heavy, condensed wordmark", "A strong badge shape", "Looks good on a T-shirt"],
    simple: ["Name first, icon optional", "Black on white before colour", "Tested at small sizes"],
  },
};

const TYPE_WORD: Record<ProjectType, string> = { website: "website", mobile_app: "app", logo: "logo" };

const enc = encodeURIComponent;

/** The client's first word that matches a style profile, from their own lines (never yours). */
export function detectStyleProfile(sentences: readonly Sentence[]): { profile: StyleProfile; word: string } | null {
  let best: { profile: StyleProfile; word: string; at: number } | null = null;
  sentences.forEach((s, rank) => {
    if (isFreelancerLine(s)) return;
    for (const [profile, re] of PROFILE_WORDS) {
      const m = re.exec(s.text);
      if (!m) continue;
      const at = rank * 10_000 + m.index;
      if (!best || at < best.at) best = { profile, word: m[0], at };
    }
  });
  return best ? { profile: (best as { profile: StyleProfile }).profile, word: (best as { word: string }).word } : null;
}

function direction(profile: StyleProfile, type: ProjectType, reason: string, keyword: string): DesignDirection {
  const look = LOOKS[profile];
  const query = `${keyword} ${TYPE_WORD[type]}`.trim();
  return {
    id: `design:${profile}`,
    profile,
    ...look,
    layout: LAYOUTS[type][profile],
    templates: [
      { label: "Figma Community templates", url: `https://www.figma.com/community/search?resource_type=files&query=${enc(query)}` },
      { label: "Dribbble references", url: `https://dribbble.com/search/${enc(query)}` },
      { label: `Fonts: ${look.fonts.heading}`, url: `https://fonts.google.com/specimen/${look.fonts.heading.replace(/ /g, "+")}` },
    ],
    reason,
  };
}

/** Two directions: the one the client's words point to (or a neutral start), and a contrasting alternative. */
export function designDirectionsFor(sentences: readonly Sentence[], type: ProjectType): DesignDirection[] {
  const hit = detectStyleProfile(sentences);
  const primary: StyleProfile = hit?.profile ?? "simple";
  const keyword = hit?.word.toLowerCase() ?? "";
  const first = direction(primary, type, hit ? `The client mentioned “${hit.word}”` : "No business named: a neutral starting point", keyword);
  const alt = ALTERNATIVE[primary];
  const second = direction(alt, type, `An alternative to ${LOOKS[primary].name.toLowerCase()}`, keyword);
  return [first, second];
}

/** What the brief says when you use a direction: your words, "Added by you". */
export function directionValue(d: Pick<DesignDirection, "name" | "palette" | "fonts">): string {
  const colours = d.palette.map((s) => s.name.toLowerCase());
  const list = `${colours.slice(0, -1).join(", ")} and ${colours.at(-1)}`;
  const fonts = d.fonts.heading === d.fonts.body ? `${d.fonts.heading} throughout` : `${d.fonts.heading} headings, ${d.fonts.body} text`;
  return `${d.name}: ${list}; ${fonts}`;
}

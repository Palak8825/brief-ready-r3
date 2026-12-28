import type { DesignDirection } from "./design-directions";
import type { ChecklistDecision } from "./checklist";
import { expandToClause } from "./clause";
import type { Decision, ModelOutput } from "./schema";
import { isFreelancerLine, type Sentence } from "./sentences";
import { normalise } from "./verifyQuote";

/**
 * Round 3 · Improvement 2: project-aware checklists.
 *
 * What is being made (website, mobile app or logo) picks the checklist. The
 * model may name it with an exact quote; code accepts that only when the quote
 * is really in one of the client's lines (the same Evidence Lock as every
 * item). Otherwise fixed keyword rules decide, and with no keyword at all the
 * website checklist is used. The freelancer can change it: that re-runs the
 * code steps (checklist and questions) only, never the AI.
 *
 * For the websites of nine common kinds of business (bakery, salon, clinic,
 * gym…), code adds commonly missed decisions
 * as suggestions: never the client's words, never Confirmed, and they change
 * no score until you use one.
 */

export const PROJECT_TYPES = ["website", "mobile_app", "logo"] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];
export const BUSINESS_TYPES = ["bakery", "salon", "clinic", "gym", "restaurant", "coaching", "boutique", "photographer", "real_estate"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const PROJECT_TYPE_NAMES: Record<ProjectType, string> = { website: "Website", mobile_app: "Mobile app", logo: "Logo" };
export const BUSINESS_NAMES: Record<BusinessType, string> = { bakery: "Bakery", salon: "Salon", clinic: "Clinic", gym: "Gym", restaurant: "Restaurant", coaching: "Coaching class", boutique: "Boutique", photographer: "Photography", real_estate: "Real estate" };

/** How the type was decided: a verified quote, a keyword rule, the default, or you. */
export type DetectionSource = "quote" | "keywords" | "default" | "you";

export interface Detected<T extends string> {
  type: T;
  source: DetectionSource;
  /** The client's words it was detected from (absent for the default and for your choice). */
  quote?: string;
  sentenceId?: string;
  /** Chosen by you: what code had detected, kept so switching back restores it. */
  detected?: Detected<T>;
}

export type ProjectTypeInfo = Detected<ProjectType>;
export type BusinessInfo = Detected<BusinessType>;

/** "Detected from: 'need a logo for my café'" · "No project type stated: website checklist" · "Chosen by you". */
export function detectionReason(d: Detected<string> | undefined): string {
  if (!d) return "No project type stated: website checklist";
  if (d.source === "you") return "Chosen by you";
  if (d.source === "default") return "No project type stated: website checklist";
  return `Detected from: '${d.quote}'`;
}

export const typeOf = (a: { projectType?: ProjectTypeInfo } | null | undefined): ProjectType => a?.projectType?.type ?? "website";

// ---------------------------------------------------------------- detection

const KEYWORDS: Record<ProjectType, RegExp> = {
  logo: /\b(?:logos?|logo\s*design|brand\s*marks?|logomarks?|wordmarks?)\b/i,
  // "app" as a word ("WhatsApp" never matches), Play Store / App Store, iOS, Android. Not "web app".
  mobile_app: /\b(?:(?<!web\s)(?<!web)apps?|mobile\s+app(?:lication)?s?|play\s*store|app\s*store|ios|android|iphone\s+app)\b/i,
  website: /\b(?:web\s*sites?|websites?|web\s*pages?|landing\s+pages?|online\s+store|e-?commerce\s+site|site)\b/i,
};

const BUSINESS_KEYWORDS: Record<BusinessType, RegExp> = {
  bakery: /\b(?:bakery|bakeries|bake\s*shop|cake\s*shop|patisserie|home\s*baker|bakers?)\b/i,
  salon: /\b(?:salons?|parlou?rs?|beauty\s+studio|barber(?:shop|s)?|hair\s*dressers?|nail\s+studio|spa)\b/i,
  clinic: /\b(?:clinics?|polyclinic|dental|dentists?|doctors?|physio(?:therapy)?|diagnostic\s+cent(?:re|er)|hospital)\b/i,
  gym: /\b(?:gyms?|fitness\s+(?:studio|cent(?:re|er)|club)|cross\s?fit)\b/i,
  restaurant: /\b(?:restaurants?|dhaba|bistro|cloud\s+kitchen|caf[eé]s?(?![\p{L}]))/iu,
  coaching: /\b(?:coaching\s+(?:class(?:es)?|cent(?:re|er)|institute|business)|tuitions?|tutors?|tutoring|tutorials?\s+cent(?:re|er))\b/i,
  boutique: /\b(?:boutiques?|clothing\s+(?:store|shop|brand|line)|(?:saree|sari|garments?|fashion)\s+(?:store|shop|brand))\b/i,
  // Their own trade, not "a photographer will send the photos".
  photographer: /\bphotography\s+(?:business|studio|web\s?site|site|portfolio)\b|\b(?:web\s?site|site|portfolio)\s+for\s+(?:(?:a|an|my|our)\s+)?(?:\w+\s+)?photograph(?:er|y)\b|\b(?:i['’]?m|i\s+am|main)\s+(?:an?\s+)?(?:\w+\s+)?photographer\b/i,
  real_estate: /\b(?:real[\s-]?estate|property\s+dealers?|realtors?|estate\s+agen(?:t|ts|cy)|builders?\s+and\s+developers?)\b/i,
};

/** The client's own lines: the freelancer's chat lines are never evidence. */
const clientLines = (sentences: readonly Sentence[]) => sentences.filter((s) => !isFreelancerLine(s));

/** The model's quote, accepted only when it is really in that client sentence. */
function verified<T extends string>(claim: { type: string; sentenceId: string; quote: string } | undefined, allowed: readonly T[], sentences: readonly Sentence[]): Detected<T> | null {
  if (!claim || !(allowed as readonly string[]).includes(claim.type)) return null;
  const sentence = sentences.find((s) => s.id === claim.sentenceId);
  if (!sentence || isFreelancerLine(sentence)) return null;
  const quote = normalise(claim.quote).text.trim();
  if (!quote) return null;
  const text = normalise(sentence.text).text;
  const at = text.toLowerCase().indexOf(quote.toLowerCase());
  if (at === -1) return null;
  return { type: claim.type as T, source: "quote", quote: text.slice(at, at + quote.length), sentenceId: sentence.id };
}

/** The clause around the first keyword hit, as the client wrote it. */
function keywordHit<T extends string>(rules: Readonly<Record<T, RegExp>>, order: readonly T[], sentences: readonly Sentence[]): Detected<T> | null {
  let best: { type: T; sentence: Sentence; index: number; length: number; rank: number } | null = null;
  clientLines(sentences).forEach((s, rank) => {
    for (const type of order) {
      const m = rules[type].exec(s.text);
      if (!m) continue;
      // The earliest mention wins ("a website, and maybe an app later" is a website).
      if (!best || rank < best.rank || (rank === best.rank && m.index < best.index)) best = { type, sentence: s, index: m.index, length: m[0].length, rank };
    }
  });
  if (!best) return null;
  const { type, sentence, index, length } = best as { type: T; sentence: Sentence; index: number; length: number };
  const clause = expandToClause(sentence.text, index, index + length);
  return { type, source: "keywords", quote: sentence.text.slice(clause.start, clause.end).trim(), sentenceId: sentence.id };
}

/** Words that name a kind of project we make, in Latin script or Hindi. */
export const namesProject = (text: string): boolean => Object.values(KEYWORDS).some((k) => k.test(text)) || /वेबसाइट|वेब साइट|ऐप|लोगो/.test(text);

/**
 * What is being made: the model's verified quote; else keyword rules (logo,
 * then app, then website words, earliest mention first); else website.
 */
export function detectProjectType(output: Pick<ModelOutput, "projectType">, sentences: readonly Sentence[]): ProjectTypeInfo {
  return (
    verified(output.projectType, PROJECT_TYPES, sentences) ??
    keywordHit(KEYWORDS, ["logo", "mobile_app", "website"], sentences) ?? { type: "website", source: "default" }
  );
}

/** Websites only: one of BUSINESS_TYPES, from a verified quote or a keyword. Never guessed from nothing. */
export function detectBusiness(output: Pick<ModelOutput, "businessType">, sentences: readonly Sentence[], project: ProjectType): BusinessInfo | null {
  if (project !== "website") return null;
  return verified(output.businessType, BUSINESS_TYPES, sentences) ?? keywordHit(BUSINESS_KEYWORDS, BUSINESS_TYPES, sentences);
}

// ---------------------------------------------------------------- checklists

/** Decisions a mobile app or a logo always needs, in row order (the website one lives in checklist.ts, unchanged). */
export const TYPE_CORE: Record<Exclude<ProjectType, "website">, readonly ChecklistDecision[]> = {
  mobile_app: ["platforms", "user_accounts", "core_screens", "admin_panel", "offline_mode", "notifications", "store_account", "launch_date", "content_owner", "done_criteria", "budget", "approval"],
  logo: ["logo_deliverables", "colours", "typography", "visual_style", "file_formats", "logo_usage", "usage_rights", "revision_rounds", "launch_date", "done_criteria", "budget", "approval"],
};

/** Decisions that a plain "no" settles ("No offline mode needed"). */
export const TYPE_OPTIONAL = new Set<ChecklistDecision>(["user_accounts", "admin_panel", "offline_mode", "notifications"]);

/** Every decision a type's checklist can show: its core rows, then anything else mentioned. */
export function checklistDecisionsFor(type: ProjectType, website: readonly ChecklistDecision[]): readonly ChecklistDecision[] {
  if (type === "website") return website;
  const core = TYPE_CORE[type];
  return [...core, ...website.filter((d) => !core.includes(d))];
}

/** Display names that read better for one type ("Deadline" for a logo's launch date). */
const TYPE_NAMES: Partial<Record<ProjectType, Partial<Record<Decision, string>>>> = {
  logo: { launch_date: "Deadline", visual_style: "Style direction" },
};
export function typeDecisionName(decision: Decision, type: ProjectType): string | null {
  return TYPE_NAMES[type]?.[decision] ?? null;
}

export type Priority = "High" | "Medium" | "Low";

/** Missing-decision questions per type: [priority, text]. Website questions stay in questions.ts, unchanged. */
export const TYPE_TEMPLATES: Record<Exclude<ProjectType, "website">, Partial<Record<ChecklistDecision, [Priority, string]>>> = {
  mobile_app: {
    platforms: ["High", "Should the app be on Android, iPhone (iOS), or both?"],
    user_accounts: ["High", "Will users need to sign up and log in? If so, with phone number, email or Google?"],
    core_screens: ["High", "Which main screens should the app have (for example home, booking, profile)?"],
    admin_panel: ["Medium", "Do you need an admin panel to manage users, bookings or content?"],
    offline_mode: ["Low", "Should the app work without internet, or is online-only fine?"],
    notifications: ["Medium", "Should the app send notifications, for example reminders or offers?"],
    store_account: ["Medium", "Do you already have Google Play / Apple developer accounts, or should I publish under a new one?"],
    launch_date: ["High", "When do you need the app live in the store?"],
    content_owner: ["Medium", "Who will provide the app’s text, images and data?"],
    done_criteria: ["Medium", "What would make you consider the app finished?"],
  },
  logo: {
    logo_deliverables: ["High", "Which versions do you need: main logo, icon only, black and white, anything else?"],
    colours: ["Medium", "Do you have brand colours in mind, or should I propose some?"],
    typography: ["Low", "Any fonts or lettering style you like, or should I suggest some?"],
    visual_style: ["Medium", "What style should the logo have? Are there logos you like?"],
    file_formats: ["Medium", "Which file formats do you need (PNG, SVG, PDF, AI)?"],
    logo_usage: ["Medium", "Where will the logo be used: signboard, packaging, social media, website?"],
    usage_rights: ["Medium", "Should you own full rights to the final logo, including the source files?"],
    revision_rounds: ["Medium", "How many rounds of changes would you like included?"],
    launch_date: ["High", "When do you need the final logo files?"],
    done_criteria: ["Medium", "What would make you consider the logo finished?"],
  },
};

/** "Are there sites you like?" → apps / logos. */
export const LIKE_WHAT: Record<ProjectType, string> = { website: "sites", mobile_app: "apps", logo: "logos" };

/** Vague words per type: code adds them when the client uses them (they can only lower a status). */
export const TYPE_VAGUE: Record<ProjectType, readonly string[]> = {
  website: [],
  mobile_app: ["user-friendly", "user friendly", "easy to use", "smooth", "fast", "simple", "modern", "clean"],
  logo: ["clean", "minimal", "premium", "modern", "elegant", "sleek", "classy", "unique", "simple", "bold", "professional"],
};
/** Look words that settle no design by themselves, on any project. Code adds them only inside a visual style quote: "a simple contact form" is not a look. */
export const STYLE_VAGUE =
  /\b(?:calm(?:ing)?|modern|simple|clean|minimal(?:ist|istic)?|nice|good|beautiful|attractive|professional|premium|elegant|classy|sleek|unique|stylish|trendy|cool|fresh|warm|cosy|cozy|friendly|soothing|peaceful|luxurious|fancy|creative|bold|achha|accha|sundar|badhiya)\b/gi;

/** A logo's or app's look words in its project statement become an Unclear look item, like "modern" on a website. */
export const TYPE_PROJECT_VAGUE: Record<ProjectType, Record<string, Decision>> = {
  website: {},
  mobile_app: { "user-friendly": "visual_style", smooth: "visual_style", fast: "visual_style", clean: "visual_style" },
  logo: { minimal: "visual_style", premium: "visual_style", elegant: "visual_style", sleek: "visual_style", classy: "visual_style", unique: "visual_style", bold: "visual_style" },
};

// ---------------------------------------------------------------- business suggestions (websites)

export interface Suggestion {
  /** Stable: "bakery:cutoff". */
  id: string;
  label: string;
  /** What you would settle it as when you use it: your words, never the client's. */
  value: string;
  /** The client already spoke about this: it is theirs, so it is no longer an idea of ours. */
  covers?: RegExp;
  /** The question to ask instead, if you prefer. */
  question: string;
  /** "pages": the suggested pages; settles the Pages decision when used. "style": a design direction; settles the style row. */
  kind: "decision" | "pages" | "style";
  /** Design directions only: palette, fonts, layout and template links (design-directions.ts). */
  design?: DesignDirection;
}

export const BUSINESS_SUGGESTIONS: Record<BusinessType, Suggestion[]> = {
  bakery: [
    { id: "bakery:menu", kind: "decision", label: "Menu and price updates", value: "You update the menu and prices yourself from a simple admin page", question: "Who will update the menu and prices on the site, and how often?" },
    { id: "bakery:cutoff", covers: /\bcut[\s-]?off\b|\bhours?\s+(?:before|in\s+advance)\b|\bone\s+day\s+before\b/i, kind: "decision", label: "Order cut-off time", value: "Orders close 24 hours before pickup", question: "What is the latest time customers can order for the next day?" },
    { id: "bakery:fulfilment", covers: /\bpick[\s-]?up\b|\bdeliver/i, kind: "decision", label: "Delivery or pickup only", value: "Pickup only to start", question: "Will you offer delivery, or pickup only?" },
    { id: "bakery:custom", covers: /\bcustom/i, kind: "decision", label: "Custom cake orders", value: "Custom cakes through an enquiry form", question: "Do you take custom cake orders through the site?" },
    { id: "bakery:pages", kind: "pages", label: "Suggested pages", value: "Home, Menu, Order, Contact", question: "Which pages should the site have?" },
  ],
  salon: [
    { id: "salon:slots", covers: /\bstylists?\b|\bstaff\b|\bslots?\b/i, kind: "decision", label: "Booking slots and staff", value: "Customers pick a service, a stylist and a free time slot", question: "Should customers book a specific stylist and time slot online?" },
    { id: "salon:cancellation", covers: /\bcancel/i, kind: "decision", label: "Cancellation policy", value: "Free cancellation up to 24 hours before the appointment", question: "What is your cancellation policy for bookings?" },
    { id: "salon:prices", covers: /\bprices?\b|\bprice\s+list\b|\brates\b/i, kind: "decision", label: "Service price list", value: "The full service list with prices on the site", question: "Should the site show your full list of services with prices?" },
    { id: "salon:pages", kind: "pages", label: "Suggested pages", value: "Home, Services and prices, Book an appointment, Team, Contact", question: "Which pages should the site have?" },
  ],
  clinic: [
    { id: "clinic:appointments", kind: "decision", label: "Appointment booking rules", value: "Patients request a slot online; the clinic confirms by phone", question: "Should patients book appointments online, and who confirms them?" },
    { id: "clinic:doctors", covers: /\bdoctors?\W+(?:\w+\s+)?(?:profiles?|pages?|details?|list|timings?)\b/i, kind: "decision", label: "Doctor profiles", value: "A profile for each doctor with qualifications and timings", question: "Should the site show each doctor’s profile and timings?" },
    { id: "clinic:patient-data", covers: /\b(?:patient|medical)\s+(?:data|records?|details)\b/i, kind: "decision", label: "Patient data handling", value: "No medical records collected through the site", question: "Will the site collect any patient details? If so, who can see them?" },
    { id: "clinic:pages", kind: "pages", label: "Suggested pages", value: "Home, Doctors, Services, Book an appointment, Contact", question: "Which pages should the site have?" },
  ],
  gym: [
    { id: "gym:plans", covers: /\bmembership|\bplans?\b|\bprices?\b|\bfees?\b/i, kind: "decision", label: "Membership plans and prices", value: "All membership plans with prices on the site", question: "Should the site show your membership plans with prices?" },
    { id: "gym:timetable", covers: /\btime\s?table\b|\bschedule\b/i, kind: "decision", label: "Class timetable", value: "A weekly class timetable you update yourself", question: "Do you run classes? Who will keep the timetable up to date?" },
    { id: "gym:trial", covers: /\btrial\b/i, kind: "decision", label: "Free trial", value: "A form to ask for a free trial day", question: "Do you offer a free trial? Should people ask for it on the site?" },
    { id: "gym:trainers", covers: /\btrainers?\b/i, kind: "decision", label: "Trainer profiles", value: "A photo and short profile for each trainer", question: "Should the site introduce your trainers?" },
    { id: "gym:pages", kind: "pages", label: "Suggested pages", value: "Home, Membership, Classes, Trainers, Contact", question: "Which pages should the site have?" },
  ],
  restaurant: [
    { id: "restaurant:menu", covers: /\bupdates?\b.*\bmenu\b|\bmenu\b.*\bupdate/i, kind: "decision", label: "Menu and price updates", value: "You update the menu and prices yourself from a simple admin page", question: "Who will update the menu and prices, and how often?" },
    { id: "restaurant:tables", covers: /\btables?\b|\breserv/i, kind: "decision", label: "Table booking", value: "A table request form; the restaurant confirms by phone", question: "Should guests book a table on the site, and who confirms it?" },
    { id: "restaurant:delivery", covers: /\bdeliver|\bswiggy\b|\bzomato\b/i, kind: "decision", label: "Home delivery", value: "Links to your Swiggy and Zomato pages", question: "Do you deliver yourself, or through Swiggy or Zomato?" },
    { id: "restaurant:hours", covers: /\b(?:opening\s+)?(?:hours|timings?)\b/i, kind: "decision", label: "Opening hours and holidays", value: "Opening hours on every page, with a line for holidays", question: "What are your opening hours, and which days are you closed?" },
    { id: "restaurant:pages", kind: "pages", label: "Suggested pages", value: "Home, Menu, Gallery, Contact", question: "Which pages should the site have?" },
  ],
  coaching: [
    { id: "coaching:batches", covers: /\bbatch|\btimings?\b/i, kind: "decision", label: "Batches and timings", value: "A list of batches with subject, timing and seats left", question: "Should the site list your batches with their timings?" },
    { id: "coaching:demo", covers: /\b(?:demo|trial)\b/i, kind: "decision", label: "Demo class", value: "A form to book a free demo class", question: "Do you offer a demo class? Should students book it on the site?" },
    { id: "coaching:fees", covers: /\bfees?\b/i, kind: "decision", label: "Fees on the site", value: "Fees shared after an enquiry, not shown on the site", question: "Should fees be shown on the site, or shared after an enquiry?" },
    { id: "coaching:results", covers: /\bresults?\b|\btoppers?\b/i, kind: "decision", label: "Student results", value: "Results and photos only with the student’s or parent’s permission", question: "Do you want to show past results? Do you have the students’ permission?" },
    { id: "coaching:pages", kind: "pages", label: "Suggested pages", value: "Home, Courses, Teachers, Results, Contact", question: "Which pages should the site have?" },
  ],
  boutique: [
    { id: "boutique:selling", covers: /\bsell\b|\bbuy\b|\border|\bonline\s+(?:store|shop)\b|\bcatalogue?\b/i, kind: "decision", label: "Sell online or show a catalogue", value: "A catalogue to start; customers order on WhatsApp", question: "Should customers buy on the site, or see the collection and message you?" },
    { id: "boutique:sizes", covers: /\bsiz(?:e|es|ing)\b/i, kind: "decision", label: "Size guide", value: "One size chart, linked from every item", question: "Do you have a size chart to show with your clothes?" },
    { id: "boutique:returns", covers: /\breturns?\b|\bexchange|\brefund/i, kind: "decision", label: "Returns and exchanges", value: "Exchange within 7 days, no refunds on sale items", question: "What is your return and exchange policy?" },
    { id: "boutique:stock", covers: /\bstock\b|\bnew\s+arrivals?\b/i, kind: "decision", label: "New stock updates", value: "You add new items yourself from a simple admin page", question: "How often does new stock arrive, and who will add it to the site?" },
    { id: "boutique:pages", kind: "pages", label: "Suggested pages", value: "Home, Collection, About, Contact", question: "Which pages should the site have?" },
  ],
  photographer: [
    { id: "photographer:albums", covers: /\b(?:wedding|portrait|product|event)s?\b|\bcategor|\balbums?\b/i, kind: "decision", label: "Portfolio by type of work", value: "Separate albums for each kind of shoot, 15 to 20 best photos in each", question: "Which kinds of shoots should the portfolio show?" },
    { id: "photographer:packages", covers: /\bpackages?\b|\bprices?\b|\brates?\b/i, kind: "decision", label: "Packages and prices", value: "Starting prices for each package", question: "Should the site show your packages with starting prices?" },
    { id: "photographer:enquiry", covers: /\benquir|\binquir|\bbook/i, kind: "decision", label: "Date enquiry form", value: "A form asking for the date, place and type of shoot", question: "What should people tell you when they ask for a date?" },
    { id: "photographer:permission", covers: /\bpermission\b|\bconsent\b/i, kind: "decision", label: "Permission to show photos", value: "Only photos the people in them have agreed to share", question: "Do your clients agree to their photos being shown on the site?" },
    { id: "photographer:pages", kind: "pages", label: "Suggested pages", value: "Home, Portfolio, Packages, About, Contact", question: "Which pages should the site have?" },
  ],
  real_estate: [
    { id: "real_estate:listings", covers: /\badd\b.*\b(?:propert|listing)|\bupdate/i, kind: "decision", label: "Who updates the listings", value: "You add and remove properties yourself from a simple admin page", question: "Who will add new properties and take down the sold ones?" },
    { id: "real_estate:filters", covers: /\bfilters?\b|\bsearch\b/i, kind: "decision", label: "Search and filters", value: "Filter by area, budget and number of rooms", question: "How should buyers search: by area, budget, number of rooms?" },
    { id: "real_estate:visits", covers: /\bvisits?\b|\benquir|\binquir/i, kind: "decision", label: "Site visit requests", value: "A form on each property to ask for a visit", question: "Should buyers ask for a site visit from the property’s page? Who gets the request?" },
    { id: "real_estate:rera", covers: /\brera\b/i, kind: "decision", label: "RERA numbers", value: "The RERA registration number on every project that has one", question: "Do your projects have RERA registration numbers to show?" },
    { id: "real_estate:pages", kind: "pages", label: "Suggested pages", value: "Home, Properties, About, Contact", question: "Which pages should the site have?" },
  ],
};

/** Commonly missed decisions on a logo job. */
export const LOGO_SUGGESTIONS: Suggestion[] = [
  { id: "logo:mono", kind: "decision", label: "One-colour version", value: "A black-and-white version for stamps, receipts and newspaper ads", question: "Do you need a black-and-white version, for stamps or printing?" },
  { id: "logo:small", kind: "decision", label: "Small-size icon", value: "A simplified icon that still reads at 32 px (favicon, app icon, WhatsApp profile)", question: "Will the logo be used very small, like a WhatsApp or Instagram profile picture?" },
  { id: "logo:name-check", kind: "decision", label: "Name and trademark check", value: "You check the name isn’t already a registered trademark before the final", question: "Have you checked that the name isn’t already a registered trademark?" },
  { id: "logo:brand-sheet", kind: "decision", label: "Mini brand sheet", value: "One page with the logo’s colours, fonts and clear space", question: "Would a one-page guide with your colours and fonts help your printer or designer?" },
];

/** Commonly missed decisions on a mobile app job. */
export const APP_SUGGESTIONS: Suggestion[] = [
  { id: "app:cancellations", kind: "decision", label: "Cancellations and no-shows", value: "Free cancellation up to 2 hours before; no-shows are marked by staff", question: "Can users cancel a booking, and until when?" },
  { id: "app:payments", kind: "decision", label: "Payments in the app", value: "No payments in the app to start; members pay at the desk", question: "Should users pay inside the app, or outside it?" },
  { id: "app:staff", kind: "decision", label: "Staff accounts", value: "Staff log in to see and manage the day’s bookings", question: "Do your staff or trainers need their own login?" },
  { id: "app:privacy", kind: "decision", label: "Privacy policy for the store", value: "A privacy policy page, required by the Play Store and App Store", question: "Do you have a privacy policy? The app stores require one." },
  { id: "app:updates", kind: "decision", label: "Who publishes updates", value: "You publish updates; the client sends changes once a month", question: "After launch, who will ask for and approve updates?" },
];

/** Suggestions for the brief: those for a website's kind of business, or a logo's or app's commonly missed decisions. */
export function suggestionsFor(project: ProjectType, business: BusinessInfo | null | undefined): Suggestion[] {
  if (project === "logo") return LOGO_SUGGESTIONS;
  if (project === "mobile_app") return APP_SUGGESTIONS;
  if (!business) return [];
  return BUSINESS_SUGGESTIONS[business.type];
}

/** "used" settles it as yours; "dismissed" hides it. Absent: still a suggestion. */
export type SuggestionChoice = "used" | "dismissed";

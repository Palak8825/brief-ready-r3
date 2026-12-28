import type { DocQuestion } from "./brief-doc";
import { STYLE_OPTIONS_FOLLOW_UP, VISUAL_STYLE_QUESTION } from "./style";

/**
 * The client message in Hinglish: one fixed sentence per question template,
 * written by hand, never by an AI. The client's own words and the options stay
 * exactly as they are. A question you wrote or edited stays as you wrote it.
 */

export type MessageTone = "English" | "Hinglish";
export const MESSAGE_TONES: readonly MessageTone[] = ["English", "Hinglish"];

const LIKED: Record<string, string> = { sites: "Koi websites", apps: "Koi apps", logos: "Koi logos" };

const EXACT: Record<string, string> = {
  // Websites
  "When do you need the site to go live?": "Website kab tak live chahiye?",
  "Should the site take orders, or just send customers to call/WhatsApp you?": "Orders website par hi lene hain, ya customers aapko call/WhatsApp karein?",
  "When someone places an order, how should you be notified: email, WhatsApp, or an admin page?": "Order aane par aapko kaise pata chale: email, WhatsApp ya admin page?",
  "Which pages should the site have?": "Website mein kaun kaun se pages chahiye?",
  "How should customers pay?": "Customers payment kaise karenge?",
  [VISUAL_STYLE_QUESTION]: "Kaunsa look aapko sabse sahi lagta hai? 1) Clean and minimal 2) Warm and friendly 3) Bold and colourful 4) Not sure: aapko 2–3 options bhej diye jayenge, aap chun lijiye. Koi website pasand ho toh woh bhi bata dijiye.",
  [STYLE_OPTIONS_FOLLOW_UP]: "Aapko 2–3 style options bhej diye jayenge, aap chun lijiye.",
  "Which areas should delivery cover?": "Delivery kin areas mein karni hai?",
  "Who will write the text?": "Text kaun likhega?",
  "Who will provide the photos?": "Photos kaun dega?",
  "Who will provide the photos, text and prices?": "Photos, text aur prices kaun dega?",
  "Do you already have a domain and hosting, or should I set them up?": "Domain aur hosting aapke paas pehle se hai, ya main set up kar doon?",
  "What would make you consider the site finished?": "Aapke hisaab se website kab complete maani jayegi?",
  "What budget range are you working with?": "Aapka budget range kitna hai?",
  "Who gives final approval?": "Final approval kaun dega?",
  "Should customers pick up their orders, get them delivered, or both?": "Customers order khud pick up karenge, delivery chahiye, ya dono?",
  "Should customers pay by cash, card/UPI, or both?": "Customers cash se pay karein, card/UPI se, ya dono?",
  "For payment on delivery, should customers pay by cash, card/UPI, or both?": "Delivery par payment cash se ho, card/UPI se, ya dono?",
  "For payment on collection, should customers pay by cash, card/UPI, or both?": "Pickup par payment cash se ho, card/UPI se, ya dono?",
  "Would you prefer guest checkout with an order-tracking link, or optional customer accounts for order tracking?": "Bina account ke checkout aur order-tracking link theek rahega, ya order tracking ke liye optional customer accounts?",
  "Would you prefer guest checkout, or optional customer accounts?": "Bina account ke checkout theek rahega, ya optional customer accounts?",
  "Should we keep this decision as it was, or change it?": "Ise waise hi rakhein, ya badal dein?",
  // Mobile apps
  "Should the app be on Android, iPhone (iOS), or both?": "App Android par chahiye, iPhone (iOS) par, ya dono?",
  "Will users need to sign up and log in? If so, with phone number, email or Google?": "Kya users ko sign up/login karna hoga? Agar haan, toh phone number, email ya Google se?",
  "Which main screens should the app have (for example home, booking, profile)?": "App mein kaun kaun si main screens chahiye (jaise home, booking, profile)?",
  "Do you need an admin panel to manage users, bookings or content?": "Users, bookings ya content manage karne ke liye admin panel chahiye?",
  "Should the app work without internet, or is online-only fine?": "App bina internet ke bhi chalni chahiye, ya sirf online theek hai?",
  "Should the app send notifications, for example reminders or offers?": "Kya app notifications bheje, jaise reminders ya offers?",
  "Do you already have Google Play / Apple developer accounts, or should I publish under a new one?": "Google Play / Apple developer account aapke paas pehle se hai, ya naye account se publish karein?",
  "When do you need the app live in the store?": "App store par kab tak live chahiye?",
  "Who will provide the app’s text, images and data?": "App ka text, images aur data kaun dega?",
  "What would make you consider the app finished?": "Aapke hisaab se app kab complete maani jayegi?",
  // Logos
  "Which versions do you need: main logo, icon only, black and white, anything else?": "Logo ke kaun se versions chahiye: main logo, sirf icon, black and white, ya kuch aur?",
  "Do you have brand colours in mind, or should I propose some?": "Brand colours soche hain, ya main kuch suggest karoon?",
  "Any fonts or lettering style you like, or should I suggest some?": "Koi font ya lettering style pasand hai, ya main suggest karoon?",
  "What style should the logo have? Are there logos you like?": "Logo ka style kaisa ho? Koi logos pasand hain?",
  "Which file formats do you need (PNG, SVG, PDF, AI)?": "Kaun se file formats chahiye (PNG, SVG, PDF, AI)?",
  "Where will the logo be used: signboard, packaging, social media, website?": "Logo kahan use hoga: signboard, packaging, social media, website?",
  "Should you own full rights to the final logo, including the source files?": "Kya final logo ke full rights aapke paas hone chahiye, source files ke saath?",
  "How many rounds of changes would you like included?": "Changes ke kitne rounds chahiye?",
  "When do you need the final logo files?": "Final logo files kab tak chahiye?",
  "What would make you consider the logo finished?": "Aapke hisaab se logo kab complete maana jayega?",
};

/** Templates with something in them: the client's words, a topic, a date. */
const PATTERNS: [RegExp, (...m: string[]) => string][] = [
  [/^You said “(.+)”\. I suggest: (.+)\. OK\?$/, (said, what) => `Aapne kaha tha “${said}”. Mera suggestion: ${what}. Theek hai?`],
  [/^For (.+), I'd recommend ___\. Shall I go ahead and set it up\?$/, (t) => `${cap(t)} ke liye mera suggestion hai ___. Kar doon?`],
  [/^You said “(.+)”\. Shall I recommend an option for (.+) and set it up\?$/, (said, t) => `Aapne kaha tha “${said}”. ${cap(t)} ke liye main ek option suggest karke set up kar doon?`],
  [/^You said “(.+)”\. Should we plan for (.+)\?$/, (said, d) => `Aapne kaha tha “${said}”. ${d} tak ka plan karein?`],
  [/^You said “(.+)”\. Is that how customers should pay\?$/, (said) => `Aapne kaha tha “${said}”. Customers aise hi pay karenge?`],
  [/^For payment, both (.+), right\?$/, (x) => `Payment ke liye dono, ${x.replace(/ and /g, " aur ")}, sahi hai?`],
  [/^You said “(.+)”\. Which exact date should we plan for\?$/, (said) => `Aapne kaha tha “${said}”. Exact date kaunsi rakhein?`],
  [/^Shall I lock in (.+?) as the launch date\?$/, (d) => `Launch date ${d} final kar doon?`],
  [/^Shall I lock in (.+)\?$/, (d) => `${d} final kar doon?`],
  [/^You said “(.+)”\. Is that a firm yes for this project\?$/, (said) => `Aapne kaha tha “${said}”. Is project ke liye yeh pakka hai?`],
  [/^Shall I build (.+)\? If not, I'll keep (.+)\.$/, (a, b) => `${cap(a)} bana doon? Nahi toh ${b} hi rakhte hain.`],
  [/^Shall I build (.+) now, or wait until that's settled\?$/, (a) => `${cap(a)} abhi bana doon, ya woh decide hone tak rukoon?`],
  [/^You said “(.+)”\. Shall I include it now, or wait until that's settled\?$/, (said) => `Aapne kaha tha “${said}”. Ise abhi rakhein, ya woh decide hone tak rukein?`],
  [/^You said “(.+)”\. Should we include it, or leave it out\?$/, (said) => `Aapne kaha tha “${said}”. Ise rakhein, ya hata dein?`],
  [/^Could you tell me a bit more about (.+)\?$/, (t) => `${cap(t)} ke baare mein thoda aur bata dijiye?`],
  [/^Earlier you said “(.+)”, and now “(.+)”\. Should we keep it as it was, or change it\?$/, (a, b) => `Pehle aapne kaha tha “${a}”, aur ab “${b}”. Pehle jaisa rakhein, ya badal dein?`],
  [/^Your (.+)'s sorted\. Do you also have (?:a )?(.+), or should I set (?:one|it) up\?$/, (a, b) => `${cap(a)} ho gaya. Kya ${b} bhi aapke paas hai, ya main set up kar doon?`],
  [/^Which (.+) would you like: (.+)\?$/, (t, l) => `${cap(t)} kaunsa chahiye: ${l.replace(/ or /g, " ya ")}?`],
  [/^Just to confirm: (.+)\?$/, (x) => `Bas confirm karna tha: ${x}?`],
  [/^You mentioned both "(.+)" and "(.+)"\. Which should we go with\?$/, (a, b) => `Aapne "${a}" bhi kaha aur "${b}" bhi. Kaunsa rakhein?`],
  [/^What date does "(.+)" mean for you\?$/, (x) => `"${x}" matlab kis date tak?`],
  [/^You said (.+)\. What date do these mean for you\?$/, (l) => `Aapne kaha tha ${and(l)}. Matlab kis date tak?`],
  [/^What does "(.+)" mean to you\? Are there (sites|apps|logos) you like\?$/, (x, k) => `"${x}" se aapka kya matlab hai? ${LIKED[k]} pasand hain?`],
  [/^You said (.+)\. What do these mean to you\? Are there (sites|apps|logos) you like\?$/, (l, k) => `Aapne kaha tha ${and(l)}. Inse aapka kya matlab hai? ${LIKED[k]} pasand hain?`],
  [/^Should we include (.+), or leave it out for now\?$/, (x) => `${cap(x)} rakhein, ya abhi ke liye chhod dein?`],
  [/^Would you like me to recommend an option for (.+)\?$/, (t) => `${cap(t)} ke liye main ek option suggest karoon?`],
  [/^You mentioned (.+)\. Should I go with that, or propose a few options\?$/, (x) => `Aapne ${x} kaha tha. Wahi rakhoon, ya kuch options bhejoon?`],
  [/^Should (.+) be part of this project, or later\?$/, (x) => `${cap(x)} isi project mein chahiye, ya baad mein?`],
  [/^Should (.+) be part of this project\?$/, (x) => `Kya ${x} isi project mein chahiye?`],
  [/^Should we include (.+) now, or later\?$/, (x) => `${cap(x)} abhi rakhein, ya baad mein?`],
  [/^Should we include (.+) now, or only (.+)\?$/, (x, c) => `${cap(x)} abhi rakhein, ya sirf tab (${c})?`],
  // Easier questions (easier.ts): the options keep the words the client can answer with.
  [/^For the (.+?), which is closest: (.+); or not sure yet\?$/, (t, l) => `${cap(t)} ke liye sabse sahi kya lagta hai: ${l}; ya abhi pata nahi?`],
  [/^To make it simpler, for the (.+?): (.+), or (.+)\?$/, (t, a, b) => `Aasaan karte hain, ${t} ke liye: ${a}, ya ${b}?`],
  [/^For the (.+?), shall we plan for this: (.+)\? A yes or no is enough\.$/, (t, x) => `${cap(t)} ke liye yeh rakh lein: ${x}? Bas haan ya nahi bata dijiye.`],
];

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** '"modern" and "minimal"': only the joining word changes. */
const and = (l: string) => l.replace(/" and "/g, '" aur "');

/** A generated question in Hinglish; null when it isn't one of ours. */
export function hinglishQuestion(text: string): string | null {
  if (Object.hasOwn(EXACT, text)) return EXACT[text];
  for (const [re, write] of PATTERNS) {
    const m = re.exec(text);
    if (m) return write(...m.slice(1));
  }
  return null;
}

type Asked = Pick<DocQuestion, "text" | "included" | "edited" | "userAdded">;
const own = (q: Asked) => q.edited || q.userAdded;

/** The message to send the client: the ticked questions in order, no internal tags. */
export function messageIn(tone: MessageTone, doc: { questions: readonly Asked[] }): string {
  const asked = doc.questions.filter((q) => q.included);
  const hello = tone === "English" ? "Hi! A few quick questions before we start:" : "Hi! Kaam shuru karne se pehle kuch chhote sawaal:";
  return [hello, ...asked.map((q, i) => `${i + 1}. ${(tone === "Hinglish" && !own(q) && hinglishQuestion(q.text)) || q.text}`)].join("\n");
}

/** Ticked questions that stay as they are in the Hinglish message: yours, edited or added. */
export const keptAsWritten = (doc: { questions: readonly Asked[] }) => doc.questions.filter((q) => q.included && (own(q) || !hinglishQuestion(q.text))).length;

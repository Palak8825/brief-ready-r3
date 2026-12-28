/** How a value reads on screen and in the exports. No imports: the client's page, which opens on a phone, uses it too. */

/** Names that keep their capital in the middle of a sentence. "WhatsApp" and "UPI" do by their shape. */
const NAMES = /^(?:Google|Instagram|Facebook|Razorpay|Paytm|Stripe|Hindi|English|Hinglish|Android)\b/;

/** "Cash at the counter" → "cash at the counter", but never "whatsApp" or "google Pay". */
export const lowerFirst = (s: string) => (/^[A-Z][a-z]+(?![A-Za-z])/.test(s) && !NAMES.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
export const upperFirst = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

const CHANNELS: Record<string, string> = { whatsapp: "WhatsApp", email: "Email", "e-mail": "Email", sms: "SMS" };

/**
 * "Budget: budget 25k" → "25k": the row already says it. "WhatsApp me for every order" → "WhatsApp for every order"; "pickup" →
 * "Pickup". Only how it is shown: the stored value, which the version the
 * client agreed to is made from, stays as it was, so an agreed brief stays
 * agreed. The client's exact words are still quoted beside it.
 */
export function shownValue(name: string, value: string): string {
  if (value.toLowerCase().startsWith(`${name.toLowerCase()} `)) {
    const rest = value.slice(name.length).replace(/^\s+(?:(?:is|of|will be)\s+)?/i, "");
    if (rest) return /^[A-Z]/.test(value) ? upperFirst(rest) : rest;
  }
  if (name === "Order handling") return value.replace(/^(whatsapp|e-?mail|sms)\s+(?:me|us)\b/i, (_, channel: string) => CHANNELS[channel.toLowerCase()]);
  return name === "Fulfilment" ? upperFirst(value) : value;
}

/**
 * "Send by email": opens the freelancer's own mail app with the subject and
 * the message filled in. We send nothing and never see an address.
 */

/** Windows and some mail apps cut a longer mailto: link, which would break the confirmation link inside it. */
export const MAX_MAILTO = 1900;

export interface Mail {
  href: string;
  /** False: the message is too long for a mail link, so it is copied for pasting instead. */
  fits: boolean;
}

const mailto = (subject: string, body: string) => `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\r?\n/g, "\r\n"))}`;

export function mailLink(subject: string, body: string): Mail {
  const href = mailto(subject, body);
  return href.length <= MAX_MAILTO ? { href, fits: true } : { href: mailto(subject, "[Paste the message here]"), fits: false };
}

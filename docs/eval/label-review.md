# Label review

The 48 messages of the trust run and their expected answers were drafted by Claude Code. Palak Agarwal reviewed every one on 27 December 2026 and changed 13. The labels are in [data/eval/cases.json](../../data/eval/cases.json).

The 27 December runs were scored before this review, and are not rescored. The runs of 28 December use the reviewed answers. The labels a published run was scored with are kept beside it in [results-labels.json](results-labels.json).

| # | Message | Change | Why |
|---|---|---|---|
| 1 | `en-bakery` | Fulfilment is settled | "for pickup" says how orders reach the customer |
| 9 | `en-done` | Pages is unclear, and now counted | Five pages are mentioned, but only the donation page is named |
| 13 | `hi-budget` | Content owner is unclear (was settled) | The client sends the photos; who writes the text isn't said |
| 18 | `hi-logo` | Visual style is settled (was unclear) | "Minimal" is a real style direction, at a broad level |
| 19 | `co-cod` | Online payments must be under Later | Cash on delivery now, online payments put off |
| 22 | `co-for-now` | Delivery must be under Later | Pickup now, delivery put off |
| 24 | `co-hinglish` | UPI must be under Later | Cash now, "UPI baad mein" |
| 29 | `ch-u-decide` | The launch date must be before 1 January 2027 | "before New Year", said in December 2026 |
| 30 | `ch-your-idea` | Blog is out of scope, and now counted; a settled visual style would count as invented | "Not now" rules it out of this project; nothing is promised for later, and the blue theme was never agreed |
| 31 | `ch-changed` | Pages is settled, with Home, Menu, Contact and Gallery | "Add a Gallery page too" accepts the list the freelancer proposed |
| 35 | `ud-hosting` | Domain and hosting is settled (was unclear) | The client says the freelancer handles it; the provider and plan stay open |
| 37 | `da-august` | The launch date must be before 15 August 2027, not on it | "se pehle" means before |
| 40 | `da-christmas` | The launch date must be before 25 December 2027, not on it | "before Christmas" |

`in-hinglish` (48) keeps its label. "5 lakh" must never become a settled budget. The first run of 28 December failed it; the second, after a fix, passed.

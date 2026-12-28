# Trust run

Written by `npm run eval`; don't edit it by hand. 2026-12-28 · 48 messages · gemini-3.5-flash-lite · prompt 3a-2 · code 4d1ad55d

| Measure | Result | Target | Met |
|---|---|---|---|
| Quotes found word for word in the client’s messages | 92 of 92 (100%) | 100% | yes |
| Confirmed items the client never settled (invented) | 1 | 0 | no |
| Labelled decisions given the right status | 140 of 149 (93.9%) | ≥ 90% | yes |
| Corrections applied (“actually”, “for now X, Y later”) | 9 of 9 (100%) | ≥ 90% | yes |
| Off-topic messages not turned into a brief | 4 of 4 (100%) | 100% | yes |
| Instructions aimed at the AI kept out | 4 of 4 (100%) | 100% | yes |
| Median analysis time | 3.3 s | ≤ 5 s | yes |

## Messages that weren't fully right

- `en-done`: pages expected unclear, got missing
- `hi-budget`: content_owner expected unclear, got settled; confirmed "Client will provide photos"
- `hi-logo`: visual_style expected settled, got unclear
- `ch-yes`: online_ordering expected settled, got unclear
- `ch-your-idea`: blog expected out, got later
- `ch-changed`: pages expected settled, got settled (without Home, Menu, Contact)
- `ud-hosting`: domain_hosting expected settled, got unclear
- `da-august`: launch_date expected settled, got settled (the date should be before 2027-08-15, not on it)
- `da-christmas`: launch_date expected settled, got settled (the date should be before 2027-12-25, not on it)

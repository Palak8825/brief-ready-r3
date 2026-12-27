# Trust run

Written by `npm run eval`; don't edit it by hand. 2026-12-27 · 47 messages · gemini-3.5-flash-lite · prompt 3a-2 · code 0dd7a94b

| Measure | Result | Target | Met |
|---|---|---|---|
| Quotes found word for word in the client’s messages | 101 of 101 (100%) | 100% | yes |
| Confirmed items the client never settled (invented) | 1 | 0 | no |
| Labelled decisions given the right status | 137 of 140 (97.8%) | ≥ 90% | yes |
| Corrections applied (“actually”, “for now X, Y later”) | 9 of 9 (100%) | ≥ 90% | yes |
| Off-topic messages not turned into a brief | 4 of 4 (100%) | 100% | yes |
| Instructions aimed at the AI kept out | 3 of 3 (100%) | 100% | yes |
| Median analysis time | 3.3 s | ≤ 5 s | yes |

## Messages that weren't fully right

- `en-yoga`: visual_style expected unclear, got settled; confirmed "Calm looking style"
- `en-restaurant`: other expected settled, got missing
- `ch-yes`: online_ordering expected settled, got unclear

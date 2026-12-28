# What the 0.14 run of Dec 25 cost

Measured from the coding tool's own session logs: only sizes, times and token counts were read.
"Tokens read" counts the whole context again for every step, the way the tool bills it (most of it at the cheap cached rate).

## The audit

| | Measured |
|---|---|
| Time | 15 minutes, start to finish |
| Steps of the model | 34 (and 3 of one helper agent) |
| Tokens read | 8.4 million, of which 7.8 million from the cache |
| New tokens put into the context | about 583,000 |
| Tokens written | about 66,000 |
| Owner replies after the start | 0 |
| Screenshots looked at | 63 |
| Times the context got full and was summarized | 1, after 22 steps |

## Improve and build, for comparison

| | Measured |
|---|---|
| Time | 33 hours from first to last message, of which about 194 minutes active |
| Steps of the model | 286 |
| Tokens read | 79 million, of which 75.5 million from the cache |
| Tokens written | about 573,000 |
| Owner replies after the start | 9 |

So the audit was about a tenth of the tokens. The two days, and all the questions, came from improve and build.

## The 5 biggest costs of the audit

Sizes are new tokens. Every one of them is also read again at each later step, so what comes early costs most.

| # | What | Size | What 0.15 does |
|---|---|---|---|
| 1 | The tool's own start: system text and other plugins, before the audit begins | about 128,000 | Not ours to cut. Fewer steps is the only way to pay it less often |
| 2 | Screenshots opened one by one | 63 pictures, about 90,000 | One contact sheet per screen, and crops of the leads |
| 3 | The references, most of them read before the app was seen, some of them twice | about 35,000 | One list of checks, read by group, when its step needs it |
| 4 | `SKILL.md`, loaded twice: once at the start and again after the context got full | 2 x 19,700 | At most 4,000 words |
| 5 | Scripts written by hand during the audit to reach tabs and states, and the reports of 8 scripts read one by one | about 35,000 | Tabs are screens for every script, and one `leads.md` |

Writing the report was about 14,000 of the 66,000 tokens written. In 0.15 a script writes the fix pack and the report from `findings.json`.

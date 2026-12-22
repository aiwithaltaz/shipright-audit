# Three directions that differ

Read this in Step 3. The owner can only choose when there is a choice. Three shades of the same page is one direction shown three times.

**Contents:** Start from the app · The 7 dials · What every direction holds · Your system, done right · The style tile · Avoid · A worked example

## Start from the app

Write these down first, from the audit:

1. **Who uses it, when, and in what mood** (the Project brief). A tool people use all day wants calm and density. A page people open once a month wants guidance.
2. **What must stay:** the Keeps, the logo, the brand color, the owner's rules.
3. **What looks weak:** 3 to 5 facts with evidence. Every direction has to fix all of them. A direction that keeps one is out.

## The 7 dials

The layout is not a dial. The owner chose it in Step 2c, and all 3 directions share it.

Set each dial for each direction. Any two directions differ in **at least 4 of the 7**, and color alone never counts as a direction.

| Dial | One end | The other end |
|---|---|---|
| **Density** | Large rows, much air | Small rows, tight and lined up |
| **Type** | One neutral sans | A pair with character: a serif or a wide face for headings |
| **Color** | Neutral, with one accent for actions | Color carries meaning: sections, states, people |
| **Surfaces** | Flat, parted by space and thin lines | Layers, parted by tone and soft shadow |
| **Shape** | Square, 2 to 6px corners | Round, 12 to 20px corners |
| **Emphasis** | Loud: the first thing is far bigger and heavier than the rest | Quiet: the first thing stands out by weight or one line |
| **Voice** | Short labels, a tool | Whole sentences, a guide |

Each direction comes from a reason, not from a mood: "People use this standing at a counter, so big targets and strong contrast."

## What every direction holds

- A name and one sentence that a non-designer can picture.
- What it takes from which reference, as a pattern: "one strong color, kept for the next step only, as in Leader B". Never "looks like Leader B".
- **Type:** the font pair, with sizes for title, heading, body and small. Free fonts, or the ones the app has.
- **Color roles** with values: background, surface, text, muted, border, accent.
- **Spacing scale, corner sizes, shadows, icon style:** one of each.
- How it fixes each point under "What looks weak now".
- What it costs: what the owner gives up with it, in one line. Every direction gives something up.

## Your system, done right

When the audit found a consistent system, or the owner likes theirs, one of the 3 has this name. It keeps the brand, the fonts and the colors, and cleans up: one card, one spacing scale, clear hierarchy, all the missing states. It is a real option, drawn with the same care as the other two.

When the current look is not consistent, it is not a must. Still keep the logo and the brand color in all 3, unless the owner says otherwise.

## The style tile

- The owner's most important screen of the 3, at 1280, as one HTML file.
- **Same screen, same layout, same content, same pains fixed in all 3.** The layout is the one the owner chose for that screen (`layouts` in `decisions.json`). Only the look differs. Otherwise the owner picks the better text or the better layout, not the better direction.
- A real screen with real copy, never a board of swatches.
- Look at the 3 images next to each other. Cover the names. If someone could mix two of them up, turn more dials.

## Avoid

The audit counts these as signs of a generic page (its `references/ai-slop.md`), and the self-check counts them again on your mockups:

- a purple-to-blue gradient, glass blur everywhere, blobs
- emoji as icons
- a grid of identical cards when one thing matters most
- everything centered
- hype copy ("Unleash", "Supercharge")

Also: a dark theme as the only thing that sets a direction apart, and a trend with no reason from the app.

## A worked example

A made-up app: **Tideline**, a booking tool for a small surf school. Staff use it on a tablet at the beach, clients book on their phone.

**The layout, chosen in Step 2c:** Today shows the next lesson first and the rest of the day as a list below. All 3 directions draw this.

**What looks weak now:** four equal cards on Today, so the next lesson does not stand out (T2: 2). Pale grey text that nobody can read in the sun (contrast 2.9:1). Three button styles. Emoji for weather. The teal in the logo is the only thing people would recognize.

| Dial | A: Lifeguard board | B: Logbook | C: Your system, done right |
|---|---|---|---|
| Density | Very large rows | Small rows, tight | As now, evened out |
| Type | One wide sans, heavy, 20px body | A serif for dates, a sans for the rest, 15px body | The app's own sans, 4 sizes in place of 9 |
| Color | Black on white, teal only on the next action | Cream and ink, one color per instructor | Teal as the one accent, two greys that pass contrast |
| Surfaces | Flat, thick lines | Flat, thin ruled lines | One white card on light grey |
| Shape | Square, 4px | Square, 2px | Round, 12px |
| Emphasis | Loud: the next lesson in letters 3 times the size | Quiet: the next lesson in bold, with one thick line under it | Medium: the next lesson on that card, with a teal edge |
| Voice | 2 words per button | Full sentences in the margin | Short labels |

**A: Lifeguard board.** "One look from two meters away tells you who goes in the water next."
Reason: staff read it in the sun with wet hands. Takes from a departures board app: the next item is 3 times the size of the rest. Fixes: one focal point, contrast 15:1, one button style, line icons for weather. Gives up: big rows, so 3 lessons fit on the screen, not 10.

**B: Logbook.** "It reads like the paper book on the counter."
Reason: the owner plans the day from the desk and hates scrolling. Takes from a calendar app: thin lines and small type, so the whole day fits. Fixes: the next lesson is the only bold row, ink on cream at 12:1, one text button and one filled button. Gives up: small type needs a desk, and it is weak in the sun.

**C: Your system, done right.** "What you have, with one clear next step and text you can read."
Reason: clients know the teal and the round cards. Takes from the app itself: its best screen, the booking form, sets the rules for the rest. Fixes: the same four points with the smallest change. Gives up: it will not surprise anyone.

**Why these are three directions:** A and B differ in 5 dials (density, type, color, emphasis, voice), A and C in 5 (density, type, surfaces, shape, emphasis), B and C in all 7. Someone who sees the tiles without names never mixes them up, and each one answers a different question: is this app for a glance, for planning, or for the people who already know it?

**Not three directions:** the same look in teal, in navy and in dark mode. One dial turned three times.

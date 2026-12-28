# Three directions that differ, and one of them is bold

Read this in Step 3. The owner can only choose when there is a choice. Three shades of the same page is one direction shown three times. Three safe pages is no direction at all.

**Contents:** Start from the app · The 3 roles · The 8 dials · First ideas are everybody's ideas · The signature and the swap test · What every direction holds · The style tile · The screenshot test · Bold is still easy to use · Avoid · A worked example · When the owner turns them down

## Start from the app

Write these down first, from the audit and the look hunt:

1. **Who uses it, when, and in what mood** (the Project brief), and the app's world (`look-hunt.md`).
2. **What must stay:** the Keeps, the logo, the brand color, the owner's rules.
3. **What looks weak:** 3 to 5 facts with evidence. Every direction has to fix all of them. A direction that keeps one is out.
4. **What the hunt found:** the ideas marked Take that go to the look, and the owner's own finds. At least one direction learns from the finds and names the file or the link.
5. **What you made before:** the last 5 lines of `~/.shipright/look-log.md`, when it is there. The Bold direction may not share type, color and signature with any of them.

## The 3 roles

| Role | What it is |
|---|---|
| **Calm** | Today's brand done right, or the quietest good answer |
| **Bold** | The one people would remember. Differs from the app of today in **at least 5 of the 8 dials** |
| **Wild card** | Starts outside the category: from the app's world, a thing outside software, or a dealt card |

**"Your system, done right"** is the name of the Calm direction when the audit found a consistent system, or when the owner likes theirs. It keeps the brand, the fonts and the colors, and cleans up: one card, one spacing scale, clear hierarchy, all the missing states. It is one of 3 fair choices, drawn with the same care as the others. It does not win by itself, and your pick may be another one.

When the current look is not consistent, the name is not a must. Still keep the logo and the brand color in all 3, unless the owner says otherwise.

## The 8 dials

The layout is not a dial. The owner chose it in Step 2c, and all 3 directions share it.

Set each dial for the app of today and for each direction, in the table "The dials". Any two directions differ in **at least 4 of the 8**, and color alone never counts as a direction. Where a direction leaves a dial alone, write "as now".

| Dial | One end | The other end |
|---|---|---|
| **Density** | Large rows, much air | Small rows, tight and lined up |
| **Type** | One neutral sans | A pair with character: a serif or a wide face for headings |
| **Color** | Neutral, with one accent for actions | Color carries meaning: sections, states, people |
| **Surfaces** | Flat, parted by space and thin lines | Layers, parted by tone and soft shadow |
| **Shape** | Square, 2 to 6px corners | Round, 12 to 20px corners |
| **Emphasis** | Loud: the first thing is far bigger and heavier than the rest | Quiet: the first thing stands out by weight or one line |
| **Voice** | Short labels, a tool | Whole sentences, a guide |
| **Images** | None, or line icons | Illustration, photo or texture that carries meaning |

Each direction comes from a reason, not from a mood: "People use this standing at a counter, so big targets and strong contrast."

## First ideas are everybody's ideas

Write down the look that comes to mind first, in one line. Everyone who hears of this app has the same one, and so do its rivals. **At most one of the 3 directions may come from it.**

For the wild card run `node <skill>/scripts/deal-look.mjs`. It deals a random starting look: type, color, surface, images, light. Make it work for this app. One part of the card may be swapped when it fights the app. Write the seed, the part you swapped and why. Do not deal again until a safe card comes.

## The signature and the swap test

**Signature:** the one thing people would remember, and that belongs only to this app. It comes from the app's world, does a job, and appears on more than one screen. "A tide line across every page that shows how much of the day is left" is one. "Rounded cards" is not.

**Swap test:** put a rival's name on the page. Does it still fit? Then the signature is decoration: find another one. Write down why it does not fit.

## What every direction holds

- Its role, a name, and one sentence that a non-designer can picture.
- The signature and the swap test.
- What it takes from which reference, as a pattern: "one strong color, kept for the next step only (R04)". Never "looks like R04".
- **Type:** the font pair, with sizes for title, heading, body and small. Free fonts, or the ones the app has.
- **Color roles** with values: background, surface, text, muted, border, accent.
- **Spacing scale, corner sizes, shadows, icon style:** one of each.
- **Images:** what they show and what job they do, or none and why (`images.md`).
- How it fixes each point under "What looks weak now".
- What it costs: what the owner gives up with it, in one line. Every direction gives something up.

## The style tile

- The owner's most important screen of the 3, as one HTML file, shot at 1280 and at 390: 6 pictures in all. A look that only works on a wide screen is half a look.
- **Same screen, same layout, same content, same pains fixed in all 3.** The layout is the one the owner chose for that screen (`layouts` in `decisions.json`). Only the look differs. Otherwise the owner picks the better text or the better layout, not the better direction.
- **A look may ask for another layout.** When a direction works better with one, show it that way and say it in one line under `Layout:`. The owner decides. When they pick it, update `layouts` in `decisions.json` and the page plan.
- A real screen with real copy, never a board of swatches.
- Pictures in a tile may be drawn in code or be calm drawn placeholders. The real ones come after the choice (`images.md`). Never one from `references/` or `inspiration/`.
- Look at the 3 images next to each other. Cover the names. If someone could mix two of them up, turn more dials.

## The screenshot test

For each tile ask: **would someone screenshot this and send it to a friend?** Write yes or no and the reason, the way you would say it to a colleague. Calm may say no. A Bold tile with "no" is redone before the owner sees it.

## Bold is still easy to use

- The same items as the page plan, and no less on the first screen than the chosen layout shows.
- The audit's checks pass. Body text 4.5:1, targets of 44px on a phone, focus easy to see.
- No text on a busy part of a picture. Give the text a quiet area.
- The main action is still the first thing to press. A look that hides it is not bold, it is in the way.

## Avoid

The audit counts these as signs of a generic page (check L29 in its `references/checks.md`), and the self-check counts them again on your mockups:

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

**The first idea:** turquoise, a wave at the top, round corners. Every surf school has it. None of the 3 comes from it.

**The dealt card, seed 7:** a wide, heavy sans · one strong color floods the header · no boxes at all · patterns made from the shapes of the app's world · late sun. Swapped: the type, for a serif, because the desk paper it leads to has one.

| Dial | Today | A: Your system, done right | B: Lifeguard board | C: Logbook |
|---|---|---|---|---|
| Density | Medium, uneven | Medium, evened out | Very large rows | Small rows, tight |
| Type | A neutral sans in 9 sizes | The same sans, 4 sizes | One wide sans, heavy, 20px body | A serif for dates, a sans for the rest, 15px body |
| Color | Teal here and there | Teal as the one accent, two greys that pass contrast | One flag color per beach, black on white | Cream and ink, a red pencil for changes |
| Surfaces | Four white cards | One white card on light grey | Flat, thick lines | Flat, thin ruled lines |
| Shape | Round, 12px | as now | Square, 4px | Square, 2px |
| Emphasis | None: all equal | Medium: the next lesson on that card, with a teal edge | Loud: the next lesson in letters 3 times the size | Quiet: the next lesson in bold, with one thick line under it |
| Voice | Short labels | as now | 2 words per button | Full sentences in the margin |
| Images | Emoji | Line icons | One drawn flag per beach, large | Tide curves, drawn along the edge of the day |

**A: Your system, done right. Calm.** "What you have, with one clear next step and text you can read."
Reason: clients know the teal and the round cards. Signature: the teal edge that marks the next lesson everywhere, in the list, the booking and the reminder. Swap test: another school could use the edge, but not with this teal, so it is a weak signature and the notes say so. Screenshot test: no. It is tidy and nobody would talk about it. Gives up: it will not surprise anyone.

**B: Lifeguard board. Bold.** "One look from two meters away tells you who goes in the water next."
Reason: staff read it in the sun with wet hands. Signature: each beach has its flag, and the flag fills the top of every page about that beach. Swap test: a tennis school has no flags and no beaches, so it falls apart. Takes from R01, a departure board (the next one is 3 times the size), and R02, beach flags (one color, one meaning). Differs from today in all 8 dials. Screenshot test: yes, the flag with the huge time looks like a sign from the beach itself. Gives up: big rows, so 3 lessons fit on the screen, not 10.

**C: Logbook. Wild card.** "It reads like the paper book on the counter."
Reason: the owner plans the day from the desk and hates scrolling. Signature: the day's tide curve runs down the margin, and each lesson sits at its height. Swap test: without tides the margin is empty, so only a place by the sea can have it. Screenshot test: yes, people would ask what the line is. Gives up: small type needs a desk, and it is weak in the sun.

**Why these are three directions:** A and B differ in all 8 dials, A and C in 8, B and C in 7. Someone who sees the tiles without names never mixes them up, and each one answers a different question: is this app for the people who already know it, for a glance, or for planning?

**Not three directions:** the same look in teal, in navy and in dark mode. One dial turned three times.

## When the owner turns them down

It counts as a no when they reject all 3, or say things like "it looks the same", "boring" or "cheap".

**Do not polish.** A new blue on a rejected look is the same look. Ask one question, and only one: "What's off: the colors, the feeling, too plain, too busy, or the way it's organized?"

| Their answer | What you do |
|---|---|
| The way it's organized | Go back to Step 2c: other layouts. New colors do not fix a page that is in the wrong order |
| Anything else | A second look hunt, then 3 new directions |

1. **Write it down** in `decisions.json`, under `rejected`, one entry per round:

```json
{
  "round": 1,
  "off": "the feeling",
  "owner_words": "all three feel like a bank",
  "directions": [
    { "name": "Lifeguard board", "signature": "each beach has its flag", "type": "one wide heavy sans", "color": "black on white, one flag color per beach" }
  ]
}
```

   All 3 directions of the round stand in the list. Empty `direction`, so nobody reads the old choice as the new one.
2. **Put the old round away:** move `directions.md` and its tiles to `directions/round-1/`. Never delete them: the owner may come back to one.
3. **Hunt again** (`look-hunt.md`, "A second round"): new places, new search words, at least 5 new references kept. Let their answer steer it. "Too plain" looks for pictures and strong color. "Too busy" looks for one thing on a page.
4. **Draw 3 new directions,** with new roles, new signatures and a new dealt card. None of them has the signature, the type and the color of a rejected one.
5. **After 3 rejected rounds,** stop guessing. Ask the owner for 2 or 3 pictures they love, of anything: a shop, a poster, a room, an app. Start from those.

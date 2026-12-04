# The generic look: 10 signs (AI slop checklist)

Read this for T8 in the taste pass (`references/taste.md`). It turns "it looks generic" into a count the owner can check.

**Contents:** How to use it · The 10 signs · What the script measures · What to write · What not to do

## How to use it

1. Run `visual.mjs` as usual. It measures 9 of the 10 signs on every page and writes one line to `visual/visual.md` under "Generic look (for T8)", like: **5 of 10 slop signs: a purple-to-blue gradient on the hero, 6 emoji used as icons, ...**
2. Look at the main screens yourself. Add sign 9 if you see it, and any sign the script missed. Drop a sign that is a real brand decision (see "What not to do").
3. Quote the line in the T8 row of the First impression, with your final count.
4. Slop alone is not a pain. A high count is handed to the improve step in the reply, as in 0.10. A sign becomes a pain only when it breaks something else: emoji icons that screen readers read out loud, placeholder text a user can see, hype copy that hides what the product does.

## The 10 signs

Each sign is fine on its own once. Together they say nobody made a decision.

| # | Sign | What it looks like | What a decision looks like instead |
|---|---|---|---|
| 1 | Purple-to-blue gradient | The hero, the main button or the headline text fades from purple to blue or pink | One brand color, used flat, in a few places that matter |
| 2 | Emoji as icons | A rocket, a sparkle or a lightning bolt stands in for an icon in cards, buttons and headings | One icon set, one stroke weight, one size per context |
| 3 | Glass blur everywhere | Most cards, bars and panels are see-through with a blurred background | Blur in one place where content scrolls under it, solid surfaces elsewhere |
| 4 | Every section centered | Headline, text and button are centered in every section, top to bottom | Centered for the hero, left-aligned where there is something to read or compare |
| 5 | Grid of identical cards | 3 or more cards in a row, each an icon, a title and 2 lines, all the same weight | Show the product: a real screen, a real result, one feature given more room than the rest |
| 6 | Blobs and abstract shapes | Soft glowing blobs, 3D shapes or mesh gradients that show nothing about the product | A real image of the product or its result, or no image |
| 7 | Hype copy | "Unlock the power of", "Supercharge", "Revolutionize", "Seamlessly", "Elevate", "Game-changer" | What it does, for whom, in plain words, with a number where there is one |
| 8 | Placeholder text | "Lorem ipsum", "Your title here", "Feature one", "Card title" left on a live page | Real words, or the section removed |
| 9 | Default component-library look | Default buttons, default cards, default shadows and the library's own font and radius, with no change | One choice the library did not make: a typeface, a color, a corner radius, a shadow |
| 10 | The same pill buttons everywhere | Every button is the same fully rounded pill, main and minor alike | One main button style, a quieter style for the rest |

## What the script measures

`analyze-page.js` counts a sign as a hit only past a clear line, so one emoji or one centered hero never counts.

| Sign | Counted as a hit when |
|---|---|
| 1 Purple-to-blue gradient | A gradient with a purple stop and a blue or pink stop is on a block at least half the page wide, on a button, or clipped to text |
| 2 Emoji as icons | 3 or more emoji stand alone in a tile or lead a button, link, list item or heading |
| 3 Glass blur | 3 or more surfaces use a backdrop blur |
| 4 Every section centered | The page has 3 or more sections and 80% or more have a centered heading |
| 5 Identical cards | A row of 3 or more cards, each with one icon, one title and one short text, and nothing else |
| 6 Blobs and shapes | A large empty element that is round or heavily blurred and sits behind the content, or an image named as a blob, a 3D shape or a mesh |
| 7 Hype copy | 2 or more stock phrases from the list in sign 7 (and a few close cousins) |
| 8 Placeholder text | Filler words are on the page, or the template-text check fired |
| 9 Default library look | Not measured. Judge it by eye |
| 10 Pill buttons | The page has 4 or more buttons and 90% or more are fully rounded |

The hits are in `visual.json` under `slop`: `signs` (the count), `hits` (each sign, what was seen and on which pages) and `line` (the sentence to quote).

## What to write

In the T8 row of the First impression, under "Why":

> 5 of 10 slop signs: a purple-to-blue gradient on the hero, 6 emoji used as icons, 3 of 3 sections are centered, hype copy ("Supercharge", "Seamlessly"), a default component-library look. One brand decision would change it most: a real screen of the product in place of the three cards.

Then score T8:

| Signs | T8 score |
|---|---|
| 0 or 1 | 4 or 5 |
| 2 or 3 | 3 |
| 4 or 5 | 2 |
| 6 or more | 1 |

Move the score one step when your eye disagrees, and say why in the same cell. Measure it against the Project brief: a page that promises a careful, expert tool is hurt more by a generic look than a weekend project is.

## What not to do

- Do not write a pain for slop alone. It goes to the improve step.
- Do not count a brand decision as slop. A purple brand that uses purple flat, with its own type and real product images, is not sign 1.
- Do not count app screens the same way as a landing page. Signs 4, 5, 6 and 7 are mostly landing-page signs. Inside the app, look at signs 2, 3, 9 and 10.
- Do not quote the count without the signs. "5 of 10" alone tells the owner nothing.

# Images made for the app

Read this in Step 4, before you write the image plan. The right picture gives an app a face. The wrong one is a slow page with a stranger on it.

**Contents:** Do images help here? · The image plan · Ways to make them · One family · The prompt pack · Placeholders · Rules · File size · With the image missing · The list

## Do images help here?

Decide first. "None" is a good answer, and most screens need 0 to 4.

| Yes, when a picture | No, on |
|---|---|
| tells things apart: courses, places, categories, people's own items | dense work tables and lists that experts scan all day |
| sets the feeling of a personal product: a diary, a trip, a gift | forms, settings, checkout steps |
| fills an empty state with something useful: how it will look, what to do first | any place where it pushes the first task off the screen |

A picture needs a job you can say in one line. "It makes the page less empty" is not a job.

**No images:** write one line in `design-system.md` under "## Images": `Images: none, because <reason>`. Line icons are not images. Done.

## The image plan

In `design-system.md` under "## Images", one row per image:

| Column | What to write |
|---|---|
| **File** | The exact name: `welcome-shelf.webp` |
| **Job** | What it does for the user, in one line |
| **Where** | The screen and the place on it |
| **Desktop** | Size and shape at 1280: 640 x 400, wide |
| **Phone** | Size and shape at 390: 390 x 260, cut to the left half |
| **Text goes** | Beside it, below it, or on which quiet part of it |
| **Without it** | What the page shows when it does not load |

## Ways to make them

Take the first one that does the job:

1. **Pictures the owner has.** Ask once: "Do you have your own pictures for this?" Their real place, product or people beat anything made.
2. **Drawn in code** (SVG), for simple shapes and patterns: a map of dots, a wave made from the week's numbers, a stamp per category. Small, sharp, and it takes the colors from the tokens.
3. **An image tool that is connected.** First say how many images, which tool, and what it costs. Then wait for a yes. **Never spend credits without one.** "What it costs" is a number when the tool shows one, and "I can't see the price" when it does not. Write the yes in `decisions.json`:

```json
"images": [{ "tool": "<the tool>", "images": 3, "cost": "<what it costs>", "answer": "yes", "owner_words": "<what the owner wrote>" }]
```

   More images than the yes covers, or a second try that costs again: ask again.
4. **No tool, or a no: the prompt pack.** See below. It costs the owner nothing but a few minutes.

## One family

All images of the app look like one hand made them.

- **One style line** says the medium, the light, the palette, the point of view and the level of detail: "Cut paper in 3 layers, soft light from the left, brick red, sage and cream, seen from straight above, large shapes and no small detail."
- It stands in `design-system.md` as `Style line:` and is copied **word for word** into every prompt.
- **The first image is the reference** for the rest. Get that one right, show it, and only then make the others, with it attached when the tool takes a picture.
- Every prompt asks for **an empty, quiet area** where the text goes, and says where: "the left third is plain cream, with nothing in it".

## The prompt pack

Copy `<skill>/templates/image-prompts.md` to `<improve>/images/prompts.md`: one ready prompt per image, for ChatGPT or another image tool, with the size and the exact file name.

Tell the owner in 3 lines: where the file is, that they make the pictures with it and drop them into `<improve>/images/` under those names, and to say "done". Go on with placeholders meanwhile. When they say done: look at each picture, turn it into WebP in the right size, swap the placeholders, and run Step 6 again.

## Placeholders

Until the real picture is there, the mockup shows a **calm drawn placeholder**: shapes in the colors of the tokens, in the final size, close to what the picture will show. Never a grey box, never a cross, never the word "image".

Mark it, so nobody takes it for the real one:

```html
<div class="shelf-art" data-image-placeholder="welcome-shelf.webp" role="img" aria-label="A shelf with three jars"> ...svg... </div>
```

A placeholder never ships. Build's gate fails on one, so tell the owner in the reply which pictures are still waiting.

## Rules

- **Nothing from the references** is used, traced or named. A prompt has no artist, brand, film, app or gallery piece in it. Say what you see instead: "flat shapes, two colors, thick outline".
- **Never a made-up picture that claims to be real:** a product people buy, a real person, a customer, a team, the actual place. Those are photos from the owner, or no picture.
- **Look at each one large,** at full size. Out, and made again, when you see: broken hands, letters that are not letters, a watermark, a logo, or a style that does not match its neighbors.
- **Text is text.** Never words inside a picture: they cannot be read aloud, translated or made larger.
- **No text on a busy part.** Check the contrast on the lightest and the darkest spot behind the words.

## File size

- WebP or AVIF for pictures, SVG for drawings.
- Under 200 KB each, and under 600 KB for all images of one screen.
- In the size it is shown at, times 2 for sharp screens. A picture shown at 640 wide is saved at 1280, not at 4000.
- The owner's PNG or JPG is turned into WebP first: with `cwebp`, `sharp` or `ffmpeg` when one is there, or else in ShipRight's own browser (draw it on a canvas, then `canvas.toBlob(..., 'image/webp', 0.8)`).

## With the image missing

Open the mockup once with the picture taken away. The text is still readable, because a plain color stands behind it. Nothing jumps, because the image has its width and height, or an `aspect-ratio`.

**Alt text** says what the picture tells: "Three jars on a shelf, one is empty". When it is only decoration, write `alt=""`. An image with no `alt` at all fails the gate.

## The list

Files live in `<improve>/images/`. A mockup names them as `../images/welcome-shelf.webp`. Copy `<skill>/templates/image-list.md` to `<improve>/images/list.md` and give each file a row: how it was made, with which tool, on which day. Under "How it was made" start with one of these:

- `The owner's own`
- `Drawn in code`
- `Owner, from prompts.md`
- `Made with a tool` (needs the yes in `decisions.json`)
- `Placeholder, waits for the owner`

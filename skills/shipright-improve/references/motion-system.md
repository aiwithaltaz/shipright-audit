# The motion system improve builds with

Read this in Step 4 when you write the design system, and in Step 5 while you build each mockup. The audit's `references/motion.md` helps you judge motion in any style. This page is different: it is the one system the mockups use, so everything in them moves as if one person made it.

**Contents:** Tokens · What moves, and how · Reduced motion · Rules · When the app has its own motion · Copy this

## Tokens

`check-improve.mjs` reads this table. A curve or a duration that is not in it fails the gate.

| Token | Value | For |
|---|---|---|
| `--ease` | `cubic-bezier(.32,.72,0,1)` | Everything that enters, leaves, moves or changes color |
| `--ease-spring` | `cubic-bezier(.34,1.56,.64,1)` | A press, and the way back from it. Nothing else |
| `--motion-fast` | `150ms` | Hover, press, and everything that leaves |
| `--motion-base` | `220ms` | A menu, a tab, a content swap, a list item that enters |
| `--motion-slow` | `320ms` | A dialog, a drawer, a panel, a box that changes size |
| `--motion-stagger` | `30ms` | The wait between one list item and the next. A delay, never a duration |
| `--motion-loop` | `1400ms` | The skeleton shimmer and other endless loops, and only those. A loop may be `linear` |

Nothing the user waits for takes over 700ms, delay included.

## What moves, and how

| Motion | What it does | Tokens |
|---|---|---|
| **Press** | A button shrinks to about 0.97 under the finger and comes back with a small overshoot | `--motion-fast`, `--ease-spring` |
| **Sliding pill** | The highlight behind the hovered or selected item is one shape. It travels to the next item, it does not go out here and come on there | `--motion-base`, `--ease` |
| **Box morph** | A card, dialog or panel goes to its new size as one piece, edges and content together. What stands next to it stays put | `--motion-slow`, `--ease` |
| **Menu** | Fades in, drops 4 to 6 pixels and grows from 0.96, from the corner or edge it hangs on, clipped to that edge | in: `--motion-base`, out: `--motion-fast`, `--ease` |
| **Dialog and drawer** | A dialog fades and grows from 0.96. A drawer slides from its own edge | in: `--motion-slow`, out: `--motion-fast`, `--ease` |
| **Content swap** | The old content fades and blurs by about 4 pixels while the new one comes in: a tab, a step, a number | `--motion-base`, `--ease` |
| **Stagger** | List items rise about 8 pixels and fade in one after another. Stop counting after the 8th, so the last one is never late | `--motion-base`, `--ease`, `--motion-stagger` |
| **Loading** | Grey shapes stand where the content will be, with a slow shimmer. The content then fades in at the same place, and nothing jumps | shimmer: `--motion-loop`, reveal: `--motion-base`, `--ease` |

Things leave faster than they came. What is leaving lets clicks through at once.

## Reduced motion

With the system set to reduce motion, slides, zooms, springs, blurs and shimmers go away. A fade of `--motion-fast` may stay. Everything still works: never wait for the end of an animation to change what is on screen. Every mockup that moves has a `@media (prefers-reduced-motion: reduce)` block, and the gate checks that.

## Rules

- **No other curve, no other duration.** Use the tokens by name: `transition: transform var(--motion-base) var(--ease)`. A transition with no curve gets the browser's own, so it fails too.
- **Every motion has a job:** it shows where something came from, what changed, or that a press was felt. Take away the ones with no job.
- **Cheap to draw:** transform, opacity and a light blur. A size only animates in a box morph.
- **`design-system.md` lists each motion and where it is used:** "Sliding pill: sidebar, tabs".
- **Each mockup has a Motion note** in `mockups/notes.md`: what moves, on which trigger, with which token.
- Text in this file is ours. The ideas are common practice: do not copy another app's animation frame by frame.

## When the app has its own motion

This system is the default, not a must. When the app already moves in one consistent way (the audit's Motion table shows 1 or 2 curves and one duration per kind of thing) and the owner likes it, keep it. In `design-system.md`, under `## Motion`, write `Motion system: kept from the app: <why>` and put its curves and durations in the token table there. The gate then checks the mockups against that table instead of this one. The 700ms limit and reduced motion still hold.

## Copy this

```css
:root {
  --ease: cubic-bezier(.32,.72,0,1);
  --ease-spring: cubic-bezier(.34,1.56,.64,1);
  --motion-fast: 150ms;
  --motion-base: 220ms;
  --motion-slow: 320ms;
  --motion-stagger: 30ms;
  --motion-loop: 1400ms;
}
.button { transition: background-color var(--motion-fast) var(--ease), transform var(--motion-fast) var(--ease-spring); }
.button:active { transform: scale(.97); }
.pill { transition: transform var(--motion-base) var(--ease), width var(--motion-base) var(--ease); }
.menu { transform-origin: top left; opacity: 0; transform: translateY(-6px) scale(.96); pointer-events: none; transition: opacity var(--motion-fast) var(--ease), transform var(--motion-fast) var(--ease); }
.menu.open { opacity: 1; transform: none; pointer-events: auto; transition-duration: var(--motion-base); }
.list > * { animation: rise var(--motion-base) var(--ease) both; animation-delay: calc(min(var(--i), 8) * var(--motion-stagger)); }
.skeleton { background: linear-gradient(90deg, var(--surface) 25%, var(--border) 50%, var(--surface) 75%) 0 0 / 200% 100%; animation: shimmer var(--motion-loop) linear infinite; }
@keyframes rise { from { opacity: 0; transform: translateY(8px); } }
@keyframes shimmer { to { background-position: -200% 0; } }
@media (prefers-reduced-motion: reduce) {
  .button, .pill, .menu { transition: opacity var(--motion-fast) var(--ease); }
  .button:active, .menu { transform: none; }
  .list > *, .skeleton { animation: none; }
}
```

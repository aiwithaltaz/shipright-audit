# Motion that feels made with care

Read this in Step 5 when you judge motion (V26 in `references/visual-craft.md`). It says what premium motion looks like, so "the motion feels cheap" becomes something you can point at.

**It is a guide, not the only correct style.** An app that moves in another way, and does it the same way everywhere, is fine. Compare the app with this page to find what to look at. Call something a pain only when it hurts the user (see "What to write").

**Contents:** How to use it · The 9 marks · Numbers that go with them · What the script measures · What to check by eye · What to write · What not to do · Sources

## How to use it

1. Run `explore.mjs` as usual. It records how each dialog, drawer, panel, menu and tab appears and goes away, in the `## Motion` table of `explore/explore.md`. Under the table one line lists the curves that move things and the durations in use.
2. Use the app for a minute with motion in mind: hover the navigation, press a button, switch a tab, open a menu, load a list. The script sees only what opens on a click. The rest needs your eyes.
3. Compare what you saw with the 9 marks below.
4. Decide every motion lead in Script leads, as with any lead. Write a pain only for what hurts.

## The 9 marks

| # | Mark | What it looks like | Where it falls short |
|---|---|---|---|
| 1 | One strong ease-out curve | Everything that enters or moves starts fast and lands softly, on the same curve. One like `cubic-bezier(0.16, 1, 0.3, 1)` reads as quick and calm at once. | A new curve for each component. A move at one constant speed. The browser's default curve left in by accident, next to hand-made ones. |
| 2 | One spring for presses | A button gives a little under the finger (it shrinks to about 0.97) and comes back with a small overshoot. The same spring on every pressable thing. | Nothing answers the press. Or things bounce that nobody pressed. |
| 3 | Hover and selection pills that slide | The highlight behind the selected tab or the hovered row is one shape. It travels to the next item. | The highlight goes out in one place and comes on in another, so the eye has to find it again. |
| 4 | Boxes that resize as one piece | When its content changes, a card, a dialog or a panel grows or shrinks to the new size in one smooth move, edges and content together. | It snaps to the new size. Or the inside jumps while the outside lags. Or the resize squeezes what sits next to it. |
| 5 | Menus that open from where they hang | A menu fades in, drops a few pixels and grows from about 0.96 to full size, from the corner or edge next to its button. It leaves the same way, faster. | It grows from its own center, or slides in from far away, so it does not seem to belong to the button. |
| 6 | Content swaps with a soft blur fade | When one piece of content takes the place of another (a tab, a step, a number), the old one fades and blurs a little while the new one comes in. About 200ms. | A hard cut. Or a slow cross-fade where both texts can be read on top of each other. |
| 7 | Staggered rises | The items of a list or a group rise a few pixels and fade in one after the other, about 30ms apart. | All of them pop in at once. Or the stagger is so long that the last item keeps the user waiting. |
| 8 | Skeleton shimmer, then reveal | While content loads, grey shapes stand where it will be, with a slow shimmer. The content then fades in at the same place. Nothing jumps. | A spinner on an empty page. Content that arrives and pushes the page around. |
| 9 | Reduced motion respected | With the system set to reduce motion, slides, zooms and springs go away. A short fade may stay. Everything still works. | The same motion plays whatever the setting. Or the setting breaks a feature that waited for an animation to end. |

## Numbers that go with them

Use these to describe what you saw, not as rules.

- **Durations: a few, and the same for the same kind of thing.** About 100 to 150ms for small things (a hover, a press, a menu). About 200 to 300ms for a dialog, a drawer or a panel. Leaving is a little faster than arriving.
- **Longer can be fine.** A big move of 400 to 600ms is fine when the user can act at once. Over 700ms as the answer to a click is a wait, whatever it looks like.
- **Never make the next action wait.** What opened should take a click from the first frame. What is closing should let clicks through to the page behind it.
- **Stagger:** about 30ms from one item to the next, and the whole group done in about 300ms.
- **Linear is for loops.** A shimmer or a spinner should run at one constant speed. A move from one place to another should not.
- **Cheap to draw:** transform, opacity and a light blur. A size may animate when the box resizes as one piece and the content next to it stays where it is.

## What the script measures

`explore.mjs` watches the clicks and the Escape it already makes, at the first width. It adds no click.

| Lead | When | Not when |
|---|---|---|
| `motion-abrupt` | A dialog, a drawer or a side or bottom panel shows and hides with no transition at all | A menu, a popover, a tooltip or a tab that appears at once |
| `motion-slow` | The transition takes over 700ms as the answer to a click or to Escape. Or it blocks the next action: 450ms after the click it still runs and nothing in what opened takes a click, or 450ms after Escape the page behind is still covered | A transition of 400 to 700ms that lets the user act at once. A loader, a spinner or a loop |
| `motion-linear` | Something moves 16px or more from one place to another at one constant speed | A loop (a shimmer, a spinner, anything that repeats). A fade at constant speed |
| `motion-jank` | The app's own script blocks the page for over 50ms while the animation runs | A slow machine: only the time the app's script ran counts |
| `motion-layout` | A size or a position is animated and that pushes other content around: content outside the box is squeezed or shoved sideways | A box that resizes as one piece. The content after it moving down as it grows (an accordion). A drawer that slides over the page |
| `motion-inconsistent` | Motion with no system, once per run. More than 2 different easing curves move things. Or the same kind of thing (dialogs, say) opens over 3 or more different durations. Or 5 or more different durations are in use and one kind of thing uses more than one | One curve, or two. One duration per kind of thing (short for a menu, longer for a drawer) |
| `reduced-motion` | With the browser set to reduce motion, something still slides, zooms or spins without need | A short fade |

## What to check by eye

The script does not see these. Look for them on the main screens.

- **Hover and selection:** move across the navigation and switch tabs. Does the highlight travel (mark 3)?
- **Press:** press and hold a main button. Does it answer (mark 2)?
- **Content swaps:** switch a tab or a step. Hard cut, or a soft change (mark 6)?
- **Lists:** load a list or open a menu with many items. All at once, or one after the other (mark 7)?
- **Loading:** load a slow page. A skeleton in the shape of the content, or a spinner on an empty page (mark 8)?
- **Resizing:** open something that changes the size of a box, like a section that unfolds or a dialog that gets a second step (mark 4).
- **One system:** do things that are alike move alike (marks 1 and 2)? The line under the Motion table lists the curves and durations in use.

## What to write

- **A pain needs harm.** The user waits (`motion-slow`), cannot act yet (it blocks the next action), sees a stutter (`motion-jank`), loses their place because content was pushed around (`motion-layout`), or has motion forced on them (`reduced-motion`). Cite the Motion table row and the screenshot.
- **No system is a pain when it shows.** Three curves that look alike are a note for the developer. Dialogs that open at three plainly different speeds are a pain (V26, usually severity 1).
- **A missing mark is not a pain.** No press spring, no stagger, no sliding pill: say it in the T9 row of the First impression (Detail and polish) and hand it to the improve step in the reply.
- **Lens and severity:** V26. Usually 1 or 2. Use 3 when the wait or the stutter is on the main task.
- Pain example: "Opening Filters takes 600ms and its checkboxes take no click until it ends. A user who knows what they want has to wait every time."
- Keep example: "Every menu opens from the corner of its button in 150ms on the same curve. It always shows where it belongs."

## What not to do

- Do not call another style wrong. A calm tool with fades only, a playful app with bigger springs and a dense tool with almost no motion can all be well made.
- Do not flag a duration for being long. Flag the wait or the block.
- Do not ask for more motion to fix a usability pain. Motion explains a change. It does not repair a confusing one.
- Do not quote the numbers on this page as rules the app broke.
- Do not flag a loop for being linear, or a box for changing size.

## Sources

Summaries in ShipRight's own words. Read the sources for the full guidance.

- [Material Design 3: Motion](https://m3.material.io/styles/motion/overview)
- [Apple Human Interface Guidelines: Motion](https://developer.apple.com/design/human-interface-guidelines/motion)
- [web.dev: How to create high-performance CSS animations](https://web.dev/articles/animations-guide)
- [Nielsen Norman Group: Animation duration](https://www.nngroup.com/articles/animation-duration/)
- [WCAG 2.2: Understanding Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html)
- [MDN: prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion)
- [MDN: easing functions](https://developer.mozilla.org/en-US/docs/Web/CSS/easing-function)

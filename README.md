# ShipRight Audit

**Your AI reviews your app like an expert Staff Product Designer.** It walks every screen and core task, names what works, finds what hurts with screenshots and causes, and tells you what to fix first. Then it can design the better version, and build it with you.

Built for apps people already shipped with Cursor, Lovable, Claude Code, Replit and friends: they work, but they feel clunky, and nobody can say exactly why.

> **Status: v0.13 beta.** Benchmark results are not in yet. The benchmark is built and its pass bars were fixed in advance ([PREREGISTRATION.md](benchmarks/PREREGISTRATION.md)). We publish numbers when the runs are graded, including where it loses.

## Three steps, and you decide after each one

| Step | What it does | Your code |
|---|---|---|
| 1. **Audit** `/shipright-audit:audit <url>` | Finds what hurts, with screenshots, and what to fix first | Changes nothing |
| 2. **Improve** `/shipright-audit:improve` | Designs a better version and shows 3 screens as mockups. You choose | Changes nothing |
| 3. **Build** `/shipright-audit:build` | Builds what you approved, one theme at a time, and proves it with a re-check | **Changes your code, on a new branch.** Live only when you say yes |

## Real example: one audit, then a re-check

We audited our own app, an AI teleprompter, fixed what it found, then ran the re-check. **13 of 17 pains fixed.** The re-check took every picture below by itself, at the same screen size, before and after.

**On a phone, words ran off the edge and the camera box covered the script.**

![Before: words cut off and covered by the camera box. After: the script fits the screen.](examples/teleprompter/phone-text-fits.png)

**On a phone, the bottom buttons ran into each other.**

![Before: Record overlaps the microphone button. After: the buttons are spaced out.](examples/teleprompter/phone-buttons-spaced.png)

**On desktop, the camera box covered the end of each line.**

![Before: the camera box sits on top of the script. After: the script stops above it.](examples/teleprompter/camera-box-clear.png)

The audit found the problems and the owner fixed them. The audit changes nothing in your app. The pictures show a test script, not real user data.

## Free: 59 UI rules for your AI coding tool

AI-built apps keep making the same mistakes: a dropdown arrow stuck to the edge, two dividers next to each other, content that jumps when you switch tabs, button text piled up on a phone. [ui-rules.md](ui-rules.md) tells your tool how to avoid them.

Works with Cursor, Claude Code, Codex, Lovable and others. Copy the file into your project and say:

```
Follow ui-rules.md every time you build or change a screen. Start with my main screen: list what breaks a rule, then fix it.
```

The audit does not check all of these rules yet.

## Install

**Claude Code** (two separate prompts):

```
/plugin marketplace add aiwithaltaz/shipright-audit
```
```
/plugin install shipright-audit@shipright-audit
```

**Stay up to date.** Claude Code does not auto-update marketplaces outside Anthropic's own. From 0.9 on the plugin checks by itself each time Claude Code starts, in the terminal and in the desktop app: when a newer version is out it fetches it and says "ShipRight audit <new version> is ready: open Plugins and click Update." Then you only click Update. Turn the check off with `SHIPRIGHT_NO_UPDATE_CHECK=1`. Details: [INSTALL.md](INSTALL.md#updating). If Update does not show up, run `git -C ~/.claude/plugins/marketplaces/shipright-audit pull`, restart Claude Code, then click Update.

Then audit an app:

```
/shipright-audit:audit https://your-app.com
```

or just ask: *"Review my app and tell me what to fix first."*

**No questionnaire.** It starts right away and asks one thing in its first message: may it use the app like a real user? It keeps working on everything that does not need your answer, then waits for it. Reply yes, no, or yes with limits ("yes, but don't generate a video").

**App behind a login?** A browser window opens on your screen and you sign in there (`login.mjs`). The audit reuses that window's own browser profile, so it stays signed in even when your app swaps its sign-in token on every refresh, and it never sees your password. After sign-in it remembers where your app landed, so an app that your public page never links into is still audited. If the app signs it out anyway, it stops and says so: it never goes on signed out. Never type a password into a chat with any AI: chats are kept. Use an account with realistic data: empty screens hide the problems you care about.

## What's new in 0.11

0.10 found what was broken. 0.11 also judges how well each part is made, against written standards with links, so "it works, but it looks unfinished" becomes a list you can act on.

| The audit now checks | What you get |
|---|---|
| **A project brief first** | What the app is, who it's for, its promise and its 3 to 5 core jobs, written before any judging and quoted by later steps |
| **Every component** | 37 kinds (buttons, fields, dropdowns, tabs, tables, dialogs, toasts and more) checked for their required parts and states, with a link to the standard for each: a code field with no submit button, a dialog with no way out, a toast that never leaves |
| **The design system as a whole** | One line such as "4 card styles, 3 button styles, 11 spacing values (4 off-system), 2 dropdown kinds (native and custom)", with a crop of each odd one |
| **Pixel-level craft** | A block 4px off the edge the others share, one icon a different size, a column that wastes a wide screen, one gap that differs from its neighbors |
| **Motion** | A dialog that pops in with no transition, a transition that makes the user wait (over 700ms, or it blocks the next action), constant-speed moves, stutter, animations that push other content around, and motion with no system (too many curves or durations). Compared with `references/motion.md`, a guide to premium motion |
| **Mode switches and settings in context** | Whether you can always see which mode you are in (Free or Pro, Live or Test), and whether a screen puts 12 settings in front of its Start button |
| **The generic look** | A count against 10 signs of an AI-built page: "5 of 10 slop signs: a purple-to-blue gradient on the hero, 6 emoji used as icons, ..." |
| **Backend and security (look only)** | A key left in a script (shown masked), public source maps, missing security headers, weak cookies, errors that leak, APIs that answer with no sign-in. It only sends GET to addresses your app already called. This is not a penetration test. Nothing is attacked. |

Full list: [CHANGELOG.md](CHANGELOG.md).

Cursor, Codex, Antigravity, Copilot, Windsurf and others: see [INSTALL.md](INSTALL.md).

## Re-check after you fix things

Fixed some of the pains? Ask for a re-check:

```
/shipright-audit:audit https://your-app.example --recheck docs/shipright/audits/2026-12-02-your-app-example
```

Or in plain words: "re-check my app". Leave the folder out and it takes your latest audit of the same site. It visits the same screens at the same widths, gives every earlier pain a verdict (**Fixed**, **Partly fixed** or **Still there**) with a before and after pair, and runs the normal audit on anything new. You get a new audit folder with `recheck.md` (pain, verdict, before, after) and `before-after/`, one side-by-side image per pain. The reply starts with the count: "9 of 14 fixed, 2 new". Your earlier audit is never changed.

By hand: `node skills/shipright-audit/scripts/recheck.mjs <url> --audit <new audit folder> --recheck <earlier audit folder>`, after the normal scripts ran in the new folder.

## Improve: see the better version

The audit finds what is wrong. **Improve** designs what is better and shows it next to what you have:

```
/shipright-audit:audit https://your-app.com
```
```
/shipright-audit:improve
```

Or in plain words, after an audit: "improve my app". It takes your latest audit. To pick one, add its folder.

1. **Pain points:** your audit's pains, plus what users of 3 to 5 apps like yours complain about and praise, researched live with links, grouped into themes
2. **A better structure:** a map of your app now and a new one. Every change names the pain or the finding behind it, and every core job shows its steps now and new
3. **A look hunt:** first it writes down what your app's world is made of. Then it looks at 15 to 25 designs, most of them outside your category, keeps the 8 best with what each one teaches, and compares them with your app. Seen a design you love? Give it the screenshot or the link, and it starts there
4. **A cleaned-up page:** every item on your 3 screens gets a verdict (keep, shorten, hide, move or remove) with its reason, so nothing leaves a page in silence. Then 2 layouts per screen in plain grey boxes, and you pick
5. **3 directions for the look:** one calm, one bold, one wild card. Each has a signature, the one thing people would remember and that belongs only to your app. You see each on your most important screen, on desktop and phone, and pick one, or mix. If your own design system is worth keeping, the calm one is "Your system, done right"
   - **None of them?** It asks what's off, hunts again in new places and draws 3 new ones. It does not polish what you turned down
6. **Images, when they help:** your own, drawn in code, or made with an image tool you have connected, and only after your yes to the cost. With no tool you get a ready prompt per picture to paste into ChatGPT
7. **3 redesigned screens,** on desktop and phone, with their empty, loading and error states, real copy and live motion. In Claude they are made in Claude Design, everywhere else they are HTML files you open in a browser
8. **Checked by the audit's own scripts,** then shown as before and after pairs
9. **You choose per theme:** "fix in code" or "mockup first"

It asks you 4 things and waits for each answer: which 3 screens, which layout for each, which direction, and what to do with each theme. Before it makes images with a tool that costs credits, it asks too. It changes nothing in your app, never signs in to another app, and copies no logos, text or images from one: its gate compares the files. It remembers in one line on your computer (`~/.shipright/look-log.md`) which look it made, without any names, so your next app gets another one.

It needs an audit from 0.11 or later. The next step is build.

Everything lands in `docs/shipright/improve/<date>-<site>/`. How it works: [skills/shipright-improve/SKILL.md](skills/shipright-improve/SKILL.md).

## Build: the mockup becomes your app

You approved the design. **Build** puts it in your code:

```
/shipright-audit:build
```

Or in plain words, after improve: "build it". Run it in the folder with your app's code, or tell it which folder that is.

**Audit and improve change nothing in your app. Build does: it makes changes in your code, on a new branch.** Your live app stays as it is until you say yes to going live.

1. **A safe place first.** A new branch, sample data, and your app running on your own computer. Calls to your live address are refused and counted. When your app only knows its live database, build makes a small local stand-in with invented records
2. **A plan in plain words.** What you will see per theme, how big it is, and what needs your yes: a database change, a new package, anything that costs money. It starts when you say go
3. **One theme at a time.** You get one picture with before, mockup and built, and a local page to click. Then it asks: OK to go on? Say "do them all" to skip that wait
4. **Compared with the mockup by measuring,** not by eye: order, size, color, type, space and motion. "Fixed" means it was seen working in the page
5. **Proof at the end.** A full re-check against your first audit: "11 of 12 pains fixed. 5 of 5 themes built.", with before and after pairs
6. **Going live, one yes at a time:** database change, push, preview, merge. It says first what each one does in your project, and how to undo it

Database changes only add: nothing is dropped, renamed or emptied, every new table has access rules, and the file is yours to run. Build never runs it on your live database.

What it cannot promise: the block covers Node apps and ShipRight's own browser. For a server in another language it checks the code first, and uses a stand-in or asks when it cannot be sure.

Everything lands in `docs/shipright/build/<date>-<site>/`. How it works: [skills/shipright-build/SKILL.md](skills/shipright-build/SKILL.md).

## What you get

A pain map in `docs/shipright/audits/<date>-<site>/pain-map.md` (each audit gets its own folder) and a short reply. If you run it inside ShipRight's own repo, the audit goes to `~/shipright-audits/` instead, so it never lands in ShipRight's source. Every pain looks like this (sample from an invented app):

| ID | What happens | Where | Who | Breaks | Severity | Cause | Source |
|---|---|---|---|---|---|---|---|
| P03 | On phone, "New order" is 2 taps deep inside the menu, on every screen | Home, Orders · `screens/home-390.png` | Staff at the counter | Make frequent tasks fast | 3 Major | layout | Found by 3 of 3 reviewers |

Then the reply, in this order:

1. **Verdict** in one line, and the one theme to fix first
2. **Keeps:** what works and must survive any redesign
3. **Top pains:** Blockers and Majors, each with its screenshot
4. **Themes:** 3 to 5 groups you can approve faster than 30 rows
5. **Decisions for you:** up to 4, with a recommended pick
6. **Confidence** and what could **not** be verified

## How it works

It follows the method expert designers use, one rung at a time:

0. **Start, and ask one question:** installs its browser tools outside your app, reads your design rules if the folder is about your app (`owner-rules.mjs`), crawls, and only opens a sign-in window or asks about data when it has to. Its first message asks one question: may it use the app like a real user? It waits for your answer before any step that needs it
0b. **Write the project brief** before any judging: what the app is, who it's for, its main promise, and later its 3 to 5 core jobs and the moment each screen serves
1. **Reach every screen** at phone and desktop width, signed in and signed out, and once more as an emulated iPhone (`crawl.mjs`), flag a login wall or empty screens, and list what only a real phone can prove
1b. **Open every safe control** (`explore.mjs`), at both widths: every menu, dialog and pop-over, tooltips on icon buttons, and buttons that do nothing or throw errors. It stops before anything that saves, sends or spends, presses Create or Add only when they clearly just open something, and flips switches only after your yes. With your yes it also tests every setting on a settings page, pressing Save where the page has one, puts each back and confirms it after a reload. It never touches account, billing, key, password, email, integration, sharing, role or data settings. It also presses each in-app back arrow (it must go back), opens every tab of a section (the content must not jump), finds two controls that open the same list, and, with your yes, checks that the options of a theme switcher or view toggle are all still there after use. It also checks that anything you can star, pin or bookmark can be filtered
1c. **Open existing results, read-only** (`samples.mjs`): past chats, library items, projects and files, by their link or through the View button on their card, checked for media that never loaded, clipped text and unnamed buttons
2. **Name the core tasks** as user goals
2b. **Map each item's life:** every state a project, order or draft can be in, the actions offered in each, and whether each state has one clear next step, a way back in, final actions only when ready, and a failure that explains itself
3. **Pass 1: walk each task** as a first-time user, screenshotting every step at both widths (`walk.mjs`). Before a step you approved that spends, it reads the cost the app shows (credits or $) and when that is over your limit (under $1 or 10 credits unless you name another) or unclear, it stops and asks you in the chat before it skips the step
4. **Pass 2: check each screen** against the 10 usability heuristics, layout and hierarchy, work-screen rules and WCAG 2.2 AA basics, with independent reviewers when your tool supports subagents
4b. **Compare with the category leaders:** what the 3 to 5 apps your users already know do, researched live with a source link per row: how each feature works (set once or every time, how it is called up, what happens before anything is sent), and whether each thing lives where users expect it
4c. **Check AI choices:** for every feature where AI decides for the user, whether they can change each choice, at the level they work at, and add their own
4d. **Check every component** against the standards library (`components.mjs`, `references/components.md`): its parts and its states, at both widths
5. **Pass 3: visual craft:** pills, counts, too many labels, a buried main action, alignment, spacing, corner shape, layering, clipped text, a page that jumps after loading, template text left in view, faint icons, things that stick out of their box, duplicates on one screen, stacked rows of controls, input and button outlines too faint to see, one card with tighter padding than the rest, and content that shows through a sticky top bar or message box, status lists in the wrong order or with no filter, set-once settings on work screens, labels floating mid-box and risky checkboxes ticked by default (`visual.mjs` measures them at both widths after each page finishes loading), blocks a few pixels off the shared edge, mixed icon sizes, wasted width and uneven gaps, plus the same component looking different from screen to screen and a design-system inventory of every token and component style (`consistency.mjs`), and how dialogs, drawers and panels appear and go away (`explore.mjs`). Every lead the scripts measure must end up as a pain or be rejected with a reason
5b. **Pass 4: taste:** first impression, focal point, type, color, space, surfaces, icons, the generic template look and polish, scored 1 to 5 with reasons, because "it works but I'm not a fan of the UI" is a finding too. The generic look is counted against 10 written signs (`references/ai-slop.md`)
5c. **Mode switches and settings in context:** is the current mode always visible, does switching say what changes, and are settings shown at the moment they matter
5d. **Backend and security, look only** (`surface.mjs`): what the app already sends to any visitor. Only GET, only addresses the app itself called, nothing changed
6. **Name what works** (at least 3 Keeps). A new kind of control only counts when the screen says how to use it
7. **Write each pain** with evidence, the heuristic it breaks (or your own rule, quoted), severity and cause. What you chose on purpose is listed as respected, not as a pain
8. **Find what is missing** (empty states, errors, 404, recovery paths)
9. **Rank** by impact, confidence and effort, then group into themes
10. **Re-check and gate:** it rereads the screenshot behind every Blocker and Major, then `check-stage.mjs` refuses a pain map with missing evidence, screenshots that do not exist, undecided visual leads, or claims resting on a mid-load screenshot

## What the audit will not do

- Edit, install into, deploy or push your app. Improve does not either. Only build changes your code, on a new branch, and it never pushes, merges or deploys without your yes
- Publish, post, send, delete, pay, generate, save, connect or flip a switch in your live app without asking, or type into forms that may autosave. It tells you everything it created and offers to clean up
- Go on signed out without telling you, or read a file that lists your current complaints before it has finished
- Take your silence as a no, or as a yes: it waits for your answer before it uses anything
- Follow a link or redirect to a sign-in or permission page on another site, or press Continue, Save or Confirm before your yes
- Attack your backend: it never sends POST, PUT, PATCH or DELETE, never changes an ID or a parameter, never tries a sign-in and never scans ports or other hosts. A key it finds is shown masked, never in full
- Type into an account password, card number or API key field, even with your yes
- Invent user quotes, complaints or numbers
- Replace real users: expert findings are predictions, so it tells you which 3 to test
- Replace a full accessibility audit: it runs the quick checks and says what it could not verify

## Results

Coming soon. The benchmark in [benchmarks/](benchmarks/) compares 3 arms on 4 apps with answer keys:

- **No skill**, a **careful one-paragraph prompt**, and **shipright-audit**. Beating the careful prompt is the real test.
- **Blind grading** by 2 graders from different model families, checked against hidden control reviews and human labels.
- **95% confidence intervals**, failed runs counted as 0, and a "where it loses" list.

## Requirements

Node 18 or later. The audit installs Playwright itself, in `~/.shipright/tools`, never in your app. The scripts use Playwright's Chromium, then your installed Microsoft Edge or Google Chrome, then Playwright's WebKit. Without Playwright, the audit still runs by hand and says what it could not check.

## Part of ShipRight

ShipRight is a set of product and design skills for AI builders: [aiwithaltaz/shipright-skills](https://github.com/aiwithaltaz/shipright-skills).

## License

[MIT](LICENSE)

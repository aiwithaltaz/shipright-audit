# ShipRight Audit

**Audit your app, get a fix pack, paste it in.**

[![Follow @ai.with.altaz on Instagram](https://img.shields.io/badge/Instagram-@ai.with.altaz-E4405F?logo=instagram&logoColor=white)](https://www.instagram.com/ai.with.altaz/)
[![Stars](https://img.shields.io/github/stars/aiwithaltaz/shipright-audit?label=Star%20this%20repo&color=2f6f4f)](https://github.com/aiwithaltaz/shipright-audit)
[![License: MIT](https://img.shields.io/badge/License-MIT-555)](LICENSE)

You built an app with AI and something feels off. ShipRight goes through it like a senior product designer: it opens each page, takes screenshots on desktop and phone, clicks through the menus, tabs and buttons, and judges what it sees. Then it gives you the fixes to paste into Claude Code, Cursor, Lovable or any other tool. Free and open source.

> "Whatever the skill found, even I couldn't find those things."<br>
> Altaz, UX design manager and maker of ShipRight, after the first test on his own app

![The audit report of a sample app: what is great, a "Copy part 1" button, and a card for each finding with its picture, the fix and a "Copy fix" button.](examples/report/report.png)

Install it in **Claude Code** (two separate prompts):

```
/plugin marketplace add aiwithaltaz/shipright-audit
```
```
/plugin install shipright-audit@shipright-audit
```

Then:

```
/shipright-audit:audit https://your-app.com
```

Or just ask: *"Review my app and tell me what to fix."* Cursor, Codex, Copilot and others: [INSTALL.md](INSTALL.md).

## What you get

Two files, in `docs/shipright/audits/<date>-<site>/`:

- **`report.html`**: open it in your browser. It shows what is great, and a card for each problem with its picture, the fix and a **Copy fix** button.
- **`fix-pack.md`**: the same fixes as text for your coding tool, in parts of at most 8. Each fix says where it is, what to do, what must stay the same, and how to check it.

Names, emails, phone numbers, private links and keys are hidden in both files, in the words and in the pictures. Look through the pictures once before you share the report. The folders with raw screenshots hold a note: do not share.

## How it works

1. **It opens every screen** and takes screenshots of it on desktop and phone, also the ones behind tabs and menus.
2. **It tries every safe control** and lists each one: opened, the same as another, held for safety, or could not be opened.
3. **It walks your app's main jobs** like a first-time user, and looks at how the 3 best-known apps of your kind do them.
4. **It measures and looks,** against [one list of checks](skills/shipright-audit/references/checks.md).
5. **It writes the fixes.** Four kinds: **Broken**, **Hard to use**, **Looks unfinished** and **Missing**. One finding per cause, and no limit on how many.

**One question, then it works.** In its first message it asks if it may use your app like a real user: flip switches, change settings, send a test message. Say yes, no, or yes with limits ("yes, but don't generate a video"). After your answer it only stops for a sign-in, a cost over your limit, or a danger.

**App behind a login?** A browser window opens and you sign in there. The audit never sees your password. Never type a password into a chat with any AI. Use an account with real-looking data: empty screens hide the problems you care about.

**Want it deeper?** Add `--deep`: 3 more looks at every screen, more comparisons, and every component held against its standard. It takes longer and costs more.

## Check what got fixed

```
/shipright-audit:audit https://your-app.com --recheck
```

Or say "re-check my app". It visits the same screens again and says for each problem: **Fixed**, **Partly fixed** or **Still there**, with a before and after picture. It reads older audits too.

## Real example: one audit, then a re-check

We audited our own app, an AI teleprompter, fixed what it found, then ran the re-check. **13 of 17 pains fixed.** The re-check took every picture below by itself, at the same screen size, before and after.

**On a phone, words ran off the edge and the camera box covered the script.**

![Before: words cut off and covered by the camera box. After: the script fits the screen.](examples/teleprompter/phone-text-fits.png)

**On a phone, the bottom buttons ran into each other.**

![Before: Record overlaps the microphone button. After: the buttons are spaced out.](examples/teleprompter/phone-buttons-spaced.png)

**On desktop, the camera box covered the end of each line.**

![Before: the camera box sits on top of the script. After: the script stops above it.](examples/teleprompter/camera-box-clear.png)

The audit found the problems and the owner fixed them. The audit changes nothing in your app. The pictures show a test script, not real user data.

## I tested it on my own apps, against my own notes

I'm a UX design manager. For each test I listed the problems I knew about in my own app, then judged every finding and compared the audit with my list.

| My app | Version | Findings that were real problems | Problems on my list it also found |
|---|---|---|---|
| [Everthread](https://www.everthread.dev), an AI chat app | 0.5 | 18 of 18 | 5 of 21 |
| Everthread, second test | 0.6 | 26 of 27 | about 2 of 8 |
| [SocialGhost](https://trysocialghost.com), an AI video tool | 0.7 | 32 of 32 | about 2.5 of 16 (I wrote this list after reading the audit) |
| Everthread, third test | 0.8 | about 36 of 39 | about 11.5 of 19 |
| AI teleprompter | 0.9 | about 16 of 17 | 3 of 6 |

**About 95% of what it found was real,** and a lot of it I had missed myself. In the first test, all 18 findings were real and about 13 of them were not on my list.

**What it found, for example:**

- **Everthread:** a cost of "$0.27" with no word about what it was for, settings for a developer tool shown to every user, and the brand color missing from the app.
- **Teleprompter:** on a phone, words ran off the edge and the bottom buttons ran into each other. The pictures are above.
- **IVC 2026, an event registration desk:** on a phone, the desk screen didn't fit, and a bar covered the Search button. This was an early version of ShipRight, before I kept scores.

**It doesn't replace your own eyes.** I also saw things it missed, and many of those are checks now. A half point means it found part of the problem. Version 0.15 is new and in testing now, so it has no row yet. Did it get something wrong in your app? [Open an issue](https://github.com/aiwithaltaz/shipright-audit/issues).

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

It needs an audit from 0.11 or later. At the end you paste the plan into your coding tool.

Everything lands in `docs/shipright/improve/<date>-<site>/`. How it works: [skills/shipright-improve/SKILL.md](skills/shipright-improve/SKILL.md).

## What the audit will not do

- Edit, install into, deploy or push your app. Improve doesn't either.
- Publish, post, send, delete, pay, save or flip a switch in your live app without asking. It tells you everything it made.
- Create data to see a state, without your yes.
- Go on signed out without telling you, or sign in to another site.
- Attack your backend. It only reads what your app already sends to any visitor. This is not a penetration test.
- Type into a password, card number or API key field, even with your yes.
- Invent quotes, complaints or numbers.
- Replace real users. Its findings are predictions: try the top 3 with a few people.
- Replace a full accessibility audit. It runs the quick checks and says what it could not check.

## Updates

**Stay up to date.** Claude Code does not auto-update marketplaces outside Anthropic's own. From 0.9 on the plugin checks by itself each time Claude Code starts, in the terminal and in the desktop app: when a newer version is out it fetches it and says "ShipRight audit <new version> is ready: open Plugins and click Update." Then you only click Update. Turn the check off with `SHIPRIGHT_NO_UPDATE_CHECK=1`. Details: [INSTALL.md](INSTALL.md#updating). If Update does not show up, run `git -C ~/.claude/plugins/marketplaces/shipright-audit pull`, restart Claude Code, then click Update.

## Requirements

Node 18 or later. The audit installs Playwright itself, in `~/.shipright/tools`, never in your app. The scripts use Playwright's Chromium, then your installed Microsoft Edge or Google Chrome, then Playwright's WebKit. Without Playwright, the audit still runs by hand and says what it could not check.

## Part of ShipRight

ShipRight is a set of product and design skills for AI builders: [aiwithaltaz/shipright-skills](https://github.com/aiwithaltaz/shipright-skills).

## Who makes this

Altaz Lavji, a UX design manager who builds apps with AI. I share how I build and test ShipRight on Instagram: [@ai.with.altaz](https://www.instagram.com/ai.with.altaz/). If it helped your app, a star on this repo helps others find it.

## License

[MIT](LICENSE)

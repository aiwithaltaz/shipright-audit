# ShipRight Audit

**Something feels off in the app you built with AI? Give this your link. It checks every screen like a senior designer would, and hands you the fixes to paste.** Free and open source. You don't need to read code.

## Start here

Open **Claude Code** and send these 3 messages, one at a time. Put your own link in the last one.

```
/plugin marketplace add aiwithaltaz/shipright-audit
```
```
/plugin install shipright-audit@shipright-audit
```
```
/shipright-audit:audit https://your-app.com
```

**Using Cursor, Codex or another AI coding tool?** Send this one message instead:

```
Clone https://github.com/aiwithaltaz/shipright-audit
into a folder outside my project. Read skills/shipright-audit/SKILL.md in it,
and follow it to audit my app: https://your-app.com
```

<details>
<summary><b>Never used Claude Code? Start with this.</b></summary>
<br>

1. Get the [Claude desktop app](https://claude.com/download) and sign in. Claude Code is part of it, and needs a paid Claude plan.
2. Open the **Code** tab and pick any folder, a new empty one is fine. The report is saved there.
3. Send the 3 messages from above, one after the other.

You don't need the terminal, and it never changes your code.
</details>

![Your app, checked like a senior designer would. A booking page with one line marked in red, and next to it the finding with a Copy fix button.](examples/audits/hero.png)

## What happens next

**1. It asks one question:** may it use your app like a real user? Copy one of these.

| You want | Reply |
|---|---|
| A full test | `Yes` |
| A full test, and one test booking or order | `Yes, and send one test` |
| Only look, touch nothing | `No` |

If your app has a login, a browser window opens and you sign in there. Your password never goes into the chat.

**2. It works by itself.** You see many small messages. It is **not finished** until it says where `report.html` is. If it asks something on the way, answer it, and it goes on.

**3. You open `report.html`** and see every problem, the worst first.

![The report: problems counted by priority, a part with its list of problems and a Copy part 1 button, and one problem with its picture and a Copy fix button.](examples/audits/report.png)

**4. You copy and paste.** Press **Copy part 1** and paste it into your coding tool: Claude Code, Cursor, Lovable or any other. Or copy only the one fix you want.

**5. You check it.** This looks at the same screens again and says what is fixed:

```
/shipright-audit:audit https://your-app.com --recheck
```

![Before: on a phone, words ran off the edge and the camera box covered the script. After: the whole script fits.](examples/audits/fixed.png)

## What it found in 6 real apps

I ran it on my own apps while I built it, and checked its findings by hand.

| App | Screens | Findings | Right | For example |
|---|---|---|---|---|
| [SocialGhost](https://trysocialghost.com), AI video tool | 16 | 32 | 32 | Settings said the channel was active. Its sign-in had expired. |
| [Everthread](https://www.everthread.dev), AI chat app | 31 | 39 | 36 | Opening an old paid chat quietly switched new chats to a paid model. |
| Content planner | 24 | 28 | not counted | Making a new post removed the last draft, with no warning. |
| Instagram reply tool | 13 | 29 | 27 | The form said "once per person". One person got the same reply twice. |
| AI teleprompter | 4 | 17 | 16 | Retake threw away the only recording, with no question. |
| Pet sitting site | 14 | 26 | 25 | A reload wiped a half-filled booking. |

**171 findings. Of the 143 I checked, 136 were right.** It misses things too, and I list those as well.

I fix my apps from these lists. Open one and see what you can still find.

### [→ See every finding, app by app](FINDINGS.md)

## Good to know

<details>
<summary><b>Will pasting the fixes break other screens?</b></summary>
<br>

That is the usual trouble with pasting fixes one by one, so each fix also says what must stay as it is. A problem that is on many screens is one fix, in the shared part, not ten. The pack comes with your app's own colors, sizes and spacing, so your AI doesn't invent new ones. After each part, look at your app, and use `--recheck` at the end.
</details>

<details>
<summary><b>Is it safe on a live app?</b></summary>
<br>

It never changes your code. Without your yes it does not send, publish or generate anything. A test booking goes out only when you ask for it: once, with TEST in its name, and never with a payment. Even with your yes it never publishes, deletes, pays, invites people, or touches passwords, API keys and billing. A button it is not sure about is left alone, or pressed in a window that can't send anything. The report lists what it did not press.

It is not a security test, and it does not replace a full accessibility audit or real users.
</details>

<details>
<summary><b>What does it cost?</b></summary>
<br>

ShipRight is free. The AI work comes out of your own Claude plan or API key. The audit of the 14-screen pet sitting site took about 11 minutes and about $9 at API prices. Add `--deep` for a longer look at everything. That costs more.
</details>

<details>
<summary><b>Can I share the report?</b></summary>
<br>

Names, emails, phone numbers, private links and keys are hidden in the text and in the pictures. Look through the pictures once before you send it. The folders with raw screenshots are not for sharing.

Everything is in `docs/shipright/audits/<date>-<site>/`: `report.html` to read, `fix-pack.md` with the same fixes as text, and `ui-rules.md`, the design rules your coding tool can follow from now on.
</details>

<details>
<summary><b>What does it check?</b></summary>
<br>

More than 100 things, in [one list](skills/shipright-audit/references/checks.md): can people finish the job, is the most important thing first, do buttons and menus behave, does it fit a phone, does it work with a keyboard, does it look made with care. It also looks at how the 3 best-known apps of your kind do it. Scripts measure what can be measured, and the AI judges the rest on screenshots.
</details>

<details>
<summary><b>How do I update it?</b></summary>
<br>

When a new version is out, Claude Code says so at the start. Type `/plugin`, open **Installed**, pick **Shipright audit** and click **Update**. If the button does not show up: [INSTALL.md](INSTALL.md#updating).

You need Node 18 or later. The audit installs its browser in its own folder, never in your app.
</details>

<details>
<summary><b>What is <code>/shipright-audit:improve</code>?</b></summary>
<br>

An extra step after an audit, still in testing. It plans a better structure and draws a new look for 3 of your screens, and you choose along the way. [How it works](skills/shipright-improve/SKILL.md).
</details>

## Try it, and tell me what it missed

This is a beta, and I'm looking for people who build apps with AI. [Open an issue](https://github.com/aiwithaltaz/shipright-audit/issues) or write me on Instagram: [@ai.with.altaz](https://www.instagram.com/ai.with.altaz/).

**Did it help? A star helps others find it.**

[![Stars](https://img.shields.io/github/stars/aiwithaltaz/shipright-audit?label=Star%20this%20repo&color=2f6f4f)](https://github.com/aiwithaltaz/shipright-audit)
[![Follow @ai.with.altaz on Instagram](https://img.shields.io/badge/Instagram-@ai.with.altaz-E4405F?logo=instagram&logoColor=white)](https://www.instagram.com/ai.with.altaz/)

Made by Altaz Lavji. I've been a UX designer for 12 years, and I build apps with AI.

More skills for people who build with AI: [shipright-skills](https://github.com/aiwithaltaz/shipright-skills). License: [MIT](LICENSE).

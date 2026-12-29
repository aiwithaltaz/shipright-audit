# What ShipRight found in 6 real apps

These are my own projects. I ran the audit on each one while I built it, then went through the findings by hand and counted how many were right (for all but one). Five of the runs used earlier versions, and a good part of these problems is fixed by now.

**I fix my apps from these lists. Open SocialGhost or Everthread and see what you can still find.** If you find something that isn't on the list, [tell me](https://github.com/aiwithaltaz/shipright-audit/issues).

| App | Screens | Findings | Right |
|---|---|---|---|
| [SocialGhost](#socialghost), AI video tool | 16 | 32 | 32 |
| [Everthread](#everthread), AI chat app | 31 | 39 | 36 |
| [Content planner](#content-planner) | 24 | 28 | not counted |
| [Instagram reply tool](#instagram-reply-tool) | 13 | 29 | 27 |
| [AI teleprompter](#ai-teleprompter) | 4 | 17 | 16 |
| [Pet sitting site](#pet-sitting-site) | 14 | 26 | 25 |
| **All** | **102** | **171** | **136 of the 143 I checked** |

**How to read the lists.** Blocker: it stops people or loses their work. Major: it slows many people down. Minor: it annoys. Polish: small things that make an app look unfinished. The words are shortened. It also found 3 security and privacy issues. Those I don't list here.

Click a line with a ▸ to open it.

## SocialGhost

[SocialGhost](https://trysocialghost.com) makes videos for YouTube channels without a face on camera. 16 screens, 32 findings, all 32 right.

<details>
<summary><b>12 major problems</b></summary>

- Settings said the YouTube channel was active. Its sign-in had expired, and only one other page said so.
- The dashboard asked to connect a channel, right above "Your channel is connected".
- One page said to run the analysis first. Another page already showed the result.
- The only instruction for the analysis pointed to a "legacy dashboard" that doesn't exist.
- One video card showed numbers that didn't match the rest of the app.
- A floating bar covered the buttons of the idea cards under it.
- Pictures didn't load on 7 project cards.
- On a phone, projects stayed in 3 columns, so a title read "5 AI Se…".
- On a phone, the dashboard and the calendar ran off the right edge, today included.
- On a phone, the menu was a row of icons without words.
- "Review Issue" on a failed post did nothing.
- A click on a project opened nothing, so a draft couldn't be watched before publishing.

</details>
<details>
<summary><b>13 minor problems</b></summary>

- "Needs Work" listed 8 projects, but not the two that had failed.
- One card said "Draft", "Ready to go" and "Ready to post" at once.
- "Est Success Rate: 80%", with no word on what success means.
- Small steps showed their price. The expensive one didn't.
- Videos were named by machine codes, so nobody could tell them apart.
- Voices lived in two places. One said 0, the other 16.
- Two numbers had the wrong line under them: "Avg CTR" said "engagement rate".
- Icon buttons didn't say what they do.
- Things kept moving for people who asked their computer for less motion.
- The product picture on the landing page was an empty dashboard.
- No pricing page. The price was hidden in one answer of the questions.
- One video in the library couldn't be loaded, and nothing said so.
- "Let Ghost Generate Your Video" generated nothing. It only opened another page.

</details>
<details>
<summary><b>7 polish problems</b></summary>

- A hint named a button that has another name.
- Three pages showed the app's name where the page's name belongs.
- Internal words on the screen, like "production pipeline".
- "No projects scheduled for today" stood under every day of the week.
- On a phone, the email in the profile was cut off.
- Opening one question stretched the card next to it into an empty box.
- The grey side menu stopped halfway down long pages.

</details>

**I found, and it missed:** unfinished template text on the screen ("How to [action] with AI"), icons too light to see, and labels spilling out of their card. All three are checks now.

## Everthread

[Everthread](https://www.everthread.dev) is a chat app for many AI models. 31 screens, 39 findings, 36 right.

<details>
<summary><b>6 major problems</b></summary>

- "1 to review" took 3 clicks and 2 wrong pages to reach the thing to review.
- On a phone, three pages had no menu button, so there was no way to another part of the app.
- The spending window cut off its own text and the button to set a budget.
- Only opening an old paid chat switched the next new chat to a paid model.
- The landing page promised 5 quick questions. The button opened a plain sign-up form.
- When a small app broke, raw code errors landed in the chat.

</details>
<details>
<summary><b>23 minor problems</b></summary>

- One place said memory was off, another said it was on.
- Two buttons side by side were both called "Auto".
- 8 thinking levels, and two of them had the same description.
- Two menus ran off the bottom of a laptop screen.
- "Compare models" never said that it adds a second answer.
- Prices and sizes were written for developers: "$2 / $10 per 1M tokens".
- A connection said "Not ready yet" and still offered "Try it in a chat".
- "Projects" meant two different things.
- Two search boxes on one page.
- The box to tell the app something about you had no label.
- On a phone, the one tab with something waiting was off the screen.
- The "not found" page read like a crash report, with no way back.
- Several quick clicks brought up a bare "Error 503" page.
- Messages scrolled under the top bar, and the words printed over each other.
- Skills were listed by file name, with no line on what they do.
- Agents for everyday people sat under "Human resources" and "After sales".
- Making your own agent opened a form for developers.
- A dark landing page led to a white sign-up page that looked like another product.
- The library showed the same card twice.
- On a phone, the name of the model was cut off.
- On a phone, some loads showed no way to pick a model.
- On a phone, chats jumped after they had loaded.
- Three almost equal names for three different jobs: "Connectors", "Connect apps", "Connect APIs".

</details>
<details>
<summary><b>7 polish problems</b></summary>

- On a phone, two icons touched the links at the bottom.
- Every page logged a failed request behind the scenes.
- Black strips at the edges of one list on a phone.
- "Log in" here, "Login" there.
- A date shown as "11/5/2026, 2:40:52 PM".
- Arrows too faint to see.
- Page titles that read like file names.

</details>

**It was wrong about 3:** field labels that move up when you type, a side menu that shows its words when you point at it, and an account it called required that is optional. It knows all three now.

**I found, and it missed:** the model picker sits far from the message box, there was no sign-up with Google, and tips were too faint to read.

## Content planner

A tool that finds ideas and writes posts. 24 screens, 28 findings. I fixed the app straight from the list and didn't count.

<details>
<summary><b>4 blockers</b></summary>

- Making a new post removed the last draft from every list, with no warning.
- "Continue" on a new idea answered with raw code.
- A floating button sat on top of the main button of 4 screens.
- On a phone, a post could not be finished: no save, no approve, no editor.

</details>
<details>
<summary><b>8 major problems</b></summary>

- A picture with empty boxes instead of words was marked "Ready".
- A failed run didn't say why, and offered no second try.
- On a laptop, Settings and Sign out were cut off at the bottom of the menu.
- No "Forgot password".
- "Approve" never said if it posts at once or only marks the draft.
- The same automation was "Active" on one page and "Needs attention" on the next.
- A failed check said only "failed safely", with nothing to do about it.
- On a phone, the library was wider than the screen.

</details>
<details>
<summary><b>11 minor problems</b></summary>

- A wrong address showed a bare white page.
- Back went to a fixed page, not to where you came from.
- One step had three names: Continue, Generate post, Open.
- The first "Generate" didn't give a post, only a direction.
- "Pass" didn't say what it does, or if it can be undone.
- A fixed bar covered what was behind it.
- A list opened off the bottom of the screen.
- "All caught up" stood next to "1 failing".
- The numbers for "needs you" didn't match between pages.
- Two different pages started the same kind of post.
- Steps were laid out as 1, 3, 2.

</details>
<details>
<summary><b>5 polish problems</b></summary>

- Labels held whole sentences in capitals.
- A hint showed "\n" as text.
- The line under the logo was cut off.
- A button called "More" opened something called "Evidence".
- 152 cards, each with a bright main button.

</details>

## Instagram reply tool

It answers comments with a private message. 13 screens, 29 findings, 27 right. The two that were off are somewhere in this list: I counted them, and didn't write down which.

<details>
<summary><b>3 major problems</b></summary>

- On a phone, every page started with the whole menu. The main button came after more than half a screen.
- On a phone, tables were cut off, and the column that says if the message was sent was out of sight.
- The form said "once per person". The list said something else, and one person got the same reply twice.

</details>
<details>
<summary><b>16 minor problems</b></summary>

- 17 posts to pick from in a tiny box, all named "Reel".
- One account had two different "connected" dates.
- A new automation went live on Save, with no preview and no test.
- One keyword per automation, so a second word meant typing it all again.
- A draft written by the assistant was gone after a reload.
- The activity list didn't say which post a comment was on.
- The home page showed nothing that needs you now.
- A wrong link showed a bare page with no way back.
- The edit page showed "Paused", with no button to turn it on.
- The picked post was marked by a thin line that was easy to miss.
- On a phone, links were too small to tap.
- 38 seconds of "Thinking...", with no way to stop.
- The way to the password page was a grey email address that didn't look like a link.
- An empty form didn't mark which fields were missing.
- The assistant wrote a draft for a post that already had one.
- The message box moved down the page with each answer.

</details>
<details>
<summary><b>8 polish problems</b></summary>

- Short button labels broke into two lines.
- A column that was always empty.
- The page title jumped between sections.
- A label moved left and right from card to card.
- A long account name was cut off.
- A summary took half a row and left the other half blank.
- A sentence was cut in the middle of a word.
- A counter only updated after a reload.

</details>

**I found, and it missed:** paused items sat above active ones with no filter, settings you touch once took space on the work screens, and step numbers floated in the middle of their boxes. All three are checks now.

## AI teleprompter

It follows your voice while you read. 4 screens, 17 findings, 16 right. After the fixes, the re-check counted **13 of 17 fixed**.

<details>
<summary><b>1 blocker and 2 major problems</b></summary>

- "Retake" threw away the only recording, with no question.
- It planned where to cut the video, but you had to make every cut again by hand.
- When it didn't hear you, the text stopped, with no way to scroll on.

</details>
<details>
<summary><b>9 minor problems</b></summary>

- On a phone, the bottom buttons ran into each other.
- On a phone, long words ran off the edge.
- The video came in a format Instagram doesn't take, and it said so only after recording.
- The camera box covered the script.
- When the camera failed, there was no "try again".
- "1 repeated phrase found", without saying which one.
- The recording settings were out of sight.
- Nothing said that Start turns on the camera, or where the video is kept.
- When it paused, the only sign was a small grey label in the corner.

</details>
<details>
<summary><b>4 polish problems</b></summary>

- Outlines of buttons and lists too faint to see.
- A wrong address showed the page of the hosting company.
- Two main buttons fought for attention.
- The summary counted 1 cut when there were 2.

</details>

**It was wrong about 1:** the empty first screen, which was on purpose.

**I found, and it missed:** settings were lost after a reload, and it wasn't clear how to cut a video.

## Pet sitting site

A booking site for people who leave their pet with a sitter. 14 screens, 26 findings, 25 right. This run used version 0.15.

<details>
<summary><b>3 major problems</b></summary>

- A reload wiped a half-filled booking, with no warning.
- The site never said who the sitter is: no name, no photo, no reviews.
- Insurance and vaccination papers were required, but nothing said how to send them.

</details>
<details>
<summary><b>12 minor problems</b></summary>

- A wrong address showed a line of raw code.
- The site blocked its own visitor counter.
- "Discard draft" threw the booking away at once.
- The browser couldn't fill in name and phone, and the number didn't format itself.
- Drop-off, pickup, meals and routine all went into one text box.
- Two pets meant filling in the whole form twice.
- Nobody could tell what cancelling costs.
- Pet insurance was required, but the top of the home page left it out.
- The packing list forgot every tick after a reload.
- Cats could be booked, but all the tips were for dogs.
- The logo and the bottom links were hard to hit with a thumb.
- A game left its picture floating in an empty band.

</details>
<details>
<summary><b>9 polish problems</b></summary>

- A result looked like a button.
- A dog that is too heavy got a technical message.
- Answers snapped open in one jump.
- Buttons gave no sign that they were pressed.
- Lines too long to read on the legal pages.
- The legal pages showed a build code where people look for a date.
- Game pages started further in than the others.
- The bottom of the page lined up with nothing.
- A blue ring stayed after a mouse click.

</details>

**It was wrong about 1:** it said a dropdown doesn't open. It does. The automated browser just can't see that list.

**I found, and it missed:** a long form belongs on its own page and not in a window on top, in a list of questions only one should be open at a time, and a pickup address should show the distance and the price right away. All three are checks now.

---

**Want this list for your app?** [Start here](README.md#step-by-step).

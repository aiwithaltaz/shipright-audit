# Pain map: <app name>

Audited: <date> · Screens in scope: <n> · Tasks walked: <n> · Controls opened: <n of m> · Reviewers: <n> · Method: <crawl / by hand / screenshots> · Widths seen: <390, 1280, or the width you actually saw> · Data: <realistic / sparse / empty>
Phone coverage: <x of y> in-scope screens · Used as a user: <yes (n actions) / yes with limits: "owner's words" (n actions) / no / not answered (unattended)> · Competitor research: <live, checked <date> / from knowledge, no web tool>
<only in a re-check: Re-check of: <the earlier audit folder> · <N> of <M> fixed, <K> new>
Scope: <the core tasks audited>
Out of scope: <what was not audited>
Context used: <users, business goal, analytics, owner rules read (owner-rules.md), files skipped for fairness: or "none given">

## Project brief

Written before any judging (Step 0b). Later steps quote it: settings in context, mode switches, the generic look. Core jobs: 3 to 5, split with ";" or listed under the line. Sources: the landing page, the app's own copy, the README or docs in the folder, the owner's answer.

- What it is: <the app in one line>
- Who it's for: <the people it is built for>
- Main promise: <what it says the user gets>
- Launch stage: <live, beta, preview or not sure, and where that came from: the owner's answer, or words on the page such as "Preview only">
- Signature elements: <the creative choices that make it distinct (a story, an illustration style, a voice), or "none found">
- Core jobs: <job 1; job 2; job 3>
- Sources: <where each part comes from>

One row for every screen in Screens.

| Screen | The moment it serves |
|---|---|
| <screen> | <for example "Before recording: set up once"> |

## First impression

<2 or 3 sentences: what a new user feels in the first 5 seconds, and the one change that would help most>

T8 quotes the slop count from `visual/visual.md` ("Generic look") with the signs named, like: 5 of 10 slop signs: a purple-to-blue gradient on the hero, 6 emoji used as icons. See `references/ai-slop.md`. Slop alone is not a pain.

| Area | Score (1-5) | Why |
|---|---|---|
| T1 First impression | | |
| T2 One focal point | | |
| T3 Typography | | |
| T4 Color | | |
| T5 Space and rhythm | | |
| T6 Surfaces and depth | | |
| T7 Icons and imagery | | |
| T8 The generic look | | |
| T9 Detail and polish | | |

## Screens

Every screen needs its 1280 and its 390 screenshot. A screen you could not see at 390 goes in Not verified by name. The crawl also saves each screen as an emulated phone (`sNN-iphone.png`): look at those too.
AI features: name each feature on the screen where AI makes choices for the user (cuts, drafts, tags, picks, summaries), or write "none". Each one named needs a row in AI choices.

| Screen | Job | Primary action | Actions | States seen | Screenshots (1280 and 390) | AI features |
|---|---|---|---|---|---|---|

## Task walks

| Task | Business goal | Steps | Screens | Dead ends | Where it broke |
|---|---|---|---|---|---|

## Item lifecycles

Fill this when any item type (a project, an order, a booking, a draft) shows 3 or more states. One row per item and state. Verdict: `Pass` (all 4 questions), the pain ID with the question it fails (`P07: Q3`), or `Not verified:` and why. The 4 questions: Q1 exactly one clear next step, Q2 a way back into unfinished work, Q3 final actions only once the item is ready, Q4 a failed state says why and how to fix it. Write "None: no item type shows 3 or more states" if there are none.

| ID | Item | State | Actions shown | Verdict |
|---|---|---|---|---|

## AI choices

Fill this when any screen names an AI feature. One row per feature. "Can the user change it" starts with Yes, No, Partly or Not verified. A "No" or "Partly" in either of the last 3 columns is a pain with the lens "AI control": write its pain ID in the row, and add a Category conventions row that says how the leaders let users change it. Write "None: no AI feature makes choices for the user" if there are none.

| Feature | What it decides | Can the user change it | At what level (a word, a line, one field, the whole draft) | Can they add their own |
|---|---|---|---|---|

## Components checked

Fill this when `components/components.md` exists: copy its table. One row for every kind of component the script found. Add what you see by eye with `references/components.md` (anatomy, states, behavior, accessibility). Verdict: `Pass`, the pain ID (lens "Component: <name>"), or `Not verified:` and why. A component whose lead became a pain cannot say Pass.

| Component | Where | Parts missing | States missing | Verdict |
|---|---|---|---|---|

## Design system

Fill this when `consistency/consistency.md` exists: copy its summary line as it is, then say in a line or two what it means (which counts are too high, and what one system would look like). The off-system values, the components with 3 or more styles and the controls that are native on one screen and custom on another are C## leads: decide them in Script leads.

<the summary line, like: 4 card styles, 3 button styles, 11 spacing values (4 off-system), 2 dropdown kinds (native and custom)>

## Mode switches

Fill this when the app has modes (Free or Pro, Live or Test, Personal or Team, Draft or Live). One row per mode, and one for every mode listed in `visual/visual.md` under "Mode switches seen". Each answer starts with Yes, No, Not needed or Not verified. A "No" is a pain with the lens "Mode switch": write its pain ID as the verdict. Verdict: `Pass`, the pain ID, `Not verified:` and why, or `Not a mode:` and why. Write "None: the app has no modes" if there are none.

| Mode | Where it is switched | Current mode always visible | Says what changes first | Confirms when it costs, hides data or goes live | Way back | Verdict |
|---|---|---|---|---|---|---|

## Backend and security (look only)

Fill this when `surface/surface.md` exists. Keep the first line as it is. One row per check, from the tables in `surface.md`, with the lead (B##) it raised. Never write a key or token in full: only its last 4 characters, like `****6HcY`. Verdict: `Fine`, the pain ID (lens "Backend: look only"), or `Not verified:` and why. The B## leads are also decided in Script leads.

This is not a penetration test. Nothing was attacked.

| Check | What was seen | Verdict |
|---|---|---|
| Secrets in the page | | |
| Public source maps | | |
| Security headers | | |
| Cookies | | |
| Errors that leak | | |
| APIs that answer with no sign-in (GET only) | | |
| Open CORS | | |
| Backend health (failed, slow, repeated and dead calls) | | |

## Keeps

A Keep about the actions on an item points to the Item lifecycles rows that passed (for example "LC02, LC03").
Convention: the convention each Keep follows (a Category conventions row, or a pattern users know from other apps). For a new kind of control or an AI feature write "no convention", and quote the line on the screen that says how to use it and what the result will be, like: no convention. How to use: "Click a line to cut or keep it". No such line on the screen: it is a pain (H10 or H2), not a Keep, and it goes first on the user-test list.

| ID | Keep | Why it works | Where | Convention |
|---|---|---|---|---|

## Pains

Lenses added in 0.11: "Component: <name>" (a required part or state is missing, Step 4d), "Mode switch" (Step 5c), "Backend: look only" (Step 5d) and "Settings in context" (a set-once or later-only setting before the main action, judged against the Project brief). Lenses added in 0.10: "AI control" (the user cannot change what the AI decided, cannot change it at the level they work at, or cannot add their own) and "IA: IA3" for a set-once setting on a work screen. Taste scores never need pains of their own: a low score is handed to the improve step in the reply.

| ID | What happens | Where (screens + screenshot) | Who | Heuristic or lens | Severity (1-4) | Cause | Source |
|---|---|---|---|---|---|---|---|

## Owner decisions respected

Fill this when `owner-rules.md` exists. These differ from the leaders or from good practice, but match a decision the owner wrote down, so they are not pains. Quote the owner word for word. Write "None" and why if there are none.

| What the app does | Owner's words (quoted) | File and line | What it differs from |
|---|---|---|---|

## Launch checklist

Only when the launch stage is preview or beta. What is off or unfinished on purpose now and must change before launch: each item says what it is now, the words that show it is on purpose, and what it must be at launch. These are not pains. Write "None" and why when nothing is held back.

- <Signups: disabled now ("Preview only · signups disabled"), on and tested at launch>

## Category conventions

Leaders compared: <3 to 5 apps, and why>

At least 10 rows. Kind is "Where it sits" or "How it works" (at least 3). Source is the URL you opened and the date you checked, like `https://help.example.com/tools (checked 2026-11-12)`.

| Area | Kind | What the leaders do | This app | Source | Verdict |
|---|---|---|---|---|---|

## Re-check

Only in a re-check (`recheck.md` is in this folder). Copy its table: one row per pain of the earlier audit. Verdict: Fixed, Partly fixed or Still there. What the normal audit found on top goes in Pains as usual, and is listed in `recheck.md` under New.

| Pain | Verdict | Before | After |
|---|---|---|---|

## Script leads

One row per lead in `visual/visual.md` (V##), `explore/explore.md` (E##), `samples/samples.md` (R##), `consistency/consistency.md` (C##), `components/components.md` (U##), `surface/surface.md` (B##) and each `walk.md` (W-...). Decision: the pain ID it became, or "Rejected: <what you saw>".

| Lead | Check | Decision |
|---|---|---|

## Missing

| Page or job | Why it matters | Pain ID (if it blocks a task) |
|---|---|---|

### What leaders have that this app doesn't

| Feature | Leaders that have it (named and linked) | Pain ID (if users will look for it) |
|---|---|---|

## Fix map

| ID | Fix A | Fix B | Chosen | Principle | Test that proves it | Impact | Confidence | Effort | Score | Now / Next / Later |
|---|---|---|---|---|---|---|---|---|---|---|

## Themes

| Theme | Pain IDs |
|---|---|

## Not verified

- <what could not be checked, and why>
- <if the app was not used as a user: How features behave when used (switches, sending, results)>
- <on yes with limits: each thing the owner's limits held>
- <each sign-in page on another site a script did not open: leads to <host> sign-in, not followed>

### Test on a real phone

Features that depend on the device. No emulator proves them: copy the lines from "Test on a real phone" in `screens/crawl.md`, and name the quality setting the app offers (1080p, 60 fps, 4K). Write "- None: no feature here depends on the device" if there are none.

- <Camera (Record on s02): record 30 seconds at 1080p 60fps on a real phone, then play it back>

## Left behind

| Where | What I created or changed | Removed? |
|---|---|---|
| <the app or the folder> | <every test message and test item, every switch flipped and whether it is back, back after a reload, or not back, every setting changed, whether Save was pressed for it and whether it is back where it started, what each action cost (credits or $), every option picked and whether the first state is back, every dialog closed on load and how (Escape, the close button, or its own button), a draft, Playwright packages, .session.json, the sign-in profile folder> | <yes, or no and why> |

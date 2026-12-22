# Pain map: Quill Chat (chat.example)

Audited: 2026-12-10 · Screens in scope: 5 · Tasks walked: 3 · Controls opened: 20 of 22 · Reviewers: 1 · Method: crawl
Phone coverage: 5 of 5 in-scope screens · Used as a user: no · Competitor research: live, checked 2026-12-10
Scope: starting a chat, finding old chats, changing the model
Out of scope: billing
Context used: none given

## Project brief

- What it is: a chat app that answers questions about your own files
- Who it's for: people in small teams who read long documents
- Main promise: Ask your files anything and get an answer with its source
- Core jobs: Start a chat about a file; Find an old chat; Change the model
- Sources: the landing page and the app's own copy

| Screen | The moment it serves |
|---|---|
| Home | Before asking: start or pick up a chat |
| Chat | While asking: read answers |
| Library | Later: find old work |
| Settings | Once: pick the defaults |
| Help | When stuck: find an answer |

## First impression

It looks like a starter template: grey cards of equal weight, and the box to type in is not the first thing you see.

| Area | Score (1-5) | Why |
|---|---|---|
| T1 First impression | 3 | nothing says what to do first |
| T2 One focal point | 2 | four equal cards compete |
| T3 Typography | 3 | one family, too many sizes |
| T4 Color | 2 | two purples and a blue |
| T5 Space and rhythm | 3 | uneven gaps between cards |
| T6 Surfaces and depth | 2 | four card styles |
| T7 Icons and imagery | 2 | emoji used as icons |
| T8 The generic look | 2 | 4 of 10 slop signs: a purple-to-blue gradient on the hero, 4 emoji used as icons |
| T9 Detail and polish | 3 | no loading states |

## Screens

| Screen | Job | Primary action | Actions | States seen | Screenshots (1280 and 390) | AI features |
|---|---|---|---|---|---|---|
| Home | Start a chat | New chat | 6 | default | screens/s01-desktop.png, screens/s01-phone.png | none |
| Chat | Ask and read | Send | 9 | with answers | screens/s02-desktop.png, screens/s02-phone.png | Answers |
| Library | Find old chats | Open | 5 | with items | screens/s03-desktop.png, screens/s03-phone.png | none |
| Settings | Set defaults | Save | 12 | default | screens/s04-desktop.png, screens/s04-phone.png | none |
| Help | Get unstuck | Search help | 3 | default | screens/s05-desktop.png, screens/s05-phone.png | none |

## Task walks

| Task | Business goal | Steps | Screens | Dead ends | Where it broke |
|---|---|---|---|---|---|
| Start a chat about a file | Activation | 5 | 2 | 1 | Step 4 |
| Find an old chat | Retention | 3 | 3 | 0 | none |
| Change the model | Trust | 3 | 2 | 0 | none |

## Components checked

| Component | Where | Parts missing | States missing | Verdict |
|---|---|---|---|---|
| Text field | Chat | submit control | none | P01 |
| Button | Home, Chat, Library | none | none | Pass |

## Design system

4 card styles, 3 button styles, 14 spacing values (6 off-system), 2 dropdown kinds (native and custom)

## Pains

| ID | What happens | Where (screens + screenshot) | Who | Heuristic or lens | Severity (1-4) | Cause | Source |
|---|---|---|---|---|---|---|---|
| P01 | The message box has no send control, so a new user cannot tell how to ask | Chat, screens/s02-desktop.png | New users | Component: Text field | 4 | missing feature | Found |
| P02 | The heading that says what to do is cut off on phone | Home, screens/s01-phone.png | Phone users | V8 Clipped text | 3 | layout | Found |
| P03 | Old chats have no search, only one long list | Library, screens/s03-desktop.png | Returning users | H7 | 3 | missing feature | Found |
| P04 | The model is picked in Settings, far from the message | Settings, Chat, screens/s04-desktop.png | Everyone | IA: IA3 | 2 | flow | Found |
| P05 | The help search gives no results for plain words | Help, screens/s05-desktop.png | Anyone stuck | H10 | 3 | copy | Found |

## Script leads

| Lead | Check | Decision |
|---|---|---|
| V01 | clipped-text | P02 |
| U01 | no-submit | P01 |

## Missing

| Page or job | Why it matters | Pain ID (if it blocks a task) |
|---|---|---|
| Empty state for Library | New users see a blank page | |

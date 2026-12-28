# Pain map: Demo
Audited: 2026-10-23 · Screens in scope: 2 · Tasks walked: 3 · Controls opened: 12 of 14 · Reviewers: 1 · Method: crawl
Phone coverage: 1 of 1 in-scope screens · Used as a user: no · Competitor research: live, checked 2026-10-23
Scope: booking
Out of scope: admin
Context used: none given

## Project brief
- What it is: A booking page for a small hair salon
- Who it's for: Local clients who book on their phone, and the owner who runs the calendar
- Main promise: Book a visit in under a minute, without calling
- Core jobs: Book a visit; Find prices; Cancel or move a booking
- Sources: the landing page and the app's own copy

| Screen | The moment it serves |
|---|---|
| Home | Before booking: see what is offered and start |

## First impression
It reads as a calm booking tool, but four equal stat cards compete with the booking button. One clear focal point would help most.
| Area | Score (1-5) | Why |
|---|---|---|
| T1 Area | 3 | fine but plain here |
| T2 Area | 3 | fine but plain here |
| T3 Area | 3 | fine but plain here |
| T4 Area | 3 | fine but plain here |
| T5 Area | 3 | fine but plain here |
| T6 Area | 3 | fine but plain here |
| T7 Area | 3 | fine but plain here |
| T8 Area | 3 | fine but plain here |
| T9 Area | 3 | fine but plain here |

## Category conventions
Leaders compared: Calendly, Booksy, Square Appointments (what local salons use)
| Area | Kind | What the leaders do | This app | Source | Verdict |
|---|---|---|---|---|---|
| Sign in | Where it sits | Google sign-in on the first screen | Email only | https://example.com/leader-a/help/sign-in (checked 2026-10-23) | P02 |
| First step | Where it sits | Pick a time first | Pick a time first | https://example.com/leader-a/help/book (checked 2026-10-23) | Matches |
| Price | Where it sits | Shown before booking | Shown before booking | https://example.com/leader-b/pricing (checked 2026-10-23) | Matches |
| Cancel | Where it sits | Link in email | Link in email | from knowledge, not checked today | Matches |
| Reminders | How it works | Set once per account: text and email | Set once per account: email | https://example.com/leader-b/help/reminders (checked 2026-10-23) | Differs on purpose: owner's clients prefer email |
| Search | Where it sits | Search by service | Search by service | from knowledge, not checked today | Matches |
| Reschedule | How it works | A draft of the new time, then Confirm | Changes at once, no confirm | https://example.com/leader-c/help/reschedule (checked 2026-10-23) | P01 |
| Booking page | How it works | Owners start from a template | Owners start from a template | https://example.com/leader-a/help/templates (checked 2026-10-23) | Matches |
| Pick a service | How it works | A button on every page | A button on every page | from knowledge, not checked today | Matches |
| Booking on phone | How it works | One step per screen | One step per screen | from knowledge, not checked today | Matches |

## Screens
| Screen | Job | Primary action | Actions | States seen | Screenshot | AI features |
|---|---|---|---|---|---|---|
| Home | Start | Book | 4 | default | screens/home-1280.png, screens/home-390.png | none |

## Task walks
| Task | Business goal | Steps | Screens | Dead ends | Where it broke |
|---|---|---|---|---|---|
| Book a visit | Revenue | 9 | 4 | 1 | Step 4 |
| Find prices | Trust | 3 | 1 | 0 | none |
| Cancel | Retention | 5 | 2 | 1 | My bookings |

## Keeps
| ID | Keep | Why it works | Where | Convention |
|---|---|---|---|---|
| K1 | Price table | Clear | Services | Price (Category conventions) |
| K2 | Steps | Clear | Book | First step (Category conventions) |
| K3 | Hours | Clear | Contact | Opening hours in the footer, as on most local business sites |

## Pains
| ID | What happens | Where (screens + screenshot) | Who | Heuristic or lens | Severity (1-4) | Cause | Source |
|---|---|---|---|---|---|---|---|
| P01 | Rule shown late | Book step 4, screens/book-1280.png | Owners | H5 | 4 | rules or prerequisites | Found |
| P02 | No phone nav | Header, screens/home-390.png | Phone users | H3 | Blocker | layout | Found, by 2 of 2 reviewers |

## Missing
| Page or job | Why it matters | Pain ID (if it blocks a task) |
|---|---|---|
| 404 | Lost users | |

### What leaders have that this app doesn't
| Feature | Leaders that have it | Pain ID |
|---|---|---|
| Add to calendar after booking | Leader A (https://example.com/leader-a/help/calendar), Leader B (https://example.com/leader-b/help/calendar) | |

## Fix map
| ID | Fix A | Fix B | Chosen | Principle | Test that proves it | Impact | Confidence | Effort | Score | Now / Next / Later |
|---|---|---|---|---|---|---|---|---|---|---|
| P01 | Warn late | Block early | B | Prevent errors | Earliest slot is valid | 5 | 5 | 2 | 12.5 | Now |
| P02 | Menu | Tab bar | A | Exit always | Menu opens at 390 | 5 | 4 | 2 | 10 | Next |

## Themes
| Theme | Pain IDs |
|---|---|
| Book with confidence | P01 |

## Not verified
- Screen reader behavior
- How features behave when used (switches, sending, results)

## Left behind
- Nothing: no test data was created

# Page plan: Quill Chat

Made-up example for the tests. No app or person here is real.

## Home

The one job: ask a question about a file.

| # | Item | Who needs it, and when | Seen elsewhere | Verdict | Goes to | Why |
|---|---|---|---|---|---|---|
| 1 | Heading "Ask your files anything" | Every visit | no | Keep | | It says what to do |
| 2 | New chat button | Every visit | Chat | Shorten | "Ask", next to the question box | P02, O02. Lost: the word chat, the box says it is a question |
| 3 | Welcome text, 3 lines | First visit | the heading | Shorten | "Every answer shows its page" | P02. Lost: 2 lines of praise, no user acts on them |
| 4 | Recent chats card | Most visits | Library | Keep | | O01 |
| 5 | Library card | Sometimes | the navigation | Remove | | The navigation has the same link |
| 6 | Settings card | Once | the navigation | Move | Account menu | P04 |
| 7 | What is new card | Rarely | no | Hide | "What is new" button | P02 |
| 8 | Tips for asking, 4 lines | Before the first message | no | Move | Chat, while it is empty | P01 |

### Missing on this page

| What the user cannot see | Pain or finding |
|---|---|
| Which files the answers come from | O02 |

## Chat

The one job: read an answer and ask the next thing.

| # | Item | Who needs it, and when | Seen elsewhere | Verdict | Goes to | Why |
|---|---|---|---|---|---|---|
| 1 | Answer text | Every visit | no | Keep | | The core job |
| 2 | Source under each answer | Every visit | no | Keep | | The promise of the app |
| 3 | Message box | Every visit | Home | Keep | | The core job |
| 4 | Copy, like, dislike and share, under each answer | Sometimes | no | Hide | "Answer actions" button | P01 |
| 5 | Model line with a link to Settings | Sometimes | Settings | Shorten | "Model: Standard" | P04, O03. Lost: the long link text, the line itself opens the choice |
| 6 | Rename and delete | Rarely | Library | Hide | "Chat options" button | P01 |
| 7 | Token counter | Nobody | no | Remove | | No user can act on it |

Grouped: row 4 holds 4 of the audit's actions, row 6 holds 2

### Missing on this page

- A way to send with a click (P01)

## Library

The one job: find an old chat.

| # | Item | Who needs it, and when | Seen elsewhere | Verdict | Goes to | Why |
|---|---|---|---|---|---|---|
| 1 | List of chats | Every visit | Home, the last 2 | Keep | | The core job |
| 2 | Open, on each chat | Every visit | no | Keep | | The core job |
| 3 | Date, time and size of each chat | Every visit | no | Shorten | "yesterday" | P03. Lost: the time and size, nobody finds a chat by them |
| 4 | Sort menu | Sometimes | no | Hide | "Sort by" button | P03 |
| 5 | Storage used | Rarely | no | Move | Settings | P03 |

### Missing on this page

| What the user cannot see | Pain or finding |
|---|---|
| A search box | P03, O01 |
| Pinned chats | M01 |

## Repeat check

| What | Where it appears | Which copy stays | Why |
|---|---|---|---|
| The way to Library | Navigation, a card on Home | Navigation | The card says the same thing twice |
| Recent chats | Home, Library | Both | It saves a trip for the last 2 chats |

## Layout inspiration

| App | Category | Kind of page | The one layout idea | Link | Screenshot |
|---|---|---|---|---|---|
| Leader A | Same category | A chat | The box to type in stands in the middle until the first message | https://example.com/leader-a/help/start | none |
| Mailbox | Other category: email | A list to work through | The list stays put and the message opens beside it | https://example.net/mailbox/tour | none |
| Case Desk | Other category: support | A detail page | The source stands next to the answer | https://example.net/case-desk/tour | none |

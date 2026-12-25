# Page layout: what belongs on the page, and where

Read this in Step 2c. First decide what stays on the page. Then decide where it sits. Color comes later.

**Contents:** Kinds of page · What sits together · One thing first · Where to put what is needed sometimes · Short forms · Steps or one page · Phone · Two layouts that differ · The grey box file · A worked example

## Kinds of page

Name the kind before you draw. Two apps from different worlds can have the same kind of page, and that is where the best ideas come from.

| Kind of page | The user's question | Structures that suit it |
|---|---|---|
| **A list to work through** (guests to chase, orders to pack) | "What is next?" | A list with the detail beside it · A queue that shows one item at a time · Groups by status, the ones that need work open |
| **A dashboard** | "Is everything fine?" | One answer on top, the reasons below · Only what needs attention, the rest behind one link · A row of numbers above the one list people act on |
| **An editor** | "How do I make this right?" | The work in the middle, tools at one side · The work alone, tools appear on what you select · Work and live result side by side |
| **A setup flow** | "What do you need from me?" | One question per step · One page in sections, with a list of what is done · Start with a good default, change it later |
| **A detail page** | "What is this, and what can I do with it?" | Facts and the main action on top, history below · Two columns: the content, and a narrow side with status and actions · Tabs, only when people come for one part at a time |
| **A chat** | "What did it say, what do I ask next?" | One column with the box at the bottom · The talk on one side, the thing it makes on the other · A start page with one box, then the talk |
| **A settings page** | "Where do I change this?" | A list of groups beside the open group · One page with headings and a search · The few that people change on top, the rest under Advanced |

A page that is two kinds at once is often two pages. Ask which question brings people here, and give the other one its own place.

## What sits together

- **Used together sits together.** The filter next to the list it filters, the total next to the button that charges it.
- **Space groups before lines do.** Items of one group stand close, groups stand apart. A box around each item says nothing.
- **An action sits on the thing it changes.** An action for one row is in the row. An action for the whole list is above the list.
- **Order follows the work,** not the database. What the user reads first to decide stands first.
- **What the user must compare stands in columns** that line up, at the same place in every row.
- **No loose controls.** Every control touches the thing it changes, or stands in a group with a name. A button alone between two groups belongs to neither, and the user has to guess what it does. Look for one in each layout.

## One thing first

- Cover the page and look for one second. What did you see? That has to be the thing the screen is for.
- **One filled button per screen.** The next best is an outline or plain text. Six buttons of one weight is a question, not an answer.
- A row action that repeats 40 times is never filled. The one filled button is for the page.
- First is made by place, size and space. When only color makes something first, the grey box shows it: nothing stands out.

## Where to put what is needed sometimes

Every visit: in view. Sometimes: one click away, behind a trigger that says what is there. Rarely: on another page.

| Use | When | Not when |
|---|---|---|
| **A row that opens** | A few more facts about this one item, and the user goes on down the list | The content is longer than the screen |
| **A side panel** | The user works on one item and needs the list in view | On a phone: there it is a page |
| **A dialog** | One short decision that stops everything else | Reading, comparing, or a long form |
| **A step** | The next choice depends on this one | The questions can be answered in any order |
| **A menu** | 3 or more small actions on one thing, none of them the main one | It would hold one action, or the main one |
| **A separate page** | It has its own job, or people need a link to it | It is 2 lines long |

- The trigger names what it hides: "Filters", "3 more guests", "Edit history". Never only "More" or three dots for something people look for.
- When something hidden is on, the trigger says so: "Filters (2)".
- **One level.** Nothing sits in a menu inside a menu, or in a panel that opens from a dialog.
- **Never hidden:** the main action, a price, a warning, an error, and the state the user is in (a mode, unsaved work, "not sent").

## Short forms

A short form keeps the word the user decides with. "June 4, Tasting evening" as "Jun 4" is short, and nobody knows any more what the day is. "Tasting, Jun 4" is as short, and they do.

For each Shorten, write one line under Why: `Lost: <what the short form drops>, <why nobody misses it>`. Cannot finish that line? Then the short form is too short.

## Steps or one page

Split a page into steps when most users meet it once, when an early answer changes the later questions, or when it asks for more than about 7 things that need thought.

Keep one page when people come back to change one thing, when they compare the answers with each other, or when each step would hold one easy field. Then steps only add clicks: count them against the job's step count in `ux-plan.md`.

With steps: say how many there are, let people go back with nothing lost, and show everything once before the last button.

## Phone

A phone layout is not the desktop one made narrow. Decide again:

- **Stays in view:** the one job, the state the user is in, the main action.
- **Goes behind a button:** filters, the second column, everything about the whole list.
- **The thumb reaches the bottom half.** The main action sits there. What deletes or cannot be undone sits out of the easy reach.
- **A table becomes rows** with 2 or 3 facts each. Choose the facts the user decides with.
- **A row that slides sideways opens at its start.** Its first item is fully in view, and so is the selected one. Order the row so that both fit: the most useful item first, the selected one next to it.
- **3 to 5 main places: tabs at the bottom,** in one of the 2 layouts. They are in view and under the thumb. A reason against it (an editor that needs the height, a chat box that stands there) goes in the page plan. More than 5 places: ask first which of them are main.
- A detail that opens beside the list on a wide screen is a page of its own here, and Back returns to the same place in the list.

## Two layouts that differ

Turn at least one of these. Moving a button from left to right is not a second layout.

- What stands first: the next item, the whole list, or the answer
- How many items are in view: one, or all of them
- Where the detail opens: in the row, beside the list, on a page
- How the screen is divided: one column, two, or steps
- Where the main action sits: on the item, above the list, or in a bar that stays

Each of the two must be one you could defend. A weak one, drawn so that the other wins, wastes the owner's choice.

## The grey box file

`layouts/<screen>-1.html` and `-2.html`, one file for both widths, everything inside the file:

- Greys, black and white only. Set links and checkboxes to grey too, because browsers draw them blue: `a { color: inherit; } input { accent-color: #555; }`
- One plain font, 2 or 3 sizes. No shadow, no gradient, no picture, no icon beyond a simple shape. A picture is a grey box with its name in it.
- Real labels and real-looking content, marked as sample. Never the names, numbers or private links of real people from the audit's screenshots.
- Only what the page plan says: items with Keep and Shorten, the trigger of each Hide, and what is missing.
- Last on the page, 2 lines: "Best at: ..." and "Gives up: ...".

## A worked example

A made-up app: **Potluck**, for people who plan a shared dinner. The screen is **Guests**. Its one job: get an answer from everyone who has not replied.

**Now:** a header with 4 totals. The same 4 totals again as filter pills. Six buttons of one weight: Add guest, Import, Export, Copy link, Settings, Remind all. A help text of 3 lines. Then 38 cards, and on each one a name, a phone number, an email, 5 status pills, a note and 4 buttons.

| # | Item | Who needs it, and when | Seen elsewhere | Verdict | Goes to | Why |
|---|---|---|---|---|---|---|
| 1 | 4 totals in the header | Every visit, to see how many are left | the filter pills | Shorten | "12 of 38 have not replied" | P03. Lost: the counts for yes, no and maybe, the filter pills show them |
| 2 | 4 filter pills with the same totals | Every visit | the header | Keep | | They filter, the header only counts |
| 3 | Remind all | Every visit | no | Keep | | The main action |
| 4 | Add guest | Now and then | no | Keep | | O02: guests join late |
| 5 | Import, Export | Once per dinner | no | Hide | "Import or export" button | P05 |
| 6 | Copy link | Now and then | Invite | Remove | | Invite has the same link |
| 7 | Settings | Once | no | Move | Dinner settings | P05 |
| 8 | Help text, 3 lines | On the first visit | no | Move | The empty state, before the first guest | P06 |
| 9 | Guest name | Every visit | no | Keep | | The row's title |
| 10 | Phone number and email | Only when a reminder fails | no | Hide | opens with the row | P03 |
| 11 | 5 status pills per guest | Every visit, but only one is true | no | Shorten | "Seen, no answer" | P03. Lost: the 4 states that are not true, they say nothing about this guest |
| 12 | Note per guest | Sometimes | no | Hide | "Note" mark in the row, opens with it | O04 |
| 13 | Remind, on each card | Every visit | no | Keep | | The core job, for one person |
| 14 | Edit, Move, Remove, on each card | Rarely | no | Hide | "Edit guest", opens with the row | P05 |

**Missing:** when each guest was last reminded (O03: "I never know if I already asked them").

**Repeats:** the totals stood twice, and the filter pills stay, because they do something. The link stood twice, and Invite keeps it.

**Same kind of page, other world:** an email inbox (the list stays put and the message opens beside it) and a sales pipeline (one screen per person to call, then the next).

**Layout 1: a list with the guest beside it.** The line "12 of 38 have not replied" and Remind all on top, with Add guest and "Import or export" as quiet buttons. Then the pills, then one line per guest: name, state, last reminder, Remind. A click opens the guest at the right with phone, email, note and "Edit guest". On a phone the guest opens as a page, and Remind all stays at the bottom.
Best at: seeing all 38 and jumping around. Gives up: focus. It still looks like a list.

**Layout 2: one guest at a time.** The 12 without an answer are a queue. One guest fills the middle: name, last reminder, note, and two buttons, Remind and Skip. "3 of 12" and Remind all on top, and "See all guests" opens the list with its pills, Add guest and "Import or export". On a phone it is the same page, with the two buttons under the thumb.
Best at: clearing the list in one go. Gives up: finding one certain guest takes a click more.

**Why these are two layouts:** in the first, all guests are in view and the user picks. In the second, one guest is in view and the app picks. **Not two layouts:** the same list with the pills at the left.

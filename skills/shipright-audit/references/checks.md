# The checks

The one list of what the audit checks. `leads.md` already carries the rule, the exception and the fix for every script check it reports, so **read only the rows marked `eye`** and judge those on the contact sheets. Open a script row when you doubt a lead.

- **How:** `script: <kind>` is measured by a script and lands in `leads.md`. `eye` is yours to judge.
- **From:** `ui 13` is rule 13 of `ui-rules.md`. The other sources are named: Nielsen's heuristics (H1 to H10), Laws of UX, WCAG 2.2, Apple HIG, Material 3, Vercel web interface guidelines. The words are ours.
- An owner's decision written down on purpose beats every rule here. Say so, and drop the lead.

## Use

| ID | Rule | How | Not a problem | Fix | From |
| --- | --- | --- | --- | --- | --- |
| U1 | A person can finish each core task without help | script: walk | A step held for safety | Remove the step that stopped them, or say what to do there | Nielsen H1, H7 |
| U2 | Something visible happens within a second of every action | script: silent-submit, no-busy-look | A change too fast to notice | Show the result, or a busy look on the button that was pressed | Nielsen H1; Doherty threshold |
| U3 | Every control does something | script: dead-control, error-on-click, nothing-opened | A control that is already on | Make it work or take it away | Nielsen H1 |
| U4 | The next step is always clear, also when a task is done or half done | eye | A screen that is only for reading | Offer one next step, and a way back into unfinished work | Nielsen H1; Zeigarnik effect |
| U5 | No dead ends: every flow, dialog and error has a way out | script: no-dialog-exit, toast-no-dismiss | A step that must finish first and says so | Add Cancel, Close or Back | Nielsen H3 |
| U6 | An action that is hard to reverse can be undone, or asks first | eye | A change that is one click to put back | Undo for small things, a confirm that names the thing and what is lost for big ones. Never press Delete to find out: read the code when you have it, else put it in `questions` | ui 66; Nielsen H3; Apple HIG |
| U7 | Nothing risky happens by default | script: risky-default | A form that shows a preview of what goes live | Off by default, or 2 buttons: "Save and turn on", "Save as paused" | Nielsen H5 |
| U8 | Wrong input is stopped before it is sent, and limits are shown up front | eye | A limit nobody reaches | Disable what can't be chosen, show the limit next to the field | Nielsen H5; Vercel |
| U9 | What must be ready (an account, a key, a fee) is said before people start | eye | It is optional and the page says so | Say it on the first screen of the task | Nielsen H5; WCAG 3.3.2 |
| U10 | An error says what went wrong and what to do, next to the place, and keeps what was typed | eye | A sign-in error that hides which half was wrong | Plain words, the way to fix it, by the field | Nielsen H9; WCAG 3.3.1, 3.3.3 |
| U11 | Nobody has to remember or retype what the app already knows | eye | A password or a security code | Carry it over, or fill it in | Nielsen H6; WCAG 3.3.7 |
| U12 | What people do often takes the fewest steps, and works on many items at once | eye | A task done once a year | A default, a shortcut or a bulk action | Nielsen H7; Pareto principle |
| U13 | A field can be sent: a button, or Enter, and it says so | script: no-submit | A search that filters while typing | Add the button | Nielsen H1 |
| U14 | A setting does only what it says, stays kept, and can be put back | script: setting-not-kept, setting-not-restored, toggle-side-effect, toggle-not-restored, toggle-back-after-reload, option-vanished, option-not-restored | A demo that says it resets | Save each setting by itself, keep every option in view | Nielsen H3, H4 |
| U15 | AI choices can be changed one by one, at the level people work at, and people can add their own | eye | A result that is only shown | An edit, undo and add on each choice | Nielsen H3 |
| U16 | The product covers the whole job, not a part that ends in a spreadsheet or a phone call | eye | A part the product says it does not do | Add the step, or link to where it is done | Jobs to be done |
| U17 | A long form has its own page, and keeps what was typed | eye | A dialog with 1 to 3 fields | Give it an address, save the draft while people type, ask before leaving | ui 67; Nielsen H3, H5 |
| U18 | The answers people can pick cover the real cases | eye | A yes or no that really is one | Add the cases in between, say what each one means, leave room to write | ui 70; Nielsen H2 |

## Structure

| ID | Rule | How | Not a problem | Fix | From |
| --- | --- | --- | --- | --- | --- |
| S1 | In 5 seconds a stranger can say what this screen is for and what to do first | eye | An expert tool, judged by its own users | A heading that says it, and one main thing | ui 5; Nielsen H2 |
| S2 | One main thing per screen. What matters most comes first and is biggest | eye | A dashboard with 3 or 4 equal numbers | Rank the parts, make the first one bigger, move the rest down or behind a click | ui 5; Von Restorff effect |
| S3 | One main button per screen or dialog, in the main color | script: two-primary | One small action on each row of a list | Keep the fill on one, give the other a border | ui 6, 19; Material 3 |
| S4 | The order of importance shows in the buttons | script: flat-actions | A toolbar of equal tools, a choice of days or sizes | Main action filled, second one with a border, small ones as text | ui 19; Material 3 |
| S5 | A row, card or toolbar shows 3 actions at most | script: too-many-actions | An editor's toolbar | Keep the 1 or 2 used most, the rest in an always visible "more" menu | ui 18; Hick's law |
| S6 | Delete does not look like its neighbors | script: delete-loose | Delete alone in its own dialog | Red, last in the "more" menu, a line above it | ui 19; Apple HIG |
| S7 | The main action can be seen without scrolling | script: buried-action | The end of a long form | Move it next to the title, or keep it in a bar | Fitts's law |
| S8 | A list puts what needs action first, and can be filtered by status | script: status-order, no-status-filter, marker-no-filter | An order the person chose, or one the screen explains | Needs action, active, then paused and old. Add status tabs from 6 items | Nielsen H7 |
| S9 | One thing to scan per row: a title, 1 or 2 deciding facts, one action | script: label-overload, crowded-pills | A table made for comparing | Move the rest to the detail page | Miller's law; Nielsen H8 |
| S10 | One screen says a thing once | script: duplicate-on-screen | Footers, breadcrumbs and a Home link | Keep the better place, drop the other | Nielsen H8 |
| S11 | Every place in the menu is one people go to often. Rare things go under More or Settings | eye | A small app with few places | Move it | Jakob's law |
| S12 | The current page is clearly marked in the menu | eye | A page outside the menu | Use the app's own selected style | ui 41; Nielsen H1 |
| S13 | Settings is a dialog, a full page with Back, or a page in the side menu. Never the side menu and Back together | script: back-and-menu | A detail page below a list | Take Back away, or the side menu | ui 40 |
| S14 | Back and reload keep the place: same tab, filter and item | script: back-goes-elsewhere | A finished step that cannot be repeated | Keep the place in the address | ui 42; Vercel |
| S15 | Set-once settings are not on a work screen, and not in front of the main action | script: setting-on-work-screen, many-settings-before-action | A switch that changes what the screen shows now | Move to Settings, or behind "More options" | Nielsen H8 |
| S16 | The mode the app is in shows where people work, and says what switching changes | script: mode-in-settings | A mode that only changes the look | Show it in the top bar, confirm when it costs money or goes live | Nielsen H1 |
| S17 | Two rows of controls that do one job are one row | script: stacked-controls | A phone. Tabs that change the page above filters for the list | Put search, sort and filters in one row | Nielsen H8 |
| S18 | A number on a tab matches what is behind it | script: count-mismatch | A count that is still loading | Count what the page shows, or drop the number | Nielsen H1 |
| S19 | A thing is where people expect it from the apps they know | eye | A difference that helps, on purpose | Move it to the usual place | Jakob's law |
| S20 | Each state of an item (draft, live, failed) offers its own next step, and nothing it is not ready for | eye | A finished item with nothing left to do | One clear next step per state | Nielsen H1, H5 |
| S21 | In a list of questions, one is open at a time | eye | A list people compare side by side, or print | Close the one before when the next opens, and keep the clicked one in its place | ui 68; Nielsen H8 |

## Look

| ID | Rule | How | Not a problem | Fix | From |
| --- | --- | --- | --- | --- | --- |
| L1 | One spacing scale: 4, 8, 12, 16, 24, 32, 48 | script: off-system-value | A value that comes from a picture's size | Use the nearest value on the scale | ui 1; Material 3 |
| L2 | Every page has the same frame: title and content start at the same place | script: content-jump, tab-shift, tab-chrome-differs | A landing page, an editor that fills the screen | One shared page frame with one left edge, top and width | ui 2 |
| L3 | Space inside a box is even | script: uneven-inside, tight-padding | A picture that fills the box, a compact row in a dense table | Same space left and right, same space top and bottom. Look for a leftover margin on the last child | ui 3 |
| L4 | Things that belong together sit closer. Gaps of one kind are the same | script: uneven-gaps, big-gap | A bigger gap that starts a new group | One gap for the list, a bigger one between groups | ui 4; law of proximity |
| L5 | Blocks and repeated parts line up | script: off-grid, misaligned | A clear indent of more than 6px | Put them on the shared edge, pin the shared parts to the bottom of the card | Gestalt: continuity |
| L6 | Cards in one row are equally high, with their buttons at the bottom | script: card-row | A masonry wall of pictures | Stretch the cards, push the buttons down | ui 7 |
| L7 | Content is as wide as its job needs, and stops on a wide screen | script: stretched, content-width | A map, a board, a wide table | A largest width for the page, 45 to 75 characters for reading text | ui 8; WCAG 1.4.8 |
| L8 | Buttons and inputs in one row have one height, and buttons come in 3 sizes | script: button-heights, row-heights | A text area next to a button | 32, 40 or 48px high, the same in one row | ui 16, 22 |
| L9 | A button is as wide as its words need | script: button-narrow, button-wide | A button that fills a phone or a narrow card | 16px beside the words, 320px at most on desktop | ui 20 |
| L10 | A button's words stay on one line | script: button-wraps | A big choice card | Shorter words, or stack the buttons at full width | ui 21 |
| L11 | Words sit in the exact middle of their button | script: text-off-middle | A font with odd measures, off by 1px | `line-height: 1` and equal space above and below | ui 12 |
| L12 | Icon and words have a fixed gap, and the icon stays off the edge | script: icon-label-gap, arrow-on-edge | An icon alone in a square button | 6 to 8px between them, 12px or more to the edge | ui 11, 13 |
| L13 | No square corners among round ones | script: sharp-control, sharp-corners | A brand that is square everywhere. Joined parts of one control | Use the app's own corner size | ui 23 |
| L14 | 3 corner sizes: small, medium, large | eye | A brand with one size on purpose | Small for checkboxes and tags, medium for buttons and inputs, large for cards and dialogs | ui 24; Material 3 |
| L15 | A box inside a round box has a smaller corner | script: inner-corner | An inner box far from the corner | Outer corner minus the space between them | ui 25; Vercel |
| L16 | Two lines never run side by side, and a list has one line between items | script: double-line | The two sides of one field | Keep one of the lines | ui 26, 27 |
| L17 | Space first, then a light background, then a line. No card inside a card | eye | One inset area inside a card | Take the inner frame away | ui 28 |
| L18 | Every layer can be told apart, in dark mode too | eye | A flat page with one surface | Clear steps: page, card, soft area, white button, main button | ui 43; Material 3 |
| L19 | One main color, for the main action and what is selected | eye | A chart, a status color | Take the color off everything else | ui 46 |
| L20 | A color means one thing everywhere: green good, amber act, red blocked, blue info | eye | A category color with a legend | Give the odd one the right color | ui 44; Nielsen H4 |
| L21 | 1 or 2 fonts, 5 to 7 sizes, 2 weights. One kind of text, one size | eye | A code font for code | Map each odd size to the nearest step | ui 47 |
| L22 | Icons come from one set, in one weight and one size per place. No emoji as icons | script: icon-size-mix | A logo, an avatar | Take the icon from the set in use | ui 49; Apple HIG |
| L23 | Icons and field borders can be seen | script: faint-icon, faint-border | A disabled control | 3:1 against what is behind them | WCAG 1.4.11 |
| L24 | One look per component in the whole app | script: component-versions, component-drift, native-custom-mix | A red button for deleting | Name the version to keep, move it to one shared part, use it everywhere | ui 64, 65; Nielsen H4 |
| L25 | What is selected looks the same everywhere, and is clear at a glance | script: no-selected-state | A row that opens at once | One selected style for tabs, switches and menus | ui 45 |
| L26 | Nothing sticks out, is cut off or prints over something else | script: overflow-box, clipped-text, see-through-layer | A small badge on a corner, a fade, a strong blur | Let it wrap or shrink, give the bar a solid background | Vercel |
| L27 | A pill holds a word, not a sentence | script: sentence-pill | A filter that shows what was picked | Plain text, or a shorter word | Nielsen H8 |
| L28 | A label sits at the top of the box it belongs to | script: label-placement | A label in a row of its own height | Put it on the first line | Gestalt: proximity |
| L29 | No look that comes out of the box: purple to blue gradients, gradient words, glow, glass on everything, all sections centered, 3 equal cards, blobs, a colored bar on one side of cards, or cream paper with a big serif headline | script: slop | One of them, once, on purpose | One decision of your own: a font, a color, a shape, a real picture | ui 46, 50, 51 |
| L30 | Pictures and videos load, and show the product | script: media-not-loaded | A video that waits for a click | Fix the address, or use a real screen of the product | Nielsen H1 |

## Behavior

| ID | Rule | How | Not a problem | Fix | From |
| --- | --- | --- | --- | --- | --- |
| B1 | Every control has a normal, hover, pressed, disabled and loading look | script: no-hover-state, no-press-state, disabled-looks-enabled | Hover on a touch screen | Hover a step darker, pressed one more, disabled lighter with a reason | ui 17; Material 3 |
| B2 | On desktop the open list of a dropdown matches the app | script: native-list | A phone, where its own picker is better. A plain form in an unstyled app. The list itself is never in a screenshot, because the computer draws it: never write that it does not open | The app's own list, which works with arrows and Escape | ui 14 |
| B3 | A menu opens next to its button, is never cut off and lies above every bar | script: covered-menu, offscreen-menu | A sheet from the bottom on a phone | Open it upward when there is no room, put it above the bars | ui 15; Material 3 |
| B4 | A bar that stays on the screen never covers the last item | script: bar-covers-last | A button that floats over empty space | Space under the list as high as the bar | ui 10; WCAG 2.4.11 |
| B5 | A scrollbar never pushes the content | script: scrollbar-push | A scrollbar that floats | `scrollbar-gutter: stable` on the page | ui 29 |
| B6 | One area scrolls at a time | script: double-scroll | A menu, a code block, a side panel with its own list | Let the page scroll and take the inner height away | ui 30 |
| B7 | The page behind a dialog does not move | script: dialog-push | A drawer that pushes on purpose | Keep the scrollbar's space while the dialog is open | ui 31; Vercel |
| B8 | A mouse click draws no ring | script: ring-on-click | A calm darker border on a text box | `:focus-visible` instead of `:focus` | ui 32, 33 |
| B9 | The keyboard always shows where it is | script: no-focus-ring | A thing that cannot be used | A 2px ring with 2px space, on `:focus-visible` | ui 34; WCAG 2.4.7 |
| B10 | Movement shows where a thing came from, and nothing waits for it | script: motion-abrupt, motion-slow, motion-linear, motion-jank, motion-layout, motion-inconsistent | A menu that appears at once, a loop at one speed | One curve, 150ms press, 220ms menus, 320ms dialogs. Move with `transform` | ui 52, 53, 56; Material 3 |
| B11 | The selected highlight slides, and a box changes size as one piece | script: highlight-jumps, box-jumps | Reduced motion is on | Move the highlight and the height for 220 to 320ms | ui 54 |
| B12 | A sent message moves from the text box into its bubble | script: message-jumps | A chat that was never tried | Start the bubble at the box and move it up | ui 55 |
| B13 | Every list and page has a loading look with the shape of the content | script: no-loading-state, false-empty | Words that are there from the start | Grey shapes of the real rows, never "nothing here" while loading | ui 58; Vercel |
| B14 | When data cannot load, the screen says so and offers to try again | script: no-error-state | A part nobody misses | A short line and a "Try again" button in the place of the data | ui 58; Nielsen H9 |
| B15 | An empty screen says what belongs here and how to start | eye | A search with no hits, if it says so | One line and one button | ui 58; Nielsen H10 |
| B16 | The page holds with one item, many items, long names and at 390, 1280 and 1920 wide | eye | A state nobody could reach today: say so | Wrap or shorten long names, plan for 1 and for 100 | ui 59; Vercel |
| B17 | Nothing jumps while the page loads | script: layout-shift | A move the person asked for | Keep room for what comes later | Vercel; Core Web Vitals |
| B18 | A form helps: details the browser can fill in, no field that resets, a date picker for a date, money and card numbers in groups | eye | A field for a puzzle, a form about someone else | `autocomplete` on each field about the person, a date picker for a date | ui 60; WCAG 1.3.5; Vercel |
| B20 | Each field opens the right keyboard on a phone | script: wrong-keyboard, number-arrows | A field that takes two kinds, like "email or phone". A code with letters | `type="tel"`, `type="email"`, `inputmode="numeric"` or `"decimal"`. Never `type="number"` for a phone number, code, card or ZIP | ui 60; Vercel; Apple HIG |
| B21 | A phone number formats itself while people type | script: phone-not-formatted | A field that formats when you leave it. A part nobody could type in: say so | Format on each key in the country's own way, accept + and pasted numbers, keep the cursor in place, save the plain value | ui 61; Nielsen H5 |
| B22 | A password is hidden, with an eye icon in the field to show it | script: password-no-eye, password-shown | A short code from a message. A key the app shows once | `type="password"`, and a button with a name that switches it to text and back | ui 62; GOV.UK |
| B23 | A new password shows live which rules are met and whether both fields match | eye | Signing in with a password that exists. No second field, but an eye icon: severity 1 at most | A second field, the rules listed before typing, a check mark on each as it is met. Never type a password to find out: read the code when you have it, else put it in `questions` | ui 63; Nielsen H5, H9 |
| B19 | The app answers fast and without errors | script: failed-call, slow-call, repeated-call, dead-endpoint, console-error | One slow call in the background | See the call named in the lead | Doherty threshold |

## Words

| ID | Rule | How | Not a problem | Fix | From |
| --- | --- | --- | --- | --- | --- |
| W1 | No line under a heading that explains itself, no line on every card | script: too-much-text, subtitle-repeats | A line people get stuck without | Delete it | ui 35, 36; Nielsen H8 |
| W2 | The page name shows once | script: page-name-twice | The marked item in the menu | Drop it from the top bar | ui 9 |
| W3 | A button says what happens: "Save changes", not "Submit" | eye | "OK" on a plain notice | A verb and the thing | ui 37; Apple HIG |
| W4 | Words are the user's words, not the maker's | eye | A term every user of this trade knows | The word they would say out loud | Nielsen H2 |
| W5 | One thing has one name, and one action one label | script: label-drift | A logo and Home, a menu item and the heading it opens, a short form in a narrow place | Pick one, use it everywhere | Nielsen H4 |
| W6 | No hype, no invented numbers, reviews or logos, no fake "Live" dot | eye | A real number with its source | Say what it does, for whom | ui 38 |
| W7 | No template words, no code and no notes for the developer in view | script: template-text | Words the user wrote | Fill in the real words or remove the part | ui 39 |
| W8 | A heading on a work screen says how things stand: "12 waiting, 3 late" | eye | A page with nothing to count | Put the number in the heading | Nielsen H1 |
| W9 | One way of writing: capitals, dates, numbers, money | eye | A name | Sentence case, one date form | Nielsen H4; Vercel |
| W10 | Price, fees and limits show before people commit, and a choice that changes the price shows the new one at once | eye | A free app | Show them on the step before the last, and next to the choice that changes them | ui 69; Nielsen H5 |

## Everyone

| ID | Rule | How | Not a problem | Fix | From |
| --- | --- | --- | --- | --- | --- |
| E1 | Text has a contrast of 4.5:1, large text 3:1 | script: faint-text | A disabled control, a logo | Darken the text to the app's next grey | ui 48; WCAG 1.4.3 |
| E2 | Color is never the only sign | eye | A chart with labels | Add a word or an icon | WCAG 1.4.1 |
| E3 | Everything works with the keyboard, in the order it reads, with no trap | eye | A drawing area with another way in | Real buttons and links, in page order | WCAG 2.1.1, 2.4.3 |
| E4 | On a phone, what you tap is 44px or more. Never under 24px | script: small-target | A link inside a sentence | A bigger area around the same icon | ui 22; WCAG 2.5.8; Apple HIG |
| E5 | Every control and field has a name that stays in view | script: no-name, unnamed-action, no-tooltip, unlabeled-field, unlabeled-control | A label that floats up and stays | A visible label, `aria-label` on an icon | WCAG 4.1.2, 3.3.2 |
| E6 | With "reduce motion" on, nothing slides, zooms or spins | script: reduced-motion | A fade | Wrap movement in the media query | ui 57; WCAG 2.3.3 |
| E7 | Tables have headers, pages have one H1 and headings in order, pictures have words | script: table-no-headers | A picture that is only decoration | `th`, the right heading level, `alt` | WCAG 1.3.1, 1.1.1 |
| E8 | At 200% and on a 320px screen everything is there without scrolling sideways | script: sideways-scroll | A wide table that scrolls by itself | Let it wrap into one column | WCAG 1.4.10 |
| E9 | What can be dragged can also be done with a click | eye | A signature | Up and down buttons, or a menu | WCAG 2.5.7 |
| E10 | Sign-in allows paste and password managers, and needs no puzzle | eye | A code sent by message | Take the block away | WCAG 3.3.8 |
| E11 | Nothing private is in the page for everyone to read | script: secret-in-page, api-no-auth, leaky-error, missing-security-headers, open-cors, public-source-map, weak-cookie | A key that is meant to be public | See the lead. Change a leaked key today | OWASP |

## How bad is it

4 blocks a core task or loses data. 3 slows many people on a core task, or misleads them. 2 is noticed and costs trust. 1 is small. A look problem that shows on every screen is at least a 2. One finding per cause: "Dropdown arrow on the edge, 14 places, 1 component" is one finding.

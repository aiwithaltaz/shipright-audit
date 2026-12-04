# Component standards

The standard a senior product designer carries in their head for 37 common components, in 8 groups. Use it in the component pass, next to `visual-craft.md` and `heuristics.md`.
`components.mjs` finds each component on the page and checks the parts listed in `components.json` (a label, a submit control, a way out, a picked option, table headers). Everything else is judged by eye with this file.
A finding from this file uses the lens "Component: <name>", for example "Component: Password and passcode field".
Every entry is a summary in ShipRight's own words. No text is copied from the design systems: the Sources line links the pages each summary rests on.
Numbers used throughout: a target of at least 44 by 44px on touch screens and never under 24 by 24 CSS px; text contrast 4.5:1; the outline of a control and its focus ring 3:1; feedback within 1 second; transitions of about 150 to 300ms.
"Focus" always means a ring or outline that shows on keyboard focus, at least 2px thick, on every control that can be tabbed to.

How to use it:
1. Find the component on the screen, then its entry here. Name it by what it does, not by its class name.
2. Check Anatomy: every required part is on the screen.
3. Check States: put the component in each state and look for the change that is described.
4. Check Behavior: use the keyboard, then touch at 390 wide, then submit, cancel and Escape.
5. Check Accessibility: role, name and keyboard pattern.
6. A missing required part or state is a pain. Common mistakes lists the ones seen most often: look for each.

## Actions

### Button

**Anatomy:** Required: a label that says what happens, starting with a verb ("Save changes", "Send invoice"); a shape that reads as pressable (a fill, or an outline at 3:1 against the surface); one main button per view, with the others quieter (outline or text style); a target at least 44 by 44px on touch and never under 24 by 24 CSS px; label contrast 4.5:1.
Optional: a leading icon that repeats the label's meaning, a count ("Delete 3 items"), a shortcut hint.
**States:** Default: looks pressable at rest. Hover: the fill or border changes and the pointer becomes a hand. Focus: a ring at 3:1 against what is around it. Pressed: darker or slightly inset, at once. Disabled: faded, no hover change, and the screen says what is missing. Loading: a spinner or "Saving..." joins the label, the width does not jump, and a second press does nothing. Success, when the action has no other visible result: the label confirms ("Saved") for a moment.
**Behavior:** Keyboard: Tab reaches it; Enter and Space both press it. Enter inside a form presses the form's main button.
Touch: it fires on release, so a finger that slides off cancels the press. One tap is enough.
Submit and cancel: after a press something visible happens within 1 second (a new screen, a message, a loading state). Cancel sits next to the main button, looks quieter and never throws work away without asking. Escape presses nothing: it closes the layer the buttons sit in.
**Accessibility:** Role button (a real `<button>` gives it). The name is the visible label; an icon inside is hidden from screen readers. A button that toggles carries aria-pressed; one that opens a menu carries aria-haspopup and aria-expanded. Disabled uses the disabled attribute, or aria-disabled when it must stay focusable to explain why. Keyboard pattern: Enter and Space activate, and focus then follows the action (into the dialog it opened, or it stays put).
**Common mistakes:**
- Two or three filled buttons of the same color side by side, so no action reads as the main one.
- A label that names no result: "Submit", "OK", "Yes" or "Continue" where the next step is not obvious.
- No feedback for more than 1 second after a press, so the user presses again and sends it twice.
- A disabled button with no hint of what is missing.
- The same job as a filled button on one screen and a text link on another.
- A `<div>` with a click handler: Tab skips it and Enter does nothing.
**Sources:** [component.gallery: Button](https://component.gallery/components/button/) · [Material Design 3: Buttons](https://m3.material.io/components/buttons/overview) · [Apple HIG: Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) · [WAI-ARIA APG: Button](https://www.w3.org/WAI/ARIA/apg/patterns/button/) · [GOV.UK: Button](https://design-system.service.gov.uk/components/button/) · [Carbon: Button](https://carbondesignsystem.com/components/button/usage/)

### Icon button

**Anatomy:** Required: one icon whose meaning is widely known, or a visible label beside it; a name people and screen readers can read (a tooltip on hover and focus, and an accessible name); a target at least 24 by 24 CSS px, 44 by 44px on touch, even when the drawn icon is 16 or 20px; icon contrast 3:1 against its real background.
Optional: a badge with a count, a visible label at wider widths, a pressed look for a toggle (bold on, plain off).
**States:** Default: the icon is dark enough to find. Hover: a background shape or a color change appears, and the tooltip shows after a short delay. Focus: a ring around the whole target, plus the tooltip. Pressed: the background darkens. Disabled: faded and no tooltip of the action. Selected, for a toggle: a filled icon or a filled background, not only a new color.
**Behavior:** Keyboard: Tab reaches it; Enter and Space press it; the tooltip shows on focus and hides on Escape.
Touch: there is no hover, so the icon must be one people know or carry a label. A long press may show the name.
Submit and cancel: the result shows within 1 second. An icon that deletes or sends asks first or offers Undo.
**Accessibility:** Role button. The name comes from aria-label or hidden text and says the action ("Delete draft"), not the picture ("Trash can"). The icon image itself is hidden from screen readers. A toggle carries aria-pressed. Keyboard pattern as Button: Enter and Space.
**Common mistakes:**
- A row of unlabeled icons with no tooltip: the user has to click each one to learn what it does.
- A 16px icon that is also the whole click area, so it is missed on touch.
- The same icon for two jobs (a pencil for Edit on one screen and for Rename on another), or two icons for one job.
- A light gray icon on white, under 3:1, so the toolbar looks empty.
- A tooltip that repeats the icon ("Icon") or shows only on hover and never on keyboard focus.
**Sources:** [Material Design 3: Icon buttons](https://m3.material.io/components/icon-buttons/overview) · [WAI-ARIA APG: Button](https://www.w3.org/WAI/ARIA/apg/patterns/button/) · [WAI-ARIA APG: Tooltip](https://www.w3.org/WAI/ARIA/apg/patterns/tooltip/) · [Apple HIG: Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) · [Carbon: Button](https://carbondesignsystem.com/components/button/usage/)

### Link

**Anatomy:** Required: text that says where it goes or what it opens, never "click here" or "read more" alone; a look that tells it apart from plain text (an underline in running text, or a color at 3:1 against the words around it plus a second cue on hover); text contrast 4.5:1.
Optional: an icon or the words "opens in a new tab" for an outside link, the file type and size for a download.
**States:** Default: reads as a link without hovering. Hover: the underline appears, thickens or the color shifts, and the pointer becomes a hand. Focus: a ring or a solid highlight around the whole text. Visited: a different color in long lists of content, so read items can be told apart. Pressed: a brief color change. Current, in navigation: marked and not just another link.
**Behavior:** Keyboard: Tab reaches it and Enter follows it. Space scrolls the page: a link does not answer to Space.
Touch: links in running text are hard to hit, so links that stand alone get a 44px target and space between them.
Result: it goes to a place. The browser's Back returns to where the user was, and opening in a new tab works. An action that changes data is a button, not a link.
**Accessibility:** Role link (a real `<a href>` gives it). The name is the link text and makes sense out of context, in a list of links. Several links with the same text go to the same place. An image link takes its name from the image's alt text. Keyboard pattern: Enter activates.
**Common mistakes:**
- "Click here" or "Learn more" 5 times on one page, each going somewhere else.
- Links that differ from body text by color alone, at under 3:1 against it.
- A link that performs an action (Delete, Log out) or a button that only navigates.
- A new tab that opens without warning, so Back does nothing.
- Underlined text that is not a link.
**Sources:** [component.gallery: Link](https://component.gallery/components/link/) · [WAI-ARIA APG: Link](https://www.w3.org/WAI/ARIA/apg/patterns/link/) · [GOV.UK: Links](https://design-system.service.gov.uk/styles/links/) · [Carbon: Link](https://carbondesignsystem.com/components/link/usage/)

## Text inputs

### Text field

**Anatomy:** Required: a visible label above or beside the box that stays when the user types (a placeholder is not a label); a box whose edge or fill shows at 3:1 against the surface; a submit control nearby, or a hint that Enter or autosave applies it ("Press Enter to add", "Saved automatically"); a result message after submit that says saved, wrong, or what changed.
Optional: helper text under the label for the format ("Use the email you signed up with"), a prefix or suffix for a unit, a clear button, a character count, "(optional)" on fields that can be left empty.
**States:** Default: empty, with the label and edge visible. Focus: the border thickens or changes color and a caret shows. Filled: the user's text at 4.5:1, clearly darker than a placeholder. Disabled: faded, cannot be typed in, and the value is still readable. Read-only: looks like text, can be selected and copied. Error: a red border plus an icon or the word "Error", and a message under the field that says how to fix it. Success: a check or "Saved" when the field saves by itself or was checked live.
**Behavior:** Keyboard: Tab moves in and out; Enter submits a one-field form; standard editing keys work. The right keyboard shows on phone (email, number, phone).
Touch: the whole box is the target and it is at least 44px tall. The page does not zoom on focus (text 16px or more).
Submit and cancel: checks run when the user leaves the field or submits, not on the first keystroke. After submit a result shows within 1 second. An error keeps what was typed. Escape clears a field only if the field says so.
**Accessibility:** Role textbox (a real `<input>`). The name comes from a `<label>` tied to the field; helper and error text are tied with aria-describedby; an invalid field carries aria-invalid. Autocomplete is set for name, email, phone and address. No special keyboard pattern beyond typing.
**Common mistakes:**
- A placeholder used as the label: it vanishes on the first letter and the user forgets what the field was.
- A field with no button and no hint, so it is unclear whether Enter, blur or nothing applies it.
- An error shown only as a red border, or only at the top of the page far from the field.
- "Invalid input" with no word on what is valid.
- A form that clears every field after one error.
- An input drawn in #3A3C39 on #2A2C29, about 1.3:1: it cannot be found until it is clicked.
**Sources:** [component.gallery: Text input](https://component.gallery/components/text-input/) · [Material Design 3: Text fields](https://m3.material.io/components/text-fields/overview) · [Apple HIG: Text fields](https://developer.apple.com/design/human-interface-guidelines/text-fields) · [GOV.UK: Text input](https://design-system.service.gov.uk/components/text-input/) · [Carbon: Text input](https://carbondesignsystem.com/components/text-input/usage/) · [WAI-ARIA APG: Names and descriptions](https://www.w3.org/WAI/ARIA/apg/practices/names-and-descriptions/)

### Password and passcode field

**Anatomy:** Required: a visible label that says which secret it wants ("Password", "6-digit code from your email"); a submit control ("Unlock", "Verify", "Sign in") or a clear hint that Enter applies it; a result message that says correct, wrong, or what unlocked; a show or hide control on a password.
Optional: the rules before typing ("At least 12 characters"), a strength note, "Forgot password", "Send a new code" with the wait time, the number of tries left.
**States:** Default: empty, labeled. Focus: border change and caret. Filled: dots, or the characters when Show is on. Disabled: faded while the code is being checked. Loading: the button shows a spinner and cannot be pressed twice. Error: "That code is not right. Check it and try again", next to the field, and the field keeps focus. Success: a clear message or a visible change ("Unlocked: 4 lessons are now open").
**Behavior:** Keyboard: Tab in, Enter submits. Paste is allowed. A one-time code field uses a number keyboard and accepts a pasted or autofilled code in one go.
Touch: the show or hide control is a 44px target and does not move focus out of the field.
Submit and cancel: a passcode or code field needs a submit control or a clear Enter hint. After submit it must say within 3 seconds whether the code was right or wrong and what changed. A wrong code stays in the field or is selected for retyping. A code that auto-submits on the last digit says so.
**Accessibility:** A password is an `<input type="password">` with a `<label>` and autocomplete set to current-password or new-password. A one-time code uses autocomplete one-time-code. The show or hide control is a button whose name or pressed state says which way it is. The result is announced: role status for success, role alert or aria-invalid with a linked message for an error. No special keyboard pattern.
**Common mistakes:**
- A passcode field with no button and no message: the user cannot tell if it worked.
- A right code that changes nothing the user can see, or changes something far down the page.
- A wrong code that only shakes the box or turns it red, with no words.
- Paste blocked, or a 6-box code input that takes one digit from a pasted code.
- No way to see the password, so a typing slip costs a failed sign-in.
- Rules shown only after the user breaks them.
**Sources:** [GOV.UK: Password input](https://design-system.service.gov.uk/components/password-input/) · [GOV.UK: Passwords](https://design-system.service.gov.uk/patterns/passwords/) · [GOV.UK: Confirm a phone number](https://design-system.service.gov.uk/patterns/confirm-a-phone-number/) · [Apple HIG: Text fields](https://developer.apple.com/design/human-interface-guidelines/text-fields) · [Carbon: Text input](https://carbondesignsystem.com/components/text-input/usage/)

### Search field

**Anatomy:** Required: a label, or a search icon and a placeholder that say what is searched ("Search orders by name or number"); a way to clear the text (an X that shows once something is typed); a message when nothing is found that repeats the words searched and offers a next step.
Optional: a Search button, suggestions or recent searches, a count of results, scope or filter chips, a shortcut hint.
**States:** Default: icon and placeholder visible. Focus: border change; suggestions may open. Filled: the query stays in the box while results show, and the clear X appears. Loading: a spinner in the field or a skeleton in the results within 1 second. No results: a message in the results area, not a blank space. Results: the count or the list changes where the user is looking.
**Behavior:** Keyboard: Enter runs the search; with live results, typing filters after a short pause. Down Arrow moves into suggestions and Enter picks one. Escape clears the text, or closes suggestions first.
Touch: the field is 44px tall and the clear X is a separate 44px target. The keyboard's action key reads "Search".
Submit and cancel: the query stays after the search so it can be edited. Clearing brings back the full list. Back returns to the results with the query still in place.
**Accessibility:** Role searchbox (`<input type="search">`) inside a search landmark. The name comes from a label or aria-label, not from the placeholder alone. Suggestions follow the combobox pattern. The result count is announced with role status.
**Common mistakes:**
- A magnifier icon that opens nothing until clicked twice, or a field with no clue what it searches.
- No results shown as an empty page, with no message and no way back.
- The query wiped after Enter, so it cannot be refined.
- A search that matches titles only, without saying so.
- No clear control, so emptying it takes 20 presses of Backspace on phone.
**Sources:** [component.gallery: Search input](https://component.gallery/components/search-input/) · [Material Design 3: Search](https://m3.material.io/components/search/overview) · [Apple HIG: Search fields](https://developer.apple.com/design/human-interface-guidelines/search-fields) · [Carbon: Search](https://carbondesignsystem.com/components/search/usage/) · [WAI-ARIA APG: Landmarks](https://www.w3.org/WAI/ARIA/apg/patterns/landmarks/) · [WAI-ARIA APG: Combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/)

### Text area

**Anatomy:** Required: a visible label; a box tall enough for the answer expected (3 lines or more) with an edge at 3:1; a submit control, or a hint that it saves by itself ("Saved a moment ago"); a limit shown before it is hit, when there is one ("240 characters left").
Optional: helper text, a resize handle or automatic growth, formatting tools, a hint for the send key ("Enter to send, Shift and Enter for a new line").
**States:** Default: empty with label and edge. Focus: border change and caret. Filled: text at 4.5:1; the box grows or scrolls inside, and the page does not jump. Disabled: faded, text still readable. Error: border plus icon and a message under the box; going over a limit shows the amount over ("12 characters too many"). Saving and saved, when it autosaves: a small status near the box.
**Behavior:** Keyboard: Enter adds a new line, unless the box is a message composer where Enter sends and the hint says so. Tab leaves the box.
Touch: the box scrolls separately from the page and stays above the phone keyboard while typing.
Submit and cancel: text over the limit is not cut off silently: the user can still type and sees the count go negative. Leaving the page with unsaved text asks first or keeps a draft. Escape does not delete what was typed.
**Accessibility:** Role textbox with aria-multiline (a real `<textarea>`). The name comes from a `<label>`. The limit and the error are tied with aria-describedby, and the remaining count is announced politely, not on every keystroke.
**Common mistakes:**
- A one-line box for a long answer, so the user writes through a keyhole.
- A limit that is only found when the text is cut off or the form is refused.
- Enter sends in one place and adds a new line in another, with no hint in either.
- A long draft lost on a refresh or a failed send.
- A fixed box that hides most of the text and cannot be resized.
**Sources:** [component.gallery: Textarea](https://component.gallery/components/textarea/) · [GOV.UK: Textarea](https://design-system.service.gov.uk/components/textarea/) · [GOV.UK: Character count](https://design-system.service.gov.uk/components/character-count/) · [Apple HIG: Text views](https://developer.apple.com/design/human-interface-guidelines/text-views) · [Carbon: Text input](https://carbondesignsystem.com/components/text-input/usage/)

## Choices

### Select and dropdown

**Anatomy:** Required: a label next to it; a closed box that shows the current choice, or a prompt such as "Choose a country"; an arrow that marks it as a dropdown; a list of options with the picked one marked by a check; one kind across the app, all native or all custom.
Optional: groups with headings, a search box inside the list past about 15 options, helper text, an icon per option.
**States:** Default: closed with the choice visible. Hover: border or fill changes. Focus: a ring on the closed box. Open: the list sits against the box, above other content and inside the screen. Option hover and option focus: a highlight that moves with the pointer or arrows. Selected: a check or bold text on the picked option, not color alone. Disabled: faded, and it does not open. Error: border plus a message under the box.
**Behavior:** Keyboard: Enter, Space or Down Arrow opens it. Up and Down move through options; Home and End jump to the first and last; typing letters jumps to a match. Enter picks and closes. Escape closes and keeps the old choice. Tab closes and moves on.
Touch: the native picker is used on phone, or options are at least 44px tall.
Submit and cancel: picking an option closes the list, shows it in the box and returns focus there. A click outside closes it without a change. A pick never submits a form or leaves the page by itself.
**Accessibility:** A native `<select>` with a `<label>` has it all. A custom one is a button with role combobox, aria-expanded and aria-controls that opens a list with role listbox and options with role option; the picked one has aria-selected. The name comes from the label. Keyboard pattern: select-only combobox and listbox.
**Common mistakes:**
- A custom dropdown on one screen and the browser's own on another.
- A dropdown for 2 or 3 options, where radio buttons or a segmented control would show them all.
- A list that opens under a sticky bar or runs off the bottom of the screen.
- A custom list that ignores arrow keys, typing and Escape.
- A first option preselected that looks like the user's answer ("Afghanistan").
- A square menu among rounded cards and buttons.
**Sources:** [component.gallery: Select](https://component.gallery/components/select/) · [WAI-ARIA APG: Listbox](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/) · [WAI-ARIA APG: Select-only combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/examples/combobox-select-only/) · [GOV.UK: Select](https://design-system.service.gov.uk/components/select/) · [Carbon: Dropdown](https://carbondesignsystem.com/components/dropdown/usage/) · [Apple HIG: Pop-up buttons](https://developer.apple.com/design/human-interface-guidelines/pop-up-buttons)

### Combobox

**Anatomy:** Required: a label next to it; a text box the user can type in; a list that narrows as the user types, with the matching letters easy to spot; a message when nothing matches ("No city called Xyz"); the picked value shown in the box.
Optional: an arrow button that opens the full list, a clear button, a "Create new" row for free values, recent choices on focus, a loading row for remote results.
**States:** Default: closed, with a value or a placeholder. Focus: border change and caret. Open: the list sits against the box. Option focused: one option is highlighted as the arrows move, while the caret stays in the box. Selected: the picked option is checked in the list and shown in the box. Loading: a spinner row within 1 second. No results: a row of text, not an empty box. Disabled: faded, cannot be typed in.
**Behavior:** Keyboard: typing filters. Down Arrow opens the list or moves into it; Up and Down move the highlight; Enter picks the highlighted option. Escape closes the list, and a second Escape may clear the text. Tab leaves with the current value.
Touch: options are at least 44px tall and the list stays above the phone keyboard.
Submit and cancel: Enter with the list open picks an option and does not submit the form. Text that matches no option is kept only if free values are allowed; if not, the field says to choose from the list.
**Accessibility:** The input has role combobox, aria-expanded, aria-controls pointing at the list, aria-autocomplete, and aria-activedescendant on the highlighted option. The list has role listbox with role option items. The name comes from the label. The number of matches is announced with role status. Keyboard pattern: combobox with list autocomplete.
**Common mistakes:**
- A list that does not narrow, so typing does nothing.
- Nothing matches and the list just vanishes, with no message.
- Enter submits the whole form while the user is choosing an option.
- Typed text left in the box that was never accepted, shown as if it were chosen.
- Results that arrive late and replace the list under the pointer.
**Sources:** [component.gallery: Combobox](https://component.gallery/components/combobox/) · [WAI-ARIA APG: Combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) · [WAI-ARIA APG: Listbox](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/) · [Carbon: Dropdown and combo box](https://carbondesignsystem.com/components/dropdown/usage/) · [Apple HIG: Combo boxes](https://developer.apple.com/design/human-interface-guidelines/combo-boxes)

### Checkbox

**Anatomy:** Required: a square box with an outline at 3:1; a label that can be clicked, to the right of the box, written as a statement ("Email me the receipt"); a check mark for on, so on and off do not differ by color alone.
Optional: a group label for a set, helper text under an option, a "Select all" box above a list, an error message for a required box.
**States:** Unchecked: an empty box. Checked: a filled box with a check mark. Mixed: a dash, used on "Select all" when some but not all are ticked. Hover: the border darkens. Focus: a ring around the box. Disabled: faded box and label, in both the ticked and the empty form. Error: red border plus a message ("Tick the box to accept the terms").
**Behavior:** Keyboard: Tab moves to each box; Space ticks and unticks it. Enter does not tick it.
Touch: the box and its label together are the target, at least 44px tall, with space between options.
Submit and cancel: a tick takes effect when the form is submitted, not at once (a setting that applies at once is a switch). Ticking never moves the page or opens something without warning. A box that makes something go live starts empty.
**Accessibility:** Role checkbox (a real `<input type="checkbox">`). The name comes from its `<label>`; aria-checked is true, false or mixed. A set is wrapped in a group with a legend. Keyboard pattern: Space toggles.
**Common mistakes:**
- Only the 16px box is clickable, not the label.
- A negative label ("Do not send me offers") where a tick means no.
- A checkbox used for a choice of one out of several, which is a radio group's job.
- A custom box with no check mark, where on is only a color.
- "Publish now" ticked by default on a create form.
**Sources:** [component.gallery: Checkbox](https://component.gallery/components/checkbox/) · [Material Design 3: Checkbox](https://m3.material.io/components/checkbox/overview) · [WAI-ARIA APG: Checkbox](https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/) · [GOV.UK: Checkboxes](https://design-system.service.gov.uk/components/checkboxes/) · [Carbon: Checkbox](https://carbondesignsystem.com/components/checkbox/usage/)

### Radio group

**Anatomy:** Required: a group label that asks the question ("How do you want to be paid?"); 2 to about 7 options, each a circle with a label that can be clicked; a dot in the picked one; one option picked by default when a default is safe, and none picked when a default could be chosen by accident (consent, payment, anything risky).
Optional: a hint under an option, a "None" option so a choice can be undone, a text field that appears under "Other".
**States:** Unselected: an empty circle. Selected: a circle with a filled dot. Hover: the border darkens. Focus: a ring on the circle. Disabled: faded circle and label. Error, when nothing is picked: a message on the group ("Choose how you want to be paid").
**Behavior:** Keyboard: Tab enters the group once and lands on the picked option, or the first when none is picked. Up, Down, Left and Right move to the next option and pick it, wrapping at the ends. Space picks the focused option. Tab leaves the group.
Touch: each option row is at least 44px tall and the options are stacked, not packed on one line.
Submit and cancel: a pick applies when the form is submitted. Picking another option clears the first. A picked option cannot be cleared by clicking it again, so offer "None" when no answer is allowed.
**Accessibility:** Role radiogroup around options with role radio (native: `<fieldset>`, `<legend>` and `<input type="radio">` sharing one name). The group's name is the question; each option's name is its label; the picked one has aria-checked true. Keyboard pattern: one Tab stop, arrows move and select.
**Common mistakes:**
- Options with no group label, so the question is missing.
- A dropdown that hides 3 options a radio group would show.
- A risky option picked by default.
- Radio buttons that can be several on at once, or checkboxes drawn as circles.
- Each option a separate Tab stop, with arrows that do nothing.
**Sources:** [component.gallery: Radio button](https://component.gallery/components/radio-button/) · [Material Design 3: Radio button](https://m3.material.io/components/radio-button/overview) · [WAI-ARIA APG: Radio group](https://www.w3.org/WAI/ARIA/apg/patterns/radio/) · [GOV.UK: Radios](https://design-system.service.gov.uk/components/radios/) · [Carbon: Radio button](https://carbondesignsystem.com/components/radio-button/usage/)

### Switch

**Anatomy:** Required: a track with a thumb that sits left for off and right for on; a label that names the setting, not the state ("Email notifications", not "On"); an effect at once, with no Save button; on and off that differ by more than color (thumb position, plus a mark or the words On and Off).
Optional: helper text that says what on does, the word "On" or "Off" beside the track, a small spinner while the change is saved.
**States:** Off: thumb left, track outlined or gray at 3:1 against the surface. On: thumb right, track filled. Hover: the thumb or track lightens. Focus: a ring around the track. Disabled: faded, and still shows whether it is on or off. Loading: the thumb moves at once and a spinner or "Saving" shows until the change is kept. Error: it flips back and says why.
**Behavior:** Keyboard: Tab reaches it; Space flips it; Enter may flip it too.
Touch: a tap anywhere on the track or the label flips it; a drag of the thumb also works. The target is at least 44px tall.
Submit and cancel: it takes effect at once, with no Save button. The change is still there after a reload. A switch inside a form that needs Save is a checkbox drawn wrong. A switch that does something that cannot be undone asks first.
**Accessibility:** Role switch with aria-checked true or false (or a checkbox input with role switch). The name comes from the label and does not change when the state changes. Keyboard pattern: Space toggles, Enter optional.
**Common mistakes:**
- A switch next to a Save button: the user cannot tell if flipping it was enough.
- A label that flips with the state ("Enabled", then "Disabled"), so it is unclear what the label describes.
- On and off told apart only by green and gray.
- A mode switch buried in settings with no sign of the current mode on the work screen.
- A switch that looks on but resets after a reload.
- A switch used to pick between two unrelated things ("Monthly" and "Yearly"), where a segmented control fits.
**Sources:** [component.gallery: Toggle](https://component.gallery/components/toggle/) · [Material Design 3: Switch](https://m3.material.io/components/switch/overview) · [Apple HIG: Toggles](https://developer.apple.com/design/human-interface-guidelines/toggles) · [WAI-ARIA APG: Switch](https://www.w3.org/WAI/ARIA/apg/patterns/switch/) · [Carbon: Toggle](https://carbondesignsystem.com/components/toggle/usage/)

### Slider

**Anatomy:** Required: a label; a track with a filled part up to the thumb; a thumb at least 24px wide with a 44px touch area; the current value shown as a number, next to the slider or above the thumb; the range and the unit (the lowest and highest value at the ends, "0 to 100%").
Optional: tick marks for steps, a number field tied to the slider for exact values, a second thumb for a range, a reset to the default.
**States:** Default: thumb at the current value. Hover: the thumb grows or gains a halo. Focus: a ring on the thumb. Dragging: the thumb follows the pointer, the number updates live and the thing being changed previews live when it can. Disabled: faded, the thumb does not move and the value is still readable.
**Behavior:** Keyboard: Left and Down lower the value one step; Right and Up raise it. Home and End jump to the lowest and highest. Page Up and Page Down move in bigger steps.
Touch: the thumb can be dragged from a 44px area; a tap on the track moves the thumb there. Sliding does not scroll the page sideways.
Submit and cancel: the value applies on release, or live while dragging if that is cheap. A value that must be exact (a price, a year) also has a number field. Escape during a drag has no standard meaning, so do not rely on it.
**Accessibility:** Role slider (a real `<input type="range">`) with aria-valuemin, aria-valuemax and aria-valuenow, and aria-valuetext when the number needs words ("Medium", "3 of 5 stars"). The name comes from the label. A range has two thumbs, each with its own name. Keyboard pattern: arrows, Home, End, Page Up and Page Down.
**Common mistakes:**
- No number: the user has to guess the value from the thumb's position.
- No range or unit, so 40 could be percent, pixels or minutes.
- A slider for an exact value such as a quantity of 37, with no way to type it.
- A 12px thumb that cannot be grabbed on phone.
- A thumb that only moves with a mouse and ignores arrow keys.
**Sources:** [component.gallery: Slider](https://component.gallery/components/slider/) · [Material Design 3: Sliders](https://m3.material.io/components/sliders/overview) · [Apple HIG: Sliders](https://developer.apple.com/design/human-interface-guidelines/sliders) · [WAI-ARIA APG: Slider](https://www.w3.org/WAI/ARIA/apg/patterns/slider/) · [Carbon: Slider](https://carbondesignsystem.com/components/slider/usage/)

### Segmented control

**Anatomy:** Required: 2 to 5 short options of equal weight in one joined row, each 1 or 2 words or a known icon; one option that looks picked (a filled segment, or a raised one); segments of equal or near-equal width.
Optional: a label for the whole control ("View"), an icon with each word, a count in a segment.
**States:** Default: unpicked segments are plain and share one outline. Hover: an unpicked segment tints. Focus: a ring on the focused segment. Selected: a fill or raised surface plus stronger text, at 3:1 against the unpicked segments. Disabled: a faded segment that cannot be picked, with the rest still usable.
**Behavior:** Keyboard: as a single choice it is one Tab stop: Left and Right move and pick, Space picks. As a row of toggle buttons each segment is a Tab stop and Space or Enter presses it.
Touch: each segment is at least 44px tall and wide enough for its word; the row does not scroll sideways.
Submit and cancel: a pick applies at once and changes the view or the mode right below or beside it. The pick is still there after a reload or on return. There is always exactly one picked segment in a single-choice control.
**Accessibility:** Single choice: role radiogroup with role radio segments and aria-checked, named by its label. Toggles: buttons with aria-pressed inside a group with a label. It is not a tab list unless each segment shows its own panel. Keyboard pattern: radio group, or button.
**Common mistakes:**
- No segment looks picked, or the picked one differs by a hair of gray.
- 6 or more segments squeezed until the words are cut off.
- A segmented control used for navigation between pages, where tabs or a nav bar fit.
- Two segmented controls on one screen with different picked styles.
- A segment with a long label next to one with a 2-letter label.
**Sources:** [component.gallery: Segmented control](https://component.gallery/components/segmented-control/) · [Material Design 3: Segmented buttons](https://m3.material.io/components/segmented-buttons/overview) · [Apple HIG: Segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls) · [WAI-ARIA APG: Radio group](https://www.w3.org/WAI/ARIA/apg/patterns/radio/) · [Carbon: Content switcher](https://carbondesignsystem.com/components/content-switcher/usage/)

## Navigation

### Tabs

**Anatomy:** Required: a row of short labels on one line (1 or 2 words each); one tab that looks picked (an underline or a fill, plus stronger text); a panel under the row that belongs to the picked tab; content that stays in the same place when the tab changes, so the top of each panel starts at the same height.
Optional: an icon with each label, a count that means "this many need you", a scroll or a "More" menu when the tabs do not fit.
**States:** Default: unpicked tabs are quieter than the picked one. Hover: an unpicked tab darkens or gains a faint underline. Focus: a ring on the tab. Selected: underline or fill at 3:1, and the panel matches it. Disabled: faded, cannot be picked, and rare (hiding the tab is usually better).
**Behavior:** Keyboard: Tab moves into the row and lands on the picked tab. Left and Right move between tabs and wrap at the ends; Home and End jump to the first and last. The panel changes as focus moves, or on Enter or Space when loading is slow. Tab again moves into the panel.
Touch: each tab is at least 44px tall; a row that overflows scrolls sideways and shows a cut-off tab as the hint.
Submit and cancel: switching tabs keeps what was typed in the other panels. The picked tab survives a reload when it has its own address. Tabs never submit anything.
**Accessibility:** Role tablist around elements with role tab; each controls a role tabpanel through aria-controls. The picked tab has aria-selected true and the panel is named by its tab. The name of each tab is its label. Keyboard pattern: arrows between tabs, Tab into the panel.
**Common mistakes:**
- No tab looks picked, or the picked look is a slightly darker gray.
- Tabs that wrap onto a second line.
- The panel starts at a different height on each tab, so the page jumps.
- Tabs used for steps that must be done in order.
- A count on a tab with an empty panel behind it.
- Unsaved input in one tab lost when another tab is opened.
**Sources:** [component.gallery: Tabs](https://component.gallery/components/tabs/) · [Material Design 3: Tabs](https://m3.material.io/components/tabs/overview) · [Apple HIG: Tab views](https://developer.apple.com/design/human-interface-guidelines/tab-views) · [WAI-ARIA APG: Tabs](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) · [GOV.UK: Tabs](https://design-system.service.gov.uk/components/tabs/) · [Carbon: Tabs](https://carbondesignsystem.com/components/tabs/usage/)

### Nav bar

**Anatomy:** Required: the product name or logo, which links home; 3 to 7 destinations named by what is there; the current place marked (an underline, a fill or bold text, not color alone); the same items in the same order on every screen; a way to reach it on phone (a menu button that opens the same list, or a bottom bar of 3 to 5 items).
Optional: search, an account menu at the far right, one main action ("New project"), a notification bell with a count.
**States:** Default: items are readable at 4.5:1 on the bar. Hover: the item tints or underlines. Focus: a ring on the item. Current: marked the whole time the user is in that section, including on its sub-pages. Open, for an item with a menu: the arrow turns and the menu sits under it. Scrolled: a sticky bar keeps a solid background so content does not show through.
**Behavior:** Keyboard: Tab moves through the items in visual order; Enter follows a link; Enter or Space opens an item's menu and Escape closes it. A "Skip to content" link is the first Tab stop.
Touch: items are 44px targets; the phone menu opens within 300ms and closes on a tap outside, on Escape and on its own close button.
Result: every item goes to a place and Back returns. The bar does not reorder, hide or rename items from screen to screen.
**Accessibility:** A `<nav>` (role navigation) inside the page header (role banner). When a page has more than one navigation, each has its own label ("Main", "Account"). The current link has aria-current page. A menu button has aria-expanded. The items are links, not a menubar. Keyboard pattern: landmarks, and disclosure for menus.
**Common mistakes:**
- No mark on the current section, so the user cannot tell where they are.
- Items that change order or vanish on some screens.
- 9 or more top-level items, with rare tools next to daily ones.
- A phone menu that covers the screen with no close control.
- A sticky bar with no background: page text scrolls through the links.
- The same destination under two names in the bar and in the page.
**Sources:** [component.gallery: Navigation](https://component.gallery/components/navigation/) · [component.gallery: Header](https://component.gallery/components/header/) · [Material Design 3: Navigation bar](https://m3.material.io/components/navigation-bar/overview) · [Apple HIG: Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) · [WAI-ARIA APG: Landmarks](https://www.w3.org/WAI/ARIA/apg/patterns/landmarks/) · [GOV.UK: Service navigation](https://design-system.service.gov.uk/components/service-navigation/) · [Carbon: UI shell header](https://carbondesignsystem.com/components/UI-shell-header/usage/)

### Sidebar or rail

**Anatomy:** Required: a column of destinations at the left edge, in the same order on every screen; the current place marked (a filled row or a bar at its edge, plus stronger text); a label for every icon, shown beside it or on hover and focus when collapsed; a phone version, either a drawer behind a menu button or a bottom bar.
Optional: section headings, a collapse control, nested items that open in place, a search, the account at the bottom, counts.
**States:** Default: rows readable at 4.5:1, icons at 3:1. Hover: the row tints. Focus: a ring on the row. Current: marked on the item, and on its parent when a nested item is open. Collapsed: icons only, each with a tooltip, and the current mark still visible. Expanded group: the arrow turns and the children are indented.
**Behavior:** Keyboard: Tab moves down the rows; Enter follows a link; Enter or Space opens and closes a group. The collapse control is a button that can be reached by Tab.
Touch: rows are at least 44px tall. On phone the drawer opens from the left, dims the page and closes on a tap outside, on a swipe back, on Escape and on its close button.
Result: the collapsed or expanded choice is kept on the next visit. Picking an item on phone closes the drawer and shows the page. The side panel shows what belongs to the picked section.
**Accessibility:** A `<nav>` with a label, or `<aside>` (role complementary) for content that only supports the page. The current link has aria-current page. Group toggles are buttons with aria-expanded. Icon-only rows have an accessible name. As a phone drawer it follows the modal dialog pattern. Keyboard pattern: landmarks and disclosure.
**Common mistakes:**
- An icon-only rail with no tooltips, beyond the 3 or 4 symbols everyone knows.
- The current mark lost when the rail collapses.
- A sidebar that takes a third of a 390 wide screen instead of becoming a drawer.
- Settings, keys and integrations sitting next to daily destinations.
- Nested groups 3 levels deep that push the main items off the screen.
- A panel that shows the same list whatever section is picked.
**Sources:** [Material Design 3: Navigation rail](https://m3.material.io/components/navigation-rail/overview) · [Material Design 3: Navigation drawer](https://m3.material.io/components/navigation-drawer/overview) · [Apple HIG: Sidebars](https://developer.apple.com/design/human-interface-guidelines/sidebars) · [WAI-ARIA APG: Landmarks](https://www.w3.org/WAI/ARIA/apg/patterns/landmarks/) · [WAI-ARIA APG: Disclosure](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/) · [Carbon: UI shell left panel](https://carbondesignsystem.com/components/UI-shell-left-panel/usage/)

### Breadcrumbs

**Anatomy:** Required: the path from the top level to this page, left to right, with a separator between levels; every level a link except the current one; the current page last, as plain text and not a link; placement above the page title.
Optional: a shortened middle ("...") that opens the hidden levels, a home icon for the first level, only the parent level on phone ("Back to Orders").
**States:** Default: links look like links, the current page looks like text. Hover: underline on a link. Focus: a ring on a link. Current: plain or bold text, no hover change. Truncated: a "..." control that can be opened by click and by keyboard.
**Behavior:** Keyboard: Tab moves through the links in order and Enter follows one. The current page is not a Tab stop.
Touch: links have 44px tall targets, or the trail collapses to the parent level on phone.
Result: each link goes up to that level. The trail shows where the page sits in the product, not the pages the user happened to visit. Separators cannot be clicked.
**Accessibility:** A `<nav>` labeled "Breadcrumb" holding an ordered list of links. If the last item is a link it carries aria-current page. Separators are hidden from screen readers. No special keyboard pattern.
**Common mistakes:**
- The current page is a link that reloads the page.
- A trail that shows browsing history, so it differs each time the page is reached.
- Breadcrumbs on a product with only one level, where they add nothing.
- A trail that wraps onto 3 lines on phone.
- Breadcrumbs as the only way back, with no back control on phone.
**Sources:** [component.gallery: Breadcrumbs](https://component.gallery/components/breadcrumbs/) · [WAI-ARIA APG: Breadcrumb](https://www.w3.org/WAI/ARIA/apg/patterns/breadcrumb/) · [GOV.UK: Breadcrumbs](https://design-system.service.gov.uk/components/breadcrumbs/) · [Carbon: Breadcrumb](https://carbondesignsystem.com/components/breadcrumb/usage/) · [Apple HIG: Path controls](https://developer.apple.com/design/human-interface-guidelines/path-controls)

### Pagination

**Anatomy:** Required: the current page marked (a fill or an outline plus bold text); Previous and Next, switched off at the first and last page; the total when it is known ("Page 3 of 12" or "41 to 60 of 233"); placement right under the list it pages.
Optional: page numbers with "..." for gaps, first and last links, a rows-per-page choice, a jump-to-page field for long sets.
**States:** Default: page numbers look pressable. Hover: tint or underline. Focus: a ring. Current: marked and not pressable. Disabled: Previous on page 1 and Next on the last page are faded or hidden. Loading: the list shows a loading state within 1 second and the controls keep their place.
**Behavior:** Keyboard: Tab moves through the controls and Enter follows one.
Touch: each control is a 44px target with space between; on phone Previous, Next and "Page 3 of 12" replace the row of numbers.
Result: a new page scrolls to the top of the list and moves focus there. The page number is in the address, so Back and reload return to the same page. Filters and sort order are kept across pages. Changing rows per page keeps the user near the same items.
**Accessibility:** A `<nav>` labeled "Pagination" holding links. The current page has aria-current page. Previous and Next have names in words, not only arrows. Number links have names such as "Page 4". No special keyboard pattern.
**Common mistakes:**
- No total, so the user cannot tell if there are 3 pages or 300.
- Next still looks pressable on the last page and leads to an empty list.
- Page 2 loads and the view stays at the bottom of the page.
- Going back from an item lands on page 1 again.
- Arrow glyphs of 16px as the only targets.
**Sources:** [component.gallery: Pagination](https://component.gallery/components/pagination/) · [GOV.UK: Pagination](https://design-system.service.gov.uk/components/pagination/) · [Carbon: Pagination](https://carbondesignsystem.com/components/pagination/usage/) · [WAI-ARIA APG: Landmarks](https://www.w3.org/WAI/ARIA/apg/patterns/landmarks/)

### Back control

**Anatomy:** Required: a left arrow, with or without a word, in a place it always sits: the top left, above the page title; it returns to the screen the user came from, in the state they left it.
Optional: the name of the place it returns to ("Back to Orders"), a "Discard changes?" question when the screen has unsaved work.
**States:** Default: visible at 4.5:1 for text and 3:1 for the arrow. Hover: tint or underline. Focus: a ring. Pressed: brief darkening. Hidden: on top-level screens, where there is nowhere to go back to, it is absent, not disabled.
**Behavior:** Keyboard: Tab reaches it early in the page; Enter follows it. The browser's Back button and the in-app control go to the same place.
Touch: a 44 by 44px target at the top left; the phone's swipe-back or system back does the same thing.
Result: it lands on the previous screen with the scroll position, filters and open tab as they were. From a screen reached from 2 places it returns to the one the user came from. With unsaved work it asks before leaving. Inside a multi-step flow it goes back one step and keeps the answers.
**Accessibility:** A link when it goes to a fixed parent page, a button when it steps back in history. The name says where it goes ("Back to Orders"), not just "Back" when several exist. An arrow-only control has an accessible name. Keyboard pattern: link (Enter) or button (Enter and Space).
**Common mistakes:**
- Back always goes to the home screen, whatever screen the user came from.
- The control is top left on some screens, bottom left on others and missing on a few.
- Back loses the filters, the search or the scroll position of the list.
- Back inside a form throws away the answers without asking.
- An in-app Back and the browser's Back that go to different places.
**Sources:** [GOV.UK: Back link](https://design-system.service.gov.uk/components/back-link/) · [Apple HIG: Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars) · [Material Design 3: App bars](https://m3.material.io/components/app-bars/overview) · [WAI-ARIA APG: Link](https://www.w3.org/WAI/ARIA/apg/patterns/link/)

## Layers

### Dialog and modal

**Anatomy:** Required: a title that says what it is about, as a statement or a question ("Delete 3 invoices?"); a way out: Close, Cancel or an X at the top right; one main action, named by what it does ("Delete invoices", not "OK"); the page behind dimmed and not clickable; a body short enough to read without scrolling when it is a question.
Optional: a second, quieter action, a short explanation of the result, a "Do not ask again" box, a form.
**States:** Opening: it fades or scales in over about 150 to 300ms and the page dims. Open: centered, above every other layer, with focus inside. Loading: the main button shows progress and cannot be pressed twice, and the dialog stays open until the result is known. Error: a message inside the dialog, with what was typed kept. Closing: it fades out and the page is usable again.
**Behavior:** Keyboard: when it opens, focus moves in (to the first field, or to the least risky button for a destructive question). Tab and Shift+Tab stay inside it, cycling from the last control to the first. Escape closes it.
Touch: on phone it fills most of the width, buttons are 44px tall and the main button stays in view above the keyboard.
Submit and cancel: focus moves in, is trapped, and returns to the opener when it closes. Escape and a visible Close or Cancel both close it without doing the action. A click on the dimmed page closes a simple dialog, and does not close one with unsaved input. The main action closes it and the page shows the result.
**Accessibility:** Role dialog with aria-modal true, named by its title through aria-labelledby. A short confirm that interrupts the user is role alertdialog, with its message tied by aria-describedby. Content behind it is inert. Keyboard pattern: modal dialog (Tab cycle, Escape, focus returned).
**Common mistakes:**
- No Close, Cancel or X: the only way out is the main action or a reload.
- "Are you sure?" with "Yes" and "No", so the user has to read the body again to know what Yes does.
- Focus stays on the page behind, and Tab walks through hidden controls.
- A dialog opened from a dialog.
- A long form in a small dialog that scrolls inside a scrolling page.
- Escape or a stray click outside throws away a half-filled form.
**Sources:** [component.gallery: Modal](https://component.gallery/components/modal/) · [Material Design 3: Dialogs](https://m3.material.io/components/dialogs/overview) · [Apple HIG: Alerts](https://developer.apple.com/design/human-interface-guidelines/alerts) · [WAI-ARIA APG: Dialog (modal)](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/) · [WAI-ARIA APG: Alert dialog](https://www.w3.org/WAI/ARIA/apg/patterns/alertdialog/) · [Carbon: Modal](https://carbondesignsystem.com/components/modal/usage/)

### Drawer or sheet

**Anatomy:** Required: a title; a way out: Close, an X or a drag handle on a bottom sheet; a panel fixed to one edge, and the side it comes from matches where its button sits (a right-hand button opens a right-hand drawer; a bottom bar opens a bottom sheet); a solid background and a shadow or dimmed page that sets it apart.
Optional: a footer with Save and Cancel that stays in view, a back arrow for a second level, snap heights for a sheet (half, full).
**States:** Opening: it slides in from its edge over about 200 to 300ms. Open: above the page, and above sticky bars. Scrolled: the title and the footer stay put while the body scrolls. Loading: a skeleton or spinner inside the panel. Closing: it slides back to the edge it came from.
**Behavior:** Keyboard: focus moves into the panel when it opens. In a modal drawer Tab stays inside; in a side panel that leaves the page usable, Tab can leave it. Escape closes it.
Touch: a bottom sheet can be dragged down to close and the handle is a 44px target; a side drawer closes on a swipe toward its edge. The body scrolls without dragging the sheet shut by accident.
Submit and cancel: closing returns focus to the control that opened it. A modal drawer closes on a click outside; one with unsaved changes asks first. Save closes it and the page behind shows the change at once.
**Accessibility:** A modal drawer is role dialog with aria-modal true and a name from its title; the page behind is inert. A side panel that does not block the page is a labeled region or complementary landmark, and its opener carries aria-expanded. Keyboard pattern: modal dialog for the modal kind.
**Common mistakes:**
- A drawer that slides in from the left when its button is on the right.
- No close control, only a click on the dimmed page that phone users do not find.
- A drawer as wide as the screen on desktop, which is a page drawn as a drawer.
- Save at the bottom of a long drawer, out of view.
- The page behind scrolls while the user scrolls the drawer.
- A sheet that covers the item the user was comparing against.
**Sources:** [component.gallery: Drawer](https://component.gallery/components/drawer/) · [Material Design 3: Bottom sheets](https://m3.material.io/components/bottom-sheets/overview) · [Material Design 3: Side sheets](https://m3.material.io/components/side-sheets/overview) · [Apple HIG: Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) · [WAI-ARIA APG: Dialog (modal)](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

### Popover

**Anatomy:** Required: a small panel that opens next to its button, touching or pointing at it; content that belongs to that button (a few fields, a short list, an explanation); it closes on Escape and on a click outside; a solid background, the app's corner radius and a shadow.
Optional: an arrow toward the button, a title, a close X when it holds a form, a footer action.
**States:** Closed: the button looks like any other. Open: the panel shows above all content and inside the screen, and the button looks pressed or active. Flipped: near an edge it opens on the other side and still touches the button. Loading: a spinner inside the panel, with the panel's size steady.
**Behavior:** Keyboard: Enter or Space on the button opens it and focus moves into it when it holds controls. Tab moves through its controls and out, which closes it. Escape closes it and returns focus to the button.
Touch: a tap opens it and a tap outside closes it; on a 390 wide screen a large popover becomes a bottom sheet.
Submit and cancel: choices inside apply at once, or through an Apply button inside the panel. The button toggles: a second press closes it. It does not dim the page or block it. Only one popover is open at a time.
**Accessibility:** The button carries aria-expanded and aria-controls (the disclosure pattern). A panel with controls is role dialog without aria-modal, with a name. It opens on click, not on hover. Text-only help that shows on hover is a tooltip. Keyboard pattern: disclosure, plus Escape to close.
**Common mistakes:**
- A popover that opens in the middle of the screen, away from its button.
- It stays open after a click elsewhere, so several pile up.
- It runs off the screen edge or opens under a sticky header.
- A long form in a popover, lost on a stray click outside.
- A popover that opens on hover and vanishes while the pointer moves toward it.
**Sources:** [component.gallery: Popover](https://component.gallery/components/popover/) · [Apple HIG: Popovers](https://developer.apple.com/design/human-interface-guidelines/popovers) · [Carbon: Popover](https://carbondesignsystem.com/components/popover/usage/) · [WAI-ARIA APG: Disclosure](https://www.w3.org/WAI/ARIA/apg/patterns/disclosure/) · [WAI-ARIA APG: Dialog (modal)](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)

### Menu

**Anatomy:** Required: a button that opens it; a list of items named by what they do ("Rename", "Duplicate", "Move to folder"); risky items last and set apart by a divider and a warning color plus their word ("Delete"); a panel that stays inside the screen and above every other layer.
Optional: icons before the words, shortcut hints at the right, dividers between groups, a check on items that are on, submenus one level deep.
**States:** Closed: only the button shows. Open: the panel sits against the button and the button looks active. Item hover: a row highlight that follows the pointer. Item focus: the same highlight, moved by the arrow keys. Item disabled: faded, skipped or announced as unavailable, and it does nothing. Item checked: a check mark, not color alone.
**Behavior:** Keyboard: Enter, Space or Down Arrow on the button opens the menu and focuses the first item. Up and Down move through items and wrap; Home and End jump to the first and last; typing a letter jumps to a match. Enter activates an item and closes the menu. Escape closes it and returns focus to the button. Tab closes it and moves on.
Touch: items are at least 44px tall; on phone a long menu becomes a bottom sheet.
Submit and cancel: picking an item acts once and closes the menu. A click outside closes it with no action. A destructive item asks first or offers Undo. Items that do not apply are disabled or left out, the same way across the app.
**Accessibility:** The button has aria-haspopup and aria-expanded. The panel is role menu with role menuitem children (menuitemcheckbox or menuitemradio for items that stay on). The name comes from the button. A list of navigation links is not a menu: it is links inside a nav. Keyboard pattern: menu button and menu.
**Common mistakes:**
- "Delete" as the first item, right under the pointer, with no divider.
- A menu that opens behind a sticky bar or is cut off by the screen edge.
- Items that are nouns ("Settings", "Options") mixed with verbs, so it is unclear which act at once.
- A menu of 15 flat items with no groups.
- The same menu holding different items on each row of one list.
- A menu that ignores arrow keys and Escape.
**Sources:** [component.gallery: Dropdown menu](https://component.gallery/components/dropdown-menu/) · [Material Design 3: Menus](https://m3.material.io/components/menus/overview) · [Apple HIG: Menus](https://developer.apple.com/design/human-interface-guidelines/menus) · [WAI-ARIA APG: Menu and menubar](https://www.w3.org/WAI/ARIA/apg/patterns/menubar/) · [WAI-ARIA APG: Menu button](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/) · [Carbon: Menu](https://carbondesignsystem.com/components/menu/usage/)

### Tooltip

**Anatomy:** Required: a few words (a name or one short sentence) in a small box next to the control it describes; it is never the only place for information the user needs to finish the task; it shows on hover and on keyboard focus; text at 4.5:1 on its own solid background.
Optional: a small arrow toward the control, a shortcut hint ("Bold, Ctrl+B").
**States:** Hidden: nothing shows and the control works without it. Shown: it appears after a short delay (about half a second on hover, at once on focus), close to the control, inside the screen and above other layers. It stays while the pointer is over the control or over the tooltip itself, and leaves when the pointer or focus moves away.
**Behavior:** Keyboard: it shows when the control gets focus and hides on blur. Escape hides it without moving focus.
Touch: there is no hover, so nothing important may live in a tooltip: on touch the label is visible, or a tap on an info button opens a popover.
Submit and cancel: a tooltip holds no links, buttons or fields and is never clicked. It does not block the control it describes or the one next to it. It does not time out while the pointer is still on the control.
**Accessibility:** Role tooltip, tied to its control with aria-describedby, or used as the control's name when the control is an icon button. The tooltip never takes focus. Help that holds links or needs a click is a popover with a button. Keyboard pattern: shows on focus, Escape dismisses.
**Common mistakes:**
- A rule the user must follow (a password rule, a fee) that shows only in a tooltip.
- A tooltip that shows on hover and never on keyboard focus.
- A tooltip that repeats the visible label word for word.
- A tooltip that covers the control or the next item in the list.
- A whole paragraph in a tooltip, gone the moment the pointer slips.
**Sources:** [component.gallery: Tooltip](https://component.gallery/components/tooltip/) · [Material Design 3: Tooltips](https://m3.material.io/components/tooltips/overview) · [WAI-ARIA APG: Tooltip](https://www.w3.org/WAI/ARIA/apg/patterns/tooltip/) · [Carbon: Tooltip](https://carbondesignsystem.com/components/tooltip/usage/) · [Apple HIG: Offering help](https://developer.apple.com/design/human-interface-guidelines/offering-help)

## Feedback

### Toast and snackbar

**Anatomy:** Required: one short line that says what happened, in the past tense ("Invoice sent to 3 people"); a way to dismiss it when it stays longer than 8 seconds; Undo, when the action can be undone; a fixed place on the screen (the same corner or edge every time) with a solid background.
Optional: an icon for the kind, one action ("View"), a stack limit of about 3.
**States:** Entering: it slides or fades in over about 150 to 300ms, within 1 second of the action. Shown: it stays long enough to read, about 4 to 8 seconds for one line and longer with an action, and it does not leave while the pointer or focus is on it. Leaving: it fades out, or closes on its dismiss control. Stacked: newer ones sit in order and do not cover each other's text.
**Behavior:** Keyboard: its action and dismiss control can be reached by Tab without racing the timer; the timer stops while focus or the pointer is inside. Escape may dismiss it.
Touch: it sits clear of the bottom bar and the keyboard; a swipe dismisses it; its action is a 44px target.
Submit and cancel: Undo reverses the action at once and says so. A toast is for news the user can miss safely. An error the user must fix stays on screen in a banner or next to the field, not in a toast that leaves.
**Accessibility:** Role status (announced politely) for success and information; role alert only for something urgent. It never takes focus by itself. Its text is in the page when it shows, so screen readers announce it once. No keyboard pattern beyond reaching its buttons.
**Common mistakes:**
- An error in a toast that is gone before it is read, with the form already cleared.
- A toast that says only "Success" or "Done", not what was done.
- No Undo after a delete that the app could reverse.
- A toast that covers the Send button or the bottom navigation on phone.
- 5 toasts stacked after a bulk action.
- A toast with an action that leaves in 3 seconds.
**Sources:** [component.gallery: Toast](https://component.gallery/components/toast/) · [Material Design 3: Snackbar](https://m3.material.io/components/snackbar/overview) · [WAI-ARIA APG: Alert](https://www.w3.org/WAI/ARIA/apg/patterns/alert/) · [Carbon: Notification](https://carbondesignsystem.com/components/notification/usage/)

### Banner and alert

**Anatomy:** Required: a message that says what happened and what to do next ("Your card was declined. Update it to keep your plan."); an icon or a word for the kind (Info, Success, Warning, Error), so the kind does not rest on color alone; a way to dismiss it when it is not critical; placement at the top of the page or of the section it is about, pushing content down, not covering it.
Optional: a title, one action button or link, a "Details" toggle.
**States:** Info: neutral or blue with an info icon, for something worth knowing. Success: green with a check, for a result that needs to stay visible. Warning: amber with a warning icon, for something that will go wrong unless the user acts. Error: red with an error icon, for something that went wrong; it stays until fixed. Dismissed: it is gone and stays gone on the next page, unless the problem is still there.
**Behavior:** Keyboard: its action and dismiss control are Tab stops in page order. The banner does not steal focus when it appears, except an error summary after a failed form submit, which takes focus so the user starts there.
Touch: the action and the dismiss X are 44px targets and the text wraps instead of being cut.
Submit and cancel: the action fixes the problem or goes to where it can be fixed. A critical banner (payment failed, offline) has no dismiss and leaves by itself when the problem is solved. One banner per problem: 3 stacked banners are a list of problems to rank.
**Accessibility:** A banner that appears after an action is role alert for errors and warnings, role status for success and info. One that is there when the page loads is plain content with a heading. The kind is in the text or the icon's name ("Warning:"). Keyboard pattern: alert, which does not move focus.
**Common mistakes:**
- A red bar that says "Something went wrong" with no cause and no next step.
- Warning and error told apart only by amber and red.
- A banner for a set-once fact ("Connected to your account") that takes the top of a work screen every day.
- A dismissed banner that returns on every page.
- A banner laid over the page header, covering the navigation.
- A marketing message in the same style as a system warning.
**Sources:** [component.gallery: Alert](https://component.gallery/components/alert/) · [WAI-ARIA APG: Alert](https://www.w3.org/WAI/ARIA/apg/patterns/alert/) · [GOV.UK: Notification banner](https://design-system.service.gov.uk/components/notification-banner/) · [GOV.UK: Warning text](https://design-system.service.gov.uk/components/warning-text/) · [Carbon: Notification](https://carbondesignsystem.com/components/notification/usage/)

### Progress and loading

**Anatomy:** Required: a sign within 1 second that work started (a spinner, a skeleton, a bar, or the button's loading state); how far along it is, when that is known (a bar with a percentage, "3 of 12 files", or steps); a way to cancel long work (about 10 seconds or more); words for anything over a few seconds ("Uploading video...").
Optional: time left, the current step's name, a way to keep working while it runs, a notice when it is done.
**States:** Waiting: queued or starting, shown as an indeterminate spinner or bar. In progress: a bar that fills and only moves forward, or a skeleton shaped like the content to come. Done: the content replaces the indicator in the same place, or a "Done" message with the next step. Failed: the indicator stops, says what failed and offers Try again, and finished parts are kept.
**Behavior:** Keyboard: Cancel is a button that Tab reaches. Focus stays where it was while content loads, and loaded content does not push the focused control away.
Touch: the page stays scrollable while one part loads; pull to refresh shows its own indicator.
Submit and cancel: the control that started the work is locked against a second press. Cancel stops the work and says what state things are in. Under about 1 second show nothing new; from 1 to 10 seconds a spinner or skeleton; past 10 seconds a bar with progress and Cancel. A skeleton keeps the layout from jumping when content arrives.
**Accessibility:** A bar is role progressbar with aria-valuenow, aria-valuemin and aria-valuemax, or no value when the length is unknown, plus a name ("Uploading report"). A loading region carries aria-busy. Done and failed are announced with role status or alert. Role meter is for a measurement such as storage used, not for progress.
**Common mistakes:**
- A blank screen for 4 seconds with no sign that anything is happening.
- A full-screen spinner for a small part of the page, so nothing else can be used.
- A bar that fills to 90% in 2 seconds and then sits there.
- A spinner that spins forever after the request failed.
- A count that reads 0 while loading, then jumps to the real number.
- No Cancel on a 2-minute export.
**Sources:** [component.gallery: Progress bar](https://component.gallery/components/progress-bar/) · [component.gallery: Spinner](https://component.gallery/components/spinner/) · [component.gallery: Skeleton](https://component.gallery/components/skeleton/) · [Material Design 3: Progress indicators](https://m3.material.io/components/progress-indicators/overview) · [Apple HIG: Progress indicators](https://developer.apple.com/design/human-interface-guidelines/progress-indicators) · [WAI-ARIA APG: Meter](https://www.w3.org/WAI/ARIA/apg/patterns/meter/) · [Carbon: Loading](https://carbondesignsystem.com/patterns/loading-pattern/)

### Empty state

**Anatomy:** Required: a line that says what will show here ("Invoices you send will appear here"); one action that fills it ("Create invoice"), as the main button; placement where the content would be, in the same frame (the table's header or the list's title stays).
Optional: a small picture, one sentence of help or a link to an example, a sample item labeled as a sample, an import option.
**States:** First use: nothing has been made yet, so it explains the feature and offers the first action. No results: a search or filter matched nothing, so it repeats the search words and offers "Clear filters". Cleared: the user finished or removed everything ("All caught up"), so it confirms and needs no main action. No access or error is not an empty state: it says why and how to get in.
**Behavior:** Keyboard: the action is a normal button in Tab order, and the first control in the empty area.
Touch: the message and the button fit on a 390 wide screen without scrolling.
Result: the action starts the exact task that fills this space, and after it the new item shows here. "Clear filters" brings back the full list at once. The empty state is not shown while data is still loading: loading comes first.
**Accessibility:** Plain content: a heading or a paragraph, and a button. A picture is decoration and is hidden from screen readers. When a search empties the list, the "no results" text is announced with role status. No keyboard pattern.
**Common mistakes:**
- A blank area, or a table with headers and no rows, and no word on why.
- "No data" with no action.
- The first-use message shown when a filter is hiding 200 items.
- The empty message flashes for a second before the data loads.
- A big illustration that pushes the one useful button under the fold.
**Sources:** [component.gallery: Empty state](https://component.gallery/components/empty-state/) · [Carbon: Empty states](https://carbondesignsystem.com/patterns/empty-states-pattern/)

### Error state

**Anatomy:** Required: what went wrong, in plain words and without codes ("We could not save your changes because you are offline"); how to fix it or try again (a Try again button, or the exact change needed); the user's work kept: typed text, picked files and the place in the flow; the message next to the thing that failed.
Optional: an error code in small text for support, a link to help, a summary at the top that lists every field error with links to the fields.
**States:** Field error: a red border, an icon and a message under the field that names the fix ("Enter a date after today"); it clears when the value is fixed. Page error: the page or a section could not load; it says so in the content area with Try again, and the navigation still works. Offline: a steady notice that the connection is gone, what still works and that work will be sent when it returns. Not found and no access: say which, and offer a way back.
**Behavior:** Keyboard: after a failed submit, focus moves to the error summary or to the first field with an error. Try again is a button in Tab order.
Touch: the message is visible without scrolling from where the user pressed, and the page scrolls to the first error.
Submit and cancel: Try again repeats the same action with the same input. Nothing typed is cleared. An error shows within 1 second of the failure, not after a long silent wait. The same error does not show in a toast, a banner and under the field at once.
**Accessibility:** A field error is tied to its field with aria-describedby and the field has aria-invalid. An error that appears without a page load is announced with role alert. Color is never the only sign: there is an icon or the word "Error". Keyboard pattern: alert, with focus moved to the summary after a submit.
**Common mistakes:**
- "Error 500" or "Something went wrong" with no cause and no next step.
- The form is cleared after a failed submit.
- An error at the top of a long form, with nothing marked on the field itself.
- A message that blames the user ("Invalid input") and does not say what is valid.
- A failed load shown as an empty state ("No orders yet").
- A raw technical message ("TypeError: undefined is not an object") in view.
**Sources:** [GOV.UK: Error message](https://design-system.service.gov.uk/components/error-message/) · [GOV.UK: Error summary](https://design-system.service.gov.uk/components/error-summary/) · [GOV.UK: Recover from validation errors](https://design-system.service.gov.uk/patterns/validation/) · [GOV.UK: Problem with the service pages](https://design-system.service.gov.uk/patterns/problem-with-the-service-pages/) · [WAI-ARIA APG: Alert](https://www.w3.org/WAI/ARIA/apg/patterns/alert/) · [Carbon: Forms](https://carbondesignsystem.com/patterns/forms-pattern/)

## Content

### Card

**Anatomy:** Required: one subject per card (one order, one project, one article); a title; one main action, or the whole card as the link to its detail; one style across the app for cards that do the same job (same radius, border or shadow, and padding); an edge that shows at 3:1, or a fill or shadow that sets it apart.
Optional: a picture, 1 or 2 facts that decide the next action, 1 or 2 status pills, a menu for rare actions, a footer pinned to the bottom.
**States:** Default: at rest, with the title as the strongest text. Hover, when it can be clicked: the shadow lifts or the border darkens and the pointer becomes a hand. Focus: a ring around the whole card or its title link. Selected: a border and a check mark, not a tint alone. Loading: a skeleton with the card's shape and size. Disabled or archived: faded, with the reason in words.
**Behavior:** Keyboard: one Tab stop for the card's link, then one for each control inside. Enter opens the card.
Touch: the whole card is the target when it opens something; buttons inside it are still 44px and do not also open the card.
Result: clicking a card opens that item's detail. Text inside it can still be selected. In a grid, cards share one height per row, and the shared parts (price, date, button) sit on the same line from card to card.
**Accessibility:** A card is a list item or an `<article>` with a heading. The link is on the title and stretched over the card, so the name is the title and not the whole card's text. Controls inside keep their own names ("Delete order 1042"). No special keyboard pattern.
**Common mistakes:**
- Cards in 3 styles that do the same job.
- 8 facts, 5 pills and 3 buttons on one card, so nothing stands out.
- A card that looks clickable and is not, or the reverse.
- Cards inside cards inside cards.
- The only action at the bottom of a tall card, under a long description.
- Dates and buttons at different heights from card to card.
**Sources:** [component.gallery: Card](https://component.gallery/components/card/) · [Material Design 3: Cards](https://m3.material.io/components/cards/overview) · [Carbon: Tile](https://carbondesignsystem.com/components/tile/usage/) · [GOV.UK: Summary list and summary cards](https://design-system.service.gov.uk/components/summary-list/)

### List

**Anatomy:** Required: rows that line up and share one height rule (all one line, or all two); a title in each row, the one thing people scan for; a clear order (newest first, by name, by status), and a way to change it in a long list (sort, filter or search); an empty state.
Optional: a leading icon, picture or avatar, 1 or 2 facts, a trailing action or arrow, dividers, group headings, checkboxes for bulk actions.
**States:** Default: rows readable and evenly spaced. Row hover: a tint across the whole row when the row can be clicked. Row focus: a ring on the row or its link. Row selected: a check mark or a filled box plus a tint, and a count of selected rows above the list. Empty: the empty state in place of the rows. Loading: skeleton rows of the real height, and "Load more" or the next page for long lists.
**Behavior:** Keyboard: Tab moves through the rows' links and controls. In a list where rows are picked, not opened, arrows move between rows and Space selects.
Touch: rows are at least 44px tall. A swipe action also has a visible way to do the same thing.
Result: clicking a row opens it, and Back returns to the same scroll position. Bulk actions show only once something is selected and say how many they affect. Items that need the user come first.
**Accessibility:** A `<ul>` or `<ol>` with `<li>` items (role list and listitem), so the number of items is announced. A pick-one or pick-many list is role listbox with role option. A stream that loads more as the user reads is role feed with role article items. Keyboard pattern: listbox or feed when those roles are used.
**Common mistakes:**
- Rows of different heights because one title wraps and another is cut.
- No visible order: the user cannot tell why the first item is first.
- 200 rows with no search, filter or sort.
- A row's action shows only on hover, so it does not exist on touch.
- Paused and archived items above the ones that need action.
**Sources:** [component.gallery: List](https://component.gallery/components/list/) · [Material Design 3: Lists](https://m3.material.io/components/lists/overview) · [Apple HIG: Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables) · [WAI-ARIA APG: Listbox](https://www.w3.org/WAI/ARIA/apg/patterns/listbox/) · [WAI-ARIA APG: Feed](https://www.w3.org/WAI/ARIA/apg/patterns/feed/) · [Carbon: List](https://carbondesignsystem.com/components/list/usage/)

### Table

**Anatomy:** Required: a header for every column, in the user's words; text lined up on the left and numbers lined up on the right, with the same number of decimals and the unit in the header; a first column that names the row; a phone version: stacked rows, or a sideways scroll the user can see (a cut-off column or a shadow at the edge).
Optional: sortable headers with an arrow, a sticky header, a search and filters above, row selection with bulk actions, a totals row, pagination, a column chooser.
**States:** Default: rows at an even height with enough space to tell them apart (dividers or stripes). Row hover: a tint across the row. Sorted: one header shows an up or down arrow and the rows are in that order. Row selected: a ticked box and a tint, with a count above. Empty: the header stays and a message fills the body. Loading: skeleton rows under the real header. Error: a message in the body with Try again.
**Behavior:** Keyboard: Tab moves through links, buttons and sortable headers; Enter or Space on a header sorts, and again reverses. In an editable grid, arrows move between cells, Enter edits a cell and Escape cancels the edit.
Touch: row actions are 44px targets; the table scrolls sideways inside its own box, not with the whole page.
Result: sorting, filtering and paging keep the user's selection or clear it with a word of notice. The sorted column and filters are still set on return. Each row carries the action that belongs to it.
**Accessibility:** A real `<table>` with `<th>` headers that have a scope, and a caption or label. A sorted header has aria-sort and its control is a button inside the header. A read-only table is role table and needs no arrow keys. Role grid is only for tables whose cells are moved through with arrows and edited. Keyboard pattern: table, or grid.
**Common mistakes:**
- A column with no header, or icons for headers.
- Numbers lined up on the left, so 1,200 and 90 cannot be compared at a glance.
- A table of 9 columns on phone with no sign that it scrolls.
- A sortable column with no arrow to show which way it is sorted.
- Text cut off with "..." and no way to read the rest.
- Rows built from `<div>` elements, so a screen reader hears no rows or columns.
**Sources:** [component.gallery: Table](https://component.gallery/components/table/) · [WAI-ARIA APG: Table](https://www.w3.org/WAI/ARIA/apg/patterns/table/) · [WAI-ARIA APG: Grid](https://www.w3.org/WAI/ARIA/apg/patterns/grid/) · [GOV.UK: Table](https://design-system.service.gov.uk/components/table/) · [Carbon: Data table](https://carbondesignsystem.com/components/data-table/usage/) · [Apple HIG: Lists and tables](https://developer.apple.com/design/human-interface-guidelines/lists-and-tables)

### Badge and pill

**Anatomy:** Required: 1 or 2 words, or a number ("Draft", "Needs review", "3"); a meaning that does not rest on color alone: the word says it, or an icon does; text at 4.5:1 on the pill's own fill; one color for one meaning across the whole app.
Optional: a leading dot or icon, a remove X on a filter chip or a tag, a "99+" cap for counts, a tooltip for a short code.
**States:** Default: a static label that cannot be clicked and does not look like a button. Selected, for a filter chip: a fill plus a check mark. Removable: an X with its own target and name. Hover and focus: only on chips that can be clicked. Count of zero: the badge is hidden, not shown as "0".
**Behavior:** Keyboard: a static badge is not a Tab stop. A filter chip is a toggle button: Space or Enter turns it on and off. On a removable tag the X is a button, and after removal focus moves to the next tag.
Touch: a chip that can be tapped is 44px tall or has that much space; the remove X is not packed against the label.
Result: a filter chip filters at once and shows what is on. Removing a tag is undone easily or asked first when it loses data. A count means "this many need you" and matches what the user finds behind it.
**Accessibility:** A static badge is plain text and is read with the thing it labels ("Invoice 1042, Overdue"). A count on an icon is part of the button's name ("Inbox, 3 unread"). A filter chip is a button with aria-pressed. A remove X has a name ("Remove tag Urgent"). No special keyboard pattern.
**Common mistakes:**
- A sentence or a call to action inside a pill.
- "Confirmed" in green on one screen and in blue on another.
- Status shown only by a colored dot, with no word.
- 6 pills on one row, so none of them reads as a label.
- A pill that looks like a button and does nothing, or one that looks static and filters the list.
- White text on a light yellow pill, well under 4.5:1.
**Sources:** [component.gallery: Badge](https://component.gallery/components/badge/) · [Material Design 3: Badges](https://m3.material.io/components/badges/overview) · [Material Design 3: Chips](https://m3.material.io/components/chips/overview) · [GOV.UK: Tag](https://design-system.service.gov.uk/components/tag/) · [Carbon: Tag](https://carbondesignsystem.com/components/tag/usage/)

### Avatar

**Anatomy:** Required: a round or rounded picture of a person, a team or a workspace, in a size from one small set (for example 24, 32, 40, 64); a fallback when there is no picture: initials or a generic icon, on a background that keeps the initials at 4.5:1; a name next to it or on hover and focus.
Optional: a status dot with a label ("Online"), a ring for the current user, a stack with "+3" for the rest, a badge for a role.
**States:** Image: the picture fills the shape and is not stretched. Fallback: 1 or 2 initials, or an icon, the same for the same person everywhere. Loading: a neutral circle of the final size, so the layout does not jump. Hover and focus, when it can be clicked: a ring, and the name shows. Broken picture: it falls back to initials, never a broken-image icon.
**Behavior:** Keyboard: an avatar that opens a profile or the account menu is a Tab stop and answers to Enter (and Space when it is a button). A decorative one is skipped.
Touch: one that can be clicked has a 44px target even when it is drawn at 24 or 32px.
Result: clicking it opens that person's profile, or the account menu when it is the user's own. In a stack, "+3" opens the full list of names. The same person has the same picture and color everywhere.
**Accessibility:** When the name is printed next to it, the picture is decoration with an empty alt. When it stands alone, its alt text or accessible name is the person's name. One that can be clicked is a button or a link named by what it opens ("Account menu for Sam Lee"). A status dot has a text equivalent. No special keyboard pattern.
**Common mistakes:**
- A broken-image icon, or an empty circle, when the picture fails to load.
- An avatar with no name anywhere, in a list of people the user has to tell apart.
- Initials in white on pale yellow, far under 4.5:1.
- Fallback colors that change on every reload, so people cannot be recognized by color.
- A 24px avatar as the only way to open the account menu on phone.
**Sources:** [component.gallery: Avatar](https://component.gallery/components/avatar/) · [Material Design 3: Lists (leading avatar)](https://m3.material.io/components/lists/overview) · [WAI-ARIA APG: Names and descriptions](https://www.w3.org/WAI/ARIA/apg/practices/names-and-descriptions/)

## Date and file

### Date and time picker

**Anatomy:** Required: a label that says which date ("Check-in date"); a field where typing is allowed as well as picking; the format shown as helper text or in the field ("DD/MM/YYYY", "for example 27 3 2026"); a calendar or time list opened by a button in the field; one kind across the app: all native or all custom.
Optional: today marked, month and year jumps, quick picks ("Tomorrow", "Next week"), dates that cannot be picked shown faded, a range with start and end, the time zone named.
**States:** Default: empty, or holding a date in the stated format. Focus: border change. Open: the calendar sits against the field and inside the screen. Day hover and day focus: a highlight. Selected: the picked day filled; in a range, both ends filled and the days between tinted. Today: outlined, different from selected. Disabled: the field is faded, and days that cannot be picked are faded and cannot be chosen. Error: a message that names the fix ("Check-out must be after check-in").
**Behavior:** Keyboard: typing a date works without opening the calendar. In the calendar, arrows move by day and week, Home and End go to the start and end of the week, Page Up and Page Down change the month, Enter or Space picks, and Escape closes without a change.
Touch: the phone's own date picker is used, or days are at least 44px targets. Three simple fields (day, month, year) beat a calendar for a known date such as a birthday.
Submit and cancel: picking a day fills the field, closes the calendar and returns focus to the field. Typed dates are accepted in the common forms and shown back in the stated format. A click outside closes it with no change. Dates in the past or outside the range are blocked up front, not refused at submit.
**Accessibility:** The field has a label and its format tied with aria-describedby. The calendar button has a name ("Choose date"). The calendar is a dialog holding a grid whose day buttons have full names ("Friday 27 March 2026") and aria-selected. The month heading is announced when it changes. Keyboard pattern: date picker dialog.
**Common mistakes:**
- A date of birth that takes 40 clicks back through a calendar, with typing blocked.
- No format shown, so 03/04 can be March or April.
- A custom calendar on one form and the browser's own on another.
- A booking calendar that lets the user pick yesterday.
- The calendar opens under the phone keyboard or off the bottom of the screen.
- A time picked with no time zone, in an app used across zones.
**Sources:** [component.gallery: Datepicker](https://component.gallery/components/datepicker/) · [component.gallery: Date input](https://component.gallery/components/date-input/) · [Material Design 3: Date pickers](https://m3.material.io/components/date-pickers/overview) · [Material Design 3: Time pickers](https://m3.material.io/components/time-pickers/overview) · [Apple HIG: Pickers](https://developer.apple.com/design/human-interface-guidelines/pickers) · [WAI-ARIA APG: Date picker dialog](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/examples/datepicker-dialog/) · [GOV.UK: Date input](https://design-system.service.gov.uk/components/date-input/) · [Carbon: Date picker](https://carbondesignsystem.com/components/date-picker/usage/)

### File upload

**Anatomy:** Required: a button that opens the file chooser ("Choose file"); what files it takes: the types and the largest size, shown before picking ("PDF or JPG, up to 10 MB"); progress while it uploads; the file named after upload, with a way to remove it; a message when a file is refused that names the file and the reason.
Optional: a drop zone with a dashed edge, a preview for pictures, several files with a count, a retry per file, a camera option on phone.
**States:** Default: the button and the rules are visible. Drag over: the drop zone changes its border and fill and says "Drop to upload". Uploading: a bar or a percentage per file, with a cancel control. Done: the file name, its size and a remove control; a picture shows a preview. Error: the file is listed with the reason ("report.mov is 48 MB. The limit is 10 MB.") and can be retried or removed. Disabled: faded, with the reason.
**Behavior:** Keyboard: Tab reaches the button; Enter or Space opens the file chooser. Remove, cancel and retry are buttons. Everything the drop zone does can be done without dragging.
Touch: the button is a 44px target and opens the phone's own chooser (files, photos, camera).
Submit and cancel: the upload starts on pick or on a clear Upload button, never silently on a later submit. The form's main button waits, or says the upload is still running. Cancel stops one file and keeps the others. A refused file does not clear the files already added. Removing asks first only when the file was already saved.
**Accessibility:** A real `<input type="file">` with a label, or a button that triggers one and is named by its label. The rules are tied with aria-describedby. Progress is role progressbar with the file's name. Done and refused are announced with role status or alert. The drop zone is an extra, never the only way. Keyboard pattern: button.
**Common mistakes:**
- The size limit shows only after a 2-minute upload fails.
- No progress: the page looks frozen while a large file uploads.
- After the upload, nothing shows which file was sent.
- A drop zone with no button, so keyboard and phone users cannot upload.
- One bad file out of 5 fails them all, with a message that does not say which.
- No way to remove or replace a wrong file without reloading the page.
**Sources:** [component.gallery: File upload](https://component.gallery/components/file-upload/) · [GOV.UK: File upload](https://design-system.service.gov.uk/components/file-upload/) · [Carbon: File uploader](https://carbondesignsystem.com/components/file-uploader/usage/) · [WAI-ARIA APG: Button](https://www.w3.org/WAI/ARIA/apg/patterns/button/)

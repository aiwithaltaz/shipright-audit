# UI rules

Follow these every time you build or change a screen. Reuse the app's existing components and values first. If a rule clashes with a decision the owner made on purpose, keep the decision and say so.

## Spacing and layout

1. Use one spacing scale: 4, 8, 12, 16, 24, 32, 48. No other values.
2. Every page uses the same page frame: same left edge, same top edge, same width, same padding. The title starts at the same spot on every page and tab. Switching tabs must not move the content sideways or down.
3. Padding inside a box is even: the same left and right, the same top and bottom.
4. Things that belong together sit closer than things that don't. Gaps between items of one kind are all the same.
5. One main thing per screen. The most important content comes first and biggest. The rest is smaller, lower, or behind a click.
6. One main button per screen or dialog. In a list, each row may have one small action of its own.
7. Cards in one row fill the row, have the same height, and keep their buttons at the bottom. No big empty hole in a card.
8. On a wide screen the content stops at a largest width. It doesn't stretch across the whole monitor.
9. The page name shows once: in the top bar or on the page, not both.
10. A bar or chat box that stays on the screen never covers the content behind it. The list ends above it.

## Buttons and dropdowns

11. A button is: padding, label, icon before or after, and a fixed gap of 6 to 8px between them. The icon never touches the edge.
12. Button text sits in the exact middle, not a bit low. Use `line-height: 1`, and `text-box: trim-both cap alphabetic` where the browser supports it.
13. The arrow of a dropdown sits inside the padding, 12px or more from the right edge. Never use the browser's default arrow on a styled dropdown.
14. On desktop, the open list matches the design system: same font, corner, border, shadow, hover and selected look. It works with the keyboard and closes with Escape. On phones, the phone's own picker is fine.
15. A menu opens next to its button and lines up with it. It opens upward when there is no room below. It is never cut off, and it sits above every bar.
16. Buttons and inputs that stand in one row have the same height.
17. Every control has a normal, hover, pressed, disabled and loading look.
18. A row, card or toolbar shows 1 or 2 actions, 3 at most on a wide screen. Keep the ones people use most for that job, and put the rest in a "more" menu (⋯). The ⋯ is always visible, not only on hover, and nothing people need every time is hidden in it.
19. Buttons show their priority by color. Main action: filled with the main color. Second action: white with a border. Small actions: text or icon only. Delete is red and last in the ⋯ menu, with a line above it. Two filled buttons never stand side by side. In a list, the row's button may take a soft color that says how urgent it is, like amber for "Remind".

## Sizes

20. Every component has a smallest and a largest width, so it never gets squeezed or stretched. Good starting points: button with text 88 to 320px, input 200 to 480px, card 240 to 640px, dialog 320 to 560px. A menu is at least as wide as its button. A dialog is as tall as its content. When that is too much, the middle scrolls and the title and buttons stay in view. On a phone, all of them may fill the row, and never go past the screen.
21. A button label stays on one line. When the row is too small, stack the buttons at full width, use a shorter label, or show only the icon with a name for screen readers. Never let the text pile up in 2 or 3 lines.
22. Buttons come in 3 sizes: small 32px, medium 40px, large 48px high, each with its own padding and text size. Small is for tables and toolbars, medium for most places, large for the main action on a phone. On a phone, the area you can tap is at least 44px.

## Corners

23. No sharp corners on buttons, inputs, checkboxes, menus, cards or dialogs, unless the brand is sharp on purpose.
24. Use 3 corner sizes: small for checkboxes and tags, medium for buttons and inputs, large for cards and dialogs. Not one size for everything.
25. A box inside a rounded box has a smaller corner: outer corner minus the padding.

## Borders and dividers

26. Two lines never sit next to each other. If a section has a bottom border, the next one has no top border.
27. In a list or accordion, each item has a top line and only the last one also has a bottom line. If items have a gap between them, give each a full box or no lines at all.
28. Try space first, then a light background, then a line. Don't put a card inside a card.

## Scrolling

29. A scrollbar never pushes the content. Use a thin handle that floats over the content and shows on hover or scroll. Where the browser can't do that, keep its space reserved (`scrollbar-gutter: stable`) so nothing jumps.
30. Only one area scrolls at a time. No scrollbar inside a scrollbar.
31. When a dialog opens, the page behind it must not shift.

## Focus and active

32. A mouse click on a button, tab, dropdown or card never draws a focus ring. Show the ring only for the keyboard (`:focus-visible`).
33. A text box that was clicked shows a calm active look, like a darker border. No glow and no thick ring.
34. Never remove the keyboard focus ring completely.

## Words

35. No description under a heading that already explains itself. Add text only when people would get stuck without it.
36. No small label above every heading, and no subtitle on every card.
37. Buttons say what happens: "Save changes", not "Submit".
38. No hype words, no invented numbers, reviews or logos, no fake "Live" dots.
39. No notes meant for the developer on the screen.

## Navigation

40. Settings opens in one of three ways: a dialog, its own full page with a Back button and without the app's side menu, or a normal page in the side menu without a Back button. Never the side menu and a Back button together.
41. The current page is clearly marked in the menu.
42. Back and reload keep the user's place: same tab, same filter, same item.

## Color, type and icons

43. Every layer can be told apart: page, then card, then a soft grey area inside the card, then a white button with a thin border, then the main button in the main color. Dark mode has the same steps.
44. A color means one thing everywhere: green is good, amber needs action, red is blocked, blue is info. A warning is never green.
45. The selected tab, switch and menu item use one style in the whole app, and it is clear at a glance.
46. One main color, used for the main action and the selected item. No purple-to-blue gradients, no gradient text, no glow.
47. Two font weights in most places, and a clear size scale. The same kind of text always has the same size.
48. Body text has a contrast of 4.5:1 or more. No light grey on white.
49. One icon set, one line weight, one size per place. No emoji as icons.
50. No thick colored line on one side of a card.
51. Don't swap one default look for another. Cream paper with a big serif headline is a default now too.

## Motion

52. Movement shows where something came from and where it went. Menus grow from their button, drawers slide from their edge, dialogs fade in and grow a little.
53. Use one curve, `cubic-bezier(.32,.72,0,1)`: 150ms for hover and press, 220ms for menus, 320ms for dialogs and drawers. A sliding highlight or a box that changes size may take up to 550ms, as long as the click works at once. Leaving is faster than arriving.
54. The selected highlight slides to the next tab, and the box changes size with it as one piece.
55. In a chat, the sent message moves from the text box up into its bubble, and the box shrinks back smoothly.
56. No bounce on every card, no fade-in on every section, no endless pulsing.
57. Respect the "reduce motion" setting.

## States

58. Every list and page has a loading, empty and error look. The loading look has the same shape as the content, so nothing jumps.
59. Test with long names, no data and a lot of data, at 390, 1280 and 1920 wide.

## Input fields

60. Every field fits what goes in it, so a phone opens the right keyboard. Phone number: `type="tel"`. Email: `type="email"`. Web address: `type="url"`. Money: `inputmode="decimal"`. Codes, PIN, card number and US ZIP: `inputmode="numeric"`. A date gets a date picker. Never `type="number"` for a phone number, code, card or ZIP: it adds up and down arrows and drops a zero at the front. Add `autocomplete` when people fill in their own details.
61. A field formats while people type: a phone number becomes (555) 010-1234, a card number gets groups of 4, money gets commas. Follow the country's own format, and accept a number that starts with +. Pasting, deleting and typing in the middle keep working, and the cursor stays in place. Save the plain value. Never show an error for spaces, dashes or brackets: clean them up.
62. A password is hidden while people type, with an eye icon inside the field, on the right, to show it and hide it again. The icon is a real button with a name ("Show password"), and it keeps the typed text and the cursor. Pasting and password managers work.
63. Creating an account or changing a password has a second field, "Confirm password". The rules show before typing, like "12 characters or more", and each one gets a check mark the moment it is met. Under the second field it says "Passwords match" or "Passwords don't match yet" while people type. No red before they have had a chance to finish: wait until they leave the field, or until both are the same length. Say what is missing in words, not only in color.

## One design system

64. Design system first, screens second. Before the first screen, write down the colors, text sizes, spacing, corners, shadows and motion in one file. Then make the shared parts with all their states: button, input, dropdown, tabs, card, dialog, menu, message. Only then build screens, and only from these. In an app that exists already, list what is there first, and keep one version of each part.
65. No one-off styles on a screen. When a screen needs something new, add it to the shared part once, so every screen gets it. No color or size typed straight into a screen.

## Actions people can't take back

66. An action that can't be undone always has a second step: delete, remove someone's access, publish, pay, send to many people. The dialog names the thing and what is lost: "Delete 'Summer menu'? Its 12 dishes go too." Its button says what happens ("Delete menu", not "OK" or "Yes"), and Cancel is the safe choice that Enter picks. For very big ones, like a whole account, people type the name first. When an action can be undone, don't ask: do it at once and show Undo. People stop reading a question they see all day.

## Forms, questions and prices

67. A form with several steps or more than about 8 fields gets its own page with its own address, not a dialog. A dialog is for one quick thing. What people typed is still there after a reload or a wrong click, and leaving asks first.
68. In a list of questions and answers, opening one closes the one before. The question people clicked stays where it is on the screen, and nothing jumps.
69. When a choice changes the price, the new price shows right there, before people send anything: pick a pickup address, and see "12 miles, about $18". Say when it is an estimate.
70. The answers people can pick from cover the real cases, not only the easy one. Not one tick for "House-trained", but "Yes", "Mostly" and "Not yet", and say what each answer means for them. When none fits, there is room to write.

## Before you say it's done

Open each changed screen at 390, 1280 and 1920 wide, with real data, and check:
- Switch between all tabs: does anything move that shouldn't?
- Click every dropdown: does the arrow have space, does the list match the design, and is anything cut off?
- Click with the mouse: is there a ring that should only be for the keyboard?
- Look at every row of buttons: can you tell in a second which one is the main one?
- Look for double lines, sharp corners and text nobody needs.
- Go down to 320 wide: does any button text break into two lines, or anything get squeezed?
- Open a long list: did the scrollbar push the content?
- Is every button, field and card the shared part, with no one-off copy?
- Press each Delete with sample data: does it ask first, or offer Undo?
- Fill in half of every long form and reload: is everything still there?
- Type in every field: does a phone show the right keyboard, and does a phone number format itself, and can a password be shown and hidden?

Fix what you find, then list what you changed.

#!/usr/bin/env node
// Open every safe control on each page, the way a curious first-time user would, and record what happens.
// Audits miss what they never open: a dialog behind an icon, a button that does nothing, a feature that
// throws an error the moment you touch it. This finds them.
// Usage: node <skill>/scripts/explore.mjs <index.html|url> --audit <audit> [--use] [--routes "#/,/settings"]
//        [--widths 1280,390] [--max 200] [--allow "Bookmark,Handoff"]
//        (older form, still works: [--crawl crawl.json] [--profile dir] [--session session.json] [--out dir])
// --audit: this audit's folder. It reads the sign-in from <audit>/signin.json and the screens from
// <audit>/screens/crawl.json, and writes to <audit>/explore.
// --widths: both 1280 and 390 run by default. At the first width every control is explored. At the next
// widths it explores the controls that only exist there (a phone menu button, a bottom bar) and opens
// again whatever opened a dialog, menu or panel, so each one is also seen and screenshotted on phone.
// Text that is cut off inside an opened dialog, menu or panel is reported as a lead.
// It also checks motion, at the first width:
//   - Layout shift on open: a menu or dialog should open over the page. If the page behind it jumps
//     (layout shift over 0.1), that is a lead.
//   - Reduced motion: once per page it switches the browser to "reduce motion", loads the page again
//     and opens one menu. Anything that still slides, zooms or spins without need is a lead.
//   - Motion quality (new in 0.11): for each control that opens a dialog, a drawer, a panel, a menu or
//     a tab, it records how the thing appears and how it goes away on Escape: how long the transition
//     runs, its easing and the properties it animates, plus any long task while it runs. It adds no
//     click: it watches the clicks and the Escape this script already makes, for at most 450ms each.
//     What it saw is the "motion" list in explore.json and the "## Motion" table in explore.md.
//     - "motion-abrupt": a dialog, a drawer or a side or bottom panel shows and hides with no
//       transition at all. Menus, popovers, tooltips and tabs may pop in: they are never reported.
//     - "motion-slow": not for being long. Only when the transition of what opened takes over 700ms
//       (delay included) as the answer to a click or to Escape, or when it blocks the next action:
//       450ms after the click it still runs and no control in it takes a click, or 450ms after Escape
//       the page behind is still covered. Loaders, spinners and loops do not count.
//     - "motion-linear": something moves 16px or more from one place to another at one constant speed
//       for 120ms or longer. A fade at constant speed is fine, and so is a loop (a shimmer, a spinner,
//       anything that repeats).
//     - "motion-jank": the app's own script blocks the page for over 50ms while the animation runs.
//       Only Chromium reports this, and only the time the app's script ran counts, so a slow machine
//       does not make a lead.
//     - "motion-layout": width, height, top, left or another layout property is animated, and it
//       pushes other content around: content outside the box is squeezed or shoved sideways by more
//       than 4px. A box that resizes as one piece is fine. So is the content after it moving down or
//       up as it grows or shrinks (an accordion), and a drawer that slides over the page.
//     - "motion-inconsistent" (one per run): motion with no system. More than 2 different easing
//       curves move things, or the same kind of thing opens (or closes) over 3 or more different
//       durations, or 5 or more different durations are in use for opening (or for closing) and one
//       kind of thing uses more than one.
//     One lead per kind per control. A motion that runs from script, frame by frame, counts as a
//     transition (so no "motion-abrupt") but is not timed or judged. What good motion looks like is
//     in references/motion.md: a guide the reviewer compares the app with, not the only correct style.
// It also checks, without clicking anything:
//   - Markers with no filter: when the items of a list carry a marker control (star, favorite, like,
//     pin, bookmark, save, flag), the same screen should offer a way to see only the marked items: a
//     filter, tab, chip, link or sort option using the same word ("Starred", "Favorites", "Pinned",
//     "Saved", "Flagged"). The menus this script opens count too. If there is none, that is a
//     "marker-no-filter" lead: "You can star items but not see only starred items."
// It also checks that Back goes back (new in 0.9), at every width:
//   - On each page it follows the links to other pages of the app, and on the page it lands on it looks
//     for an in-app back control: a button or link named Back, or an unnamed left-arrow icon button at
//     the top of the page or panel. It clicks it, waits, and compares where it landed with the page it
//     came from. Landing anywhere else is a "back-goes-elsewhere" lead that names the 3 pages: came
//     from, went to, landed on. Each back control is tried from up to 2 different pages, because the
//     bug often shows on one route only. Back is navigation, so this is read-only. A back control
//     with a risky word in its name is never clicked.
// And that sibling tabs do not move things (new in 0.9), at every width:
//   - For each group of tabs (a tablist) or sub-pages of one section (pages that share a parent route
//     and link to each other), it opens each tab and records where the first piece of content starts,
//     and whether a back control, a page title and a top action are there.
//   - "tab-shift": the content start moves by more than 4px between tabs.
//   - "tab-chrome-differs": a back control or a page title shows on some tabs and not on others. When
//     a sidebar or rail is in view the lead says so: a back arrow is not needed next to a sidebar.
// And that options do not vanish after use (new in 0.9). Only with --use (the owner said yes), or when
// the run is not signed in, where nothing is saved to an account:
//   - For a control that shows a short list of options or cycles through them (a theme switcher, a
//     view toggle, a segmented control) it records the options shown, picks each one in turn, and
//     records the options shown after each pick. An option seen before that can no longer be picked
//     is an "option-vanished" lead. Then it puts the control back to its first state, and says so
//     when it could not.
//   - Never picked: options with risky or account-wide words (plans, billing, roles, sharing, a
//     language or a model), anything the owner's limits hold, and, on settings and account screens,
//     anything that is not about the look of the app (theme, density, view).
// And for two controls that do the same job under different names (new in 0.9):
//   - The page check "duplicate-on-screen" only compares names and link targets inside navigations,
//     so it misses two buttons with different names and no link, like a model picker in the message
//     box and another in the top bar. This script knows what each control opens. Two controls on one
//     screen that open the same menu, or menus whose options are over 80% the same, are one
//     "duplicate-on-screen" lead: "Two controls do the same job here: A and B both open ...".
//     Menus on the rows of one list (the same menu on every row) are not duplicates.
// And two checks that stop false alarms (new in 0.9):
//   - Floating labels are labels. A field with no label beside or above it is focused and 1 character
//     is typed, then deleted: if its label (or the text that sat in the box) is still in view above
//     the typed text, the field has a visible label. Only when nothing names the field while typing is
//     it an "unlabeled-field" lead. On a live app it types only into sign-in and search fields,
//     never submits, and judges the other fields without typing. Search boxes and message boxes are
//     not reported: a lone box with a hint is the usual pattern there.
//   - A rail that opens on hover counts as labeled. When hovering an icon-only control makes its text
//     label appear (the rail grows, or the full sidebar opens), no "no-tooltip" lead is reported.
// And that settings stick (new in 0.10). Only with --use (the owner said yes), or when the run is not
// signed in, where nothing is saved to an account. At the first width, once per page:
//   - For each setting on a settings panel or a settings page (a slider, a switch, a dropdown, a radio
//     group or segmented control) it changes the setting, loads the page again, and reads it. A setting
//     that shows its old value again is lost on every reload. All of them on one screen are one
//     "setting-not-kept" lead: "6 of 8 settings reset after a reload: font size, reading line, ...".
//     When none is kept the lead asks the reviewer to check the leaders for presets or saved profiles.
//     Then it puts the setting back and checks it is back. One that could not be put back is a
//     "setting-not-restored" lead.
//   - A settings place is: a page whose URL or title says settings, preferences, options, appearance or
//     display, a panel whose heading or label says so, or what a button with such a name opens (it is
//     clicked again after each reload). A slider, switch or dropdown named for a display preference
//     (font size, line height, reading line, speed, theme, zoom, mirror, width) counts wherever it sits.
//   - Never changed, and listed with the reason: anything with risky or account-wide words (see
//     DANGER, ACCOUNT_NAME, OPTION_RISK), anything the owner's limits hold, a control that sits with a
//     Save, Apply, Update or Submit button (it is meant to reset unless saved, and Save is never
//     pressed), a control on every row of a list, media controls (seek, volume, playback), filters,
//     sort and search controls, and anything disabled. On a plain "Settings" screen only a control
//     named for a display preference is changed: a switch there may do anything. On a panel that is
//     itself about display ("Display settings", "Appearance", "Reading") every control is tried,
//     unless the run is signed in. The others are listed: they need their own yes.
//   - With --use (the owner said yes) every setting on a settings page or panel is tried, whatever its
//     name, up to 40 a page. One that sits with a plain Save button (Save, Apply, Update, Submit,
//     Confirm) is changed, saved with that button, and read after a reload. Then every changed setting
//     is put back, saved again when it has a Save button, and read after one more reload: it counts as
//     back only when that fresh load shows the first value.
//   - Never touched, with or without --use (NEVER_TOUCH in browser.mjs): deleting or closing the
//     account, payment, billing or plan, API keys, tokens, secrets, passwords, the email address,
//     connecting or disconnecting an integration, sharing, roles or permissions, exporting or
//     deleting data. The setting's name, its options, the heading it sits under, the page and its
//     Save button are all read against that list. A setting that shows a cost is held and listed
//     under "Ask the owner" (ask in the chat before skipping it; "cost_ok" in use-limits.json lets it run),
//     and so is one that acts for other people the moment it is on (it publishes, or it sends,
//     replies, posts or invites by itself).
// --profile / --session: stay signed in (see crawl.mjs). The profile is tried first. If the app no longer
// knows us it stops with exit 3 and never explores signed out by accident.
// For each control it records: its name, whether it is icon-only, the tooltip shown on hover, what opened
// (a dialog, menu, panel, new page, file picker, a change on the page, or nothing), console and network
// errors caused by the click, and a screenshot when something opened. Then it puts the page back.
// Safety on live apps (http/https): it only clicks controls that open something (menus, tabs, pop-ups) or
// whose name says so (open, menu, more, settings, filter, model, attach, search...),
// never risky words (delete, send, publish, generate, save, pay, like, pin, regenerate... see DANGER in
// browser.mjs) and never form submit buttons. Everything else is listed as "not clicked" for you to judge.
// A button named create, add or new is clicked only when it shows that it opens something
// (aria-haspopup, aria-expanded, or it is a link to a new page) or the owner allowed it (--allow, or
// "allow_controls" in use-limits.json). Otherwise it is held: "could create an item".
// New in 0.16: on a live site without a sign-in, a button held only because its effect is unknown is
// tried in a throwaway browser window that can read but can't send (see pressGuarded). When it would
// have sent something, it stays held.
// A button that spends money or credits (generate, render, buy, upgrade and the like, or a cost in its
// name) is never clicked here, even one the owner named: walk.mjs reads its cost first.
// --allow names extra controls the owner said yes to. Icon-only controls are always hovered, never
// clicked unless they have a safe name. File pickers and browser dialogs are cancelled.
// Switches (role=switch, checkboxes, aria-pressed buttons) are never flipped, unless you pass --use.
// --use: ONLY after the owner said yes to "use the app like a real user". It flips each switch in the
// menus it opens and on the page, waits for the page to settle, records what changed on screen (new
// chips or panels, text near the message box, the URL) with a screenshot before and after, then flips
// it back and checks it is back. A switch that adds something visible away from itself is a
// "toggle-side-effect" lead. It never flips switches on settings or account pages, or ones with risky
// or account-wide names (notifications, billing, privacy, sharing...), or ones that change one of the user's
// items (a checkbox on every row of a list, a bookmark): those need their own yes.
// The owner's limits: when the owner said "yes, but ...", the audit writes <audit>/use-limits.json (the
// format is in browser.mjs). --use reads it (--limits <file>, or the nearest one above --out) and holds
// every switch whose name matches a held action: it is listed as held, with the owner's words, never flipped.
// Writes explore.json, explore.md and E##-*.png to --out. Exit 0 ran, 2 usage or missing Playwright.
import { linkPattern, openContext, signInFlags, openTarget, pagesToVisit, widthsFlag, viewportFor, analyzeScript, mergeLeads, settle, useLimits, heldBy, holdText, holdFields, markAuditHolds, auditPaths, landedOn, normUrl, uncover, dialogList, dialogNote, notFollowedList, notFollowedNote, parkMouse, DANGER, CHANGES, PAGER, QUESTION, neverTouch, costsIn, SPENDS, costOk } from './browser.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

const args = process.argv.slice(2);
const valueFlags = ['--routes', '--crawl', '--session', '--profile', '--out', '--max', '--allow', '--widths', '--limits', '--audit'];
const target = args.find((a, i) => !a.startsWith('--') && !valueFlags.includes(args[i - 1]));
const flag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
if (!target) { console.error('usage: node <skill>/scripts/explore.mjs <index.html|url> --audit <audit folder> [--use] [--routes ...] [--widths 1280,390] [--max 200] [--allow "Label,Label"] [--crawl crawl.json] [--profile dir] [--session file] [--out dir]'); process.exit(2); }
const paths = auditPaths(args, 'explore');
const outDir = paths.out;
mkdirSync(outDir, { recursive: true });
const { session, profile, landed } = signInFlags(args, 'explore');
const MAX = Number(flag('--max') || 200);
const ownerLimits = useLimits(args, outDir, 'explore');
// Controls the owner said may be clicked: --allow, and "allow_controls" in use-limits.json.
const allow = [...(flag('--allow') || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean), ...(ownerLimits ? ownerLimits.allow_controls : [])];
const widths = widthsFlag(args);
const USE = args.includes('--use');
// What the owner ruled out when they said yes with limits. Only read with --use.
const limits = USE ? ownerLimits : null;
const MAX_FLIPS = 12; // per page
// Picking options (theme, view, segmented controls) needs the owner's yes too, except when the run is
// not signed in: there nothing is saved to an account. Set after the browser opens.
let PICK = USE;
const OPENER = /\b(open|menu|more|options|settings|preferences|filter|sort|view|show|details|info|help|select|choose|picker|model|attach|tools|add|new|create|expand|collapse|sidebar|panel|search|budget|usage|context|account|profile|switch|tab|history|notifications?|microphone|voice|dictat\w*|speech|help)\b/i;
const CONTROLS = 'button, [role=button], [role=tab], summary, [aria-haspopup]:not(a), a[href="#"], a[href^="javascript:"]';
// Layers a control can open. Text checks after a click look only inside these.
const LAYERS = '[role=dialog], [role=alertdialog], [aria-modal=true], dialog[open], [role=menu], [role=listbox], [popover], [data-state=open]';
const TOGGLES = '[role=switch], [role=menuitemcheckbox], [role=checkbox], input[type=checkbox], button[aria-pressed]';
// Switches that change the account, not the screen in front of the user. Never flipped.
const ACCOUNT_PLACE = /settings|preferences|account|billing|profile|admin|security|notification|privacy|team|members|integrations|workspace|organi[sz]ation/i;
const ACCOUNT_NAME = /notif|e-?mail|sms|billing|subscri|renew|two-factor|2fa|privacy|public|private|visib|sync|train|improve|telemetry|analytics|marketing|newsletter|cookie|backup|memory|remember|consent|terms|agree/i;
// Switches that change one of the user's items (a task ticked off, a bookmark), not how the screen works. Never flipped.
const ITEM_ACTION = /bookmark|mute|block|watch|up-?vote|down-?vote|react|complete|\bdone\b|resolve|\bhide\b|snooze|\bread\b|unread|\block\b|select (all|row|item)/i;

// Markers on list items, and whether the screen offers a way to see only the marked ones. No clicking.
const MARKERS = () => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  // A marker and the words a filter for it would use. Star, favorite and like are one family: an app
  // that stars items and has a "Favorites" tab is fine.
  const FAMILIES = [
    { id: 'star', mark: /\b(un)?star(red|s)?\b|\b(un)?favou?rite[sd]?\b|\bfaves?\b|\bheart\b|\b(un)?like[sd]?\b/i, filter: /\bstarred\b|\bstars\b|\bfavou?rite[sd]?\b|\bfaves?\b|\bliked?\b|\blikes\b|\bloved\b/i,
      words: n => /favou?rite|fave/i.test(n) ? ['favorite', 'favorite'] : /like/i.test(n) ? ['like', 'liked'] : /heart/i.test(n) && !/star/i.test(n) ? ['favorite', 'favorite'] : ['star', 'starred'] },
    { id: 'pin', mark: /\b(un)?pin(ned|s)?\b/i, filter: /\bpinned\b|\bpins\b/i, words: () => ['pin', 'pinned'] },
    { id: 'bookmark', mark: /\b(un)?bookmark(ed|s)?\b|\bsave for later\b|\b(read|watch) later\b|^(un)?saved?$/i, filter: /\bbookmark(ed|s)?\b|\bsaved\b|\breading list\b|\b(read|watch) later\b/i, words: n => /bookmark/i.test(n) ? ['bookmark', 'bookmarked'] : ['save', 'saved'] },
    { id: 'flag', mark: /\b(un)?flag(ged|s)?\b/i, filter: /\bflagged\b|\bflags\b/i, words: () => ['flag', 'flagged'] },
  ];
  // What a control says it is: its words, its label for screen readers, or the name of its icon.
  const nameOf = el => {
    const said = (el.getAttribute('aria-label') || el.getAttribute('title') || text(el) || '').trim();
    if (said) return said.slice(0, 40);
    const icon = el.querySelector('svg, i, use, [data-icon]');
    const hint = [el.getAttribute('data-icon'), icon && icon.getAttribute('data-icon'), icon && (icon.getAttribute('class') || ''), icon && (icon.getAttribute('href') || icon.getAttribute('xlink:href') || ''), el.querySelector('use') && (el.querySelector('use').getAttribute('href') || '')].filter(Boolean).join(' ');
    return hint.replace(/[#_.-]+/g, ' ').replace(/\b(icon|icons|lucide|fa|fas|far|bi|ri|mdi|feather|outline|solid|fill|line)\b/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
  };
  const controls = [...document.querySelectorAll('button, [role=button], [role=switch], [role=checkbox], input[type=checkbox]')].filter(el => vis(el) && !(el.type === 'submit' && el.closest('form')) && !el.closest('nav, header, footer, [role=menu], [role=dialog], dialog, [role=toolbar]'));
  const out = [];
  for (const fam of FAMILIES) {
    const marked = controls.map(el => ({ el, name: nameOf(el) })).filter(c => c.name && fam.mark.test(c.name) && !/\b(all|changes|draft|settings|as|and|new|filter|show|only)\b/i.test(c.name));
    if (marked.length < 2) continue;
    // The item each marker sits on: the nearest ancestor with a same-tag sibling that also holds one.
    const holds = el => marked.some(m => el.contains(m.el));
    const items = new Set();
    for (const m of marked) {
      for (let x = m.el.parentElement; x && x !== document.body; x = x.parentElement) {
        if (!x.parentElement) break;
        if ([...x.parentElement.children].some(sib => sib !== x && sib.tagName === x.tagName && holds(sib))) { items.add(x); break; }
      }
    }
    if (items.size < 2) continue;
    const inItem = el => [...items].some(i => i.contains(el));
    const offers = [...document.querySelectorAll('[role=tab], [role=option], option, [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=radio], a, button, [role=button], label, summary, h1, h2, h3, h4, h5, h6, [class*=chip i], [class*=filter i]')]
      .filter(el => !inItem(el) && (el.tagName === 'OPTION' || vis(el)))
      .map(el => (el.getAttribute('aria-label') || text(el) || '').slice(0, 60)).filter(Boolean);
    const offer = offers.find(t => fam.filter.test(t)) || null;
    const [verb, done] = fam.words(marked[0].name);
    const first = [...items][0];
    first.parentElement.dataset.srmark = fam.id;
    out.push({ family: fam.id, verb, done, filter: fam.filter.source, items: items.size, control: marked[0].name, offer });
  }
  return out;
};

// What is open right now: dialogs, menus, pop-overs, the URL and how much text the page shows.
const STATE = () => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 20 && r.height > 20 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const open = [...document.querySelectorAll('[role=dialog], [role=alertdialog], [aria-modal=true], dialog[open], [role=menu], [role=listbox], [role=tooltip], [popover], [data-state=open]')]
    .filter(vis).map(el => (el.getAttribute('role') || el.tagName.toLowerCase()) + ':' + (el.getAttribute('aria-label') || (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40)));
  return { url: location.href.replace(/#$/, ''), open, text: (document.body?.innerText || '').length, words: (document.body?.innerText || '').replace(/\d+/g, '#').replace(/\s+/g, ' ') };
};

// Every control on this screen, for the count in the report: nothing is left out in silence (new in 0.15).
// Runs after the controls were marked (data-sre), and presses nothing. rowKind says which controls are the
// same control on the next row of a list: the same place in a row built the same way, and the same words
// once the row's own words are taken out ("Edit Anna", "Edit Ben").
const CENSUS = ([sel, layers]) => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const clean = t => String(t || '').replace(/\s+/g, ' ').trim();
  const sig = el => el.tagName + '.' + (typeof el.className === 'string' ? el.className : '').split(/\s+/).filter(c => c && !/active|selected|current|open/i.test(c)).sort().join('.');
  const nameOf = el => { const t = clean(el.innerText); const aria = clean(el.getAttribute('aria-label') || el.getAttribute('title')); return ((/[\p{L}\p{N}]/u.test(t) ? t : aria || t) || '').slice(0, 60); };
  const rowKind = (el, name) => {
    if (el.closest('nav, [role=navigation], [role=tablist], [role=menu], [role=toolbar], [role=radiogroup], header, footer')) return null;
    for (let x = el, d = 0; x && x.parentElement && x !== document.body && d < 8; x = x.parentElement, d++) {
      const like = [...x.parentElement.children].filter(k => sig(k) === sig(x) && vis(k));
      if (like.length < 3) continue;
      if (x === el) { const t = clean(el.innerText); return t.length > 24 && el.children.length > 1 ? `row|${sig(x)}` : null; }
      const path = []; for (let y = el; y !== x; y = y.parentElement) path.unshift([...y.parentElement.children].indexOf(y) + y.tagName);
      const row = clean(x.innerText).toLowerCase(), mine = clean(el.innerText).toLowerCase(), rest = new Set(row.replace(mine, ' ').split(/[^\p{L}\p{N}]+/u).filter(Boolean));
      const left = name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w && !rest.has(w) && !/^\d+$/.test(w)).join(' ');
      return `${sig(x)}|${path.join('>')}|${left}`;
    }
    return null;
  };
  const out = [];
  const all = new Set(document.querySelectorAll(sel));
  document.querySelectorAll('a[href], [role=link], input:not([type=hidden]), select, textarea, [contenteditable="true"], [role=textbox], [role=switch], [role=checkbox], [role=radio], [role=slider], [role=combobox], [role=menuitemcheckbox]').forEach(el => all.add(el));
  for (const el of all) {
    const label = el.labels && el.labels[0];
    if ((!vis(el) && !(label && vis(label))) || el.closest(layers)) continue;
    const type = (el.getAttribute('type') || '').toLowerCase(), role = el.getAttribute('role') || '';
    const href = el.tagName === 'A' ? (el.getAttribute('href') || '').trim() : null;
    let kind = 'button';
    if (el.matches('[role=switch], [role=checkbox], [role=menuitemcheckbox], input[type=checkbox], [aria-pressed]')) kind = 'switch';
    else if (el.matches('[role=radio], input[type=radio]')) kind = 'choice';
    else if (el.tagName === 'SELECT') kind = 'dropdown';
    else if (type === 'file' && el.tagName === 'INPUT') kind = 'file field';
    else if (el.matches('[role=slider], input[type=range]')) kind = 'slider';
    else if (el.matches('textarea, [contenteditable="true"], [role=textbox]') || (el.tagName === 'INPUT' && !/^(submit|button|reset|image)$/.test(type))) kind = 'field';
    else if (href !== null && !/^(#|javascript:.*|)$/i.test(href) && role !== 'button' && role !== 'tab') kind = 'link';
    let name = nameOf(el);
    if (!name || /switch|choice|field|slider|dropdown/.test(kind)) name = clean(el.getAttribute('aria-label') || (label && label.innerText) || el.getAttribute('placeholder') || el.getAttribute('name') || (kind === 'button' ? el.value : '') || name).slice(0, 60);
    out.push({ i: el.dataset.sre === undefined ? null : Number(el.dataset.sre), kind, name: name || '(no name)', icon_only: !/[\p{L}\p{N}]/u.test(clean(el.innerText)), href: kind === 'link' ? el.href : null, download: el.hasAttribute('download'), disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true', row: rowKind(el, name) });
  }
  return out;
};
const FOCUS_FIELDS = () => { const was = document.activeElement; document.querySelectorAll('input:not([type=hidden]):not([type=file]), textarea, select').forEach(el => { if (!el.disabled) { el.focus({ preventScroll: true }); el.blur(); } }); if (was && was.focus) was.focus({ preventScroll: true }); };

const site = await openTarget(target, 'explore');
const remote = site.remote;
const ctx = await openContext({ session, profile, name: 'explore', url: landedOn(landed, site.startUrl) || site.startUrl, viewport: viewportFor(widths[0]) });
const page = ctx.page;
if (ctx.mode === 'none') PICK = true;
let errs = [];
page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
page.on('pageerror', e => errs.push(e.message.slice(0, 200)));
page.on('response', r => { if (r.status() >= 400 && !/favicon/.test(r.url())) errs.push(`${r.status()} ${r.request().method()} ${r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 120)}`); });
page.on('requestfailed', r => errs.push(`failed ${r.method()} ${r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 120)}`));
let picker = false;
page.on('filechooser', () => { picker = true; }); // listening stops the real picker from opening
page.on('dialog', d => d.dismiss().catch(() => {}));

const urls = pagesToVisit({ startUrl: site.startUrl, remote, routes: flag('--routes'), crawl: paths.crawl, landed, name: 'explore' });
const local = u => u.replace(/^https?:\/\/127\.0\.0\.1:\d+/, '');
const rows = [], found = [];
let shotN = 0;
// One entry per control (its name, and whether it is icon-only), with what it did at the first width it was seen.
const explored = new Map();
const census = [], rowKinds = new Map(); // every control seen; the first control of each kind of row
const lead = (kind, what, pageUrl, width, shot, extra = {}) => found.push({ kind, what, page: pageUrl, width, shot: shot || null, ...extra });
const toggles = [];
let flipN = 0;

// ---- --use: flip a switch, see what changed, flip it back ------------------------------------
// The switches in scope (inside the open layers, or on the page outside any layer), with their state.
const FIND_TOGGLES = ([sel, layers, inLayer]) => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const state = el => el.getAttribute('aria-checked') ?? el.getAttribute('aria-pressed') ?? (typeof el.checked === 'boolean' ? String(el.checked) : null) ?? (/^(checked|on)$/.test(el.dataset.state || '') ? 'true' : 'false');
  const out = [];
  document.querySelectorAll(sel).forEach((el, i) => {
    el.dataset.srt = String(i);
    const within = el.closest(layers);
    if (!!within !== inLayer || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    // A checkbox may be drawn by its label: accept either as visible.
    const label = el.labels?.[0] || el.closest('label');
    if (!vis(el) && !(label && vis(label))) return;
    const name = (el.getAttribute('aria-label') || text(el) || (label && text(label)) || text(el.closest('li, [role=menuitem], tr, div') || el) || '').slice(0, 60);
    const place = within ? (within.getAttribute('aria-label') || text(within.querySelector('h1, h2, h3, [role=heading]') || { innerText: '' })) : '';
    // A checkbox on each row of a list (tick a task, pick a row) is the user's data, not a setting.
    const row = within ? null : el.closest('li, tr, [role=row], [role=listitem], [role=option]');
    const perItem = !!row && !!row.parentElement && [...row.parentElement.children].filter(r => r.querySelector(sel) || r.matches(sel)).length >= 3;
    // One of a row of buttons where exactly one is pressed (a segmented control): an option, not a
    // switch. Clicking it again does not turn it off. The option check picks and restores those.
    const sibs = el.hasAttribute('aria-pressed') && el.parentElement ? [...el.parentElement.children].filter(vis) : [];
    const option = sibs.length >= 2 && sibs.length <= 6 && sibs.every(k => k.hasAttribute('aria-pressed')) && sibs.filter(k => k.getAttribute('aria-pressed') === 'true').length === 1;
    // A day in a calendar is a choice, not a switch (new in 0.15.2).
    const day = !!el.closest('[role=grid], [role=gridcell], [class*=calendar i], [class*=datepicker i], [class*=date-picker i]') || /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(,? \d{4})?\b|\b\d{1,2} (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(name) && el.hasAttribute('aria-pressed');
    out.push({ i, name: name || '(no name)', state: state(el), place: place.slice(0, 60), clickLabel: !vis(el), perItem, option, day });
  });
  return out;
};
// The switch that was just flipped, found again: the same element when it is still on the page (its
// name may have changed with its state), else the one with the same name. It gets a mark of its own
// for the click that turns it back. (Until 0.9 every flipped switch kept the same mark, so with 2 or
// more switches on one page the click that should turn the second one back hit the first one.)
const TOGGLE_STATE = ([sel, name, index]) => {
  const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const state = el => el.getAttribute('aria-checked') ?? el.getAttribute('aria-pressed') ?? (typeof el.checked === 'boolean' ? String(el.checked) : null) ?? (/^(checked|on)$/.test(el.dataset.state || '') ? 'true' : 'false');
  const all = [...document.querySelectorAll(sel)];
  const el = (index !== null && index !== undefined && all.find(x => x.dataset.srt === String(index)))
    || all.find(x => { const label = x.labels?.[0] || x.closest('label'); return (x.getAttribute('aria-label') || text(x) || (label && text(label)) || text(x.closest('li, [role=menuitem], tr, div') || x) || '').slice(0, 60) === name; });
  document.querySelectorAll('[data-srback]').forEach(x => { delete x.dataset.srback; });
  if (!el) return null;
  el.dataset.srback = '1';
  return { state: state(el), clickLabel: !(el.getBoundingClientRect().width > 0) };
};
// The marks of the switches that are on right now.
const ON_NOW = sel => [...document.querySelectorAll(sel)].filter(el => el.dataset.srt !== undefined && (el.getAttribute('aria-checked') ?? el.getAttribute('aria-pressed') ?? String(el.checked)) === 'true').map(el => Number(el.dataset.srt));
// Every piece of visible text on screen, with where it sits: inside a layer, near the message box, or elsewhere.
const SURFACE = (layers) => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const own = el => [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
  const boxes = [...document.querySelectorAll('textarea, [contenteditable="true"], [role=textbox], input[type=text], input:not([type])')].filter(vis).sort((a, b) => b.getBoundingClientRect().width * b.getBoundingClientRect().height - a.getBoundingClientRect().width * a.getBoundingClientRect().height);
  const box = boxes[0] || null;
  const zone = box ? (box.closest('form') || box.parentElement?.parentElement || box.parentElement) : null;
  const br = box ? box.getBoundingClientRect() : null;
  const near = el => { if (!box) return false; if (zone && zone.contains(el)) return true; const r = el.getBoundingClientRect(); return r.bottom > br.top - 90 && r.top < br.bottom + 90 && r.right > br.left - 20 && r.left < br.right + 20; };
  const out = {};
  for (const el of document.querySelectorAll('body *')) {
    const t = own(el);
    if (!t || t.length > 80 || !vis(el)) continue;
    const key = el.tagName + '|' + t;
    (out[key] ??= { text: t, n: 0, layer: !!el.closest(layers), near: near(el), toggle: !!el.closest('[data-srt]') });
    out[key].n++;
  }
  return { url: location.href, items: out, hasBox: !!box };
};

// How many of the controls marked on this page can be seen right now.
const MARKED = () => [...document.querySelectorAll('[data-sre]')].filter(e => e.getClientRects().length).length;
// Flip every allowed switch in scope. reopen() brings the layer back when flipping closed it.
async function flipToggles({ url, width, routeId, opener, reopen }) {
  const inLayer = !!opener;
  const list = await page.evaluate(FIND_TOGGLES, [TOGGLES, LAYERS, inLayer]).catch(() => []);
  const where = new URL(url).pathname + new URL(url).hash;
  for (const t of list) {
    const row = { page: local(url), width, opener: opener || null, switch: t.name, before: t.state, after: null, final: null, restored: null, flipped: false, added: [], removed: [], url_changed: false, errors: [], shots: {}, skipped: null };
    toggles.push(row);
    const ruledOut = heldBy(limits, t.name);
    if (ruledOut) { row.skipped = holdText(ruledOut); Object.assign(row, holdFields(ruledOut)); }
    else if (t.option) row.skipped = 'one option of a segmented control, not a switch: see Option controls';
    else if (t.day) row.skipped = 'a day in a calendar: a choice, not a switch';
    else if (DANGER.test(t.name)) row.skipped = 'risky word';
    else if (ACCOUNT_NAME.test(t.name)) row.skipped = 'an account-wide setting: needs its own yes';
    else if (t.perItem || ITEM_ACTION.test(t.name)) row.skipped = 'changes one of the user\'s items, not a setting: needs its own yes';
    else if (ACCOUNT_PLACE.test(where) || ACCOUNT_PLACE.test(t.place) || ACCOUNT_PLACE.test(opener || '')) row.skipped = 'on a settings or account screen: needs its own yes';
    else if (neverTouch(t.name)) row.skipped = `never touched: ${neverTouch(t.name)}`;
    else if (costsIn(t.name).length && !costOk(limits, t.name)) { row.skipped = `shows a cost (${costsIn(t.name)[0].text}): stop and ask the owner in the chat before skipping it`; row.ask = askSetting(t.name, costsIn(t.name)[0].text); }
    else if (ACTS_NOW.test(t.name)) row.skipped = 'acts for other people the moment it is on (it publishes, sends or replies): needs its own yes';
    else if (toggles.filter(x => x.flipped && x.page === row.page).length >= MAX_FLIPS) row.skipped = 'page limit reached';
    if (row.skipped) continue;
    const sel = `[data-srt="${t.i}"]`;
    const press = async (s2, viaLabel) => viaLabel
      ? page.evaluate(s3 => { const el = document.querySelector(s3); (el.labels?.[0] || el.closest('label'))?.click(); }, s2).then(() => true).catch(() => false)
      : page.click(s2, { timeout: 3000 }).then(() => true).catch(() => false);
    const id = `T${String(++flipN).padStart(2, '0')}-${routeId}-${t.name.replace(/[^a-z0-9]+/gi, '-').slice(0, 20)}`;
    const before = await page.evaluate(SURFACE, LAYERS).catch(() => null);
    if (!before) { row.skipped = 'could not read the page'; continue; }
    row.shots.before = `${id}-before.png`;
    await page.screenshot({ path: join(outDir, row.shots.before) }).catch(() => { delete row.shots.before; });
    const on = await page.evaluate(ON_NOW, TOGGLES).catch(() => []);
    errs = [];
    if (!(await press(sel, t.clickLabel))) { row.skipped = 'could not click (covered or moved)'; continue; }
    row.flipped = true;
    await settle(page, { timeout: 4000 });
    const after = await page.evaluate(SURFACE, LAYERS).catch(() => before);
    row.errors = [...new Set(errs)].slice(0, 5);
    row.shots.after = `${id}-after.png`;
    await page.screenshot({ path: join(outDir, row.shots.after) }).catch(() => { delete row.shots.after; });
    row.url_changed = after.url !== before.url;
    // What appeared or went away, away from the switch itself and the menu that holds it.
    const outside = (a, b) => Object.entries(a.items).filter(([k, v]) => !v.layer && !v.toggle && (b.items[k]?.n || 0) < v.n).map(([, v]) => ({ text: v.text, near_message_box: v.near }));
    row.added = outside(after, before).slice(0, 8);
    row.removed = outside(before, after).slice(0, 8);
    // Read the switch again. If flipping closed the menu, open the menu again first.
    const read = async (index = t.i) => {
      let st = await page.evaluate(TOGGLE_STATE, [TOGGLES, t.name, index]).catch(() => null);
      if (!st && reopen) { await reopen(); st = await page.evaluate(TOGGLE_STATE, [TOGGLES, t.name, index]).catch(() => null); }
      return st;
    };
    const back = st => !!st && st.state === t.state;
    let now = await read();
    row.after = now ? now.state : 'unknown (the menu closed)';
    row.back_after_reload = false;
    if (now && !back(now)) {
      // Turn it back, and read it again once the page has settled.
      await press('[data-srback="1"]', now.clickLabel);
      await settle(page, { timeout: 4000 });
      now = await read();
      // Still not back: a slow page may not have caught up. Wait once more, then try the click once more.
      if (now && !back(now)) { await settle(page, { timeout: 3000 }); now = await read(); }
      if (now && !back(now)) { await press('[data-srback="1"]', now.clickLabel); await settle(page, { timeout: 4000 }); now = await read(); }
    }
    // Turning it on turned another one off: a choice of one, like a list of tips where one is open. Pressing it
    // again does nothing. The one that was on before goes back on (new in 0.15.2).
    if (now && !back(now)) {
      const off = on.filter(i => i !== t.i), still = await page.evaluate(ON_NOW, TOGGLES).catch(() => off);
      const was = off.find(i => !still.includes(i));
      if (was !== undefined) { row.one_of = true; await press(`[data-srt="${was}"]`, false); await settle(page, { timeout: 3000 }); now = await read(); }
    }
    row.final = now ? now.state : 'unknown';
    row.restored = back(now);
    if (!row.restored) {
      // Last try: some switches only reset when the page loads again. Reload and read.
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
      await settle(page, { timeout: 6000 });
      if (reopen) await reopen();
      await page.evaluate(FIND_TOGGLES, [TOGGLES, LAYERS, inLayer]).catch(() => []);
      const after = await read(null);
      if (back(after)) { row.back_after_reload = true; row.final = after.state; }
      else if (after) row.final = after.state;
    }
    if (!row.restored && !row.back_after_reload) lead('toggle-not-restored', `The switch "${t.name}"${opener ? ` in "${opener}"` : ''} could not be turned back, by clicking it again or by loading the page again: it was ${t.state === 'true' ? 'on' : 'off'} and is now ${row.final === 'true' ? 'on' : row.final === 'false' ? 'off' : 'in an unknown state'}. Tell the owner and list it in Left behind`, url, width, row.shots.after);
    if (row.errors.length) lead('error-on-click', `Flipping "${t.name}" caused ${row.errors.length} error(s): ${row.errors[0]}`, url, width, row.shots.after);
    // The marks may be stale after a reopen or a reload: read the switches again so the next index still points right.
    await page.evaluate(FIND_TOGGLES, [TOGGLES, LAYERS, inLayer]).catch(() => []);
    await markControls();
  }
}
// ---- Back goes back ----------------------------------------------------------------------------
// In-app back controls on this page: a button or link named Back ("Back", "Go back", "Back to
// projects"), or an icon button with no name that shows a left arrow at the top of the page or panel.
// Not a back control: the left arrow of a pair (previous and next in a carousel, a calendar, a pager),
// a breadcrumb, a tab, or anything with a risky word in its name.
const FIND_BACKS = (danger) => {
  const D = new RegExp(danger, 'i');
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const NAMED = /^\W*((go|navigate|take me)\s+)?back(\s+to\b.{0,30})?\W*$/i;
  const GLYPH = /^\s*[←‹❮⟵«<⬅↩◀⭠\u{1F519}]️?\s*$/u;
  const LEFT = /(arrow|chevron|caret|angle)[-_ ]?(left|back)|left[-_ ]?(arrow|chevron|caret)|(^|[\s_:#/.-])back([\s_.-]|$)|arrow_back|chevron_left|navigate_before/i;
  const RIGHT = /(arrow|chevron|caret|angle)[-_ ]?(right|forward|next)|right[-_ ]?(arrow|chevron|caret)|arrow_forward|chevron_right|navigate_next|^\s*[→›❯⟶»>➡▶]️?\s*$/iu;
  const AWAY = '[class*=carousel i], [class*=slider i], [class*=swiper i], [class*=pagination i], [class*=pager i], [class*=calendar i], [class*=datepicker i], [role=tablist], [class*=breadcrumb i], [aria-label*=breadcrumb i], footer, [role=menu], [role=listbox]';
  const hintOf = el => { const icon = el.querySelector('svg, i, use, img, [data-icon], [class*=icon i]'); const use = el.querySelector('use'); return [el.getAttribute('data-icon'), typeof el.className === 'string' ? el.className : '', icon && icon.getAttribute('data-icon'), icon && (icon.getAttribute('class') || ''), icon && (icon.getAttribute('alt') || ''), icon && (icon.getAttribute('src') || '').split('/').pop(), use && (use.getAttribute('href') || use.getAttribute('xlink:href') || ''), el.querySelector('title') && el.querySelector('title').textContent].filter(Boolean).join(' '); };
  document.querySelectorAll('[data-srb]').forEach(el => { delete el.dataset.srb; });
  const out = [];
  for (const el of document.querySelectorAll('a[href], button, [role=button], [role=link]')) {
    if (!vis(el) || el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest(AWAY)) continue;
    const text = (el.innerText || '').replace(/\s+/g, ' ').trim();
    const said = (el.getAttribute('aria-label') || el.getAttribute('title') || '').trim();
    const wordy = /[\p{L}\p{N}]/u.test(text);
    const name = (wordy ? text : (said || text)).slice(0, 60);
    let how = null;
    if (wordy || said) { if (name.length <= 40 && NAMED.test(wordy ? text : said)) how = 'name'; }
    else if (GLYPH.test(text) || LEFT.test(hintOf(el))) how = 'arrow';
    if (!how || D.test(name)) continue;
    const r = el.getBoundingClientRect();
    if (how === 'arrow') {
      // At the top of the page or of its panel, on the left, and not half of a previous / next pair.
      const panel = el.closest('[role=dialog], dialog, aside, section, article, main, [class*=panel i], [class*=drawer i]');
      const top = Math.min(r.top, panel ? r.top - panel.getBoundingClientRect().top : r.top);
      if (top > 160 || r.left > innerWidth * 0.6 || r.width > 64 || r.height > 64) continue;
      const row = el.parentElement;
      if (row && [...row.querySelectorAll('a[href], button, [role=button]')].some(x => x !== el && vis(x) && RIGHT.test(((x.innerText || '').trim() || '') + ' ' + hintOf(x)) && !/[\p{L}]{3,}/u.test((x.innerText || '').trim()))) continue;
    }
    el.dataset.srb = String(out.length);
    out.push({ i: out.length, name: how === 'arrow' ? 'the left arrow' : name, how, top: Math.round(r.top) });
  }
  return out;
};
// Links on this page to other pages of the same app: one per destination, never a risky word.
const FIND_LINKS = (danger) => {
  const D = new RegExp(danger, 'i');
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const page = u => u.origin + u.pathname.replace(/\/+$/, '') + ((u.hash.startsWith('#/') || u.hash.startsWith('#!')) && u.hash !== '#/' ? u.hash : '');
  const here = page(new URL(location.href));
  document.querySelectorAll('[data-srl]').forEach(el => { delete el.dataset.srl; });
  const out = [], seen = new Set();
  for (const el of document.querySelectorAll('a[href]')) {
    const raw = (el.getAttribute('href') || '').trim();
    if (!raw || /^(javascript:|mailto:|tel:|data:|blob:)/i.test(raw) || (el.target && el.target !== '_self') || el.hasAttribute('download') || !vis(el)) continue;
    let u; try { u = new URL(el.href); } catch { continue; }
    if (u.origin !== location.origin || page(u) === here || seen.has(page(u))) continue;
    const name = ((el.innerText || '').replace(/\s+/g, ' ').trim() || el.getAttribute('aria-label') || el.getAttribute('title') || '').slice(0, 60);
    if (D.test(name) || /log-?out|sign-?out|signout|delete|remove|unsubscribe|export|download|\/api\/|\/auth\/|\/oauth|\.(pdf|zip|csv|png|jpe?g|docx?|xlsx?)$/i.test(u.pathname + u.search)) continue;
    seen.add(page(u));
    el.dataset.srl = String(out.length);
    out.push({ i: out.length, name: name || u.pathname, href: u.href });
  }
  return out;
};
// One page, whatever its query string: "/projects?tab=2" and "/projects" are the same place to come back to.
const pageKey = u => { try { const x = new URL(u); return x.origin + x.pathname.replace(/\/+$/, '') + (/^#\/?$/.test(x.hash) ? '' : x.hash); } catch { return u; } };
const backControls = new Map(); // "page|control" -> { page, control, how, routes: [{ width, came_from, went_to, landed_on, result, shot }] }
async function backPass(width, budget) {
  const routesTo = new Map(), noBack = new Set();
  const load = async u => { await page.goto(u, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null); await settle(page, { timeout: 6000 }); };
  // Start from every page in scope, then from the pages their links lead to (a few), so a back control
  // is reached from 2 different pages even when no crawl was given.
  const starts = [...urls];
  for (let n = 0; n < starts.length; n++) {
    const url = starts[n];
    if (budget <= 0) break;
    await load(url);
    const from = page.url();
    const links = await page.evaluate(FIND_LINKS, DANGER.source).catch(() => []);
    for (const l of links) if (starts.length < urls.length + 6 && !starts.some(u => pageKey(u) === pageKey(l.href))) starts.push(l.href);
    for (const l of links) {
      if (budget <= 0) break;
      const dest = pageKey(l.href);
      if (noBack.has(dest) || (routesTo.get(dest) || 0) >= 2) continue;
      if (pageKey(page.url()) !== pageKey(from)) { await load(url); await page.evaluate(FIND_LINKS, DANGER.source).catch(() => []); }
      if (!(await page.click(`[data-srl="${l.i}"]`, { timeout: 3000 }).then(() => true).catch(() => false))) continue;
      await settle(page, { timeout: 4000 });
      const went = page.url();
      if (pageKey(went) === pageKey(from) || new URL(went).origin !== new URL(from).origin) continue;
      const backs = await page.evaluate(FIND_BACKS, DANGER.source).catch(() => []);
      if (!backs.length) { noBack.add(dest); if (pageKey(went) !== dest) noBack.add(pageKey(went)); continue; }
      const b = backs[0];
      budget--;
      routesTo.set(dest, (routesTo.get(dest) || 0) + 1);
      const key = `${pageKey(went)}|${b.name}`;
      const entry = backControls.get(key) || { page: local(went), control: b.name, how: b.how, routes: [] };
      backControls.set(key, entry);
      // The same route at another width was already tried when both ends match: try it again anyway,
      // because a phone layout often has its own back arrow.
      const route = { width, came_from: local(from), went_to: local(went), landed_on: null, result: null, shot: null, url: went };
      entry.routes.push(route);
      if (!(await page.click(`[data-srb="${b.i}"]`, { timeout: 3000 }).then(() => true).catch(() => false))) { route.result = 'could not click (covered or moved)'; continue; }
      await settle(page, { timeout: 4000 });
      const landed = page.url();
      route.landed_on = local(landed);
      if (pageKey(landed) === pageKey(from)) route.result = 'went back';
      else if (pageKey(landed) === pageKey(went)) route.result = 'stayed on the page';
      else {
        route.result = 'went elsewhere';
        route.shot = `E${String(++shotN).padStart(3, '0')}-back-${(new URL(went).hash || new URL(went).pathname).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 24) || 'home'}${width === widths[0] ? '' : `-${width}`}.png`;
        await page.screenshot({ path: join(outDir, route.shot) }).catch(() => { route.shot = null; });
      }
    }
  }
}
// ---- Sibling tabs must not move things ---------------------------------------------------------
// The tab strips on this page: 2 to 8 visible tabs each. Marks every tab so it can be clicked.
const FIND_TABLISTS = (danger) => {
  const D = new RegExp(danger, 'i');
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  document.querySelectorAll('[data-srtab]').forEach(el => { delete el.dataset.srtab; });
  const out = [];
  document.querySelectorAll('[role=tablist]').forEach(list => {
    if (!vis(list) || list.closest('[role=dialog], dialog, [role=menu]')) return;
    const tabs = [...list.querySelectorAll('[role=tab]')].filter(t => vis(t) && !t.disabled && t.getAttribute('aria-disabled') !== 'true');
    if (tabs.length < 2 || tabs.length > 8) return;
    const names = tabs.map(t => (text(t) || t.getAttribute('aria-label') || '').replace(/\s*\d+$/, '').slice(0, 40));
    if (names.some(n => !n || D.test(n))) return;
    const gi = out.length;
    tabs.forEach((t, ti) => { t.dataset.srtab = `${gi}-${ti}`; });
    out.push({ gi, label: list.getAttribute('aria-label') || '', key: names.join('|'), tabs: names.map((name, ti) => ({ ti, name, selected: tabs[ti].getAttribute('aria-selected') === 'true' })) });
  });
  return out;
};
// Which of these pages does the current page link to, the way a sub-navigation does? A long list of
// item links (40 chats) is not a set of tabs.
const SIBLING_LINKS = (members) => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const key = u => { try { const x = new URL(u, location.href); return x.origin + x.pathname.replace(/\/+$/, '') + (/^#\/?$/.test(x.hash) ? '' : x.hash); } catch { return ''; } };
  const want = new Map(members.map(m => [key(m), m]));
  const found = {};
  for (const a of document.querySelectorAll('a[href]')) {
    const k = key(a.href);
    if (!want.has(k) || !vis(a) || found[want.get(k)]) continue;
    // The link and its siblings: how many links sit in the same strip?
    const strip = a.closest('nav, ul, ol, [role=tablist], [role=navigation], [class*=tabs i], [class*=subnav i]') || a.parentElement;
    found[want.get(k)] = { name: ((a.innerText || '').replace(/\s+/g, ' ').trim() || a.getAttribute('aria-label') || '').replace(/\s*\d+$/, '').slice(0, 40), strip: strip ? [...strip.querySelectorAll('a[href]')].filter(vis).length : 1 };
  }
  return found;
};
// What the top of this page holds. Run FIND_BACKS first: it marks the back controls.
const TAB_FACTS = () => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const own = el => [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
  const root = [...document.querySelectorAll('main, [role=main]')].find(vis) || document.body;
  const CHROME = 'nav, header, aside, footer, [role=navigation], [role=tablist], [role=banner], [class*=sidebar i], [class*=breadcrumb i], [role=dialog], dialog, [role=tooltip], [role=menu], [data-srb], script, style, noscript, template';
  const back = [...document.querySelectorAll('[data-srb]')].find(b => vis(b) && !b.closest('[role=dialog], dialog')) || null;
  const title = [...root.querySelectorAll('h1, [role=heading][aria-level="1"]')].find(h => vis(h) && !h.closest(CHROME)) || null;
  const tr = title ? title.getBoundingClientRect() : null;
  // A top action: a button on the same line as the page title (or, with no title, in the top right corner).
  const rr = root.getBoundingClientRect();
  const action = [...root.querySelectorAll('button, [role=button], a[class*=btn i], a[class*=button i]')].find(b => {
    if (!vis(b) || b.closest(CHROME) || b.hasAttribute('data-srb') || !text(b)) return false;
    const r = b.getBoundingClientRect();
    return tr ? (r.top < tr.bottom && r.bottom > tr.top && r.left >= tr.right - 4) : (r.top - Math.max(rr.top, 0) < 96 && r.left > rr.left + rr.width * 0.6);
  }) || null;
  let top = null, first = null;
  for (const el of root.querySelectorAll('*')) {
    if (el === title || (title && title.contains(el)) || el === action || (action && action.contains(el)) || el.closest(CHROME) || !vis(el)) continue;
    const holds = own(el).length >= 2 || el.matches('img, video, canvas, input:not([type=hidden]), select, textarea, button, table, [role=img]');
    if (!holds) continue;
    const y = el.getBoundingClientRect().top + scrollY;
    if (top === null || y < top) { top = y; first = el; }
  }
  const side = [...document.querySelectorAll('aside, nav, [role=navigation], [class*=sidebar i], [class*=rail i]')].some(el => { if (!vis(el)) return false; const r = el.getBoundingClientRect(); return r.height >= innerHeight * 0.6 && r.width >= 40 && r.width <= 420 && (r.left <= 8 || r.right >= innerWidth - 8); });
  return { content_top: top === null ? null : Math.round(top), first: first ? `${first.tagName.toLowerCase()} "${(text(first) || first.getAttribute('aria-label') || first.getAttribute('placeholder') || '').slice(0, 40)}"` : null,
    back: !!back, title: title ? text(title).slice(0, 60) : null, top_action: action ? text(action).slice(0, 40) : null, sidebar: side };
};
const tabGroups = []; // { group, page, width, tabs: [{ name, content_top, back, title, top_action, sidebar }] }
// The section a page belongs to. Top-level pages have none: they are sections, not tabs of one section.
const parentOf = u => { try { const x = new URL(u); const hash = x.hash.startsWith('#/'); const segs = (hash ? x.hash.slice(1) : x.pathname).split('/').filter(Boolean); if (segs.length < 2) return null; return x.origin + (hash ? x.pathname + '#' : '') + '/' + segs.slice(0, -1).join('/'); } catch { return null; } };
function tabTools(width) {
  const facts = async () => {
    await page.evaluate(() => scrollTo(0, 0)).catch(() => {});
    await page.evaluate(FIND_BACKS, DANGER.source).catch(() => []);
    const f = await page.evaluate(TAB_FACTS).catch(() => null);
    return f ? { ...f, png: await page.screenshot().catch(() => null) } : null;
  };
  const judge = (label, pageUrl, tabs) => {
    const usable = tabs.filter(t => t && t.content_top !== null);
    if (usable.length < 2) return;
    const list = names => names.map(n => `"${n}"`).join(', ');
    const g = { group: label, page: local(pageUrl), width, tabs: tabs.map(({ png, ...t }) => t) };
    tabGroups.push(g);
    const save = t => { if (!t.png) return null; const f = `E${String(++shotN).padStart(3, '0')}-tabs-${t.name.replace(/[^a-z0-9]+/gi, '-').slice(0, 24)}${width === widths[0] ? '' : `-${width}`}.png`; try { writeFileSync(join(outDir, f), t.png); return f; } catch { return null; } };
    // The usual start is the one most tabs share (the smaller one on a tie).
    const count = new Map();
    for (const t of usable) count.set(t.content_top, (count.get(t.content_top) || 0) + 1);
    const usual = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
    const moved = usable.filter(t => Math.abs(t.content_top - usual) > 4);
    if (moved.length) {
      const worst = moved.slice().sort((a, b) => Math.abs(b.content_top - usual) - Math.abs(a.content_top - usual))[0];
      const shot = save(worst), normal = save(usable.find(t => t.content_top === usual));
      lead('tab-shift', `Switching between the tabs of ${label} moves the content: it starts ${usual}px from the top on ${list(usable.filter(t => !moved.includes(t)).map(t => t.name))}, and ${moved.map(t => `${t.content_top}px on "${t.name}" (${Math.abs(t.content_top - usual)}px ${t.content_top > usual ? 'lower' : 'higher'})`).join(', ')}`, pageUrl, width, shot,
        { group: `tab-shift|${label}`, detail: { tabs: g.tabs, usual_top: usual, shots: [shot, normal].filter(Boolean) } });
    }
    const parts = [];
    const withBack = usable.filter(t => t.back), noBack = usable.filter(t => !t.back);
    if (withBack.length && noBack.length) parts.push(`a back control shows on ${list(withBack.map(t => t.name))} but not on ${list(noBack.map(t => t.name))}${withBack.some(t => t.sidebar) ? '. A sidebar is in view on these tabs, so a back arrow is not needed there' : ''}`);
    const withTitle = usable.filter(t => t.title), noTitle = usable.filter(t => !t.title);
    if (withTitle.length && noTitle.length) parts.push(`a page title shows on ${list(withTitle.map(t => t.name))} but not on ${list(noTitle.map(t => t.name))}`);
    if (parts.length) {
      const odd = (withBack.length && noBack.length ? (withBack.length <= noBack.length ? withBack : noBack) : (withTitle.length <= noTitle.length ? withTitle : noTitle))[0];
      const shot = save(odd);
      lead('tab-chrome-differs', `The tabs of ${label} do not share the same top: ${parts.join('. Also, ')}`, pageUrl, width, shot,
        { group: `tab-chrome|${label}`, detail: { tabs: g.tabs, back_on: withBack.map(t => t.name), title_on: withTitle.map(t => t.name), sidebar_in_view: usable.some(t => t.sidebar), shots: [shot].filter(Boolean) } });
    }
  };
  return { facts, judge };
}
// (a) Sub-pages of one section: pages in scope that share a parent route and link to each other.
async function tabPass(width) {
  const seen = new Set();
  const { facts, judge } = tabTools(width);
  const byParent = new Map();
  for (const u of urls) { const p = parentOf(u); if (!p) continue; (byParent.get(p) || byParent.set(p, []).get(p)).push(u); }
  for (const [parent, members] of byParent) {
    // Siblings only. The section's own page is not one of its tabs: a list and one of its items
    // (/shifts and /shifts/4) are a page and its detail, and they are meant to differ.
    const withParent = members;
    if (withParent.length < 2) continue;
    await page.goto(withParent[0], { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
    await settle(page, { timeout: 6000 });
    const linked = await page.evaluate(SIBLING_LINKS, withParent).catch(() => ({}));
    const set = withParent.filter(u => linked[u] && linked[u].strip <= 8).slice(0, 8);
    if (!set.includes(withParent[0])) set.unshift(withParent[0]);
    if (set.length < 2) continue;
    const key = set.map(pageKey).sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    const tabs = [];
    for (const u of set) {
      if (u !== withParent[0] || tabs.length) { await page.goto(u, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null); await settle(page, { timeout: 6000 }); }
      const f = await facts();
      const name = (linked[u] && linked[u].name) || (f && f.title) || decodeURIComponent((new URL(u).hash || new URL(u).pathname).split('/').filter(Boolean).pop() || 'home');
      tabs.push(f ? { name, ...f } : null);
    }
    judge(`${local(parent).replace(/^\/index\.html#/, '') || '/'} (${set.length} sub-pages)`, set[0], tabs.filter(Boolean));
  }
}
// (b) Tab strips on the page that is open now. Called once per page and width, while the main pass is
// on that page, so it costs no extra page load when a page has no tabs.
const seenTabs = new Set();
async function tabStrips(url, width) {
  const { facts, judge } = tabTools(width);
  {
    const lists = await page.evaluate(FIND_TABLISTS, DANGER.source).catch(() => []);
    for (const tl of lists.slice(0, 4)) {
      if (seenTabs.has(`${width}|${tl.key}`)) continue;
      seenTabs.add(`${width}|${tl.key}`);
      const tabs = [];
      for (const t of tl.tabs) {
        // Find the strip again each time: a tab that is a link loads a new page and the marks are gone.
        const now = (await page.evaluate(FIND_TABLISTS, DANGER.source).catch(() => [])).find(x => x.key === tl.key);
        if (!now) break;
        if (!(await page.click(`[data-srtab="${now.gi}-${t.ti}"]`, { timeout: 3000 }).then(() => true).catch(() => false))) continue;
        await settle(page, { timeout: 3000 });
        const f = await facts();
        if (f) tabs.push({ name: t.name, ...f });
      }
      judge(tl.label ? `"${tl.label}"` : `${tl.tabs.map(t => t.name).slice(0, 4).join(' / ')}`, url, tabs);
      // Put the first tab back.
      const was = tl.tabs.find(t => t.selected);
      const now = (await page.evaluate(FIND_TABLISTS, DANGER.source).catch(() => [])).find(x => x.key === tl.key);
      if (was && now) { await page.click(`[data-srtab="${now.gi}-${was.ti}"]`, { timeout: 3000 }).catch(() => null); await settle(page, { timeout: 2000 }); }
      else { await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null); await settle(page, { timeout: 6000 }); }
    }
  }
}
// ---- Options must not vanish after use ---------------------------------------------------------
// Words that make an option control unsafe to pick, even with a yes.
const OPTION_RISK = /\b(plan|plans|billing|upgrade|premium|enterprise|pro|team|role|permission|owner|admin|member|currency|language|locale|region|country|time ?zone|model|workspace|organi[sz]ation|account)\b/i;
// A control about the look of the app, by its name or by what it offers.
const LOOK_NAME = /\b(theme|appearance|dark mode|light mode|night mode|colou?r (scheme|mode))\b/i;
// A button that opens a list may also be named for the view it changes ("View", "Layout", "Density").
const LOOK_MENU = /^(view|layout|display|density)( mode| options?| settings)?$/i;
const LOOK_OPTION = /^(system|auto|automatic|device|os default|use system setting|system default|match system|light|dark|dim|default|grid|list|table|board|cards?|gallery|kanban|compact|comfortable|cozy|spacious|dense|day|week|month|year)( mode| theme| view)?$/i;
// The option controls on this page, with the options each one shows right now.
//   group: a radio group, or a row of 2 to 6 buttons where one is pressed (a segmented control)
//   button: one button named like a theme or view switcher. Clicking shows whether it cycles or opens a list.
const FIND_OPTIONS = ([lookName, lookMenu]) => {
  const LOOK = new RegExp(lookName, 'i'), MENU = new RegExp(lookMenu, 'i');
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const nameOf = el => (text(el) || el.getAttribute('aria-label') || el.getAttribute('title') || '').slice(0, 40);
  const on = el => el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-selected') === 'true' || /^(on|checked|active)$/.test(el.dataset.state || '');
  const mark = el => { if (!el.dataset.sro) { window.__srOptN = (window.__srOptN || 0) + 1; el.dataset.sro = 'o' + window.__srOptN; } return el.dataset.sro; };
  const labelOf = box => {
    const by = (box.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)).filter(Boolean).map(text).join(' ');
    const near = box.previousElementSibling && /^(LABEL|LEGEND|H[1-6]|SPAN|P|DT)$/.test(box.previousElementSibling.tagName) ? text(box.previousElementSibling) : '';
    const legend = box.closest('fieldset') && box.closest('fieldset').querySelector('legend') ? text(box.closest('fieldset').querySelector('legend')) : '';
    return (box.getAttribute('aria-label') || by || legend || (near.length <= 40 ? near : '')).slice(0, 40);
  };
  document.querySelectorAll('[data-sropt]').forEach(el => { delete el.dataset.sropt; });
  const out = [], taken = new Set();
  const group = (box, items) => {
    items = items.filter(vis);
    if (items.length < 2 || items.length > 6 || box.closest('[role=dialog], dialog, [role=menu], [role=tablist], form[action]')) return;
    if (items.some(i => i.disabled || i.getAttribute('aria-disabled') === 'true' || !nameOf(i))) return;
    const m = mark(box);
    items.forEach((el, i) => { el.dataset.sropt = `${m}:${i}`; taken.add(el); });
    const act = items.find(on);
    const sec = box.closest('section, article, aside, main, [class*=settings i], [class*=preferences i]');
    out.push({ mark: m, form: 'group', name: labelOf(box), options: items.map(nameOf), active: act ? nameOf(act) : null, place: sec ? text(sec.querySelector('h1, h2, h3, [role=heading]') || { innerText: '' }).slice(0, 60) : '' });
  };
  document.querySelectorAll('[role=radiogroup]').forEach(box => { if (vis(box)) group(box, [...box.querySelectorAll('[role=radio]')]); });
  const parents = new Set([...document.querySelectorAll('button[aria-pressed], [role=button][aria-pressed]')].filter(b => vis(b) && !taken.has(b)).map(b => b.parentElement));
  for (const box of parents) {
    const kids = [...box.children].filter(vis);
    const pressed = kids.filter(k => k.hasAttribute('aria-pressed'));
    // A segmented control: every button in the row can be pressed, and exactly one is.
    // (A row this check already marked stays one, even when a pick left nothing pressed.)
    if (pressed.length === kids.length && (pressed.filter(on).length === 1 || box.dataset.sro)) group(box, pressed);
  }
  for (const el of document.querySelectorAll('button, [role=button]')) {
    if (!vis(el) || taken.has(el) || el.disabled || el.hasAttribute('aria-pressed') || el.closest('[role=dialog], dialog, [role=menu], [role=radiogroup]')) continue;
    const said = (el.getAttribute('aria-label') || el.getAttribute('title') || text(el) || '').slice(0, 40);
    const pops = (el.hasAttribute('aria-haspopup') && el.getAttribute('aria-haspopup') !== 'false') || el.hasAttribute('aria-expanded');
    if (!said || !(LOOK.test(said) || (pops && MENU.test(said)))) continue;
    out.push({ mark: mark(el), form: 'button', name: said, options: [], active: null, place: '', pops });
  }
  return out;
};
// What a look switcher is set to right now: its own name, and the theme the page carries.
const LOOK_STATE = (m) => {
  const el = document.querySelector(`[data-sro="${m}"]`);
  const text = x => (x.innerText || x.textContent || '').replace(/\s+/g, ' ').trim();
  const html = document.documentElement;
  const theme = [html.dataset.theme, html.dataset.mode, html.dataset.colorScheme, [...html.classList].filter(c => /^(light|dark|system|auto|dim)$/i.test(c)).join(' '), document.body && document.body.dataset.theme, html.style.colorScheme].filter(Boolean).join(' ');
  const name = el ? ((el.getAttribute('aria-label') || el.getAttribute('title') || text(el) || '').slice(0, 40)) : null;
  const icon = el ? ((el.querySelector('svg, i, use, [data-icon]') || { getAttribute: () => '' }).getAttribute('class') || '') + ((el.querySelector('use') || { getAttribute: () => '' }).getAttribute('href') || '') + (el.dataset.icon || '') : '';
  return { name, theme, key: `${name}|${theme}|${icon}` };
};
// The items of the menu or list that is open right now.
const OPEN_ITEMS = (layers) => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  document.querySelectorAll('[data-sritem]').forEach(el => { delete el.dataset.sritem; });
  const layer = [...document.querySelectorAll(layers)].filter(vis).pop();
  if (!layer) return null;
  const items = [...layer.querySelectorAll('[role=menuitemradio], [role=menuitem], [role=option], [role=radio]')].filter(vis);
  items.forEach((el, i) => { el.dataset.sritem = String(i); });
  const on = el => el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-selected') === 'true' || /^(on|checked|active)$/.test(el.dataset.state || '');
  const act = items.find(on);
  return { options: items.map(el => (text(el) || el.getAttribute('aria-label') || '').slice(0, 40)), active: act ? text(act).slice(0, 40) : null, links: items.some(el => el.matches('a[href]') || el.querySelector('a[href]')) };
};
const optionRows = [];
const seenOptions = new Set();
async function optionPass(url, width) {
  const where = new URL(url).pathname + new URL(url).hash;
  const found = await page.evaluate(FIND_OPTIONS, [LOOK_NAME.source, LOOK_MENU.source]).catch(() => []);
  const again = async c => (await page.evaluate(FIND_OPTIONS, [LOOK_NAME.source, LOOK_MENU.source]).catch(() => [])).find(x => x.mark === c.mark) || null;
  const reload = async () => { await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null); await settle(page, { timeout: 6000 }); };
  for (const c of found) {
    const key = `${c.form}|${c.name}|${c.options.join(',')}`;
    if (seenOptions.has(key)) continue;
    seenOptions.add(key);
    const label = c.name || c.options.join(' / ');
    const row = { page: local(url), width, control: label, form: c.form, options_before: c.options, was: c.active, picks: [], vanished: [], ends_on: null, restored: null, skipped: null };
    optionRows.push(row);
    const words = `${c.name} ${c.options.join(' ')}`;
    const look = LOOK_NAME.test(c.name) || LOOK_MENU.test(c.name) || (c.options.length > 0 && c.options.every(o => LOOK_OPTION.test(o)));
    const ruledOut = heldBy(limits, c.name) || c.options.map(o => heldBy(limits, o)).find(Boolean);
    if (ruledOut) { row.skipped = holdText(ruledOut); Object.assign(row, holdFields(ruledOut)); }
    else if (DANGER.test(words) || ACCOUNT_NAME.test(words) || OPTION_RISK.test(words)) row.skipped = 'risky or account-wide words: needs its own yes';
    else if (!look && (ACCOUNT_PLACE.test(where) || ACCOUNT_PLACE.test(c.place))) row.skipped = 'on a settings or account screen, and not about the look of the app: needs its own yes';
    else if (optionRows.filter(r => !r.skipped && r.page === row.page).length > 6) row.skipped = 'page limit reached';
    if (row.skipped) continue;
    errs = [];
    let s0 = null;
    if (c.form === 'group') {
      // The selected option goes last: picking it again puts the control back as it was.
      for (const o of [...c.options.filter(x => x !== c.active), ...c.options.filter(x => x === c.active)]) {
        const now = await again(c);
        if (!now) { row.note = 'the control went away after a pick'; break; }
        const i = now.options.indexOf(o);
        if (i < 0) continue; // already gone: reported below
        if (!(await page.click(`[data-sropt="${c.mark}:${i}"]`, { timeout: 3000 }).then(() => true).catch(() => false))) continue;
        await settle(page, { timeout: 3000 });
        const after = await again(c);
        if (!after) { row.picks.push({ picked: o, shows: [] }); row.note = 'the control went away after a pick'; break; }
        const shown = after.options;
        row.picks.push({ picked: o, shows: shown });
        for (const gone of c.options.filter(x => !shown.includes(x) && !row.vanished.some(v => v.option === x))) row.vanished.push({ option: gone, after_picking: o, shows: shown });
      }
      // Put it back: pick what was selected before.
      let now = await again(c);
      if (c.active && now && now.active !== c.active && now.options.includes(c.active)) { await page.click(`[data-sropt="${c.mark}:${now.options.indexOf(c.active)}"]`, { timeout: 3000 }).catch(() => null); await settle(page, { timeout: 3000 }); now = await again(c); }
      row.ends_on = now ? now.active : null;
      row.restored = !c.active ? null : (!!now && now.active === c.active);
    } else {
      // One button: does it open a list, or step through the options itself?
      s0 = await page.evaluate(LOOK_STATE, c.mark).catch(() => null);
      const sel = `[data-sro="${c.mark}"]`;
      const before = await page.evaluate(STATE).catch(() => ({ open: [] }));
      if (!s0 || !(await page.click(sel, { timeout: 3000 }).then(() => true).catch(() => false))) { row.skipped = 'could not click (covered or moved)'; continue; }
      await settle(page, { timeout: 2500 });
      const opened = (await page.evaluate(STATE).catch(() => ({ open: [] }))).open.filter(o => !before.open.includes(o));
      if (opened.length) {
        row.form = 'menu';
        const first = await page.evaluate(OPEN_ITEMS, LAYERS).catch(() => null);
        const safe = first && first.options.length >= 2 && first.options.length <= 6 && !first.links && first.options.every(o => o && LOOK_OPTION.test(o));
        if (!safe) { row.skipped = 'opens a list that is not a short set of look options'; await page.keyboard.press('Escape').catch(() => {}); await page.waitForTimeout(200); continue; }
        row.options_before = first.options; row.was = first.active;
        const openMenu = async () => { let it = await page.evaluate(OPEN_ITEMS, LAYERS).catch(() => null); if (!it) { await page.click(sel, { timeout: 3000 }).catch(() => null); await settle(page, { timeout: 2000 }); it = await page.evaluate(OPEN_ITEMS, LAYERS).catch(() => null); } return it; };
        const pick = async o => { const it = await openMenu(); const i = it ? it.options.indexOf(o) : -1; if (i < 0) return false; const ok = await page.click(`[data-sritem="${i}"]`, { timeout: 3000 }).then(() => true).catch(() => false); await settle(page, { timeout: 2500 }); return ok; };
        for (const o of first.options) {
          if (!(await pick(o))) continue;
          const it = await openMenu();
          const shown = it ? it.options : [];
          row.picks.push({ picked: o, shows: shown });
          for (const gone of first.options.filter(x => !shown.includes(x) && !row.vanished.some(v => v.option === x))) row.vanished.push({ option: gone, after_picking: o, shows: shown });
        }
        // Put it back: the option that was checked, or the one that brings the first state back.
        let back = false;
        for (const o of (first.active ? [first.active] : first.options)) {
          if (!(await pick(o))) continue;
          const s = await page.evaluate(LOOK_STATE, c.mark).catch(() => null);
          if (first.active || (s && s.key === s0.key)) { back = !!s && (s.key === s0.key || !!first.active); row.ends_on = o; break; }
        }
        row.restored = back;
        await page.keyboard.press('Escape').catch(() => {});
        await page.waitForTimeout(200);
      } else {
        row.form = 'cycle';
        const states = [s0];
        let closedAt = -1;
        let s = await page.evaluate(LOOK_STATE, c.mark).catch(() => null);
        for (let n = 0; s && n < 7; n++) {
          const j = states.findIndex(x => x.key === s.key);
          if (j >= 0) { closedAt = j; break; }
          states.push(s);
          row.picks.push({ picked: `click ${n + 1}`, shows: [s.name !== s0.name || !s.theme ? s.name : s.theme] });
          if (!(await page.click(sel, { timeout: 3000 }).then(() => true).catch(() => false))) break;
          await settle(page, { timeout: 2500 });
          s = await page.evaluate(LOOK_STATE, c.mark).catch(() => null);
        }
        const names = states.some(x => x.name !== s0.name) || !s0.theme ? states.map(x => x.name) : states.map(x => x.theme);
        row.options_before = names; row.was = names[0];
        if (states.length === 1) { row.skipped = 'clicking it changed nothing that could be read'; continue; }
        if (closedAt > 0) for (const gone of names.slice(0, closedAt)) row.vanished.push({ option: gone, after_picking: 'one click', shows: names.slice(closedAt) });
        row.ends_on = s ? (names[states.findIndex(x => x.key === s.key)] || s.name) : null;
        row.restored = closedAt === 0;
      }
    }
    row.errors = [...new Set(errs)].slice(0, 5);
    // Not back by clicking: does a reload bring the first state back?
    if (row.restored === false) {
      await reload();
      if (c.form === 'group') { const now = (await page.evaluate(FIND_OPTIONS, [LOOK_NAME.source, LOOK_MENU.source]).catch(() => [])).find(x => x.name === c.name && x.form === 'group'); row.back_after_reload = !!now && now.active === c.active; }
      else {
        const now = (await page.evaluate(FIND_OPTIONS, [LOOK_NAME.source, LOOK_MENU.source]).catch(() => [])).find(x => x.form === 'button' && x.name === c.name);
        const s = now ? await page.evaluate(LOOK_STATE, now.mark).catch(() => null) : null;
        row.back_after_reload = !!s && !!s0 && s.key === s0.key;
      }
    }
    if (row.vanished.length) {
      const v = row.vanished[0];
      const shot = `E${String(++shotN).padStart(3, '0')}-option-${label.replace(/[^a-z0-9]+/gi, '-').slice(0, 24)}.png`;
      const ok = await page.screenshot({ path: join(outDir, shot) }).then(() => true).catch(() => false);
      const left = row.restored === false ? `. It was on "${row.was}" before this check and ${row.back_after_reload ? 'only a reload put it back' : `could not be put back (it is now on "${row.ends_on || 'another option'}")`}: tell the owner and list it in Left behind` : '';
      lead('option-vanished', `The "${label}" control loses an option after use: it offered ${row.options_before.join(', ')}. After ${row.form === 'cycle' ? v.after_picking : `picking "${v.after_picking}"`} it only offers ${v.shows.join(', ') || 'nothing'}, so ${row.vanished.map(x => `"${x.option}"`).join(' and ')} can no longer be picked${left}`, url, width, ok ? shot : null,
        { group: `option|${label}`, detail: { control: label, form: row.form, options: row.options_before, vanished: row.vanished, restored: row.restored, back_after_reload: row.back_after_reload || false } });
    } else if (row.restored === false) lead('option-not-restored', `The "${label}" control could not be put back to "${row.was}"${row.back_after_reload ? ' by clicking: only a reload put it back' : `: it is now on "${row.ends_on || 'another option'}". Tell the owner and list it in Left behind`}`, url, width, null, { group: `option-left|${label}` });
    if ((row.errors || []).length) lead('error-on-click', `Picking an option of "${label}" caused ${row.errors.length} error(s): ${row.errors[0]}`, url, width);
    // After a reload or a menu, mark the page's controls again for whatever runs next.
    await markControls();
  }
}
// ---- Settings must stick (new in 0.10) ----------------------------------------------------------
// Words that make a heading, a label or a page title a settings place. "Options", "Appearance" and
// "Display" count only at the start, or as "Display options": "Shipping options" is not settings.
const SETTING_PLACE = /\b(settings|preferences)\b|^\s*(options|appearance|display)\b|\b(display|view|reading|reader|text|theme|appearance|accessibility) options\s*$/i;
// A button that opens the settings. It is clicked to reach them, and again after each reload.
const SETTING_OPENER = /^(open |show )?((display|appearance|view|reading|reader|text|theme|app) )?(settings|preferences|options|appearance|display)( settings| options| menu| panel)?$/i;
// A control named for how the app looks or reads. It counts as a setting wherever it sits.
const PREF_NAME = /\bfont\b|\b(text|type|letter)[ -]?(size|scale|colou?r)\b|\b(line|letter|word|paragraph)[ -]?(height|spacing)\b|\breading[ -]?(line|guide|ruler|mode)\b|\bspeed\b|\btheme\b|\b(dark|light|night)[ -]?mode\b|\bcontrast\b|\bdensity\b|\bzoom\b|\bmirror(ed|ing)?\b|\b(page|text|line|column|content|reading|max|full)?[ -]?width\b|\bmargins?\b|\bbrightness\b|\bopacity\b|\breduced? motion\b/i;
// Not settings: a player's controls, and the controls that narrow or order a list.
const MEDIA_NAME = /\b(seek|progress|timeline|volume|mute|scrub\w*|playback|position|current time|elapsed|duration)\b/i;
const FILTER_NAME = /\b(sort|sorted|filter|order by|group by|per page|page size|show only|only show|search)\b/i;
// A button that saves what the controls next to it hold. Changing them without it is meant to reset.
const SAVE_NAME = /^(save|apply|update|submit|confirm)\b/i;
// A panel or page that is itself about how the app looks or reads: every control on it is a display setting.
const DISPLAY_PLACE = /\b(display|appearance|view|reading|reader|text|theme|accessibility)\b/i;
// Screens where a change reaches further than this browser: never a display place, whatever the heading says.
const ACCOUNT_AREA = /account|billing|profile|admin|security|notification|privacy|team|members|integrations|workspace|organi[sz]ation|cookie|consent/i;
const MAX_SETTINGS = 10; // changed per page
// A setting that shows a cost is a question for the owner, asked in the chat before it is skipped.
const askSetting = (name, shown) => `Before I skip it: the setting "${name}" shows a cost (${shown}). May I change it, then put it back? Reply yes or no.`;
const MAX_SETTINGS_USE = 40; // with the owner's yes every setting on a settings page is tried
// A switch that acts for other people the moment it is on: it publishes, or it sends, replies, posts,
// invites or charges by itself. A yes to "change settings" is not a yes to that.
const ACTS_NOW = /\b(publish|go live|post now)\b|\bauto[- ]?(send|repl(y|ies)|respond|post|dm|message|comment|invite|pay|charge|renew|approve|follow|like|delete|archive)|\b(send|repl(y|ies)|respond|post|dm|message|comment|invite|charge|approve)s? (\w+ ){0,3}(automatically|on (my|your) behalf|for (me|you))\b|\bautomatically (send|repl(y|ies)|respond|post|dm|message|comment|invite|charge|approve)/i;
// Every control in view that could be a setting, with its value now and what is known about where it
// sits. Each one gets a fresh mark, so this is also how a control is found again after a reload.
//   slider: input[type=range] or role=slider · switch: role=switch, a checkbox, a button that stays pressed
//   select: a dropdown · group: a radio group, or a row of buttons where exactly one is pressed
const FIND_SETTINGS = ([placeSrc, mediaSrc, filterSrc, saveSrc]) => {
  const PLACE = new RegExp(placeSrc, 'i'), MEDIA = new RegExp(mediaSrc, 'i'), FILTER = new RegExp(filterSrc, 'i'), SAVE = new RegExp(saveSrc, 'i');
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  // The words of a label without the control inside it or the value it shows: "Font size 18px" and
  // "Font size 20px" are one name, or the control could not be found again once its value changed.
  const words = el => { const c = el.cloneNode(true); c.querySelectorAll('select, input, textarea, output, button, [role=switch], [role=slider], [role=radio], [aria-live], style, script').forEach(x => x.remove()); return (c.textContent || '').replace(/\s+/g, ' ').trim(); };
  const clean = t => String(t || '').replace(/\s+/g, ' ').trim().replace(/[\s:]*[-+]?\d+([.,]\d+)?\s?(px|pt|em|rem|%|x|ms|s|wpm)?$/i, '').replace(/[\s:]+$/, '').slice(0, 60);
  const byId = el => (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)).filter(Boolean).map(words).join(' ');
  const nameOf = el => {
    const label = el.labels?.[0] || el.closest('label');
    const own = /^(BUTTON|A|SPAN|DIV)$/.test(el.tagName) ? text(el) : '';
    const prev = el.previousElementSibling;
    const near = prev && /^(LABEL|SPAN|P|DT|H[2-6]|STRONG|B|DIV)$/.test(prev.tagName) && !prev.querySelector('input, select, button, [role=switch], [role=slider]') ? words(prev) : '';
    const row = el.closest('li, tr, [role=row], [role=listitem]') || el.parentElement;
    const rowWords = row ? words(row) : '';
    // A switch that shows "On" or "Off" is not named by that.
    return clean(el.getAttribute('aria-label') || byId(el) || (label && words(label)) || (/^(on|off|yes|no)?$/i.test(own) ? '' : own) || el.getAttribute('title') || (near.length <= 40 ? near : '') || (rowWords.length <= 60 ? rowWords : ''));
  };
  const off = el => !!el.disabled || el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true' || !!el.readOnly || !!el.closest('[aria-disabled=true], [inert]');
  const pageSays = PLACE.test(document.title) || (location.pathname + location.hash).split(/[\/#?&=.]+/).some(seg => /^(options|appearance|display|prefs)$/i.test(seg) || /settings|preferences/i.test(seg));
  // The panel a control sits in, when its heading, its label or its class says settings.
  const PANEL = 'dialog, aside, section, details, fieldset, form, main, article, [role=dialog], [role=alertdialog], [role=group], [role=region], [role=tabpanel], [role=complementary], [popover]';
  const placeOf = el => {
    for (let box = el.parentElement; box && box !== document.body && box !== document.documentElement; box = box.parentElement) {
      // The headings that stand before the control: the first one names the panel, the last one the part of it.
      const heads = box.matches(PANEL) ? [...box.querySelectorAll('h1, h2, h3, h4, h5, h6, legend, summary, [role=heading]')].filter(h => !h.contains(el) && (h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) : [];
      const said = [box.getAttribute('aria-label') || '', (box.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)).filter(Boolean).map(text).join(' '), heads[0] ? text(heads[0]) : '', heads.length > 1 ? text(heads[heads.length - 1]) : ''];
      const hit = said.find(t => t && PLACE.test(t)) || (/settings|preferences|\bprefs\b/i.test((typeof box.className === 'string' ? box.className : '') + ' ' + box.id) ? (said.find(Boolean) || 'settings') : '');
      if (hit) return { box, says: hit.slice(0, 60) };
    }
    return null;
  };
  // A Save button in this box: any button named so, and in a form any button that submits it.
  // Each such button gets a mark, so the one a control is saved with can be pressed (only with --use).
  const saves = [];
  const saveIn = box => {
    if (!box) return null;
    for (const b of box.querySelectorAll('button, [role=button], input[type=submit], input[type=button]')) {
      if (!vis(b)) continue;
      const n = (b.getAttribute('aria-label') || b.value || text(b) || '').trim();
      const submits = box.tagName === 'FORM' && (b.getAttribute('type') === 'submit' || (b.tagName === 'BUTTON' && !['type', 'role', 'aria-pressed', 'aria-haspopup', 'aria-expanded'].some(a => b.hasAttribute(a))));
      if (SAVE.test(n) || submits) {
        if (!saves.includes(b)) { saves.push(b); b.dataset.srsetsave = String(saves.length - 1); }
        return { name: (n || 'Submit').slice(0, 30), i: saves.indexOf(b), plain: SAVE.test(n), off: !!b.disabled || b.getAttribute('aria-disabled') === 'true' };
      }
    }
    return null;
  };
  const saveFor = (el, place) => saveIn(el.closest('form')) || saveIn(el.closest('dialog, [role=dialog], [role=alertdialog], [aria-modal=true]')) || saveIn(place && place.box)
    || (pageSays ? saveIn(document.querySelector('main, [role=main]') || document.body) : place ? null : saveIn(el.closest('section, aside, details, fieldset, [role=region], [role=tabpanel]')));
  // The same, in the 3 boxes around the control: for a panel that has no heading and no role.
  const saveNear = el => { for (let box = el.parentElement, d = 0; box && d < 3 && !box.matches('body, main, [role=main]'); box = box.parentElement, d++) { const s = saveIn(box); if (s) return s; } return null; };
  const media = (el, name) => MEDIA.test(name) || !!el.closest('[class*=player-control i], [class*=media-control i], [class*=video-player i], [class*=audio-player i], [class*=plyr i], [class*=vjs-]')
    || [el.parentElement, el.parentElement && el.parentElement.parentElement].some(x => x && x !== document.body && !!x.querySelector('video, audio'));
  const filter = (el, name) => FILTER.test(name) || !!el.closest('[role=search], [class*=filter i], [class*=sort i], [class*=facet i], [class*=pagination i], thead');
  document.querySelectorAll('[data-srset], [data-srsetopt], [data-srsetsave]').forEach(x => { delete x.dataset.srset; delete x.dataset.srsetopt; delete x.dataset.srsetsave; });
  const out = [], lists = new Map();
  // The heading a control sits under: the last one before it on the page ("Billing", "Danger zone").
  const heads = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6, legend, summary, [role=heading]')].filter(vis);
  const sectionOf = el => { let last = ''; for (const h of heads) { if (h.contains(el)) continue; if (h.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) last = text(h); else break; } return last.slice(0, 80); };
  // How many rows of the list around a control hold the same kind of control, and whether their names
  // repeat ("Select row" on every row). Worked out once per list: a table may have a thousand rows.
  const listOf = (el, sel) => {
    const row = el.closest('li, tr, [role=row], [role=listitem], [role=option]');
    if (!row || !row.parentElement) return { rows: 0, repeat: false };
    if (!lists.has(row.parentElement)) { const held = [...row.parentElement.children].map(r => (r.matches(sel) ? r : r.querySelector(sel))).filter(Boolean), names = held.slice(0, 50).map(nameOf); lists.set(row.parentElement, { rows: held.length, repeat: new Set(names).size < names.length }); }
    return lists.get(row.parentElement);
  };
  // el: the control, or the first option of a group. sel: what a list would repeat on each of its rows.
  // At most 200 are read on one page.
  const add = (el, kind, sel, name, more) => {
    const i = out.length;
    if (i >= 200) return -1;
    if (kind !== 'group') el.dataset.srset = String(i);
    const list = listOf(el, sel), place = placeOf(el), sv = saveFor(el, place), svNear = saveNear(el);
    out.push({ i, kind, name, id: el.id || '', disabled: off(el), media: media(el, name), filter: filter(el, name), rows: list.rows, rows_repeat: list.repeat, place: place ? place.says : '', section: sectionOf(el), page: pageSays, save: sv ? sv.name : null, save_near: svNear ? svNear.name : null, save_button: sv || svNear || null, ...more });
    return i;
  };
  for (const el of document.querySelectorAll('input[type=range], [role=slider]')) {
    if (!vis(el)) continue;
    const native = el.matches('input[type=range]');
    const num = (a, b, d) => { const n = Number(native ? el[a] : el.getAttribute(b)); return Number.isFinite(n) && (native ? el[a] !== '' : el.hasAttribute(b)) ? n : d; };
    add(el, 'slider', 'input[type=range], [role=slider]', nameOf(el), { native, value: String(native ? el.value : (el.getAttribute('aria-valuenow') ?? '')), min: num('min', 'aria-valuemin', 0), max: num('max', 'aria-valuemax', 100), step: native && Number(el.step) > 0 ? Number(el.step) : 1 });
  }
  const SWITCH = '[role=switch], [role=checkbox], input[type=checkbox], button[aria-pressed]';
  for (const el of document.querySelectorAll(SWITCH)) {
    const label = el.labels?.[0] || el.closest('label');
    if ((!vis(el) && !(label && vis(label))) || el.getAttribute('aria-checked') === 'mixed') continue;
    // One of a row of buttons where exactly one is pressed is an option of a group, listed below.
    const sibs = el.hasAttribute('aria-pressed') && el.parentElement ? [...el.parentElement.children].filter(vis) : [];
    if (sibs.length >= 2 && sibs.every(k => k.hasAttribute('aria-pressed')) && sibs.filter(k => k.getAttribute('aria-pressed') === 'true').length === 1) continue;
    const on = (el.getAttribute('aria-checked') ?? el.getAttribute('aria-pressed') ?? (typeof el.checked === 'boolean' ? String(el.checked) : null) ?? (/^(checked|on)$/.test(el.dataset.state || '') ? 'true' : 'false')) === 'true';
    add(el, 'switch', SWITCH, nameOf(el), { value: on ? 'on' : 'off', click_label: !vis(el) });
  }
  for (const el of document.querySelectorAll('select')) {
    if (!vis(el) || el.multiple) continue;
    const opts = [...el.options], t = o => (o.text || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    add(el, 'select', 'select', nameOf(el), { value: opts[el.selectedIndex] ? t(opts[el.selectedIndex]) : '', options: opts.map(t), at: el.selectedIndex, off: opts.map(o => o.disabled || o.value === '' || (o.parentElement.tagName === 'OPTGROUP' && o.parentElement.disabled)) });
  }
  const taken = new Set();
  const group = (box, items, isOn) => {
    items = items.filter(x => !taken.has(x) && (vis(x) || !!(x.labels?.[0] && vis(x.labels[0]))));
    if (items.length < 2 || items.length > 8) return;
    const optName = x => clean(x.getAttribute('aria-label') || (x.tagName === 'INPUT' ? ((x.labels?.[0] || x.closest('label')) ? words(x.labels?.[0] || x.closest('label')) : '') : text(x)) || x.getAttribute('title') || '').slice(0, 40);
    const names = items.map(optName);
    if (names.some(n => !n) || new Set(names).size < names.length) return;
    items.forEach(x => taken.add(x));
    const field = box.closest('fieldset'), legend = field && field.querySelector('legend');
    const prev = box.previousElementSibling, near = prev && /^(LABEL|LEGEND|H[1-6]|SPAN|P|DT)$/.test(prev.tagName) ? words(prev) : '';
    const at = items.findIndex(isOn);
    const i = add(items[0], 'group', '[role=radiogroup], input[type=radio], button[aria-pressed]', clean(box.getAttribute('aria-label') || byId(box) || (legend ? words(legend) : '') || (near.length <= 40 ? near : '')), { value: at >= 0 ? names[at] : '', options: names, at, off: items.map(off), click_label: items.map(x => !vis(x)) });
    if (i >= 0) items.forEach((x, j) => { x.dataset.srsetopt = `${i}:${j}`; });
  };
  for (const box of document.querySelectorAll('[role=radiogroup]')) group(box, [...box.querySelectorAll('[role=radio], input[type=radio]')], x => x.getAttribute('aria-checked') === 'true' || x.checked === true);
  const radios = new Map();
  for (const r of document.querySelectorAll('input[type=radio][name]')) { if (taken.has(r)) continue; const k = (r.form ? [...document.forms].indexOf(r.form) : -1) + '|' + r.name; (radios.get(k) || radios.set(k, []).get(k)).push(r); }
  for (const list of radios.values()) group(list[0].closest('fieldset, [role=group]') || list[0].closest('label')?.parentElement || list[0].parentElement, list, x => x.checked);
  for (const box of new Set([...document.querySelectorAll('button[aria-pressed], [role=button][aria-pressed]')].filter(b => vis(b) && !taken.has(b)).map(b => b.parentElement))) {
    const kids = [...box.children].filter(vis);
    if (kids.length >= 2 && kids.every(k => k.hasAttribute('aria-pressed')) && kids.filter(k => k.getAttribute('aria-pressed') === 'true').length === 1) group(box, kids, x => x.getAttribute('aria-pressed') === 'true');
  }
  // Two controls of one kind with one name cannot be told apart after a reload.
  for (const c of out) c.dupe = out.some(o => o !== c && o.kind === c.kind && o.name === c.name);
  return out;
};
// The buttons in view that open the settings, and whether each one shows that it is open.
const FIND_SETTING_OPENERS = ([sel, openerSrc]) => {
  const O = new RegExp(openerSrc, 'i');
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  document.querySelectorAll('[data-srsetopen]').forEach(x => { delete x.dataset.srsetopen; });
  const out = [];
  for (const el of document.querySelectorAll(sel)) {
    if (!vis(el) || el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
    const name = (el.getAttribute('aria-label') || el.getAttribute('title') || (el.innerText || '').replace(/\s+/g, ' ').trim()).slice(0, 40);
    // A link to another page is not an opener: that page is explored as a page of its own.
    const link = el.closest('a[href]');
    if (!O.test(name) || (el.type === 'submit' && el.closest('form')) || (link && !/^(#|javascript:|)$/i.test((link.getAttribute('href') || '').trim()))) continue;
    el.dataset.srsetopen = String(out.length);
    out.push({ i: out.length, name, open: el.getAttribute('aria-expanded') === 'true' || el.getAttribute('aria-selected') === 'true' || (el.tagName === 'SUMMARY' && !!el.parentElement.open) });
  }
  return out;
};
const settingRows = [];
const seenSettings = new Set(), seenOpeners = new Set(), listedSkips = new Map();
async function settingsPass(url, width, routeId) {
  const where = new URL(url).pathname + new URL(url).hash;
  const signedIn = ctx.mode !== 'none';
  const find = () => page.evaluate(FIND_SETTINGS, [SETTING_PLACE.source, MEDIA_NAME.source, FILTER_NAME.source, SAVE_NAME.source]).catch(() => []);
  const openers = async () => (await page.evaluate(FIND_SETTING_OPENERS, [CONTROLS, SETTING_OPENER.source]).catch(() => [])).filter(o => !DANGER.test(o.name) && !ACCOUNT_NAME.test(o.name) && !neverTouch(o.name) && !heldBy(limits, o.name));
  const same = (a, b) => a.kind === b.kind && a.name === b.name;
  const risky = t => DANGER.test(t) || ACCOUNT_NAME.test(t) || OPTION_RISK.test(t) || !!heldBy(limits, t);
  // Many apps save a setting with a request sent a moment after the change. A reload that cuts that
  // request off would make a kept setting look lost, so every reload waits for the requests that
  // started since the last change (up to 4 seconds).
  const live = new Set();
  const began = r => live.add(r), ended = r => live.delete(r);
  const quiet = async () => { for (let t = Date.now(), calm = 0; Date.now() - t < 4000 && calm < 2;) { calm = live.size ? 0 : calm + 1; await page.waitForTimeout(150); } };
  // Load the page again the way a user would: the address it is on now, not the one it started on.
  const reload = async () => { await quiet(); await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null); await settle(page, { timeout: 6000 }); };
  // With the owner's yes a Save button is pressed, and some apps then go to another page. So the
  // reload there starts from the address the setting was on.
  const reloadAt = async at => { await quiet(); if (normUrl(page.url()) !== normUrl(at)) await page.goto(at, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null); await reload(); };
  // Press the Save button a control sits with (only with --use). c comes from the latest find(), so its mark is fresh.
  const pressSave = async c => {
    if (!c || !c.save_button) return false;
    live.clear();
    const ok = await page.click(`[data-srsetsave="${c.save_button.i}"]`, { timeout: 3000 }).then(() => true).catch(() => false);
    await page.waitForTimeout(300);
    await settle(page, { timeout: 4000 });
    return ok;
  };
  const openUp = async name => {
    const o = (await openers()).find(x => x.name === name);
    if (!o) return false;
    if (o.open) return true;
    const ok = await page.click(`[data-srsetopen="${o.i}"]`, { timeout: 3000 }).then(() => true).catch(() => false);
    await page.waitForTimeout(300);
    return ok;
  };
  // Find a control again by its kind and name (never by an old mark). When it is not in view and it
  // sits behind an opener, open that first: a reload closes most panels, and some apps keep them open.
  const locate = async (s, opener) => {
    const pick = list => list.find(x => same(x, s) && !x.dupe) || (s.id ? list.find(x => x.kind === s.kind && x.id === s.id) : null) || null;
    let c = pick(await find());
    if (!c && opener && await openUp(opener)) {
      c = pick(await find());
      // A panel that takes its time to open gets one longer wait.
      if (!c) { await settle(page, { timeout: 2500 }); c = pick(await find()); }
    }
    return c;
  };
  // Put a control on another value (to: null), or on the value it had (to: that value).
  const act = async (c, to) => {
    const sel = `[data-srset="${c.i}"]`;
    if (c.kind === 'slider') {
      // An arrow key, as a user would. A native slider that did not land right is then set to the exact value.
      const n = Number(c.value), up = to === null ? n + c.step <= c.max : Number(to) > n;
      const want = to === null ? String(up ? n + c.step : n - c.step) : to;
      await page.focus(sel, { timeout: 2000 }).catch(() => {});
      await page.keyboard.press(up ? 'ArrowUp' : 'ArrowDown').catch(() => {});
      const got = await page.evaluate(s2 => { const el = document.querySelector(s2); return el ? String(el.matches('input') ? el.value : el.getAttribute('aria-valuenow')) : null; }, sel).catch(() => null);
      if (c.native && (to === null ? got === c.value : got !== to)) await page.evaluate(([s2, v]) => { const el = document.querySelector(s2); if (!el) return; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, want]).catch(() => {});
      await page.evaluate(s2 => { const el = document.querySelector(s2); if (el) el.blur(); }, sel).catch(() => {});
      return true;
    }
    const press = (s2, viaLabel) => viaLabel
      ? page.evaluate(s3 => { const el = document.querySelector(s3); const l = el && (el.labels?.[0] || el.closest('label')); if (l) l.click(); return !!l; }, s2).catch(() => false)
      : page.click(s2, { timeout: 3000 }).then(() => true).catch(() => false);
    if (c.kind === 'switch') return press(sel, c.click_label);
    const j = to === null ? c.pick : c.options.indexOf(to);
    if (j < 0) return false;
    if (c.kind === 'select') return page.selectOption(sel, { index: j }, { timeout: 3000 }).then(() => true).catch(() => false);
    return press(`[data-srsetopt="${c.i}:${j}"]`, c.click_label[j]);
  };
  // The option to pick: the next one after the selected one that is safe to pick.
  // With the owner's yes the never list was already read against every option, so any other option will do.
  const choose = c => { for (let k = 1; k < c.options.length; k++) { const j = (c.at + k) % c.options.length; if (!c.off[j] && c.options[j] && (USE ? !heldBy(limits, c.options[j]) && !costsIn(c.options[j]).length : !risky(c.options[j]))) return j; } return -1; };
  const shoot = async (c, row, key, tag) => {
    const file = `E${String(++shotN).padStart(3, '0')}-${routeId}-setting-${row.name.replace(/[^a-z0-9]+/gi, '-').slice(0, 20)}-${tag}.png`;
    await page.locator(c.kind === 'group' ? `[data-srsetopt="${c.i}:0"]` : `[data-srset="${c.i}"]`).first().scrollIntoViewIfNeeded({ timeout: 1500 }).catch(() => {});
    if (await page.screenshot({ path: join(outDir, file) }).then(() => true).catch(() => false)) row.shots[key] = file; else shotN--;
  };

  const first = await find();
  const title = await page.title().catch(() => '');
  page.on('request', began); page.on('requestfinished', ended); page.on('requestfailed', ended);
  // A Settings button in the top bar is on every page: what it opens is read on the first page only.
  const scopes = [{ opener: null }, ...(await openers()).filter(o => !o.open && !seenOpeners.has(o.name)).slice(0, 2).map(o => ({ opener: o.name }))];
  let fresh = false, touched = false, changedHere = 0, restoredAt = 0;
  // The first value is read on a page that has just loaded, so "back to that value" means reset.
  const load = async () => { if (normUrl(page.url()) !== normUrl(url)) await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null); await reload(); fresh = true; touched = true; };
  for (const scope of scopes) {
    let list = first;
    if (scope.opener) {
      // What the opener adds to the screen: read the controls before and after the click.
      await load();
      const base = await find();
      const from = page.url();
      if (!(await openUp(scope.opener))) continue;
      await settle(page, { timeout: 2500 });
      if (normUrl(page.url()) !== normUrl(from)) { fresh = false; continue; } // it went to another page: that page is explored on its own
      list = (await find()).filter(n => !base.some(b => same(b, n)));
      seenOpeners.add(scope.opener);
    }
    for (const s of list) {
      const key = `${s.kind}|${s.name}|${(s.options || []).join(',')}`;
      if (seenSettings.has(key)) continue; // the same control on an earlier page was already tried
      const row = { page: local(url), width, opener: scope.opener, place: s.place || (scope.opener ? '' : s.page ? 'a settings page' : ''), name: s.name || '(no name)', kind: s.kind, before: s.value, changed_to: null, after_reload: null, kept: null, final: null, restored: null, changed: false, errors: [], shots: {}, skipped: null };
      const inPlace = !!s.place || s.page || !!scope.opener;
      const display = PREF_NAME.test(s.name) || LOOK_NAME.test(s.name) || (s.kind === 'group' && s.options.every(o => LOOK_OPTION.test(o)));
      // A switch on a plain "Settings" screen may do anything ("Maintenance mode"), so there only a
      // control named for a display setting is changed. On a "Display settings" panel all of them are.
      const around = `${s.place} ${scope.opener || ''} ${s.page ? `${title} ${where}` : ''}`;
      const displayPlace = DISPLAY_PLACE.test(around) && !ACCOUNT_AREA.test(around);
      const save = s.save || (scope.opener ? s.save_near : null);
      const ruledOut = heldBy(limits, s.name);
      // What no yes covers: its own name, its options, the heading it sits under, the page, the button that opened it.
      const never = neverTouch(`${s.name} ${(s.options || []).join(' ')}`) || neverTouch(s.section) || neverTouch(s.place) || (s.page ? neverTouch(`${title} ${where}`) : null) || neverTouch(scope.opener || '') || (save ? neverTouch(save) : null);
      const priced = costsIn(`${s.name} ${save || ''}`);
      if (ruledOut) { row.skipped = holdText(ruledOut); Object.assign(row, holdFields(ruledOut)); }
      else if (USE && never) { row.skipped = `never touched: ${never}`; row.never = never; }
      else if (s.disabled) row.skipped = 'disabled';
      else if (s.media) row.skipped = 'a media control (seek, volume, playback), not a setting';
      else if (s.filter) row.skipped = 'a filter, sort or search control, not a setting';
      else if (ITEM_ACTION.test(s.name) || (s.rows >= 3 && (s.rows_repeat || !inPlace))) row.skipped = 'on every row of a list, or changes one of the user\'s items: not a setting';
      else if (USE && priced.length && !costOk(limits, s.name)) { row.skipped = `shows a cost (${priced[0].text}): stop and ask the owner in the chat before skipping it`; row.ask = askSetting(s.name, priced[0].text); }
      else if (USE && ACTS_NOW.test(s.name)) row.skipped = 'acts for other people the moment it is on (it publishes, sends or replies): needs its own yes';
      // With the owner's yes every setting on a settings page is tried, whatever its name, apart from
      // the never list above. Without it: only what today's rules allow.
      else if (!USE && DANGER.test(s.name)) row.skipped = 'risky word';
      else if (!USE && (ACCOUNT_NAME.test(s.name) || OPTION_RISK.test(s.name))) row.skipped = 'an account-wide or risky setting: needs its own yes';
      else if (USE && !inPlace && (DANGER.test(s.name) || ACCOUNT_NAME.test(s.name) || OPTION_RISK.test(s.name))) row.skipped = 'an account-wide or risky setting that is not on a settings page: needs its own yes';
      // Only a slider, a switch or a dropdown counts by its name alone. A row of options named "Theme"
      // in a top bar is left to the option check above.
      else if (!inPlace && !(s.kind !== 'group' && PREF_NAME.test(s.name))) row.skipped = 'not on a settings panel or page';
      else if (!s.name) row.skipped = 'no name: it could not be found again after a reload';
      else if (s.dupe) row.skipped = 'another control here has the same name: they could not be told apart after a reload';
      else if (save && !USE) row.skipped = `sits with a "${save}" button: a change that is not saved is meant to reset, and "${save}" is never pressed`;
      else if (save && !(s.save_button && s.save_button.plain)) row.skipped = `sits with a "${save}" button, and that is not a plain Save: left alone`;
      else if (!USE && !display && (signedIn || !displayPlace)) row.skipped = `${signedIn ? 'signed in' : 'on a settings screen that is not about display'}, and not named for a display setting: needs its own yes`;
      else if (!USE && never) { row.skipped = `never touched: ${never}`; row.never = never; }
      else if (changedHere >= (USE ? MAX_SETTINGS_USE : MAX_SETTINGS)) row.skipped = 'page limit reached';
      let cur = null;
      if (!row.skipped) {
        if (!fresh) await load();
        cur = await locate(s, scope.opener);
        if (!cur) row.skipped = 'not found once the page had loaded again';
        else if (cur.kind === 'select' || cur.kind === 'group') {
          cur.pick = choose(cur);
          if (cur.at < 0 || !cur.value) row.skipped = 'nothing was selected before: it could not be put back';
          else if (USE ? !!heldBy(limits, cur.value) : risky(cur.value)) row.skipped = 'its selected option has risky or account-wide words: needs its own yes';
          else if (cur.pick < 0) row.skipped = 'no other option that is safe to pick';
        }
      }
      if (row.skipped) {
        // List each control that was left alone once, and at most 8 per reason on one page: a table
        // with a checkbox on every row would fill the list.
        const once = `${key}|${row.skipped}`, per = `${row.page}|${row.skipped}`;
        if (listedSkips.has(once) || (listedSkips.get(per) || 0) >= 8) continue;
        listedSkips.set(once, 1); listedSkips.set(per, (listedSkips.get(per) || 0) + 1);
        settingRows.push(row);
        continue;
      }
      settingRows.push(row);
      seenSettings.add(key);
      row.before = cur.value;
      errs = []; live.clear();
      const did = await act(cur, null);
      await settle(page, { timeout: 3000 });
      const now = await locate(s, scope.opener);
      row.errors = [...new Set(errs)].slice(0, 5);
      if (now && now.value === cur.value) { row.skipped = did ? 'changing it did not change its value' : 'could not be changed (covered or moved)'; row.final = now.value; continue; }
      row.changed = true; changedHere++;
      row.changed_to = now ? now.value : 'unknown (the control went away)';
      if (now) await shoot(now, row, 'changed', 'changed');
      // With the owner's yes a setting that is saved with a Save button is saved: change, Save, reload, read.
      const at = page.url();
      const withSave = USE && !!save;
      if (withSave) {
        row.saved_with = save; row.saves = 0;
        if (await pressSave(now)) row.saves++; else row.note = `"${save}" could not be pressed, so the change was not saved`;
        row.errors = [...new Set([...row.errors, ...errs])].slice(0, 5);
      }
      if (USE) await reloadAt(at); else await reload();
      let end = await locate(s, scope.opener);
      // It shows the old value: some apps fetch the saved settings a moment after the page loads, so read once more.
      if (end && end.value === row.before) { await page.waitForTimeout(1200); end = await locate(s, scope.opener) || end; }
      row.after_reload = end ? end.value : null;
      if (!end) row.note = 'not found again after the reload';
      else if (end.value === row.before) {
        // The reload reset it: that is the finding, and there is nothing left to put back.
        // (A Save that could not be pressed saved nothing: the reset says nothing then.)
        if (withSave && !row.saves) row.kept = null;
        else if (now) { row.kept = false; await shoot(end, row, 'after_reload', 'reloaded'); }
        else row.note = 'the control went away after the change, so what it was changed to is not known';
        if (USE) row.back_confirmed = true;
      } else if (USE) {
        row.kept = now && end.value === now.value ? true : null;
        if (row.kept === null) row.note = now ? `after the reload it showed "${end.value}": neither the old value nor the new one` : 'the control went away after the change, so what it was changed to is not known';
        // Put it back, save it when it is saved with a button, load the page again and read it: it is
        // back only when a fresh load says so. One more try when it is not.
        const back = () => !!end && end.value === row.before;
        const putBack = async () => {
          live.clear();
          await act(end, row.before);
          await page.waitForTimeout(400);
          if (withSave) { const c = await locate(s, scope.opener); if (await pressSave(c || end)) row.saves++; } else await settle(page, { timeout: 3000 });
          await reloadAt(at);
          end = await locate(s, scope.opener);
          if (end && !back()) { await page.waitForTimeout(1200); end = await locate(s, scope.opener) || end; }
        };
        await putBack();
        if (end && !back()) await putBack();
        row.back_confirmed = back();
        restoredAt = Date.now();
      } else {
        row.kept = now && end.value === now.value ? true : null;
        if (row.kept === null) row.note = now ? `after the reload it showed "${end.value}": neither the old value nor the new one` : 'the control went away after the change, so what it was changed to is not known';
        // Put it back. A slow page gets a second read, then a second try, then a reload.
        const back = () => !!end && end.value === row.before;
        const again = async () => { live.clear(); await act(end, row.before); await page.waitForTimeout(400); end = await locate(s, scope.opener); };
        await again();
        if (end && !back()) { await settle(page, { timeout: 3000 }); end = await locate(s, scope.opener); }
        if (end && !back()) { await again(); await settle(page, { timeout: 3000 }); end = await locate(s, scope.opener); }
        if (!back()) { await reload(); end = await locate(s, scope.opener); if (back()) row.back_after_reload = true; }
        restoredAt = Date.now();
      }
      row.final = end ? end.value : 'unknown';
      row.restored = !!end && end.value === row.before;
      if (!row.restored) lead('setting-not-restored', `The setting "${row.name}"${scope.opener ? ` in "${scope.opener}"` : ''} could not be put back${end ? '' : ': it could not be found again after the reload'}. It was ${row.before}, was changed to ${row.changed_to}, and is now ${end ? end.value : 'in an unknown state'}. Tell the owner and list it in Left behind`, url, width, row.shots.changed, { group: `setting-left|${row.name}` });
      // One lead per screen: a save that fails often fails for every setting, and a late answer may belong to the setting before.
      if (row.errors.length) lead('error-on-click', `Changing the setting "${row.name}" caused ${row.errors.length} error(s): ${row.errors[0]}`, url, width, row.shots.changed, { group: `setting-errors|${local(url)}` });
    }
  }
  // One lead per screen: the settings that showed their old value again after the reload.
  const read = settingRows.filter(r => r.page === local(url) && r.changed && r.kept !== null);
  const lost = read.filter(r => r.kept === false);
  if (lost.length) {
    const names = lost.map(r => `${r.name}${r.saved_with ? ` (after "${r.saved_with}")` : ''}`);
    lead('setting-not-kept', `${lost.length} of ${read.length} setting${read.length === 1 ? '' : 's'} reset after a reload: ${names.slice(0, 6).join(', ')}${names.length > 6 ? ` and ${names.length - 6} more` : ''}${lost.length === read.length ? '. None is kept: check whether the leaders offer presets or saved profiles, and add that to Missing.' : ''}`, url, width, lost[0].shots.after_reload || lost[0].shots.changed || null,
      { group: `settings|${local(url)}`, detail: { tried: read.length, reset: lost.length, none_kept: lost.length === read.length, settings: lost.map(r => ({ name: r.name, kind: r.kind, opener: r.opener, before: r.before, changed_to: r.changed_to, after_reload: r.after_reload })) } });
  }
  // Leave the page as the next check expects it: on its own address, panels closed, controls marked.
  // A setting put back a moment ago gets the time to be saved first.
  if (touched) { if (Date.now() - restoredAt < 1500) await settle(page, { timeout: 2000 }); await load(); await markControls(); }
  page.off('request', began); page.off('requestfinished', ended); page.off('requestfailed', ended);
}
// ---- Two controls that open the same thing ------------------------------------------------------
// The menu or list that is open right now: its label and the names of its options. Dialogs do not
// count: two ways into one dialog (a button and an empty-state link) are normal.
const MENU_OF = (layers) => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const layer = [...document.querySelectorAll(layers)].filter(l => vis(l) && !l.matches('[role=dialog], [role=alertdialog], dialog, [aria-modal=true]')).pop();
  if (!layer) return null;
  let items = [...layer.querySelectorAll('[role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=option], [role=radio]')].filter(vis);
  if (items.length < 2 && layer.matches('[role=menu], [role=listbox]')) items = [...layer.querySelectorAll('li, button, a')].filter(x => vis(x) && !x.querySelector('li, button, a'));
  const options = [...new Set(items.map(i => (text(i) || i.getAttribute('aria-label') || '').replace(/\s+/g, ' ').slice(0, 40).toLowerCase()).filter(Boolean))];
  if (options.length < 2) return null;
  if (!layer.dataset.srmenu) { window.__srMenuN = (window.__srMenuN || 0) + 1; layer.dataset.srmenu = 'u' + window.__srMenuN; }
  const by = (layer.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)).filter(Boolean).map(text).join(' ');
  return { id: layer.dataset.srmenu, label: (layer.getAttribute('aria-label') || by || '').slice(0, 40), options, shown: items.slice(0, 5).map(i => text(i).slice(0, 30)) };
};
// The list a control repeats in, if any: a row menu on every row of a table is one control, not many.
const ROW_OF = (sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const sig = x => x.tagName + '.' + [...x.classList].sort().join('.');
  for (let x = el.parentElement, d = 0; x && x.parentElement && d < 5; x = x.parentElement, d++) {
    const sibs = [...x.parentElement.children].filter(k => k !== x && sig(k) === sig(x) && [...k.querySelectorAll(el.tagName)].some(b => sig(b) === sig(el)));
    if (sibs.length >= 2) { if (!x.parentElement.dataset.srrow) { window.__srRowN = (window.__srRowN || 0) + 1; x.parentElement.dataset.srrow = 'r' + window.__srRowN; } return x.parentElement.dataset.srrow; }
  }
  return null;
};
// ---- Fields with no visible label ---------------------------------------------------------------
// Every text field on the page, with what names it for a sighted user right now.
const FIND_FIELDS = () => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const FIELD = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]):not([type=range]):not([type=color]), textarea';
  const all = [...document.querySelectorAll(FIELD)].filter(el => vis(el) && !el.disabled && !el.readOnly && !el.closest('[role=dialog], dialog, [aria-hidden="true"]'));
  document.querySelectorAll('[data-srf]').forEach(el => { delete el.dataset.srf; });
  const out = [];
  all.forEach((el, i) => {
    el.dataset.srf = String(i);
    const r = el.getBoundingClientRect();
    const hint = (el.getAttribute('placeholder') || el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('name') || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const form = el.closest('form') || el.parentElement.parentElement || el.parentElement;
    const peers = [...form.querySelectorAll(FIELD)].filter(vis);
    const search = el.type === 'search' || el.getAttribute('role') === 'searchbox' || !!el.closest('[role=search]') || /search|find|filter/i.test(`${hint} ${el.id} ${el.name || ''}`);
    // A lone box with a send button (a message box, a subscribe box) is named by that button.
    const lone = peers.length === 1 && (el.tagName === 'TEXTAREA' || !!form.querySelector('button, [role=button], input[type=submit]'));
    const signIn = !!form.querySelector('input[type=password]') || el.type === 'password' || /login|sign-?in|signin|log-?in/i.test(location.pathname + location.hash);
    // A label next to the field: its own <label>, the text it is labelled by, or plain text that sits
    // right above it or to its left. Text that lies over the box (a floating label) is noted apart.
    const lab = (el.labels && [...el.labels].find(l => vis(l) && text(l))) || null;
    const by = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)).filter(x => x && vis(x) && text(x))[0] || null;
    const over = b => b.left < r.right - 4 && b.right > r.left + 4 && b.top < r.bottom - 2 && b.bottom > r.top + 2;
    let beside = false, floating = null;
    for (const cand of [lab, by].filter(Boolean)) {
      // The label's own words, not the field it wraps.
      const range = document.createRange();
      const node = [...cand.childNodes].find(n => n.nodeType === 3 && n.textContent.trim()) || [...cand.querySelectorAll('*')].find(x => !x.contains(el) && x !== el && vis(x) && text(x)) || cand;
      range.selectNodeContents(node);
      const b = range.getBoundingClientRect();
      if (b.width < 2) continue;
      if (over(b)) floating = text(node.nodeType === 3 ? node.parentElement : node).replace(el.value || '\u0000', '').slice(0, 40) || 'label'; else beside = true;
    }
    if (!beside && !floating) {
      // Plain text near the field that is not tied to it in the code.
      const scope = el.closest('form, fieldset, section, main, [class*=field i], [class*=form i]') || document.body;
      const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let t = walker.nextNode(); t; t = walker.nextNode()) {
        const words = t.textContent.replace(/\s+/g, ' ').trim();
        const p = t.parentElement;
        if (words.length < 2 || !p || !vis(p) || p === el || p.closest('button, [role=button], a, option, script, style')) continue;
        range.selectNodeContents(t);
        const b = range.getBoundingClientRect();
        if (b.width < 2) continue;
        if (over(b)) { floating = words.slice(0, 40); break; }
        const above = b.bottom <= r.top + 2 && r.top - b.bottom <= 28 && b.left < r.right && b.right > r.left - 4 && b.left >= r.left - 12;
        const left = b.right <= r.left + 2 && r.left - b.right <= 160 && b.top < r.bottom && b.bottom > r.top;
        if (above || left) { beside = true; break; }
      }
    }
    out.push({ i, hint, kind: el.tagName === 'TEXTAREA' ? 'text area' : el.type || 'text', beside, floating, search, lone, signIn, empty: !el.value });
  });
  return out;
};
// After 1 character was typed into the field: is anything still naming it? Words above the typed
// text inside the box, or right above the box, that are not the typed text itself.
const LABEL_WHILE_TYPING = (i) => {
  const el = document.querySelector(`[data-srf="${i}"]`);
  if (!el) return null;
  const vis = x => { const r = x.getBoundingClientRect(); const s = getComputedStyle(x); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const seen = x => { for (let y = x; y && y !== document.documentElement; y = y.parentElement) if (Number(getComputedStyle(y).opacity) < 0.3) return false; return true; };
  const r = el.getBoundingClientRect();
  const scope = el.closest('form, fieldset, section, main, [class*=field i], [class*=form i]') || document.body;
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const words = t.textContent.replace(/\s+/g, ' ').trim();
    const p = t.parentElement;
    if (words.length < 2 || !p || !vis(p) || !seen(p) || p.closest('button, [role=button], a, option, script, style, [role=alert], [class*=error i], [class*=hint i], [class*=help i]')) continue;
    range.selectNodeContents(t);
    const b = range.getBoundingClientRect();
    if (b.width < 2 || b.height < 4) continue;
    // In the upper part of the box or just above it, and lined up with it.
    if (b.left < r.right && b.right > r.left && b.left >= r.left - 12 && b.bottom > r.top - 28 && b.top < r.top + r.height * 0.6) return words.slice(0, 40);
  }
  return null;
};
const fieldRows = [];
async function labelPass(url, width) {
  const fields = await page.evaluate(FIND_FIELDS).catch(() => []);
  const unlabeled = [];
  for (const f of fields) {
    f.hint = f.hint || f.floating || '';
    const row = { page: local(url), field: f.hint || f.kind, kind: f.kind, label: null, typed: false };
    fieldRows.push(row);
    if (f.beside) { row.label = 'a label next to the field'; continue; }
    if (f.search || f.lone) { row.label = f.search ? 'a search box: a hint is enough' : 'a lone box named by its button'; continue; }
    // Type 1 character and look. On a live app only into sign-in fields that are empty (search
    // fields were handled above), and Enter is never pressed.
    const mayType = f.empty && f.kind !== 'date' && f.kind !== 'time' && f.kind !== 'number' && (!remote || f.signIn);
    if (mayType) {
      const sel = `[data-srf="${f.i}"]`;
      const ok = await page.focus(sel, { timeout: 2000 }).then(() => true).catch(() => false);
      if (ok) {
        await page.keyboard.type('a').catch(() => {});
        await page.waitForTimeout(350);
        const still = await page.evaluate(LABEL_WHILE_TYPING, f.i).catch(() => null);
        await page.keyboard.press('Backspace').catch(() => {});
        await page.evaluate(s2 => { const el = document.querySelector(s2); if (el) { if (el.value) el.value = ''; el.blur(); } }, sel).catch(() => {});
        await page.waitForTimeout(150);
        row.typed = true;
        if (still) { row.label = `a floating label: "${still}" stays in view while typing`; continue; }
        row.label = null;
        unlabeled.push({ ...f, why: f.floating ? `"${f.floating}" goes away once something is typed` : 'only a hint inside the box, which goes away once something is typed' });
        continue;
      }
    }
    // Not typed into: text lying over the box is taken as a floating label, and said so.
    if (f.floating) { row.label = `text over the box ("${f.floating}"), taken as a floating label: not checked by typing`; continue; }
    unlabeled.push({ ...f, why: 'only a hint inside the box, which goes away once something is typed' });
  }
  if (!unlabeled.length) return;
  const names = unlabeled.map(f => `"${f.hint || f.kind}"`);
  const shot = `E${String(++shotN).padStart(3, '0')}-unlabeled-field.png`;
  const ok = await page.locator(`[data-srf="${unlabeled[0].i}"]`).first().evaluate(el => (el.closest('form') || el.parentElement).scrollIntoView({ block: 'center' })).then(() => page.screenshot({ path: join(outDir, shot) })).then(() => true).catch(() => false);
  lead('unlabeled-field', `${unlabeled.length === 1 ? 'A field has' : `${unlabeled.length} fields have`} no visible label: ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` and ${names.length - 4} more` : ''}. ${unlabeled[0].why.charAt(0).toUpperCase() + unlabeled[0].why.slice(1)}`, url, width, ok ? shot : null,
    { group: 'unlabeled-field', detail: { count: unlabeled.length, fields: unlabeled.slice(0, 8).map(f => ({ field: f.hint || f.kind, kind: f.kind, why: f.why })) } });
}
// ---- Motion quality (new in 0.11) ---------------------------------------------------------------
// How long the script waits, at most, for an opening and for a closing to play out. Up to 200ms of the
// closing wait replaces the pause that was already there, so one opened thing costs at most 700ms more.
const OPEN_CAP = 450, CLOSE_CAP = 450;
// Runs in the page just before a click (phase "open") or before Escape (phase "close"). It watches the
// page until the motion is over and keeps what it saw in window.__srMo. MOTION_READ waits for the result.
//   - Animations: document.getAnimations() on every frame and on transitionrun / animationstart. Each
//     one is read the first time it is seen (it is gone once it ends): target, duration, delay, easing,
//     properties. The ones that ran before the click (a spinner, a hover) are left out.
//   - What opened: every element in view is listed before the click and again at the end. The ones that
//     are new, with their parent not new, are what opened. Only animations on them, inside them or on
//     their backdrop count.
//   - Long tasks: a PerformanceObserver. The script's own work on each frame is timed and taken off.
//   - Content pushed: the boxes of up to 80 pieces of content before, on each frame of an animation of
//     a layout property, and at the end.
// It stops 2 frames after the click when nothing on the page changed, so a dead control costs no wait.
const MOTION_ARM = ([phase, sel, cap]) => {
  const old = window.__srMo;
  if (old && old.stop) old.stop();
  window.__srMo = null;
  if (phase === 'close' && !(old && old.cores && old.cores.some(c => c.isConnected))) return false;
  const now = () => performance.now(), vw = innerWidth, vh = innerHeight;
  const LOADER = '[role=progressbar], [aria-busy="true"], [class*=spinner i], [class*=loading i], [class*=loader i], [class*=skeleton i], [class*=shimmer i], [class*=progress i], [class*=countdown i], [class*=timer i]';
  const MOVES = /^(transform|translate|scale|top|left|right|bottom|inset(-.+)?|width|height|(max|min)-(width|height)|margin(-.+)?|padding(-.+)?|flex-basis|grid-template(-.+)?)$/;
  const LAYOUT = /^(top|left|right|bottom|inset(-.+)?|width|height|(max|min)-(width|height)|margin(-.+)?|padding(-.+)?|flex-basis|grid-template(-.+)?)$/;
  const moves = r => r.props.some(p => MOVES.test(p));
  const isLinear = e => /^(linear|cubic-bezier\(0,0,1,1\))$/.test(String(e || '').replace(/\s+/g, ''));
  const is = (el, q) => { try { return el.matches(q); } catch (e) { return false; } };
  const area = el => { const r = el.getBoundingClientRect(); return r.width * r.height; };
  const box = el => { const r = el.getBoundingClientRect(); return [r.left + scrollX, r.top + scrollY, r.width, r.height]; };
  const gap = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]), Math.abs(a[3] - b[3]));
  const say = el => `${el.tagName.toLowerCase()} "${(el.innerText || el.getAttribute('aria-label') || el.getAttribute('alt') || '').replace(/\s+/g, ' ').trim().slice(0, 30)}"`;
  // Every element a person can see in the viewport right now. A box with no size that clips its
  // content (a closed accordion) hides everything inside it, and so does opacity near 0.
  const seen = () => {
    const set = new Set();
    let n = 0;
    const go = (el, op) => {
      if (++n > 8000) return;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse' || (el.checkVisibility && !el.checkVisibility())) return;
      op *= Number(cs.opacity);
      if (op < 0.05) return;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) { if (cs.display !== 'contents' && (cs.overflowX !== 'visible' || cs.overflowY !== 'visible')) return; }
      else if (r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw) set.add(el);
      for (const k of el.children) go(k, op);
    };
    if (document.body) go(document.body, 1);
    return set;
  };
  const shown = el => {
    if (!el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.bottom <= 0 || r.right <= 0 || r.top >= vh || r.left >= vw) return false;
    let op = 1;
    for (let x = el; x && x.nodeType === 1; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.display === 'none' || cs.visibility === 'hidden') return false; op *= Number(cs.opacity); }
    return op >= 0.05;
  };
  const S = window.__srMo = { phase, t0: null, went: false, frames: 0, over: false, anims: new Map(), base: new Set(), tasks: [], scripts: [], own: [], muts: 0, lastMut: 0, styled: new Map(), pre: 0, scroll: [scrollX, scrollY],
    control: phase === 'open' ? document.querySelector(sel) : old.control, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches };
  S.done = new Promise(r => { S.resolve = r; });
  if (phase === 'open') {
    S.before = seen();
    const CONTENT = 'h1, h2, h3, h4, h5, h6, p, li, td, th, label, a, button, input, select, textarea, img, svg, video, canvas, [role=button]';
    const all = [...S.before].filter(el => el.matches(CONTENT) || [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1));
    const step = Math.max(1, Math.ceil(all.length / 80));
    S.sample = all.filter((_, i) => i % step === 0).map(el => ({ el, was: box(el), mid: [] }));
  } else {
    for (const k of ['roots', 'cores', 'scope', 'veil', 'kind', 'size']) S[k] = old[k];
    S.sample = old.sample.filter(x => x.el.isConnected).map(x => ({ el: x.el, was: box(x.el), mid: [] }));
  }
  const mine = el => !!S.control && (S.control === el || S.control.contains(el));
  // Read one animation the first time it is seen.
  const note = a => {
    if (S.base.has(a) || S.anims.has(a) || !a.effect || !a.effect.target) return;
    let t, kf;
    try { t = a.effect.getComputedTiming(); kf = a.effect.getKeyframes(); } catch (e) { return; }
    const el = a.effect.target;
    const props = a.transitionProperty ? [a.transitionProperty] : [...new Set(kf.flatMap(k => Object.keys(k)))].filter(k => !/^(offset|computedOffset|easing|composite)$/.test(k)).map(p => p.replace(/[A-Z]/g, m => '-' + m.toLowerCase()));
    // A transition keeps its easing on the effect. A CSS animation keeps it on each keyframe.
    const eases = a.transitionProperty || !isLinear(t.easing) ? [t.easing] : [...new Set(kf.slice(0, -1).map(k => k.easing))];
    // Linear only with 2 keyframes: many keyframes at a constant pace often hold an easing worked out by a script.
    S.anims.set(a, { el, pseudo: a.effect.pseudoElement || '', props, dur: Number(t.duration) || 0, end: Number.isFinite(t.endTime) ? t.endTime : Infinity, forever: t.iterations === Infinity, loop: Number(t.iterations) > 1, easing: eases.join(' / ') || 'linear',
      linear: eases.every(isLinear) && kf.length === 2, seen: now(), start: null, edges: null, area: area(el), own: mine(el), live: true });
  };
  const grab = () => {
    for (const a of document.getAnimations()) note(a);
    let layout = false, n = 0;
    for (const [a, r] of S.anims) {
      if (r.start === null && a.startTime !== null) r.start = Number(a.startTime);
      const was = r.live;
      r.live = a.playState === 'running' || a.pending;
      if ((!r.live && !was) || r.own) continue;
      if (r.live && r.props.some(p => LAYOUT.test(p))) layout = true;
      // How far the edges of the target travel while it animates, up to the frame after it ends.
      if (!moves(r) || ++n > 40) continue;
      const b = r.el.getBoundingClientRect();
      if (b.width < 1 || b.height < 1) continue;
      const e = r.edges || (r.edges = [[b.left, b.left], [b.top, b.top], [b.right, b.right], [b.bottom, b.bottom]]);
      [b.left, b.top, b.right, b.bottom].forEach((v, i) => { e[i][0] = Math.min(e[i][0], v); e[i][1] = Math.max(e[i][1], v); });
    }
    if (layout) for (const x of S.sample) if (x.mid.length < 40 && x.el.isConnected) x.mid.push(box(x.el));
  };
  // Long tasks, and the scripts that ran in each slow frame (long-animation-frame). A long task counts
  // as jank for the time the app's scripts ran in it. A frame that was slow to draw does not: a
  // headless browser draws without a graphics card, so drawing time here says little about a real screen.
  const tasks = l => { for (const e of l.getEntries ? l.getEntries() : l) S.tasks.push([e.startTime, e.duration]); };
  const scripts = l => { for (const e of l.getEntries ? l.getEntries() : l) for (const x of e.scripts || []) S.scripts.push([x.startTime, x.duration]); };
  let po = null, fo = null;
  try { po = new PerformanceObserver(tasks); po.observe({ type: 'longtask', buffered: false }); } catch (e) { po = null; }
  try { fo = new PerformanceObserver(scripts); fo.observe({ type: 'long-animation-frame', buffered: false }); } catch (e) { fo = null; }
  const mo = new MutationObserver(list => {
    const t = now();
    for (const m of list) {
      if ((m.type === 'attributes' && /^data-sr/.test(m.attributeName)) || mine(m.target)) continue;
      // Styles that a script already set on every frame before the click are the app's own motion, not this click's.
      if (S.t0 === null) { if (m.attributeName === 'style') S.pre++; continue; }
      S.muts++; S.lastMut = t;
      if (m.attributeName === 'style') { const s = S.styled.get(m.target) || { n: 0, first: t, last: t }; s.n++; s.last = t; S.styled.set(m.target, s); }
    }
  });
  mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true });
  const INPUT = ['pointerdown', 'mousedown', 'click', 'keydown'], STARTS = ['transitionrun', 'transitionstart', 'animationstart'];
  const onInput = e => {
    if (!e.isTrusted) return;
    if (S.t0 === null) { const t = now(); S.t0 = e.timeStamp > 0 && e.timeStamp <= t ? e.timeStamp : t; S.base = new Set(document.getAnimations()); S.backstop = setTimeout(finish, cap + 250); }
    if (e.type === 'click' || e.type === 'keydown') S.went = true;
  };
  const onStart = () => { if (S.t0 !== null && !S.over) { const a = now(); grab(); S.own.push([a, now()]); } };
  const collect = () => { try { if (po) tasks(po.takeRecords()); if (fo) scripts(fo.takeRecords()); } catch (e) {} };
  const stop = () => {
    S.over = true;
    cancelAnimationFrame(S.raf); clearTimeout(S.backstop); clearTimeout(S.late);
    collect();
    try { if (po) po.disconnect(); if (fo) fo.disconnect(); } catch (e) {}
    mo.disconnect();
    INPUT.forEach(t => removeEventListener(t, onInput, true)); STARTS.forEach(t => document.removeEventListener(t, onStart, true));
  };
  S.stop = () => { if (!S.done_) { stop(); S.done_ = true; S.resolve(null); } };
  const finish = () => {
    if (S.over) return;
    S.over = true;
    const end = now(), go = () => { if (S.done_) return; S.done_ = true; try { conclude(end); } catch (e) { stop(); S.resolve(null); } };
    collect();
    // The scripts of a slow frame are reported a moment after the frame: wait for them once.
    if (fo && S.tasks.length && !S.scripts.length) S.late = setTimeout(go, 60); else go();
  };
  const conclude = end => {
    stop();
    const out = { phase, input: S.t0 !== null, waited_ms: S.t0 === null ? 0 : Math.round(end - S.t0), reduced: S.reduced };
    if (S.t0 === null) return S.resolve(out);
    if (phase === 'open') {
      const after = seen(), before = S.before;
      const fresh = el => after.has(el) && !before.has(el);
      const scrolled = Math.abs(scrollX - S.scroll[0]) > 2 || Math.abs(scrollY - S.scroll[1]) > 2;
      const roots = scrolled ? [] : [...after].filter(el => fresh(el) && !(el.parentElement && fresh(el.parentElement)) && !mine(el)).filter(el => { const r = el.getBoundingClientRect(); return r.width >= 24 && r.height >= 16 && r.width * r.height >= 2400; });
      S.before = null;
      out.roots = roots.length;
      if (!roots.length) { S.cores = null; return S.resolve(out); }
      // When most of the page was drawn again, the new elements are the page, not something that opened over it.
      const redrawn = S.sample.length >= 4 && S.sample.filter(x => !x.el.isConnected).length > S.sample.length / 2;
      const big = el => { const r = el.getBoundingClientRect(); return r.width >= vw * 0.9 && r.height >= vh * 0.9; };
      const painted = el => { const cs = getComputedStyle(el), c = cs.backgroundColor.match(/[\d.]+/g) || []; return c.length === 3 || (c.length > 3 && Number(c[3]) > 0.02) || cs.backgroundImage !== 'none' || (!!cs.backdropFilter && cs.backdropFilter !== 'none'); };
      // Out of the page's flow, so it lies over the page: in the top layer, or fixed or absolute (itself, or a box between it and what opened).
      const floats = (el, top) => { if (is(el, ':modal') || is(el, ':popover-open')) return true; for (let x = el; x && x !== document.body; x = x.parentElement) { const p = getComputedStyle(x).position; if (p === 'fixed' || p === 'absolute') return true; if (x === top) break; } return false; };
      const rootOf = el => roots.find(r => r === el || r.contains(el)) || el;
      const hit = q => { for (const r of roots) { const x = r.matches(q) ? r : [...r.querySelectorAll(q)].find(y => after.has(y)); if (x) return x; } return null; };
      const tab = !!S.control && S.control.getAttribute('role') === 'tab';
      const dialog = hit('[role=dialog], [role=alertdialog], [aria-modal=true], dialog');
      const menu = dialog ? null : hit('[role=menu], [role=listbox], [role=tooltip], [role=tree], [popover]');
      const largest = roots.slice().sort((a, b) => area(b) - area(a))[0];
      let surface = dialog || menu || largest, veil = null;
      // A full-screen layer with a card in it and no roles: the card is the surface, the layer its backdrop.
      if (!dialog && !menu && !tab && !redrawn && big(largest) && floats(largest, largest)) {
        const card = [...largest.querySelectorAll('*')].filter(x => after.has(x) && !big(x) && area(x) >= vw * vh * 0.04 && painted(x)).sort((a, b) => area(b) - area(a))[0];
        if (card) { surface = card; veil = largest; }
      }
      if (!veil && !redrawn) veil = [...after].find(x => fresh(x) && x !== surface && !surface.contains(x) && big(x) && painted(x) && floats(x, x)) || null;
      const r = surface.getBoundingClientRect();
      const large = Math.min(r.width, r.height) >= 240 || r.width * r.height >= vw * vh / 3;
      const modal = surface.getAttribute('aria-modal') === 'true' || is(surface, ':modal');
      const side = r.height >= vh * 0.8 && r.width <= vw * 0.85 && (r.left <= 2 || r.right >= vw - 2);
      const sheet = r.width >= vw * 0.8 && r.height <= vh * 0.85 && r.bottom >= vh - 2;
      const over = modal || floats(surface, rootOf(surface));
      // A dialog, a drawer or a side or bottom panel should not pop in. A menu, a popover, a tooltip, a
      // tab or a part of the page that unfolds may. A role=dialog that is not modal, has no backdrop and
      // sits away from the edges is a popover (a date picker, a color picker), unless it fills a third of the screen.
      let kind = 'panel', eligible = false;
      if (tab) kind = 'tab';
      else if (menu) kind = 'menu';
      else if (dialog) { eligible = modal || !!veil || side || sheet || r.width * r.height >= vw * vh / 3; kind = !eligible ? 'menu' : side ? 'drawer' : sheet ? 'panel' : 'dialog'; }
      else if (over) { eligible = large && (side || sheet || !!veil); kind = side ? 'drawer' : sheet ? 'panel' : veil && large ? 'dialog' : large ? 'panel' : 'menu'; }
      const narrow = !!(dialog || menu || veil);
      const chain = [];
      if (narrow) for (let x = surface.parentElement, top = rootOf(surface); x && top !== surface && top.contains(x); x = x.parentElement) chain.push(x);
      S.roots = roots; S.cores = narrow ? [surface] : roots; S.scope = [...S.cores, ...chain, ...(veil ? [veil] : [])]; S.veil = veil; S.kind = kind;
      S.size = new Map(S.cores.map(c => [c, area(c)]));
      // A transition or an animation written on the surface or its backdrop: closing may use it even when opening did not.
      const declares = [surface, veil, ...roots].filter(Boolean).some(x => { const cs = getComputedStyle(x); return cs.animationName !== 'none' || cs.transitionDuration.split(',').some(d => parseFloat(d) > 0); });
      Object.assign(out, { opened: kind, tab, eligible: eligible && !redrawn && !S.reduced, overlay: over, declares, surface: { width: Math.round(r.width), height: Math.round(r.height) } });
    } else out.closed = S.cores.every(c => !shown(c));
    // The animations that belong to what opened: on it, inside it, on its backdrop, or on a box around it.
    const within = el => S.scope.some(s => s === el || s.contains(el)) || (el !== document.body && el !== document.documentElement && S.cores.some(c => el.contains(c)));
    const sizeOf = el => Math.max(S.size.get(el) || 0, el.isConnected ? area(el) : 0);
    const all = [...S.anims.values()].filter(r => r.dur >= 16 && (within(r.el) || /^::view-transition/.test(r.pseudo)));
    // Only what brings the thing in or takes it out: it moves, resizes, fades or unblurs. A button in it
    // that changes color under the pointer, or an input that gets its focus ring, is not the opening.
    // Loaders and anything without end are not part of it either.
    const enters = r => moves(r) || r.props.some(p => /^(opacity|rotate|clip-path|filter|backdrop-filter)$/.test(p)) || /^::view-transition/.test(r.pseudo) || ((r.el === S.veil || S.cores.includes(r.el)) && r.props.some(p => /^background/.test(p)));
    const ui = all.filter(r => !r.forever && !r.el.closest(LOADER) && enters(r));
    // The surface itself moving, not the small things in it: a row that fades in is not "the dialog".
    // A loop (a shimmer, a spinner, a band that drifts a few times) is not how the thing arrives either.
    const mains = ui.filter(r => !r.loop && r.end <= 4000 && within(r.el) && (r.el === S.veil || S.cores.some(c => c === r.el || r.el.contains(c) || (c.contains(r.el) && Math.max(r.area, sizeOf(r.el)) >= sizeOf(c) * 0.5))));
    // Motion run by a script shows as a style attribute rewritten frame after frame.
    const scripted = S.pre > 2 ? [] : [...S.styled].filter(([el, s]) => s.n >= 4 && s.last - s.first >= 48 && within(el));
    const pool = mains.length ? mains : ui.filter(r => r.end <= 4000);
    // The one to name: the longest, and at the same length the one that moves the surface, not its backdrop.
    const top = pool.slice().sort((a, b) => b.end - a.end || moves(b) - moves(a) || (a.el === S.veil) - (b.el === S.veil))[0] || null;
    const range = r => r.edges ? Math.max(...r.edges.map(e => e[1] - e[0])) : 0;
    out.animated = ui.length > 0 || scripted.length > 0;
    out.closing = phase === 'close' && !out.closed && ui.some(r => r.live);
    out.duration_ms = top ? Math.round(top.end) : scripted.length ? Math.round(Math.max(...scripted.map(([, s]) => s.last - s.first)) + 16) : 0;
    out.main_ms = mains.length ? Math.round(Math.max(...mains.map(r => r.end))) : 0;
    out.easing = top ? top.easing : scripted.length ? 'set by a script' : null;
    out.properties = [...new Set(pool.flatMap(r => r.props))].slice(0, 6);
    out.moved_px = Math.round(Math.max(0, ...mains.filter(moves).map(range)));
    // The curves that take the thing from one place or size to another: not fades, not loops. For the
    // check that the app moves things on 1 or 2 curves, not on a new one each time.
    out.move_easings = [...new Set(mains.filter(r => moves(r) && range(r) >= 2).map(r => r.easing))].slice(0, 4);
    // Still running when the watch ended, and the next action cannot be taken yet. Opening: no control
    // of what opened takes a click (it lets clicks through, or is still out of view). Closing: every
    // piece of the page behind is still under what is closing, and it still takes the clicks.
    out.blocks = false;
    if (end - S.t0 >= cap - 16 && mains.some(r => r.live)) {
      const mid = el => { const b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2; return b.width >= 1 && b.height >= 1 && x >= 0 && y >= 0 && x < vw && y < vh ? [x, y] : null; };
      const inAny = (list, h) => !!h && list.some(s => s === h || s.contains(h));
      if (phase === 'open') {
        const ctl = S.cores.flatMap(c => [...c.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=menuitem], [role=option], [role=tab], [role=switch], [role=checkbox], [role=radio]')]).filter(el => !el.disabled && el.getAttribute('aria-disabled') !== 'true' && el.getClientRects().length).slice(0, 12);
        out.blocks = ctl.length > 0 && ctl.every(el => { const at = mid(el); return !at || !inAny(S.cores, document.elementFromPoint(at[0], at[1])); });
      } else {
        const pts = S.sample.filter(x => x.el.isConnected && !within(x.el)).map(x => mid(x.el)).filter(Boolean).slice(0, 16);
        out.blocks = pts.length >= 3 && pts.every(at => inAny([...S.scope, ...S.roots], document.elementFromPoint(at[0], at[1])));
      }
    }
    // Linear easing on something that really travels. Not when a box around it moves it, and not when
    // another animation on the same element eases: then the distance cannot be given to the linear one.
    const lin = mains.filter(r => r.linear && r.dur >= 120 && moves(r) && range(r) >= 16 && !ui.some(o => o !== r && moves(o) && ((o.el !== r.el && o.el.contains(r.el)) || (o.el === r.el && !o.linear)))).sort((a, b) => range(b) - range(a))[0];
    out.linear = lin ? { duration_ms: Math.round(lin.dur), moved_px: Math.round(range(lin)), properties: lin.props.filter(p => MOVES.test(p)), easing: lin.easing } : null;
    // A layout property animates, and content away from it was pushed around step by step with it:
    // squeezed (its own width or height changed) or shoved sideways, and seen at a place between where
    // it started and where it ended. A box that resizes as one piece is fine: what is inside it does not
    // count, and neither does content after it that only moves down or up as the box grows or shrinks
    // (an accordion, a section that unfolds). Content that a transform carries does not count.
    const lay = ui.filter(r => r.props.some(p => LAYOUT.test(p)));
    out.layout = null;
    if (lay.length) {
      const near = (a, b) => a === b || a.contains(b) || b.contains(a);
      const movers = [...[...S.anims.values()].filter(r => /transform|translate|scale|rotate/.test(r.props.join(' '))).map(r => r.el), ...[...S.base].filter(a => a.playState === 'running' && a.effect && a.effect.target).map(a => a.effect.target)];
      const carried = el => movers.some(x => x === el || x.contains(el));
      const shoved = (a, b) => Math.abs(a[0] - b[0]) > 4 || Math.abs(a[2] - b[2]) > 4 || Math.abs(a[3] - b[3]) > 4;
      const apart = el => !S.scope.some(s => near(s, el)) && !S.roots.some(s => near(s, el)) && !lay.some(r => near(r.el, el)) && !(S.control && near(S.control, el)) && !carried(el);
      const pushed = S.sample.filter(x => x.el.isConnected && apart(x.el)).map(x => ({ x, end: box(x.el) })).filter(({ x, end }) => shoved(x.was, end) && x.mid.some(m => gap(m, x.was) > 2 && gap(m, end) > 2));
      if (pushed.length) out.layout = { properties: [...new Set(lay.flatMap(r => r.props.filter(p => LAYOUT.test(p))))].slice(0, 4), pushed: pushed.length, by_px: Math.round(Math.max(...pushed.map(p => gap(p.x.was, p.end)))), example: say(pushed[0].x.el) };
    }
    // Long tasks that began after the click and ran while the animation was running, for the time a
    // script of the app ran in them. This script's own work on each frame is taken off.
    const spans = [...ui.map(r => { const a = r.start === null ? r.seen : Math.min(r.seen, r.start); return [a, a + Math.min(r.end, 4000)]; }), ...scripted.map(([, s]) => [s.first, s.last])];
    out.long_tasks_ms = [];
    if (spans.length) {
      const from = Math.min(...spans.map(s => s[0])), to = Math.min(end, Math.max(...spans.map(s => s[1])));
      const shared = (a, b, x, y) => Math.max(0, Math.min(b, y) - Math.max(a, x));
      const ran = (a, b) => S.scripts.reduce((n, [x, d]) => n + shared(a, b, x, x + d), 0) - S.own.reduce((n, [x, y]) => n + shared(a, b, x, y), 0);
      out.long_tasks_ms = S.tasks.filter(([t, d]) => t >= S.t0 - 2 && t < to && t + d > from).map(([t, d]) => Math.round(Math.min(d, ran(t, t + d)))).filter(ms => ms > 50).sort((a, b) => b - a);
    }
    S.resolve(out);
  };
  const frame = () => {
    if (S.over) return;
    const a = now();
    grab();
    if (S.t0 !== null && S.went) {
      S.frames++;
      const far = [...S.anims.values()].filter(r => !r.own);
      const busy = far.some(r => r.live && !r.forever) || (S.pre <= 2 && [...S.styled.values()].some(s => s.n >= 3 && a - s.last < 48));
      const elapsed = a - S.t0;
      if (elapsed >= cap || (S.frames >= 2 && !S.muts && !far.length) || (S.frames >= 3 && !busy && (a - S.lastMut > 48 || elapsed > 120))) { S.own.push([a, now()]); return finish(); }
    }
    S.own.push([a, now()]);
    S.raf = requestAnimationFrame(frame);
  };
  INPUT.forEach(t => addEventListener(t, onInput, true)); STARTS.forEach(t => document.addEventListener(t, onStart, true));
  S.raf = requestAnimationFrame(frame);
  return true;
};
const MOTION_READ = () => (window.__srMo ? window.__srMo.done : null);
const MOTION_STOP = () => { if (window.__srMo && window.__srMo.stop) window.__srMo.stop(); };
// Wait for the page to say the motion is over. The page has its own limit: this one is the last resort.
const motionRead = async cap => {
  let timer;
  const late = new Promise(r => { timer = setTimeout(r, cap + 2500, null); });
  const got = await Promise.race([page.evaluate(MOTION_READ).catch(() => null), late]);
  clearTimeout(timer);
  if (!got) await page.evaluate(MOTION_STOP).catch(() => {});
  return got;
};
const motionSide = r => ({ animated: r.animated, duration_ms: r.duration_ms, easing: r.easing, properties: r.properties, blocks: !!r.blocks });
const motionCell = s => s.animated ? `${s.duration_ms}ms ${s.easing || ''}${s.properties.length ? ` (${s.properties.join(', ')})` : ''}`.replace(/\s+/g, ' ').replace(/\|/g, '/') : 'at once';
const motion = []; // one row per thing that opened at the first width: what it was and how it appeared and went
const motionSides = []; // one entry per opening and per closing that moved or took time: for the check that motion follows a system
// Over this long, a transition that answers a click is a wait, whatever it looks like.
const SLOW_MS = 700;
// The motion leads for one opened thing. open and shut are what the page saw (shut: null when Escape
// did not close it, tried: Escape was pressed while the page watched). One lead per kind per control,
// and each sentence says what a good value is.
function motionLeads(m, open, shut, tried, url, width, shot) {
  const c = m.control, tab = m.opened === 'tab';
  const it = tab ? 'its content' : `the ${m.opened}`;
  const act = dir => tab ? `Switching to the "${c}" tab` : dir === 'open' ? `Opening "${c}"` : `Closing the ${m.opened} that "${c}" opens`;
  const sides = [['open', open], ...(shut ? [['close', shut]] : [])];
  const how = (r, dir) => { const what = dir === 'open' ? it : 'it', way = dir === 'open' ? ' in' : ' out'; return r.moved_px >= 16 ? `slides ${what}${way}` : r.properties.includes('opacity') ? `fades ${what}${way}` : `animates ${what}`; };
  const extra = (kind, what, detail) => lead(kind, what, url, width, shot, { group: c, detail: { control: c, opened: m.opened, ...detail } });
  for (const [dir, r] of sides) if (r.main_ms > 0) motionSides.push({ control: c, opened: m.opened, dir, ms: r.main_ms, easings: r.move_easings || [], url, shot });
  if (open.eligible && !open.animated && (shut ? !shut.animated : tried && !open.declares)) extra('motion-abrupt', shut
    ? `Opening "${c}" shows ${it} at once and closing it hides it at once: no transition runs either way. A fade or a slide of 150 to 300ms shows where it came from and where it went.`
    : `Opening "${c}" shows ${it} at once, with no transition. Closing it was not seen: Escape did not close it. A fade or a slide of 150 to 300ms shows where it came from.`,
    { duration_ms: 0, properties: [], closing: shut ? 'at once' : 'not seen' });
  // Slow: not for being long. Only over 700ms as the answer to a click or to Escape, or when the next
  // action has to wait for it (nothing in it takes a click yet, or the page behind is still covered).
  const long = r => r.main_ms > SLOW_MS;
  const slow = sides.filter(([, r]) => long(r) || r.blocks).sort((a, b) => long(b[1]) - long(a[1]) || b[1].main_ms - a[1].main_ms);
  if (slow.length) {
    const [dir, r] = slow[0], other = slow[1];
    const held = d => d === 'open' ? 'nothing in it can be clicked' : 'the page behind cannot be clicked';
    const what = long(r)
      ? `${act(dir)} ${how(r, dir)} over ${r.main_ms}ms${other && long(other[1]) ? `, and ${other[0] === 'open' ? 'opening' : 'closing'} it takes ${other[1].main_ms}ms` : ''}. Over ${SLOW_MS}ms is a long wait after a click: most UI transitions run 150 to 300ms.${r.blocks ? ` Until it ends, ${held(dir)}.` : ''}`
      : `${act(dir)} ${how(r, dir)} over ${r.main_ms}ms, and for that time ${held(dir)}: the next action has to wait${other ? `. ${other[0] === 'open' ? 'Opening' : 'Closing'} it does the same` : ''}. Let clicks through from the first frame, or keep the transition to 150 to 300ms.`;
    extra('motion-slow', what, { direction: dir, duration_ms: r.main_ms, easing: r.easing, properties: r.properties, why: long(r) ? `over ${SLOW_MS}ms` : 'blocks the next action', blocks: !!r.blocks });
  }
  const lin = sides.filter(([, r]) => r.linear).sort((a, b) => b[1].linear.moved_px - a[1].linear.moved_px);
  if (lin.length) {
    const [dir, r] = lin[0];
    extra('motion-linear', `${act(dir)} moves ${dir === 'open' ? it : 'it'} ${r.linear.moved_px}px at one constant speed (linear easing) over ${r.linear.duration_ms}ms${lin[1] ? `, and ${lin[1][0] === 'open' ? 'opening' : 'closing'} it does the same` : ''}. Linear suits a loop (a spinner, a shimmer). A move from one place to another looks mechanical at a constant speed: ease-out suits what enters, ease-in what leaves.`,
      { direction: dir, duration_ms: r.linear.duration_ms, easing: r.linear.easing, properties: r.linear.properties, moved: `${r.linear.moved_px}px` });
  }
  const jank = sides.filter(([, r]) => r.long_tasks_ms.length).sort((a, b) => b[1].long_tasks_ms[0] - a[1].long_tasks_ms[0]);
  if (jank.length) {
    const [dir, r] = jank[0];
    extra('motion-jank', `${act(dir)} blocks the page for ${r.long_tasks_ms[0]}ms while ${dir === 'open' ? it : 'it'} is animating. A task over 50ms drops frames, so the animation stutters: do the work before or after the animation, or split it up.`,
      { direction: dir, long_task_ms: r.long_tasks_ms[0], duration_ms: r.duration_ms, properties: r.properties });
  }
  const lay = sides.filter(([, r]) => r.layout).sort((a, b) => b[1].layout.by_px - a[1].layout.by_px);
  if (lay.length) {
    const [dir, r] = lay[0], l = r.layout;
    extra('motion-layout', `${act(dir)} animates ${l.properties.join(' and ')}, and that pushes other content around on every frame: ${l.example}${l.pushed > 1 ? ` and ${l.pushed - 1} more piece(s) of content were` : ' was'} squeezed or shoved sideways, up to ${l.by_px}px. A box that resizes as one piece is fine. Here the rest of the page is laid out again on each frame: open the box over the page, or move things with transform.`,
      { direction: dir, duration_ms: r.duration_ms, easing: r.easing, properties: l.properties, moved: `${l.pushed} piece(s) of other content, up to ${l.by_px}px` });
  }
}
// One name for one curve: "ease-out" and "cubic-bezier(0, 0, 0.58, 1)" are the same curve.
const CURVE_NAMES = { 'cubic-bezier(0.25,0.1,0.25,1)': 'ease', 'cubic-bezier(0.42,0,1,1)': 'ease-in', 'cubic-bezier(0,0,0.58,1)': 'ease-out', 'cubic-bezier(0.42,0,0.58,1)': 'ease-in-out', 'cubic-bezier(0,0,1,1)': 'linear' };
const curveName = e => {
  const s = String(e || '').replace(/\s+/g, '').toLowerCase();
  const m = s.match(/^cubic-bezier\(([^)]+)\)$/);
  const k = m ? `cubic-bezier(${m[1].split(',').map(n => String(Math.round(Number(n) * 100) / 100)).join(',')})` : s;
  const name = CURVE_NAMES[k] || k;
  return name.length > 40 ? `${name.slice(0, 28)}...)` : name;
};
// Motion with no system, from everything recorded in the run. Curves: more than 2 different easing
// curves move things. Durations (rounded to 10ms): the same kind of thing opens, or closes, over 3 or
// more different ones, or 5 or more different ones are in use for opening, or for closing, and one
// kind of thing uses more than one. One duration per kind of thing (short for a menu, longer for a
// drawer) is a system, however many kinds there are.
function motionSystem() {
  const list = (map, fmt) => [...map].map(([k, v]) => fmt(k, [...v]));
  const curves = new Map();
  for (const s of motionSides) for (const e of s.easings) { const k = curveName(e); if (!curves.has(k)) curves.set(k, new Set()); curves.get(k).add(s.control); }
  const times = dir => { const map = new Map(); for (const s of motionSides.filter(x => x.dir === dir)) { const ms = Math.round(s.ms / 10) * 10; if (!map.has(ms)) map.set(ms, []); map.get(ms).push(s); } return new Map([...map].sort((a, b) => a[0] - b[0])); };
  const durations = { open: times('open'), close: times('close') };
  const system = { easings: list(curves, (curve, controls) => ({ curve, controls })), durations: Object.fromEntries(Object.entries(durations).map(([dir, map]) => [dir, list(map, (ms, sides) => ({ ms, controls: [...new Set(sides.map(s => s.control))] }))])) };
  const parts = [], involved = new Set();
  if (curves.size > 2) {
    parts.push(`Things move on ${curves.size} different easing curves: ${system.easings.map(e => `${e.curve} (${e.controls.slice(0, 2).map(n => `"${n}"`).join(', ')}${e.controls.length > 2 ? ` and ${e.controls.length - 2} more` : ''})`).join(', ')}. More than 2 reads as no system: one curve for what moves, and at most one more, makes the app move as one piece.`);
    for (const e of system.easings) involved.add(e.controls[0]);
  }
  const uneven = [];
  for (const [dir, map] of Object.entries(durations)) {
    const verb = dir === 'open' ? 'open' : 'close';
    const kinds = new Map();
    for (const [ms, sides] of map) for (const s of sides) { if (!kinds.has(s.opened)) kinds.set(s.opened, new Map()); if (!kinds.get(s.opened).has(ms)) kinds.get(s.opened).set(ms, s.control); }
    const same = [...kinds].filter(([, byMs]) => byMs.size >= 3);
    for (const [kind, byMs] of same) { uneven.push(`${kind}s ${verb} over ${byMs.size} different durations (${[...byMs].map(([ms, n]) => `${ms}ms for "${n}"`).join(', ')})`); for (const n of byMs.values()) involved.add(n); }
    if (!same.length && map.size >= 5 && [...kinds.values()].some(byMs => byMs.size >= 2)) { uneven.push(`things ${verb} over ${map.size} different durations (${[...map].map(([ms, sides]) => `${ms}ms for "${sides[0].control}"`).join(', ')})`); for (const sides of map.values()) involved.add(sides[0].control); }
  }
  if (uneven.length) parts.push(`The durations follow no system: ${uneven.join(', and ')}. A few set durations, the same for the same kind of thing, are enough.`);
  if (parts.length) {
    const first = motionSides.find(s => involved.has(s.control)) || motionSides[0];
    lead('motion-inconsistent', parts.join(' '), first.url, widths[0], first.shot, { group: 'motion-system', detail: { easings: system.easings, durations: system.durations, why: [...(curves.size > 2 ? ['more than 2 easing curves for movement'] : []), ...(uneven.length ? ['durations with no system'] : [])] } });
  }
  return system;
}
// ---- A public site: press what might send, in a browser that can't send (new in 0.16) ------------
// "My stays" may open a list or may change something: its name does not say. On a site without a
// sign-in, such a button is pressed in a throwaway browser window: from the click on, nothing but
// reading gets out, and the window is closed for good after each button, so nothing can be sent later
// either. Never with a sign-in: a second window could end the owner's session. Risky words, buttons
// that spend, submit buttons and the owner's limits stay held as before.
const COUNTERS = /google-analytics|googletagmanager|doubleclick|cloudflareinsights|\/cdn-cgi\/|_vercel\/(insights|speed-insights)|posthog|segment\.(io|com)|mixpanel|amplitude|sentry|hotjar|clarity\.ms|plausible|usefathom|umami|datadoghq|logrocket|fullstory|facebook\.com\/tr/i;
// What the page says and holds right now, numbers included: a plus button changes only a number.
const FACE = () => (document.body ? document.body.innerText : '') + [...document.querySelectorAll('input, select, textarea')].map(e => e.value + e.checked).join() + [...document.querySelectorAll('[aria-expanded], [aria-pressed], [aria-checked], [aria-selected]')].map(e => ['aria-expanded', 'aria-pressed', 'aria-checked', 'aria-selected'].map(a => e.getAttribute(a)).join()).join();
const MAX_GUARDED = 40;
let guardedN = 0;
async function pressGuarded(c, row, url, width, routeId, layerTexts) {
  if (!remote || ctx.mode !== 'none' || !ctx.browser || guardedN >= MAX_GUARDED || neverTouch(c.name) || (ownerLimits && heldBy(ownerLimits, c.name))) return;
  guardedN++;
  let own = null, armed = false, quiet = 0;
  const sent = [], seen = [];
  try {
    own = await ctx.browser.newContext({ viewport: viewportFor(width), serviceWorkers: 'block', acceptDownloads: false });
    await own.route('**/*', route => {
      const r = route.request();
      if (!armed || /^(GET|HEAD|OPTIONS)$/.test(r.method())) return route.continue().catch(() => {});
      if (COUNTERS.test(r.url())) quiet++; else sent.push(`${r.method()} ${r.url().replace(/^https?:\/\/[^/]+/, '').split('?')[0].slice(0, 80)}`);
      return route.abort('blockedbyclient').catch(() => {});
    });
    await own.routeWebSocket(/.*/, ws => { const up = ws.connectToServer(); ws.onMessage(m => { if (armed) quiet++; else up.send(m); }); });
    await own.addInitScript(() => { window.print = () => {}; });
    const p = await own.newPage();
    own.on('page', other => other.close().catch(() => {}));
    p.on('dialog', d => d.dismiss().catch(() => {}));
    let file = false;
    p.on('filechooser', () => { file = true; });
    p.on('pageerror', e => { if (armed) seen.push(e.message.slice(0, 200)); });
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await settle(p, { timeout: 6000 });
    await uncover(p, 'explore');
    // The same button in the new window: by its place, and only when its name is the same too.
    const at = await p.evaluate(([sel, i, name]) => {
      const nameOf = el => { const t = (el.innerText || '').replace(/\s+/g, ' ').trim(); return ((/[\p{L}\p{N}]/u.test(t) ? t : (el.getAttribute('aria-label') || el.getAttribute('title') || t)).slice(0, 60)) || '(no name)'; };
      const all = [...document.querySelectorAll(sel)];
      const el = all[i] && nameOf(all[i]) === name ? all[i] : all.find(e => nameOf(e) === name && e.getClientRects().length);
      if (el) el.dataset.srg = '1';
      return !!el;
    }, [CONTROLS, c.i, c.name]);
    if (!at) return;
    const before = await p.evaluate(STATE), face = await p.evaluate(FACE);
    armed = true;
    if (!await p.click('[data-srg]', { timeout: 3000 }).then(() => true).catch(() => false)) return;
    await settle(p, { timeout: 3000, step: 250 });
    let after = await p.evaluate(STATE);
    if (!sent.length && after.words === before.words && after.url === before.url && after.open.length === before.open.length) { await p.waitForTimeout(1200); after = await p.evaluate(STATE); }
    const opened = after.open.filter(o => !before.open.includes(o));
    const result = file ? 'opened a file picker (cancelled)' : opened.length ? `opened ${opened.join('; ')}` : after.url !== before.url ? `went to ${local(after.url)}` : after.words !== before.words || await p.evaluate(FACE) !== face ? 'changed the page' : null;
    if (sent.length && !opened.length) { row.result = 'not clicked: it sends something when pressed. It was tried where nothing can be sent, and nothing left'; return; }
    row.guarded = true;
    row.result = result || 'nothing visible happened';
    row.errors = sent.length || quiet ? [] : [...new Set(seen)].slice(0, 5);
    if (result && !file) {
      row.shot = `E${String(++shotN).padStart(3, '0')}-${routeId}-${c.name.replace(/[^a-z0-9]+/gi, '-').slice(0, 24)}${width === widths[0] ? '' : `-${width}`}.png`;
      await p.screenshot({ path: join(outDir, row.shot) }).catch(() => { row.shot = null; });
    }
    if (opened.length) {
      layerTexts.push(await p.evaluate(sel => [...document.querySelectorAll(sel)].map(e => e.innerText || '').join('\n'), LAYERS).catch(() => ''));
      const inside = await p.evaluate(analyzeScript({ within: LAYERS, only: ['clipped-text'] })).catch(() => ({ findings: [] }));
      for (const f of inside.findings) lead('clipped-text', `Inside "${c.name}": ${f.what}`, url, width, row.shot, { group: `${c.name}|${f.group}`, detail: f.detail });
    }
    // A tap that only changes a look (a color, a number drawn as a picture) is not proof of a dead button.
    if (!result && !quiet && !c.current && !/\b(increase|decrease|plus|minus|more|less|copy|print|reset|clear)\b|^[-+−–]$/i.test(c.name) && !row.errors.length) {
      const looks = await p.evaluate(() => { const el = document.querySelector('[data-srg]'); return !!el && (!!el.closest('form') || document.querySelectorAll('video, audio, canvas').length > 0); }).catch(() => true);
      if (!looks) lead('dead-control', `"${c.name}" did nothing visible when clicked`, url, width);
    }
    if (row.errors.length) lead('error-on-click', `Clicking "${c.name}" caused ${row.errors.length} error(s): ${row.errors[0]}`, url, width, row.shot);
  } catch { /* It stays held, with the reason it had. */ } finally { if (own) await own.close().catch(() => {}); }
}
const markControls = () => page.evaluate(sel => { document.querySelectorAll(sel).forEach((el, i) => { el.dataset.sre = String(i); }); }, CONTROLS).catch(() => {});

try {
  for (const width of widths) {
    const firstWidth = width === widths[0];
    const phone = width <= 500;
    await page.setViewportSize(viewportFor(width));
    const seenHere = new Set();
    for (const url of urls) {
      const routeId = (new URL(url).hash || new URL(url).pathname).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 30) || 'home';
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
      await settle(page);
      await uncover(page, 'explore'); // a "What's new" dialog over the page: Escape first, then X, then OK
      // Rest the pointer in the bottom-right corner before the controls are listed: left on a rail that
      // opens on hover, it would keep the rail open and its icons would be listed with their words.
      await parkMouse(page);
      await page.waitForTimeout(250);
      const controls = await page.evaluate((args) => {
        const [danger, opener, allow, isRemote, sel, lookName, changes, spends, pager, question] = args;
        const D = new RegExp(danger, 'i'), O = new RegExp(opener, 'i'), L = new RegExp(lookName, 'i'), C = new RegExp(changes, 'i'), S = new RegExp(spends, 'i'), P = new RegExp(pager, 'i'), Q = new RegExp(question, 'i');
        const COST = /[$€£]\s?\d|\d\s?(credits?|tokens?|coins?|points?|usd|eur|gbp|cents?)\b/i;
        const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
        const out = [];
        document.querySelectorAll(sel).forEach((el, i) => {
          el.dataset.sre = String(i);
          if (!vis(el) || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
          const text = (el.innerText || '').replace(/\s+/g, ' ').trim();
          const aria = el.getAttribute('aria-label') || el.getAttribute('title') || '';
          // A glyph like "?" or an arrow is still an icon: only letters or numbers count as a visible label.
          const wordy = /[\p{L}\p{N}]/u.test(text);
          const name = (wordy ? text : (aria || text)).slice(0, 60);
          const iconOnly = !wordy;
          const submit = (el.type === 'submit' && !!el.closest('form')) || false;
          const opens = el.hasAttribute('aria-haspopup') || el.hasAttribute('aria-expanded') || el.getAttribute('role') === 'tab' || el.tagName === 'SUMMARY';
          // "Create", "Add" and "New" may open a form, or may make the item at once. On a live app only
          // the ones that show they open something are safe: a pop-up, or a link to a new page.
          const makes = /\b(create|add|new)\b/i.test(name);
          const link = el.closest('a[href]');
          const showsItOpens = (el.hasAttribute('aria-haspopup') && el.getAttribute('aria-haspopup') !== 'false') || el.hasAttribute('aria-expanded') || el.tagName === 'SUMMARY' || (!!link && !/^(#|javascript:|)$/i.test((link.getAttribute('href') || '').trim()));
          const allowed = allow.some(a => name.toLowerCase().includes(a));
          const toggle = el.matches('[role=switch], [role=checkbox], [role=menuitemcheckbox], [aria-pressed], [aria-checked]');
          // A theme switcher that steps through its options on each click changes a preference.
          const look = L.test(aria || text) && !opens;
          let click = true, why = '';
          if (toggle) { click = false; why = 'a switch: flipped only with the owner\'s yes (--use)'; }
          else if (look) { click = false; why = 'a theme switcher: its options are picked only with the owner\'s yes, or when not signed in (see Option controls)'; }
          // "Next month" only turns the page, and a question that opens its answer only opens it.
          else if ((P.test(name) && !submit) || (Q.test(name) && (el.tagName === 'SUMMARY' || el.hasAttribute('aria-expanded')))) click = true;
          else if (D.test(name) && !allowed) { click = false; why = 'risky word'; }
          // A button that spends is never clicked here, even one the owner named: its cost is read first, in a walk.
          else if (!opens && (S.test(name) || COST.test(name))) { click = false; why = 'spends money or credits: run it as a walk step, where the cost is read first'; }
          else if (submit && !allowed) { click = false; why = 'submits a form'; }
          else if (isRemote && makes && !allowed && !showsItOpens) { click = false; why = 'could create an item'; }
          // New in 0.10: Continue, Next, Proceed, Confirm and Apply move work forward, whatever else the name says.
          else if (isRemote && C.test(name) && !allowed && !showsItOpens) { click = false; why = 'could change data'; }
          else if (isRemote && !allowed && !opens && !O.test(name)) { click = false; why = name ? 'could change data' : 'no name, unknown effect'; }
          const r = el.getBoundingClientRect();
          const current = (el.hasAttribute('aria-current') && el.getAttribute('aria-current') !== 'false') || el.getAttribute('aria-selected') === 'true' || el.dataset.state === 'active' || /(^|[\s_-])(active|selected|current)(?=$|[\s_-])/i.test(typeof el.className === 'string' ? el.className : '');
          out.push({ i, current, name: name || '(no name)', iconOnly, hasName: !!name, click, why, y: Math.round(r.top) });
        });
        return out;
      }, [DANGER.source, OPENER.source, allow, remote, CONTROLS, LOOK_NAME.source, CHANGES.source, SPENDS.source, PAGER.source, QUESTION.source]);

      const here = await page.evaluate(CENSUS, [CONTROLS, LAYERS]).catch(() => []);
      census.push(...here.map(x => ({ page: local(url), url, width, ...x })));
      const rowOf = new Map(here.filter(x => x.i !== null && x.row).map(x => [x.i, x.row]));
      // Markers on list items (star, pin, bookmark...), read before anything is opened. Whether a
      // filter for them exists is decided after the menus on this page have been opened and read.
      const markers = firstWidth ? await page.evaluate(MARKERS).catch(() => []) : [];
      const layerTexts = [];
      const menus = []; // what each control on this page opened, to find two controls that do the same job
      let clicked = 0, motionOpener = null;
      for (const c of controls) {
        const key = `${c.name}|${c.iconOnly}`;
        if (seenHere.has(key)) continue; // the same control on another page was already explored at this width
        seenHere.add(key);
        // The same control on another row of the same list: opening one is enough.
        const rowKind = rowOf.get(c.i) && `${rowOf.get(c.i)}|${c.iconOnly}`;
        if (rowKind && !explored.has(key)) { if (rowKinds.has(rowKind)) continue; rowKinds.set(rowKind, key); }
        const earlier = explored.get(key);
        // At a later width, open again only what opened a layer before, to see that layer at this width too.
        if (earlier && !/^opened (?!a file picker)/.test(earlier.result || '')) continue;
        const row = { page: local(url), width, control: c.name, icon_only: c.iconOnly, tooltip: null, result: null, errors: [], shot: null };
        const sel = `[data-sre="${c.i}"]`;
        // What was pressed where nothing can be sent is only ever pressed there, at this width too.
        if (earlier && earlier.guarded) { await pressGuarded(c, row, url, width, routeId, layerTexts); if (row.guarded) rows.push(row); continue; }
        if (!earlier) {
          explored.set(key, row);
          // Hover icon-only controls: what does a user learn before clicking? A phone has no hover, so
          // there only the name for screen readers is checked.
          if (c.iconOnly && !phone) {
            // Before the hover: how wide is the rail or bar this icon sits in?
            const railBefore = await page.evaluate(s => { const el = document.querySelector(s); const rail = el && el.closest('nav, aside, [role=navigation], [class*=rail i], [class*=sidebar i], [class*=sidenav i]'); return rail ? Math.round(rail.getBoundingClientRect().width) : null; }, sel).catch(() => null);
            await page.hover(sel, { timeout: 2000 }).catch(() => null);
            await page.waitForTimeout(700);
            row.tooltip = await page.evaluate(([s, was]) => {
              const el = document.querySelector(s); if (!el) return null;
              const tip = [...document.querySelectorAll('[role=tooltip], [data-tooltip], .tooltip, [class*=tooltip i]')].find(t => { const r = t.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (t.innerText || '').trim(); });
              if (tip) return tip.innerText.trim().slice(0, 60);
              if (el.getAttribute('title')) return el.getAttribute('title');
              // A rail that opens on hover: the icon now shows its words, or the rail grew and shows them beside it.
              const vis = x => { const r = x.getBoundingClientRect(); const st = getComputedStyle(x); return r.width > 4 && r.height > 4 && st.visibility !== 'hidden' && st.display !== 'none' && Number(st.opacity) > 0.3; };
              const words = (el.innerText || '').replace(/\s+/g, ' ').trim();
              const own = [...el.querySelectorAll('*')].find(x => vis(x) && /[\p{L}]{2,}/u.test([...x.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('')));
              if (/[\p{L}]{2,}/u.test(words) && own) return `label shown on hover: "${words.slice(0, 40)}"`;
              const rail = el.closest('nav, aside, [role=navigation], [class*=rail i], [class*=sidebar i], [class*=sidenav i]');
              const name = (el.getAttribute('aria-label') || '').trim().toLowerCase();
              if (rail && was !== null && rail.getBoundingClientRect().width - was >= 40 && name && [...rail.querySelectorAll('*')].some(x => !el.contains(x) && vis(x) && (x.innerText || '').replace(/\s+/g, ' ').trim().toLowerCase() === name)) return `label shown on hover: the rail opens and shows "${name}"`;
              return null;
            }, [sel, railBefore]).catch(() => null);
            await parkMouse(page);
            if (!row.tooltip) lead('no-tooltip', `Icon-only control "${c.name}" shows no tooltip on hover${c.hasName ? '' : ' and has no name for screen readers'}`, url, width);
          } else if (c.iconOnly && !c.hasName) lead('no-name', `An icon-only control has no name for screen readers`, url, width);
          if (!c.click) {
            row.result = `not clicked: ${c.why}`;
            if (firstWidth && /^(could change data|could create an item|no name, unknown effect)$/.test(c.why)) await pressGuarded(c, row, url, width, routeId, layerTexts);
            rows.push(row); continue;
          }
        }
        if (clicked >= MAX) { row.result = 'not clicked: page limit reached'; rows.push(row); continue; }
        clicked++;
        const before = await page.evaluate(STATE), marked = await page.evaluate(MARKED).catch(() => 0);
        errs = []; picker = false;
        await page.evaluate(() => { window.__srShiftFrom = performance.now(); }).catch(() => {});
        // Motion is recorded at the first width: the page watches itself from just before the click.
        const watched = firstWidth && await page.evaluate(MOTION_ARM, ['open', sel, OPEN_CAP]).catch(() => false);
        const ok = await page.click(sel, { timeout: 3000 }).then(() => true).catch(() => false);
        if (!ok) { if (watched) await page.evaluate(MOTION_STOP).catch(() => {}); row.result = 'could not click (covered or moved)'; rows.push(row); continue; }
        // Read it before anything else runs in the page: this script's own work must not count as a long task.
        const opening = watched ? await motionRead(OPEN_CAP) : null;
        await settle(page, { timeout: 3000, step: 250 });
        let after = await page.evaluate(STATE).catch(() => before);
        // Nothing yet: a slow answer may still be on its way.
        if (after.words === before.words && after.url === before.url && after.open.length === before.open.length && !picker) { await page.waitForTimeout(1200); after = await page.evaluate(STATE).catch(() => before); }
        const newOpen = after.open.filter(o => !before.open.includes(o));
        row.errors = [...new Set(errs)].slice(0, 5);
        if (picker) row.result = 'opened a file picker (cancelled)';
        else if (after.url !== before.url) row.result = `went to ${local(after.url)}`;
        else if (newOpen.length) row.result = `opened ${newOpen.join('; ')}`;
        else if (after.words !== before.words) row.result = 'changed the page';
        else if (await page.evaluate(s2 => { const el = document.querySelector(s2); return !!el && el.getAttribute('role') === 'tab' && el.getAttribute('aria-selected') === 'true'; }, sel).catch(() => false)) row.result = 'changed the page (the tab is selected)';
        else row.result = 'nothing visible happened';
        if (/^opened|changed/.test(row.result)) {
          row.shot = `E${String(++shotN).padStart(3, '0')}-${routeId}-${c.name.replace(/[^a-z0-9]+/gi, '-').slice(0, 24)}${firstWidth ? '' : `-${width}`}.png`;
          await page.screenshot({ path: join(outDir, row.shot) }).catch(() => { row.shot = null; });
        }
        // Look inside what opened: is any of its text cut off at this width? And did the page behind a
        // menu or dialog jump when it opened? (An accordion or a tab is meant to move the page.)
        if (newOpen.length && !picker) {
          layerTexts.push(await page.evaluate(sel => [...document.querySelectorAll(sel)].map(e => e.innerText || '').join('\n'), LAYERS).catch(() => ''));
          if (!earlier) {
            const menu = await page.evaluate(MENU_OF, LAYERS).catch(() => null);
            if (menu) menus.push({ name: c.name, shot: row.shot, row: await page.evaluate(ROW_OF, sel).catch(() => null), ...menu });
          }
          const overlay = newOpen.some(o => /^(dialog|alertdialog|menu|listbox):/.test(o));
          const inside = await page.evaluate(analyzeScript({ within: LAYERS, only: ['clipped-text', 'layout-shift'], shiftWithInput: true })).catch(() => ({ findings: [] }));
          for (const f of inside.findings) {
            if (f.kind === 'clipped-text') lead('clipped-text', `Inside "${c.name}": ${f.what}`, url, width, row.shot, { group: `${c.name}|${f.group}`, detail: f.detail });
            else if (overlay && firstWidth) lead('layout-shift', `Opening "${c.name}" makes the page behind it jump: layout shift ${f.detail.total.toFixed(2)} (over 0.1 is easy to notice). What moved most: ${f.detail.moved}`, url, width, row.shot, { group: `open|${c.name}`, detail: f.detail });
          }
          if (firstWidth && !motionOpener) motionOpener = c;
        }
        // With the owner's yes: flip the switches inside what just opened, and turn each one back.
        if (USE && firstWidth && newOpen.length && !picker) {
          await flipToggles({ url, width, routeId, opener: c.name, reopen: async () => {
            const open = await page.evaluate(STATE).catch(() => ({ open: [] }));
            if (open.open.some(o => newOpen.includes(o))) return;
            await page.click(sel, { timeout: 3000 }).catch(() => null);
            await settle(page, { timeout: 3000 });
          } });
        }
        if (!earlier) {
          if (row.result === 'nothing visible happened' && !row.errors.length && !c.current) lead('dead-control', `"${c.name}" did nothing visible when clicked`, url, width);
          if (row.errors.length) lead('error-on-click', `Clicking "${c.name}" caused ${row.errors.length} error(s): ${row.errors[0]}`, url, width, row.shot);
        }
        rows.push(row);
        // Something opened and the page saw it open: a layer, a tab, anything that animated or lies over the page.
        const m = opening && opening.roots && !picker && after.url === before.url && (newOpen.length || opening.tab || opening.animated || opening.overlay)
          ? { page: local(url), control: c.name, opened: opening.opened, width, appear: motionSide(opening), disappear: null, long_tasks_ms: opening.long_tasks_ms } : null;
        const closing = !!m && await page.evaluate(MOTION_ARM, ['close', null, CLOSE_CAP]).catch(() => false);
        // Put the page back.
        await page.keyboard.press('Escape').catch(() => {});
        const pressed = Date.now();
        const read = closing ? await motionRead(CLOSE_CAP) : null;
        // Escape closed it, or it was still on its way out when the wait ended.
        const shut = read && read.input && (read.closed || (read.closing && read.animated)) ? read : null;
        await page.waitForTimeout(Math.max(0, 200 - (Date.now() - pressed)));
        if (m) {
          if (shut) { m.disappear = motionSide(shut); m.long_tasks_ms = [...m.long_tasks_ms, ...shut.long_tasks_ms]; }
          motion.push(m);
          motionLeads(m, opening, shut, !!(read && read.input), url, width, row.shot);
        }
        const now = await page.evaluate(STATE).catch(() => before);
        // A tab that swaps the page keeps the address, but the controls that were here are gone.
        if (now.url !== before.url || now.open.some(o => !before.open.includes(o)) || await page.evaluate(MARKED).catch(() => 0) < marked) {
          await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
          await settle(page, { timeout: 6000 });
          await markControls(); // data-sre marks are gone after a reload: mark again in the same order
        }
      }
      // Two controls with different names that open the same menu, or menus with the same options.
      const paired = new Set();
      for (let i = 0; i < menus.length; i++) for (let j = i + 1; j < menus.length; j++) {
        const a = menus[i], b = menus[j];
        if (paired.has(i) || paired.has(j) || a.name === b.name || (a.row && a.row === b.row)) continue;
        const common = a.options.filter(o => b.options.includes(o)).length;
        if (a.id !== b.id && common / Math.max(a.options.length, b.options.length) <= 0.8) continue;
        paired.add(i); paired.add(j);
        const what = a.label ? `the "${a.label}" menu` : `${a.id === b.id ? 'the same menu' : 'a menu with the same options'} (${a.shown.slice(0, 4).join(', ')})`;
        lead('duplicate-on-screen', `Two controls do the same job here: "${a.name}" and "${b.name}" both open ${what}`, url, width, a.shot || b.shot, { group: `duplicate-opens|${a.name}|${b.name}`, detail: { how: 'opens', controls: [a.name, b.name], menu: a.label || null, options: a.shown, same_menu: a.id === b.id, options_in_common: common, of: Math.max(a.options.length, b.options.length) } });
      }
      // A marker you can set should be filterable: a star with no "Starred" filter, tab, chip or sort option.
      for (const m of markers) {
        if (m.offer || layerTexts.some(t => new RegExp(m.filter, 'i').test(t))) continue;
        const shot = `E${String(++shotN).padStart(3, '0')}-${routeId}-marker-${m.family}.png`;
        const ok = await page.locator(`[data-srmark="${m.family}"]`).first().screenshot({ path: join(outDir, shot), timeout: 4000 }).then(() => true).catch(() => page.screenshot({ path: join(outDir, shot) }).then(() => true).catch(() => false));
        lead('marker-no-filter', `You can ${m.verb} items but not see only ${m.done} items. ${m.items} items on this screen carry a "${m.control}" control, and no filter, tab, chip or sort option on it uses that word`, url, width, ok ? shot : null, { group: `marker|${m.family}`, detail: { marker: m.control, items: m.items, family: m.family } });
      }
      // Fields with no visible label. A floating label counts as one: typed into to find out.
      if (firstWidth) await labelPass(url, width);
      if (firstWidth) await page.evaluate(FOCUS_FIELDS).catch(() => {});
      // With the owner's yes: the switches that sit on the page itself.
      if (USE && firstWidth) await flipToggles({ url, width, routeId, opener: null, reopen: null });
      // With the owner's yes, or when not signed in: pick each option of the theme switchers, view
      // toggles and segmented controls, and see whether an option vanishes.
      if (PICK && firstWidth) await optionPass(url, width);
      // With the owner's yes, or when not signed in: change each setting on a settings panel or page,
      // load the page again, and see whether the setting is still there. Then put it back.
      if (PICK && firstWidth) await settingsPass(url, width, routeId);
      // Sibling tabs: open each tab of a tab strip on this page and compare where the content starts
      // and what sits on top.
      await tabStrips(url, width);
      // Reduced motion, once per page: ask for less motion, load the page again, and open one menu.
      if (firstWidth) {
        await page.emulateMedia({ reducedMotion: 'reduce' }).catch(() => {});
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
        await settle(page, { timeout: 6000 });
        const still = await page.evaluate(analyzeScript({ only: ['reduced-motion'] })).catch(() => ({ findings: [] }));
        for (const f of still.findings) lead('reduced-motion', f.what, url, width, null, { group: f.group, detail: f.detail });
        if (motionOpener) {
          await markControls();
          if (await page.click(`[data-sre="${motionOpener.i}"]`, { timeout: 3000 }).then(() => true).catch(() => false)) {
            await page.waitForTimeout(60);
            const opening = await page.evaluate(analyzeScript({ only: ['reduced-motion'] })).catch(() => ({ findings: [] }));
            const shot = opening.findings.length ? `E${String(++shotN).padStart(3, '0')}-${routeId}-reduced-motion.png` : null;
            if (shot) await page.screenshot({ path: join(outDir, shot) }).catch(() => {});
            for (const f of opening.findings) lead('reduced-motion', `After opening "${motionOpener.name}": ${f.what}`, url, width, shot, { group: f.group, detail: f.detail });
            await page.keyboard.press('Escape').catch(() => {});
          }
        }
        await page.emulateMedia({ reducedMotion: null }).catch(() => {});
      }
    }
    // Back goes back: follow the links between pages and try each in-app back control.
    await backPass(width, firstWidth ? 24 : 12);
    // Sibling tabs, part 2: the sub-pages of one section (the tab strips were done page by page above).
    await tabPass(width);
  }
} finally {
  await ctx.close();
  site.stop();
}

// Switches that did not turn back when clicked again, but were back after the page loaded again.
// They are not left changed, so they are reported apart from "not turned back". One lead per place.
const reloaded = new Map();
for (const t of toggles.filter(x => x.flipped && x.back_after_reload)) {
  const key = `${t.page}|${t.opener || '(page)'}`;
  (reloaded.get(key) || reloaded.set(key, []).get(key)).push(t);
}
for (const list of reloaded.values()) {
  const t = list[0], names = list.map(x => `"${x.switch}"`);
  found.push({ kind: 'toggle-back-after-reload', what: `${list.length === 1 ? `The switch ${names[0]}` : `${list.length} switches (${names.slice(0, 6).join(', ')})`}${t.opener ? ` in "${t.opener}"` : ''} did not turn back when clicked again: ${list.length === 1 ? 'it was' : 'they were'} back only after the page loaded again. Nothing is left changed`,
    page: urls.find(u => local(u) === t.page) || t.page, width: t.width, shot: t.shots.after, group: `toggle-reload|${t.opener || '(page)'}`, detail: { switches: list.map(x => x.switch) } });
}

// A switch that adds something visible away from itself. In a menu, anything new on the page behind it
// counts. For a switch on the page, only something new next to the message box counts (a filter that
// shows more rows is doing its job). Several switches behind one opener that all do it are one lead.
const flipped = toggles.filter(t => t.flipped);
const sideEffects = new Map();
for (const t of flipped) {
  const added = t.before === 'true' ? [] : t.added.filter(a => t.opener ? true : a.near_message_box);
  if (!added.length) continue;
  const nearBox = added.some(a => a.near_message_box);
  const key = `${t.page}|${t.opener || '(page)'}|${nearBox}`;
  const g = sideEffects.get(key) || { t, nearBox, names: [], adds: [], shot: t.shots.after };
  g.names.push(t.switch); g.adds.push(added[0].text);
  sideEffects.set(key, g);
}
for (const g of sideEffects.values()) {
  const where = g.nearBox ? 'next to the message box' : 'on the page behind it';
  const inside = g.t.opener ? ` in "${g.t.opener}"` : '';
  const total = flipped.filter(t => t.page === g.t.page && t.opener === g.t.opener).length;
  const what = g.names.length === 1
    ? `Turning on the switch "${g.names[0]}"${inside} adds "${g.adds[0]}" ${where}`
    : `Each switch${inside} adds something ${where} when turned on (${g.names.length} of ${total} switches): ${g.names.map((n, i) => `"${n}" adds "${g.adds[i]}"`).join(', ')}`;
  found.push({ kind: 'toggle-side-effect', what, page: urls.find(u => local(u) === g.t.page) || g.t.page, width: g.t.width, shot: g.shot, group: `${g.t.opener || '(page)'}|${g.nearBox}`, detail: { switches: g.names, added: g.adds, near_message_box: g.nearBox } });
}

// A back control that lands somewhere other than the page the user came from. One lead per control,
// with the 3 pages of the first route that went wrong, and what the other routes did.
for (const b of backControls.values()) {
  const wrong = b.routes.filter(r => r.result === 'went elsewhere');
  if (!wrong.length) continue;
  const first = wrong[0];
  const others = [...new Map(wrong.slice(1).filter(r => r.came_from !== first.came_from).map(r => [r.came_from, r])).values()];
  const right = [...new Set(b.routes.filter(r => r.result === 'went back').map(r => r.came_from))];
  const what = `Back does not go back: ${b.how === 'arrow' ? 'the left arrow' : `"${b.control}"`} on ${first.went_to} lands on ${first.landed_on}, not on the page the user came from. Came from ${first.came_from}, went to ${first.went_to}, landed on ${first.landed_on}`
    + (others.length ? `. Also from ${others.map(r => `${r.came_from} (landed on ${r.landed_on})`).join(', ')}` : '')
    + (right.length ? `. From ${right.join(', ')} it went back correctly` : '');
  for (const w of [...new Set(wrong.map(r => r.width))]) {
    const r = wrong.find(x => x.width === w);
    found.push({ kind: 'back-goes-elsewhere', what, page: r.url, width: w, shot: r.shot, group: `back|${b.page}|${b.control}`, detail: { control: b.control, came_from: first.came_from, went_to: first.went_to, landed_on: first.landed_on, routes: b.routes.map(({ url, ...x }) => x) } });
  }
}
const backs = [...backControls.values()].map(b => ({ ...b, routes: b.routes.map(({ url, ...x }) => x) }));

// The same lead on several pages or widths is one lead. Hover and dead-control leads are found once, at
// the first width a control is seen, so they do not say "at 1280 only".
const motionSystemSeen = motionSystem();
const merged = mergeLeads(found.map((f, i) => ({ ...f, id: `E${i}` })), widths, local);
merged.forEach((l, i) => { l.id = `E${String(i + 1).padStart(2, '0')}`; if (!['clipped-text', 'no-name', 'back-goes-elsewhere'].includes(l.kind)) l.what = l.what.replace(/ \(at \d+ wide only\)$/, ''); });
markAuditHolds([...toggles, ...optionRows, ...settingRows]);
const heldSwitches = toggles.filter(t => t.held_by === 'owner');
const picked = optionRows.filter(r => r.picks.length);
const changedSettings = settingRows.filter(r => r.changed), heldSettings = settingRows.filter(r => r.held_by === 'owner'), neverRows = settingRows.filter(r => r.never);
// Every setting or switch held for its cost, once, with the question to ask the owner in the chat.
const askRows = [...new Map([...settingRows, ...toggles].filter(r => r.ask).map(r => [r.name || r.switch, { name: r.name || r.switch, why: r.skipped, ask: r.ask }])).values()];
const use = { enabled: USE, switches_found: toggles.length, switches_flipped: flipped.length, turned_back: flipped.filter(t => t.restored).length, back_after_reload: flipped.filter(t => !t.restored && t.back_after_reload).map(t => t.switch), not_turned_back: flipped.filter(t => !t.restored && !t.back_after_reload).map(t => t.switch),
  // Option picks count as actions only when they ran on the owner's yes (--use). Without it they ran signed out.
  option_controls_used: picked.length, option_picks: USE ? picked.reduce((a, r) => a + r.picks.length, 0) : 0, options_not_put_back: picked.filter(r => r.restored === false && !r.back_after_reload).map(r => r.control), options_back_after_reload: picked.filter(r => r.restored === false && r.back_after_reload).map(r => r.control),
  // The same rule for settings: each one changed counts as an action only when it ran on the owner's yes.
  settings_found: settingRows.length, settings_tried: changedSettings.length, settings_changed: USE ? changedSettings.length : 0, settings_saved: changedSettings.filter(r => r.saves).length, settings_never_touched: [...new Set(neverRows.map(r => r.name))], ask_owner: askRows, settings_reset: changedSettings.filter(r => r.kept === false).map(r => r.name), settings_not_put_back: changedSettings.filter(r => !r.restored).map(r => r.name),
  limits: limits ? { file: limits.file, owner_words: limits.owner_words, held_actions: limits.held.map(h => h.action), held_switches: heldSwitches.map(t => ({ switch: t.switch, page: t.page, held_by: t.held_by, held_action: t.held_action })), held_settings: heldSettings.map(r => ({ setting: r.name, page: r.page, held_by: r.held_by, held_action: r.held_action })) } : null,
  // Holds the audit set itself (new in 0.11.1): its safety rules, never the owner's limit.
  audit_holds: [...toggles.map(t => ({ name: t.switch, page: t.page, held_by: t.held_by, rule: t.held_rule })), ...optionRows.map(r => ({ name: r.control, page: r.page, held_by: r.held_by, rule: r.held_rule })), ...settingRows.map(r => ({ name: r.name, page: r.page, held_by: r.held_by, rule: r.held_rule }))].filter(x => x.held_by === 'audit').map(({ held_by, ...x }) => x) };
// Every control ends as one of four: opened, the same as another, held (with the safety reason), or could
// not (with the reason). First seen wins: the same name on the next screen is the same control.
const visited = new Set(urls.map(u => normUrl(u)));
const first = new Map(), firstRow = new Map(), accounted = [];
const byName = (list, field, x) => list.find(y => y.page === x.page && y[field] === x.name) || list.find(y => y[field] === x.name);
function outcome(x) {
  if (x.kind === 'link') {
    let u; try { u = new URL(x.href); } catch { return ['could not', 'its address is not valid']; }
    if (!/^https?:$/.test(u.protocol)) return ['held', `leaves the browser (${u.protocol.replace(':', '')})`];
    if (u.origin !== new URL(site.startUrl).origin) return ['held', `leads to another site (${u.hostname})`];
    if (x.download) return ['held', 'downloads a file'];
    if (visited.has(normUrl(u.href)) || visited.has(normUrl(u.href.split('#')[0]))) return ['opened', 'its page was visited'];
    const pat = linkPattern(u.href);
    const twin = pat && [...visited].find(v => linkPattern(v) === pat);
    return twin ? ['same as', `another item of the same list (${local(twin)})`] : ['could not', 'its page was not in the list of screens'];
  }
  if (x.kind === 'switch') { const t = byName(toggles, 'switch', x) || byName(settingRows, 'name', x); return t && (t.flipped || t.changed) ? ['opened', 'flipped and turned back'] : ['held', (t && t.skipped) || 'a switch: flipped only with the owner\'s yes']; }
  if (x.kind === 'choice') { const o = optionRows.find(o => o.page === x.page && o.options_before.includes(x.name)); return o && o.picks.length ? ['opened', 'picked, then put back'] : ['held', (o && o.skipped) || 'a choice: picked only with the owner\'s yes']; }
  if (x.kind === 'slider') { const o = byName(settingRows, 'name', x); return o && o.changed ? ['opened', 'moved, then put back'] : ['held', (o && o.skipped) || 'a setting: changed only with the owner\'s yes']; }
  if (x.kind === 'file field') return ['held', 'would send a file'];
  if (x.disabled) return ['could not', 'disabled on this screen'];
  if (x.kind === 'field') return ['opened', 'focused, nothing typed'];
  if (x.kind === 'dropdown') return ['opened', 'its options were read'];
  const row = explored.get(`${x.name}|${x.icon_only}`);
  if (!row) return ['could not', 'gone before it could be opened'];
  if (/^not clicked: page limit/.test(row.result || '')) return ['could not', 'the limit of controls for one screen was reached'];
  if (/^not clicked/.test(row.result || '')) return ['held', row.result.replace(/^not clicked: /, '')];
  if (/^could not/.test(row.result || '')) return ['could not', 'covered or moved'];
  return ['opened', row.result];
}
for (const x of census) {
  const key = x.kind === 'link' ? `link|${/^https?:/.test(x.href) ? normUrl(x.href) : x.href.split(':')[0] + '|' + x.name}` : `${x.kind}|${x.name}|${x.icon_only}`;
  const row = x.row && `${x.row}|${x.icon_only}`;
  const twin = first.get(key) || (x.kind === 'button' && row && !explored.has(`${x.name}|${x.icon_only}`) && firstRow.get(row));
  if (twin && twin.width !== x.width && twin.page === x.page && first.get(key)) continue; // the same control at another width is not a second control
  const e = { page: x.page, control: x.name, kind: x.kind };
  if (twin) Object.assign(e, { status: 'same as', why: `"${twin.control}" on ${twin.page}` });
  else { const [status, why] = outcome(x); Object.assign(e, { status, why }); }
  if (!first.has(key)) first.set(key, { ...e, width: x.width });
  if (row && !firstRow.has(row)) firstRow.set(row, first.get(key));
  accounted.push(e);
}
const count = s => accounted.filter(e => e.status === s).length;
const coverage = { controls: accounted.length, opened: count('opened'), same: count('same as'), held: count('held'), could_not: count('could not') };
const coverageLine = `${coverage.controls} controls: ${coverage.opened} opened, ${coverage.same} the same as those, ${coverage.held} held for safety, ${coverage.could_not} could not be opened.`;
const unique = [...explored.values()];
const wasClicked = r => !/^not clicked|^could not click/.test(r.result || '');
const openedCount = unique.filter(r => /^(opened|went|changed)/.test(r.result || '')).length;
const notClicked = unique.filter(r => /^not clicked/.test(r.result || ''));
const totals = { controls: unique.length, clicked: unique.filter(wasClicked).length, opened_something: openedCount, did_nothing: unique.filter(r => r.result === 'nothing visible happened').length, not_clicked: notClicked.length, caused_errors: unique.filter(r => r.errors.length).length };
writeFileSync(join(outDir, 'explore.json'), JSON.stringify({ target, widths, signed_in_with: ctx.mode !== 'none' ? ctx.label : null, coverage, accounted, totals, use, controls: rows, switches: toggles, options: optionRows, settings: settingRows, fields: fieldRows, dialogs_closed: dialogList(local), not_followed: notFollowedList(local), back_controls: backs, tab_groups: tabGroups, motion, motion_system: motionSystemSeen, leads: merged }, null, 2) + '\n');
const md = ['# Explore: every safe control', '',
  `${totals.controls} control(s) at ${widths.join(' and ')} wide: ${totals.opened_something} opened something, ${totals.did_nothing} did nothing visible, ${totals.not_clicked} not clicked, ${totals.caused_errors} caused errors.`, '',
  `**${coverageLine}**`, '',
  ...(count('held') + count('could not') ? ['Held or could not be opened:', '', ...[...new Set(accounted.filter(e => /^(held|could not)$/.test(e.status)).map(e => `- "${e.control}" on ${e.page}: ${e.status}, ${e.why}`))], ''] : []),
  'Open what you can of the **not clicked** list by hand when its name makes the effect clear and it cannot save, send or spend. `leads.md` lists every lead below, with its fix.', '',
  '## Leads', '', '| Lead | Check | What it found | Widths | Pages |', '| --- | --- | --- | --- | --- |',
  ...(merged.length ? merged.map(l => `| ${l.id} | ${l.kind} | ${l.what.replace(/\|/g, '/')} | ${l.widths.join(', ')} | ${l.pages.join(', ')} |`) : ['| none | | | | |']),
  ...(USE ? ['', '## Used as a user: switches flipped and turned back', '',
    `${use.switches_flipped} of ${use.switches_found} switch(es) flipped, ${use.turned_back} turned back.${use.back_after_reload.length ? ` Back after reload (clicking again did not turn them back, loading the page again did): ${use.back_after_reload.join(', ')}.` : ''}${use.not_turned_back.length ? ` **Not back: ${use.not_turned_back.join(', ')}. Tell the owner and list it in Left behind.**` : ''} Count each flipped switch as one action in the header's "Used as a user: yes (N actions)".`, '',
    `Actions by this script, for that count: **${use.switches_flipped + use.option_picks + use.settings_changed}** (${use.switches_flipped} switch(es) flipped, ${use.option_picks} option pick(s), ${use.settings_changed} setting(s) changed).`, '',
    ...(limits ? [`The owner's limits (${limits.file}): "${limits.owner_words}". Held by the owner's limit and not flipped: ${heldSwitches.length ? [...new Set(heldSwitches.map(t => `"${t.switch}" (${t.held_action})`))].join(', ') : 'no switch matched a held action'}. Name what was held in Not verified.`, ''] : []),
    ...(use.audit_holds.length ? [`Held by the audit's safety rules (not the owner's limit): ${[...new Set(use.audit_holds.map(x => `"${x.name}" (${x.rule})`))].slice(0, 12).join(', ')}. In Not verified, say "held by the audit's safety rules" and name the rule.`, ''] : []),
    '| Page | Opened from | Switch | Was | Flipped to | Ends | What appeared away from the switch | Before | After |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...(toggles.length ? toggles.map(t => `| ${t.page} | ${t.opener || '(on the page)'} | ${t.switch.replace(/\|/g, '/')} | ${t.before === 'true' ? 'on' : 'off'} | ${t.skipped ? `not flipped: ${t.skipped}` : (t.after === 'true' ? 'on' : t.after === 'false' ? 'off' : t.after)} | ${t.skipped ? '' : (t.restored ? 'back as it was' : t.back_after_reload ? 'back after reload' : `NOT BACK (${t.final})`)} | ${t.added.map(a => `"${a.text}"${a.near_message_box ? ' (near the message box)' : ''}`).join(', ').replace(/\|/g, '/')}${t.url_changed ? ' · the URL changed' : ''} | ${t.shots.before || ''} | ${t.shots.after || ''} |`) : ['| none | | No switches found | | | | | | |'])]
    : ['', '## Switches', '', 'Not flipped. Flipping switches needs the owner\'s yes to "use the app like a real user" (then run this again with `--use`). Until then, write in Not verified: "How features behave when used (switches, sending, results)".']),
  '', '## Option controls', '', ...(optionRows.length ? [`${PICK ? (USE ? 'Picked with the owner\'s yes' : 'Picked because the run was not signed in (nothing is saved to an account)') : 'Not picked'}: each option of a theme switcher, view toggle or segmented control in turn, then the first state again. An option that can no longer be picked afterwards is an option-vanished lead.${USE && picked.length ? ` Count each pick as one action in the header's "Used as a user" count (${use.option_picks} picks).` : ''}${use.options_not_put_back.length ? ` **Not put back: ${use.options_not_put_back.join(', ')}. Tell the owner and list it in Left behind.**` : ''}${use.options_back_after_reload.length ? ` Back only after a reload: ${use.options_back_after_reload.join(', ')}.` : ''}`, '',
    '| Page | Control | Kind | Options at first | Was on | After each pick | Vanished | Ends |', '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...optionRows.map(r => `| ${r.page} | ${r.control.replace(/\|/g, '/')} | ${r.form} | ${r.options_before.join(', ').replace(/\|/g, '/')} | ${r.was || ''} | ${r.skipped ? `not picked: ${r.skipped}` : r.picks.map(p => `${p.picked}: ${p.shows.join(', ')}`).join(' · ').replace(/\|/g, '/')} | ${r.vanished.map(v => v.option).join(', ')} | ${r.skipped ? '' : r.restored === false ? (r.back_after_reload ? 'back after a reload' : `NOT PUT BACK (${r.ends_on || 'unknown'})`) : r.restored ? 'back as it was' : 'nothing was selected before'} |`)]
    : [PICK ? 'No theme switcher, view toggle or segmented control was found.' : 'Not checked. Picking options needs the owner\'s yes (run this again with `--use`).']),
  ...(askRows.length ? ['', '## Ask the owner', '', 'Held for its cost. **Stop and ask the owner in the chat before you skip it.** On yes, add the name to "cost_ok" in use-limits.json and run this again. On no, name it in Not verified.', '', ...askRows.map(x => `- ${x.ask}`)] : []),
  '', '## Settings after a reload', '', ...(settingRows.length ? [`${PICK ? (USE ? 'Changed with the owner\'s yes' : 'Changed because the run was not signed in (nothing is saved to an account)') : 'Not changed'}: each setting on a settings panel or page was changed, the page was loaded again, and the setting was read. Then it was put back. A setting that shows its old value after the reload is in a setting-not-kept lead. ${changedSettings.length} changed, ${use.settings_reset.length} reset after the reload.${USE ? ` With the owner's yes every setting on a settings page is tried, the ones saved with a Save button too: ${use.settings_saved} saved with a Save button, and each one was put back, saved again and read after one more reload.${neverRows.length ? ` Never touched, whatever the yes: ${[...new Set(neverRows.map(r => `"${r.name}" (${r.never})`))].slice(0, 12).join(', ')}.` : ''}` : ''}${USE && changedSettings.length ? ` Count each changed setting as one action in the header's "Used as a user" count (${use.settings_changed} settings changed).` : ''}${use.settings_not_put_back.length ? ` **Not put back: ${use.settings_not_put_back.join(', ')}. Tell the owner and list it in Left behind.**` : ''}${heldSettings.length ? ` Held by the owner's limits and not changed: ${heldSettings.map(r => `"${r.name}" (${r.held_by})`).join(', ')}. Name what was held in Not verified.` : ''} Controls that were left alone are listed once, at most 8 per reason on a page.`, '',
    '| Page | Panel or opener | Setting | Kind | Was | Changed to | After the reload | Kept | Ends |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...settingRows.map(r => `| ${r.page} | ${r.opener || r.place || '(on the page)'} | ${r.name.replace(/\|/g, '/')} | ${r.kind} | ${String(r.before).replace(/\|/g, '/')} | ${r.changed ? String(r.changed_to).replace(/\|/g, '/') : `not changed: ${r.skipped}`} | ${r.changed ? (r.after_reload === null ? 'not found' : String(r.after_reload).replace(/\|/g, '/')) : ''} | ${!r.changed ? '' : r.kept === false ? '**no: reset**' : r.kept ? 'yes' : `unknown${r.note ? ` (${r.note})` : ''}`} | ${!r.changed ? '' : r.restored ? (r.back_confirmed ? `back as it was, read after a reload${r.saved_with ? ` (saved with "${r.saved_with}")` : ''}` : r.back_after_reload ? 'back after a reload' : 'back as it was') : `NOT PUT BACK (${r.final})`} |`)]
    : [PICK ? 'No slider, switch, dropdown or option group was found.' : 'Not checked. Changing settings needs the owner\'s yes (run this again with `--use`).']),
  '', '## Back controls', '', ...(backs.length ? ['Each in-app back control was reached from another page and clicked. It should land on the page the user came from.', '', '| Back control | On page | Width | Came from | Landed on | Result |', '| --- | --- | --- | --- | --- | --- |',
    ...backs.flatMap(b => b.routes.map(r => `| ${b.control.replace(/\|/g, '/')} | ${r.went_to} | ${r.width} | ${r.came_from} | ${r.landed_on || ''} | ${r.result === 'went elsewhere' ? '**went elsewhere**' : r.result} |`))]
    : ['No in-app back control was found on a page reached from another page.']),
  '', '## Sibling tabs', '', ...(tabGroups.length ? ['Each tab of a section was opened. The content should start at the same height on every tab, with the same back control and title.', '', '| Tabs | Width | Tab | Content starts at | Back control | Page title | Top action |', '| --- | --- | --- | --- | --- | --- | --- |',
    ...tabGroups.flatMap(g => g.tabs.map(t => `| ${g.group.replace(/\|/g, '/')} | ${g.width} | ${t.name.replace(/\|/g, '/')} | ${t.content_top === null ? 'no content' : t.content_top + 'px'} | ${t.back ? 'yes' : 'no'} | ${(t.title || 'none').replace(/\|/g, '/')} | ${(t.top_action || 'none').replace(/\|/g, '/')} |`))]
    : ['No group of tabs or linked sub-pages was found.']),
  '', '## Motion', '', ...(motion.length ? [`How each thing that opened at ${widths[0]} wide appeared, and how it went when Escape closed it ("not seen" when Escape did not close it). Compare it with \`references/motion.md\`: a guide to motion that feels made with care, not the only correct style.`, '', '| Page | Control | Opened | Appears | Disappears | Long tasks |', '| --- | --- | --- | --- | --- | --- |',
    ...motion.map(m => `| ${m.page} | ${m.control.replace(/\|/g, '/')} | ${m.opened} | ${motionCell(m.appear)} | ${m.disappear ? motionCell(m.disappear) : 'not seen'} | ${m.long_tasks_ms.length ? m.long_tasks_ms.map(n => `${n}ms`).join(', ') : 'none'} |`),
    '', `Curves that move things: ${motionSystemSeen.easings.length ? motionSystemSeen.easings.map(e => `${e.curve} (${e.controls.length})`).join(', ') : 'none seen'}. Durations when opening: ${motionSystemSeen.durations.open.map(d => `${d.ms}ms (${d.controls.length})`).join(', ') || 'none seen'}. When closing: ${motionSystemSeen.durations.close.map(d => `${d.ms}ms (${d.controls.length})`).join(', ') || 'none seen'}. The number is how many controls use it. A system has 1 or 2 curves and a few durations.`]
    : ['Nothing that opened was seen opening.']),
  '', '## Controls', '', '| Page | Width | Control | Icon only | Tooltip | What happened | Errors | Screenshot |', '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ...rows.map(r => `| ${r.page} | ${r.width} | ${r.control.replace(/\|/g, '/')} | ${r.icon_only ? 'yes' : ''} | ${r.tooltip || (r.icon_only && r.width > 500 ? 'none' : '')} | ${(r.result || '').replace(/\|/g, '/')} | ${r.errors.join('; ').replace(/\|/g, '/')} | ${r.shot || ''} |`)];
md.push(...dialogNote(local));
md.push(...notFollowedNote(local));
writeFileSync(join(outDir, 'explore.md'), md.join('\n') + '\n');
console.log(`explore: ${coverageLine}`);
console.log(`explore: ${totals.controls} control(s), ${totals.opened_something} opened something, ${merged.length} lead(s), ${totals.not_clicked} not clicked${USE ? `, ${use.switches_flipped} switch(es) flipped, ${use.turned_back} turned back${use.back_after_reload.length ? `, ${use.back_after_reload.length} back after reload` : ''}${use.not_turned_back.length ? `, ${use.not_turned_back.length} NOT BACK` : ''}` : ''}${limits ? `, ${heldSwitches.length + heldSettings.length} held by the owner's limits` : ''}${changedSettings.length ? `, ${changedSettings.length} setting(s) changed, ${use.settings_reset.length} reset after a reload${use.settings_not_put_back.length ? `, ${use.settings_not_put_back.length} NOT PUT BACK` : ''}` : ''} · ${outDir}`);
for (const x of askRows) console.log(`explore: STOP. "${x.name}" was held for its cost. Ask the owner in the chat now, as the last thing on screen, and wait: ${x.ask}\n      On yes: add its name to "cost_ok" in use-limits.json and run this again. On no: name it in Not verified. Never skip it without asking.`);

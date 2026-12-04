#!/usr/bin/env node
// Design-system drift: does the same kind of component look the same on every screen?
// Usage: node <skill>/scripts/consistency.mjs <index.html|url> --audit <audit> [--routes "#/,/settings"]
//        [--labels file.json] [--tokens tokens.css]
//        (older form, still works: [--crawl crawl.json] [--profile dir] [--session session.json] [--out dir])
// --audit: this audit's folder. The sign-in comes from <audit>/signin.json, the screens from
// <audit>/screens/crawl.json, and the results go to <audit>/consistency.
//
// With --out (how the audit runs it): it visits the start page, --routes and every screen in --crawl,
// signed in when --profile or --session is given, and measures each component of these kinds:
//   search inputs, text inputs, dropdowns, primary buttons, cards, list rows and side panels.
// For each kind it compares corner radius, background, border, height and font size across screens,
// with a small tolerance (2px radius, 4px height, 1px font size, close colors count as the same).
// When most screens share one look and a screen has a different one, that is a "component-drift" lead:
// one lead per kind, naming the odd one out, with a crop of the usual look and of the odd one.
// Three or more looks of one component that do the same job (cards of a similar size, primary buttons,
// text inputs, dropdowns, pills, dialogs) are a "component-versions" lead instead: one problem, one lead.
//
// It also builds one design-system inventory across every screen (0.11):
//   Tokens            every color, spacing value (padding and gap), corner radius, font size, font weight and
//                     shadow in use, with how many elements use it. An element that is on every screen (the
//                     top bar) counts once. Browser defaults the author did not set are left out.
//   Off-system values a value used once or twice that sits next to a value used much more often (14px padding
//                     where the rest is 12 or 16): one "off-system-value" lead per token type.
//   Versions          how many looks each component type has, with a crop of each.
//   Native vs custom  a dropdown, date input or checkbox drawn by the browser on one screen and a custom-built
//                     one of the same kind on another: one "native-custom-mix" lead per kind.
// Nothing is clicked, so a dialog is only counted when it is open as the page loads.
// Writes consistency.json (leads, inventory and design_system), consistency.md and K##-*.png to --out (the
// skill passes <audit>/consistency). consistency.md starts with a "Design system" section whose summary line
// goes in the pain map. Leads are C##: decide each one in the pain map's Script leads.
// Exit 0 ran, 2 usage, 3 the app signed us out.
//
// Without --out (a quick check of one page, for a build): prints pass or fail and exits 0 or 1.
// It flags the same visible label with two background colors, off-scale margin or gap inside
// [data-measure], badge colors that are not a hex token from --tokens, and label-table misses.
// Labels file: { "remove": ["Remove"], "save": ["Save"] }. A data-action value must use one of those words.
//
// --profile / --session: stay signed in (see crawl.mjs). The profile is tried first.
import { openContext, signInFlags, openTarget, pagesToVisit, settle, auditFolder, auditPaths, landedOn, DANGER, uncover, dialogList, dialogNote, notFollowedList, notFollowedNote, parkMouse } from './browser.mjs';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

const args = process.argv.slice(2);
const valueFlags = ['--labels', '--tokens', '--profile', '--session', '--out', '--crawl', '--routes', '--audit'];
const target = args.find((a, i) => !a.startsWith('--') && !valueFlags.includes(args[i - 1]));
if (!target) {
  console.error('usage: node <skill>/scripts/consistency.mjs <index.html|url> [--crawl crawl.json] [--routes ...] [--profile dir] [--session file] [--out dir] [--labels file.json] [--tokens tokens.css]');
  process.exit(2);
}
const flag = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const { session, profile, landed } = signInFlags(args, 'consistency');
const paths = auditPaths(args, 'consistency');
const outDir = flag('--out') || auditFolder(args) ? paths.out : null;
const labels = flag('--labels') && existsSync(flag('--labels')) ? JSON.parse(readFileSync(flag('--labels'), 'utf8')) : {};
const tokenHex = new Set();
if (flag('--tokens') && existsSync(flag('--tokens'))) {
  for (const match of readFileSync(flag('--tokens'), 'utf8').matchAll(/#([0-9a-f]{6})\b/gi)) tokenHex.add(match[1].toLowerCase());
}
const SCALE = new Set([0, 4, 8, 16, 24, 32, 40, 48, 64]);

// One page, for a build check: label colors, the spacing scale, badge tokens and the label table.
const QUICK = scale => {
  const rgb = value => {
    const m = value.match(/rgba?\(([^)]+)\)/);
    if (!m) return value;
    const parts = m[1].split(',').map(x => x.trim());
    return parts.slice(0, 3).map(n => Number(n).toString(16).padStart(2, '0')).join('');
  };
  const buttons = [...document.querySelectorAll('button, [data-button]')].filter(el => el.offsetParent !== null).map(el => ({
    text: (el.innerText || '').replace(/\s+/g, ' ').trim(),
    bg: rgb(getComputedStyle(el).backgroundColor),
    action: el.getAttribute('data-action') || '',
  }));
  const badges = [...document.querySelectorAll('[data-badge]')].map(el => ({
    text: (el.innerText || '').replace(/\s+/g, ' ').trim(),
    bg: rgb(getComputedStyle(el).backgroundColor),
  }));
  const spaces = [];
  const rootEl = document.querySelector('[data-measure]') || document.body;
  rootEl.querySelectorAll('*').forEach(el => {
    const s = getComputedStyle(el);
    for (const prop of ['marginTop', 'marginBottom', 'rowGap', 'columnGap']) {
      const raw = s[prop];
      if (!raw || raw === 'normal') continue;
      for (const part of raw.split(' ')) {
        if (!part.endsWith('px')) continue;
        const n = Math.round(parseFloat(part));
        if (n !== 0 && !scale.includes(n)) spaces.push(`${prop} ${n}px`);
      }
    }
  });
  return { buttons, badges, spaces: [...new Set(spaces)].slice(0, 20) };
};

// Every component of a kind on this page, with the look a person sees.
const COMPONENTS = (danger) => {
  const D = new RegExp(danger, 'i');
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const shown = el => vis(el) && (!el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true }));
  const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const rgba = c => { const m = (c || '').match(/[\d.]+/g) || [0, 0, 0, 0]; return { r: +m[0], g: +m[1], b: +m[2], a: m[3] === undefined ? 1 : +m[3] }; };
  const hex = c => { const x = rgba(c); return '#' + [x.r, x.g, x.b].map(n => Math.round(n).toString(16).padStart(2, '0')).join(''); };
  const drawn = el => { const s = getComputedStyle(el); return rgba(s.backgroundColor).a > 0.05 || parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderBottomWidth) > 0 || s.boxShadow !== 'none'; };
  // The colour a person sees behind something: the nearest ancestor that paints a background.
  const behind = el => { for (let x = el; x; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; if (rgba(c).a > 0.5) return hex(c); } return '#ffffff'; };
  // The box a person sees as "the field": the input itself, or the wrapper that draws its border.
  const fieldBox = el => {
    let x = el;
    for (let i = 0; i < 3 && x; i++) {
      if (drawn(x)) return x;
      const p = x.parentElement; if (!p) break;
      const pr = p.getBoundingClientRect(), r = el.getBoundingClientRect();
      if (pr.height > r.height + 28 || pr.width > r.width * 2.5 + 80) break;
      x = p;
    }
    return el;
  };
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); // a focus ring is not drift
  let n = 0;
  const out = [];
  // role: what job the component does. Only components with the same role are counted as versions of each other.
  const look = (kind, el, label, props, textEl = el, role = kind) => {
    const s = getComputedStyle(el), r = el.getBoundingClientRect(), bg = rgba(s.backgroundColor), bw = parseFloat(s.borderTopWidth) || 0;
    const all = {
      radius: Math.round(Math.min(parseFloat(s.borderTopLeftRadius) || 0, r.height / 2)),
      background: bg.a > 0.05 ? hex(s.backgroundColor) : `none on ${behind(el)}`,
      border: bw > 0 ? `${Math.round(bw * 2) / 2}px ${hex(s.borderTopColor)}` : 'none',
      height: Math.round(r.height),
      font: Math.round(parseFloat(getComputedStyle(textEl).fontSize)),
    };
    el.dataset.src = 'k' + (++n);
    out.push({ kind, label: String(label || '').slice(0, 50), mark: el.dataset.src, look: Object.fromEntries(props.map(p => [p, all[p]])), job: { role, width: kind === 'card' ? Math.round(r.width) : 0 } });
  };
  const SEARCH = 'input[type=search], [role=searchbox], input[placeholder*="search" i], input[aria-label*="search" i], input[name*="search" i], input[id*="search" i]';
  const FIELD = ['radius', 'background', 'border', 'height', 'font'];
  for (const el of document.querySelectorAll(SEARCH)) if (shown(el) && !el.disabled) look('search input', fieldBox(el), el.getAttribute('placeholder') || el.getAttribute('aria-label') || 'search', FIELD, el);
  for (const el of document.querySelectorAll('input:not([type]), input[type=text], input[type=email], input[type=url], input[type=tel], input[type=number], input[type=password], select, textarea')) {
    if (!shown(el) || el.disabled || el.matches(SEARCH) || el.getBoundingClientRect().width < 60) continue;
    // A dropdown is its own kind: browsers draw it differently from a text field.
    look(el.tagName === 'SELECT' ? 'dropdown' : 'text input', fieldBox(el), el.getAttribute('placeholder') || el.getAttribute('aria-label') || el.name || el.tagName.toLowerCase(), el.tagName === 'TEXTAREA' ? ['radius', 'background', 'border', 'font'] : FIELD, el);
  }
  // Primary buttons: filled with a real colour (not grey or near-black), with words on them.
  // Tabs, switches and chips that fill in when picked are not primary buttons.
  const accent = c => { const x = rgba(c); if (x.a < 0.5) return false; const mx = Math.max(x.r, x.g, x.b), mn = Math.min(x.r, x.g, x.b); return mx > 80 && (mx - mn) / mx > 0.25; };
  // A red fill says "this destroys something": it is not a version of the primary button.
  const red = c => { const x = rgba(c), mx = Math.max(x.r, x.g, x.b), mn = Math.min(x.r, x.g, x.b); if (mx === mn || x.r !== mx) return false; const h = (60 * ((x.g - x.b) / (mx - mn)) + 360) % 360; return h <= 12 || h >= 345; };
  for (const el of document.querySelectorAll('button, [role=button], a[class*=btn i], a[class*=button i], input[type=submit]')) {
    const t = text(el) || el.value || '';
    if (!shown(el) || el.disabled || !/[\p{L}]/u.test(t) || D.test(t) || !accent(getComputedStyle(el).backgroundColor)) continue;
    if (el.matches('[role=tab], [aria-pressed], [aria-selected], [aria-current], [role=switch]') || el.closest('[role=tablist], nav') || el.getBoundingClientRect().height < 28) continue;
    look('primary button', el, t, ['radius', 'background', 'height', 'font'], el, red(getComputedStyle(el).backgroundColor) ? 'destructive button' : 'primary button');
  }
  // Cards and list rows: repeated siblings of one shape. One entry per group, taken from its first item.
  const sig = el => el.tagName + '.' + [...el.classList].filter(c => !/^(odd|even|active|selected|current|is-|has-)/.test(c)).sort().join('.');
  const chrome = el => !!el.closest('nav, aside, header, footer, [role=navigation], [role=dialog], [role=menu]');
  const seen = new Set();
  for (const parent of document.querySelectorAll('body *')) {
    const kids = [...parent.children].filter(shown);
    if (kids.length < 2) continue;
    const groups = {};
    for (const k of kids) (groups[sig(k)] = groups[sig(k)] || []).push(k);
    for (const items of Object.values(groups)) {
      if (items.length < 2 || seen.has(items[0]) || chrome(items[0])) continue;
      const r = items[0].getBoundingClientRect();
      const row = items.length >= 3 && r.width >= 200 && r.height >= 24 && r.height <= 96 && items[0].matches('li, tr, [role=row], [role=listitem], [role=option], a, div');
      const card = r.width >= 120 && r.height >= 96 && drawn(items[0]) && !items[0].querySelector('table');
      if (card) { seen.add(items[0]); look('card', items[0], text(items[0].querySelector('h1, h2, h3, h4, [class*=title i]') || items[0]), ['radius', 'background', 'border']); }
      else if (row && text(items[0])) { seen.add(items[0]); look('list row', items[0], text(items[0]), ['radius', 'background', 'font']); }
    }
  }
  // Side panels, by the side they sit on.
  for (const el of document.querySelectorAll('aside, [role=complementary], [class*=sidebar i], [class*=side-panel i], [class*=sidepanel i]')) {
    const r = el.getBoundingClientRect();
    if (!shown(el) || r.width < 160 || r.height < 240 || r.width > innerWidth * 0.5 || el.parentElement?.closest('[data-src]')) continue;
    look(r.left + r.width / 2 < innerWidth / 2 ? 'left panel' : 'right panel', el, el.getAttribute('aria-label') || text(el.querySelector('h1, h2, h3') || { innerText: '' }) || 'panel', ['radius', 'background', 'border']);
  }

  // ---- Added for the design-system inventory. These kinds are listed after the ones above, so nothing
  // above is measured differently, and they are only ever compared with their own kind.
  const inMenu = el => !!el.closest('nav, [role=navigation], [role=menubar], [role=tablist], [role=menu]');
  const chevron = el => !!el.querySelector('svg, [class*=chevron i], [class*=caret i], [class*=arrow i]') || /[\u25be\u25bc\u2304\u02c5\u25bf\u23f7]/.test(el.textContent || '')
    || ['::before', '::after'].some(p => !/^(none|normal|"")$/.test(getComputedStyle(el, p).content)) || getComputedStyle(el).backgroundImage !== 'none';
  // Custom dropdowns: what an app builds in place of a <select>. A box to type in (autocomplete) is not one,
  // and a button that opens a menu only counts when it shows a chevron and is not an actions or account menu.
  const picks = [];
  for (const el of document.querySelectorAll('[role=combobox], [aria-haspopup=listbox], button[aria-haspopup], [role=button][aria-haspopup]')) {
    const r = el.getBoundingClientRect(), pop = el.getAttribute('aria-haspopup'), t = text(el);
    if (el.matches('input, select, textarea') || !shown(el) || inMenu(el) || el.querySelector('input:not([type=hidden])') || r.width < 40 || r.height < 20 || r.height > 64) continue;
    const picker = el.getAttribute('role') === 'combobox' || pop === 'listbox'
      || (/^(true|menu)$/.test(pop || '') && chevron(el) && /[\p{L}\d]/u.test(t) && !el.closest('header') && !el.querySelector('img') && !/^(actions?|more|options|menu|account|profile|add|new|create|share|export|help)\b/i.test(t));
    if (picker && !picks.some(p => p.contains(el))) picks.push(el);
  }
  for (const el of picks) look('custom dropdown', el, text(el) || el.getAttribute('aria-label') || 'dropdown', FIELD);
  // Pills (badges, chips, tags): small, filled or outlined, a few words. Compared by shape and size only:
  // a green "Active" and a gray "Paused" are one style.
  const PILL = /(^|[-_\s])(badge|pill|chip|tag|status)([-_\s]|$)/i;
  let pills = 0;
  for (const el of document.querySelectorAll('body *')) {
    if (pills >= 40) break;
    if (el.children.length > 1 || ['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'A', 'TD', 'TH', 'LI', 'KBD', 'CODE'].includes(el.tagName) || el.dataset.src) continue;
    const r = el.getBoundingClientRect();
    if (r.height < 14 || r.height > 32 || r.width < 16 || r.width > 200) continue;
    const s = getComputedStyle(el), t = text(el);
    const round = (parseFloat(s.borderTopLeftRadius) || 0) >= r.height / 2 - 1;
    if (!shown(el) || !t || t.length > 30 || !drawn(el) || !(round || PILL.test(typeof el.className === 'string' ? el.className : '')) || inMenu(el) || el.closest('button, a, [role=button], [role=tab], [role=switch], [role=checkbox], label')) continue;
    if (/^\p{L}{1,2}$/u.test(t) && Math.abs(r.width - r.height) <= 2) continue; // initials in a circle: an avatar
    pills++;
    look('pill', el, t, ['radius', 'height', 'font'], el, /^[\d+,.\s]+$/.test(t) ? 'count pill' : 'pill');
  }
  // Dialogs that are open as the page loads (nothing is clicked). When the dialog element is the dimmed
  // layer over the whole page, the box inside it is the one a person sees.
  for (const el of document.querySelectorAll('[role=dialog], [role=alertdialog], [aria-modal=true], dialog[open]')) {
    if (!shown(el) || el.parentElement?.closest('[role=dialog], [role=alertdialog], [aria-modal=true], dialog[open]')) continue;
    const covers = x => { const r = x.getBoundingClientRect(); return r.width >= innerWidth * 0.9 && r.height >= innerHeight * 0.9; };
    const box = !covers(el) ? el : [...el.querySelectorAll(':scope > *, :scope > * > *')].find(x => shown(x) && drawn(x) && !covers(x));
    if (!box || box.getBoundingClientRect().width < 200 || box.getBoundingClientRect().height < 100) continue;
    look('dialog', box, el.getAttribute('aria-label') || text(el.querySelector('h1, h2, h3, [role=heading]') || { innerText: '' }) || 'dialog', ['radius', 'background', 'border']);
  }

  // Native or custom: every dropdown, date input and checkbox, with who draws it. "appearance: none" means
  // the author draws it, so it counts as custom even though it is a native element underneath.
  const controls = [];
  const control = (kind, drawnBy, el, label, box = el) => { box.dataset.ctl = 'c' + (controls.length + 1); controls.push({ kind, drawn: drawnBy, label: String(label || '').replace(/\s+/g, ' ').trim().slice(0, 50), mark: box.dataset.ctl }); };
  const labelOf = el => el.closest('label') || (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) || null;
  const named = el => el.getAttribute('aria-label') || (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => text(document.getElementById(id) || { innerText: '' })).join(' ').trim() || text(labelOf(el) || { innerText: '' }) || el.getAttribute('placeholder') || el.name || text(el);
  const own = el => getComputedStyle(el).appearance === 'none' ? 'custom' : 'native';
  for (const el of document.querySelectorAll('select')) if (shown(el) && !el.multiple && el.size <= 1) control('dropdown', own(el), el, named(el));
  for (const el of picks) control('dropdown', 'custom', el, named(el));
  for (const el of document.querySelectorAll('input[type=date], input[type=datetime-local], input[type=time]')) if (shown(el)) control('date input', own(el), el, named(el));
  const DATE_HINT = /\b(dd|mm|yyyy)\s*[\/.-]\s*(dd|mm|yy(yy)?)\b|\b(pick|select|choose) (a |the )?date\b/i;
  for (const el of document.querySelectorAll('input:not([type]), input[type=text], button, [role=button], [role=combobox]')) {
    if (!shown(el) || inMenu(el)) continue;
    const cls = (typeof el.className === 'string' ? el.className : '') + ' ' + (typeof el.parentElement?.className === 'string' ? el.parentElement.className : '');
    const field = el.tagName === 'INPUT' && (DATE_HINT.test(el.getAttribute('placeholder') || '') || /date-?picker|flatpickr/i.test(cls) || el.hasAttribute('data-datepicker'));
    const opener = el.tagName !== 'INPUT' && /^(dialog|grid|true)$/.test(el.getAttribute('aria-haspopup') || '') && /\b(pick|select|choose|change) (a |the )?date\b|\bcalendar\b|\b(dd|mm)\s*[\/.-]\s*(dd|mm)\b/i.test(named(el));
    if (field || opener) control('date input', 'custom', el, named(el));
  }
  const small = el => { const r = el.getBoundingClientRect(); return r.width <= 480 && r.height <= 120; };
  // Something drawn at the size of a checkbox or a switch: the element itself, or a ::before / ::after on it.
  const boxSized = (x, pseudo = null) => {
    const s = getComputedStyle(x, pseudo), r = pseudo ? { width: parseFloat(s.width) || 0, height: parseFloat(s.height) || 0 } : x.getBoundingClientRect();
    if (pseudo ? /^(none|normal)$/.test(s.content) : !shown(x)) return false;
    return r.width >= 12 && r.width <= 64 && r.height >= 12 && r.height <= 36 && (rgba(s.backgroundColor).a > 0.05 || parseFloat(s.borderTopWidth) > 0);
  };
  for (const el of document.querySelectorAll('input[type=checkbox]')) {
    const r = el.getBoundingClientRect(), stand = labelOf(el) || el.parentElement;
    // A checkbox the author hides and draws again (a box or a switch on its label) is custom. A hidden
    // checkbox with nothing box-sized drawn next to it only holds a state (it opens a menu): not counted.
    if (shown(el) && r.width >= 8 && r.height >= 8) control('checkbox', own(el), el, named(el), stand && small(stand) ? stand : el);
    else if (stand && shown(stand) && !stand.closest('[role=checkbox], [role=switch]') && [stand, ...stand.querySelectorAll('*')].some(x => x !== el && (boxSized(x) || boxSized(x, '::before') || boxSized(x, '::after')))) control('checkbox', 'custom', el, named(el), small(stand) ? stand : el);
  }
  for (const el of document.querySelectorAll('[role=checkbox], [role=switch]')) if (el.tagName !== 'INPUT' && shown(el)) control('checkbox', 'custom', el, named(el));
  return { found: out, controls };
};

// Every design token in use on this page: colors, spacing (padding and gap), corner radius, font size, font
// weight and shadow. Each element counts once per value, and comes back as a number that is the same on
// every screen it appears on, so a top bar seen on 7 screens is still one use.
// want: [{ type, value }] to find again on a second visit; the first element of each is marked for a crop.
const TOKENS = (want) => {
  const canvas = document.createElement('canvas').getContext('2d'), parsed = new Map();
  // Any CSS color (rgb, oklch, color-mix) as { r, g, b, a }: the canvas turns it into plain sRGB.
  const rgba = c => {
    if (parsed.has(c)) return parsed.get(c);
    let m = /^rgba?\(/.test(c) ? c.match(/[\d.]+/g) : null, x = null;
    if (!m && canvas) { canvas.fillStyle = '#000'; canvas.fillStyle = c; const f = canvas.fillStyle; m = f[0] === '#' ? [1, 3, 5].map(i => parseInt(f.slice(i, i + 2), 16)) : f.match(/[\d.]+/g); }
    if (m && m.length >= 3) x = { r: +m[0], g: +m[1], b: +m[2], a: m[3] === undefined ? 1 : +m[3] };
    parsed.set(c, x);
    return x;
  };
  const col = c => { const x = rgba(c); return !x || x.a < 0.05 ? null : '#' + [x.r, x.g, x.b].map(n => Math.round(n).toString(16).padStart(2, '0')).join('') + (x.a < 0.995 ? ` ${Math.round(x.a * 100)}%` : ''); };
  const px = v => parseFloat(v) || 0;
  // What the browser gives a bare element of this tag: read from an empty frame that has none of the app's
  // CSS. A value that matches it was not chosen by the author (the 40px indent of a list, the padding of a
  // plain button, a heading's size and weight), so it is not a token.
  let frame = null, bareDoc = null;
  try {
    frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:400px;height:200px;border:0;visibility:hidden';
    document.documentElement.appendChild(frame);
    bareDoc = frame.contentDocument;
    try { bareDoc.open(); bareDoc.write('<!doctype html><html><body></body></html>'); bareDoc.close(); } catch {}
  } catch { bareDoc = null; }
  const SIDES = ['Top', 'Right', 'Bottom', 'Left'], bares = new Map();
  const bare = el => {
    if (!bareDoc || !bareDoc.body) return null;
    const link = el.tagName === 'A' && el.hasAttribute('href');
    const key = el.tagName + (el.tagName === 'INPUT' ? ':' + el.type : link ? ':link' : '');
    if (!bares.has(key)) {
      let b = null;
      try {
        const x = bareDoc.createElement(el.tagName.toLowerCase());
        if (el.tagName === 'INPUT') x.type = el.type;
        if (link) x.setAttribute('href', '#');
        bareDoc.body.appendChild(x);
        const s = frame.contentWindow.getComputedStyle(x);
        b = { size: px(s.fontSize), weight: s.fontWeight, pad: SIDES.map(d => px(s['padding' + d])), color: s.color, bg: s.backgroundColor, borderW: px(s.borderTopWidth), borderC: s.borderTopColor, radius: s.borderTopLeftRadius, shadow: s.boxShadow };
        x.remove();
      } catch {}
      bares.set(key, b);
    }
    return bares.get(key);
  };
  const hash = str => { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return h; };
  const seen = new Map();
  const classes = el => typeof el.className === 'string' ? el.className.split(/\s+/).filter(c => c && !/^(active|selected|current|open|is-|has-)/.test(c)) : [];
  const words = el => (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  // The same element on another screen gets the same number: its tag, classes and words (or its id), and
  // which one it is when several are alike.
  const idOf = el => { const base = el.id ? `${el.tagName}#${el.id}` : `${el.tagName}.${classes(el).sort().join('.')}|${words(el)}`; const n = (seen.get(base) || 0) + 1; seen.set(base, n); return hash(base + '#' + n); };
  const out = {}, marks = {};
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'BR', 'WBR', 'OPTION', 'OPTGROUP', 'IFRAME', 'HEAD', 'META', 'LINK', 'TITLE']);
  try {
    for (const el of [...document.body.querySelectorAll('*')].slice(0, 8000)) {
      if (SKIP.has(el.tagName) || el.namespaceURI !== 'http://www.w3.org/1999/xhtml') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (el.checkVisibility ? !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) : getComputedStyle(el).visibility === 'hidden') continue;
      const s = getComputedStyle(el), b = bare(el), size = px(s.fontSize);
      const uses = new Map(); // "type|value" -> { use, soft }
      const add = (type, value, use, soft = false) => { const k = type + '|' + value; const u = uses.get(k) || { type, value, use: new Set(), soft }; u.use.add(use); u.soft = u.soft && soft; uses.set(k, u); };
      // Spacing: padding on each side, and the gap of a row or grid with at least two things in it.
      SIDES.forEach((d, i) => {
        const v = px(s['padding' + d]), ua = b ? b.pad[i] : 0;
        if (ua > 0 && (Math.abs(v - ua) < 0.05 || Math.abs(v - ua * size / (b.size || 16)) < 0.05)) return;
        if (Math.round(v) > 1) add('spacing', Math.round(v) + 'px', 'padding');
      });
      if (/flex|grid/.test(s.display) && el.children.length >= 2) for (const g of [s.rowGap, s.columnGap]) if (Math.round(px(g)) > 1) add('spacing', Math.round(px(g)) + 'px', 'gap');
      // Corner radius, on things that draw a box. A fully round corner (a pill, a circle) is "full".
      const bg = rgba(s.backgroundColor), borderOn = SIDES.filter(d => px(s[`border${d}Width`]) > 0 && s[`border${d}Style`] !== 'none');
      const paints = (bg && bg.a >= 0.05) || borderOn.length > 0 || s.boxShadow !== 'none' || /^(IMG|VIDEO|CANVAS)$/.test(el.tagName);
      let inner = null;
      if (paints && !(b && b.radius !== '0px' && s.borderTopLeftRadius === b.radius)) {
        for (const corner of ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft']) {
          const raw = s[`border${corner}Radius`].split(' ')[0], v = raw.endsWith('%') ? px(raw) / 100 * Math.min(r.width, r.height) : px(raw);
          if (v < 0.5) continue;
          if (v >= Math.min(r.width, r.height) / 2 - 0.5) { add('radius', 'full', 'corner'); continue; }
          // A rounded box inside a rounded, padded box: the inner corner is drawn smaller on purpose so the two
          // curves run together. Neither radius is a slip, whichever of the two is the rare one.
          const ps = el.parentElement ? getComputedStyle(el.parentElement) : null, outer = ps ? px(ps.borderTopLeftRadius) : 0, room = ps ? Math.max(px(ps.paddingTop), px(ps.paddingLeft)) + px(ps.borderTopWidth) : 0;
          const pad = Math.max(px(s.paddingTop), px(s.paddingLeft)) + px(s.borderTopWidth);
          if (inner === null) inner = pad > 0 ? [...el.querySelectorAll(':scope > *, :scope > * > *')].slice(0, 40).map(k => px(getComputedStyle(k).borderTopLeftRadius)).filter(k => k > 0) : [];
          add('radius', Math.round(v) + 'px', 'corner', (outer > v && room > 0 && outer - v <= room + 0.5) || inner.some(k => k < v && v - k <= pad + 0.5));
        }
      }
      // Text: size, weight and color, on elements that hold words of their own.
      const hasText = [...el.childNodes].some(n => n.nodeType === 3 && n.nodeValue.trim()) || (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^(checkbox|radio|range|color|file|hidden|image)$/.test(el.type || ''));
      if (hasText) {
        const parentSize = el.parentElement ? px(getComputedStyle(el.parentElement).fontSize) : 16;
        const uaSize = b && Math.abs(b.size - 16) > 0.01 && (Math.abs(size - b.size) < 0.05 || Math.abs(size - b.size / 16 * parentSize) < 0.05);
        if (!uaSize && size > 0) add('font size', Math.round(size * 2) / 2 + 'px', 'text');
        if (!(b && b.weight !== '400' && s.fontWeight === b.weight)) add('font weight', s.fontWeight, 'text');
        // A link left blue, or a field left black on a page whose text is another color, was not chosen.
        const uaColor = b && s.color === b.color && (b.color !== 'rgb(0, 0, 0)' || (/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName) && el.parentElement && getComputedStyle(el.parentElement).color !== s.color));
        if (!uaColor && col(s.color)) add('color', col(s.color), 'text');
      }
      const bareBg = b ? rgba(b.bg) : null;
      if (bg && bg.a >= 0.05 && !(bareBg && bareBg.a >= 0.05 && s.backgroundColor === b.bg)) add('color', col(s.backgroundColor), 'background');
      for (const d of borderOn) { const c = s[`border${d}Color`]; if (!(b && b.borderW > 0 && c === b.borderC && Math.abs(px(s[`border${d}Width`]) - b.borderW) < 0.05) && col(c)) add('color', col(c), 'border'); }
      // Shadows, each layer as: x y blur spread color.
      if (s.boxShadow !== 'none' && !(b && b.shadow !== 'none' && s.boxShadow === b.shadow)) {
        const layers = s.boxShadow.split(/,(?![^(]*\))/).map(layer => { const c = (layer.match(/[a-z-]+\([^)]*\)|#[0-9a-f]+/i) || [''])[0], rest = layer.replace(c, '').trim().split(/\s+/); const inset = rest.includes('inset'); return (inset ? 'inset ' : '') + rest.filter(t => t !== 'inset').map(t => Math.round(px(t) * 2) / 2 + 'px').join(' ') + ' ' + (col(c) || c); });
        add('shadow', layers.join(', '), 'shadow');
      }
      if (!uses.size) continue;
      const id = idOf(el);
      for (const u of uses.values()) {
        const t = out[u.type] = out[u.type] || {}, v = t[u.value] = t[u.value] || { ids: [], soft: [], uses: {}, examples: [] };
        v.ids.push(id);
        if (u.soft) v.soft.push(id);
        for (const use of u.use) (v.uses[use] = v.uses[use] || []).push(id);
        if (v.examples.length < 2) v.examples.push({ element: el.tagName.toLowerCase() + (classes(el)[0] ? '.' + classes(el)[0] : ''), text: words(el) });
        const w = (want || []).findIndex(x => x.type === u.type && x.value === u.value);
        if (w >= 0 && !marks[w]) { marks[w] = 'data-tok-' + w; el.setAttribute(marks[w], ''); }
      }
    }
  } finally { if (frame) frame.remove(); }
  return { tokens: out, marks };
};

const site = await openTarget(target, 'consistency');
const opened = await openContext({ session, profile, name: 'consistency', url: landedOn(landed, site.startUrl) || site.startUrl, launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });
const page = opened.page;
const local = u => u.replace(/^https?:\/\/127\.0\.0\.1:\d+/, '');
// The exit code is set here and used after the browser has closed: a sign-in profile only keeps the
// newest token when the browser closes cleanly.
let exitCode = 0;
try {
  if (!outDir) {
    const response = await page.goto(site.startUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
    if (!response || response.status() >= 400) {
      console.error('consistency: fail');
      console.error(`page did not load (${response ? response.status() : 'no response'}): ${site.startUrl}`);
      exitCode = 1;
    } else {
      const facts = await page.evaluate(QUICK, [...SCALE]);
      const fails = [];
      const byText = new Map();
      for (const button of facts.buttons) {
        if (!button.text) continue;
        const set = byText.get(button.text) || new Set();
        set.add(button.bg);
        byText.set(button.text, set);
      }
      for (const [text, colors] of byText) if (colors.size > 1) fails.push(`label "${text}" uses ${colors.size} backgrounds`);
      for (const button of facts.buttons) {
        if (!button.action || !labels[button.action]) continue;
        const allowed = labels[button.action];
        if (!allowed.includes(button.text)) fails.push(`action ${button.action} says "${button.text}", expected ${allowed.join(' or ')}`);
      }
      if (tokenHex.size) for (const badge of facts.badges) if (!tokenHex.has(badge.bg)) fails.push(`badge "${badge.text}" color #${badge.bg} is not a token`);
      for (const space of facts.spaces) fails.push(`off-scale spacing ${space}`);
      if (fails.length) {
        console.error('consistency: fail');
        for (const line of fails) console.error(line);
        exitCode = 1;
      } else console.log('consistency: pass');
    }
  } else {
    mkdirSync(outDir, { recursive: true });
    const urls = pagesToVisit({ startUrl: site.startUrl, remote: site.remote, routes: flag('--routes'), crawl: paths.crawl, landed, name: 'consistency' });
    // Two looks are the same when every measured property is within tolerance.
    const TOL = { radius: 2, height: 4, font: 1 };
    const tolFor = (kind, k) => kind === 'primary button' && k === 'height' ? 8 : TOL[k]; // a main call to action may be a size up
    const rgb = c => { const m = String(c).match(/#([0-9a-f]{6})\s*$/i); return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : null; };
    const sameColor = (a, b) => { if (a === b) return true; if (/^none/.test(a) !== /^none/.test(b)) return false; const x = rgb(a), y = rgb(b); return !!x && !!y && x.every((v, i) => Math.abs(v - y[i]) <= 12) && (parseFloat(a) || 0) === (parseFloat(b) || 0); };
    const differs = (a, b, kind) => Object.keys(a).filter(k => k in TOL ? Math.abs(a[k] - b[k]) > tolFor(kind, k) : !sameColor(String(a[k]), String(b[k])));
    // Two components do the same job when they have the same role and, for cards, a similar size: a small
    // tile and a page-wide panel are not versions of each other.
    const sameJob = (a, b) => a.role === b.role && (!a.width || !b.width || Math.max(a.width, b.width) <= 2 * Math.min(a.width, b.width));
    const kinds = new Map(); // kind -> [{ look, screens:Set, count, label, screen, shot, jobs }]
    const controlKinds = new Map(['dropdown', 'date input', 'checkbox'].map(k => [k, { native: { pages: new Set(), count: 0, shot: null, example: '' }, custom: { pages: new Set(), count: 0, shot: null, example: '' } }]));
    const tally = new Map(); // token type -> Map(value -> { ids:Set, soft:Set, uses:Map(use -> { ids, pages }), pages:Set, examples })
    const note = (tokens, where) => {
      for (const [type, values] of Object.entries(tokens)) {
        const t = tally.get(type) || new Map();
        tally.set(type, t);
        for (const [value, v] of Object.entries(values)) {
          const e = t.get(value) || { ids: new Set(), soft: new Set(), uses: new Map(), pages: new Set(), examples: [] };
          t.set(value, e);
          v.ids.forEach(i => e.ids.add(i)); v.soft.forEach(i => e.soft.add(i)); e.pages.add(where);
          for (const [use, ids] of Object.entries(v.uses)) { const u = e.uses.get(use) || { ids: new Set(), pages: new Set() }; e.uses.set(use, u); ids.forEach(i => u.ids.add(i)); u.pages.add(where); }
          for (const x of v.examples) if (e.examples.length < 3) e.examples.push({ page: where, ...x });
        }
      }
    };
    let shotN = 0;
    const nextShot = name => `K${String(++shotN).padStart(2, '0')}-${name}.png`;
    const crop = (selector, file) => page.locator(selector).first().screenshot({ path: join(outDir, file), timeout: 5000 }).then(() => file).catch(() => null);
    const visit = async url => {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
      await settle(page);
      await uncover(page, 'consistency');
      // Rest the pointer in the bottom-right corner before the components are listed: at (0, 0) it sits on a
      // left rail, and a rail that opens on hover would be measured open.
      await parkMouse(page);
      await page.waitForTimeout(250);
    };
    for (const url of urls) {
      await visit(url);
      const { found = [], controls = [] } = await page.evaluate(COMPONENTS, DANGER.source).catch(() => ({}));
      for (const c of found) {
        const variants = kinds.get(c.kind) || [];
        kinds.set(c.kind, variants);
        let v = variants.find(x => differs(x.look, c.look, c.kind).length === 0);
        if (!v) {
          v = { look: c.look, screens: new Set(), count: 0, label: c.label, screen: local(url), jobs: [], shot: nextShot(c.kind.replace(/\s+/g, '-')) };
          v.shot = await crop(`[data-src="${c.mark}"]`, v.shot);
          variants.push(v);
        }
        v.screens.add(local(url)); v.count++;
        if (v.jobs.length < 8 && !v.jobs.some(j => j.role === c.job.role && Math.abs(j.width - c.job.width) <= 0.1 * Math.max(j.width, c.job.width))) v.jobs.push(c.job);
      }
      for (const c of controls) {
        const side = controlKinds.get(c.kind)[c.drawn];
        side.pages.add(local(url)); side.count++;
        if (!side.shot) { side.example = c.label; side.shot = await crop(`[data-ctl="${c.mark}"]`, nextShot(`${c.kind.replace(/\s+/g, '-')}-drawn-by-${c.drawn === 'native' ? 'browser' : 'app'}`)); }
      }
      const read = await page.evaluate(TOKENS, []).catch(() => null);
      if (read) note(read.tokens, local(url));
    }

    // ---- Off-system values: used once or twice, right next to a value the app uses all the time ----------
    // Strict on purpose. The neighbour must be used at least COMMON times and TIMES as often, and the app must
    // have a system for that token: few values in common use, and none of them this close to each other.
    const RARE = 2, COMMON = 5, TIMES = 4;
    const num = v => parseFloat(v);
    // 1 to 2px apart and at most a fifth of the larger value: 14 beside 12 or 16, not 6 beside 8.
    const step = (a, b) => { const d = Math.abs(num(a) - num(b)); return d >= 1 && d <= 2 && d / Math.max(num(a), num(b)) <= 0.2; };
    const chan = c => { const m = String(c).match(/#([0-9a-f]{6})(?: (\d+)%)?$/i); return m ? [...[0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)), m[2] === undefined ? 100 : +m[2]] : null; };
    // Colors a person would call the same: no channel more than 4 of 255 apart, same opacity.
    const closeColor = (a, b) => { const x = chan(a), y = chan(b); if (!x || !y || x[3] !== y[3]) return false; const d = Math.max(...[0, 1, 2].map(i => Math.abs(x[i] - y[i]))); return d >= 1 && d <= 4; };
    // Shadows: the same layers, every offset and blur within 2px, the same color or one a person would call the same.
    const closeShadow = (a, b) => {
      const layers = v => String(v).split(', ').map(l => ({ inset: /^inset /.test(l), n: (l.match(/-?[\d.]+px/g) || []).map(num), c: l.slice(l.indexOf('#')) }));
      const x = layers(a), y = layers(b);
      return a !== b && x.length === y.length && x.every((l, i) => l.inset === y[i].inset && l.n.length === y[i].n.length && l.n.every((n, k) => Math.abs(n - y[i].n[k]) <= 2) && (l.c === y[i].c || closeColor(l.c, y[i].c)));
    };
    const RULES = [
      { token: 'color', near: closeColor, system: 12, uses: ['text', 'background', 'border'] },
      { token: 'spacing', near: step, system: 8 },
      { token: 'radius', near: step, system: 5 },
      { token: 'font size', near: (a, b) => { const d = Math.abs(num(a) - num(b)); return d > 0 && d <= 1; }, system: 8 },
      // A weight is only odd when it sits between two weights in common use (500 between 400 and 600). One
      // bolder weight on a brand name or a headline is emphasis, not a slip.
      { token: 'font weight', near: (a, b) => Math.abs(num(a) - num(b)) === 100, system: 4, between: true },
      { token: 'shadow', near: closeShadow, system: 4 },
    ];
    const TOKEN_KEYS = { color: 'colors', spacing: 'spacing', radius: 'radius', 'font size': 'font_sizes', 'font weight': 'font_weights', shadow: 'shadows' };
    const byCount = (a, b) => b.count - a.count || (num(a.value) - num(b.value)) || String(a.value).localeCompare(String(b.value));
    const listOf = type => [...(tally.get(type) || [])].map(([value, e]) => ({ value, count: e.ids.size })).sort(byCount);
    let off = [];
    for (const rule of RULES) {
      for (const use of rule.uses || [null]) {
        const all = [...(tally.get(rule.token) || [])].map(([value, e]) => ({ value, e, count: use ? (e.uses.get(use) || { ids: new Set() }).ids.size : e.ids.size, pages: [...(use ? (e.uses.get(use) || { pages: [] }).pages : e.pages)] })).filter(x => x.count > 0);
        const common = all.filter(x => x.count >= COMMON);
        if (!common.length || common.length > rule.system) continue;
        for (const x of all) {
          // A corner that is smaller only because it sits inside a rounded box is that box's radius, drawn right.
          if (x.count > RARE || (x.e.soft.size && x.e.soft.size >= x.e.ids.size)) continue;
          const near = common.filter(c => c.count >= TIMES * x.count && rule.near(x.value, c.value)).sort(byCount).slice(0, 2).sort((a, b) => num(a.value) - num(b.value) || 0);
          // Where the app's own common values sit this close together (8 and 10, 14 and 16), being 2px from
          // one of them is how the app is built, not a slip.
          if (near.some(n => common.some(c => c !== n && rule.near(n.value, c.value)))) continue;
          if (rule.between && !(near.some(n => num(n.value) < num(x.value)) && near.some(n => num(n.value) > num(x.value)))) continue;
          if (near.length) off.push({ token: rule.token, value: x.value, count: x.count, near: near.map(n => ({ value: n.value, count: n.count })), pages: x.pages, used_as: use || (rule.token === 'spacing' ? [...x.e.uses.keys()].sort().reverse().join(' and ') : null), examples: x.e.examples, shot: null });
        }
      }
    }
    // Look again before saying so: a value caught halfway through a fade is gone on the second visit. The
    // second visit also takes the crop that shows where the value is.
    const first = new Map();
    for (const o of off) first.set(o.pages[0], [...(first.get(o.pages[0]) || []), o]);
    for (const [where, list] of first) {
      await visit(urls.find(u => local(u) === where));
      const again = await page.evaluate(TOKENS, list.map(o => ({ type: o.token, value: o.value }))).catch(() => null);
      for (const o of list) {
        const mark = again && again.marks[list.findIndex(x => x.token === o.token && x.value === o.value)];
        o.seen_again = !!mark;
        if (mark) o.shot = await crop(`[${mark}]`, nextShot(`off-${o.token.replace(/\s+/g, '-')}-${String(o.value).replace(/[^a-z0-9.]+/gi, '-').replace(/^-|-$/g, '').slice(0, 24)}`));
      }
    }
    off = off.filter(o => o.seen_again);

    // ---- Versions: every look of one component type, and the largest set of looks that do the same job ----
    const TYPES = [
      { type: 'card', kinds: ['card'] }, { type: 'button', kinds: ['primary button'] }, { type: 'input', kinds: ['text input'] },
      { type: 'dropdown', kinds: ['dropdown', 'custom dropdown'] }, { type: 'pill', kinds: ['pill'] }, { type: 'dialog', kinds: ['dialog'] },
    ];
    const JOB = { card: 'Cards of a similar size', 'primary button': 'Primary buttons', 'destructive button': 'Destructive buttons', 'text input': 'Text inputs', dropdown: 'Dropdowns', 'custom dropdown': 'Custom dropdowns', pill: 'Pills', 'count pill': 'Count badges', dialog: 'Dialogs' };
    for (const t of TYPES) {
      t.all = t.kinds.flatMap(k => (kinds.get(k) || []).map(v => ({ ...v, kind: k })));
      t.group = []; t.job = null;
      for (const v of t.all) for (const j of v.jobs) { const g = t.all.filter(x => x.jobs.some(y => sameJob(j, y))); if (g.length > t.group.length) { t.group = g; t.job = j.role; } }
    }
    // The kinds that were compared for drift before the inventory was added. Pills, dialogs and custom
    // dropdowns are counted as versions only: two pill sizes are too common to call drift.
    const DRIFT = new Set(['search input', 'text input', 'dropdown', 'primary button', 'card', 'list row', 'left panel', 'right panel']);
    const NAME = { radius: 'corner radius', background: 'background', border: 'border', height: 'height', font: 'font size' };
    const say = look => Object.entries(look).map(([k, v]) => `${NAME[k]} ${typeof v === 'number' ? v + 'px' : v}`).join(', ');
    const whereOn = pages => { const list = [...pages]; return list.slice(0, 3).join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : ''); };
    const where = v => whereOn(v.screens);
    const leads = [], inventory = [];
    for (const [kind, variants] of kinds) {
      const onScreens = new Set(variants.flatMap(v => [...v.screens]));
      // The usual look: the one on the most screens. Ties go to the one seen first.
      const usual = variants.slice().sort((a, b) => b.screens.size - a.screens.size || b.count - a.count)[0];
      inventory.push({ kind, looks: variants.length, screens: onScreens.size, variants: variants.map(v => ({ look: v.look, screens: [...v.screens], count: v.count, example: v.label, shot: v.shot })) });
      // Three or more looks for one job is one lead for the whole type, in place of drift.
      const type = TYPES.find(t => t.kinds.includes(kind));
      if (type && type.group.length >= 3) {
        if (!type.led) {
          type.led = true;
          leads.push({
            kind: 'component-versions', component: type.type,
            what: `${JOB[type.job] || type.type} come in ${type.group.length} styles. ${type.group.map((v, i) => `Style ${i + 1} on ${where(v)} ("${v.label}"): ${say(v.look)}`).join('. ')}`,
            pages: [...new Set(type.group.flatMap(v => [...v.screens]))], widths: [1280],
            detail: { same_job: JOB[type.job] || type.type, styles: type.group.map(v => ({ look: v.look, screens: [...v.screens], count: v.count, example: v.label, shot: v.shot })) },
            shot: type.group.map(v => v.shot).find(Boolean) || null, shots: type.group.map(v => v.shot).filter(Boolean),
          });
        }
        continue;
      }
      if (!DRIFT.has(kind) || variants.length < 2 || variants.length > 3 || usual.screens.size * 2 < onScreens.size) continue;
      const odd = variants.filter(v => v !== usual);
      const plural = { 'search input': 'Search inputs', 'text input': 'Text inputs', dropdown: 'Dropdowns', 'primary button': 'Primary buttons', card: 'Cards', 'list row': 'List rows', 'left panel': 'Left panels', 'right panel': 'Right panels' }[kind] || kind;
      leads.push({
        kind: 'component-drift', component: kind,
        what: `${plural} do not match across screens. Usual (${usual.screens.size} screen${usual.screens.size === 1 ? '' : 's'}: ${where(usual)}): ${say(usual.look)}. ${odd.map(v => `Odd one out on ${where(v)} ("${v.label}"): ${say(v.look)}, differs in ${differs(usual.look, v.look, kind).map(k => NAME[k]).join(' and ')}`).join('. ')}`,
        pages: [...new Set(odd.flatMap(v => [...v.screens]))], widths: [1280],
        detail: { usual: { look: usual.look, screens: [...usual.screens], shot: usual.shot }, odd: odd.map(v => ({ look: v.look, screens: [...v.screens], example: v.label, differs_in: differs(usual.look, v.look, kind), shot: v.shot })) },
        shot: odd[0].shot, shots: [usual.shot, ...odd.map(v => v.shot)].filter(Boolean),
      });
    }
    // One lead per token type, listing every off-system value of that type.
    const times = n => `${n} time${n === 1 ? '' : 's'}`;
    const NOUN = { spacing: o => ({ padding: 'Padding', gap: 'Gap' })[o.used_as] || 'Spacing', radius: () => 'Corner radius', 'font size': () => 'Font size', 'font weight': () => 'Font weight', color: o => ({ text: 'Text color', background: 'Background color', border: 'Border color' })[o.used_as], shadow: () => 'Shadow' };
    for (const { token } of RULES) {
      const list = off.filter(o => o.token === token);
      if (!list.length) continue;
      leads.push({
        kind: 'off-system-value', token,
        what: list.map(o => `${NOUN[token](o)} ${o.value} is used ${times(o.count)}, next to ${o.near.map(n => `${n.value} (${times(n.count)})`).join(' and ')}: on ${whereOn(o.pages)}`).join('. '),
        pages: [...new Set(list.flatMap(o => o.pages))], widths: [1280],
        detail: { values: list.map(o => ({ value: o.value, count: o.count, used_as: o.used_as, near: o.near, pages: o.pages, examples: o.examples, shot: o.shot })) },
        shot: list.map(o => o.shot).find(Boolean) || null, shots: [...new Set(list.map(o => o.shot).filter(Boolean))],
      });
    }
    // One lead per kind of control that the browser draws on one screen and the app draws on another.
    const CONTROL = { dropdown: 'Dropdowns', 'date input': 'Date inputs', checkbox: 'Checkboxes' };
    for (const [kind, c] of controlKinds) {
      if (!c.native.count || !c.custom.count) continue;
      leads.push({
        kind: 'native-custom-mix', component: kind,
        what: `${CONTROL[kind]} come in 2 kinds. Drawn by the browser: ${c.native.count} on ${whereOn(c.native.pages)}${c.native.example ? ` ("${c.native.example}")` : ''}. Custom-built: ${c.custom.count} on ${whereOn(c.custom.pages)}${c.custom.example ? ` ("${c.custom.example}")` : ''}`,
        pages: [...new Set([...c.native.pages, ...c.custom.pages])], widths: [1280],
        detail: { native: { pages: [...c.native.pages], count: c.native.count, example: c.native.example, shot: c.native.shot }, custom: { pages: [...c.custom.pages], count: c.custom.count, example: c.custom.example, shot: c.custom.shot } },
        shot: c.native.shot || c.custom.shot, shots: [c.native.shot, c.custom.shot].filter(Boolean),
      });
    }
    // C## in one sequence, whatever the kind.
    leads.forEach((l, i) => { leads[i] = { id: `C${String(i + 1).padStart(2, '0')}`, ...l }; });

    // ---- The inventory, and its one-line summary for the pain map ------------------------------------
    const some = (n, word, many = word + 's') => `${n} ${n === 1 ? word : many}`;
    const offValues = token => new Set(off.filter(o => o.token === token).map(o => o.value)).size;
    const valuesOf = token => (tally.get(token) || new Map()).size;
    const parts = TYPES.filter(t => t.type !== 'dropdown' && t.all.length).map(t => some(t.all.length, `${t.type} style`));
    if (valuesOf('spacing')) parts.push(`${some(valuesOf('spacing'), 'spacing value')} (${offValues('spacing')} off-system)`);
    for (const [token, word, many] of [['color', 'color'], ['radius', 'corner radius', 'corner radii'], ['font size', 'font size'], ['font weight', 'font weight'], ['shadow', 'shadow']]) if (offValues(token)) parts.push(`${some(valuesOf(token), word, many)} (${offValues(token)} off-system)`);
    // Dropdowns are always named. Date inputs and checkboxes only when the app has both kinds.
    for (const [kind, c] of controlKinds) {
      const both = c.native.count > 0 && c.custom.count > 0;
      if (both || (kind === 'dropdown' && (c.native.count || c.custom.count))) parts.push(`${both ? 2 : 1} ${kind} kind${both ? 's' : ''} (${both ? 'native and custom' : c.native.count ? 'native' : 'custom'})`);
    }
    const design_system = {
      summary: parts.join(', ') || 'no components or spacing found',
      tokens: Object.fromEntries(Object.entries(TOKEN_KEYS).map(([type, key]) => [key, listOf(type)])),
      off_system: off.map(o => ({ token: o.token, value: o.value, count: o.count, near: o.near, pages: o.pages, ...(o.used_as ? { used_as: o.used_as } : {}), shot: o.shot })),
      component_versions: TYPES.filter(t => t.all.length).map(t => ({ component: t.type, styles: t.all.length, shots: t.all.map(v => v.shot).filter(Boolean), pages: [...new Set(t.all.flatMap(v => [...v.screens]))], same_job: t.group.length })),
      native_custom: [...controlKinds].filter(([, c]) => c.native.count || c.custom.count).map(([kind, c]) => ({ kind, native: { pages: [...c.native.pages], count: c.native.count }, custom: { pages: [...c.custom.pages], count: c.custom.count } })),
    };
    writeFileSync(join(outDir, 'consistency.json'), JSON.stringify({ target, screens: urls.map(local), signed_in_with: opened.mode !== 'none' ? opened.label : null, dialogs_closed: dialogList(local), not_followed: notFollowedList(local), leads, inventory, design_system }, null, 2) + '\n');
    const cell = v => String(v).replace(/\|/g, '/');
    const TOKEN_NAME = { colors: 'Colors', spacing: 'Spacing (padding and gap)', radius: 'Corner radius', font_sizes: 'Font sizes', font_weights: 'Font weights', shadows: 'Shadows' };
    const about = l => l.kind === 'off-system-value' ? l.token : l.component;
    const md = ['# Design-system drift', '',
      `${urls.length} screen(s) at 1280 wide${opened.mode !== 'none' ? `, signed in with ${opened.label}` : ''}, ${leads.length} lead(s).`, '',
      'The same kind of component should look the same on every screen. Every lead below goes in the pain map\'s **Script leads** table (C##): a pain ID (lens "L5 Consistency"), or Rejected with what you saw on the crops. A different look can be on purpose (a search box on a dark panel): look before you decide.', '',
      '## Design system', '',
      'Copy this line into the pain map\'s **Design system** section:', '',
      `> ${design_system.summary}`, '',
      'Counts are elements that use the value. An element that is on every screen counts once. Browser defaults the author did not set are left out.', '',
      '| Token | Values in use | Most used (count) |', '| --- | --- | --- |',
      ...Object.entries(design_system.tokens).map(([key, list]) => `| ${TOKEN_NAME[key]} | ${list.length} | ${cell(list.slice(0, 8).map(t => `${t.value} (${t.count})`).join(' · ') || 'none')}${list.length > 8 ? ` · and ${list.length - 8} more` : ''} |`),
      '', '**Off-system values** (used once or twice, next to a value used much more often):', '',
      '| Token | Value | Used | Next to | On | Crop |', '| --- | --- | --- | --- | --- | --- |',
      ...(off.length ? off.map(o => `| ${o.token}${o.used_as ? ` (${o.used_as})` : ''} | ${cell(o.value)} | ${times(o.count)} | ${cell(o.near.map(n => `${n.value} (${times(n.count)})`).join(', '))} | ${o.pages.join(', ')} | ${o.shot || 'none'} |`) : ['| none | | | | | |']),
      '', '**Component versions** (3 or more styles that do the same job is a lead):', '',
      '| Component | Styles | Most that do the same job | On | Crops |', '| --- | --- | --- | --- | --- |',
      ...(design_system.component_versions.length ? design_system.component_versions.map(c => `| ${c.component} | ${c.styles} | ${c.same_job} | ${c.pages.join(', ')} | ${c.shots.join(', ') || 'none'} |`) : ['| none | | | | |']),
      '', '**Native vs custom** (drawn by the browser, or built by the app):', '',
      '| Control | Drawn by the browser | Custom-built |', '| --- | --- | --- |',
      ...(design_system.native_custom.length ? design_system.native_custom.map(c => `| ${c.kind} | ${c.native.count ? `${c.native.count} on ${c.native.pages.join(', ')}` : 'none'} | ${c.custom.count ? `${c.custom.count} on ${c.custom.pages.join(', ')}` : 'none'} |`) : ['| none | | |']),
      '', '## Leads', '', '| Lead | Kind | Component or token | What | On | Crops |', '| --- | --- | --- | --- | --- | --- |',
      ...(leads.length ? leads.map(l => `| ${l.id} | ${l.kind} | ${about(l)} | ${cell(l.what)} | ${l.pages.join(', ')} | ${l.shots.join(', ') || 'none'} |`) : ['| none | | | Every component kind looks the same on every screen it appears on, and no value is off-system | | |']),
      '', 'component-drift: one screen has a different look from the usual one (the first crop is the usual look). component-versions: 3 or more styles do the same job. off-system-value: a one-off value next to a common one. native-custom-mix: one kind of control is drawn by the browser on one screen and built by the app on another.',
      '', '## Inventory (signals for the taste pass, not leads)', '', '| Component | Looks | Screens | Each look |', '| --- | --- | --- | --- |',
      ...inventory.map(i => `| ${i.kind} | ${i.looks} | ${i.screens} | ${i.variants.map(v => `${say(v.look)} (${v.screens.length} screen${v.screens.length === 1 ? '' : 's'})`).join(' · ').replace(/\|/g, '/')} |`),
      '', 'Judge a kind with many looks in the taste pass too (T6 Surfaces, T9 Polish).'];
    md.push(...dialogNote(local));
    md.push(...notFollowedNote(local));
    writeFileSync(join(outDir, 'consistency.md'), md.join('\n') + '\n');
    console.log(`consistency: ${urls.length} screen(s), ${inventory.length} component kind(s), ${leads.length} lead(s) · ${design_system.summary} · ${outDir}`);
  }
} finally {
  await opened.close();
  site.stop();
}
process.exit(exitCode);

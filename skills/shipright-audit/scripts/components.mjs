#!/usr/bin/env node
// Check every component on every screen against the component standards library
// (references/components.md for people, references/components.json for this script).
// Usage: node <skill>/scripts/components.mjs <index.html|url> --audit <audit> [--use] [--routes "#/,/settings"]
//        [--widths 1280,390] [--max 12]
//        (older form, still works: [--crawl crawl.json] [--profile dir] [--session session.json] [--out dir])
// --audit: this audit's folder. The sign-in comes from <audit>/signin.json, the screens from
// <audit>/screens/crawl.json, what explore.mjs saw open from <audit>/explore/explore.json, and the
// results go to <audit>/components.
//
// On every screen, at 1280 and at 390 wide, it finds each component by the selectors in
// components.json and checks the parts and states that can be measured:
//   Required parts
//   - no-submit: a text or passcode field outside a search box with no submit control next to it and no
//     hint that Enter or autosave applies it. The user cannot tell how to send it.
//   - no-dialog-exit: a dialog, drawer or sheet with no visible Close, Cancel or X. It opens the
//     controls that open something, the way explore.mjs does and under the same rules, looks, and
//     closes them again (Escape first).
//   - toast-no-dismiss: a toast with no dismiss control that is still there after 8 seconds.
//   - unlabeled-control: a checkbox, radio, switch, dropdown, slider or date field with no label a
//     person can read next to it.
//   - table-no-headers: a data table with no header for its columns.
//   States that show without saving anything
//   - no-hover-state: none of the buttons (or icon buttons, or tabs) on a screen change at all when the
//     pointer is on them. At 1280 only: a phone has no hover.
//   - disabled-looks-enabled: a disabled control that looks the same as an enabled one of its kind.
//   - no-selected-state: a set of tabs or segments where no option looks picked.
//   Focus is checked by hand (references/accessibility.md), and labels on text fields by explore.mjs.
//   States that need use: only with --use (the owner said yes), at the first width, once per field
//   - silent-submit: it types one clearly fake value ("shipright-test") into a passcode or code field,
//     once, submits it with the field's own button (or Enter when it has none), and waits 3 seconds.
//     If nothing visible changes (no message, no color, no new page), the user cannot tell whether it
//     worked. What the app showed is recorded either way, and the field is emptied again.
//   - Options that reveal more of the page (new in 0.11.1), with --use, at the first width: a radio
//     group, a segmented control or a dropdown whose other option shows fields or controls that were
//     hidden (a "Pro" voice that shows a passcode field). Picking it is not typing and not spending.
//     Each other option is picked once, every check above runs on what appeared (no-submit included,
//     and a passcode it shows follows the typing rules below), and the first option is put back. Each
//     option that revealed something is listed under "Options that reveal more" and as a mode switch
//     ("modes"), so the pain map judges it. An option with a risky, spending or never-touch name, or
//     one the owner's limits hold, is not picked.
//   - Never typed into, with or without --use: an account password, a sign-in or verification code,
//     a card or bank field, an API key, token or secret, any field on a sign-in or payment page or
//     under a billing heading, and anything the owner's limits hold (use-limits.json). At most 5
//     fields an audit. Each one typed into is listed, and counts as one action in the header.
// It never clicks risky words (DANGER in browser.mjs), buttons that spend, form submits (other than the
// one submit of a code field with --use), or, on a live app, controls whose effect is unknown.
//
// Writes components.json, components.md and U##-*.png crops to <audit>/components. Leads are U##:
// decide each one in the pain map's Script leads. components.md also prints the "Components checked"
// table for the pain map: component, where, parts missing, states missing, verdict.
// Exit 0 ran, 2 usage or missing Playwright, 3 the app signed us out.
import { openContext, signInFlags, openTarget, pagesToVisit, widthsFlag, viewportFor, mergeLeads, settle, auditPaths, landedOn, shootFinding, uncover, parkMouse, dialogList, dialogNote, notFollowedList, notFollowedNote, useLimits, heldBy, holdText, holdFields, costsIn, neverTouch, DANGER, CHANGES, SPENDS } from './browser.mjs';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const valueFlags = ['--routes', '--crawl', '--session', '--profile', '--out', '--widths', '--audit', '--max', '--limits'];
const target = args.find((a, i) => !a.startsWith('--') && !valueFlags.includes(args[i - 1]));
const flag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
if (!target) { console.error('usage: node <skill>/scripts/components.mjs <index.html|url> --audit <audit folder> [--use] [--routes ...] [--widths 1280,390] [--max 12] [--crawl crawl.json] [--profile dir] [--session file] [--out dir]'); process.exit(2); }
const paths = auditPaths(args, 'components');
const outDir = paths.out;
mkdirSync(outDir, { recursive: true });
const { session, profile, landed } = signInFlags(args, 'components');
const widths = widthsFlag(args);
const MAX_OPEN = Math.max(0, Number(flag('--max') ?? 12) || 0);
const USE = args.includes('--use');
const limits = USE ? useLimits(args, outDir, 'components') : null;
const RISKY = /delete|remove|publish|\bpost\b|send|\bpay|purchase|\bbuy\b|checkout|order|upgrade|subscribe|invite|\bshare\b|connect|donate/i;
const FAKE = 'shipright-test', MAX_TYPED = 5, TOAST_MS = 8000, RESULT_MS = 3000;
const lib = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'references', 'components.json'), 'utf8'));
const OPENER = /\b(open|menu|more|options|settings|preferences|filter|sort|view|show|details|info|help|select|choose|picker|add|new|create|expand|sidebar|panel|account|profile|history|notifications?|about|share|export|import|upgrade|unlock|pro|edit)\b/i;

// What explore.mjs saw open on each page: only those controls are opened again here, so this script
// clicks nothing explore did not already click under its own rules.
const local = u => u.replace(/^https?:\/\/127\.0\.0\.1:\d+/, '');
let explored = null;
const exploreFile = paths.audit && join(paths.audit, 'explore', 'explore.json');
if (exploreFile && existsSync(exploreFile)) {
  try {
    explored = new Map();
    for (const c of JSON.parse(readFileSync(exploreFile, 'utf8')).controls || []) {
      if (!/^opened /.test(c.result || '') || /file picker/.test(c.result)) continue;
      if (!/\b(dialog|alertdialog|div|aside|section|form|nav):/.test(c.result)) continue; // only menus and lists opened: nothing to check here
      const set = explored.get(c.page) || new Set(); set.add(c.control); explored.set(c.page, set);
    }
  } catch { explored = null; }
}

// ---- In the page ------------------------------------------------------------------------------------
// Find every component and run the checks that need no click. Returns what was found, the findings,
// the controls to hover, the controls that may open something, and the code fields for the use test.
const SCAN = ([lib, opt]) => {
  const W = window;
  W.__srU = W.__srU || 0;
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const shown = el => vis(el) && (!el.checkVisibility || el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }));
  const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const mark = el => el.dataset.srv || (el.dataset.srv = 'u' + (++W.__srU));
  const own = el => (el.getAttribute('aria-label') || el.getAttribute('title') || '').trim();
  const wordy = t => /[\p{L}\p{N}]/u.test(t || '');
  const q = (root, sel) => { try { return [...root.querySelectorAll(sel)]; } catch { return []; } };
  const is = (el, sel) => { try { return el.matches(sel); } catch { return false; } };
  const rgba = c => { const m = String(c || '').match(/[\d.]+/g) || [0, 0, 0, 0]; return { r: +m[0], g: +m[1], b: +m[2], a: m[3] === undefined ? 1 : +m[3] }; };
  const near = (a, b) => { const x = rgba(a), y = rgba(b); return Math.abs(x.r - y.r) + Math.abs(x.g - y.g) + Math.abs(x.b - y.b) <= 18 && Math.abs(x.a - y.a) <= 0.08; };
  // The words that name a control: its label, or what stands in for one.
  const label = el => {
    const by = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)).filter(Boolean).map(text).join(' ');
    const lab = el.id ? q(document, `label[for="${CSS.escape(el.id)}"]`).map(text).join(' ') : '';
    const wrap = el.closest('label');
    return (el.getAttribute('aria-label') || by || lab || (wrap ? text(wrap) : '') || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
  };
  // The nearest heading above a control: the section it sits under.
  const headingOf = el => {
    for (let box = el.parentElement, d = 0; box && d < 8; box = box.parentElement, d++) {
      const h = q(box, 'h1, h2, h3, h4, h5, h6, legend, [role=heading]').filter(x => shown(x) && (x.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)).pop();
      if (h) return text(h).slice(0, 60);
    }
    return '';
  };
  const findings = [];
  const add = (kind, component, what, el, detail = {}, group = null) => findings.push({ kind, component, what, mark: el ? mark(el) : null, detail, group: group || `${kind}|${what.replace(/\d+/g, '#')}` });

  // ---- Find each component ----------------------------------------------------------------------------
  const BTNS = 'button, [role=button], input[type=submit], input[type=button], a[class*=btn i], a[class*=button i]';
  const SEARCHY = /search|filter|find|look ?up|query|type to|jump to|go to/i;
  const isSearch = el => el.type === 'search' || el.getAttribute('role') === 'searchbox' || !!el.closest('[role=search], [class*=search i]') || SEARCHY.test([el.getAttribute('placeholder'), el.getAttribute('aria-label'), el.name, el.id].join(' '));
  const CODE = /pass[ -]?code|access[ -]?code|invite[ -]?code|promo|coupon|voucher|discount|referral|redeem|unlock|\bpin\b|\bcode\b/i;
  const NOT_CODE = /zip|post(al)?[ -]?code|country|area[ -]?code|dial|bar[ -]?code|\bqr\b|colou?r|currency|source|embed|html|css|snippet|sku|tracking/i;
  const fieldWords = el => [label(el), el.getAttribute('placeholder'), el.name, el.id, el.getAttribute('autocomplete')].filter(Boolean).join(' ');
  const isCode = el => CODE.test(fieldWords(el)) && !NOT_CODE.test(fieldWords(el)) && !/password|passwort/i.test(fieldWords(el));
  const inst = {}, found = [];
  for (const c of lib.components) {
    let els = q(document, c.selectors.join(', ')).filter(el => !(c.not || []).some(s => is(el, s))).filter(shown);
    if (c.id === 'button') els = els.filter(el => wordy(text(el) || el.value));
    if (c.only === 'icon-only') els = els.filter(el => !wordy(text(el) || el.value) && (el.querySelector('svg, img, i, [class*=icon i]') || text(el)));
    if (c.id === 'text-field') els = els.filter(el => !isSearch(el) && !isCode(el));
    if (c.id === 'passcode-field') els = els.filter(el => el.type === 'password' || el.getAttribute('autocomplete') === 'one-time-code' || isCode(el));
    if (c.id === 'link') els = els.filter(el => wordy(text(el)) && !el.closest('nav, [role=navigation]'));
    if (c.id === 'list') els = els.filter(el => !el.closest('nav, [role=navigation], [role=menu]') && el.children.length >= 2);
    if (c.id === 'nav-bar') els = els.filter(el => el.querySelector('a, button'));
    if (c.id === 'card') { els = els.filter(el => { const r = el.getBoundingClientRect(); return r.width >= 120 && r.height >= 72; }); els = els.filter(el => !els.some(o => o !== el && o.contains(el))); }
    if (c.id === 'badge') els = els.filter(el => { const r = el.getBoundingClientRect(); return r.height <= 40 && text(el).length <= 40; });
    if (c.id === 'error-state' || c.id === 'banner' || c.id === 'empty-state' || c.id === 'toast') els = els.filter(el => wordy(text(el)) && !els.some(o => o !== el && o.contains(el)));
    if (c.opened) els = els.filter(el => { const r = el.getBoundingClientRect(); return r.width > 40 && r.height > 20; });
    inst[c.id] = els;
    if (els.length) found.push({ id: c.id, name: c.name, group: c.group, count: els.length });
  }
  const nameOf = id => (lib.components.find(c => c.id === id) || {}).name || id;

  // ---- no-submit: a field with no way to send it --------------------------------------------------------
  const NOT_SUBMIT = /^(show|hide|reveal|view|copy|paste|clear|reset|info|help|\?|x|×|✕|close|cancel|dismiss|back|edit|change|generate|show password|hide password|toggle( password)?( visibility)?)$/i;
  const SUBMIT_WORD = /^(submit|save|apply|ok|okay|go|enter|send|continue|next|confirm|verify|unlock|redeem|activate|add|create|update|done|search|sign ?in|log ?in|sign ?up|join|subscribe|start|check|validate|use|set|register|try|get|claim|→|➜|➤|>)(\b|$)/i;
  const HINT = /press (enter|return)|hit (enter|return)|(enter|return) to\b|↵|⏎|saves? (automatically|as you type|by itself)|auto-?sav|saved automatically|changes (are )?saved|applies (at once|as you type|instantly|immediately)|updates? (live|as you type)/i;
  const bname = b => (text(b) || b.value || own(b)).trim();
  const submitFor = el => {
    const r = el.getBoundingClientRect();
    const usable = b => b !== el && shown(b) && !b.contains(el) && !NOT_SUBMIT.test(bname(b)) && !is(b, '[role=tab], [role=switch], [role=checkbox], [aria-pressed], [role=menuitem]');
    // Right next to the field, on its row: this is the field's own button, whatever it is called.
    const beside = b => { const k = b.getBoundingClientRect(); return Math.abs((k.top + k.height / 2) - (r.top + r.height / 2)) <= Math.max(18, r.height / 2) && Math.min(Math.abs(k.left - r.right), Math.abs(r.left - k.right)) <= 48; };
    const close = b => { const k = b.getBoundingClientRect(); return k.top < r.bottom + 360 && k.bottom > r.top - 140; };
    const after = b => !!(el.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    // Beside it, named like a submit, or the first button that follows it in its own block: all read as its button.
    const counts = b => usable(b) && (beside(b) || (close(b) && (SUBMIT_WORD.test(bname(b)) || after(b))));
    const form = el.closest('form');
    if (form) { const real = q(form, 'button:not([type=button]):not([type=reset]), input[type=submit]').find(usable); if (real) return real; }
    for (let box = el.parentElement, d = 0; box && box !== document.documentElement && d < 6; box = box.parentElement, d++) {
      const hit = q(box, BTNS).find(counts);
      if (hit) return hit;
      if (is(box, 'form, section, article, fieldset, dialog, [role=dialog], [role=tabpanel], main, aside, details, body')) break;
    }
    return null;
  };
  const hintNear = el => { let box = el.closest('form, fieldset, section, [role=dialog], dialog, li') || el.parentElement; for (let d = 0; box && d < 3 && text(box).length < 8; d++) box = box.parentElement; const t = box ? text(box) : ''; return t.length <= 900 && HINT.test(t); };
  const fieldName = el => (label(el) || el.getAttribute('placeholder') || el.name || el.id || 'a field').replace(/\s+/g, ' ').trim().slice(0, 50);
  const lone = [];
  const fields = [...new Set([...(inst['text-field'] || []), ...(inst['passcode-field'] || [])])];
  for (const el of fields) {
    if (!is(el, 'input') || el.disabled || el.readOnly || el.type === 'number' || el.getAttribute('maxlength') === '1' || isSearch(el)) continue;
    if (el.closest('[role=combobox], [role=spinbutton], [role=toolbar], table, [role=grid]') || el.getAttribute('aria-disabled') === 'true') continue;
    if (!submitFor(el) && !hintNear(el)) lone.push(el);
  }
  const fieldComp = el => (inst['passcode-field'] || []).includes(el) ? 'passcode-field' : 'text-field';
  if (lone.length > 1) add('no-submit', fieldComp(lone[0]), `${lone.length} fields on this screen have no submit control next to them, and no hint that Enter or autosave applies them: ${lone.map(e => `"${fieldName(e)}"`).slice(0, 8).join(', ')}. The user cannot tell how to send them, or whether it worked`, lone[0], { fields: lone.map(fieldName) }, `no-submit|many|${lone.map(fieldName).slice(0, 4).join('|')}`);
  else for (const el of lone) add('no-submit', fieldComp(el), `The "${fieldName(el)}" field has no submit control next to it, and no hint that Enter or autosave applies it. The user cannot tell how to send it`, el, { field: fieldName(el), under: headingOf(el) }, `no-submit|${fieldName(el)}`);

  // ---- unlabeled-control: a choice with no label a person can read -------------------------------------------
  const KIND = { select: 'dropdown', combobox: 'combobox', checkbox: 'checkbox', 'radio-group': 'radio button', switch: 'switch', slider: 'slider', 'date-picker': 'date field' };
  const bare = [];
  for (const id of Object.keys(KIND)) for (const el of inst[id] || []) {
    if (bare.some(b => b.el === el) || el.disabled || is(el, '[role=listbox], [role=option]')) continue;
    if (label(el) || wordy(text(el)) && !is(el, 'select')) continue;
    // Words beside it, in its own row or cell, read as its label even when the code does not say so.
    const row = el.parentElement, rowText = row ? text(row).replace(is(el, 'select') ? text(el) : '', '').trim() : '';
    const prev = el.previousElementSibling, next = el.nextElementSibling;
    if ((row && q(row, 'input, select, textarea, [role=switch], [role=checkbox], [role=radio], [role=slider], [role=combobox]').length === 1 && wordy(rowText)) || (prev && wordy(text(prev)) && !is(prev, 'input, select, button')) || (next && wordy(text(next)) && !is(next, 'input, select, button'))) continue;
    bare.push({ el, id });
  }
  if (bare.length) {
    const tally = {}; for (const b of bare) tally[KIND[b.id]] = (tally[KIND[b.id]] || 0) + 1;
    const list = Object.entries(tally).map(([k, n]) => `${n} ${k}${n === 1 ? '' : (k.endsWith('x') ? 'es' : 's')}`).join(', ');
    add('unlabeled-control', bare[0].id, `${bare.length === 1 ? 'A control' : `${bare.length} controls`} on this screen ${bare.length === 1 ? 'has' : 'have'} no label next to ${bare.length === 1 ? 'it' : 'them'}: ${list}. Nothing says what ${bare.length === 1 ? 'it sets' : 'they set'}`, bare[0].el, { controls: tally, under: headingOf(bare[0].el) }, `unlabeled-control|${list.replace(/\d+/g, '#')}`);
  }

  // ---- table-no-headers ------------------------------------------------------------------------------------------
  for (const t of inst.table || []) {
    if (!is(t, 'table')) continue;
    const rows = q(t, 'tr').filter(shown);
    // A 2-column table of names and actions is a list: only a table of 3 or more columns needs headers to be read.
    if (rows.length < 3 || Math.max(...rows.slice(0, 3).map(r => r.children.length)) < 3) continue;
    if (t.querySelector('th, thead, [role=columnheader], [role=rowheader]')) continue;
    add('table-no-headers', 'table', `A table of ${rows.length} rows has no header row. Nothing says what each column holds`, t, { rows: rows.length, columns: rows[0].children.length });
  }

  // ---- no-selected-state: tabs or segments where no option looks picked -----------------------------------------
  const lookOf = el => { const s = getComputedStyle(el), a = getComputedStyle(el, '::after'), b = getComputedStyle(el, '::before'); return [s.color, s.backgroundColor, s.backgroundImage, s.borderBottomColor, s.borderBottomWidth, s.borderTopColor, s.fontWeight, s.textDecorationLine, s.boxShadow, s.opacity, a.content === 'none' ? '' : a.backgroundColor + a.height + a.opacity, b.content === 'none' ? '' : b.backgroundColor + b.height + b.opacity].join('|'); };
  for (const [id, sel, picked] of [['tabs', '[role=tab]', '[aria-selected=true], [aria-current]:not([aria-current=false])'], ['segmented-control', '[role=radio], [aria-pressed], button, label', '[aria-checked=true], [aria-pressed=true], [aria-current]:not([aria-current=false])']]) {
    for (const set of inst[id] || []) {
      const opts = q(set, sel).filter(shown);
      if (opts.length < 2 || opts.length > 8) continue;
      if (opts.some(o => is(o, picked) || /\b(active|selected|current|is-on|checked)\b/i.test(typeof o.className === 'string' ? o.className : '') || o.querySelector('input:checked'))) continue;
      if (new Set(opts.map(lookOf)).size > 1) continue;
      // A line or pill that slides under the picked option is a selected look too.
      if (q(set.parentElement || set, '[class*=indicator i], [class*=underline i], [class*=ink i], [class*=slider i], [class*=thumb i], [class*=highlight i]').some(shown)) continue;
      add('no-selected-state', id, `No ${id === 'tabs' ? 'tab' : 'option'} looks picked in ${opts.slice(0, 5).map(o => `"${text(o).slice(0, 20)}"`).join(', ')}: all ${opts.length} look the same. The user cannot tell which one is on`, set, { options: opts.map(o => text(o).slice(0, 30)) });
    }
  }

  // ---- disabled-looks-enabled -------------------------------------------------------------------------------------
  const face = el => { const s = getComputedStyle(el); return { color: s.color, bg: s.backgroundColor, border: s.borderTopColor, opacity: s.opacity, cursor: s.cursor, filter: s.filter }; };
  const sameFace = (a, b) => near(a.color, b.color) && near(a.bg, b.bg) && near(a.border, b.border) && Math.abs(a.opacity - b.opacity) < 0.05 && a.filter === b.filter;
  const sig = el => el.tagName + '.' + (typeof el.className === 'string' ? el.className : '').split(/\s+/).filter(c => c && !/disabled|inactive|muted/i.test(c)).sort().join('.');
  const off = el => el.disabled || el.getAttribute('aria-disabled') === 'true';
  const flat = [];
  for (const c of lib.components.filter(c => (c.state_checks || []).includes('disabled'))) {
    const all = inst[c.id] || [];
    for (const el of all.filter(off)) {
      if (flat.some(f => f.el === el)) continue;
      const peer = all.find(o => !off(o) && sig(o) === sig(el)) || all.find(o => !off(o) && o.tagName === el.tagName);
      if (peer && sameFace(face(el), face(peer))) flat.push({ el, id: c.id });
    }
  }
  for (const f of flat.slice(0, 3)) add('disabled-looks-enabled', f.id, `The disabled ${nameOf(f.id).toLowerCase()} "${(bname(f.el) || fieldName(f.el)).slice(0, 40)}" looks the same as an enabled one: same colors, same opacity. The user will click it and nothing will happen`, f.el, { control: (bname(f.el) || fieldName(f.el)).slice(0, 40) }, `disabled-looks-enabled|${f.id}`);

  // ---- Toasts on screen now, and whether each can be dismissed ---------------------------------------------------
  W.__srToasts = W.__srToasts || {};
  const toasts = (inst.toast || []).filter(t => { const p = getComputedStyle(t).position; const r = t.getBoundingClientRect(); return r.height < 240 && (p === 'fixed' || p === 'absolute' || p === 'sticky' || !!t.closest('[class*=toast i], [class*=snackbar i]')); }).map(t => {
    const m = mark(t);
    W.__srToasts[m] = W.__srToasts[m] || performance.now();
    const dismiss = q(t, 'button, [role=button], a').some(b => shown(b) && (/close|dismiss|hide|ok|got it|undo|×|x/i.test(bname(b)) || !wordy(bname(b))));
    return { mark: m, text: text(t).slice(0, 80), dismiss, seen_ms: Math.round(performance.now() - W.__srToasts[m]) };
  });

  // ---- Controls to hover (the first few of each kind) --------------------------------------------------------------
  const hover = [];
  if (opt.hover) for (const [id, pick] of [['button', els => els], ['icon-button', els => els], ['tabs', els => els.flatMap(t => q(t, '[role=tab]').filter(shown).filter(o => o.getAttribute('aria-selected') !== 'true'))]]) {
    const els = pick(inst[id] || []).filter(el => !off(el) && !el.closest('[role=dialog], dialog')).filter(el => { const r = el.getBoundingClientRect(); return r.width >= 16 && r.height >= 16; });
    for (const el of els.slice(0, 6)) hover.push({ mark: mark(el), component: id, name: (bname(el) || 'unnamed').slice(0, 40) });
  }

  // ---- Controls that may open something (the same rules as explore.mjs) -----------------------------------------
  const D = new RegExp(opt.danger, 'i'), CH = new RegExp(opt.changes, 'i'), SP = new RegExp(opt.spends, 'i'), OP = new RegExp(opt.opener, 'i');
  const COST = /[$€£]\s?\d|\d\s?(credits?|tokens?|coins?|points?|usd|eur|gbp|cents?)\b/i;
  const openers = [];
  for (const el of q(document, 'button, [role=button], summary, [aria-haspopup]:not(a)')) {
    if (!shown(el) || el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('[role=dialog], dialog[open]')) continue;
    const t = text(el), name = (wordy(t) ? t : (own(el) || t)).slice(0, 60);
    const shows = (el.hasAttribute('aria-haspopup') && el.getAttribute('aria-haspopup') !== 'false') || el.hasAttribute('aria-expanded') || el.tagName === 'SUMMARY';
    if (is(el, '[role=switch], [role=checkbox], [role=menuitemcheckbox], [aria-pressed], [aria-checked], [role=tab]')) continue;
    if (D.test(name) || SP.test(name) || COST.test(name) || (el.type === 'submit' && el.closest('form'))) continue;
    if (opt.remote && !shows && (CH.test(name) || /\b(create|add|new)\b/i.test(name) || !OP.test(name))) continue;
    if (!opt.remote && CH.test(name) && !shows) continue;
    openers.push({ mark: mark(el), name: name || '(no name)', shows });
  }

  // ---- Code fields, for the use test: which may be typed into, and which never ----------------------------------
  const PW = /password|passwort|\bpwd\b|current-password|new-password/i, CARD = /card|cvv|cvc|expir|iban|routing|account number|sort code|\bssn\b|social security|tax id|bank/i;
  const KEY = /api[ -_]?key|secret|token|access[ -_]?key|private[ -_]?key|webhook|\bssh\b|credential|bearer|licen[sc]e/i, SIGNIN = /\botp\b|one[- ]time|verif|2fa|two[- ]factor|authenticator|\bsms\b|login code|sign[- ]?in|log[- ]?in|magic|security code|recovery/i;
  const PLACE = /log-?in|sign-?in|sign-?up|register|reset|\bauth|checkout|billing|payment|\bpay\b|subscribe|pricing/i, UNDER = /billing|payment|checkout|\bplans?\b|subscription|delete account|danger zone|sign in|log in|security/i;
  const SETS = /\b(set|new|create|choose|change|update|reset|confirm|your own|pick)\b/i, SAVES = /^(save|update|set|change|create|add|generate|reset|confirm)\b/i;
  const codeFields = [];
  for (const el of inst['passcode-field'] || []) {
    if (!is(el, 'input') || el.disabled || el.readOnly) continue;
    const w = fieldWords(el), form = el.closest('form'), under = headingOf(el);
    let never = null;
    if (PW.test(w)) never = 'an account password field';
    else if (el.type === 'password' && !isCode(el)) never = 'a password field that is not named as a passcode or code';
    else if (el.type === 'password' && form && q(form, 'input[type=email], input[autocomplete=username], input[autocomplete=email], input[name*=user i], input[name*=email i]').length) never = 'a password field in a sign-in form';
    else if (CARD.test(w)) never = 'a card or bank field';
    else if (KEY.test(w)) never = 'an API key, token or secret field';
    else if (SIGNIN.test(w) || el.getAttribute('autocomplete') === 'one-time-code') never = 'a sign-in or verification code field';
    else if (PLACE.test(location.pathname + location.hash)) never = 'on a sign-in or payment page';
    else if (UNDER.test(under)) never = `under "${under}"`;
    else if (!isCode(el)) never = 'not named as a passcode or code';
    else if (SETS.test(w) || (form && SETS.test(text(form).slice(0, 200)))) never = 'it sets a new code: typing into it would change a setting';
    else if (el.value) never = 'it already holds a value';
    const sub = submitFor(el);
    if (!never && sub && SAVES.test(bname(sub))) never = `its button "${bname(sub).slice(0, 30)}" saves: that would change a setting`;
    codeFields.push({ mark: mark(el), name: fieldName(el), under, never, submit: sub ? { mark: mark(sub), name: bname(sub).slice(0, 40) } : null, component: 'passcode-field' });
  }
  return { found, findings, toasts, hover, openers, codeFields };
};

// What a control looks like right now (for the hover check).
const LOOK = m => {
  const el = document.querySelector(`[data-srv="${m}"]`);
  if (!el) return null;
  const one = (x, pseudo) => { const s = getComputedStyle(x, pseudo); return pseudo && s.content === 'none' ? '' : [s.color, s.backgroundColor, s.backgroundImage, s.borderTopColor, s.borderBottomColor, s.boxShadow, s.opacity, s.transform, s.textDecorationLine, s.outlineStyle + s.outlineColor, s.filter, s.fill, s.stroke].join('|'); };
  const kid = el.querySelector('svg, span, i, img');
  // A rail that opens on hover and shows the button's words is a change too: its size and its words count.
  const r = el.getBoundingClientRect();
  return { look: [one(el), one(el, '::before'), one(el, '::after'), kid ? one(kid) : '', Math.round(r.width) + 'x' + Math.round(r.height), (el.innerText || '').trim().length].join('~'), cursor: getComputedStyle(el).cursor };
};

// Dialogs, drawers and sheets on screen: which are new since the page was read, and whether each has a way out.
const DIALOGS = first => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 160 && r.height > 80 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const shown = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const SEL = '[role=dialog], [role=alertdialog], dialog[open], [aria-modal=true], [class*=modal i], [class*=drawer i], [class*=offcanvas i], [class*=bottom-sheet i], [class*=bottomsheet i]';
  let all = [...document.querySelectorAll(SEL)].filter(vis).filter(el => { const p = getComputedStyle(el).position; return el.matches('[role=dialog], [role=alertdialog], dialog[open], [aria-modal=true]') || p === 'fixed' || p === 'absolute'; });
  all = all.filter(el => !all.some(o => o !== el && o.contains(el)));
  if (first) { all.forEach(el => { el.dataset.srOld = '1'; }); return []; }
  const EXIT = /^(close|cancel|dismiss|done|ok|okay|got it|no|no,? thanks|not now|maybe later|later|skip|back|go back|never ?mind|exit|leave|discard|hide|×|x|✕|✖|╳)(\b|$)/i;
  const out = [];
  for (const d of all) {
    if (d.dataset.srOld) continue;
    const r = d.getBoundingClientRect();
    // The close button may sit on the layer's wrapper, next to the box itself.
    const wrap = d.parentElement && getComputedStyle(d.parentElement).position === 'fixed' ? d.parentElement : d;
    const controls = [...wrap.querySelectorAll('button, [role=button], a, input[type=button], input[type=submit], input[type=reset], summary')].filter(shown);
    const nm = b => (text(b) || b.value || '').trim(), aria = b => (b.getAttribute('aria-label') || b.getAttribute('title') || '').trim();
    const iconish = b => !/[\p{L}\p{N}]/u.test(nm(b)) || /^[x×✕✖╳]$/i.test(nm(b));
    const exit = controls.find(b => EXIT.test(nm(b)) || /close|cancel|dismiss|back|exit/i.test(aria(b)) || !!b.closest('form[method=dialog]')
      || (iconish(b) && (/close|dismiss|x-?mark|times|cross/i.test((typeof b.className === 'string' ? b.className : '') + ' ' + ((b.querySelector('svg, use, i') || { getAttribute: () => '' }).getAttribute('class') || '')) || (() => { const k = b.getBoundingClientRect(); return k.top - r.top < 72 && (r.right - k.right < 72 || k.left - r.left < 72); })())));
    window.__srU = window.__srU || 0;
    const m = d.dataset.srv || (d.dataset.srv = 'u' + (++window.__srU));
    if (exit && !exit.dataset.srv) exit.dataset.srv = 'u' + (++window.__srU);
    const head = d.querySelector('h1, h2, h3, h4, [role=heading]');
    const kind = /drawer|offcanvas|sheet/i.test(typeof d.className === 'string' ? d.className : '') ? 'drawer' : 'dialog';
    out.push({ mark: m, kind, title: (d.getAttribute('aria-label') || (head && text(head)) || text(d)).slice(0, 50), exit: exit ? { mark: exit.dataset.srv, name: nm(exit) || aria(exit) || 'X' } : null, buttons: controls.map(nm).filter(Boolean).slice(0, 6), password: !!d.querySelector('input[type=password]') });
  }
  return out;
};
const DIALOG_OPEN = m => { const el = document.querySelector(`[data-srv="${m}"]`); if (!el) return false; const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 40 && r.height > 40 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };

// What a person would see change around a field after it is submitted.
// Option groups that may reveal more of the page: radios by name, radio groups, segmented controls
// (buttons with aria-pressed or aria-checked in one box) and dropdowns. Each option is marked.
const REVEALERS = () => {
  const W = window;
  W.__srU = W.__srU || 0;
  const mark = el => el.dataset.srv || (el.dataset.srv = 'u' + (++W.__srU));
  const shown = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const text = el => (el ? (el.innerText || el.textContent || '') : '').replace(/\s+/g, ' ').trim();
  const labelOf = el => { const lab = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null; return (el.getAttribute('aria-label') || text(lab) || text(el.closest('label')) || text(el) || el.value || '').slice(0, 60); };
  const groupName = el => { const box = el.closest('fieldset, [role=radiogroup], [role=group]'); const leg = box && box.querySelector('legend'); const by = box && box.getAttribute('aria-labelledby') ? text(document.getElementById(box.getAttribute('aria-labelledby'))) : ''; return ((box && (box.getAttribute('aria-label') || by || text(leg))) || (el.tagName === 'SELECT' ? labelOf(el) : '')).slice(0, 60); };
  const groups = [];
  const radios = new Map();
  for (const r of document.querySelectorAll('input[type=radio]')) { if (!shown(r.closest('label') || r) || r.disabled) continue; const k = r.name || groupName(r) || 'radio'; (radios.get(k) || radios.set(k, []).get(k)).push(r); }
  for (const [k, list] of radios) if (list.length >= 2) groups.push({ kind: 'radio', name: groupName(list[0]) || k, options: list.map(r => ({ mark: mark(r), name: labelOf(r), on: r.checked })) });
  for (const g of document.querySelectorAll('[role=radiogroup]')) { const list = [...g.querySelectorAll('[role=radio]')].filter(shown); if (list.length >= 2) groups.push({ kind: 'aria', name: groupName(list[0]), options: list.map(o => ({ mark: mark(o), name: labelOf(o), on: o.getAttribute('aria-checked') === 'true' })) }); }
  const seen = new Set();
  for (const b of document.querySelectorAll('button[aria-pressed], [role=button][aria-pressed]')) {
    const box = b.parentElement; if (!box || seen.has(box)) continue; seen.add(box);
    const list = [...box.querySelectorAll(':scope > [aria-pressed]')].filter(shown);
    if (list.length >= 2 && list.filter(o => o.getAttribute('aria-pressed') === 'true').length === 1) groups.push({ kind: 'pressed', name: (box.getAttribute('aria-label') || groupName(list[0])).slice(0, 60), options: list.map(o => ({ mark: mark(o), name: labelOf(o), on: o.getAttribute('aria-pressed') === 'true' })) });
  }
  for (const sel of document.querySelectorAll('select')) { if (!shown(sel) || sel.disabled || sel.options.length < 2 || sel.options.length > 8 || sel.multiple) continue; groups.push({ kind: 'select', name: labelOf(sel) || groupName(sel), mark: mark(sel), options: [...sel.options].map(o => ({ value: o.value, name: text(o), on: o.selected })) }); }
  // What is on screen now: fields and buttons, by mark and name.
  const here = [...document.querySelectorAll('input:not([type=hidden]), textarea, select, button, [role=button], [contenteditable=true]')].filter(shown).map(el => ({ mark: mark(el), name: (labelOf(el) || el.getAttribute('placeholder') || el.name || el.tagName.toLowerCase()).slice(0, 60), field: /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable }));
  return { groups: groups.filter(g => g.options.filter(o => o.on).length === 1), here };
};

const AROUND = m => {
  const el = document.querySelector(`[data-srv="${m}"]`);
  const shown = x => { const r = x.getBoundingClientRect(); const s = getComputedStyle(x); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const body = (document.body.innerText || '').replace(/\s+/g, ' ').trim();
  if (!el) return { gone: true, url: location.href, body };
  const s = getComputedStyle(el);
  const live = [...document.querySelectorAll('[role=alert], [role=status], [aria-live], [class*=toast i], [class*=snackbar i], [class*=error i], [class*=success i], [class*=message i], [class*=feedback i], [class*=hint i]')].filter(shown).map(x => (x.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | ');
  return { gone: false, url: location.href, body, live, value: el.value, invalid: el.getAttribute('aria-invalid') || '', look: [s.borderTopColor, s.outlineColor, s.outlineStyle, s.boxShadow, s.backgroundColor, s.color].join('|'), classes: (typeof el.className === 'string' ? el.className : '') + ' ' + (el.parentElement && typeof el.parentElement.className === 'string' ? el.parentElement.className : ''), dialogs: document.querySelectorAll('[role=dialog], dialog[open], [aria-modal=true]').length };
};

// ---- Run -----------------------------------------------------------------------------------------------
const site = await openTarget(target, 'components');
const opened = await openContext({ session, profile, name: 'components', url: landedOn(landed, site.startUrl) || site.startUrl, viewport: viewportFor(widths[0]) });
const page = opened.page;
const urls = pagesToVisit({ startUrl: site.startUrl, remote: site.remote, routes: flag('--routes'), crawl: paths.crawl, landed, name: 'components' });
const scanOpt = hover => ({ hover, remote: site.remote, danger: DANGER.source, changes: CHANGES.source, spends: SPENDS.source, opener: OPENER.source });

const findings = [];
const checked = new Map(); // component id -> { component, group, pages:Set, instances }
const typed = [], notTyped = [], reveals = [], revealModes = [];
const testedFields = new Set();
let n = 0, openedCount = 0;
const sleep = ms => page.waitForTimeout(ms);

try {
  for (const width of widths) {
    const firstWidth = width === widths[0];
    await page.setViewportSize(viewportFor(width));
    const suffix = firstWidth ? '' : `-${width}`;
    for (const url of urls) {
      const routeId = (new URL(url).hash || new URL(url).pathname).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 40) || 'home';
      const load = async () => { await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null); await settle(page); await uncover(page, 'components'); await parkMouse(page); await page.evaluate(() => scrollTo(0, 0)).catch(() => {}); };
      await load();
      const seenHere = new Set();
      const note = (id, name, group, count) => { const c = checked.get(id) || { id, component: name, group, pages: new Set(), instances: 0 }; c.pages.add(local(url)); c.instances = Math.max(c.instances, count); checked.set(id, c); };
      const keep = async (f, where = null) => {
        if (seenHere.has(f.kind + f.what)) return;
        seenHere.add(f.kind + f.what);
        const id = `U${String(++n).padStart(2, '0')}`;
        const shot = `${id}-${routeId}-${f.kind}${suffix}.png`;
        if (where === 'screen') await page.screenshot({ path: join(outDir, shot) }).catch(() => null);
        else await shootFinding(page, f, join(outDir, shot));
        findings.push({ id, page: url, width, kind: f.kind, component: f.component, what: f.what, group: f.group, detail: f.detail, shot: existsSync(join(outDir, shot)) ? shot : null, box: f.box || null });
      };
      // The use test, on the code fields in view right now (the page, or what a control just opened).
      const useTest = async (fields) => {
        for (const f of fields) {
          const key = `${local(url)}|${f.name}`;
          if (testedFields.has(key)) continue;
          testedFields.add(key);
          const held = heldBy(limits, f.name) || (f.submit && heldBy(limits, f.submit.name));
          // A passcode or code field is the one kind this script may type into: the word itself does not hold it back.
          const off = neverTouch([f.name, f.under, f.submit ? f.submit.name : ''].join(' ').replace(/pass[ -]?code/gi, 'code'));
          const why = f.never || (off ? `it is about ${off}, which is never touched` : null) || (held ? holdText(held) : null)
            || (f.submit && (RISKY.test(f.submit.name) || costsIn(f.submit.name).length) ? `its button "${f.submit.name}" could send, spend or publish` : null)
            || (!USE ? 'needs the owner\'s yes (--use)' : null) || (typed.length >= MAX_TYPED ? `the limit of ${MAX_TYPED} fields an audit is reached` : null);
          if (why) { notTyped.push({ page: local(url), field: f.name, why, ...(held && why === holdText(held) ? holdFields(held) : { held_by: 'audit', held_rule: why }) }); continue; }
          if (!firstWidth) { testedFields.delete(key); continue; }
          await page.evaluate(m => { const el = document.querySelector(`[data-srv="${m}"]`); if (el) el.blur(); }, f.mark).catch(() => {});
          const before = await page.evaluate(AROUND, f.mark).catch(() => null);
          if (!before || before.gone) continue;
          const row = { page: local(url), field: f.name, value: FAKE, submitted_with: f.submit ? `the "${f.submit.name}" button` : 'Enter', result: null, changed: false, emptied: false };
          const sel = `[data-srv="${f.mark}"]`;
          if (!await page.fill(sel, FAKE, { timeout: 3000 }).then(() => true).catch(() => false)) { notTyped.push({ page: local(url), field: f.name, why: 'could not type into it (covered or moved)' }); continue; }
          const filled = await page.evaluate(AROUND, f.mark).catch(() => before);
          if (f.submit) await page.click(`[data-srv="${f.submit.mark}"]`, { timeout: 3000 }).catch(() => page.press(sel, 'Enter').catch(() => {}));
          else await page.press(sel, 'Enter').catch(() => {});
          const strip = t => String(t || '').split(FAKE).join('');
          let after = filled;
          for (const start = Date.now(); Date.now() - start < RESULT_MS;) {
            await sleep(250);
            after = await page.evaluate(AROUND, f.mark).catch(() => after);
            if (after.gone || after.url !== filled.url || strip(after.body) !== strip(filled.body) || after.live !== filled.live || after.invalid !== filled.invalid || after.classes !== filled.classes || after.dialogs !== filled.dialogs || (after.value !== filled.value)) { row.changed = true; break; }
          }
          // A border that changes color counts too, but only once the focus ring has had time to settle.
          if (!row.changed && after.look !== filled.look && after.look !== before.look) row.changed = true;
          const fresh = strip(after.body).length > strip(filled.body).length ? (() => { const a = strip(after.body), b = strip(filled.body); let i = 0; while (i < b.length && a[i] === b[i]) i++; return a.slice(i, i + 120).trim(); })() : '';
          row.result = after.gone ? 'the field went away' : after.url !== filled.url ? `went to ${local(after.url)}` : after.live !== filled.live && after.live ? `showed "${after.live.slice(0, 120)}"` : fresh ? `showed "${fresh}"` : row.changed ? 'the field changed its look' : 'nothing visible changed in 3 seconds';
          typed.push(row);
          if (!row.changed) await keep({ kind: 'silent-submit', component: f.component, what: `After "${FAKE}" was typed into the "${f.name}" field and sent with ${row.submitted_with}, nothing visible changed in 3 seconds: no message, no color, no new page. The user cannot tell whether it worked`, mark: f.mark, detail: { field: f.name, submitted_with: row.submitted_with, under: f.under }, group: `silent-submit|${f.name}` });
          // Leave the field as it was found.
          row.emptied = await page.fill(sel, '', { timeout: 2000 }).then(() => true).catch(() => false);
          if (after.url !== filled.url) await load();
        }
      };

      const scan = await page.evaluate(SCAN, [lib, scanOpt(firstWidth)]).catch(() => null);
      if (!scan) continue;
      for (const c of scan.found) note(c.id, c.name, c.group, c.count);
      for (const f of scan.findings) await keep(f);
      await useTest(scan.codeFields);

      // Options that reveal more of the page (new in 0.11.1): only with the owner's yes, at the first width.
      if (USE && firstWidth) {
        const start = await page.evaluate(REVEALERS).catch(() => null);
        for (const g of (start ? start.groups : []).slice(0, 6)) {
          const first = g.options.find(o => o.on);
          for (const o of g.options.filter(x => !x.on).slice(0, 4)) {
            // The option's own name and its group's name both count: "Monthly" under "Billing plan" is
            // about billing, so it is never picked.
            const said = `${g.name} ${o.name}`;
            const held = heldBy(limits, o.name) || (g.name ? heldBy(limits, said) : null);
            const off = DANGER.test(said) || SPENDS.test(said) || costsIn(said).length ? 'a risky or spending word' : neverTouch(said) ? `never touched: ${neverTouch(said)}` : null;
            const row = { page: local(url), control: g.name || '(no name)', kind: g.kind, was: first.name, option: o.name, revealed: [], leads: [], put_back: null };
            if (held || off) { reveals.push({ ...row, skipped: held ? holdText(held) : off, ...(held ? holdFields(held) : { held_by: 'audit', held_rule: off }) }); continue; }
            const before = await page.evaluate(REVEALERS).catch(() => null);
            const pick = async opt => g.kind === 'select' ? page.selectOption(`[data-srv="${g.mark}"]`, opt.value, { timeout: 3000 }).then(() => true).catch(() => false)
              : g.kind === 'radio' ? page.check(`[data-srv="${opt.mark}"]`, { timeout: 3000, force: true }).then(() => true).catch(() => page.click(`[data-srv="${opt.mark}"]`, { timeout: 3000 }).then(() => true).catch(() => false))
              : page.click(`[data-srv="${opt.mark}"]`, { timeout: 3000 }).then(() => true).catch(() => false);
            if (!before || !await pick(o)) { reveals.push({ ...row, skipped: 'could not pick it (covered or moved)' }); continue; }
            await settle(page, { timeout: 2500 });
            if (local(page.url()) !== local(url)) { row.put_back = false; row.skipped = `went to ${local(page.url())}`; reveals.push(row); await load(); break; }
            const after = await page.evaluate(REVEALERS).catch(() => ({ here: [] }));
            const had = new Set(before.here.map(x => x.mark));
            row.revealed = [...new Set(after.here.filter(x => !had.has(x.mark)).map(x => x.name))].slice(0, 8);
            if (row.revealed.length) {
              const ids = findings.length;
              const again = await page.evaluate(SCAN, [lib, scanOpt(false)]).catch(() => null);
              if (again) {
                for (const c of again.found) note(c.id, c.name, c.group, c.count);
                for (const f of again.findings) await keep(f);
                await useTest(again.codeFields);
              }
              row.leads = findings.slice(ids).filter(f => f.page === url).map(f => f.id);
              const mode = (() => { const names = g.options.map(x => x.name); const pair = /^(free|basic|lite|standard)\b/i.test(first.name) && /^(pro|premium|plus|paid)\b/i.test(o.name) ? 'Free / Pro' : null; return pair || `${g.name || 'Mode'}: ${names.join(' / ')}`; })();
              const m = revealModes.find(x => x.mode === mode) || (revealModes.push({ mode, options: g.options.map(x => x.name), current: first.name, pages: [], reveals: [] }), revealModes[revealModes.length - 1]);
              if (!m.pages.includes(local(url))) m.pages.push(local(url));
              m.reveals.push({ option: o.name, shows: row.revealed });
            }
            // Put the first option back, and check that it is back.
            const back = await pick(first);
            await settle(page, { timeout: 2500 });
            const now = await page.evaluate(REVEALERS).catch(() => null);
            const same = now && now.groups.find(x => x.name === g.name && x.kind === g.kind);
            row.put_back = back && !!same && (same.options.find(x => x.on) || {}).name === first.name;
            reveals.push(row);
            if (!row.put_back) { await load(); break; }
            await uncover(page, 'components');
          }
        }
      }

      // Hover: no change at all on any button of a kind is a lead. A hand cursor alone is not a hover state.
      if (firstWidth && scan.hover.length) {
        const byKind = {};
        for (const h of scan.hover) {
          const sel = `[data-srv="${h.mark}"]`;
          await parkMouse(page); await sleep(60);
          const rest = await page.evaluate(LOOK, h.mark).catch(() => null);
          if (!rest || !await page.hover(sel, { timeout: 1500 }).then(() => true).catch(() => false)) continue;
          await sleep(260);
          const over = await page.evaluate(LOOK, h.mark).catch(() => null);
          if (!over) continue;
          (byKind[h.component] = byKind[h.component] || []).push({ ...h, changed: over.look !== rest.look, hand: over.cursor === 'pointer' });
        }
        await parkMouse(page);
        const flat = Object.entries(byKind).filter(([, rows]) => rows.length >= 2 && !rows.some(r => r.changed));
        if (flat.length) {
          const kindName = c => c === 'tabs' ? 'tabs' : c === 'icon-button' ? 'icon buttons' : 'buttons';
          const all = flat.flatMap(([, rows]) => rows);
          await keep({ kind: 'no-hover-state', component: flat[0][0], what: `The ${flat.map(([c]) => kindName(c)).join(' and ')} on this screen do not change when the pointer is on them (${all.length} of ${all.length} checked: ${all.slice(0, 4).map(r => `"${r.name}"`).join(', ')})${all.every(r => r.hand) ? '. The pointer turns into a hand, nothing else' : ''}. A hover state tells the user it can be clicked`, mark: all[0].mark, detail: { checked: all.length, kinds: flat.map(([c]) => c), controls: all.map(r => r.name) }, group: 'no-hover-state' });
        }
        // A hover can open a rail or a hover menu: start the next part from a clean page.
        await page.evaluate(() => scrollTo(0, 0)).catch(() => {});
      }

      // Open what opens, look at each dialog, drawer or sheet, and close it again.
      const known = explored ? (explored.get(local(url)) || new Set()) : null;
      const openers = scan.openers.filter(o => (known ? known.has(o.name) : true)).slice(0, MAX_OPEN);
      await page.evaluate(DIALOGS, true).catch(() => {});
      for (const o of openers) {
        const sel = `[data-srv="${o.mark}"]`;
        if (!await page.locator(sel).first().isVisible().catch(() => false)) continue;
        if (!await page.click(sel, { timeout: 2500 }).then(() => true).catch(() => false)) continue;
        openedCount++;
        await settle(page, { timeout: 2500 });
        if (local(page.url()).split('#')[0] !== local(url).split('#')[0] && !site.remote) { await load(); await page.evaluate(SCAN, [lib, scanOpt(false)]).catch(() => null); await page.evaluate(DIALOGS, true).catch(() => {}); continue; }
        const layers = await page.evaluate(DIALOGS, false).catch(() => []);
        let reload = false;
        if (layers.length) {
          const again = await page.evaluate(SCAN, [lib, scanOpt(false)]).catch(() => null);
          for (const d of layers) {
            const comp = lib.components.find(c => c.id === d.kind) || lib.components.find(c => c.id === 'dialog');
            note(comp.id, comp.name, comp.group, 1);
            // A dialog that asks for a password is the sign-in: it is left alone and not judged here.
            if (!d.exit && !d.password) await keep({ kind: 'no-dialog-exit', component: comp.id, what: `The "${d.title}" ${d.kind} (opened by "${o.name}") has no visible Close, Cancel or X${d.buttons.length ? `: its only buttons are ${d.buttons.slice(0, 4).map(b => `"${b.slice(0, 24)}"`).join(', ')}` : ''}. On a phone there is no Escape key, so the user can be stuck in it`, mark: d.mark, detail: { opened_by: o.name, title: d.title, buttons: d.buttons }, group: `no-dialog-exit|${d.title}` }, 'screen');
          }
          if (again) {
            for (const c of again.found) note(c.id, c.name, c.group, c.count);
            for (const f of again.findings) await keep(f);
            await useTest(again.codeFields);
          }
          // Close: Escape first, then its own way out, then a fresh load.
          for (const d of layers) {
            if (!await page.evaluate(DIALOG_OPEN, d.mark).catch(() => false)) continue;
            await page.keyboard.press('Escape').catch(() => {});
            await sleep(350);
            if (!await page.evaluate(DIALOG_OPEN, d.mark).catch(() => false)) continue;
            if (d.exit) { await page.click(`[data-srv="${d.exit.mark}"]`, { timeout: 2000 }).catch(() => {}); await sleep(350); }
            if (await page.evaluate(DIALOG_OPEN, d.mark).catch(() => false)) reload = true;
          }
        } else {
          // Something else opened (a panel, an accordion, a menu): read the fields and controls it brought.
          const again = await page.evaluate(SCAN, [lib, scanOpt(false)]).catch(() => null);
          if (again) {
            for (const c of again.found) note(c.id, c.name, c.group, c.count);
            for (const f of again.findings) await keep(f);
            await useTest(again.codeFields);
          }
          await page.keyboard.press('Escape').catch(() => {});
          await sleep(200);
        }
        if (reload) { await load(); await page.evaluate(SCAN, [lib, scanOpt(false)]).catch(() => null); await page.evaluate(DIALOGS, true).catch(() => {}); }
      }

      // Toasts: one with no dismiss that is still there after 8 seconds.
      const late = await page.evaluate(SCAN, [lib, scanOpt(false)]).then(s => s.toasts).catch(() => []);
      const stuck = late.filter(t => !t.dismiss);
      if (stuck.length) {
        await sleep(Math.max(0, TOAST_MS + 300 - Math.min(...stuck.map(t => t.seen_ms))));
        const still = await page.evaluate(SCAN, [lib, scanOpt(false)]).then(s => s.toasts).catch(() => []);
        for (const t of still.filter(t => !t.dismiss && t.seen_ms >= TOAST_MS && stuck.some(s => s.mark === t.mark))) await keep({ kind: 'toast-no-dismiss', component: 'toast', what: `The toast "${t.text}" is still on screen after ${Math.round(t.seen_ms / 1000)} seconds and has no way to dismiss it. It covers what is under it until it leaves`, mark: t.mark, detail: { text: t.text, seconds: Math.round(t.seen_ms / 1000) }, group: `toast-no-dismiss|${t.text}` });
      }
    }
  }
} finally {
  await opened.close();
  site.stop();
}

// ---- Write it up -----------------------------------------------------------------------------------------
const PART = { 'no-submit': 'a submit control', 'silent-submit': 'a result message after submit', 'no-dialog-exit': 'a way out (Close, Cancel or X)', 'toast-no-dismiss': 'a dismiss control', 'unlabeled-control': 'a label', 'table-no-headers': 'column headers' };
const STATE = { 'no-hover-state': 'hover', 'disabled-looks-enabled': 'disabled', 'no-selected-state': 'selected' };
const leads = mergeLeads(findings, widths, local).map(l => ({ ...l, component: (findings.find(f => f.id === l.id) || {}).component }));
const table = [...checked.values()].map(c => {
  const mine = leads.filter(l => l.component === c.id || ((l.detail || {}).kinds || []).includes(c.id));
  return { component: c.component, group: c.group, pages: [...c.pages], instances: c.instances, parts_missing: [...new Set(mine.map(l => PART[l.kind]).filter(Boolean))], states_missing: [...new Set(mine.map(l => STATE[l.kind]).filter(Boolean))], leads: mine.map(l => l.id) };
}).sort((a, b) => (b.leads.length - a.leads.length) || lib.components.findIndex(c => c.name === a.component) - lib.components.findIndex(c => c.name === b.component));
const picked = reveals.filter(r => !r.skipped);
const use = { enabled: USE, value: FAKE, fields_typed: typed.length, typed, not_typed: notTyped, options_picked: picked.length, reveals, options_not_put_back: picked.filter(r => r.put_back === false).map(r => `${r.control}: ${r.option}`) };
writeFileSync(join(outDir, 'components.json'), JSON.stringify({ target, widths, modes: revealModes, signed_in_with: opened.mode !== 'none' ? opened.label : null, library: `components.json ${lib.version}, ${lib.components.length} components`, controls_opened: openedCount, opened_from: explored ? 'the controls explore.mjs saw open something' : 'the controls that show they open something', use, checked: table, dialogs_closed: dialogList(local), not_followed: notFollowedList(local), leads, findings: findings.map(({ group, ...f }) => ({ ...f, page: local(f.page) })) }, null, 2) + '\n');

const KIND = { 'no-submit': 'Field with no submit control', 'silent-submit': 'Submit shows no result', 'no-dialog-exit': 'Dialog with no way out', 'toast-no-dismiss': 'Toast that cannot be dismissed', 'unlabeled-control': 'Control with no label', 'table-no-headers': 'Table with no headers', 'no-hover-state': 'No hover state', 'disabled-looks-enabled': 'Disabled looks enabled', 'no-selected-state': 'No option looks picked' };
const cellOf = t => String(t).replace(/\|/g, '/');
const where = pages => pages.slice(0, 3).join(', ') + (pages.length > 3 ? ` and ${pages.length - 3} more` : '');
const md = ['# Components checked', '', `${urls.length} screen(s) at ${widths.join(' and ')} wide${opened.mode !== 'none' ? `, signed in with ${opened.label}` : ''}, ${table.length} kind(s) of component found, ${leads.length} lead(s).`, '',
  'Every lead below must appear in the pain map\'s **Script leads** table: as a pain (P##, lens "Component: <name>"), or as Rejected with the reason you saw on the crop. The gate checks this.', '',
  '| Lead | Check | What it saw | Widths | Pages | Screenshot |', '| --- | --- | --- | --- | --- | --- |',
  ...(leads.length ? leads.map(l => `| ${l.id} | ${KIND[l.kind] || l.kind} | ${cellOf(l.what)} | ${l.widths.join(', ')} | ${l.pages.join(', ')} | ${l.shot || 'none'} |`) : ['| none | | Every part and state this script can measure is there | | | |']),
  '', '## Components checked (copy this table into the pain map)', '',
  'One row per kind of component found. The script fills the parts and states it can measure. Judge the rest by eye with `references/components.md` (anatomy, states, behavior, accessibility), add what you find, then write the verdict: `Pass`, the pain ID, or `Not verified:` and why. A row with a part or state missing cannot say Pass.', '',
  '| Component | Where | Parts missing | States missing | Verdict |', '| --- | --- | --- | --- | --- |',
  ...(table.length ? table.map(r => `| ${r.component} | ${where(r.pages)} (${r.instances} on one screen) | ${r.parts_missing.join(', ') || 'none measured'}${r.leads.length ? ` (${r.leads.join(', ')})` : ''} | ${r.states_missing.join(', ') || 'none measured'} | |`) : ['| none found | | | | |']),
  '', '## Fields typed into', ''];
if (!USE) md.push('None: this run had no `--use`. After the owner\'s yes, run it again with `--use`: it types one fake value ("shipright-test") into each passcode or code field, once, and records what the app shows.');
else if (!typed.length) md.push('None: no passcode or code field that may be typed into was found.');
else md.push('Each of these is one action for the header\'s "Used as a user" count, and goes in Left behind.', '', '| Page | Field | Typed | Sent with | What the app showed | Emptied again |', '| --- | --- | --- | --- | --- | --- |', ...typed.map(t => `| ${t.page} | ${cellOf(t.field)} | ${t.value} | ${t.submitted_with} | ${cellOf(t.result)} | ${t.emptied ? 'yes' : 'no'} |`));
md.push('', '## Options that reveal more', '');
if (!USE) md.push('None picked: this run had no `--use`. After the owner\'s yes, run it again with `--use`: it picks each other option of a radio group, segmented control or dropdown once, checks what appears, and puts the first option back. Picking an option is not typing and not spending.');
else if (!reveals.length) md.push('No radio group, segmented control or short dropdown was found.');
else md.push('Each option picked is one action for the header\'s "Used as a user" count, and goes in Left behind with whether the first option is back. An option that showed something is a mode switch: give it a row in the pain map\'s **Mode switches** table.', '', '| Page | Control | Was | Picked | What appeared | Leads | Back |', '| --- | --- | --- | --- | --- | --- | --- |', ...reveals.map(r => `| ${r.page} | ${cellOf(r.control)} | ${cellOf(r.was)} | ${cellOf(r.option)} | ${r.skipped ? `not picked: ${cellOf(r.skipped)}` : cellOf(r.revealed.join(', ') || 'nothing new')} | ${r.leads.join(', ')} | ${r.skipped ? '' : r.put_back ? 'yes' : '**NOT BACK**'} |`));
if (notTyped.length) md.push('', '### Fields not typed into', '', '| Page | Field | Why |', '| --- | --- | --- |', ...notTyped.map(t => `| ${t.page} | ${cellOf(t.field)} | ${cellOf(t.why)} |`));
md.push(...dialogNote(local));
md.push(...notFollowedNote(local));
writeFileSync(join(outDir, 'components.md'), md.join('\n') + '\n');
console.log(`components: ${urls.length} screen(s) at ${widths.join(' and ')} wide, ${table.length} kind(s) of component, ${leads.length} lead(s)${USE ? `, ${typed.length} field(s) typed into, ${picked.length} option(s) picked` : ''} · ${outDir}`);

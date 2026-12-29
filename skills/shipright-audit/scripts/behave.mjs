#!/usr/bin/env node
// Craft and behavior: the things a designer sees in a second and no other script measured (new in 0.15).
// Usage: node <skill>/scripts/behave.mjs <index.html|url> --audit <audit> [--use] [--routes "#/a,#/b"] [--widths 1280,390] [--out dir]
//        [--quick] skips the 320 and 1920 passes and the slow-network and blocked-network states.
// Run it after crawl.mjs (it reads <audit>/screens.json) and explore.mjs (it reads which controls opened a dialog
// or changed the page, from <audit>/explore/explore.json). It writes <audit>/behave.
//
// On every screen at 1280 and 390, craft-page.js measures: dropdown arrows and icons on the edge, icon and
// label gaps, the browser's own list, square corners, inner corners, double lines, uneven inside space,
// control heights, too many actions, words off the middle, repeated text, cards in a row. 320 and 1920 get
// a quick pass for what depends on the width.
// Then, with the page in hand:
//   - The ring: one of each kind of control is pressed with the mouse and let go somewhere else, so nothing
//     is clicked. A ring that stays is a lead. Then it is reached with the keyboard: there the ring must show.
//   - Hover and press: a button that does not change while it is pressed.
//   - Real scrollbars are switched on: does the content move when one appears, or when a dialog opens?
//   - The bottom bar: can the last item of the page be scrolled free of it?
//   - Tabs and folding parts: does the highlight move, does the box grow, or do they jump?
//   - Slow network and blocked network: the page's own GET requests are held back, then blocked, in this
//     browser only. Nothing is sent that the page would not send. Sign-in requests are never touched.
//   - All screens together: do the title and the first block start at the same place on each?
//   - Fields in the dialogs explore.mjs opened: does each one open the right keyboard on a phone?
//   - With --use: a made-up number is typed into an empty phone field and taken out again. Nothing is sent.
//   - With --use, and only when the owner said yes to test messages: one message, does it move to its bubble?
// Never pressed: anything with a risky word, a submit button, a switch. Read-only like the other scripts.
// The rule behind each check is in references/checks.md. Exit 0 ran, 2 usage or missing Playwright.
import { openContext, signInFlags, openTarget, pagesToVisit, widthsFlag, viewportFor, auditPaths, landedOn, settle, uncover, parkMouse, shootFinding, useLimits, heldBy, costCheck, spendLimit, COST_TEXT_AT_CURSOR, splitView, clickView, dialogList, notFollowedList, DANGER, CHANGES, SPENDS, neverTouch } from './browser.mjs';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const valueFlags = ['--routes', '--crawl', '--session', '--profile', '--out', '--widths', '--audit', '--limits'];
const target = args.find((a, i) => !a.startsWith('--') && !valueFlags.includes(args[i - 1]));
const flag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
if (!target) { console.error('usage: node <skill>/scripts/behave.mjs <index.html|url> --audit <audit folder> [--use] [--routes ...] [--widths 1280,390] [--quick] [--out dir]'); process.exit(2); }
const paths = auditPaths(args, 'behave');
const outDir = paths.out;
mkdirSync(outDir, { recursive: true });
const { session, profile, landed } = signInFlags(args, 'behave');
const widths = widthsFlag(args), QUICK = args.includes('--quick'), USE = args.includes('--use');
const limits = useLimits(args, outDir, 'behave');
let explored = [];
try { explored = JSON.parse(readFileSync(join(paths.audit, 'explore', 'explore.json'), 'utf8')).controls || []; } catch {}
const craftSrc = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'craft-page.js'), 'utf8');
const craft = opts => `(() => { ${craftSrc}\n return SHIPRIGHT_CRAFT(${JSON.stringify(opts)}); })()`;

// The words for a lead that gathers many places.
const NAME = { 'arrow-on-edge': 'Dropdown arrow or icon on the edge', 'icon-label-gap': 'Icon and label too close, or unevenly spaced', 'native-list': "The browser's own dropdown list", 'sharp-control': 'Square corners among round ones', 'inner-corner': 'Inner corner rounder than its frame', 'content-jump': 'Content jumps between screens', 'scrollbar-push': 'The scrollbar pushes the content', 'dialog-push': 'Opening a dialog moves the page', 'double-scroll': 'Two scrollbars, one inside the other', 'ring-on-click': 'A focus ring after a mouse click', 'no-focus-ring': 'No focus ring from the keyboard', 'double-line': 'Double lines', 'uneven-inside': 'Uneven space inside a box', 'button-wraps': 'Button text on 2 lines', 'button-narrow': 'Button too narrow for its words', 'button-wide': 'Button far too wide', stretched: 'Content stretched over a wide screen', 'button-heights': 'Too many button heights', 'row-heights': 'Different heights in one row of controls', 'too-many-actions': 'Too many actions in every row', 'two-primary': 'Two main buttons side by side', 'flat-actions': 'Actions that all look the same', 'delete-loose': 'Delete looks like its neighbors', 'text-off-middle': 'Words off the middle of the button', 'bar-covers-last': 'A fixed bar covers the last item', 'wrong-keyboard': 'Field opens the wrong keyboard on a phone', 'number-arrows': 'Counting field for a number nobody counts with', 'phone-not-formatted': 'Phone number stays unformatted', 'password-no-eye': 'Password with no way to see it', 'password-shown': 'Password is not hidden', 'faint-text': 'Text too faint to read', 'small-target': 'Too small to tap', 'too-much-text': 'Every heading explained', 'subtitle-repeats': 'Subtitle repeats the heading', 'page-name-twice': 'Page name written twice', 'back-and-menu': 'Side menu and Back together', 'no-press-state': 'No change while pressed', 'no-busy-look': 'No sign of work after a slow click', 'highlight-jumps': 'Tab highlight jumps', 'box-jumps': 'Box changes size at once', 'card-row': 'Cards in one row do not line up', 'no-loading-state': 'Nothing shown while loading', 'false-empty': 'Says empty while loading', 'no-error-state': 'No message when loading fails', 'message-jumps': 'Sent message jumps' };

const site = await openTarget(target, 'behave');
const ctx = await openContext({ session, profile, name: 'behave', url: landedOn(landed, site.startUrl) || site.startUrl, viewport: viewportFor(widths[0]), scrollbars: true });
const page = ctx.page;
page.on('dialog', d => d.dismiss().catch(() => {}));
const urls = pagesToVisit({ startUrl: site.startUrl, remote: site.remote, routes: flag('--routes'), crawl: paths.crawl, landed, name: 'behave' });
const local = u => u.replace(/^https?:\/\/127\.0\.0\.1:\d+/, '');
const found = [], frames = [], states = [], sizes = new Map();
const shotOf = new Map(); // one crop per kind of problem and component
let shotN = 0;
const NO_BARS = '::-webkit-scrollbar{display:none!important}', BARS = '::-webkit-scrollbar{width:15px!important;height:15px!important;background:#eee!important}::-webkit-scrollbar-thumb{background:#999!important}';
const bars = css => page.evaluate(c => { let s = document.getElementById('sr-bars'); if (!s) { s = document.createElement('style'); s.id = 'sr-bars'; document.documentElement.append(s); } s.textContent = c; }, css).catch(() => {});

async function record(f, url, width) {
  const key = `${f.kind}|${f.group || ''}`;
  if (!shotOf.has(key) && f.mark) {
    const crop = await page.evaluate(m => { const el = document.querySelector(`[data-srh="${m}"]`); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + scrollX - 16, y: r.top + scrollY - 16, width: r.width + 32, height: Math.min(r.height + 32, 900) }; }, f.mark).catch(() => null);
    const file = `H${String(++shotN).padStart(2, '0')}-${f.kind}-${width}.png`;
    if (crop) { crop.width += Math.min(0, crop.x); crop.x = Math.max(0, crop.x); crop.y = Math.max(0, crop.y); const g = { crop }; if (await shootFinding(page, g, join(outDir, file))) shotOf.set(key, { shot: file, box: g.box, width, url }); }
  }
  found.push({ kind: f.kind, group: f.group || null, what: f.what, sig: f.sig || '', page: url, width, detail: f.detail || {}, mark: f.mark || null });
}
// A "#/route" on the page we are on changes nothing by itself: load it again, so every pass starts fresh.
const load = async url => {
  const bare = u => u.split('#')[0], again = url.includes('#') && !splitView(url).clicks.length && bare(page.url()) === bare(url);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
  if (again) await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
};
const open = async url => { await load(url); await bars(NO_BARS); await settle(page); await uncover(page, 'behave'); await bars(NO_BARS); await page.evaluate(() => scrollTo(0, 0)).catch(() => {}); };

// ---- The ring, hover and press -------------------------------------------------------------------
// One of each kind of control in the whole app, marked data-srq. Nothing risky, no submit, no switch.
const KINDS = ([danger, done]) => {
  const D = new RegExp(danger, 'i'), vis = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 8 && r.height > 8 && r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && r.left >= 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.pointerEvents !== 'none'; };
  const out = [], seen = new Set(done);
  for (const el of document.querySelectorAll('button, [role=button], [role=tab], a[href], input[type=text], input[type=search], input[type=email], input:not([type]), textarea, select')) {
    const name = (el.tagName === 'SELECT' ? el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText) || 'dropdown' : el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!vis(el) || el.disabled || D.test(name) || (el.type === 'submit' && el.closest('form')) || el.closest('[draggable=true]')) continue;
    const field = el.matches('input, textarea, select'), s = getComputedStyle(el);
    // The kind: what it is and how it is drawn, not its classes, so 40 utility classes are not 40 kinds.
    const key = [field ? 'field' : el.getAttribute('role') === 'tab' ? 'tab' : el.tagName === 'A' ? 'link' : 'button', s.backgroundColor, s.borderTopWidth, s.borderTopColor, s.borderTopLeftRadius, s.fontWeight, s.color, (typeof el.className === 'string' ? el.className : '').split(/\s+/)[0]].join('|');
    if (seen.has(key)) continue;
    seen.add(key); el.dataset.srq = String(out.length);
    out.push({ i: out.length, key, name: name || el.tagName.toLowerCase(), field, kind: key.split('|')[0] });
    if (out.length >= 14) break;
  }
  return out;
};
const LOOK = i => {
  const el = document.querySelector(`[data-srq="${i}"]`); if (!el) return null;
  const one = (e, p) => { const s = getComputedStyle(e, p); return [s.backgroundColor, s.backgroundImage, s.borderTopColor, s.color, s.transform, s.scale, s.opacity, s.filter, s.boxShadow, s.outlineStyle === 'none' ? '' : s.outlineWidth + s.outlineColor, s.textDecorationLine, s.translate].join('~'); };
  // The ring may sit on the box that holds the field (:focus-within).
  const ring = e => { const q = getComputedStyle(e); return [q.outlineStyle === 'none' ? '' : q.outlineWidth + q.outlineColor, q.boxShadow, q.borderTopColor, q.backgroundColor].join('~'); };
  const around = [el.parentElement, el.parentElement && el.parentElement.parentElement].filter(p => p && p !== document.body && p.querySelectorAll('input, select, textarea, button, a[href]').length <= 2).map(ring).join('^');
  const s = getComputedStyle(el), r = el.getBoundingClientRect();
  const ringShadow = s.boxShadow !== 'none' && s.boxShadow.split(/,(?![^(]*\))/).some(x => { const n = (x.replace(/(rgba?|color|oklch|lab|hsla?)\([^)]*\)/g, '').match(/-?[\d.]+px/g) || []).map(parseFloat); return n.length >= 4 && n[3] >= 1 && n[2] <= 1 && !/, 0\)/.test(x); });
  return { all: [el, ...el.children].map(e => one(e)).join('^') + one(el, '::before') + one(el, '::after'), outline: s.outlineStyle === 'none' ? 0 : parseFloat(s.outlineWidth) || 0, shadow: s.boxShadow, ringShadow, around, focused: document.activeElement === el, x: r.left + r.width / 2, y: r.top + r.height / 2 };
};
const kindsDone = [];
let pressable = 0; const flat = [];
async function pressPass(url, width) {
  const kinds = await page.evaluate(KINDS, [`${DANGER.source}|${SPENDS.source}`, kindsDone]).catch(() => []);
  for (const k of kinds) {
    kindsDone.push(k.key);
    await parkMouse(page);
    await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur()).catch(() => {});
    const look = () => page.evaluate(LOOK, k.i).catch(() => null);
    const rest = await look(); if (!rest) continue;
    await page.mouse.move(rest.x, rest.y); await page.waitForTimeout(220);
    const hover = await look();
    await page.mouse.down(); await page.waitForTimeout(160);
    const press = await look();
    await parkMouse(page); await page.mouse.up(); await page.waitForTimeout(260);
    const after = await look();
    if (press && after && after.focused) {
      const thick = Math.max(after.outline > rest.outline ? after.outline : 0, after.ringShadow && after.shadow !== rest.shadow ? 2 : 0);
      if (k.field ? thick >= 3 : thick >= 1) { await mark(k.i); await record({ kind: 'ring-on-click', what: `"${k.name}" keeps a ring around it after a mouse click`, sig: k.key, mark: `q${k.i}`, detail: { outline: after.outline, shadow: after.shadow } }, url, width); }
    }
    if (hover && press && !k.field && k.kind === 'button') { pressable++; if (press.all === hover.all) flat.push({ k, url, width }); }
    await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur()).catch(() => {});
    await page.keyboard.press('Tab').catch(() => {});
    await page.evaluate(i => { const el = document.querySelector(`[data-srq="${i}"]`); if (el) { el.blur(); el.focus({ preventScroll: true }); } }, k.i).catch(() => {});
    await page.waitForTimeout(220);
    const key = await look();
    if (key && key.focused && key.all === rest.all && key.outline === rest.outline && key.around === rest.around) { await mark(k.i); await record({ kind: 'no-focus-ring', what: `"${k.name}" shows no ring or other change when it is reached with the keyboard`, sig: k.key, mark: `q${k.i}` }, url, width); }
    // A menu that opened when the mouse went down.
    const layer = await page.evaluate(() => [...document.querySelectorAll('[role=menu], [role=listbox], [role=dialog], dialog[open]')].some(el => el.getBoundingClientRect().height > 0)).catch(() => false);
    if (layer) { await page.keyboard.press('Escape').catch(() => {}); await page.waitForTimeout(200); }
  }
}
const mark = i => page.evaluate(n => { const el = document.querySelector(`[data-srq="${n}"]`); if (el) el.dataset.srh = `q${n}`; }, i).catch(() => {});

// ---- The bottom bar ---------------------------------------------------------------------------------
const COVERED = () => {
  const cs = getComputedStyle, main = document.querySelector('main, [role=main]') || document.body;
  const big = [document.scrollingElement, ...document.querySelectorAll('main, [role=main], [class*=scroll i], [class*=content i], div')].filter(el => el && el.scrollHeight > el.clientHeight + 8 && (el === document.scrollingElement || (/auto|scroll/.test(cs(el).overflowY) && el.clientHeight > innerHeight * 0.4)));
  const was = big.map(el => el.scrollTop); big.forEach(el => { el.scrollTop = el.scrollHeight; });
  const vis = el => { const r = el.getBoundingClientRect(), s = cs(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const layer = '[role=dialog], [aria-modal=true], dialog, [role=menu], [role=tooltip], [role=alert], [role=status], [class*=toast i]';
  const bars = [...document.querySelectorAll('body *')].filter(el => /fixed|sticky/.test(cs(el).position) && vis(el) && !el.closest(layer)).filter(el => { const r = el.getBoundingClientRect(); return r.top > innerHeight * 0.5 && r.bottom > innerHeight - 40 && r.height < innerHeight * 0.4 && r.height > 20; });
  const loose = el => { for (let p = el; p && p !== document.body; p = p.parentElement) if (/fixed|sticky|absolute/.test(cs(p).position)) return true; return false; };
  const things = bars.length ? [...main.querySelectorAll('*')].filter(el => vis(el) && !loose(el) && ([...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || el.matches('button, a, input, select, textarea, img'))) : [];
  let hit = null;
  for (const bar of bars) {
    const b = bar.getBoundingClientRect(), wide = b.width > innerWidth * 0.4;
    const under = things.filter(el => { const r = el.getBoundingClientRect(); const w = Math.min(r.right, b.right) - Math.max(r.left, b.left); return !bar.contains(el) && r.bottom > b.top + 6 && r.top < b.bottom && w > Math.min(24, r.width * 0.5) && (wide || el.matches('button, a, input, select, textarea')); });
    if (under.length) { bar.dataset.srh = 'bar'; const t = under[under.length - 1]; hit = { name: (bar.innerText || bar.getAttribute('aria-label') || 'bar').replace(/\s+/g, ' ').trim().slice(0, 40), covers: (t.innerText || t.getAttribute('aria-label') || t.tagName).replace(/\s+/g, ' ').trim().slice(0, 50), by: Math.round(Math.max(...under.map(el => el.getBoundingClientRect().bottom)) - b.top) }; break; }
  }
  return { hit, put: hit ? null : (big.forEach((el, i) => { el.scrollTop = was[i]; }), true) };
};

// ---- Scrollbars -------------------------------------------------------------------------------------
const EDGE = () => { const main = document.querySelector('main, [role=main]') || document.body; const el = [...main.querySelectorAll('h1, h2, p, li, img, button, input')].find(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('[role=dialog], dialog'); }) || main; const r = el.getBoundingClientRect(), m = main.getBoundingClientRect(); return { left: r.left, right: m.right, bar: innerWidth - document.documentElement.clientWidth }; };
const pushes = [];
async function scrollbarPass(url, width) {
  await bars(BARS); await page.waitForTimeout(80);
  const shown = await page.evaluate(EDGE).catch(() => null);
  const scrolls = await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 2 && !/hidden|clip/.test(getComputedStyle(document.documentElement).overflowY + getComputedStyle(document.body).overflowY)).catch(() => false);
  const kept = await page.evaluate(() => /stable/.test(getComputedStyle(document.documentElement).scrollbarGutter) || getComputedStyle(document.documentElement).overflowY === 'scroll').catch(() => false);
  if (shown) pushes.push({ url, scrolls, kept, left: shown.left, bar: shown.bar });
  // The dialogs explore.mjs opened here: does the page behind move when one opens?
  const opener = explored.find(r => r.page === local(url) && r.width === width && /^opened (dialog|alertdialog)/.test(r.result || ''));
  // shortcut: with a reserved gutter the page cannot move in a real browser, but styled bars here ignore the gutter.
  if (scrolls && opener && !kept) {
    const btn = page.locator('button, [role=button], [aria-haspopup]', { hasText: opener.icon_only ? undefined : opener.control }).or(page.locator(`[aria-label="${opener.control.replace(/["\\]/g, '')}"]`)).first();
    if (await btn.click({ timeout: 2500 }).then(() => true).catch(() => false)) {
      await settle(page, { timeout: 3000, step: 200 });
      const now = await page.evaluate(EDGE).catch(() => null);
      if (now && shown && Math.abs(now.left - shown.left) > 2) await record({ kind: 'dialog-push', what: `Opening "${opener.control}" takes the scrollbar away and moves the page behind it ${Math.round(Math.abs(now.left - shown.left))}px`, detail: { moved: Math.round(now.left - shown.left) } }, url, width);
      await page.keyboard.press('Escape').catch(() => {});
      await open(url);
    }
  }
  await bars(NO_BARS);
}

// ---- Tabs and folding parts ----------------------------------------------------------------------------
const MOVERS = done => {
  const seen = new Set(done), vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const sig = el => el.tagName + (typeof el.className === 'string' ? el.className : ''), out = [];
  for (const list of document.querySelectorAll('[role=tablist]')) {
    const tabs = [...list.querySelectorAll('[role=tab]')].filter(vis), on = tabs.find(t => t.getAttribute('aria-selected') === 'true'), to = tabs.find(t => t !== on && !t.disabled);
    if (!on || !to || seen.has(sig(list))) continue;
    seen.add(sig(list)); to.dataset.srm = String(out.length); list.dataset.srh = `m${out.length}`;
    const a = getComputedStyle(on), b = getComputedStyle(to);
    const drawn = a.backgroundColor !== b.backgroundColor || a.borderBottomColor !== b.borderBottomColor || a.boxShadow !== b.boxShadow || getComputedStyle(on, '::after').content !== 'none';
    out.push({ i: out.length, key: sig(list), kind: 'tabs', name: (to.innerText || '').trim().slice(0, 40), drawn });
  }
  for (const el of document.querySelectorAll('summary, button[aria-expanded], [role=button][aria-expanded]')) {
    if (!vis(el) || seen.has(sig(el)) || (el.hasAttribute('aria-haspopup') && el.getAttribute('aria-haspopup') !== 'false') || el.closest('nav, header')) continue;
    seen.add(sig(el)); el.dataset.srm = String(out.length); el.dataset.srh = `m${out.length}`;
    out.push({ i: out.length, key: sig(el), kind: 'fold', name: (el.innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 40) });
  }
  return out.slice(0, 6);
};
const moversDone = [];
async function moverPass(url, width) {
  for (const m of await page.evaluate(MOVERS, moversDone).catch(() => [])) {
    moversDone.push(m.key);
    if (DANGER.test(m.name) || neverTouch(m.name)) continue;
    const before = await page.evaluate(() => document.documentElement.scrollHeight + '|' + [...document.querySelectorAll('main *, body > *')].slice(0, 1500).map(e => Math.round(e.getBoundingClientRect().height)).join()).catch(() => '');
    const seen = await page.evaluate(async i => {
      const el = document.querySelector(`[data-srm="${i}"]`); if (!el) return null;
      const list = el.closest('[role=tablist]') || el, height = () => Math.round((document.querySelector('main, [role=main]') || document.body).getBoundingClientRect().height + document.documentElement.scrollHeight);
      const h0 = height(), frame = () => new Promise(r => requestAnimationFrame(r));
      el.click();
      let highlight = false, grows = false; const steps = [];
      for (let f = 0; f < 8; f++) {
        await frame();
        const on = document.getAnimations().filter(a => a.playState !== 'finished' && a.effect && a.effect.target);
        if (on.some(a => list.contains(a.effect.target))) highlight = true;
        if (on.some(a => !list.contains(a.effect.target) || el === list)) grows = true;
        steps.push(height());
      }
      return { highlight, grows, grew: Math.abs(steps[steps.length - 1] - h0), at_once: Math.abs(steps[0] - h0), gone: !document.contains(el) };
    }, m.i).catch(() => null);
    if (seen && !seen.gone && m.kind === 'tabs' && m.drawn && !seen.highlight) await record({ kind: 'highlight-jumps', what: `The highlight jumps to "${m.name}" instead of moving there`, sig: m.key, mark: `m${m.i}` }, url, width);
    if (seen && !seen.gone && m.kind === 'fold' && seen.grew > 40 && !seen.grows && seen.at_once > 40) await record({ kind: 'box-jumps', what: `"${m.name}" opens at once: the box grows ${Math.round(seen.grew / 2)}px in one step`, sig: m.key, mark: `m${m.i}`, detail: { grew: Math.round(seen.grew / 2) } }, url, width);
    if (before) await open(url);
    await page.evaluate(MOVERS, []).catch(() => []);
  }
}

// ---- Slow and blocked network ----------------------------------------------------------------------------
const AUTH = /auth|session|token|sign-?in|log-?in|refresh|csrf|\/(me|user|users\/me|account)\b/i;
const isData = r => r.method() === 'GET' && ['fetch', 'xhr'].includes(r.resourceType()) && !AUTH.test(new URL(r.url()).pathname);
const SHOWS = () => {
  const vis = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const main = document.querySelector('main, [role=main]') || document.body, t = (main.innerText || '').replace(/\s+/g, ' ').trim();
  const busy = [...document.querySelectorAll('[aria-busy="true"], [role="progressbar"], progress, [class*="spinner" i], [class*="skeleton" i], [class*="shimmer" i], [class*="loader" i], [class*="loading" i], [data-loading="true"], .animate-pulse, .animate-spin')].some(vis) || /\b(loading|please wait|fetching|one moment)\b/i.test(t);
  return { text: t.replace(/\d+/g, '#').slice(0, 4000), length: t.length, busy, empty: /\b(no ([\w-]+ ){0,3}(yet|found)|nothing (here|yet)|get started|create your first|you (don't|do not) have any|is empty)\b/i.test(t), error: /\b(error|went wrong|could ?n[o']t|cannot|can't|failed|unable|try again|retry|reload|offline|problem|unavailable)\b/i.test(t) };
};
async function statePass(url, width, normal, loads) {
  const s = { page: local(url), loading: 'not seen: this screen asks for no data', error: 'not seen: this screen asks for no data' };
  if (loads) {
    const { real, clicks } = splitView(url);
    const enter = async hold => {
      // For a view without an address the page itself loads as usual: only what its click asks for is held back.
      if (clicks.length) { await page.goto(real, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null); await settle(page, { timeout: 5000 }); for (const c of clicks.slice(0, -1)) { await clickView(page, c).catch(() => {}); await settle(page, { timeout: 4000, step: 200 }); } }
      await page.route('**/*', hold);
      if (clicks.length) await clickView(page, clicks[clicks.length - 1]).catch(() => {}); else await load(real);
    };
    const waiting = [];
    await enter(route => { if (isData(route.request())) waiting.push(route); else route.fallback().catch(() => {}); });
    await page.waitForTimeout(900);
    const slow = await page.evaluate(SHOWS).catch(() => null), id = `state-${String(states.length + 1).padStart(2, '0')}`;
    if (slow && waiting.length) {
      await page.screenshot({ path: join(outDir, `${id}-loading.png`) }).catch(() => {});
      s.loading = slow.busy ? 'seen' : 'missing'; s.loading_shot = `${id}-loading.png`;
      if (slow.empty && !normal.empty) await record({ kind: 'false-empty', what: `While its data is still loading, the screen says it is empty`, detail: { shot: s.loading_shot } }, url, width);
      else if (!slow.busy && slow.length < normal.length * 0.7) await record({ kind: 'no-loading-state', what: `While its data is loading, the screen shows a gap and no sign that something is coming`, detail: { shot: s.loading_shot } }, url, width);
      else if (!slow.busy) s.loading = 'not needed: the words are there from the start';
    }
    for (const r of waiting) await r.continue().catch(() => {});
    await page.unroute('**/*').catch(() => {}); await settle(page, { timeout: 4000 });
    let blocked = 0;
    await enter(route => { if (isData(route.request())) { blocked++; route.abort().catch(() => {}); } else route.fallback().catch(() => {}); });
    await settle(page, { timeout: 5000 });
    const fail = await page.evaluate(SHOWS).catch(() => null);
    if (fail && blocked) {
      await page.screenshot({ path: join(outDir, `${id}-error.png`) }).catch(() => {});
      s.error_shot = `${id}-error.png`; s.error = fail.error && !normal.error ? 'seen' : fail.text === normal.text ? 'not needed: nothing on the screen changed' : 'missing';
      if (s.error === 'missing') await record({ kind: 'no-error-state', what: fail.empty && !normal.empty ? `When its data cannot be loaded, the screen says it is empty, as if there were no data` : fail.busy ? `When its data cannot be loaded, the screen keeps loading and says nothing` : `When its data cannot be loaded, the screen stays half empty and says nothing`, detail: { shot: s.error_shot } }, url, width);
    }
    await page.unroute('**/*').catch(() => {});
  }
  return s;
}

// A click that takes time must look like it. Only controls explore.mjs already pressed safely.
async function busyPass() {
  const safe = [...new Map(explored.filter(r => r.width === widths[0] && /^changed the page/.test(r.result || '') && !DANGER.test(r.control) && !CHANGES.test(r.control)).map(r => [r.control, r])).values()].slice(0, 6);
  for (const r of safe) {
    const url = urls.find(u => local(u) === r.page); if (!url) continue;
    await open(url);
    const btn = page.getByRole('button', { name: r.control, exact: true }).first(); // tabs show their own panel: only buttons here
    if (!await btn.count().catch(() => 0)) continue;
    const waiting = [];
    await page.route('**/*', route => { if (isData(route.request())) waiting.push(route); else route.fallback().catch(() => {}); });
    const read = () => page.evaluate(SHOWS).catch(() => null), look = () => btn.evaluate(el => [el.disabled, el.getAttribute('aria-busy'), el.getAttribute('aria-disabled'), el.innerText, el.className, el.childElementCount].join('|')).catch(() => '');
    const t0 = await read(), l0 = await look();
    await btn.click({ timeout: 2500 }).catch(() => {}); await parkMouse(page); await page.waitForTimeout(700);
    const t1 = await read(), l1 = await look();
    if (waiting.length && t0 && t1 && t0.text === t1.text && l0 === l1 && !t1.busy) { await btn.evaluate(el => { el.dataset.srh = 'busy'; }).catch(() => {}); await record({ kind: 'no-busy-look', what: `After a click on "${r.control}" nothing shows that it is working while the answer is on its way`, mark: 'busy' }, url, widths[0]); }
    for (const w of waiting) await w.continue().catch(() => {});
    await page.unroute('**/*').catch(() => {});
  }
}

// ---- Fields ------------------------------------------------------------------------------------------------
// The forms people fill in mostly sit in a dialog, so the ones explore.mjs opened are opened once more.
const FIELD_KINDS = ['wrong-keyboard', 'number-arrows', 'phone-not-formatted', 'password-no-eye', 'password-shown'];
let phones = { tried: 0, why: USE ? 'no empty phone field was found' : 'needs the owner\'s yes (--use)' };
const phonesDone = new Set(), dialogsDone = new Set();
async function phonePass(url, width) {
  if (!USE) return;
  const ruled = heldBy(limits, 'type a phone number');
  if (ruled) { phones.why = `held: ${ruled.action}`; return; }
  const list = await page.evaluate(never => [...document.querySelectorAll('[data-srphone]')].filter(el => !el.value && el.getBoundingClientRect().height > 0 && !(el.closest('form') && el.closest('form').querySelector('[type=password], [autocomplete^=cc-]')) && !(never && el.closest(never)))
    .map((el, i) => { el.dataset.srphone = `p${i}`; if (!el.dataset.srh) el.dataset.srh = `phone${i}`; return { i, mark: el.dataset.srh, name: (el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText) || el.getAttribute('placeholder') || 'Phone').replace(/\s+/g, ' ').trim().slice(0, 40), sig: `${el.name}|${el.className}` }; }), '').catch(() => []);
  for (const f of list) {
    if (phones.tried >= 4 || phonesDone.has(f.sig + f.name) || neverTouch(f.name)) continue;
    phonesDone.add(f.sig + f.name);
    const el = page.locator(`[data-srphone="p${f.i}"]`).first(), typed = '2025550142', sent = [];
    const watch = r => { if (r.method() !== 'GET' && r.method() !== 'OPTIONS') sent.push(r.method()); };
    page.on('request', watch);
    try {
      await el.click({ timeout: 2500 }); await page.keyboard.type(typed, { delay: 25 }); await page.waitForTimeout(120);
      const during = await el.inputValue(); await el.blur(); await page.waitForTimeout(150);
      const after = await el.inputValue();
      phones.tried++;
      if (after === typed && during === typed) await record({ kind: 'phone-not-formatted', what: `"${f.name}" leaves a phone number as you type it: ${typed}, not (202) 555-0142`, sig: f.sig, mark: f.mark, detail: { typed, shows: after } }, url, width);
    } catch {} finally {
      await el.fill('', { timeout: 2500 }).catch(() => {});
      const back = await el.inputValue({ timeout: 1000 }).then(v => !v.replace(/^\+\d{0,3}\s?$/, '')).catch(() => false);
      await page.waitForTimeout(150); page.off('request', watch);
      if (!back || sent.length) (phones.left_behind = phones.left_behind || []).push(`${local(url)}: "${f.name}" ${back ? 'is empty again, but the app sent something while it was typed in: check it' : 'may still hold the made-up number 202-555-0142'}`);
    }
  }
}
async function dialogFields(url, width) {
  const openers = explored.filter(r => r.page === local(url) && r.width === width && /^opened (dialog|alertdialog)/.test(r.result || '') && !dialogsDone.has(r.control)).slice(0, 4);
  for (const o of openers) {
    dialogsDone.add(o.control);
    const name = o.control.replace(/["\\]/g, '');
    const btn = page.locator('button, [role=button], [aria-haspopup]', { hasText: o.icon_only ? undefined : o.control }).or(page.locator(`[aria-label="${name}"]`)).first();
    if (!await btn.click({ timeout: 2500 }).then(() => true).catch(() => false)) continue;
    await settle(page, { timeout: 3000, step: 200 });
    const res = await page.evaluate(craft({})).catch(() => null);
    for (const f of res ? res.findings.filter(f => FIELD_KINDS.includes(f.kind)) : []) await record({ ...f, what: `${f.what} (in "${o.control}")` }, url, width);
    await phonePass(url, width);
    await open(url);
  }
}

// One test message, only with the owner's yes (--use) and never over the cost limit.
let chat = { tried: false, why: USE ? 'no message box was found' : 'needs the owner\'s yes to test messages (--use)' };
async function chatPass() {
  if (!USE) return;
  const ruled = heldBy(limits, 'send a test message');
  if (ruled) { chat.why = `held: ${ruled.action}`; return; }
  for (const url of urls) {
    await open(url);
    const box = page.locator('textarea:visible, [contenteditable="true"]:visible, input[placeholder*="message" i]:visible').last();
    if (!await box.count().catch(() => 0)) continue;
    const isChat = await box.evaluate(el => /message|chat|ask|reply|write/i.test([el.getAttribute('placeholder'), el.getAttribute('aria-label'), el.getAttribute('data-placeholder')].join(' '))).catch(() => false);
    if (!isChat) continue;
    await box.click(); await page.keyboard.type('ShipRight test message');
    const cost = costCheck(await page.evaluate(COST_TEXT_AT_CURSOR).catch(() => ({ own: '', boxes: [] })), 'send a message', spendLimit(limits));
    if (!cost.ok) { chat.why = `held: ${cost.why}`; return; }
    const watch = page.evaluate(() => new Promise(done => {
      const start = performance.now(); let first = null, moved = false;
      const step = () => {
        const el = [...document.querySelectorAll('body *')].reverse().find(e => e.children.length === 0 && !e.closest('textarea, [contenteditable=true], form') && (e.textContent || '').includes('ShipRight test message'));
        if (el && !first) first = performance.now();
        if (el && document.getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.target && (a.effect.target.contains(el) || el.contains(a.effect.target)))) moved = true;
        if (moved || (first && performance.now() - first > 300) || performance.now() - start > 5000) done({ shown: !!first, moved }); else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    })).catch(() => null);
    await page.keyboard.press('Enter');
    const seen = await watch;
    chat = { tried: true, page: local(url), ...seen, left_behind: 'one test message: "ShipRight test message"' };
    if (seen && seen.shown && !seen.moved) await record({ kind: 'message-jumps', what: 'A sent message appears in its place at once, instead of moving there from the message box' }, url, widths[0]);
    return;
  }
}

try {
  for (const width of widths) {
    await page.setViewportSize(viewportFor(width));
    const desktop = width >= 1000;
    for (const url of urls) {
      let loads = 0;
      const count = r => { if (isData(r)) loads++; };
      page.on('request', count); await open(url); page.off('request', count);
      const res = await page.evaluate(craft({})).catch(e => { console.error(`behave: ${local(url)}: ${String(e.message || e).split('\n')[0]}`); return null; });
      if (!res) continue;
      for (const f of res.findings) await record(f, url, width);
      if (res.frame) frames.push({ url, width, ...res.frame });
      const normal = await page.evaluate(SHOWS).catch(() => null);
      if (!QUICK) {
        const other = desktop ? 1920 : 320;
        await page.setViewportSize(viewportFor(other)); await page.waitForTimeout(250);
        const q = await page.evaluate(craft({ quick: true })).catch(() => null);
        for (const f of q ? q.findings : []) await record(f, url, other);
        await page.setViewportSize(viewportFor(width)); await page.waitForTimeout(150);
      }
      const bar = await page.evaluate(COVERED).catch(() => null);
      if (bar && bar.hit) await record({ kind: 'bar-covers-last', what: `At the end of the page "${bar.hit.covers}" stays ${bar.hit.by}px under the fixed bar "${bar.hit.name}" and cannot be scrolled free`, mark: 'bar', detail: bar.hit }, url, width);
      await page.evaluate(() => scrollTo(0, 0)).catch(() => {});
      if (width !== widths[0]) continue;
      if (desktop) await scrollbarPass(url, width);
      await pressPass(url, width);
      await moverPass(url, width);
      if (await page.locator('input:visible').count().catch(() => 0) && USE) { await open(url); await page.evaluate(craft({})).catch(() => null); await phonePass(url, width); }
      await dialogFields(url, width);
      const st = QUICK || !normal ? { page: local(url), loading: 'not tried', error: 'not tried' } : await statePass(url, width, normal, loads);
      const n = res.facts.items;
      states.push({ ...st, empty: res.facts.empty ? 'seen' : 'not seen', one_item: n === 1 ? 'seen' : 'not seen', many_items: n !== null && n >= 8 ? 'seen' : 'not seen', long_text: res.facts.long_text ? 'seen' : 'not seen' });
    }
  }
  await page.setViewportSize(viewportFor(widths[0]));
  if (!QUICK) await busyPass();
  await chatPass();
} finally { await ctx.close(); site.stop(); }

// No change while pressed: only when it is the app's habit, not one button.
if (flat.length && flat.length >= Math.max(2, pressable * 0.5)) for (const f of flat) found.push({ kind: 'no-press-state', group: null, what: `"${f.k.name}" does not change while it is pressed`, sig: f.k.key, page: f.url, width: f.width, detail: {} });

// All screens with the same frame: the title and the first block start at the same place.
const usual = xs => xs.map(x => [x, xs.filter(y => Math.abs(x - y) <= 2).length]).sort((a, b) => b[1] - a[1])[0];
for (const width of widths) {
  const byFrame = new Map();
  for (const f of frames.filter(f => f.width === width && !f.detail)) (byFrame.get(f.parts) || byFrame.set(f.parts, []).get(f.parts)).push(f);
  for (const all of byFrame.values()) {
    // A landing page with a big headline, or a title far down, is another kind of page: not compared.
    const size = usual(all.map(f => f.title_size))[0], list = all.filter(f => Math.abs(f.title_size - size) <= size * 0.25 && f.title_y < 400);
    if (list.length < 2 || !list[0].parts) continue;
    const odd = new Map();
    for (const [prop, says] of [['title_x', 'the title starts at'], ['title_y', 'the title sits at a height of'], ['left', 'the content starts at'], ['wide', 'the content is']]) {
      const have = list.filter(f => f[prop] !== null); if (have.length < 2) continue;
      const [mode, n] = usual(have.map(f => f[prop]));
      for (const f of have) if (Math.abs(f[prop] - mode) > 2) (odd.get(f.url) || odd.set(f.url, { f, says: [] }).get(f.url)).says.push(`${says} ${Math.round(f[prop])}px${prop === 'wide' ? ' wide' : ''} here and ${Math.round(mode)}px on ${n} other${n === 1 ? '' : 's'}`);
    }
    for (const { f, says } of odd.values()) found.push({ kind: 'content-jump', group: null, what: `Going to "${f.title}" the page jumps: ${says.slice(0, 2).join(', and ')}`, sig: 'frame', page: f.url, width, detail: { all: says } });
  }
}
// A scrollbar on the long pages and none on the short ones moves everything centered by half its width.
const long = pushes.filter(p => p.scrolls && p.bar > 0 && !p.kept), short = pushes.filter(p => !p.scrolls && p.bar === 0);
if (long.length && short.length) {
  const moved = Math.max(...long.map(a => Math.max(...short.map(b => Math.abs(a.left - b.left)))));
  // Only the shift the bar itself makes (7 to 16px for a 15px bar), not a page that is laid out differently.
  const pair = long.flatMap(a => short.map(b => [a, b])).find(([a, b]) => { const d = b.left - a.left; return d > 5 && d < 17; });
  if (pair) found.push({ kind: 'scrollbar-push', group: null, what: `With a scrollbar that takes room (Windows, or a Mac with a mouse), the content sits ${Math.round(pair[1].left - pair[0].left)}px further left on long pages than on short ones`, sig: 'page', page: pair[0].url, width: widths[0], detail: { long: local(pair[0].url), short: local(pair[1].url), moved: Math.round(moved) } });
}

// One lead per problem: how many places, how many components, one crop, the list of screens.
const groups = new Map();
for (const f of found) { const key = `${f.kind}|${f.group || ''}`; (groups.get(key) || groups.set(key, []).get(key)).push(f); }
const order = Object.keys(NAME);
const leads = [...groups.entries()].map(([key, list]) => {
  const places = new Set(list.map(f => `${f.page}|${f.mark || f.what}`)).size, components = new Set(list.map(f => f.sig)).size, shot = shotOf.get(key) || null;
  const first = (shot && list.find(f => f.page === shot.url && f.width === shot.width)) || list[0];
  const ws = [...new Set(list.map(f => f.width))].sort((a, b) => b - a);
  const only = ws.length === 1 && widths.length > 1 && ws[0] !== widths[0] ? ` (at ${ws[0]} wide)` : '';
  return { kind: first.kind, what: (places === 1 ? first.what : `${NAME[first.kind]}: ${places} places, ${components} component${components === 1 ? '' : 's'}. For example: ${first.what}`) + only, detail: { ...first.detail, places, components, all: [...new Set(list.map(f => f.what))].slice(0, 12) }, pages: [...new Set(list.map(f => local(f.page)))], widths: ws, shots: shot ? [shot.shot] : first.detail.shot ? [first.detail.shot] : [], shot: shot ? shot.shot : first.detail.shot || null, ...(shot ? { box: shot.box, box_width: shot.width } : {}) };
}).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
leads.forEach((l, i) => { l.id = `H${String(i + 1).padStart(2, '0')}`; });
writeFileSync(join(outDir, 'behave.json'), JSON.stringify({ target, widths: QUICK ? widths : [...widths, 1920, 320], signed_in_with: ctx.mode !== 'none' ? ctx.label : null, leads, states, chat, phones, frames: frames.map(f => ({ ...f, url: local(f.url) })), dialogs_closed: dialogList(local), not_followed: notFollowedList(local) }, null, 2) + '\n');
const cell = t => String(t).replace(/\|/g, '/');
const md = ['# Craft and behavior', '', `${urls.length} screen(s) at ${widths.join(' and ')} wide${QUICK ? '' : ', with a quick look at 1920 and 320'}, ${leads.length} lead(s). The rule behind each check: \`references/checks.md\`.`, '',
  '| Lead | Check | What it found | Widths | Screens | Picture |', '| --- | --- | --- | --- | --- | --- |',
  ...(leads.length ? leads.map(l => `| ${l.id} | ${l.kind} | ${cell(l.what)} | ${l.widths.join(', ')} | ${l.pages.join(', ')} | ${l.shot || 'none'} |`) : ['| none | | | | | |']),
  '', '## States seen', '', '| Screen | Loading | Error | Empty | One item | Many items | Long text |', '| --- | --- | --- | --- | --- | --- | --- |',
  ...states.map(s => `| ${s.page} | ${s.loading} | ${s.error} | ${s.empty} | ${s.one_item} | ${s.many_items} | ${s.long_text} |`),
  '', chat.tried ? `Test message sent on ${chat.page}. **Say so in Left behind.**` : `Chat not tried: ${chat.why}.`,
  '', phones.tried ? `A made-up phone number was typed into ${phones.tried} empty field(s) and taken out again.${phones.left_behind ? ` **Say so in Left behind:** ${phones.left_behind.join('; ')}` : ''}` : `Typing a phone number not tried: ${phones.why}.`];
writeFileSync(join(outDir, 'behave.md'), md.join('\n') + '\n');
console.log(`behave: ${urls.length} screen(s), ${leads.length} lead(s) · ${outDir}`);

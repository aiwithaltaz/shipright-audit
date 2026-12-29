// Shared helpers for the audit scripts: find Playwright, start a browser, and wait for a page to settle.
//
// Playwright is looked for next to these scripts, in the current folder, and in the ShipRight tools
// folder (~/.shipright/tools), which setup.mjs fills. It is never installed into the app.
//
// Browsers, in order: SHIPRIGHT_BROWSER if set, Playwright's Chromium, the installed Microsoft Edge,
// the installed Google Chrome, then Playwright's WebKit (Safari's engine). It says which one it used
// when it had to fall back. SHIPRIGHT_BROWSER: chromium | msedge | chrome | webkit
import { watchShots } from './privacy.mjs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve, extname, sep, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

export const TOOLS_DIR = join(homedir(), '.shipright', 'tools');
export const PROFILES_DIR = join(homedir(), '.shipright', 'profiles');
let pw = null;

export function loadPlaywright(name = 'audit') {
  if (pw) return pw;
  const here = createRequire(import.meta.url);
  const places = [
    () => here('playwright'),
    () => here('playwright-core'),
    () => createRequire(join(process.cwd(), 'package.json'))('playwright'),
    () => createRequire(join(TOOLS_DIR, 'package.json'))('playwright'),
    () => here('/opt/node22/lib/node_modules/playwright'),
  ];
  for (const p of places) { try { pw = p(); return pw; } catch {} }
  console.error(`${name}: Playwright not found. Run: node "${join(dirname(fileURLToPath(import.meta.url)), 'setup.mjs')}" (installs it in ${TOOLS_DIR}, never in your app)`);
  process.exit(2);
}

const LABEL = { chromium: "Playwright's Chromium", msedge: 'Microsoft Edge', chrome: 'Google Chrome', webkit: "Playwright's WebKit" };

export async function launch(chromium, options = {}, name = 'audit') {
  const wanted = (process.env.SHIPRIGHT_BROWSER || '').trim().toLowerCase();
  const order = [...new Set([wanted, 'chromium', 'msedge', 'chrome', 'webkit'].filter(c => LABEL[c]))];
  const errors = [];
  for (const channel of order) {
    try {
      let browser;
      if (channel === 'webkit') {
        const webkit = (pw || loadPlaywright(name)).webkit;
        const { args, ...rest } = options; // Chromium flags mean nothing to WebKit
        browser = await webkit.launch(rest);
      } else {
        browser = await chromium.launch(channel === 'chromium' ? options : { ...options, channel });
      }
      if (channel !== order[0] || wanted) console.error(`${name}: using ${LABEL[channel]}${errors.length ? ` (could not start: ${errors.map(e => e.split(':')[0]).join(', ')})` : ''}`);
      return browser;
    } catch (e) {
      errors.push(`${LABEL[channel]}: ${String(e.message || e).split('\n')[0].slice(0, 160)}`);
    }
  }
  console.error(`${name}: no browser would start. Tried:\n${errors.map(e => '  - ' + e).join('\n')}\nInstall Microsoft Edge or Google Chrome, or run: npx playwright install chromium`);
  process.exit(2);
}

const viewOf = new WeakMap(); // page -> { real, at, clicks }: the view without an address it is on
// Wait until the page stops changing: network quiet, no visible spinner or skeleton, and the
// visible text and numbers the same on two reads in a row. Pages that show "0" or "Nothing here"
// for a second before their data arrives would otherwise be measured in that false state.
// Returns true when settled, false when it gave up (the caller should say the page may be mid-load).
export async function settle(page, { timeout = 10000, step = 300 } = {}) {
  const start = Date.now();
  if (viewOf.get(page)) step = Math.min(step, 250); // the page had settled once before the view was clicked
  try { await page.waitForLoadState('networkidle', { timeout: Math.min(4000, timeout) }); } catch {}
  let last = null, same = 0;
  while (Date.now() - start < timeout) {
    const snap = await page.evaluate(() => {
      const shown = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
      const busy = [...document.querySelectorAll('[aria-busy="true"], [role="progressbar"], [class*="spinner" i], [class*="skeleton" i], [class*="shimmer" i], [data-loading="true"]')].some(shown);
      const text = (document.body?.innerText || '').replace(/\s+/g, ' ');
      return { busy, key: text.length + '|' + (text.match(/\d+/g) || []).join(',').slice(0, 3000) };
    }).catch(() => null);
    if (snap && !snap.busy && snap.key === last) { if (++same >= 2) return true; }
    else same = 0;
    last = snap?.key ?? null;
    await page.waitForTimeout(step);
  }
  return false;
}

// ---- A dialog that covers the page when it loads ("What's new", a tour, a notice) ----------------
// It hides the screen from every check, so it has to go. But how it is closed matters: pressing OK or
// "Got it" often tells the app the owner has seen it, and then it never shows again on their account.
// So the order is: Escape first, then the close (X) button, and a button named OK, Got it or Dismiss
// only when neither worked. Nothing else is ever pressed: not Accept, not Agree, not Continue.
// A dialog that asks for a password is the sign-in, not a notice: it is left alone. A dialog about
// cookies, consent, privacy or terms is never answered with its own button: pressing OK there would
// agree to something on the owner's behalf. Escape and the close (X) button are still tried.
// Every dialog closed is kept in dialogsClosed, with how, so the audit can say so in Left behind.
export const dialogsClosed = [];
export async function uncover(page, name = 'audit') {
  const find = () => page.evaluate(() => {
    const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 40 && r.height > 40 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
    const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    document.querySelectorAll('[data-srdialog], [data-srdialog-x], [data-srdialog-ok]').forEach(el => { delete el.dataset.srdialog; delete el.dataset.srdialogX; delete el.dataset.srdialogOk; });
    const d = [...document.querySelectorAll('[role=dialog], [role=alertdialog], [aria-modal=true], dialog[open]')].filter(vis).pop();
    if (!d || d.querySelector('input[type=password]')) return null;
    d.dataset.srdialog = '1';
    const by = (d.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)).filter(Boolean).map(text).join(' ');
    const head = d.querySelector('h1, h2, h3, [role=heading]');
    // The close (X) button: named close, or showing only an X.
    const close = [...d.querySelectorAll('button, [role=button], a')].find(b => vis2(b) && (/^(close|close dialog|close modal)$/i.test((b.getAttribute('aria-label') || b.getAttribute('title') || '').trim()) || /^[x\u00d7\u2715\u2716\u2573]$/i.test(text(b)) || (!text(b) && /close|dismiss-icon|x-mark|xmark/i.test((typeof b.className === 'string' ? b.className : '') + ' ' + ((b.querySelector('svg, use, i') || { getAttribute: () => '' }).getAttribute('class') || '')))));
    function vis2(el) { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    if (close) close.dataset.srdialogX = '1';
    const consent = /cookie|consent|privacy|gdpr|tracking|terms of|\bterms\b|agree/i.test(text(d));
    const last = consent ? null : [...d.querySelectorAll('button, [role=button]')].find(b => vis2(b) && /^(ok|okay|got it|dismiss)[.!]?$/i.test(text(b)));
    if (last) last.dataset.srdialogOk = '1';
    return { title: (d.getAttribute('aria-label') || by || (head && text(head)) || text(d)).slice(0, 60), x: !!close, ok: last ? text(last) : null, consent };
  }).catch(() => null);
  const d = await find();
  if (!d) return null;
  const entry = { page: page.url(), dialog: d.title, how: null };
  const gone = async () => { await page.waitForTimeout(350); const now = await find(); return !now || now.title !== d.title; };
  await page.keyboard.press('Escape').catch(() => {});
  if (await gone()) entry.how = 'Escape';
  else if (d.x && await page.click('[data-srdialog-x="1"]', { timeout: 2000 }).then(() => true).catch(() => false) && await gone()) entry.how = 'the close (X) button';
  else if (d.ok && await page.click('[data-srdialog-ok="1"]', { timeout: 2000 }).then(() => true).catch(() => false) && await gone()) entry.how = `the "${d.ok}" button`;
  dialogsClosed.push(entry);
  if (entry.how) console.error(`${name}: closed the "${d.title}" dialog that covered ${new URL(entry.page).pathname} with ${entry.how}. Say so in Left behind.`);
  else console.error(`${name}: the "${d.title}" dialog covers ${new URL(entry.page).pathname} and did not close with Escape or a close (X) button${d.consent ? '. It asks for consent, so its own buttons were not pressed' : ', and it has no OK, Got it or Dismiss button'}. It was left open: the checks on this page may describe the dialog.`);
  return entry;
}
// For a script's JSON, and the lines for its report.
export const dialogList = (local = u => u) => dialogsClosed.map(d => ({ ...d, page: local(d.page) }));
export function dialogNote(local = u => u) {
  const list = dialogList(local);
  if (!list.length) return [];
  const pressed = list.filter(d => /button"?$/.test(d.how || '') && !/close \(X\)/.test(d.how));
  return ['', '## Dialogs that covered a page', '',
    'Closed in this order: Escape, then the close (X) button, then OK, Got it or Dismiss only when neither worked. **Name each one in Left behind, with how it was closed.**'
    + (pressed.length ? ' A dialog closed with its own button may not show again on the owner\'s account: tell the owner.' : ''), '',
    '| Page | Dialog | Closed with |', '| --- | --- | --- |',
    ...list.map(d => `| ${d.page} | ${d.dialog.replace(/\|/g, '/')} | ${d.how || 'not closed: left open'} |`)];
}

// Where the pointer rests between actions: the bottom-right corner of the viewport. Not the top-left
// corner (0, 0): a left rail or sidebar sits there, and a rail that opens on hover would stay open, so
// its icons would be read with their words and never checked for a tooltip. On Linux the pointer also
// starts at (0, 0), so it is parked before the controls of a page are listed, not only after a hover.
export async function parkMouse(page) {
  const size = page.viewportSize() || await page.evaluate(() => ({ width: innerWidth, height: innerHeight })).catch(() => null) || { width: 1280, height: 800 };
  await page.mouse.move(Math.max(0, size.width - 1), Math.max(0, size.height - 1)).catch(() => {});
}

// ---- Views without an address (new in 0.15) -------------------------------------------------------
// Many apps switch their main content without changing the address: a tab, or a button in the side
// menu. Such a view is a screen too. It gets an address of its own that only these scripts know: the
// real address, "::", and the labels to click, as in https://app.com/#::Settings~Team+members.
// Every page of every context understands it (withViews): goto and reload load the real address and
// click the labels, and url() gives it back for as long as the app stays on that view. So a script that
// opens a list of addresses reaches the views too, with no change of its own.
const labelOf = t => String(t || '').replace(/\s+/g, ' ').trim();
// "Inbox (12)" and "Inbox (13)" are the same item.
export const viewKey = t => labelOf(t).replace(/[(\[]?\d[\d.,+]*[)\]]?/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase() || labelOf(t).toLowerCase();
export function viewUrl(url, clicks = []) {
  const { real } = splitView(url);
  if (!clicks.length) return real;
  const tail = clicks.map(c => encodeURIComponent(labelOf(c)).replace(/%20/g, '+').replace(/~/g, '%7E')).join('~');
  return `${real}${real.includes('#') ? '' : '#'}::${tail}`;
}
export function splitView(url) {
  const u = String(url), h = u.indexOf('#'), at = h < 0 ? -1 : u.indexOf('::', h);
  if (at < 0) return { real: u, clicks: [] };
  return { real: u.slice(0, at).replace(/#$/, ''), clicks: u.slice(at + 2).split('~').map(c => { try { return decodeURIComponent(c.replace(/\+/g, ' ')); } catch { return c; } }).filter(Boolean) };
}
// Runs in the page: the items that can switch a view, in groups. A group is a tab list, or 2 or more
// items side by side in the navigation that are not links to an address of their own, or a row of
// buttons with one of them marked as the current one. Marks each item with data-srview.
export const VIEW_ITEMS = () => {
  const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const clean = t => String(t || '').replace(/\s+/g, ' ').trim();
  const name = el => { const t = clean(el.innerText); return (/[\p{L}\p{N}]/u.test(t) ? t : clean(el.getAttribute('aria-label') || el.getAttribute('title'))).slice(0, 60); };
  const bare = el => { const h = el.getAttribute('href'); return h === null || /^(#|javascript:.*|)$/i.test(h.trim()) || (/^#[^/!]/.test(h.trim())); };
  const on = el => el.getAttribute('aria-selected') === 'true' || (el.hasAttribute('aria-current') && el.getAttribute('aria-current') !== 'false') || el.dataset.state === 'active' || /(^|[\s_-])(active|selected|current|is-active|is-selected)(?=$|[\s_-])/i.test(typeof el.className === 'string' ? el.className : '');
  document.querySelectorAll('[data-srview]').forEach(el => { delete el.dataset.srview; });
  const NAV = 'nav, [role=navigation], aside, header, [class*=sidebar i], [class*=sidenav i], [class*=navbar i], [class*=tabbar i], [class*=tab-bar i], [class*=bottom-nav i]';
  const LAYER = '[role=dialog], [role=alertdialog], [aria-modal=true], dialog, [role=menu], [role=listbox], [role=toolbar], form';
  const items = [...document.querySelectorAll('[role=tab], button, [role=button], a, [role=link], nav li, aside li')].filter(el => vis(el) && !el.closest(LAYER)
    && !(el.tagName === 'LI' && (el.querySelector('a, button, [role=button], [role=tab], [role=link]') || getComputedStyle(el).cursor !== 'pointer')) && (el.getAttribute('role') === 'tab' || bare(el)) && name(el)
    && !(el.hasAttribute('aria-haspopup') && el.getAttribute('aria-haspopup') !== 'false') && !el.matches('[role=switch], [aria-pressed], [type=submit][form], [disabled], [aria-disabled=true]'));
  const groups = new Map();
  for (const el of items) {
    // The box the items share: the tab list, or the nearest box that holds 2 or more of them.
    let box = el.closest('[role=tablist]');
    if (!box) for (let p = el.parentElement, d = 0; p && p !== document.body && d < 4; p = p.parentElement, d++) if (items.some(x => x !== el && p.contains(x))) { box = p; break; }
    if (!box) continue;
    if (!groups.has(box)) groups.set(box, []);
    groups.get(box).push(el);
  }
  const out = []; let n = 0;
  for (const [box, els] of groups) {
    if (els.length < 2) continue;
    const tabs = els.every(e => e.getAttribute('role') === 'tab') || box.matches('[role=tablist]');
    const nav = !!box.closest(NAV) || box.matches(NAV);
    if (!tabs && !nav && els.filter(on).length !== 1) continue;
    out.push({ kind: tabs ? 'tabs' : nav ? 'navigation' : 'buttons', items: els.map(el => { el.dataset.srview = String(++n); return { mark: String(n), label: name(el), on: on(el), opens: el.hasAttribute('aria-expanded') }; }) });
  }
  return out;
};
export async function clickView(page, label, path = [label]) {
  const find = async () => (await page.evaluate(VIEW_ITEMS).catch(() => [])).flatMap(g => g.items).find(i => viewKey(i.label) === viewKey(label));
  const size = page.viewportSize(), narrow = !!size && size.width < 1000;
  let hit = await find();
  for (let i = 0; !hit && i < (narrow ? 1 : 12); i++) { await page.waitForTimeout(200); hit = await find(); }
  // On a phone the item may sit in a closed menu. The view is reached at desktop width, then the width is put back.
  let widened = false;
  if (!hit && narrow) { await page.setViewportSize({ width: 1280, height: 800 }); widened = true; for (let i = 0; !hit && i < 12; i++) { await page.waitForTimeout(200); hit = await find(); } }
  try {
    if (!hit) throw new Error(`view "${path.join(' > ')}": no visible item named "${label}"`);
    await page.click(`[data-srview="${hit.mark}"]`, { timeout: 4000 }).catch(e => { throw new Error(`view "${path.join(' > ')}": could not click "${label}" (${String(e.message || e).split('\n')[0].slice(0, 100)})`); });
  } finally {
    await page.evaluate(() => document.querySelectorAll('[data-srview]').forEach(el => { delete el.dataset.srview; })).catch(() => {});
    if (widened) await page.setViewportSize(size);
  }
  await parkMouse(page);
}
const sameDoc = (a, b) => a.split('#')[0] === b.split('#')[0];
const noHash = u => u.replace(/#$/, '');
export function withViews(page) {
  if (viewOf.has(page)) return;
  viewOf.set(page, null);
  watchShots(page);
  const go = page.goto.bind(page), again = page.reload.bind(page), where = page.url.bind(page);
  const enter = async (real, clicks) => {
    for (const [i, c] of clicks.entries()) { if (i) await settle(page, { timeout: 6000, step: 150 }); await clickView(page, c, clicks); }
    if (clicks.length) { await page.waitForTimeout(150); viewOf.set(page, { real, at: noHash(where()), clicks }); }
  };
  page.goto = async (url, options) => {
    const { real, clicks } = splitView(url);
    const was = viewOf.get(page), from = where();
    viewOf.set(page, null);
    let answer = await go(real, options);
    // An address that differs only after the "#" loads nothing: without a reload the old view would stay.
    if ((clicks.length || was) && sameDoc(from, real) && real.includes('#')) answer = await again(options);
    if (clicks.length) { await settle(page, { timeout: 6000, step: 150 }); await enter(real, clicks); }
    return answer;
  };
  page.reload = async options => {
    const was = viewOf.get(page);
    viewOf.set(page, null);
    const answer = await again(options);
    if (was) { await settle(page, { timeout: 6000, step: 150 }); await enter(was.real, was.clicks); }
    return answer;
  };
  page.url = () => { const v = viewOf.get(page), now = where(); return v && noHash(now) === v.at ? viewUrl(v.real, v.clicks) : now; };
  // The app went somewhere else, and may come back to its first view.
  page.on('framenavigated', f => { const v = viewOf.get(page); if (v && f === page.mainFrame() && noHash(where()) !== v.at) viewOf.set(page, null); });
}
const viewsOn = context => { context.on('page', withViews); context.pages().forEach(withViews); };
export { viewsOn };

// One spelling per page, so "https://app.com" and "https://app.com/" are not audited twice.
export function normUrl(u) {
  try { const x = new URL(u); if (x.pathname.length > 1) x.pathname = x.pathname.replace(/\/+$/, ''); return x.href.replace(/#$/, ''); } catch { return u; }
}

// Words on buttons a guest in a live app must not click without the owner's yes.
// Also words that change data with one click: likes, pins, stars, feedback, regenerate, share.
export const DANGER = /delete|remove|publish|\bpost\b|post now|send|\bpay|sign ?out|log ?out|archive|connect|generate|schedule|invite|save|submit|approve|purchase|\bbuy\b|upgrade|cancel (plan|subscription)|regenerate|retry|resend|\blike\b|dislike|thumb|feedback|\bvote|\bpin\b|unpin|\bstar\b|favou?rite|follow|subscribe|\bshare\b|duplicate|rename|\bfork\b|branch|record|dismiss|accept|decline/i;

// Buttons that carry work forward (new in 0.10). On a live app a read-only walk clicks links, tabs and
// openers. A button with one of these names may post to the server, so it is held with the reason
// "could change data" and runs only in a step the owner said yes to.
// Visitor counters and error reporters: what they send is not the app doing something.
export const COUNTERS = /google-analytics|googletagmanager|doubleclick|cloudflareinsights|\/cdn-cgi\/|_vercel\/(insights|speed-insights)|posthog|segment\.(io|com)|mixpanel|amplitude|sentry|hotjar|clarity\.ms|plausible|usefathom|umami|datadoghq|logrocket|fullstory|facebook\.com\/tr/i;
// Buttons that end with a person on the other side: a booking, an order, a request.
export const REACHES = /\b(book|request|reserve|order|enquire|enquiry|inquire|inquiry|contact|get in touch|send (a |the |my )?(message|request|booking|order))\b/i;
// Two kinds of button that only show something, whatever word is in them (new in 0.16): the arrows of a
// calendar or a gallery ("Next month"), and a question in a list of questions ("When do I pay?").
export const PAGER = /^(next|previous|prev)\s+(month|week|day|year|slide|photo|image|picture)s?$/i;
export const QUESTION = /^(how|what|when|where|which|who|why|can|could|do|does|is|are|will|should|may)\b.{3,}\?$/i;
export const CHANGES = /^(continue|next|proceed|submit|save|confirm|create|generate|apply)\b/i;
// What a click target is, read in the page: a real link, an opener (a menu, a tab, a disclosure), or a
// button, and whether it submits a form that posts.
export const CLICK_KIND = el => {
  const c = el.closest('a[href], button, [role=button], [role=link], [role=tab], [role=menuitem], input[type=submit], input[type=button], summary') || el;
  const href = c.matches('a[href]') ? (c.getAttribute('href') || '').trim() : null;
  const link = c.getAttribute('role') !== 'button' && ((href !== null && !/^(#|javascript:|)$/i.test(href)) || c.matches('[role=link]'));
  const opener = c.matches('summary, [role=tab], [aria-haspopup]:not([aria-haspopup=false]), [aria-expanded]');
  const button = c.matches('button, [role=button], input[type=submit], input[type=button]') || (href !== null && !link);
  const form = c.closest('form');
  const posts = !!form && (c.type === 'submit' || (c.tagName === 'BUTTON' && !c.getAttribute('type'))) && (form.getAttribute('method') || 'get').toLowerCase() === 'post';
  return { name: (c.innerText || c.value || c.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 60), link, opener, button, posts };
};

// A page on this machine: a local file, or a server on localhost, 127.0.0.1 or [::1] (new in 0.11.1).
// Only there may the crawl press a demo sign-in button. A live site's sign-in goes through login.mjs.
export function localUrl(u) {
  try {
    const x = new URL(u);
    if (x.protocol === 'file:') return true;
    const host = x.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    return host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1' || host === '::1';
  } catch { return false; }
}

// ---- What no audit touches, with or without the owner's yes (new in 0.10) ------------------------
// A yes to "use the app like a real user" covers flipping switches and changing settings, then putting
// each one back. It never covers these. A setting is left alone when its own name, one of its options,
// the heading it sits under, or the page it is on matches one of them.
export const NEVER_TOUCH = [
  [/\b(delete|close|deactivate|remove|terminate|cancel)\b.{0,20}\b(account|profile|workspace|organi[sz]ation)\b|\bdanger zone\b/i, 'deleting or closing the account'],
  [/\b(payments?|billing|invoices?|plans?|subscriptions?|upgrade|downgrade|checkout|credit card|card number|pricing|purchase|top[ -]?up|refunds?|payouts?)\b/i, 'payment, billing or plan'],
  [/\b(api[ -]?keys?|access keys?|tokens?|secrets?|credentials?|passwords?|passcode|passphrase|2fa|two[- ]factor|mfa|recovery codes?|ssh keys?)\b/i, 'API keys, tokens, secrets or passwords'],
  [/\be-?mail address\b|^(primary |login |account |contact |your |my |new )?e-?mail$|\b(change|update|primary|login|account) e-?mail\b/i, 'the email address'],
  [/\b(connect|disconnect|reconnect|authori[sz]e|revoke|integrations?|webhooks?|connected (apps?|accounts?)|oauth)\b|\b(un)?link (an? |your |my |the )?(account|app|calendar|profile)\b/i, 'connecting or disconnecting an integration'],
  [/\b(shar(e|ed|ing)|public link|anyone with the link|public(ly)?|visibility)\b/i, 'sharing'],
  [/\b(roles?|permissions?|access level|admins?|owners?|members?|collaborators?|invit(e|es|ations?))\b/i, 'roles or permissions'],
  [/\b(export|download|delete|erase|wipe|purge|clear|reset)\b.{0,24}\b(data|history|everything|all|account|content|conversations?|chats?|files?|records?)\b|\bdata (export|deletion|retention)\b/i, 'exporting or deleting data'],
];
// What a name touches that no audit may ("payment, billing or plan"), or null.
export const neverTouch = text => { const hit = NEVER_TOUCH.find(([re]) => re.test(String(text || ''))); return hit ? hit[1] : null; };

// ---- What an action costs (new in 0.10) ---------------------------------------------------------
// Before any action that spends, the audit reads the cost the app shows, in credits or in money, and
// checks it against the owner's limit. Over the limit, or unclear (no cost shown, more than one cost,
// or a cost in a unit the owner gave no limit for): the action is held and the owner is asked.
// The limit is "spend" in use-limits.json ({ "usd": 1, "credits": 20 }). With none it is under $1 or
// 10 credits, as the first question to the owner says. A unit the owner did not name keeps that
// default: to forbid spending in it, write 0.
export const DEFAULT_SPEND = { usd: 1, credits: 10 };
export const spendLimit = limits => ({ ...DEFAULT_SPEND, ...((limits && limits.spend) || {}) });
// A held cost is a question for the owner, asked in the chat before the action is skipped. These are
// the words to ask with.
export const askCost = (target, why) => `Before I skip it: "${target}" spends, and ${String(why).replace("the owner's limit", 'your limit').replace('the owner gave no limit', 'you gave no limit')}. May I run it once? Reply yes or no.`;
// A setting or switch whose cost the owner already said yes to ("cost_ok" in use-limits.json).
export const costOk = (limits, name) => !!limits && (limits.cost_ok || []).some(n => String(name || '').toLowerCase().includes(n));
// Words on a button that spend money or credits, whether or not a cost is shown next to them.
export const SPENDS = /\b(generate|regenerate|render|upscale|buy|purchase|pay|checkout|place order|order now|subscribe|upgrade|top[ -]?up|donate|boost|promote|unlock|redeem)\b/i;
// Every cost in a text: [{ amount, unit, text }]. A balance ("120 credits left") is not a cost.
export function costsIn(text) {
  const t = String(text || '').replace(/\s+/g, ' ');
  const out = [];
  const num = x => Number(String(x).replace(/,/g, ''));
  const add = (m, amount, unit) => {
    const before = t.slice(Math.max(0, m.index - 28), m.index), after = t.slice(m.index + m[0].length, m.index + m[0].length + 16);
    if (/\b(balance|remaining|available|you have|left|of)\W*$/i.test(before) || /^\W*(left|remaining|available|in your)\b/i.test(after)) return;
    if (Number.isFinite(amount)) out.push({ amount, unit, text: m[0].trim() });
  };
  for (const m of t.matchAll(/(?:US)?\$\s?(\d[\d,]*(?:\.\d+)?)/g)) add(m, num(m[1]), 'usd');
  for (const m of t.matchAll(/(\d[\d,]*(?:\.\d+)?)\s?(?:usd|dollars?)\b/gi)) add(m, num(m[1]), 'usd');
  for (const m of t.matchAll(/(\d[\d,]*(?:\.\d+)?)\s?(?:¢|cents?\b)/gi)) add(m, num(m[1]) / 100, 'usd');
  for (const m of t.matchAll(/€\s?(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s?(?:€|eur\b|euros?\b)/gi)) add(m, num(m[1] ?? m[2]), 'eur');
  for (const m of t.matchAll(/£\s?(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s?(?:gbp\b|pounds?\b)/gi)) add(m, num(m[1] ?? m[2]), 'gbp');
  for (const m of t.matchAll(/(\d[\d,]*(?:\.\d+)?)\s?(credits?|tokens?|coins?|points?)\b/gi)) add(m, num(m[1]), m[2].toLowerCase().replace(/s$/, '') + 's');
  return out;
}
// Read in the page: the words on a control, and the words of the boxes around it from the smallest up
// (a card, a form, a dialog), where apps print what the action costs. The smallest box that names a
// cost is the one that counts, and the climb stops at a box that holds another spending button, so the
// price on the next card is not read as this button's. spends: the source of SPENDS.
export const COST_TEXT = (el, spends) => {
  const t = x => (x.innerText || x.value || x.textContent || '').replace(/\s+/g, ' ').trim();
  const c = el.closest('button, a, [role=button], input[type=submit], input[type=button]') || el;
  const own = [t(c), c.getAttribute('aria-label') || '', c.getAttribute('title') || ''].filter(Boolean).join(' · ').slice(0, 200);
  const boxes = [];
  const re = spends ? new RegExp(spends, 'i') : null;
  const others = box => [...box.querySelectorAll('button, [role=button], input[type=submit], input[type=button]')].filter(b => b !== c && !c.contains(b) && (!re || re.test(t(b)) || /\d/.test(t(b))));
  for (let box = c.parentElement, d = 0; box && box !== document.body && d < 5; box = box.parentElement, d++) { const s = t(box); if (s.length > 500 || others(box).length) break; boxes.push(s); }
  return { own, boxes };
};
// The same for a key press that sends (Enter): the buttons of the form the cursor is in, and its words.
export const COST_TEXT_AT_CURSOR = () => {
  const el = document.activeElement;
  if (!el || el === document.body) return { own: '', boxes: [] };
  const box = el.closest('form') || (el.parentElement && el.parentElement.parentElement) || el.parentElement;
  const own = box ? [...box.querySelectorAll('button, [role=button], input[type=submit]')].map(b => (b.innerText || b.value || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' · ').slice(0, 300) : '';
  const around = box ? (box.innerText || '').replace(/\s+/g, ' ').trim() : '';
  return { own, boxes: around && around.length <= 500 ? [around] : [] };
};
const money = n => (Number.isInteger(n) ? String(n) : n.toFixed(2));
const unitWord = (n, unit) => (unit === 'usd' ? `$${money(n)}` : unit === 'eur' ? `€${money(n)}` : unit === 'gbp' ? `£${money(n)}` : `${n} ${n === 1 ? unit.replace(/s$/, '') : unit}`);
// Decide one action. seen: { own, boxes } from COST_TEXT. name: the words the step uses for it.
// limit: { usd: 1, credits: 20 }. spent: what this audit has spent so far, by unit.
// Returns { spends: false } for an action that does not spend. Otherwise { spends: true, ok, shown,
// amount, unit, why }: ok false means hold it and ask the owner, and why says what to ask.
export function costCheck(seen, name, limit = DEFAULT_SPEND, spent = {}) {
  const mine = costsIn(seen.own), around = mine.length ? mine : ((seen.boxes || []).map(costsIn).find(c => c.length) || []);
  if (!SPENDS.test(name || '') && !SPENDS.test(seen.own || '') && !around.length) return { spends: false, ok: true };
  const costs = [...new Map(around.map(c => [`${c.amount} ${c.unit}`, c])).values()];
  if (!costs.length) return { spends: true, ok: false, shown: null, why: 'the app shows no cost for it' };
  const shown = costs.map(c => c.text).join(', ');
  if (costs.length > 1) return { spends: true, ok: false, shown, why: `the app shows more than one cost (${shown})` };
  const { amount, unit } = costs[0];
  const cap = (limit || DEFAULT_SPEND)[unit];
  if (typeof cap !== 'number') return { spends: true, ok: false, shown, amount, unit, why: `it costs ${unitWord(amount, unit)} and the owner gave no limit in ${unit === 'usd' ? 'dollars' : unit}` };
  const total = Math.round(((spent[unit] || 0) + amount) * 100) / 100;
  if (total > cap) return { spends: true, ok: false, over: true, shown, amount, unit, why: `it costs ${unitWord(amount, unit)}${spent[unit] ? ` (${unitWord(total, unit)} with what this audit already spent)` : ''}, over the owner's limit of ${unitWord(cap, unit)}` };
  return { spends: true, ok: true, shown, amount, unit };
}

// ---- The owner's limits on "use it like a real user" --------------------------------------------
// When the owner answers "yes, but ..." the audit writes <audit>/use-limits.json, in the owner's words:
//   { "answer": "yes with limits", "owner_words": "yes, but don't generate a video",
//     "allowed": ["flip switches and turn them back", "send up to 3 short test messages"],
//     "held": [{ "action": "generate a video", "match": ["generate", "render"] }],
//     "allow_controls": ["New project"],
//     "spend": { "usd": 1, "credits": 20 } }
// held: what is held back. A switch or an owner-approved step is held when its name matches one:
//   with "match", when the name holds any of those phrases, each with all its words ("send request" holds
//   "Send my request", not "Send". Before 0.15.2 one word was enough, so "sign and" held "Leash and tag"); without it, when the name holds every
//   meaningful word of the action ("generate a video" holds "Generate video", not "Video settings").
//   Who set it (new in 0.11.1): "held_by": "owner" (the owner's answer; the default) or "audit" (a hold
//   the audit adds itself, under one of its own rules: a safety rule, a cost rule, the never-touch
//   list), with "rule": the rule's words. { "action": "type the Pro passcode", "match": ["passcode"],
//   "held_by": "audit", "rule": "a passcode is typed at most once, and never when the owner said not to" }.
//   Reports say "held by the owner's limit" or "held by the audit's safety rules: <rule>", and only the
//   owner's holds make the header "yes with limits".
// allow_controls: buttons named create, add or new that the owner said may be clicked on a live app.
// spend: the most this audit may spend, by unit (usd, eur, gbp, credits, tokens, coins, points). Without
//   it the limit is under $1 or 10 credits. A cost in a unit with no limit is unclear. An action that is
//   over the limit or unclear is held, and the owner is asked in the chat before it is skipped.
// cost_ok: settings or switches that show a cost and that the owner said may be changed
//   (["HD previews"], or [{ "name": "HD previews", "owner_words": "yes, try it once" }]).
// The file is found from --limits <file>, then --audit <audit>, then the nearest one above --out.
const LIMIT_STOP = new Set('a an the any all to do dont don not no never but and or of in on for with my your our it its this that these those please anything nothing yes ok okay use using used touch make making create just only can may you i me we them at as be is are app test tests real user like up more than'.split(' '));
// A light stem, so "generating", "generated" and "generate" match, and "images" matches "image".
const stem = w => {
  if (w.length < 4) return w;
  const s = w.replace(/(ing|ed)$/, m => (w.length - m.length >= 4 ? '' : m)).replace(/s$/, '').replace(/e$/, '');
  return s.length >= 3 ? s : w;
};
const tokens = t => String(t || '').toLowerCase().replace(/[’']/g, '').split(/[^a-z0-9]+/).filter(Boolean);
export function useLimits(args, outDir = null, name = 'audit') {
  const flag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const places = [];
  if (flag('--limits')) places.push(resolve(flag('--limits')));
  if (flag('--audit')) places.push(join(resolve(flag('--audit')), 'use-limits.json'));
  // --out is <audit>/explore or <audit>/walks/<task>: look in it and up to 2 folders above, no further.
  for (let d = outDir ? resolve(outDir) : null, i = 0; d && i < 3; i++) { places.push(join(d, 'use-limits.json')); const up = dirname(d); if (up === d) break; d = up; }
  const file = places.find(p => existsSync(p));
  if (flag('--limits') && file !== places[0]) { console.error(`${name}: limits file ${flag('--limits')} not found.`); process.exit(2); }
  if (!file) return null;
  let raw;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { console.error(`${name}: ${file} is not valid JSON: ${e.message}. Fix it before using the app: it holds the owner's limits.`); process.exit(2); }
  const held = (Array.isArray(raw.held) ? raw.held : []).map(h => typeof h === 'string' ? { action: h } : h).filter(h => h && h.action)
    .map(h => ({ action: String(h.action), by: h.held_by === 'audit' ? 'audit' : 'owner', rule: h.rule ? String(h.rule) : null, any: Array.isArray(h.match) && h.match.length > 0, phrases: (Array.isArray(h.match) ? h.match : []).map(m => tokens(m).map(stem)).filter(m => m.length), words: (Array.isArray(h.match) && h.match.length ? h.match.flatMap(tokens) : tokens(h.action).filter(w => !LIMIT_STOP.has(w))).map(stem) }))
    .filter(h => h.words.length);
  return { file, answer: String(raw.answer || ''), owner_words: String(raw.owner_words || ''), allowed: (raw.allowed || []).map(String), held, allow_controls: (raw.allow_controls || []).map(s => String(s).trim().toLowerCase()).filter(Boolean),
    spend: raw.spend && typeof raw.spend === 'object' ? Object.fromEntries(Object.entries(raw.spend).filter(([, v]) => typeof v === 'number' && v >= 0).map(([k, v]) => [k.toLowerCase().replace(/^\$$|^dollars?$/, 'usd').replace(/^credit$/, 'credits'), v])) : null,
    cost_ok: (Array.isArray(raw.cost_ok) ? raw.cost_ok : []).map(x => (typeof x === 'string' ? x : x && x.name)).filter(Boolean).map(x => String(x).trim().toLowerCase()) };
}
// What a report says about a hold, by who set it.
export const holdText = h => (h.by === 'audit' ? `held by the audit's safety rules: ${h.rule || h.action}` : `held by the owner's limit ("${h.action}")`);
// The fields every held row records: held_by "owner" or "audit", the held action, and the audit's rule.
export const holdFields = h => ({ held_by: h.by === 'audit' ? 'audit' : 'owner', held_action: h.action, ...(h.by === 'audit' ? { held_rule: h.rule || h.action } : {}) });
// A row a script skipped under one of the audit's own rules (a risky word, the never-touch list, a cost,
// "needs its own yes", "could change data"): held by the audit, with that reason as its rule.
export const AUDIT_SKIP = /risky|never touched|needs (its own|the owner's) yes|could change data|shows a cost|spends|over the owner's limit|unclear|may autosave/i;
export function markAuditHolds(rows) {
  for (const r of rows) if (r && r.skipped && !r.held_by && AUDIT_SKIP.test(r.skipped)) { r.held_by = 'audit'; r.held_rule = r.skipped; }
  return rows;
}
// The held action a name matches, or null.
export function heldBy(limits, name) {
  if (!limits || !limits.held.length) return null;
  const have = tokens(name).map(stem);
  const has = w => have.some(t => t === w || (Math.min(t.length, w.length) >= 4 && (t.startsWith(w) || w.startsWith(t))));
  return limits.held.find(h => h.any ? h.phrases.some(m => m.every(has)) : h.words.every(has)) || null;
}

// ---- Staying signed in -------------------------------------------------------------------------
// Many apps swap their sign-in token on every refresh, so a session file saved at sign-in goes stale
// within seconds. The sign-in window's own browser profile always holds the newest token, so the
// scripts reuse that profile first (--profile) and fall back to the saved session file (--session).

// Where login.mjs keeps the sign-in window's browser profile for a site.
export const profileFor = url => join(PROFILES_DIR, new URL(url).hostname.replace(/[^a-z0-9.-]/gi, '_'));

// login.mjs leaves a note in the profile saying which browser made it. A profile is only safe to
// reopen in that same browser.
const PROFILE_NOTE = 'shipright-profile.json';
export function noteProfile(profile, info) { try { writeFileSync(join(profile, PROFILE_NOTE), JSON.stringify(info, null, 2) + '\n'); } catch {} }
export function readProfileNote(profile) { try { return JSON.parse(readFileSync(join(profile, PROFILE_NOTE), 'utf8')); } catch { return null; } }

// Signed in means: no password field on screen, and not on a login URL.
const LOGIN_URL = /login|sign-?in|signin|auth|sso|oauth/i;
// A host that only does sign-ins: whatever it shows, nobody is in the app yet (new in 0.15.2).
const LOGIN_HOST = /(^|\.)(cloudflareaccess\.com|accounts\.google\.com|appleid\.apple\.com|login\.microsoftonline\.com|login\.live\.com|okta\.com|auth0\.com|accounts\.dev|workos\.com)$/i;
export async function looksSignedIn(page) {
  if (page.isClosed()) return false;
  const hasPassword = await page.locator('input[type=password]').first().isVisible().catch(() => false);
  const at = new URL(page.url());
  return !hasPassword && !LOGIN_HOST.test(at.hostname) && !LOGIN_URL.test(at.pathname);
}

// One file per audit says how to sign in: <audit>/signin.json, written by login.mjs --audit <audit>.
//   { "site", "start_url", "landed_url", "profile", "channel", "browser", "session", "signed_in_at" }
// Every script takes --audit <audit> and reads its sign-in from that file, so no command has to spell
// out --profile or --session (and nobody is tempted to keep them in a shell variable, which zsh passes
// as one word, so the script gets no flags at all and runs signed out).
// landed_url is where the app went after sign-in, when that is not the start URL: an app the landing
// page never links into is still reached, and the sign-in check runs on a page that needs the sign-in.
export const SIGNIN_NOTE = 'signin.json';
export const auditFolder = args => { const i = args.indexOf('--audit'); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? outsideSource(args[i + 1]) : null; };

// ---- An audit never lands in ShipRight's own source (new in 0.10) -----------------------------------
// When the folder an audit would be written to sits inside ShipRight's own repo (or inside any folder
// that holds skills/shipright-audit/), it goes to ~/shipright-audits/docs/shipright/audits/<name>/
// (SHIPRIGHT_AUDITS_HOME overrides ~/shipright-audits). Said once, in one line.
export const auditsHome = () => resolve(process.env.SHIPRIGHT_AUDITS_HOME || join(homedir(), 'shipright-audits'));
// The folder that holds skills/shipright-audit/: dir itself or a folder above it. Null when there is none.
export function shipRightSource(dir = process.cwd()) {
  for (let d = resolve(dir); ; d = dirname(d)) {
    if (existsSync(join(d, 'skills', 'shipright-audit', 'SKILL.md'))) return d;
    if (dirname(d) === d) return null;
  }
}
const movedSaid = new Set();
export function outsideSource(path, name = 'audit') {
  const p = resolve(path);
  const src = shipRightSource(p);
  if (!src || (p + sep).startsWith(auditsHome() + sep)) return p;
  const rel = p.slice(src.length).split(sep).filter(Boolean);
  const at = rel.join('/').indexOf('docs/shipright/audits/');
  const to = join(auditsHome(), 'docs', 'shipright', 'audits', ...(at === 0 ? rel.slice(3) : [rel.length ? rel[rel.length - 1] : 'current']));
  if (!movedSaid.has(to)) { movedSaid.add(to); console.error(`${name}: ${src} is ShipRight's own source, so this audit goes to ${to}`); }
  return to;
}
// The site part of an audit folder's name: the host of a URL (app-example-com), or the folder of a local app.
export function siteSlug(target) {
  const clean = t => String(t).toLowerCase().replace(/^www\./, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'app';
  if (/^https?:/.test(target)) { try { return clean(new URL(target).hostname); } catch { return 'app'; } }
  let d = resolve(target);
  if (extname(d)) d = dirname(d);
  // "app", "dist" or "public" says nothing: use the folder above it.
  if (/^(app|dist|build|public|src|www|out|site)$/i.test(basename(d)) && dirname(d) !== d) d = dirname(d);
  return clean(basename(d));
}
// This audit's own folder: <where>/docs/shipright/audits/<YYYY-MM-DD>-<site>/, where <where> is the
// current folder, or ~/shipright-audits when the current folder is ShipRight's own source. A folder of
// that name that already holds findings (or a pain map) is an earlier audit and is never reused: the new one gets -2, -3...
export function newAuditFolder(target, { cwd = process.cwd(), date = null, name = 'audit' } = {}) {
  const now = new Date();
  const day = date || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const base = outsideSource(join(resolve(cwd), 'docs', 'shipright', 'audits', `${day}-${siteSlug(target)}`), name);
  let folder = base;
  for (let n = 2; ['findings.json', 'pain-map.md'].some(f => existsSync(join(folder, f))); n++) folder = `${base}-${n}`;
  return { folder, moved: !!shipRightSource(cwd), site: siteSlug(target), date: day };
}
export function readSignIn(audit) { try { return JSON.parse(readFileSync(join(audit, SIGNIN_NOTE), 'utf8')); } catch { return null; } }
export function writeSignIn(audit, info) { mkdirSync(audit, { recursive: true }); writeFileSync(join(audit, SIGNIN_NOTE), JSON.stringify(info, null, 2) + '\n'); return join(audit, SIGNIN_NOTE); }

// Read the sign-in from a script's arguments: --profile and --session when given, the rest from
// <audit>/signin.json (--audit). --signed-out ignores them all, for the signed-out crawl.
// A path that does not exist is a usage error. Returns { session, profile, landed, audit }.
export function signInFlags(args, name = 'audit') {
  const flag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const audit = auditFolder(args);
  if (args.includes('--signed-out')) return { session: undefined, profile: undefined, landed: null, audit };
  let session = flag('--session'), profile = flag('--profile'), landed = null;
  if (session && !existsSync(session)) { console.error(`${name}: session file ${session} not found. Run login.mjs first.`); process.exit(2); }
  if (profile && !(existsSync(profile) && statSync(profile).isDirectory())) { console.error(`${name}: profile folder ${profile} not found. Run login.mjs first: it prints the profile path to use.`); process.exit(2); }
  if (audit && existsSync(join(audit, SIGNIN_NOTE))) {
    const note = readSignIn(audit);
    if (!note) { console.error(`${name}: ${join(audit, SIGNIN_NOTE)} is not valid JSON. Run login.mjs again with --audit "${audit}".`); process.exit(2); }
    const given = !!(session || profile);
    const hasProfile = note.profile && existsSync(note.profile) && statSync(note.profile).isDirectory();
    const hasSession = note.session && existsSync(note.session);
    if (!profile && hasProfile) profile = note.profile;
    if (!session && hasSession) session = note.session;
    if (!given && !profile && !session) { console.error(`${name}: ${join(audit, SIGNIN_NOTE)} points to a sign-in profile and a session file that are gone. Run login.mjs again with --audit "${audit}".`); process.exit(2); }
    landed = note.landed_url || null;
  }
  return { session: session ? resolve(session) : undefined, profile: profile ? resolve(profile) : undefined, landed, audit };
}
// The page to check the sign-in on, and to visit first: where the app landed after sign-in, when that
// is on the same site as the start page. Otherwise null.
export function landedOn(landed, startUrl) {
  try { const a = new URL(landed), b = new URL(startUrl); return a.origin === b.origin && normUrl(a.href) !== normUrl(b.href) ? a.href : null; } catch { return null; }
}
// Defaults from --audit: where a script writes, and the crawl it reads.
export function auditPaths(args, sub) {
  const flag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  const audit = auditFolder(args);
  // screens.json is the one list of screens every script takes. crawl.json is read for an audit from before 0.15.
  const crawl = flag('--crawl') || (audit && [join(audit, 'screens.json'), join(audit, 'screens', 'crawl.json')].find(existsSync)) || undefined;
  return { audit, out: flag('--out') ? resolve(flag('--out')) : (audit ? join(audit, sub) : outsideSource(join('docs', 'shipright', 'audits', 'current', sub))), crawl };
}

export const SIGNED_OUT_EXIT = 3;
const PROFILE_CHANNELS = ['msedge', 'chrome', 'chromium'];
const hasScreen = () => process.platform !== 'linux' || !!process.env.DISPLAY || !!process.env.WAYLAND_DISPLAY;

// Open the sign-in window's profile again, in the browser that made it.
async function openProfile(chromium, profile, { viewport, headed, name, scrollbars }) {
  const made = readProfileNote(profile)?.channel;
  const wanted = (process.env.SHIPRIGHT_BROWSER || '').trim().toLowerCase();
  // With a note, only that browser: opening a profile in an older browser can damage it.
  // Without one (a profile from an older ShipRight), try them in the order login.mjs does.
  const order = PROFILE_CHANNELS.includes(made) ? [made] : [...new Set([wanted, ...PROFILE_CHANNELS].filter(c => PROFILE_CHANNELS.includes(c)))];
  const errors = [];
  for (const channel of order) {
    try {
      const context = await chromium.launchPersistentContext(profile, {
        headless: !headed,
        // Always the full browser, never Playwright's separate headless shell: the shell cannot read the
        // cookies a windowed browser saved, and wipes them from the profile when it closes.
        channel,
        viewport,
        ignoreDefaultArgs: ['--enable-automation', ...(scrollbars ? ['--hide-scrollbars'] : [])],
        args: ['--disable-blink-features=AutomationControlled', '--no-first-run', '--no-default-browser-check',
          ...(headed ? ['--window-position=-2400,-2400', '--window-size=1280,900'] : [])],
      });
      return { context, channel };
    } catch (e) {
      const msg = String(e.message || e);
      if (/already in use|ProcessSingleton|SingletonLock|profile.*lock|lock.*profile/i.test(msg)) {
        console.error(`${name}: the sign-in profile is in use by another script or window. Run one script at a time: wait for it to finish (or close the sign-in window), then run this again.`);
        process.exit(2);
      }
      errors.push(`${LABEL[channel]}: ${msg.split('\n')[0].slice(0, 160)}`);
    }
  }
  throw new Error(`no browser would open the profile. Tried: ${errors.join(' · ')}`);
}

// Load the first page and see whether the app still knows us.
async function checkSignedIn(context, url) {
  const page = context.pages()[0] || await context.newPage();
  await guardReady(page);
  const unauthorized = [];
  const onResponse = r => { if (r.status() === 401) unauthorized.push(r.url().replace(/^https?:\/\/[^/]+/, '').split('?')[0].slice(0, 80)); };
  page.on('response', onResponse);
  let refused = null;
  try {
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    if (resp && [401, 403, 429].includes(resp.status())) refused = `the page answered ${resp.status()}`;
  } catch (e) { refused = String(e.message || e).split('\n')[0].slice(0, 160); }
  if (!refused) await settle(page, { timeout: 8000 });
  const ok = !refused && await looksSignedIn(page).catch(() => false);
  page.off('response', onResponse);
  return { ok, page, refused, saw401: unauthorized[0] || null };
}

// Why a sign-in was lost mid-run (0.8, twice during explore, on an app that swaps its token on every
// refresh): each page load asks the server for a new token. The server swaps the token the moment it
// gets the request. If the script loads the next page, reloads, or closes the browser before the answer
// is back, the browser never stores the new token, the old one is dead, and every later request gets 401.
// explore.mjs did exactly that: it loaded a page and reloaded it at once.
// The fix: before any page load, reload, back or close, wait until no request from the page is still
// in flight. A stream that stays open (older than 6 seconds) is not waited for, and the wait is 5
// seconds at most.
function watchRequests(context) {
  const open = new Map();
  const unauthorized = [];
  context.on('request', r => { if (['fetch', 'xhr', 'document'].includes(r.resourceType())) open.set(r, Date.now()); });
  const done = r => open.delete(r);
  context.on('requestfinished', done);
  context.on('requestfailed', done);
  context.on('response', r => { if (r.status() === 401) unauthorized.push(r.url().replace(/^https?:\/\/[^/]+/, '').split('?')[0].slice(0, 80)); });
  const calm = async (max = 5000) => {
    const start = Date.now();
    while (Date.now() - start < max) {
      const now = Date.now();
      if (![...open.values()].some(began => now - began < 6000)) return true;
      await new Promise(r => setTimeout(r, 40));
    }
    return false;
  };
  const guard = page => {
    for (const m of ['goto', 'reload', 'goBack', 'goForward']) {
      const real = page[m].bind(page);
      page[m] = async (...a) => { await calm(); return real(...a); };
    }
  };
  context.on('page', guard);
  return { calm, guard, unauthorized };
}

// One way to open a browser context for every script:
//   profile  reuse the sign-in window's browser profile (always holds the newest sign-in token)
//   session  a session file saved by login.mjs (goes stale on apps that swap their token)
//   neither  a fresh, signed-out context
// With a profile or a session it loads `url` and checks that the app still knows us. If not, it tries
// the next way once (profile, then the same profile in a window placed off screen in case the site
// refuses headless browsers, then the session file). If none is signed in it stops with exit 3:
// a script never runs on silently signed out.
// Returns { context, browser, page, mode, headed, channel, label, close }.
export async function openContext({ session, profile, viewport = { width: 1280, height: 800 }, name = 'audit', url, launchOptions = {}, scrollbars = false } = {}) {
  // scrollbars: real scrollbars, which Playwright hides (behave.mjs measures what they push aside).
  if (scrollbars) launchOptions = { ...launchOptions, ignoreDefaultArgs: ['--hide-scrollbars'] };
  const { chromium } = loadPlaywright(name);
  const plans = [];
  if (profile) {
    plans.push({ mode: 'profile', headed: false });
    if (hasScreen() && process.env.SHIPRIGHT_NO_HEADED !== '1') plans.push({ mode: 'profile', headed: true });
  }
  if (session) plans.push({ mode: 'session', headed: false });
  if (!plans.length) plans.push({ mode: 'none', headed: false });
  const tried = [];
  for (const plan of plans) {
    let browser = null, context = null, channel = null;
    try {
      if (plan.mode === 'profile') ({ context, channel } = await openProfile(chromium, profile, { viewport, headed: plan.headed, name, scrollbars }));
      else {
        browser = await launch(chromium, launchOptions, name);
        context = await browser.newContext({ viewport, ...(plan.mode === 'session' ? { storageState: session } : {}) });
      }
    } catch (e) {
      if (browser) await browser.close().catch(() => {});
      tried.push({ label: plan.mode === 'profile' ? 'the sign-in profile' : 'the session file', refused: String(e.message || e).split('\n')[0].slice(0, 200), saw401: null });
      continue;
    }
    let closed = false;
    viewsOn(context);
    await guardOutside(context, url, name);
    const watch = plan.mode === 'none' ? null : watchRequests(context);
    let signedInAt = -1; // how many 401 answers had been seen when the sign-in check passed (-1: it has not)
    const close = async () => {
      if (closed) return;
      closed = true;
      if (watch) {
        await watch.calm(3000);
        // Signed out during the run? Only looked at when the app answered 401 after the sign-in check.
        if (url && signedInAt >= 0 && watch.unauthorized.length > signedInAt) {
          const page = context.pages()[0];
          const still = page ? await checkSignedIn(context, url).then(r => r.ok).catch(() => true) : true;
          if (!still) {
            console.error(`${name}: The app signed us out during this run (401 on ${watch.unauthorized[watch.unauthorized.length - 1]}). What this script recorded after that point came from the sign-in page. Run login.mjs again, then run this script again.`);
            process.exitCode = SIGNED_OUT_EXIT;
          }
          await watch.calm(3000);
        }
      }
      await context.close().catch(() => {});
      if (browser) await browser.close().catch(() => {});
    };
    // A profile only keeps the newest sign-in token if the browser closes cleanly. If the script is
    // stopped or crashes, close the browser first, or the next script would find a stale token.
    if (plan.mode === 'profile') {
      const bail = code => err => { if (err instanceof Error) console.error(`${name}: ${err.stack || err.message}`); close().finally(() => process.exit(code)); };
      process.once('SIGINT', bail(130)); process.once('SIGTERM', bail(143));
      process.once('uncaughtException', bail(1)); process.once('unhandledRejection', bail(1));
    }
    const label = plan.mode === 'profile' ? `the sign-in profile (${LABEL[channel]}, ${plan.headed ? 'window off screen' : 'headless'})`
      : plan.mode === 'session' ? 'the session file (headless)' : 'no sign-in';
    const base = { context, browser, mode: plan.mode, headed: plan.headed, channel, label, close };
    if (plan.mode === 'none' || !url) { const page = context.pages()[0] || await context.newPage(); await guardReady(page); return { ...base, page }; }
    const res = await checkSignedIn(context, url);
    if (res.ok) {
      console.error(`${name}: signed in with ${label}${tried.length ? ` (after trying ${tried.map(t => t.label).join(', then ')})` : ''}`);
      if (watch) { watch.guard(res.page); signedInAt = watch.unauthorized.length; }
      return { ...base, page: res.page };
    }
    tried.push({ label, refused: res.refused, saw401: res.saw401 });
    await close();
    // A headed retry only helps when headless was the problem. If the next plan is that retry, say so.
    const next = plans[plans.indexOf(plan) + 1];
    if (next) console.error(`${name}: not signed in with ${label}${res.refused ? ` (${res.refused})` : ''}. Trying ${next.mode === 'profile' ? 'the same profile in a window placed off screen' : 'the session file'}.`);
  }
  const reached = tried.filter(t => !t.refused);
  if (!reached.length) {
    console.error(`${name}: could not open ${url}. ${tried.map(t => `${t.label}: ${t.refused}`).join(' · ')}`);
    process.exit(2);
  }
  const saw401 = tried.map(t => t.saw401).find(Boolean);
  console.error(`${name}: The app signed us out${saw401 ? ' (401)' : ''}. Run login.mjs again.`);
  console.error(`${name}: tried ${tried.map(t => t.label).join(', then ')}${saw401 ? `. The app answered 401 on ${saw401}` : ''}. Nothing was audited signed out.`);
  console.error(`${name}: node "${join(dirname(fileURLToPath(import.meta.url)), 'login.mjs')}" ${url}`);
  process.exit(SIGNED_OUT_EXIT);
}

// ---- Sign-in pages on another site are never followed (new in 0.10) ---------------------------------
// A "Connect" link, a "Continue with ..." button or a redirect can lead to a sign-in, consent or
// permission page on another site (accounts.google.com, a Facebook dialog, an OAuth "authorize" page).
// An audit has no business there: a click on that page could grant access on the owner's behalf.
// So no script follows one. The navigation is stopped before the request leaves, the page stays where
// it was, and the script records "leads to <host> sign-in, not followed".
// "Another site" is any host that is not the app's own site (app.example.com and auth.example.com are
// one site). login.mjs is the one exception: there the owner signs in by hand, in a window.
const SIGNIN_WORDS = /log-?in|sign-?in|sign-?on|oauth|consent|authori[sz]e|permissions?/i;
const SIGNIN_HOST = /(^|\.)(accounts?|auth|login|signin|sso|id|identity)\d*\./i;
const PROVIDERS = [
  [/(^|\.)accounts\.google\.com$/], [/(^|\.)facebook\.com$/], [/(^|\.)instagram\.com$/, /^\/(oauth|accounts\/login)/],
  [/(^|\.)github\.com$/, /^\/(login|session)/], [/^login\.(microsoftonline|live)\.com$/], [/^appleid\.apple\.com$/],
  [/(^|\.)(twitter|x)\.com$/, /^\/(i\/oauth|oauth|login)/], [/(^|\.)linkedin\.com$/, /^\/(oauth|uas|login)/],
  [/(^|\.)tiktok\.com$/, /^\/(v\d+\/)?(auth|login)/], [/(^|\.)slack\.com$/, /^\/(oauth|signin)/], [/(^|\.)discord\.com$/, /^\/(oauth2|login)/],
  [/\.(auth0|okta|b2clogin|onelogin)\.com$/],
];
// Hosts where every subdomain is somebody else's site.
const SHARED_SUFFIX = /\.(vercel\.app|netlify\.app|herokuapp\.com|github\.io|pages\.dev|workers\.dev|web\.app|firebaseapp\.com|onrender\.com|fly\.dev|azurewebsites\.net|amplifyapp\.com|railway\.app|replit\.app|supabase\.co|auth0\.com|okta\.com)$/i;
const siteOf = host => {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (/^(localhost|127\.0\.0\.1|::1)$/.test(h)) return 'localhost';
  if (/^[\d.]+$/.test(h) || h.includes(':')) return h;
  const p = h.split('.');
  const n = SHARED_SUFFIX.test(h) || (p.length > 2 && p[p.length - 1].length === 2 && /^(co|com|org|net|ac|gov|edu)$/.test(p[p.length - 2])) ? 3 : 2;
  return p.slice(-n).join('.');
};
// The host of a sign-in, consent or permission page on another site, or null.
export function outsideSignIn(url, appUrl) {
  let u, a;
  try { u = new URL(url); a = new URL(appUrl); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || siteOf(u.hostname) === siteOf(a.hostname)) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (PROVIDERS.some(([h, path]) => h.test(host) && (!path || path.test(u.pathname)))) return host;
  return SIGNIN_WORDS.test(u.pathname) || SIGNIN_WORDS.test(host) || SIGNIN_HOST.test(host) ? host : null;
}
export const notFollowed = [];
const guarded = new WeakMap(); // page -> the promise that its guard is on
// Put the guard on every page of a context, now and later. Returns once the pages open now are guarded.
// The audit also never asks for a sign-out address (new in 0.17.1). Admins behind Cloudflare Access and many
// others sign out with a plain link: following it, or the app loading it ahead, ends the owner's session.
export const SIGN_OUT = /[/=_-](log-?_?out|sign-?_?out|log-?off|sign-?off|end-?_?session)(?![a-z])/i;
export const signsOut = url => { try { const u = new URL(url, 'http://x'); return SIGN_OUT.test(u.pathname + u.search); } catch { return false; } };
// Plain names of pages. In a menu or a row of tabs, "Payments" opens a page: the word is not an action there.
export const PAGE_NAME = /^(payments?|payouts?|payroll|posts|published|saved|archived|records|recordings|connections|connectors|subscribers|subscriptions|favou?rites|followers|following|feedback|schedules?|invites|likes)( \(?\d+\)?)?$/i;
// Many admins scroll inside a box and not as a page, so a full-page picture ends at the first screen (new in
// 0.17.1). This makes the window as tall as that box needs, for a picture. Call what it returns to put it back.
export async function openScrollBox(page, { width, height }, max = 6000) {
  const more = () => page.evaluate(() => {
    const doc = document.documentElement;
    if (Math.max(doc.scrollHeight, document.body ? document.body.scrollHeight : 0) > innerHeight + 40) return 0;
    let best = null;
    for (const el of document.querySelectorAll('body *')) {
      if (el.scrollHeight - el.clientHeight < 60 || el.clientHeight < innerHeight * 0.5 || el.clientWidth < innerWidth * 0.5) continue;
      if (!/auto|scroll|overlay/.test(getComputedStyle(el).overflowY) || el.closest('dialog, [role=dialog], [aria-modal=true]')) continue;
      if (!best || el.clientWidth * el.clientHeight > best.clientWidth * best.clientHeight) best = el;
    }
    return best ? best.scrollHeight - best.clientHeight : 0;
  }).catch(() => 0);
  const back = async () => { await page.setViewportSize({ width, height }).catch(() => {}); };
  const extra = await more();
  if (!extra) return async () => {};
  await page.setViewportSize({ width, height: Math.min(max, height + extra) }).catch(() => {});
  await page.waitForTimeout(250);
  // A box with a height of its own did not grow: a taller window only adds empty space.
  if (await more() > extra * 0.9) { await back(); return async () => {}; }
  return back;
}
export async function guardOutside(context, appUrl, name = 'audit') {
  if (!context || !/^https?:/.test(appUrl || '')) return;
  const record = (target, from, followed) => {
    const u = new URL(target);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const entry = { host, path: u.pathname.slice(0, 80), from, note: followed ? `leads to ${host} sign-in: it opened before the guard was on, and was left at once` : `leads to ${host} sign-in, not followed` };
    if (notFollowed.some(n => n.host === entry.host && n.path === entry.path && n.from === entry.from)) return;
    notFollowed.push(entry);
    console.error(`${name}: ${followed ? 'left' : 'did not follow'} a link or redirect to a sign-in page on another site (${host}). Say so in Not verified: "${entry.note.split(':')[0]}".`);
  };
  const attach = async page => {
    let last = page.url();
    // The net under the guard, for every browser: a page that lands on an outside sign-in page all the
    // same (a new tab whose first request left before the guard was on, or WebKit) leaves it at once.
    const look = () => {
      const url = page.url();
      if (!outsideSignIn(url, appUrl)) { if (/^https?:/.test(url)) last = url; return; }
      record(url, /^https?:/.test(last) && !outsideSignIn(last, appUrl) ? last : appUrl, true);
      // A new tab that never showed a page of the app is closed. Any other page goes back.
      if (context.pages().length > 1 && (!/^https?:/.test(last) || outsideSignIn(last, appUrl))) page.close().catch(() => {});
      else page.goBack({ timeout: 8000 }).catch(() => {});
    };
    page.on('framenavigated', frame => { if (frame === page.mainFrame()) look(); });
    look();
    try {
      const s = await context.newCDPSession(page);
      const kids = new Set();
      s.on('Page.frameAttached', e => { if (e.parentFrameId) kids.add(e.frameId); });
      s.on('Page.frameDetached', e => kids.delete(e.frameId));
      s.on('Fetch.requestPaused', e => {
        // Only the page itself is stopped. A frame inside it (a "sign in with" button drawn by the
        // provider) loads as before: nothing is clicked in it.
        if (signsOut(e.request.url)) s.send('Fetch.fulfillRequest', { requestId: e.requestId, responseCode: 204 }).catch(() => {});
        else if (!kids.has(e.frameId) && outsideSignIn(e.request.url, appUrl)) {
          record(e.request.url, /^https?:/.test(page.url()) ? page.url() : last, false);
          // An empty 204 answer: the browser stays on the page it was on, and no request leaves.
          s.send('Fetch.fulfillRequest', { requestId: e.requestId, responseCode: 204 }).catch(() => {});
        } else s.send('Fetch.continueRequest', { requestId: e.requestId }).catch(() => {});
      });
      // First the pause on page loads (a new tab starts loading at once), then the list of frames.
      await s.send('Fetch.enable', { patterns: [{ urlPattern: '*', resourceType: 'Document' }, ...['*logout*', '*log-out*', '*log_out*', '*signout*', '*sign-out*', '*sign_out*', '*logoff*', '*sign-off*', '*log-off*', '*signoff*', '*end-session*', '*end_session*', '*endsession*'].map(urlPattern => ({ urlPattern }))] });
      await s.send('Page.enable');
      const mark = t => { for (const c of t.childFrames || []) { kids.add(c.frame.id); mark(c); } };
      mark((await s.send('Page.getFrameTree')).frameTree);
    } catch {} // WebKit has no such session: the net above still holds
  };
  const on = page => { if (!guarded.has(page)) guarded.set(page, attach(page)); return guarded.get(page); };
  context.on('page', on);
  await Promise.all(context.pages().map(on));
}
// Wait until a page made after guardOutside() is guarded (a page from context.newPage()).
export const guardReady = page => guarded.get(page) || Promise.resolve();
// For a script's JSON, and the lines for its report.
export const notFollowedList = (local = u => u) => notFollowed.map(n => ({ ...n, from: local(n.from) }));
export function notFollowedNote(local = u => u) {
  const list = notFollowedList(local);
  if (!list.length) return [];
  return ['', '## Sign-in pages on another site, not followed', '',
    'A link or redirect led to a sign-in, consent or permission page on another site. No script opens one. **Name each host in Not verified.**', '',
    '| From | Leads to | Note |', '| --- | --- | --- |',
    ...list.map(n => `| ${n.from} | ${n.host}${n.path} | ${n.note} |`)];
}

// ---- Local apps --------------------------------------------------------------------------------
// Serve a local index.html (or its folder) over http, because many apps load ES modules that file://
// blocks. A URL is used as it is. Returns { remote, startUrl, root, stop }.
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
export async function openTarget(target, name = 'audit') {
  if (/^https?:/.test(target)) return { remote: true, startUrl: target, root: null, stop: () => {} };
  const given = resolve(target);
  if (!existsSync(given)) { console.error(`${name}: ${target} not found`); process.exit(2); }
  const pagePath = statSync(given).isDirectory() ? join(given, 'index.html') : given;
  const root = dirname(pagePath);
  const server = await new Promise(ok => {
    const s = createServer((req, res) => {
      const file = resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
      if (!(file + sep).startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(readFileSync(file));
    }).listen(0, '127.0.0.1', () => ok(s));
  });
  const rel = pagePath.slice(root.length).split(sep).join('/');
  return { remote: false, startUrl: `http://127.0.0.1:${server.address().port}${rel.startsWith('/') ? rel : '/' + rel}`, root, stop: () => server.close() };
}

// Every page a script should visit: the start page, where the app landed after sign-in (signin.json),
// --routes, and every screen in screens.json (or a crawl.json).
export function pagesToVisit({ startUrl, remote, routes, crawl, landed = null, name = 'audit' }) {
  const urls = [startUrl];
  if (landedOn(landed, startUrl)) urls.push(landedOn(landed, startUrl));
  for (const r of (routes || '').split(',').map(s => s.trim()).filter(Boolean)) urls.push(/^https?:/.test(r) ? r : new URL(r, startUrl).href);
  if (crawl) {
    try {
      // crawl.json holds the crawl's own local server address; keep only the path and hash for local apps.
      const list = JSON.parse(readFileSync(crawl, 'utf8'));
      for (const s of Array.isArray(list) ? list : list.screens || []) { const u = new URL(viewUrl(s.url, s.clicks || splitView(s.url).clicks)); urls.push(remote ? u.href : new URL(u.pathname + u.search + u.hash, startUrl).href); }
    } catch (e) { console.error(`${name}: could not read ${crawl}: ${e.message}`); }
  }
  return [...new Set(urls.map(normUrl))];
}

// Read --widths "1280,390". Both run by default.
export function widthsFlag(args, fallback = [1280, 390]) {
  const i = args.indexOf('--widths');
  const list = i >= 0 ? String(args[i + 1] || '').split(',').map(n => Number(n.trim())).filter(n => n >= 240 && n <= 3840) : [];
  return list.length ? [...new Set(list)] : fallback;
}
export const viewportFor = width => ({ width, height: width <= 500 ? 844 : 800 });

// The in-page checks live in analyze-page.js, so an audit run by hand in a browser tool uses the same code.
// This returns the text to hand to page.evaluate().
let analyzeSrc = null;
export function analyzeScript(opts = {}) {
  analyzeSrc ??= readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'analyze-page.js'), 'utf8');
  return `(() => { ${analyzeSrc}\n return SHIPRIGHT_ANALYZE(${JSON.stringify(opts)}); })()`;
}

// Sticky and fixed layers need a solid background (analyze-page.js, SHIPRIGHT_LAYERS). The check reads
// the page as it is scrolled, so this scrolls the content under each layer first: a few stops down the
// page and down every box that scrolls. A bar that turns solid once the page scrolls gets the time to
// do so. Each lead is screenshotted while the content is under the layer, then the scroll is put back.
// shotFor(finding) gives the file to write. Returns the findings (kind "see-through-layer").
export async function checkLayers(page, shotFor) {
  analyzeSrc ??= readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'analyze-page.js'), 'utf8');
  const script = `(() => { ${analyzeSrc}\n return SHIPRIGHT_LAYERS(); })()`;
  const first = await page.evaluate(script).catch(() => null);
  if (!first || !first.open || !first.scrollers.length) return [];
  const scrollTo = ([mark, y]) => { const el = mark === 'document' ? (document.scrollingElement || document.documentElement) : document.querySelector(`[data-srs="${mark}"]`); if (el) el.scrollTop = y; };
  const best = new Map();
  for (const sc of first.scrollers) {
    const stops = [...new Set([0, 80, 200, sc.max / 2, sc.max - 200, sc.max - 80, sc.max].map(v => Math.round(Math.max(0, Math.min(sc.max, v)))))];
    for (const top of stops) {
      await page.evaluate(scrollTo, [sc.mark, top]).catch(() => {});
      await page.waitForTimeout(220);
      const res = await page.evaluate(script).catch(() => null);
      for (const f of (res ? res.findings : [])) { const have = best.get(f.mark); if (!have || f.detail.overlap_px > have.f.detail.overlap_px) best.set(f.mark, { f, sc, top }); }
    }
    await page.evaluate(scrollTo, [sc.mark, sc.top]).catch(() => {});
  }
  const out = [];
  for (const { f, sc, top } of best.values()) {
    await page.evaluate(scrollTo, [sc.mark, top]).catch(() => {});
    await page.waitForTimeout(220);
    const size = page.viewportSize() || { width: 1280, height: 800 };
    const box = await page.evaluate(m => { const el = document.querySelector(`[data-srlayer="${m}"]`); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; }, f.mark).catch(() => null) || f.box;
    const y = Math.max(0, box.y - 60), x = Math.max(0, box.x - 12);
    const clip = { x, y, width: Math.max(2, Math.min(size.width - x, box.width + 24)), height: Math.max(2, Math.min(size.height - y, box.height + 120)) };
    const file = shotFor ? shotFor(f) : null;
    const shot = file ? await page.screenshot({ path: file, clip }).then(() => true).catch(() => false) : false;
    await page.evaluate(scrollTo, [sc.mark, sc.top]).catch(() => {});
    const { box: _b, mark: _m, ...rest } = f;
    out.push({ ...rest, detail: { ...f.detail, scrolled_to: top }, shot_written: shot });
  }
  return out;
}

// The crop for a finding: its own box when the check gave one (a problem wider than one element, like
// a chip outside its card), else the element it marked. Returns true when a file was written.
export async function shootFinding(page, f, file) {
  if (f.crop) {
    const size = await page.evaluate(() => ({ w: Math.max(document.documentElement.scrollWidth, innerWidth), h: Math.max(document.documentElement.scrollHeight, innerHeight) })).catch(() => null);
    if (size) {
      const x = Math.max(0, Math.min(f.crop.x, size.w - 2)), y = Math.max(0, Math.min(f.crop.y, size.h - 2));
      const clip = { x, y, width: Math.max(2, Math.min(f.crop.width, size.w - x)), height: Math.max(2, Math.min(f.crop.height, size.h - y)) };
      if (await page.screenshot({ path: file, fullPage: true, clip }).then(() => true).catch(() => false)) { f.box = { x: Math.round(clip.x), y: Math.round(clip.y), width: Math.round(clip.width), height: Math.round(clip.height) }; return true; }
    }
  }
  if (!f.mark) return false;
  const loc = page.locator(`[data-srv="${f.mark}"]`).first();
  // Where the crop sits on the page (page pixels), so a later re-check can crop the same place.
  f.box = await loc.evaluate(el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), width: Math.round(r.width), height: Math.round(r.height) }; }).catch(() => null);
  return loc.screenshot({ path: file, timeout: 5000 }).then(() => true).catch(() => false);
}

// One lead per problem: the same check with the same words (numbers aside) on several pages or widths
// is one lead that lists them all. A lead seen at only one of the widths says so.
export function mergeLeads(findings, widths, local = u => u) {
  const leads = [];
  for (const f of findings) {
    const key = f.kind + '|' + (f.group || String(f.what).replace(/\d+/g, '#'));
    const have = leads.find(l => l.key === key);
    const where = local(f.page);
    if (have) {
      if (!have.pages.includes(where)) have.pages.push(where);
      if (f.width && !have.widths.includes(f.width)) have.widths.push(f.width);
      if (f.shot) have.shots.push(f.shot);
      continue;
    }
    leads.push({ key, id: f.id, kind: f.kind, what: f.what, detail: f.detail, pages: [where], widths: f.width ? [f.width] : [], shots: f.shot ? [f.shot] : [], shot: f.shot || null, ...(f.box ? { box: f.box, box_width: f.width } : {}) });
  }
  for (const l of leads) {
    l.widths.sort((a, b) => b - a);
    if (widths.length > 1 && l.widths.length === 1) l.what += ` (at ${l.widths[0]} wide only)`;
    if (!l.shot && l.shots.length) l.shot = l.shots[0];
  }
  return leads.map(({ key, ...l }) => l);
}

// The pattern a link shares with its siblings in a list of items: "/chat/abc" and "/chat/xyz" are both
// "/chat/*". Works for paths, hash routes ("#/chat/abc") and id queries ("?id=7"). Top-level pages
// ("/settings") have no pattern: they are places, not items.
export function linkPattern(u) {
  let x; try { x = new URL(u); } catch { return null; }
  const hashRoute = x.hash.startsWith('#/');
  const segs = (hashRoute ? x.hash.slice(1) : x.pathname).split('/').filter(Boolean);
  if (segs.length >= 2) return `${hashRoute ? x.pathname + '#' : ''}/${segs.slice(0, -1).join('/')}/*`;
  const idKey = [...x.searchParams.keys()].find(k => /^(id|c|chat|conversation|thread|item|file|doc|document|project|p|q)$/i.test(k));
  return idKey ? `${x.pathname}?${idKey}=*` : null;
}

// For surface.mjs: one site, as the guard above sees it (app.example.com and api.example.com are one).
export { siteOf };

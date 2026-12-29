#!/usr/bin/env node
// Walk one core task like a first-time user: click, type and pick by visible words, screenshot every step.
// Usage: node <skill>/scripts/walk.mjs <index.html|url> <plan.json> --audit <audit> [--out dir]
//        (older form, still works: [--profile dir] [--session session.json] --out dir)
// --audit:   this audit's folder. The sign-in comes from <audit>/signin.json, the owner's limits from
//            <audit>/use-limits.json, and the walk goes to <audit>/walks/<task>.
// --profile: the sign-in window's browser profile (login.mjs prints its path). Tried first.
// --session: a signed-in session file saved by login.mjs. The fallback.
// With either, it stops with exit 3 if the app no longer knows us.
// The walk runs twice, at 1280 and at 390 wide, so phone-only breaks show up.
// Plan file (write one per task):
// {
//   "task": "Book a groom for a large dog",
//   "steps": [
//     { "do": "goto",   "to": "#/book" },                       // a route, path or full URL
//     { "do": "click",  "text": "Large dog" },                  // button, link, label or any visible text
//     { "do": "fill",   "field": "Dog's name", "value": "Rex" },// by label, then placeholder, then name
//     { "do": "select", "field": "Account", "option": "Front desk" },
//     { "do": "press",  "key": "Enter" },
//     { "do": "expect", "text": "Step 2 of 4" },                // checks the words are visible; never stops the walk
//     { "do": "note",   "text": "Had to remember the price from Services" }
//   ]
// }
// A failed click, fill, select or goto stops that width's walk and records "broke at step N".
// Live apps (http/https): the walk will not click risky words (publish, send, delete, generate, save...)
// and will not type into fields other than search boxes, unless that step has "owner_said_yes": true.
// A step it refuses is logged as "held back" and the walk stops there without counting it as a break.
// Safer clicks (new in 0.10): on a live app a read-only walk clicks links, tabs and openers. A button
// named Continue, Next, Proceed, Submit, Save, Confirm, Create, Generate or Apply, or one that submits
// a form that posts, is held with the reason "could change data" and runs only with "owner_said_yes".
// A link or redirect that leads to a sign-in, consent or permission page on another site is never
// followed: the walk stays on the page and lists it under "not_followed" ("leads to <host> sign-in,
// not followed").
// Using the app like a real user (only after the owner said yes): mark each such step
// "owner_said_yes": true, for example typing a short test message and pressing Send.
//   - Those steps run once, at 1280. The 390 walk stops there, so the app gets one test message, not two.
//   - After an owner-approved click or key press it waits for the result to settle (a streaming answer
//     included), then checks the result at 1280 and at 390: media that never loaded, clipped text, and
//     action buttons with no name. Each problem is a lead (W-...). leads.mjs lists them all.
//   - walk.json and walk.md list every owner-approved action under "used_actions": copy them into
//     Left behind and count them in the header's "Used as a user: yes (N actions)".
//   - The owner's limits: when the owner said "yes, but ...", the audit writes <audit>/use-limits.json
//     (the format is in browser.mjs). The walk reads it (--limits <file>, or the nearest one above --out)
//     and holds any owner-approved step whose words match a held action, even with "owner_said_yes".
//   - What it costs (new in 0.10): before an owner-approved click, or Enter, the walk reads the cost
//     the app shows on the button and in the small box around it, in credits or in money. A step
//     spends when its button says so (Generate, Render, Buy, Pay, Upgrade...) or a cost is shown.
//     The cost is checked against the owner's limit: "spend" in use-limits.json
//     ({ "usd": 1, "credits": 20 }), and under $1 or 10 credits when there is none. What earlier
//     walks of this audit spent counts too. Over the limit, or unclear (no cost shown, more than one
//     cost, or a unit the owner gave no limit for): the step is held, and the walk prints the
//     question to ask. Stop and ask the owner in the chat before you skip the step. Their yes goes
//     on that one step as "cost_ok": "<the owner's words>", or as a higher "spend" in the limits file.
//     walk.json lists what was spent and what was held under "spend".
// The one test that reaches a person (new in 0.16): the last button of a booking, an order or a contact
// form carries "test_send": "<the owner's own words>". The walk presses it only when
//   - a field filled earlier in this walk says TEST, so the person on the other side knows,
//   - no payment field is on the page and the button does not pay,
//   - this audit has not sent one before.
// "owner_said_yes" is not enough for such a button once the form is filled in. And a step with no yes at
// all that would send what was typed is stopped on its way out, and held.
// Otherwise the step is held and the walk says why. walk.json lists it under "test_sent".
// Forms in the middle of a job (new in 0.15): after each step the fields on the screen are checked. Does each
// one open the right keyboard on a phone, and does a phone number stay bare digits? Each problem is a lead.
// Writes <out>/<width>-NN.png per step, walk.json (full log, and since 0.11.1 the plan's steps, so a
// re-check can walk to the same screen again) and walk.md (summary table).
// Needs Node 18+ and Playwright with Chromium. Exit 0 walk finished at both widths, 1 a width broke, 2 usage.
import { createRequire } from 'node:module';
import { openContext, signInFlags, settle, viewsOn, normUrl, analyzeScript, mergeLeads, useLimits, heldBy, holdText, holdFields, auditFolder, landedOn, DANGER, CHANGES, PAGER, QUESTION, REACHES, COUNTERS, CLICK_KIND, COST_TEXT, COST_TEXT_AT_CURSOR, costCheck, spendLimit, askCost, SPENDS, outsideSource, guardOutside, guardReady, notFollowedList, notFollowedNote } from './browser.mjs';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync, existsSync, readFileSync, statSync, readdirSync } from 'node:fs';
import { resolve, join, dirname, extname, sep, basename } from 'node:path';

const require = createRequire(import.meta.url);

const args = process.argv.slice(2);
const pos = args.filter((a, i) => !a.startsWith('--') && !['--out', '--session', '--profile', '--limits', '--audit'].includes(args[i - 1]));
const [target, planPath] = pos;
if (!target || !planPath || !existsSync(planPath)) {
  console.error('usage: node <skill>/scripts/walk.mjs <index.html|url> <plan.json> --audit <audit folder> [--out dir] [--profile dir] [--session session.json]');
  process.exit(2);
}
let plan;
try { plan = JSON.parse(readFileSync(planPath, 'utf8')); } catch (e) { console.error(`walk: ${planPath} is not valid JSON: ${e.message}`); process.exit(2); }
if (!Array.isArray(plan.steps) || !plan.steps.length) { console.error('walk: the plan needs a "steps" list'); process.exit(2); }
const KNOWN = ['goto', 'click', 'fill', 'select', 'press', 'expect', 'note'];
const unknown = plan.steps.map((s, i) => [i + 1, s.do]).filter(([, d]) => !KNOWN.includes(d));
if (unknown.length) { console.error(`walk: unknown step type(s): ${unknown.map(([n, d]) => `step ${n} "${d}"`).join(', ')}. Use ${KNOWN.join(', ')}.`); process.exit(2); }

const { session, profile, landed } = signInFlags(args, 'walk');
const oi = args.indexOf('--out');
const slug = String(plan.task || basename(planPath, '.json')).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'task';
const outDir = oi >= 0 ? resolve(args[oi + 1]) : join(auditFolder(args) || outsideSource(join('docs', 'shipright', 'audits', 'current')), 'walks', slug);
mkdirSync(outDir, { recursive: true });
// What use-limits.json holds back: the owner's limits, and any hold the audit added under its own rules
// (null when there is no limits file). Every held step records held_by "owner" or "audit" (new in 0.11.1).
const limits = useLimits(args, outDir, 'walk');
// The most this audit may spend, and what its earlier walks already spent (the walks next to this one).
const spendCap = spendLimit(limits);
const spentSoFar = {}, spent = [], spendHeld = [];
let testSent = null, sentBefore = null;
try {
  for (const d of readdirSync(dirname(outDir))) {
    if (d === basename(outDir)) continue;
    const f = join(dirname(outDir), d, 'walk.json');
    if (!existsSync(f)) continue;
    sentBefore = sentBefore || (JSON.parse(readFileSync(f, 'utf8')).test_sent || null);
    for (const x of (JSON.parse(readFileSync(f, 'utf8')).spend || {}).spent || []) if (typeof x.amount === 'number' && x.unit) spentSoFar[x.unit] = (spentSoFar[x.unit] || 0) + x.amount;
  }
} catch {}

const remote = /^https?:/.test(target);
const given = remote ? null : resolve(target);
if (!remote && !existsSync(given)) { console.error(`walk: ${target} not found`); process.exit(2); }
const pagePath = remote ? null : (statSync(given).isDirectory() ? join(given, 'index.html') : given);
const root = remote ? null : dirname(pagePath);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
// Serve local files over http, because many apps load ES modules that file:// blocks.
function serve(dir) {
  return new Promise(ok => {
    const server = createServer((req, res) => {
      const file = resolve(dir, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
      if (!(file + sep).startsWith(dir + sep) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(readFileSync(file));
    }).listen(0, '127.0.0.1', () => ok(server));
  });
}

// Find a control the way a person would: by the words they see.
async function findClickable(page, text) {
  const tries = [
    () => page.getByRole('button', { name: text }),
    () => page.getByRole('link', { name: text }),
    () => page.getByLabel(text),
    () => page.getByRole('tab', { name: text }),
    () => page.getByText(text, { exact: false })
  ];
  for (const t of tries) {
    const loc = t();
    const n = await loc.count();
    for (let i = 0; i < n; i++) { const one = loc.nth(i); if (await one.isVisible()) return one; }
  }
  return null;
}
async function findField(page, field) {
  const tries = [() => page.getByLabel(field), () => page.getByPlaceholder(field), () => page.locator(`[name="${field.replace(/"/g, '\\"')}"]`), () => page.getByRole('textbox', { name: field })];
  for (const t of tries) {
    const loc = t();
    const n = await loc.count();
    for (let i = 0; i < n; i++) { const one = loc.nth(i); if (await one.isVisible()) return one; }
  }
  return null;
}

// One page per width. A sign-in profile is one browser context, so both widths share it there (and the
// app's own state carries over, as it would for a real user). With a session file each width gets its own
// context that starts from the newest sign-in state (the app may have swapped its token during the last
// width). With no sign-in each width starts fresh.
let carried = null;
const WIDTHS = [1280, 390];
const usedActions = [], resultFindings = [];
const local = u => u.replace(/^https?:\/\/127\.0\.0\.1:\d+/, '');
// Wait for a result to finish: the page stops changing, twice in a row with a pause between (a streamed
// answer can pause while a tool runs), and no "Stop" button is left on screen.
async function settleResult(page) {
  const start = Date.now();
  await settle(page, { timeout: 60000 });
  while (Date.now() - start < 90000) {
    await page.waitForTimeout(1500);
    const busy = await page.evaluate(() => [...document.querySelectorAll('button, [role=button]')].some(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && /^stop( generating| responding| response)?$/i.test((b.innerText || b.getAttribute('aria-label') || '').trim()); })).catch(() => false);
    const calm = await settle(page, { timeout: 15000 });
    if (!busy && calm) return true;
  }
  return false;
}
// The fields on this step, once per field and problem. It only looks: nothing is typed that the plan did not type.
const craftSrc = readFileSync(new URL('./craft-page.js', import.meta.url), 'utf8'), fieldsSeen = new Set();
async function fieldCheck(page, width, n) {
  const res = await page.evaluate(`(() => { ${craftSrc}\n return SHIPRIGHT_CRAFT({ quick: true, fields: true }); })()`).catch(() => null);
  for (const f of res ? res.findings : []) {
    const once = `${width}|${f.kind}|${f.what}`;
    if (fieldsSeen.has(once)) continue;
    fieldsSeen.add(once);
    const shot = `${width}-${String(n).padStart(2, '0')}-${f.kind}-${fieldsSeen.size}.png`;
    await page.locator(`[data-srh="${f.mark}"]`).first().screenshot({ path: join(outDir, shot), timeout: 3000 }).catch(() => null);
    resultFindings.push({ id: `W${resultFindings.length + 1}`, page: page.url(), width, kind: f.kind, what: f.what, group: `${f.kind}|${f.what}`, detail: f.detail, shot: existsSync(join(outDir, shot)) ? shot : `${width}-${String(n).padStart(2, '0')}.png` });
  }
}
// The checks from "open existing results", on the result an owner-approved action just produced.
async function checkResult(page, n, width) {
  for (const w of [width, ...WIDTHS.filter(x => x !== width)]) {
    if (w !== width) { await page.setViewportSize({ width: w, height: w === 390 ? 844 : 800 }); await settle(page, { timeout: 4000 }); }
    const file = `${w}-${String(n).padStart(2, '0')}-result.png`;
    await page.screenshot({ path: join(outDir, file), fullPage: true }).catch(() => null);
    const a = await page.evaluate(analyzeScript({ results: true, only: ['media-not-loaded', 'clipped-text', 'unnamed-action'] })).catch(() => ({ findings: [] }));
    for (const f of a.findings) {
      const shot = `${w}-${String(n).padStart(2, '0')}-result-${f.kind}-${resultFindings.length + 1}.png`;
      if (f.mark) await page.locator(`[data-srv="${f.mark}"]`).first().screenshot({ path: join(outDir, shot), timeout: 5000 }).catch(() => null);
      resultFindings.push({ id: `W${resultFindings.length + 1}`, page: page.url(), width: w, kind: f.kind, what: `After step ${n}: ${f.what}`, group: `${n}|${f.group || f.what}`, detail: f.detail, shot: existsSync(join(outDir, shot)) ? shot : file });
    }
  }
  await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
}
// Does this page take a payment? A card field, or a payment company's own frame.
const PAYMENT = () => { const seen = e => { const r = e.getBoundingClientRect(); return r.width > 20 && r.height > 10 && getComputedStyle(e).visibility !== 'hidden'; };
  return [...document.querySelectorAll('input')].some(e => seen(e) && (/^cc-/.test(e.autocomplete || '') || /card.?(number|no)|cvc|cvv|iban/i.test([e.name, e.id, e.placeholder, e.getAttribute('aria-label')].join(' '))))
    || [...document.querySelectorAll('iframe')].some(f => seen(f) && /stripe|paypal|adyen|braintree|squareup|checkout\.com|klarna/i.test(f.src || '')); };
async function walkAt(opened, startUrl, width) {
  const viewport = { width, height: width === 390 ? 844 : 800 };
  const own = opened.mode === 'profile' ? null : await opened.browser.newContext({ viewport, ...(opened.mode === 'session' ? { storageState: carried || await opened.context.storageState() } : {}) });
  if (own) { viewsOn(own); await guardOutside(own, startUrl, 'walk'); }
  const page = await (own || opened.context).newPage();
  await guardReady(page);
  await page.setViewportSize(viewport);
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', e => errors.push(e.message.slice(0, 300)));
  // After something was typed with the owner's yes, a click without it may press nothing that sends.
  const typed = plan.steps.findIndex(s => s.do === 'fill' && s.owner_said_yes);
  let shut = false, stopped = [];
  if (remote && typed >= 0 && plan.steps.slice(typed).some(s => ['click', 'press'].includes(s.do) && !s.owner_said_yes && !s.test_send)) await page.route('**/*', route => {
    const r = route.request();
    if (!shut || /^(GET|HEAD|OPTIONS)$/.test(r.method()) || COUNTERS.test(r.url())) return route.fallback().catch(() => {});
    stopped.push(r.method());
    return route.abort('blockedbyclient').catch(() => {});
  });
  await page.goto(startUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
  await settle(page);
  const log = [];
  let actions = 0, brokeAt = null, heldAt = null, onceAt = null;
  const shot = async n => { const file = `${width}-${String(n).padStart(2, '0')}.png`; await page.screenshot({ path: join(outDir, file) }); return file; };
  log.push({ n: 0, do: 'start', ok: true, url: page.url(), h1: await h1(page), shot: await shot(0) });
  for (let i = 0; i < plan.steps.length; i++) {
    const s = { ...plan.steps[i] }, n = i + 1;
    // A test that reaches a person is a yes to this one button, with rules of its own.
    if (s.test_send) s.owner_said_yes = true;
    const entry = { n, do: s.do, target: s.text || s.field || s.to || s.key || '', ok: true };
    const held = remote && !s.owner_said_yes && (
      (s.do === 'click' && DANGER.test(s.text || '') && !QUESTION.test((s.text || '').trim())) ||
      ((s.do === 'fill' || s.do === 'select') && !/search|find|filter/i.test(s.field || '')));
    // The owner's limits win over a step's own yes: "yes, but don't ..." holds every step that matches.
    const ruledOut = s.owner_said_yes ? heldBy(limits, [s.text, s.field, s.value, s.option].filter(Boolean).join(' ')) : null;
    if (ruledOut) {
      entry.ok = false; entry.held = true; Object.assign(entry, holdFields(ruledOut));
      entry.error = `held back: ${holdText(ruledOut)}.`;
      log.push(entry); heldAt = n; break;
    }
    if (held) {
      entry.ok = false; entry.held = true; entry.held_by = 'audit'; entry.held_rule = s.do === 'click' ? 'a risky word on a live app needs the owner\'s yes' : 'typing outside a search box on a live app needs the owner\'s yes';
      entry.error = s.do === 'click' ? `held back: "${s.text}" could change the live app. Needs the owner's yes.` : `held back: typing into "${s.field}" in a live app may autosave. Needs the owner's yes.`;
      log.push(entry); heldAt = n; break;
    }
    shut = !s.owner_said_yes && typed >= 0 && i > typed; stopped = [];
    // Owner-approved actions run once, at the first width. Later widths stop here.
    if (s.owner_said_yes && width !== WIDTHS[0]) {
      entry.once = true; entry.note = `not repeated at ${width}: owner-approved actions run once, at ${WIDTHS[0]}. The result was checked at both widths there.`;
      log.push(entry); onceAt = n; break;
    }
    // What this step costs, read before it runs. Set when the step spends.
    let cost = null;
    const priced = async seen => {
      const c = costCheck(seen || { own: '', boxes: [] }, s.text || '', spendCap, spentSoFar);
      if (!c.spends) return;
      entry.cost = c.shown || 'not shown';
      if (!c.ok && !s.cost_ok) {
        entry.held = true; entry.held_cost = true; entry.held_by = 'audit'; entry.held_rule = `the cost rule: ${c.why}`;
        spendHeld.push({ step: n, target: entry.target, shown: c.shown || null, why: c.why, ask: askCost(entry.target, c.why) });
        throw new Error(`held back: "${entry.target}" spends, and ${c.why}. Stop and ask the owner in the chat before you skip it.`);
      }
      cost = c;
    };
    try {
      if (s.do === 'goto') {
        const url = /^https?:/.test(s.to) ? s.to : new URL(s.to, startUrl).href;
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 }); actions++;
      } else if (s.do === 'click') {
        const el = await findClickable(page, s.text);
        if (!el) throw new Error(`nothing visible says "${s.text}"`);
        // Read-only on a live app: links, tabs and openers are clicked. A button that carries work
        // forward is not.
        const kind = remote && !s.owner_said_yes ? await el.evaluate(CLICK_KIND).catch(() => null) : null;
        if (kind && kind.button && !kind.link && !kind.opener && !(PAGER.test((kind.name || s.text || '').trim()) && !kind.posts) && (DANGER.test(s.text || '') || CHANGES.test(kind.name) || CHANGES.test(s.text || '') || kind.posts)) {
          entry.held = true; entry.held_by = 'audit'; entry.held_rule = 'a button that could change data needs the owner\'s yes';
          throw new Error(`held back: "${s.text}" could change data${kind.posts ? ' (it submits a form that posts)' : ''}. Needs the owner's yes.`);
        }
        const last = s.owner_said_yes && !s.test_send && REACHES.test(s.text || '') && log.some(x => x.do === 'fill' && x.ok) && await el.evaluate(e => { const b = e.closest('button, input, [role=button]'); return !!b && (b.type === 'submit' ? !!b.form : false); }).catch(() => false);
        if (last) { entry.held = true; entry.held_by = 'audit'; entry.held_rule = 'one test that reaches a person, marked as a test'; throw new Error(`held back: "${s.text}" sends the form to a person. Put the owner's own words in "test_send" on this step, or stop here.`); }
        if (s.test_send) {
          const pays = await page.evaluate(PAYMENT).catch(() => null), says = log.some(x => x.do === 'fill' && x.ok && /\btest\b/i.test(x.value || ''));
          const why = s.do !== 'click' || typeof s.test_send !== 'string' || !s.test_send.trim() ? 'write the owner\'s own words in "test_send"'
            : sentBefore || testSent ? 'this audit already sent its one test' : pays || SPENDS.test(s.text || '') ? 'this form asks for a payment, and the audit never pays'
              : !says ? 'nothing filled in says TEST, so the person who gets it would take it for real' : null;
          if (why) { entry.held = true; entry.held_by = 'audit'; entry.held_rule = 'one test that reaches a person, marked as a test'; throw new Error(`held back: ${why}.`); }
        }
        // The price of a stay on a booking form is not a cost of the test: nothing is paid here.
        // Nor is it a cost of "Continue" on the way there, as long as nothing on the page takes a payment.
        else if (s.owner_said_yes && !(/^(continue|next|back|previous)\b/i.test((s.text || '').trim()) && !(await page.evaluate(PAYMENT).catch(() => true)))) await priced(await el.evaluate(COST_TEXT, SPENDS.source).catch(() => null));
        await el.click({ timeout: 5000 }); actions++;
        if (s.test_send) testSent = { step: n, target: entry.target, owner_words: s.test_send, filled: log.filter(x => x.do === 'fill' && x.ok).map(x => `${x.target}: ${x.value}`) };
      } else if (s.do === 'fill') {
        const el = await findField(page, s.field);
        if (!el) throw new Error(`no visible field labeled "${s.field}"`);
        await el.fill(String(s.value ?? ''), { timeout: 5000 }); actions++;
        entry.value = String(s.value ?? '');
      } else if (s.do === 'select') {
        const el = await findField(page, s.field);
        if (!el) throw new Error(`no visible field labeled "${s.field}"`);
        await el.selectOption({ label: s.option }, { timeout: 5000 }); actions++;
      } else if (s.do === 'press') {
        if (s.owner_said_yes && /enter|return/i.test(s.key || '')) await priced(await page.evaluate(COST_TEXT_AT_CURSOR).catch(() => null));
        await page.keyboard.press(s.key); actions++;
      } else if (s.do === 'expect') {
        entry.ok = await page.getByText(s.text, { exact: false }).first().isVisible().catch(() => false);
        if (!entry.ok) entry.error = `expected to see "${s.text}"`;
      } else if (s.do === 'note') {
        entry.note = s.text;
      }
    } catch (e) {
      entry.ok = false; entry.error = String(e.message || e).split('\n')[0].slice(0, 200);
    }
    if (s.do !== 'note') await settle(page, { timeout: 6000 });
    if (stopped.length && entry.ok) { entry.ok = false; entry.held = true; entry.held_by = 'audit'; entry.held_rule = 'sending what was typed needs the owner\'s yes'; entry.error = `held back: "${entry.target}" would send the form. It was stopped before anything left.`; }
    if (cost && entry.ok) {
      // It ran: count what it cost. A step the owner cleared by hand carries their words.
      spent.push({ step: n, target: entry.target, shown: cost.shown || null, ...(typeof cost.amount === 'number' ? { amount: cost.amount, unit: cost.unit } : {}), ...(!cost.ok ? { owner_said: String(s.cost_ok), was_unclear: cost.why } : {}) });
      if (typeof cost.amount === 'number') spentSoFar[cost.unit] = (spentSoFar[cost.unit] || 0) + cost.amount;
    }
    if (s.owner_said_yes && entry.ok && ['click', 'fill', 'select', 'press'].includes(s.do)) {
      usedActions.push({ step: n, do: s.do, target: entry.target, ...(s.value !== undefined ? { value: String(s.value) } : {}), ...(s.option !== undefined ? { value: String(s.option) } : {}) });
      // A click or a key press is what sends: wait for the result, then check it at both widths.
      if (s.do === 'click' || s.do === 'press') { entry.result_settled = await settleResult(page); await checkResult(page, n, width); }
    }
    entry.url = page.url(); entry.h1 = await h1(page);
    if (s.do !== 'note') { entry.shot = await shot(n); await fieldCheck(page, width, n); }
    log.push(entry);
    if (entry.held) { heldAt = n; break; }
    if (!entry.ok && s.do !== 'expect') { brokeAt = n; break; }
  }
  if (own && opened.mode === 'session') carried = await own.storageState().catch(() => carried);
  if (own) await own.close(); else await page.close().catch(() => {});
  return { width, actions, broke_at: brokeAt, held_at: heldAt, once_at: onceAt, finished: brokeAt === null && heldAt === null && onceAt === null, steps: log, console_errors: [...new Set(errors)] };
}
const h1 = page => page.locator('h1').first().innerText({ timeout: 1000 }).then(t => t.replace(/\s+/g, ' ').trim().slice(0, 120)).catch(() => '');

let server, startUrl = target;
if (!remote) {
  server = await serve(root);
  const rel = pagePath.startsWith(root) ? pagePath.slice(root.length).split(sep).join('/') : '/' + basename(pagePath);
  startUrl = `http://127.0.0.1:${server.address().port}${rel.startsWith('/') ? rel : '/' + rel}`;
}
const opened = await openContext({ session, profile, name: 'walk', url: landedOn(landed, startUrl) || startUrl });
let runs;
try { runs = [await walkAt(opened, startUrl, 1280), await walkAt(opened, startUrl, 390)]; }
finally { await opened.close(); if (server) server.close(); }

const leads = mergeLeads(resultFindings, WIDTHS, local);
leads.forEach((l, i) => { l.id = `W-${slug.slice(0, 20)}-${i + 1}`; });
const report = { task: plan.task || slug, target, plan: plan.steps, signed_in_with: opened.mode !== 'none' ? opened.label : null, used_actions: usedActions, test_sent: testSent, limits: limits ? { file: limits.file, owner_words: limits.owner_words, held_actions: limits.held.map(h => h.action) } : null, spend: { limit: spendCap, spent, held: spendHeld }, leads, not_followed: notFollowedList(local), widths: Object.fromEntries(runs.map(r => [r.width, r])) };
writeFileSync(join(outDir, 'walk.json'), JSON.stringify(report, null, 2) + '\n');
const [d, p] = runs;
const heldWhy = e => !e ? "needs the owner's yes" : e.held_by === 'owner' ? 'held by the owner\'s limit' : e.held_cost ? 'its cost needs the owner\'s answer' : e.held_action ? `held by the audit's safety rules: ${e.held_rule}` : "needs the owner's yes";
const state = r => r.broke_at ? `broke at step ${r.broke_at}` : r.held_at ? `held back at step ${r.held_at} (${heldWhy(r.steps.find(x => x.n === r.held_at))})` : r.once_at ? `stopped at step ${r.once_at} (owner-approved actions run once, at ${WIDTHS[0]})` : 'finished';
const cell = (r, n) => { const e = r.steps.find(x => x.n === n); if (!e) return 'not reached'; if (e.once) return 'not repeated (done once at 1280)'; return `${e.ok ? 'ok' : (e.held ? 'HELD: ' : 'FAIL: ') + e.error}${e.shot ? ` (${e.shot})` : ''}`; };
const md = [`# Walk: ${report.task}`, '', `Desktop: ${state(d)}, ${d.actions} actions · Phone: ${state(p)}, ${p.actions} actions`, '',
  '| Step | Action | 1280 | 390 |', '| --- | --- | --- | --- |',
  ...plan.steps.map((s, i) => `| ${i + 1} | ${s.do} ${(s.text || s.field || s.to || s.key || '').replace(/\|/g, '/')} | ${cell(d, i + 1)} | ${cell(p, i + 1)} |`)];
if (usedActions.length) md.push('', '## Used as a user (the owner said yes)', '', `${usedActions.length} action(s). List each one in Left behind and count them in the header's "Used as a user: yes (N actions)".`, '', ...usedActions.map(a => `- Step ${a.step}: ${a.do} "${a.target}"${a.value !== undefined ? `, value "${a.value}"` : ''}`));
if (testSent) md.push('', '## The test that was sent', '', `"${testSent.target}" was pressed once, at ${WIDTHS[0]}. The owner said: "${testSent.owner_words}". Tell the owner it is there, how to find it (its name says TEST), and whether it was cancelled. List it in left_behind.`, '', ...testSent.filled.map(x => `- ${x}`));
if (usedActions.length || leads.length) md.push('', '## Result checks (decide each lead in Script leads)', '', '| Lead | Check | What it found | Widths | Screenshot |', '| --- | --- | --- | --- | --- |', ...(leads.length ? leads.map(l => `| ${l.id} | ${l.kind} | ${l.what.replace(/\|/g, '/')} | ${l.widths.join(', ')} | ${l.shot || 'none'} |`) : ['| none | | The result loaded its media, no text was cut off and every action had a name | | |']), '', 'Open the `*-result.png` screenshots too: the checks cannot judge whether the result is right.');
const money = (n, unit) => (unit === 'usd' ? `$${n}` : `${n} ${unit}`);
if (spent.length || spendHeld.length) md.push('', '## What it cost', '', `The owner's limit: ${Object.entries(spendCap).map(([u, n]) => money(n, u)).join(', ')}${limits && limits.spend ? '' : ' (the owner named no other limit, so under $1 or 10 credits, as the first question says)'}.`, '',
  ...spent.map(x => `- Step ${x.step}: "${x.target}" cost ${x.shown || 'an amount the app did not show'}${x.owner_said ? ` (the owner said: "${x.owner_said}")` : ''}. List it in Left behind.`),
  ...spendHeld.map(x => `- Step ${x.step}: "${x.target}" was **held**: ${x.why}. **Stop and ask the owner in the chat before you skip it:** "${x.ask.replace(/"/g, "'")}" On yes, add "cost_ok" with their words to the step and run this walk again. On no, leave the step out and name it in Not verified.`));
md.push(...notFollowedNote(local));
const notes = plan.steps.filter(s => s.do === 'note').map(s => `- ${s.text}`);
if (notes.length) md.push('', '## Notes', '', ...notes);
const errs = [...new Set([...d.console_errors, ...p.console_errors])];
if (errs.length) md.push('', '## Console errors', '', ...errs.map(e => `- ${e}`));
writeFileSync(join(outDir, 'walk.md'), md.join('\n') + '\n');
console.log(`walk: "${report.task}" · 1280 ${state(d)} (${d.actions} actions) · 390 ${state(p)} (${p.actions} actions)${usedActions.length ? ` · used as a user: ${usedActions.length} action(s), ${leads.length} result lead(s)` : ''} · ${outDir}`);
// A held cost is a question, not a skip: print it where the agent reads it.
for (const x of spendHeld) console.log(`walk: STOP. Step ${x.step} was held for its cost. Ask the owner in the chat now, as the last thing on screen, and wait: ${x.ask}\n      On yes: add "cost_ok": "<their words>" to step ${x.step} and run this walk again. On no: leave the step out and name it in Not verified. Never skip it without asking.`);
process.exit(d.broke_at || p.broke_at ? 1 : 0);

#!/usr/bin/env node
// Visit every reachable screen of a local app or URL.
// Usage: node <skill>/scripts/crawl.mjs <index.html|url> --audit <audit> [--signed-out] [--no-emulate] [--out dir] [--json]
//        (older form, still works: [--profile dir] [--session session.json] --out dir)
// --audit:   this audit's folder. The sign-in is read from <audit>/signin.json (written by login.mjs
//            --audit), and the screens go to <audit>/screens. If the app landed on another page after
//            sign-in (signin.json "landed_url"), the crawl starts there too, and follows that page's
//            links first: an app the landing page never links into is still crawled.
// --signed-out: ignore the sign-in, to audit the sign-in, sign-up and reset pages. Writes to
//            <audit>/screens-signed-out.
// --profile: the sign-in window's browser profile (login.mjs prints its path). Use it first: it always
//            holds the newest sign-in, even when the app swaps its sign-in token on every refresh.
// --session: a signed-in session file saved by login.mjs. The fallback when the profile cannot be used.
// With either, the crawl first checks that the app still knows us. If not, it tries the other one once,
// then stops with exit 3 ("The app signed us out"). It never crawls on silently signed out.
// Run one script at a time on a profile.
// Also reports a login wall (every screen asks for a password) and empty screens (little or no data).
// <skill> is the folder that holds SKILL.md.
// Saves full-page shots at 390 and 1280 (capped at 6000px tall), the H1, actions, fields, and console errors.
// The top 800px (desktop) or 844px (phone) of each shot is the first screen a user sees.
// Then loads every screen once more as an emulated iPhone 15 (touch, phone user agent, 393x659 at 3x) and
// saves sNN-iphone.png. It stays in the same page, so the sign-in is not put at risk. --no-emulate skips it.
// Also lists what only a real phone can prove (camera, microphone, speech recognition, downloads,
// notifications, payments): crawl.json "device_features" and "## Test on a real phone" in crawl.md.
// Signs in with a demo account when a login form is offered, on a local app only (a file, localhost or
// 127.0.0.1). Skips accounts that say unapproved or denied, and never presses a button whose name is a
// risky word (DANGER) or something no audit touches (NEVER_TOUCH), or one that is disabled.
// On a live site the crawl presses nothing: a sign-in form there goes through login.mjs (new in 0.11.1).
// A view without an address is a screen too (new in 0.15): after the addresses, the crawl clicks each tab
//            and each navigation item that has no address. When the main content changes, that view is a
//            screen with its own name, pictures and way to get there. The full list goes to
//            <audit>/screens.json: [{ id, name, url, clicks, shots }]. Every other script reads that list.
//            An item with a risky word is not clicked: it is listed under views_held, with the reason.
// --max <n>: the most screens to visit (40). What was left out is listed under not_visited.
// --host-alias <name>: for tests. The browser reaches <name> on this machine (127.0.0.1), so a local
//            server can stand in for a live site with a host name that is not local.
// Needs Node 18+ and Playwright with Chromium.
// If Playwright is missing: prints one install command and exits 2.
import { createRequire } from 'node:module';
import { openContext, loadPlaywright, signInFlags, settle, normUrl, linkPattern, landedOn, auditFolder, uncover, dialogList, dialogNote, dialogsClosed, guardOutside, guardReady, notFollowed, notFollowedList, notFollowedNote, localUrl, DANGER, CHANGES, PAGE_NAME, signsOut, openScrollBox, neverTouch, useLimits, heldBy, holdText, viewUrl, splitView, viewKey, VIEW_ITEMS } from './browser.mjs';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync, existsSync, readFileSync, statSync } from 'node:fs';
import { resolve, join, dirname, extname, sep, basename } from 'node:path';

const require = createRequire(import.meta.url);

const args = process.argv.slice(2);
const target = args.find((a, i) => !a.startsWith('--') && !['--out', '--session', '--profile', '--audit', '--host-alias', '--max', '--limits'].includes(args[i - 1]));
if (!target) {
  console.error('usage: node <skill>/scripts/crawl.mjs <index.html|url> --audit <audit folder> [--signed-out] [--no-emulate] [--out dir] [--profile dir] [--session session.json] [--max 40] [--json] [--host-alias name]');
  process.exit(2);
}
const flag = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const wantJson = args.includes('--json');
const noEmulate = args.includes('--no-emulate');
const hostAlias = flag('--host-alias');
const MAX_SCREENS = Math.max(1, Number(flag('--max')) || 40);
const { session, profile, landed } = signInFlags(args, 'crawl');
const audit = auditFolder(args);
const remote = /^https?:/.test(target);
const pagePath = remote ? null : resolve(target);
if (pagePath && !existsSync(pagePath)) { console.error(`crawl: ${target} not found`); process.exit(2); }
const root = remote ? null : (existsSync(pagePath) && statSync(pagePath).isDirectory() ? pagePath : dirname(pagePath));
const outDir = resolve(flag('--out') || (audit ? join(audit, args.includes('--signed-out') ? 'screens-signed-out' : 'screens') : join(root || '.', 'crawl-out')));
mkdirSync(outDir, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };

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

const errors = [];
function noteError(text) {
  const line = String(text || '').slice(0, 300);
  if (line && !errors.includes(line)) errors.push(line);
}

// ---- Device features: what only a real phone can prove ------------------------------------------
// Camera resolution and frame rate, the microphone, speech recognition, saving a file, push
// notifications and payments depend on the device. No emulator proves them, so the crawl lists where
// the app uses them, ready for "not_seen" in findings.json. Read-only: nothing is clicked.
// A feature needs a control (a button, a link that downloads, a file field, a payment frame) or a call
// in the page's own script. Words in body text are not a feature ("Download our brochure by mail").
const FEATURES = ['camera', 'microphone', 'speech recognition', 'downloads', 'notifications', 'payments'];

// Runs in every page before its own scripts (addInitScript). It only writes down which device APIs the
// page calls while it loads. Each call goes on to the real API with the same arguments, and the page
// gets the real answer.
function watchDeviceCalls() {
  const calls = [];
  try { Object.defineProperty(window, '__srDeviceCalls', { value: calls, enumerable: false }); } catch { return; }
  const note = (name, more) => { try { if (calls.length < 40) calls.push(more ? `${name}:${more}` : name); } catch {} };
  const method = (owner, key, name, describe) => {
    try {
      const real = owner && owner[key];
      if (typeof real !== 'function') return;
      owner[key] = new Proxy(real, { apply(fn, self, a) { let more = ''; try { more = describe ? describe(a) : ''; } catch {} note(name, more); return Reflect.apply(fn, self, a); } });
    } catch {}
  };
  const maker = name => {
    try {
      const real = window[name];
      if (typeof real !== 'function') return;
      const proxy = new Proxy(real, { construct(fn, a, target) { note(name); return Reflect.construct(fn, a, target === proxy ? fn : target); } });
      window[name] = proxy;
    } catch {}
  };
  const wants = a => { const c = a[0] || {}; return [c.video ? 'video' : '', c.audio ? 'audio' : ''].filter(Boolean).join(' '); };
  method(window.MediaDevices && MediaDevices.prototype, 'getUserMedia', 'getUserMedia', wants);
  method(window.Navigator && Navigator.prototype, 'getUserMedia', 'getUserMedia', wants);
  method(window.Navigator && Navigator.prototype, 'webkitGetUserMedia', 'getUserMedia', wants);
  method(window.Notification, 'requestPermission', 'Notification.requestPermission');
  method(window.PushManager && PushManager.prototype, 'subscribe', 'PushManager');
  for (const name of ['MediaRecorder', 'SpeechRecognition', 'webkitSpeechRecognition', 'PaymentRequest']) maker(name);
}

// Runs in the page. Returns the device features of this screen: [{ feature, signals: [{ signal, rank }], quality }].
function readDevice() {
  const shown = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const clean = t => String(t || '').replace(/\s+/g, ' ').trim();
  const found = new Map();
  // Signals are listed controls first (0), then fields and frames (1), then script calls (2). A weak
  // signal (3: a heading, an empty video box) is only listed next to a stronger one.
  const add = (feature, signal, rank = 0) => { const f = found.get(feature) || []; if (!f.some(x => x.signal === signal)) f.push({ signal, rank }); found.set(feature, f); };
  const say = (name, kind) => `${/^([aeio]|u(?!s[ei]|ni|ti))/i.test(name) ? 'an' : 'a'} ${/\s/.test(name) ? `"${name}"` : name} ${kind}`;
  const WORDS = [
    // "Record" alone is a camera or a microphone: the rest of the page decides (see below).
    ['record', /^(start |stop |begin |new )?record(ing)?( (a |an |the |your )?(video|clip|audio|voice|message|memo|take|now|again))?$/i],
    ['camera', /\b(camera|webcam|take (a |your )?(photo|picture|selfie)|scan (a |the |your )?(qr|code|barcode|document|receipt|id)|start (the |your )?video)\b/i],
    ['microphone', /\b(microphone|mic|voice (message|note|memo|mode|chat|call|input)|hold to talk|push to talk|tap to (speak|talk))\b|^(use |start |open )?voice$/i],
    ['speech recognition', /\b(dictate|dictation|speech to text|voice (typing|search))\b/i],
    ['downloads', /\b(download|export)\b/i],
    ['notifications', /\b(notify me|get notified|(enable|allow|turn on|get) (push |browser |desktop )?notifications?|push notifications?)\b/i],
    ['payments', /^(pay|pay now|pay (with|by) .+|pay [$£€]?\d.*|(proceed to |go to |continue to )?check ?out|buy now|place (your |my )?order|complete (your |my )?(purchase|order)|(buy with |pay with )?(apple|google) pay|add (a |new )?(card|payment method))$/i],
  ];
  const kindOf = el => el.matches('[role=switch], [role=checkbox]') ? 'switch' : el.matches('label') ? (el.control && el.control.type === 'radio' ? 'option' : 'switch') : el.matches('[role=tab]') ? 'tab' : el.matches('[role=menuitem]') ? 'menu item' : el.matches('a[href]:not([role=button])') ? 'link' : 'button';
  const controls = [...document.querySelectorAll('button, [role=button], a, summary, input[type=button], input[type=submit], [role=tab], [role=menuitem], [role=switch], [role=checkbox], label')]
    .filter(el => shown(el) && (!el.matches('label') || (el.control && /^(checkbox|radio)$/.test(el.control.type)))).slice(0, 600);
  const said = [], records = [];
  for (const el of controls) {
    const names = [el.innerText, el.value, el.getAttribute('aria-label'), el.getAttribute('title')].map(clean).filter(n => n && n.length <= 60);
    if (names[0]) said.push(names[0]);
    const href = el.getAttribute('href') || '';
    // A link to another screen is not the control itself: a "Record" link in the navigation is on every
    // screen, the Record button on one. A link only counts when it downloads (the download attribute, or
    // a file to point at) or goes to the payment step.
    const place = kindOf(el) === 'link' && !/^(#|javascript:)/i.test(href);
    for (const [feature, re] of WORDS) {
      const name = names.find(n => re.test(n));
      if (!name || (place && feature !== 'downloads' && feature !== 'payments')) continue;
      if (feature === 'downloads' && (/\b(apps?|ios|android|iphone|ipad|mac|macos|windows|linux|desktop|extension|chrome|firefox|safari)\b/i.test(name)
        || (place && !el.hasAttribute('download') && !/\.(pdf|csv|xlsx?|docx?|pptx?|zip|txt|json|xml|ics|vcf|png|jpe?g|gif|webp|svg|mp4|mov|webm|mp3|wav|m4a)([?#]|$)|^(blob|data):/i.test(href)))) continue;
      if (feature === 'record') records.push([say(name, kindOf(el)), 0]);
      else add(feature, say(name, kindOf(el)));
    }
  }
  for (const a of document.querySelectorAll('a[download]')) if (shown(a)) add('downloads', say(clean(a.innerText || a.getAttribute('aria-label')).slice(0, 60) || 'download', 'link'));
  for (const el of document.querySelectorAll('input[type=file], input[capture]')) {
    const accept = (el.getAttribute('accept') || '').toLowerCase(), capture = el.hasAttribute('capture');
    const image = /image|\.(jpe?g|png|heic|webp)/.test(accept), video = /video|\.(mp4|mov|webm)/.test(accept), audio = /audio|\.(mp3|wav|m4a)/.test(accept);
    if (capture) add(audio && !image && !video ? 'microphone' : 'camera', audio && !image && !video ? 'an audio capture field' : 'a camera capture field', 1);
    else if (image || video) add('camera', `a ${image && video ? 'photo or video' : image ? 'photo' : 'video'} upload field`, 1);
    if (!capture && audio) add('microphone', 'an audio upload field', 1);
  }
  const videos = [...document.querySelectorAll('video')];
  if (videos.some(v => !v.getAttribute('src') && !v.currentSrc && !v.querySelector('source'))) add('camera', 'an empty video box (a live preview)', 3);
  for (const f of document.querySelectorAll('iframe')) {
    const m = `${f.getAttribute('src') || ''} ${f.getAttribute('name') || ''} ${f.getAttribute('title') || ''}`.match(/stripe|paypal|braintree|adyen|squareup|razorpay|paddle|klarna|mollie|payment/i);
    if (m && shown(f) && f.getBoundingClientRect().height >= 20) add('payments', `a payment frame (${m[0].toLowerCase()})`, 1);
  }
  if ([...document.querySelectorAll('input[autocomplete^="cc-" i]')].some(shown)) add('payments', 'a card number field', 1);
  // The page's own script text, and the calls it made while loading (watchDeviceCalls).
  const code = [...document.scripts].filter(s => !s.src && /^(|module|text\/javascript|application\/javascript)$/i.test(s.type || '')).map(s => s.textContent || '').join('\n').slice(0, 2000000);
  const called = (window.__srDeviceCalls || []).splice(0);
  const api = (names, re, label) => names.some(n => called.some(c => c.split(':')[0] === n)) ? `${label} (called on load)` : re.test(code) ? label : null;
  const gum = { seen: /getUserMedia/.test(code), called: false, video: false, audio: false };
  for (const c of called.filter(c => c.startsWith('getUserMedia'))) { gum.seen = gum.called = true; gum.video = gum.video || /video/.test(c); gum.audio = gum.audio || /audio/.test(c); }
  for (const m of code.matchAll(/getUserMedia\s*\(([\s\S]{0,300})/g)) { gum.video = gum.video || /video\s*:(?!\s*false)/.test(m[1]); gum.audio = gum.audio || /audio\s*:(?!\s*false)/.test(m[1]); }
  if (gum.seen) {
    const signal = gum.called ? 'getUserMedia (called on load)' : 'getUserMedia';
    if (gum.video || !gum.audio) add('camera', signal, 2);
    if (gum.audio) add('microphone', signal, 2);
  }
  const recorder = api(['MediaRecorder'], /\bMediaRecorder\b/, 'MediaRecorder');
  if (recorder) records.push([recorder, 2]);
  const speech = api(['SpeechRecognition', 'webkitSpeechRecognition'], /SpeechRecognition\b/, 'SpeechRecognition');
  if (speech) add('speech recognition', speech, 2);
  const ask = api(['Notification.requestPermission'], /Notification\s*\.\s*requestPermission/, 'Notification.requestPermission');
  if (ask) add('notifications', ask, 2);
  const push = api(['PushManager'], /\bPushManager\b|pushManager\s*\.\s*subscribe/, 'PushManager');
  if (push) add('notifications', push, 2);
  const pay = api(['PaymentRequest'], /\bPaymentRequest\b|\bApplePaySession\b/, 'PaymentRequest');
  if (pay) add('payments', pay, 2);
  // Headings and option texts say what a bare "Record" is for.
  const heads = [...document.querySelectorAll('h1, h2, h3')].filter(shown).map(h => clean(h.innerText).slice(0, 60)).filter(Boolean).slice(0, 30);
  const options = [...document.querySelectorAll('option, [role=option], [role=radio], [role=menuitemradio], [role=menuitem], [role=tab], button, [role=button], label, [class*="chip" i], [class*="pill" i], [class*="segment" i]')].map(el => clean(el.textContent)).filter(t => t && t.length <= 40);
  const words = [...said, ...heads, ...options].join(' | ');
  const videoHint = videos.length > 0 || gum.video || /\b(video|camera|webcam|clip|fps|\d{3,4}p|4k)\b/i.test(words);
  const audioHint = !!document.querySelector('audio') || /\b(audio|voice|microphone|mic|podcast|memo|dictat\w*)\b/i.test(words);
  for (const [signal, rank] of records) add(videoHint || !audioHint ? 'camera' : 'microphone', signal, rank);
  for (const h of heads) for (const [feature, re] of WORDS) if (feature !== 'record' && re.test(h)) add(feature, `the heading "${h}"`, 3);
  // A quality setting, by name: "1080p 60fps", "4K", "30 fps".
  const quality = [];
  for (const t of options) {
    const r = t.match(/\b(8k|4k|2160p|1440p|1080p|720p|480p|360p)\b/i), f = t.match(/\b(\d{2,3}) ?fps\b/i);
    const q = [r && r[1].toLowerCase().replace('k', 'K'), f && `${f[1]}fps`].filter(Boolean).join(' ');
    if (q && !quality.includes(q)) quality.push(q);
  }
  const out = [...found].filter(([, f]) => f.some(x => x.rank < 3)).map(([feature, f]) => ({ feature, signals: f.sort((a, b) => a.rank - b.rank).slice(0, 6) }));
  const owner = out.find(d => d.feature === 'camera') || out.find(d => d.feature === 'downloads');
  if (owner && quality.length) owner.quality = quality.slice(0, 12);
  return out;
}
// Keep what a second read of the same screen adds (the emulated phone may show controls desktop hides).
function mergeDevice(screen, list) {
  screen.device ||= [];
  for (const d of list || []) {
    const have = screen.device.find(x => x.feature === d.feature);
    if (!have) { screen.device.push(d); continue; }
    for (const x of d.signals) if (!have.signals.some(y => y.signal === x.signal)) have.signals.push(x);
    if (d.quality) have.quality = [...new Set([...(have.quality || []), ...d.quality])];
  }
}
// Highest setting first: it is the one most likely to break on a real phone.
const qualityRank = q => { const r = q.match(/(\d+)p|(\d)K/), f = q.match(/(\d+)fps/); return (r ? (r[2] ? Number(r[2]) * 540 : Number(r[1])) : 0) * 1000 + (f ? Number(f[1]) : 0); };
function topQuality(list) {
  const both = list.find(q => /\d[pK]/.test(q) && /fps/.test(q));
  return both || [list.find(q => !/fps/.test(q)), list.find(q => /^\d+fps$/.test(q))].filter(Boolean).join(' ');
}
const TRY = {
  camera: (signals, q) => signals.every(s => /(upload|capture) field|heading|video box/.test(s))
    ? 'take a photo or a video from the upload field on a real phone and check that it arrives the right way up. No emulator opens the real camera.'
    : `record 30 seconds${q ? ` at ${q}` : ''} on a real phone, then play it back. No emulator proves resolution or frame rate.`,
  microphone: () => 'allow the microphone on a real phone, record 30 seconds and play it back. No emulator proves the permission prompt or the sound.',
  'speech recognition': () => 'dictate two sentences on a real phone, in Safari and in Chrome. Some phone browsers have no speech recognition.',
  downloads: (signals, q) => `download a file${q ? ` at ${q}` : ''} on a real phone, then find it and open it. No emulator saves a file the way a phone does.`,
  notifications: () => 'turn on notifications on a real phone and send one while the app is closed. On an iPhone they only work after Add to Home Screen.',
  payments: () => 'go to the payment step on a real phone and check the wallet button, card autofill and the bank approval step. No emulator shows them. Pay only with a test card or the owner\'s yes.',
};
function deviceFeatures(screens) {
  return FEATURES.map(feature => {
    const on = screens.filter(s => (s.device || []).some(d => d.feature === feature));
    if (!on.length) return null;
    const parts = on.map(s => s.device.find(d => d.feature === feature));
    // Controls first, whatever screen they are on: the first signal is the one crawl.md names.
    const signals = [...new Set(parts.flatMap(d => d.signals).sort((a, b) => a.rank - b.rank).map(x => x.signal))];
    const quality = [...new Set(parts.flatMap(d => d.quality || []))].sort((a, b) => qualityRank(b) - qualityRank(a));
    const withFirst = on.filter((s, i) => parts[i].signals.some(x => x.signal === signals[0])).map(s => s.id);
    return { feature, screens: on.map(s => s.id), signals, ...(quality.length ? { quality } : {}), try: TRY[feature](signals, topQuality(quality)), withFirst };
  }).filter(Boolean);
}
// One line per feature for crawl.md: "- Camera (Record on s02): record 30 seconds at 1080p 60fps on a real phone, ..."
function deviceLine(f) {
  const control = f.signals[0].match(/^an? "?(.+?)"? (button|link|switch|tab|menu item|option)$/);
  const short = ids => ids.length > 4 ? `${ids.slice(0, 3).join(', ')} and ${ids.length - 3} more` : ids.join(', ');
  const rest = f.screens.filter(id => !f.withFirst.includes(id));
  const where = short(f.withFirst) + (rest.length ? `, also ${short(rest)}` : '');
  const others = (f.quality || []).filter(q => q !== topQuality(f.quality));
  return `- ${f.feature[0].toUpperCase()}${f.feature.slice(1)} (${control ? control[1] : f.signals[0]} on ${where}): ${f.try}${others.length && / at /.test(f.try) ? ` Other settings seen: ${others.join(', ')}.` : ''}`;
}

// The words of the main content, line by line, without the navigation: how a new view is told from the old one.
const MAIN_LINES = () => {
  const main = document.querySelector('main, [role=main]') || document.body;
  if (!main) return [];
  const skip = [...document.querySelectorAll('nav, aside, [role=navigation], [role=tablist], [class*=sidebar i], script, style')].filter(el => !el.contains(main));
  const out = [];
  const walk = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n && out.length < 2000; n = walk.nextNode()) {
    const t = n.textContent.replace(/\s+/g, ' ').trim(), el = n.parentElement;
    if (!t || !el || skip.some(x => x.contains(el))) continue;
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none') out.push(t.replace(/\d+/g, '#'));
  }
  // A picture, a field or a drawing is content too, even with no words.
  for (const el of main.querySelectorAll('img, canvas, video, iframe, input, textarea, select')) { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && !skip.some(x => x.contains(el))) out.push(`<${el.tagName.toLowerCase()} ${el.getAttribute('src') || el.getAttribute('name') || el.getAttribute('placeholder') || el.id || ''}>`); }
  return out;
};
// Another view: 2 or more new lines that make up a third of what is shown now, or nearly all of it gone.
const fresh = (before, after) => { const had = new Set(before); return [...new Set(after)].filter(l => !had.has(l)); };
const isNewView = (before, after) => { const n = fresh(before, after).length, all = new Set(after).size; return (n >= 2 && n / all >= 0.3) || (n === 1 && all <= 3 && fresh(after, before).length >= 1); };
const sameView = (a, b) => { const A = new Set(a), B = new Set(b); if (!A.size && !B.size) return true; const both = [...A].filter(x => B.has(x)).length; return both / (A.size + B.size - both) >= 0.9; };

const MAX_SHOT_PX = 6000;
async function snapshot(page, id, signedIn) {
  // Read every screen at desktop width; the phone screenshot below would otherwise leave the next read at 390.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(100);
  const facts = await page.evaluate(() => {
    const vis = el => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };
    const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    const h1 = text(document.querySelector('h1') || document.body).slice(0, 180);
    const h2 = text(document.querySelector('h2') || { innerText: '' }).slice(0, 180);
    const actions = [...document.querySelectorAll('a,button')].filter(vis).map(el => text(el)).filter(Boolean).slice(0, 40);
    const fields = [...document.querySelectorAll('input,select,textarea')].filter(vis).map(el => el.getAttribute('name') || el.getAttribute('aria-label') || el.id || el.type || 'field').slice(0, 40);
    // "#pricing" that points at a part of this page that is already in view is a jump, not a screen.
    const jump = href => { if (!/^#[^/!]/.test(href)) return false; let el = null; try { el = document.getElementById(decodeURIComponent(href.slice(1))); } catch {} return !!el && vis(el); };
    const links = [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')).filter(h => h && !jump(h));
    const linkLabels = [...document.querySelectorAll('a[href]')].filter(vis).map(a => ({ text: text(a), href: a.href })).filter(x => x.text);
    const password = [...document.querySelectorAll('input[type=password]')].some(vis);
    const main = document.querySelector('main') || document.body;
    const empty = /\b(no ([\w-]+ ){0,3}(yet|found)|nothing (here|yet)|get started|create your first|you (don't|do not) have any|is empty)\b/i.test(text(main));
    return { h1, h2, actions, fields, links, linkLabels, password, empty, title: document.title, hadH1: !!document.querySelector('h1'), shownH1: text([...document.querySelectorAll('h1')].find(vis) || { innerText: '' }).slice(0, 180) };
  });
  const device = await page.evaluate(readDevice).catch(() => []);
  const lines = await page.evaluate(MAIN_LINES).catch(() => []);
  const groups = await page.evaluate(VIEW_ITEMS).catch(() => []);
  const route = new URL(page.url()).hash || '(no hash)';
  const shot = {};
  for (const vp of [{ name: 'desktop', width: 1280, height: 800 }, { name: 'phone', width: 390, height: 844 }]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const file = `${id}-${vp.name}.png`;
    // The whole page, not just the first screen: long pages (landing pages, lists) hide most of their
    // problems below the fold. Capped at 6000px so a 20,000px list does not make a 3 MB image.
    // The top ${vp.height}px of each image is what a user sees before scrolling.
    await page.waitForTimeout(150);
    const close = await openScrollBox(page, vp, MAX_SHOT_PX);
    const full = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0)).catch(() => vp.height);
    const height = Math.min(full, MAX_SHOT_PX);
    await page.screenshot({ path: join(outDir, file), fullPage: true, clip: { x: 0, y: 0, width: vp.width, height } }).catch(() => page.screenshot({ path: join(outDir, file) }));
    await close();
    shot[vp.name] = file;
    shot[`${vp.name}_page_height`] = full;
  }
  return { id, url: page.url(), route, signed_in: signedIn || usingSignIn, title: facts.title, h1: facts.h1, shown_h1: facts.shownH1, h2: facts.h2, actions: facts.actions, fields: facts.fields, links: facts.links, link_labels: facts.linkLabels, asks_password: facts.password, looks_empty: facts.empty, shots: shot, console_errors: errors.slice(), device, had_h1: facts.hadH1, lines, groups };
}

// ---- The emulated phone --------------------------------------------------------------------------
// A third look at every screen, as an iPhone 15: touch, the phone's user agent, 393x659 at 3x.
// It runs after the crawl, so nothing the crawl recorded changes. Each screen is loaded once more (a GET
// of a page the crawl already loaded), nothing is clicked, and the picture is saved as sNN-iphone.png.
// It stays in the crawl's own page: many apps swap their sign-in token on every refresh, so a second
// browser context made from a copy of the cookies can end the sign-in of the first. The page is switched
// to a phone with CDP, and switched back at the end. Only a browser with no CDP (WebKit) gets a second
// context, and never when the sign-in profile is in use.
// The picture is in CSS pixels (393 wide, not 1179), capped like the others. Its top 659px is the first screen.
const PHONE = 'iPhone 15';
const phone = { device: PHONE, how: noEmulate ? 'skipped (--no-emulate)' : 'did not run', screens: 0, notes: [] };
const phoneDevice = () => loadPlaywright('crawl').devices[PHONE];
// Switch the page to the phone. Returns the CDP session, or null when this browser has none.
async function phoneOn(page, device) {
  let cdp = null;
  try { cdp = await page.context().newCDPSession(page); } catch { return null; }
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: device.viewport.width, height: device.viewport.height, deviceScaleFactor: device.deviceScaleFactor, mobile: !!device.isMobile, screenWidth: device.screen.width, screenHeight: device.screen.height, screenOrientation: { angle: 0, type: 'portraitPrimary' } });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: !!device.hasTouch, maxTouchPoints: 5 });
  await cdp.send('Emulation.setUserAgentOverride', { userAgent: device.userAgent, platform: 'iPhone' });
  return cdp;
}
// Clear the phone and put the viewport back, so whatever runs next in this page is a desktop again.
async function phoneOff(page, cdp, viewport = { width: 1280, height: 800 }) {
  await cdp.send('Emulation.clearDeviceMetricsOverride').catch(() => {});
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false }).catch(() => {});
  await cdp.send('Emulation.setUserAgentOverride', { userAgent: '' }).catch(() => {});
  await cdp.detach().catch(() => {});
  // Clearing the phone also clears the viewport Playwright had set, and Playwright only sends a viewport
  // that differs from the one it set last. So set another one first.
  await page.setViewportSize({ width: viewport.width, height: viewport.height + 1 }).catch(() => {});
  await page.setViewportSize(viewport).catch(() => {});
  const back = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, phone: navigator.maxTouchPoints > 0 || /iPhone/.test(navigator.userAgent) })).catch(() => null);
  phone.desktop_restored = phone.desktop_restored !== false && !!back && back.w === viewport.width && back.h === viewport.height && !back.phone;
  if (!phone.desktop_restored && !phone.notes.some(n => /switched back/.test(n))) phone.notes.push('The page could not be switched back to a desktop after the emulated pass.');
}
// Look at the page that is on screen as a phone and save its picture. Nothing is loaded or clicked here.
// `odd` collects what is said once for several screens. Returns false when the pass has to stop.
async function phoneShot(view, cdp, device, s, odd) {
  const { width, height } = device.viewport;
  const local = u => { try { const x = new URL(u); return x.origin === new URL(startUrl).origin ? x.pathname + x.search + x.hash : u; } catch { return u; } };
  const place = u => { try { const x = new URL(u); return x.origin + x.pathname.replace(/\/+$/, '') + x.hash; } catch { return u; } };
  const read = () => view.evaluate(([deviceWidth, deviceHeight]) => {
    const shown = el => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el); return r.width > 40 && r.height > 40 && st.visibility !== 'hidden' && st.display !== 'none'; };
    const dialog = [...document.querySelectorAll('[role=dialog], [role=alertdialog], [aria-modal=true], dialog[open]')].filter(shown).pop();
    const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    // The width the page is laid out at: the phone's own width, or 980 when the page sets no viewport.
    // Not innerWidth: a phone browser widens that to fit a page that is too wide, which hides the
    // overflow, and makes the page look taller than it is.
    const w = document.documentElement.clientWidth || innerWidth;
    const full = Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0);
    const h1 = document.querySelector('h1');
    return {
      w, full: innerWidth > w + 2 ? Math.max(document.documentElement.offsetHeight, document.body?.scrollHeight || 0, Math.round(deviceHeight * w / deviceWidth)) : full,
      wide: document.documentElement.scrollWidth > w + 2,
      meta: !!document.querySelector('meta[name=viewport]'),
      phone: (navigator.maxTouchPoints > 0 || 'ontouchstart' in window) && /iPhone/.test(navigator.userAgent),
      password: [...document.querySelectorAll('input[type=password]')].some(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }),
      h1: h1 ? text(h1).slice(0, 180) : null,
      dialog: dialog && !dialog.querySelector('input[type=password]') ? (dialog.getAttribute('aria-label') || text(dialog.querySelector('h1, h2, h3, [role=heading]') || dialog)).slice(0, 60) : null,
    };
  }, [width, height]);
  let state = await read();
  if (!state.phone) { phone.notes.push(`${s.id} was not seen as a phone (the browser dropped the phone settings). No ${PHONE} shot.`); return true; }
  // The sign-in comes first. An app that asks for a password once it sees the phone is left alone.
  if (usingSignIn && state.password && !s.asks_password) {
    phone.notes.push(`${s.id} asks for a password on the phone, and did not at 1280. The emulated pass stopped there, so the sign-in is not put at risk: ${s.id} and the screens after it have no ${PHONE} shot.`);
    return false;
  }
  if (state.dialog) {
    // The dialog the crawl closed came back with the reload. Escape only: nothing is clicked here.
    await view.keyboard.press('Escape').catch(() => {});
    await view.waitForTimeout(350);
    const title = state.dialog;
    state = await read();
    if (state.dialog === title) phone.notes.push(`${s.id}: the "${title}" dialog covers the page in the ${PHONE} shot (Escape did not close it, and nothing is clicked in this pass).`);
    else dialogsClosed.push({ page: view.url(), dialog: title, how: `Escape (again, for the ${PHONE} shot)` });
  }
  if (place(view.url()) !== place(s.url)) phone.notes.push(`${s.id} loads ${local(view.url())} on a phone`);
  else if (state.password !== s.asks_password) phone.notes.push(`${s.id} ${state.password ? 'asks for a password' : 'does not ask for a password'} on the phone, unlike at 1280: its ${PHONE} shot shows another state of the page.`);
  else if (s.had_h1 && state.h1 !== null && state.h1 !== s.h1) odd.heading.push(`${s.id} ("${state.h1.slice(0, 40)}", not "${s.h1.slice(0, 40)}")`);
  if (state.w > width + 2) odd.shrunk.push({ id: s.id, w: state.w, meta: state.meta });
  s.sideways_scroll = state.wide;
  mergeDevice(s, await view.evaluate(readDevice).catch(() => []));
  const file = `${s.id}-iphone.png`;
  const clip = { x: 0, y: 0, width: state.w, height: Math.max(1, Math.min(state.full, MAX_SHOT_PX)) };
  if (cdp) {
    // Not page.screenshot: it puts Playwright's own 1280 viewport back. The scale turns device
    // pixels (3 per CSS pixel) into an image that is as wide as the phone's screen.
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...clip, scale: width / (state.w * device.deviceScaleFactor) } });
    writeFileSync(join(outDir, file), Buffer.from(data, 'base64'));
  } else await view.screenshot({ path: join(outDir, file), fullPage: true, clip, scale: 'css' }).catch(() => view.screenshot({ path: join(outDir, file), scale: 'css' }));
  s.shots.iphone = file;
  s.shots.iphone_page_height = state.full;
  phone.screens += 1;
  return true;
}
const oddNotes = odd => {
  if (odd.heading.length) phone.notes.push(`The phone shows another heading than 1280 did on ${odd.heading.join(', ')}. Check that these ${PHONE} shots are the same screens.`);
  if (odd.shrunk.length) phone.notes.push(`${odd.shrunk.map(x => x.id).join(', ')}: laid out ${[...new Set(odd.shrunk.map(x => x.w))].join(' or ')}px wide and shrunk to fit the phone${odd.shrunk.every(x => !x.meta) ? ' (no viewport meta tag)' : ''}. Text that small is hard to read on a real phone.`);
};
// The first page, before a demo sign-in form is pressed: afterwards the sign-in page cannot be reached
// again without signing out. The page is switched to a phone as it is, with no reload, and switched back.
async function phoneBeforeSignIn(page, s) {
  const device = phoneDevice(), was = page.viewportSize();
  const cdp = device ? await phoneOn(page, device).catch(() => null) : null;
  if (!cdp) return;
  const odd = { heading: [], shrunk: [] };
  try {
    await page.waitForTimeout(300);
    await phoneShot(page, cdp, device, s, odd);
    if (s.shots.iphone) phone.notes.push(`${s.id} was switched to a phone without a reload, before the demo sign-in was pressed.`);
    oddNotes(odd);
  } finally { await phoneOff(page, cdp, was || undefined); }
}
// reload: false when a demo sign-in was pressed in this page. A reload could undo it, so the screens
// are switched to a phone as they are, and only a link to another document is a page load.
async function phonePass(page, screens, { reload = true } = {}) {
  const device = phoneDevice();
  if (!device) { phone.notes.push(`This Playwright has no ${PHONE} settings.`); return; }
  const { width, height } = device.viewport;
  phone.viewport = `${width}x${height}`;
  const doc = u => u.split('#')[0];
  const seenBefore = errors.length;
  let second = null, view = page;
  const cdp = await phoneOn(page, device);
  try {
    if (cdp) phone.how = `the crawl's own page, switched to a phone with CDP (${width}x${height} at ${device.deviceScaleFactor}x, touch, phone user agent)`;
    else if (opened.mode !== 'profile' && opened.browser) {
      // Cookies and saved data come from the live context, not the session file: they are newer.
      second = await opened.browser.newContext({ ...device, storageState: await opened.context.storageState().catch(() => undefined) });
      // The second context gets the same guard: no sign-in page on another site is opened in it either.
      await guardOutside(second, startUrl, 'crawl');
      view = await second.newPage();
      await guardReady(view);
      view.on('console', msg => { if (msg.type() === 'error') noteError(msg.text()); });
      view.on('pageerror', err => noteError(err.message));
      phone.how = 'a second browser context set up as a phone (this browser has no CDP)';
    } else {
      phone.notes.push('This browser has no CDP, and a second context would put the sign-in at risk. No emulated phone shots.');
      return;
    }
    if (!reload && cdp) phone.notes.push('A demo sign-in was pressed in this page, and a reload could undo it. The screens were switched to a phone without a reload.');
    const odd = { heading: [], shrunk: [] };
    let asPhone = null; // the document (URL without its hash) that was loaded as a phone
    for (const s of screens.filter(x => !x.shots.iphone)) {
      try {
        // A URL that differs only in its hash is not a page load. The document is loaded again once, so
        // the app sees the phone: one extra page load per screen at most.
        const hashOnly = doc(view.url()) === doc(s.url) && (view.url() === s.url || s.url.includes('#'));
        if (!hashOnly) await view.goto(s.url, { waitUntil: 'domcontentloaded', timeout: 15000 });
        else {
          if (view.url() !== s.url) await view.goto(s.url, { waitUntil: 'domcontentloaded', timeout: 15000 });
          if (reload && asPhone !== doc(view.url()) && !splitView(s.url).clicks.length) await view.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
        }
        asPhone = doc(view.url());
        await settle(view, { timeout: s.settled === false ? 3000 : 10000 });
        if (!await phoneShot(view, cdp, device, s, odd)) break;
      } catch (e) {
        phone.notes.push(`${s.id} did not load on the phone: ${String(e.message || e).split('\n')[0].slice(0, 120)}`);
      }
    }
    oddNotes(odd);
  } finally {
    if (cdp) await phoneOff(page, cdp);
    if (second) await second.close().catch(() => {});
  }
  const phoneOnly = errors.slice(seenBefore);
  if (phoneOnly.length) phone.console_errors = phoneOnly.slice(0, 10);
}

// The demo sign-in: { pressed, button, why }. It presses only on a local app, and never a button that is
// disabled, has a risky word (DANGER) or touches what no audit may (NEVER_TOUCH). A live site gets
// nothing pressed, whatever the button says: there a sign-in goes through login.mjs.
const DEMO_BUTTON = 'form[data-form="login"] button, form button[type="submit"]';
async function signIn(page) {
  const has = await page.locator('form[data-form="login"], form').count();
  if (!has) return { pressed: false, button: null, why: 'no form' };
  const button = page.locator(DEMO_BUTTON).first();
  if (!(await button.count())) return { pressed: false, button: null, why: 'no button in the form' };
  const name = (await button.evaluate(b => (b.innerText || b.value || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()).catch(() => '')).slice(0, 60);
  if (!localUrl(page.url())) return { pressed: false, button: name, why: 'a live site: the crawl presses nothing there. Sign in with login.mjs' };
  if (DANGER.test(name)) return { pressed: false, button: name, why: 'a risky word' };
  const never = neverTouch(name);
  if (never) return { pressed: false, button: name, why: `never touched: ${never}` };
  if (await button.isDisabled().catch(() => true)) return { pressed: false, button: name, why: 'disabled' };
  const select = page.locator('select[name="account"]');
  if (await select.count()) {
    const options = await select.locator('option').evaluateAll(nodes => nodes.map(n => ({ value: n.value, text: n.textContent || '' })));
    const pick = options.find(o => !/unapproved|denied|not approved/i.test(o.text)) || options[0];
    if (pick) await select.selectOption(pick.value);
  }
  await button.click({ timeout: 5000 });
  await page.waitForTimeout(400);
  return { pressed: true, button: name, why: 'a demo sign-in on a local app' };
}

function sameApp(href, base) {
  if (!href || href.startsWith('mailto:') || href.startsWith('javascript:')) return false;
  if (href.startsWith('#')) return true;
  try {
    const url = new URL(href, base);
    const origin = new URL(base);
    return url.origin === origin.origin;
  } catch { return false; }
}

let server;
let startUrl = target;
if (!remote) {
  server = await serve(root);
  const port = server.address().port;
  const rel = pagePath.startsWith(root) ? pagePath.slice(root.length).split(sep).join('/') : '/' + basename(pagePath);
  startUrl = `http://127.0.0.1:${port}${rel.startsWith('/') ? rel : '/' + rel}`;
}
// Opens the browser and, with --profile or --session, checks that the app still knows us (exit 3 if not).
// With a landing page from signin.json, check the sign-in there: a public start page looks the same
// signed in or out, so it cannot tell us whether the app still knows us.
const landedUrl = landedOn(landed, startUrl);
const opened = await openContext({ session, profile, name: 'crawl', url: landedUrl || startUrl,
  launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(hostAlias ? [`--host-resolver-rules=MAP ${hostAlias} 127.0.0.1`] : [])] } });
const usingSignIn = opened.mode !== 'none';
const page = opened.page;
page.on('console', msg => { if (msg.type() === 'error') noteError(msg.text()); });
page.on('pageerror', err => noteError(err.message));
// From here on every page load notes the device APIs it calls (camera, notifications, payments).
await opened.context.addInitScript(watchDeviceCalls).catch(() => {});

const screens = [];
let demo = { pressed: false, button: null, why: 'not tried' };
const seen = new Set();
const itemLists = new Map();
const PER_LIST = 3; // one list is one kind of screen: samples.mjs opens more of it
const viewsHeld = [], notVisited = [];
let signInLost = false;
const limits = useLimits(args, outDir, 'crawl');
try {
  await page.goto(startUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
  let settled = await settle(page);
  await uncover(page, 'crawl'); // a "What's new" dialog over the page: Escape first, then X, then OK
  screens.push({ ...(await snapshot(page, 's01', false)), settled });
  // The demo sign-in is for local sample apps. Never press a form's button when we came in signed in,
  // and never on a live site (signIn says why it did not press).
  const demoForm = !usingSignIn && localUrl(page.url()) && await page.locator('form[data-form="login"], form').count() > 0 && await page.locator(DEMO_BUTTON).count() > 0;
  if (demoForm && !noEmulate) await phoneBeforeSignIn(page, screens[0]).catch(() => {});
  demo = usingSignIn ? { pressed: false, button: null, why: 'came in signed in' } : await signIn(page).catch(e => ({ pressed: false, button: null, why: `could not press: ${String(e.message || e).split('\n')[0].slice(0, 120)}` }));
  const did = demo.pressed;
  if (did) { settled = await settle(page); screens.push({ ...(await snapshot(page, 's02', true)), settled }); }
  const queue = [];
  // Pages inside the app come first: where the app landed after sign-in, and every link found from there.
  // In-app places, then in-app items, then the public places, then the public items.
  const first = [], firstItems = [], inApp = new Set();
  // A list of items ("/chat/abc", "/chat/xyz", 40 more) is one kind of screen. Places (Settings,
  // Library) are visited first, then up to PER_LIST items of each list, so a long history does not use
  // up the crawl before it reaches Settings. samples.mjs opens more of each list.
  const itemQueue = [];
  const pushLinks = (links, fromApp = false) => {
    for (const href of links || []) {
      if (!sameApp(href, page.url()) || signsOut(new URL(href, page.url()).href)) continue;
      const abs = normUrl(new URL(href, page.url()).href);
      if (seen.has(abs) || queue.includes(abs) || itemQueue.includes(abs) || first.includes(abs) || firstItems.includes(abs)) continue;
      const pat = linkPattern(abs);
      if (!pat) { if (fromApp) { first.push(abs); inApp.add(abs); } else queue.push(abs); continue; }
      const list = itemLists.get(pat) || { pattern: pat.replace(/^https?:\/\/[^/]+/, ''), links: new Set(), crawled: 0 };
      itemLists.set(pat, list);
      if (list.links.has(abs)) continue;
      list.links.add(abs);
      if (list.crawled >= PER_LIST) continue;
      list.crawled++;
      if (fromApp) { firstItems.push(abs); inApp.add(abs); } else itemQueue.push(abs);
    }
  };
  seen.add(normUrl(page.url()));
  for (const s of screens) { seen.add(normUrl(s.url)); pushLinks(s.links); }
  if (landedUrl && !seen.has(normUrl(landedUrl))) { first.push(normUrl(landedUrl)); inApp.add(normUrl(landedUrl)); }
  let n = screens.length;
  const expected = new Map(); // an address a click led to -> the content it showed, and the clicks
  const waiting = () => first.length || firstItems.length || queue.length || itemQueue.length;
  const drain = async () => {
    while (waiting() && n < MAX_SCREENS) {
      let next = first.length ? first.shift() : firstItems.length ? firstItems.shift() : queue.length ? queue.shift() : itemQueue.shift();
      if (seen.has(next)) continue;
      seen.add(next);
      // A link that leads to a sign-in page on another site is stopped by the guard in browser.mjs: the
      // page stays where it was, the link is listed under not_followed, and the crawl goes on.
      const stopped = notFollowed.length;
      try { await page.goto(next, { waitUntil: 'domcontentloaded', timeout: 15000 }); }
      catch (e) { if (notFollowed.length > stopped) continue; notVisited.push({ url: next, why: `could not load: ${String(e.message || e).split('\n')[0].slice(0, 120)}` }); continue; }
      if (notFollowed.length > stopped) continue;
      settled = await settle(page);
      await uncover(page, 'crawl');
      // A click changed the address, but opening that address shows something else: the clicks are the way in.
      const want = expected.get(next);
      if (want && !sameView(want.lines, await page.evaluate(MAIN_LINES).catch(() => want.lines))) {
        await page.goto(viewUrl(want.url, want.clicks), { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
        settled = await settle(page);
      }
      // "/" and "/#/orders" are one screen when the app opens on orders: the same page, word for word.
      const bare = u => u.split('#')[0], lines = /#\//.test(next) ? await page.evaluate(MAIN_LINES).catch(() => []) : [];
      if (lines.length > 2 && screens.some(s => !s.url.includes('#') && bare(s.url) === bare(next) && s.lines && [...s.lines].sort().join('\n') === [...lines].sort().join('\n'))) continue;
      n += 1;
      const shot = { ...(await snapshot(page, `s${String(n).padStart(2, '0')}`, true)), settled, ...(want ? { name: want.clicks[want.clicks.length - 1] } : {}) };
      screens.push(shot);
      // A redirect inside the app (/app to /app/home) is still inside the app.
      pushLinks(shot.links, inApp.has(next));
    }
  };
  await drain();
  // A demo sign-in may live in this page only, where a reload would undo it: take the phone pictures first.
  if (did && !noEmulate) await phonePass(page, screens, { reload: false }).catch(e => { phone.notes.push(`The emulated pass stopped: ${String(e.message || e).split('\n')[0].slice(0, 160)}`); });
  // Views without an address. Each item is reached the way the other scripts will reach it: load the
  // address, then click. Read-only: tabs and navigation only, and never a risky word.
  const groupsSeen = new Set();
  const discover = async s => {
    const { real, clicks } = splitView(s.url);
    if (clicks.length >= 3) return;
    for (const g of s.groups || []) {
      const key = g.items.map(i => viewKey(i.label)).join('|');
      if (groupsSeen.has(key)) continue;
      groupsSeen.add(key);
      for (const item of g.items) {
        const never = neverTouch(item.label), owner = heldBy(limits, item.label);
        const allowed = limits && limits.allow_controls.some(a => item.label.toLowerCase().includes(a));
        const why = owner ? holdText(owner) : allowed || PAGE_NAME.test(item.label.trim()) ? null : DANGER.test(item.label) ? 'risky word' : CHANGES.test(item.label) || /\b(create|add|new)\b/i.test(item.label) ? 'could change data' : never ? `never touched: ${never}` : null;
        if (why) { if (!item.on) viewsHeld.push({ label: item.label, screen: s.id, why }); continue; }
        if (item.on || clicks.some(c => viewKey(c) === viewKey(item.label))) continue;
        const path = [...clicks, item.label], url = viewUrl(real, path);
        if (n >= MAX_SCREENS) { notVisited.push({ url, why: `the limit of ${MAX_SCREENS} screens was reached` }); continue; }
        const stopped = notFollowed.length;
        try { await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 }); }
        catch (e) { notVisited.push({ url, why: String(e.message || e).split('\n')[0].slice(0, 160) }); continue; }
        if (notFollowed.length > stopped) continue;
        const ok = await settle(page);
        const now = await page.evaluate(() => {
          const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
          return { layer: [...document.querySelectorAll('[role=dialog], [aria-modal=true], dialog[open], [role=menu], [role=listbox]')].some(vis), password: [...document.querySelectorAll('input[type=password]')].some(vis), href: location.href };
        }).catch(() => null);
        if (!now) continue;
        if (did && now.password && !s.asks_password) { signInLost = true; return; }
        if (now.layer) { await page.keyboard.press('Escape').catch(() => {}); continue; } // it opened something: explore.mjs looks at that
        const lines = await page.evaluate(MAIN_LINES).catch(() => []);
        if (!isNewView(s.lines, lines) || screens.some(x => sameView(x.lines, lines))) continue;
        const went = normUrl(now.href.replace(/#$/, ''));
        if (went !== normUrl(splitView(real).real) && sameApp(now.href, real)) {
          if (!seen.has(went)) { expected.set(went, { url: real, clicks: path, lines }); first.push(went); }
          continue;
        }
        n += 1;
        const shot = { ...(await snapshot(page, `s${String(n).padStart(2, '0')}`, true)), url, settled: ok, name: item.label };
        screens.push(shot);
        pushLinks(shot.links, inApp.has(normUrl(real)));
      }
    }
  };
  for (let i = 0; i < screens.length && !signInLost; i++) { await discover(screens[i]); if (!signInLost) await drain(); }
  for (const u of [...first, ...firstItems, ...queue, ...itemQueue]) if (!seen.has(u)) notVisited.push({ url: u, why: `the limit of ${MAX_SCREENS} screens was reached` });
  // An app that remembers the last tab opens on it the next time: then the first screen needs its own click.
  for (const s of screens.filter(x => !splitView(x.url).clicks.length && screens.some(v => v !== x && splitView(v.url).real === x.url && splitView(v.url).clicks.length))) {
    if (signInLost) break;
    await page.goto(s.url, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
    await settle(page);
    const own = (s.groups || []).flatMap(g => g.items).find(i => i.on);
    if (own && !sameView(s.lines, await page.evaluate(MAIN_LINES).catch(() => s.lines))) s.url = viewUrl(s.url, [own.label]);
  }
  // Last, so the crawl above is the same with or without it: every screen once more as a phone.
  if (!noEmulate && !signInLost) await phonePass(page, screens, { reload: !did }).catch(e => { phone.notes.push(`The emulated pass stopped: ${String(e.message || e).split('\n')[0].slice(0, 160)}`); });
} finally {
  await opened.close();
  if (server) server.close();
}

// Label drift: links that go to the same place under different words ("Reserve", "Book now", "Schedule").
// The home route is skipped, because a logo and a "Home" link sharing it is a normal pattern.
const byTarget = new Map();
for (const s of screens) for (const l of s.link_labels || []) {
  const t = l.href.replace(/\/$/, '');
  if (/(#\/?|\/index\.html)$/.test(t) || /^[a-z]+:\/\/[^/]+$/.test(t)) continue;
  if (!byTarget.has(t)) byTarget.set(t, new Map());
  const key = l.text.toLowerCase();
  if (!byTarget.get(t).has(key)) byTarget.get(t).set(key, { label: l.text, screens: new Set() });
  byTarget.get(t).get(key).screens.add(s.id);
}
const labelDrift = [...byTarget].filter(([, m]) => m.size > 1).map(([t, m]) => ({ target: t, labels: [...m.values()].map(v => v.label), where: Object.fromEntries([...m.values()].map(v => [v.label, [...v.screens]])) }));
const loginWall = screens.length > 0 && screens.every(s => s.asks_password || /login|sign-?in|signup|sign-?up|register|auth/i.test(s.route + s.url));
const emptyScreens = screens.filter(s => s.looks_empty).length;
const unsettled = screens.filter(s => s.settled === false).map(s => s.id);
// A screen that asks for a password after we came in signed in may mean the app signed us out mid-crawl.
const askedLater = usingSignIn ? screens.filter((s, i) => i > 0 && s.asks_password).map(s => s.id) : [];
const lists = [...itemLists.values()].map(l => ({ pattern: l.pattern, links: l.links.size, crawled: [...l.links].filter(u => seen.has(u)).length })).filter(l => l.links > l.crawled);
const features = deviceFeatures(screens);
// A short name for a screen: the heading people see, else the first part of its page title, else the last part of
// its address. A name that several screens would share names none of them (before 0.15.2 every #screen of an app
// that keeps its home page hidden behind it was called after that home page).
const headingOf = s => { const h = s.shown_h1 ?? (s.had_h1 !== false ? s.h1 : ''); return h && h.length <= 50 ? h : ''; };
const titleOf = s => String(s.title || '').split(/\s+[|·–—-]\s+/)[0].trim();
function screenName(s) {
  const only = (get, name) => name && !screens.some(o => o.id !== s.id && get(o) === name), at = new URL(s.url);
  const tail = decodeURIComponent((at.hash.replace(/^#\/?/, '') || at.pathname).split('/').filter(Boolean).pop() || '').replace(/\.html?$/, '');
  return ((only(headingOf, headingOf(s)) && headingOf(s)) || (only(titleOf, titleOf(s)) && titleOf(s)) || (tail && tail !== 'index' ? tail : '') || headingOf(s) || s.title || 'Home').slice(0, 50);
}
// Where a link that was not followed sits: a path inside the app.
const fromApp = u => { try { const x = new URL(u); return x.origin === new URL(startUrl).origin ? x.pathname + x.search + x.hash : u; } catch { return u; } };
const report = { target, signed_in_session: usingSignIn, demo_sign_in: demo, signed_in_with: usingSignIn ? opened.label : null, landed_url: landedUrl, login_wall: loginWall, empty_screens: emptyScreens, unsettled, item_lists: lists, dialogs_closed: dialogList(u => u.replace(/^https?:\/\/127\.0\.0\.1:\d+/, '')), not_followed: notFollowedList(fromApp), phone_emulation: phone, views_held: viewsHeld, not_visited: notVisited.map(v => ({ ...v, url: fromApp(v.url) })), ...(signInLost ? { views_note: 'The demo sign-in was gone after a reload, so tabs without an address were not opened.' } : {}), device_features: features.map(({ withFirst, ...f }) => f), screens: screens.map(({ links, link_labels, device, had_h1, lines, groups, ...rest }) => ({ ...rest, name: String(rest.name || screenName(rest)).replace(/\s*\(?\d+\)?$/, '') || rest.id })), label_drift: labelDrift };
writeFileSync(join(outDir, 'crawl.json'), JSON.stringify(report, null, 2));
// The one list of screens for every script. Not written for the signed-out look at the sign-in pages.
if (audit && !args.includes('--signed-out')) writeFileSync(join(audit, 'screens.json'), JSON.stringify(report.screens.map(s => ({ id: s.id, name: s.name, url: splitView(s.url).real, clicks: splitView(s.url).clicks, shots: { desktop: s.shots.desktop, phone: s.shots.phone } })), null, 2) + '\n');
const md = ['# Crawl', '', `| Screen | Route | Signed in | H1 | Actions | Fields | Errors |`, `| --- | --- | --- | --- | --- | --- | --- |`];
for (const s of report.screens) {
  md.push(`| ${s.id}${s.settled === false ? ' (may be mid-load)' : ''} | ${s.route} | ${s.signed_in ? 'yes' : 'no'} | ${s.h1.replace(/\|/g, '/')} | ${s.actions.length} | ${s.fields.length} | ${s.console_errors.length} |`);
}
const heldDemo = !demo.pressed && demo.button ? demo : null;
if (heldDemo) md.splice(1, 0, '', `> **Not pressed:** the first page has a form with "${heldDemo.button}". The crawl did not press it (${heldDemo.why}).${/live site/.test(heldDemo.why) ? ' If it is a sign-in, run login.mjs and crawl again with --audit.' : ''}`);
if (loginWall) md.splice(1, 0, '', '> **Login wall:** every screen reached asks for a password. Stop and ask the owner for a way in (login.mjs), or audit only the sign-in screens and say so.');
if (emptyScreens && emptyScreens * 2 >= screens.length) md.splice(1, 0, '', `> **Mostly empty:** ${emptyScreens} of ${screens.length} screens show little or no data. Density, pill and alignment problems hide on empty screens. Ask for an account with realistic data.`);
if (askedLater.length) md.splice(1, 0, '', `> **Check the sign-in:** ${askedLater.join(', ')} ask for a password although the crawl started signed in. If that is the sign-in page, the app signed us out mid-crawl: run login.mjs again and crawl again.`);
if (usingSignIn) md.splice(1, 0, '', `Signed in with ${opened.label}.${landedUrl ? ` After sign-in the app landed on ${landedUrl.replace(/^https?:\/\/[^/]+/, '')}: the crawl started there too.` : ''}`);
if (unsettled.length) md.splice(1, 0, '', `> **Still loading:** ${unsettled.join(', ')} kept changing for 10 seconds. Their counts and empty messages may be the loading state, not the real data. Check them before citing.`);
const noShot = screens.filter(s => !s.shots.iphone).map(s => s.id);
md.push('', noEmulate ? `Emulated phone: skipped (--no-emulate). No screen was seen as an ${PHONE}: say so in Not verified.`
  : `Emulated phone: ${phone.screens} of ${screens.length} screens were also seen as an ${PHONE} and saved as sNN-iphone.png${phone.viewport ? ` (${phone.viewport.split('x')[0]}px wide, the top ${phone.viewport.split('x')[1]}px is the first screen)` : ''}. How: ${phone.how}.${noShot.length ? ` No ${PHONE} shot: ${noShot.join(', ')}.` : ''}`);
const sideways = screens.filter(s => s.sideways_scroll).map(s => s.id);
if (sideways.length) md.push(`Wider than the ${PHONE} screen (scrolls sideways): ${sideways.join(', ')}.`);
const phoneNotes = [...phone.notes, ...(phone.console_errors ? [`Console errors seen only on the phone: ${phone.console_errors.map(e => e.slice(0, 120)).join(' · ')}`] : [])];
if (phoneNotes.length) md.push('', ...phoneNotes.map(n => `- ${n}`));
if (features.length) md.push('', '## Test on a real phone', '', 'No emulator proves these. Put what matters here in `not_seen` of findings.json.', '', ...features.map(deviceLine));
if (labelDrift.length) {
  md.push('', '## Label drift (same destination, different words)', '', '| Goes to | Labels used | Screens |', '| --- | --- | --- |');
  for (const d of labelDrift) md.push(`| ${d.target.replace(/^https?:\/\/[^/]+/, '')} | ${d.labels.join(' / ')} | ${Object.entries(d.where).map(([l, ss]) => `${l}: ${ss.join(', ')}`).join('; ')} |`);
}
const views = report.screens.filter(s => splitView(s.url).clicks.length);
if (views.length) md.push('', '## Screens without an address', '', 'Reached by clicking, and measured by every script like the others.', '', ...views.map(s => `- ${s.id}: ${splitView(s.url).clicks.join(' > ')}`));
if (viewsHeld.length) md.push('', '## Navigation items not opened, for safety', '', ...viewsHeld.map(v => `- "${v.label}" on ${v.screen}: ${v.why}`));
if (report.not_visited.length) md.push('', '## Not visited', '', ...report.not_visited.slice(0, 40).map(v => `- ${v.url}: ${v.why}`));
if (report.views_note) md.push('', `> ${report.views_note}`);
if (lists.length) md.push('', '## Item lists (only the first few of each were crawled)', '', '| Pattern | Links found | Crawled |', '| --- | --- | --- |', ...lists.map(l => `| ${l.pattern} | ${l.links} | ${l.crawled} |`), '', 'Each list is one kind of screen. `samples.mjs` opens more of them, read-only, and checks what they hold.');
md.push(...dialogNote(u => u.replace(/^https?:\/\/127\.0\.0\.1:\d+/, '')));
md.push(...notFollowedNote(fromApp));
writeFileSync(join(outDir, 'crawl.md'), md.join('\n') + '\n');
if (wantJson) console.log(JSON.stringify(report));
else console.log(`crawl: ${report.screens.length} screens${views.length ? ` (${views.length} without an address)` : ''} in ${outDir}${usingSignIn ? ` (signed in with ${opened.label})` : ''}${loginWall ? ' · LOGIN WALL: every screen asks for a password' : ''}${emptyScreens ? ` · ${emptyScreens} empty screen(s)` : ''}${labelDrift.length ? ` · label drift on ${labelDrift.length} destination(s), see crawl.md` : ''}${noEmulate ? '' : ` · ${phone.screens} ${PHONE} shot(s)`}${features.length ? ` · test on a real phone: ${features.map(f => f.feature).join(', ')}, see crawl.md` : ''}${heldDemo ? ` · did not press "${heldDemo.button}" (${heldDemo.why.split(':')[0]})` : ''}`);

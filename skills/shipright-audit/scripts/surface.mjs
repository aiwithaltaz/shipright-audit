#!/usr/bin/env node
// Backend and security: look only, never attack (new in 0.11).
// The app's owner runs this on their own app. It reads what the app already sends to any visitor and
// reports what it sees. It is not a penetration test and it cannot be turned into one.
//
// Usage: node <skill>/scripts/surface.mjs <index.html|url> --audit <audit> [--routes "#/,/settings"]
//        (older form, still works: [--crawl crawl.json] [--profile dir] [--session session.json] [--out dir])
// --audit    this audit's folder: the sign-in comes from <audit>/signin.json, the screens from
//            <audit>/screens/crawl.json, and the results go to <audit>/surface
// --routes   extra pages to load (hash routes, paths or URLs), in addition to the start page
// --profile / --session   stay signed in (see crawl.mjs). The profile is tried first.
//
// What it does:
//   Pass A  loads the start page, --routes and every screen of the crawl, signed in when the audit has
//           a sign-in. goto, settle, uncover: the same quiet visit consistency.mjs makes. It records
//           every request and response those pages make by themselves: method, address, status, time,
//           headers, Set-Cookie, and the body of the app's own scripts, pages and data calls (2 MB each,
//           300 per pass). The answer of a failed data call is read where the browser holds it, because
//           a page often never reads it. It goes on to the page unchanged.
//   Pass B  only when pass A was signed in: a fresh browser with no cookies loads the start page once,
//           to read the headers and cookies a signed-out visitor gets.
//   Then, with the browser closed, it asks two kinds of address once each, through lookOnly():
//           the source maps the app's own scripts name, and (signed-in audits only) up to 40 of the GET
//           addresses the signed-in app called, this time with no cookie and no Authorization header.
//
// What it reports (leads B01, B02..., one per problem):
//   secret-in-page            a key in a script, an inline script or a source map (value masked: 4 characters)
//   public-source-map         source maps anyone can load
//   missing-security-headers  CSP, HSTS (https only), X-Content-Type-Options, framing, Referrer-Policy
//   weak-cookie               a session cookie without HttpOnly, Secure (https only) or SameSite
//   leaky-error               a stack trace, server file path, SQL or framework debug page shown to a visitor
//   api-no-auth               a GET the signed-in app made that returns the same user data with no sign-in
//   open-cors                 Access-Control-Allow-Origin: * together with credentials
//   failed-call, slow-call, repeated-call, dead-endpoint   backend health, from the app's own calls
//
// The rules it keeps, by construction:
//   - It never sends POST, PUT, PATCH or DELETE. Every request the script makes itself goes through
//     lookOnly(url), which has no method parameter and always sends GET with no body.
//   - It never changes an ID, a path or a parameter: lookOnly refuses any address that is not, letter
//     for letter, one the app called or one of its scripts named.
//   - It asks each address at most once, never follows a redirect, and never asks a host that is not
//     the app's own site. A GET whose address reads like an action (sign out, delete, send, pay,
//     export) is never asked again.
//   - It never tries a login, never clicks, types or submits, and opens only the start page and the
//     crawl's screens. It sends no made-up Origin header: open CORS is read from recorded traffic only.
//   - A secret is never written in full anywhere: not in surface.json, surface.md, the console or an
//     error. Only its last 4 characters are shown.
// A local file has no real server to judge: headers, cookies, CORS, errors, backend health and the
// signed-out replay are skipped, and only the scripts and their source maps are scanned for secrets.
//
// When <audit>/explore/explore.json or a walk.json already hold failed calls, they are listed under
// backend health as signals. The script never needs them.
// Writes surface.json and surface.md to --out (the skill passes <audit>/surface). surface.json lists
// every request the script sent itself under "requests_sent", so the owner can see all of it.
// Leads are for the reviewer to confirm, not verdicts. Exit 0 ran, 2 usage or missing Playwright,
// 3 the app signed us out.
import { openContext, signInFlags, openTarget, pagesToVisit, settle, uncover, auditPaths, landedOn, dialogList, dialogNote, notFollowedList, notFollowedNote, siteOf, SIGNED_OUT_EXIT } from './browser.mjs';
import { mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const LOOK_ONLY = 'This is not a penetration test. Nothing was attacked.';
const BODY_CAP = 2 * 1024 * 1024, BODY_MAX = 300, MAP_CAP = 16 * 1024 * 1024, MAP_MAX = 25, REPLAY_MAX = 40, SLOW_MS = 2000, REPEATS = 3, PER_KIND = 8;

// ---- Secrets ----------------------------------------------------------------------------------------
// The one way a secret is ever shown: a fixed mask and its last 4 characters.
export const mask = value => '****' + String(value).slice(-4);
// A real key has many different characters: digits, or both cases (strict: digits and both cases).
// A placeholder ("sk_live_xxxxxxxxxxxxxxxx", "yourSecretKeyHere") does not.
const mixed = (s, strict = false) => {
  const t = s.replace(/[_-]/g, ''), digit = /\d/.test(t), cases = /[a-z]/.test(t) && /[A-Z]/.test(t);
  return new Set(t).size >= 8 && (strict ? digit && cases : digit || cases) && !/example|placeholder|changeme|your|secret|here|xxxx|0000|12345|abcdef/i.test(s);
};
const longRun = s => Math.max(0, ...s.split(/[^A-Za-z0-9]/).map(p => p.length));
const claimOf = token => {
  try {
    const p = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    if (!p || typeof p !== 'object' || p.role === 'anon') return null; // a public key by design
    if (p.role === 'service_role') return 'service_role';
    return p.admin === true || p.is_admin === true || p.role === 'admin' || (Array.isArray(p.roles) && p.roles.includes('admin')) ? 'admin' : null;
  } catch { return null; }
};
// Strict patterns, not bare prefixes: "sk-spinner" is a CSS class, "pk_live_" is a publishable key.
// weight "check": a key that is often meant to be public. The lead asks to check it, it does not cry leak.
const PATTERNS = [
  { pattern: 'sk_live_', label: 'a live payment secret key', re: /(?<![A-Za-z0-9_])sk_live_[0-9a-zA-Z]{16,}/g, ok: m => mixed(m.slice(8)) },
  { pattern: 'sk-', label: 'a secret API key', re: /(?<![A-Za-z0-9_-])sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}/g, ok: m => longRun(m.slice(3)) >= 20 && mixed(m.slice(3), true) },
  { pattern: 'AKIA', label: 'a cloud access key ID', re: /(?<![A-Za-z0-9])AKIA[0-9A-Z]{16}(?![A-Za-z0-9])/g, ok: m => new Set(m.slice(4)).size >= 8 && !/EXAMPLE/.test(m) },
  { pattern: 'AIza', label: 'a web API key', weight: 'check', re: /(?<![A-Za-z0-9_-])AIza[0-9A-Za-z_-]{35}(?![A-Za-z0-9_-])/g, ok: m => mixed(m.slice(4)) },
  { pattern: 'ghp_', label: 'a code hosting access token', re: /(?<![A-Za-z0-9_])ghp_[A-Za-z0-9]{36}(?![A-Za-z0-9])/g, ok: m => mixed(m.slice(4)) },
  { pattern: 'xox', label: 'a chat workspace token', re: /(?<![A-Za-z0-9_])xox[baprs]-[A-Za-z0-9-]{10,}/g, ok: m => (m.match(/\d/g) || []).length >= 6 },
  { pattern: '-----BEGIN PRIVATE KEY-----', label: 'a private key', hidden: true, re: /-----BEGIN [A-Z ]*PRIVATE KEY-----(?:\\r|\\n|\s)*[A-Za-z0-9+/=]{40,}/g, ok: () => true },
  { pattern: 'JWT', re: /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{6,}\.eyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}/g, ok: m => !!claimOf(m),
    name: m => `JWT with ${claimOf(m) === 'admin' ? 'an admin' : 'a service_role'} claim`,
    labelOf: m => (claimOf(m) === 'admin' ? 'a token with admin rights' : 'a token that skips the database access rules'), own: m => claimOf(m) === 'admin' },
];
// Every secret in a text. "raw" is the full value: it stays in memory, as a key to tell two secrets
// apart, and is never printed. Everything else here is safe to print.
function scanText(text) {
  const out = [];
  for (const p of PATTERNS) for (const m of String(text || '').matchAll(p.re)) {
    if (!p.ok(m[0])) continue;
    out.push({ raw: m[0], pattern: p.name ? p.name(m[0]) : p.pattern, label: p.labelOf ? p.labelOf(m[0]) : p.label, weight: p.weight || 'leak', value: p.hidden ? 'hidden' : mask(m[0]), may_be_own: p.own ? p.own(m[0]) : false });
  }
  return out;
}
// For tests and callers: what a text holds, without the values.
export const findSecrets = text => scanText(text).map(({ raw, ...safe }) => safe);
// The net under everything this script writes: any key-shaped text that slipped into a line is masked.
export function scrub(text) {
  let t = String(text);
  for (const p of PATTERNS) t = t.replace(p.re, m => (p.ok(m) ? (p.hidden ? '-----BEGIN PRIVATE KEY (hidden)' : mask(m)) : m));
  return t;
}

// ---- The only way this script sends a request itself ------------------------------------------------
// lookOnly(url) takes one thing: an address. There is no method, header or body to pass, so it cannot
// send anything but a plain GET. It refuses:
//   - an address that is not, letter for letter, on the list it was built with (the GET addresses the
//     app called and the source maps its scripts name), so no ID, path or parameter can be changed,
//   - a host that is not the app's own site, even when it is on the list,
//   - an address it has asked before: once each, ever.
// It sends no cookie and no Authorization header (Node keeps no cookies), never follows a redirect
// (redirect: "manual"), and gives up after 10 seconds. The list cannot be added to later.
// lookOnly.sent is every request made: { method: "GET", url, why }.
export function makeLookOnly({ appUrl, allowed = [], userAgent = null, timeout = 10000, fetchImpl = globalThis.fetch }) {
  const site = siteOf(new URL(appUrl).hostname);
  const list = new Map(allowed.map(a => [String(a.url), String(a.why || '')]));
  const asked = new Set(), sent = [];
  const refuse = why => { throw new Error(`lookOnly refused: ${why}`); };
  async function lookOnly(url) {
    if (arguments.length !== 1) refuse('it takes an address and nothing else. It only sends GET.');
    if (typeof url !== 'string' || !list.has(url)) refuse('this address is not one the app called or one its scripts named.');
    let u = null;
    try { u = new URL(url); } catch {}
    if (!u || !/^https?:$/.test(u.protocol) || u.username || u.password || siteOf(u.hostname) !== site) refuse('this address is not on the app\'s own site.');
    if (asked.has(url)) refuse('this address was already asked once.');
    asked.add(url);
    sent.push({ method: 'GET', url, why: list.get(url) });
    try {
      const res = await fetchImpl(url, { method: 'GET', redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(timeout),
        headers: { accept: 'application/json, text/plain, */*', 'user-agent': userAgent || 'Mozilla/5.0 (compatible; shipright-audit surface check; look only)' } });
      const cap = /\.map($|\?)/.test(u.pathname) ? MAP_CAP : BODY_CAP;
      let body = '', cut = false;
      if (res.status < 300 && res.body) {
        const chunks = []; let n = 0;
        const reader = res.body.getReader();
        for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); n += value.length; if (n > cap) { cut = true; await reader.cancel().catch(() => {}); break; } }
        body = Buffer.concat(chunks).subarray(0, cap).toString('utf8');
      } else if (res.body) await res.body.cancel().catch(() => {});
      return { status: res.status, type: (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(), location: res.headers.get('location'), body, cut };
    } catch (e) {
      // Never the body, never the address with its query: only what kind of failure it was.
      return { status: 0, type: '', location: null, body: '', cut: false, error: e && e.name === 'TimeoutError' ? 'no answer in 10 seconds' : 'no answer' };
    }
  }
  lookOnly.sent = sent;
  return lookOnly;
}

// ---- Reading a response body ------------------------------------------------------------------------
const parse = text => { try { return { ok: true, value: JSON.parse(text) }; } catch { return { ok: false, value: null }; } };
// "path=value" for every leaf of a JSON value, so two answers can be compared piece by piece.
function leaves(v, path = '', out = []) {
  if (out.length > 5000) return out;
  if (Array.isArray(v)) v.forEach((x, i) => leaves(x, `${path}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) leaves(x, `${path}.${k}`, out);
  else out.push(`${path}=${JSON.stringify(v)}`);
  return out;
}
// Does a body hold data at all? Not empty, not [] or {}, not an object with nothing in it.
export function holdsData(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  const j = parse(t);
  if (!j.ok) return !/^<(!doctype|html)/i.test(t) && t.length >= 8;
  return leaves(j.value).some(l => !/=(null|""|false|0)$/.test(l));
}
// The same answer signed out as signed in: the same text, or JSON that shares most of its keys and
// values (a timestamp or a request ID may differ).
export function sameData(signedIn, signedOut) {
  const a = String(signedIn || '').trim(), b = String(signedOut || '').trim();
  if (!a || !b) return false;
  if (a === b) return true;
  const x = parse(a), y = parse(b);
  if (!x.ok || !y.ok) return false;
  const mine = leaves(x.value), theirs = new Set(leaves(y.value));
  return mine.length >= 3 && mine.filter(l => theirs.has(l)).length / mine.length >= 0.8;
}
const PERSONAL = /^(e-?mail(_?address)?|phone(_?number)?|mobile|address|street|zip|postal_?code|(access_?|refresh_?|id_?)?token|api_?key|secret|password|passwd|ssn|dob|birth(day|_?date)?|date_?of_?birth|card(_?number)?|iban|balance|salary|users?|user_?id|user_?name|accounts?|account_?id|profile|customers?|customer_?id|(first|last|full)_?name|owner(_?id)?|billing|session)$/i;
const COLLECTION = /^(orders?|messages?|invoices?|payments?|items?|members?|contacts?|subscriptions?|conversations?|chats?|documents?|files?|projects?|notes?|tasks?)$/i;
const WEAK = /^(id|uuid|name)$/i;
const CONFIG_KEY = /^(version|build|commit|sha|env|environment|features?|flags?|feature_?flags|locales?|lang|languages?|translations?|strings|messages|theme|title|description|links?|urls?|(api|base|app|site|cdn)_?url|public_?key|publishable_?key|analytics|maintenance|name|app_?name|region|currency|currencies|countries|timezones?|limits|plans?|prices?|pricing|catalog|products?|categories|tags)$/i;
const PUBLIC_PATH = /(^|\/)(config(uration)?|public|flags?|features?|feature[-_]flags|i18n|l10n|locales?|translations?|lang(uages?)?|strings|version|health(z|check)?|status|ping|manifest|catalog(ue)?|products?|plans?|pricing|prices|meta(data)?|csrf|countries|currencies|categories|tags|site|theme|env|bootstrap)(\/|\.json$|$)/i;
// A key name that is safe to print: a field name, not a value used as a key (an email, an ID).
const fieldName = k => /^[A-Za-z_][A-Za-z0-9_-]{0,31}$/.test(k) && !/\d{3,}/.test(k);
// What a signed-in answer looks like: user data, public config, or neither. Field names only, never values.
export function looksLikeUserData(text, path = '') {
  const t = String(text || '').trim(), j = parse(t);
  if (!j.ok) return /[\w.+-]+@[\w-]+\.[\w.-]+/.test(t) && !PUBLIC_PATH.test(path) ? { user: true, fields: ['an email address'] } : { user: false, fields: [] };
  const names = [];
  const walk = (v, depth) => {
    if (depth > 6 || names.length > 400) return;
    if (Array.isArray(v)) v.slice(0, 3).forEach(x => walk(x, depth + 1));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (fieldName(k) && !names.includes(k)) names.push(k); walk(x, depth + 1); }
  };
  walk(j.value, 0);
  const top = j.value && typeof j.value === 'object' && !Array.isArray(j.value) ? Object.keys(j.value) : [];
  const lists = [j.value, ...(Array.isArray(j.value) ? [] : Object.values(j.value || {}))].filter(Array.isArray);
  const records = lists.some(l => l.length > 0 && l.every(x => x && typeof x === 'object' && !Array.isArray(x)));
  const personal = names.some(k => PERSONAL.test(k));
  const publicConfig = !personal && (PUBLIC_PATH.test(path) || (top.length > 0 && top.every(k => CONFIG_KEY.test(k))));
  const user = !publicConfig && (personal || names.some(k => COLLECTION.test(k)) || records || names.some(k => WEAK.test(k)));
  return { user, fields: names };
}

// ---- Small helpers ------------------------------------------------------------------------------------
const list = a => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const some = (a, n = 5) => (a.length > n ? `${a.slice(0, n).join(', ')} and ${a.length - n} more` : a.join(', '));
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const cell = s => String(s).replace(/\|/g, '/').replace(/\s+/g, ' ');
const samePage = (a, b) => { try { const x = new URL(a), y = new URL(b); return x.origin + x.pathname + x.search === y.origin + y.pathname + y.search; } catch { return false; } };
// An address as the owner knows it: the path, with the host only when it is not the start page's host.
// Never the query: it can hold values.
const placeOf = start => url => { try { const u = new URL(url), s = new URL(start); return (u.host === s.host ? '' : u.host) + u.pathname; } catch { return '(unreadable address)'; } };
// One endpoint: "/api/items/41" and "/api/items/57" are both "/api/items/*".
const endpoint = path => path.split('/').map(s => (/^\d+$/.test(s) || /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(s) || /^[0-9a-f]{16,}$/i.test(s) || (s.length >= 20 && /\d/.test(s) && /[a-z]/i.test(s) && !/[-_.]/.test(s)) ? '*' : s)).join('/');
// A GET whose address reads like an action (sign out, delete, send, pay, export) is never asked again,
// even though the app called it: a look must not be able to do anything.
const ACTION_IN_PATH = /(^|[\/._-])(log-?out|sign-?out|delete|remove|destroy|revoke|unsubscribe|cancel|export|download|send|resend|pay|charge|checkout|purchase|invite|reset|disconnect|connect|share|archive|publish|approve|confirm|verify|activate|deactivate|callback|webhook|track|impersonate)([\/._-]|$)/i;
export const looksLikeAnAction = url => { try { return ACTION_IN_PATH.test(new URL(url).pathname); } catch { return true; } };
const KEY_IN_QUERY = /[?&](token|access_token|id_token|key|api_?key|auth|sig|signature|session|sid|jwt|code|secret|password)=/i;

// ---- Recording what the pages do by themselves -------------------------------------------------------
// Every request and response of a context: method, address, type, status, time, headers, Set-Cookie,
// and the body of the app's own documents and data calls. A script's body is read once, scanned for
// secrets and its source map name, and dropped: bundles are big.
function watch(context, appSite, pass) {
  const state = { pass, page: null, recs: [], pending: [], bodies: 0, unread: 0, done: false, docs: new Set(), errorBodies: new Map(), held: false, own: null };
  const byReq = new Map();
  const own = state.own = url => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) && siteOf(u.hostname) === appSite; } catch { return false; } };
  context.on('request', req => {
    if (state.done) return;
    const rec = { pass, page: state.page, method: req.method(), url: req.url(), type: req.resourceType(), own: own(req.url()), status: null, ms: null, first_ms: null, t0: Date.now(), headers: {}, set_cookie: [], body: null, cut: false, secrets: [], map: null, failed: null };
    byReq.set(req, rec); state.recs.push(rec);
  });
  context.on('response', res => {
    const rec = byReq.get(res.request());
    if (!rec) return;
    rec.status = res.status();
    rec.first_ms = Date.now() - rec.t0;
    state.pending.push((async () => {
      rec.headers = await res.allHeaders().catch(() => res.headers());
      rec.set_cookie = (await res.headersArray().catch(() => [])).filter(h => h.name.toLowerCase() === 'set-cookie').map(h => h.value);
      if (!rec.own || !['script', 'document', 'fetch', 'xhr'].includes(rec.type) || (rec.status >= 300 && rec.status < 400)) return;
      // A failed data call: its body comes from keepErrorBodies. Asking here would wait for a page that never reads it.
      if (state.held && rec.status >= 400 && rec.type !== 'script' && rec.type !== 'document') return;
      if (state.bodies >= BODY_MAX) { state.unread++; return; }
      state.bodies++;
      const buf = await res.body().catch(() => null);
      if (!buf) return;
      if (rec.type === 'script') {
        const text = buf.toString('utf8');
        rec.secrets = scanText(text);
        rec.map = mapNamedBy(text, rec.headers, rec.url, own);
      } else { rec.cut = buf.length > BODY_CAP; rec.body = buf.subarray(0, BODY_CAP).toString('utf8'); }
    })().catch(() => {}));
  });
  context.on('requestfinished', req => { const rec = byReq.get(req); if (!rec) return; const end = req.timing().responseEnd; rec.ms = end > 0 ? Math.round(end) : Date.now() - rec.t0; });
  context.on('requestfailed', req => { const rec = byReq.get(req); if (rec) rec.failed = (req.failure() || {}).errorText || 'failed'; });
  // Wait for the bodies still being read, 4 seconds at most, then give each failed call the body the
  // browser held for it (see keepErrorBodies).
  state.drain = async () => {
    await Promise.race([Promise.allSettled(state.pending.splice(0)), new Promise(r => setTimeout(r, 4000))]);
    for (const rec of state.recs) if (rec.body === null && rec.status >= 400) { const body = state.errorBodies.get(`${rec.method} ${rec.url} ${rec.status}`); if (body !== undefined) rec.body = body; }
  };
  return state;
}
// The browser only hands over a body once the page has read it, and many apps never read the body of a
// failed call. So the answer of a failed data call (4xx, 5xx) on the app's own site is read where the
// browser holds it, before it goes on to the page unchanged. Nothing is sent and nothing is altered:
// every answer is passed on as it came, and a normal answer is passed on without being read.
// Chromium only. In another browser a failed call's body is read only when the page reads it.
async function keepErrorBodies(context, page, state) {
  try {
    const s = await context.newCDPSession(page);
    s.on('Fetch.requestPaused', async e => {
      try {
        const status = e.responseStatusCode || 0;
        const head = n => ((e.responseHeaders || []).find(h => h.name.toLowerCase() === n) || {}).value || '';
        if (state.done || status < 400 || !state.own(e.request.url) || state.errorBodies.size >= BODY_MAX || /event-stream/i.test(head('content-type')) || Number(head('content-length')) > BODY_CAP) return;
        const got = await Promise.race([s.send('Fetch.getResponseBody', { requestId: e.requestId }), new Promise(r => setTimeout(() => r(null), 5000))]).catch(() => null);
        if (got) state.errorBodies.set(`${e.request.method} ${e.request.url} ${status}`, (got.base64Encoded ? Buffer.from(got.body, 'base64').toString('utf8') : got.body).slice(0, BODY_CAP));
      } catch {} finally { s.send('Fetch.continueRequest', { requestId: e.requestId }).catch(() => {}); }
    });
    await s.send('Fetch.enable', { patterns: [{ urlPattern: '*', resourceType: 'XHR', requestStage: 'Response' }, { urlPattern: '*', resourceType: 'Fetch', requestStage: 'Response' }] });
    state.held = true;
  } catch {}
}
// The source map a script names: a "//# sourceMappingURL=" comment at its end, or a SourceMap header.
// Only on the app's own site, never a data: URL, and never a guess.
function mapNamedBy(text, headers, scriptUrl, own) {
  const tail = text.slice(-4000);
  const m = [...tail.matchAll(/\/[/*][#@]\s*sourceMappingURL=([^\s'"*]+)/g)].pop();
  const ref = (m && m[1]) || headers.sourcemap || headers['x-sourcemap'];
  if (!ref || /^data:/i.test(ref)) return null;
  try { const u = new URL(ref, scriptUrl); u.hash = ''; return own(u.href) ? u.href : null; } catch { return null; }
}
// One quiet visit: goto, settle, uncover. Nothing is clicked, typed or scrolled.
async function visit(page, url, state, remote) {
  state.page = url;
  const same = samePage(page.url(), url), key = url.split('#')[0];
  let resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
  // A hash route on the document the sign-in check already loaded does not load anything: the recording
  // began after that load, so load the document once more to have its traffic on record. A hash route
  // on a document already recorded is not loaded twice.
  if (!resp && same && !state.docs.has(key)) resp = await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
  state.docs.add(key);
  await settle(page);
  await uncover(page, 'surface');
  const seen = remote ? await page.evaluate(() => ({
    text: (document.body ? document.body.innerText : '').slice(0, 200000),
    csp: (document.querySelector('meta[http-equiv="Content-Security-Policy" i]') || {}).content || null,
    referrer: (document.querySelector('meta[name="referrer" i]') || {}).content || null,
  })).catch(() => null) : null;
  await state.drain();
  const doc = resp ? { url: resp.url(), status: resp.status(), headers: await resp.allHeaders().catch(() => resp.headers()) } : null;
  return { url, doc, ...(seen || { text: '', csp: null, referrer: null }) };
}

// ---- Security headers ----------------------------------------------------------------------------------
const HEADERS = ['Content-Security-Policy', 'Strict-Transport-Security', 'X-Content-Type-Options', 'X-Frame-Options or frame-ancestors', 'Referrer-Policy'];
const HEADER_WHY = {
  'Content-Security-Policy': 'Content-Security-Policy limits what a script injected into the page can do.',
  'Strict-Transport-Security': 'Strict-Transport-Security keeps every visit on a protected connection.',
  'X-Content-Type-Options': 'X-Content-Type-Options stops the browser from guessing a file type and running it as a script.',
  'X-Frame-Options or frame-ancestors': 'A framing header stops another site from showing the app inside its own page to trick a click.',
  'Referrer-Policy': 'Referrer-Policy keeps the app\'s addresses from being sent to other sites.',
};
// What one page view was sent with. A CSP in a <meta> tag counts as a CSP, but not for framing: the
// browser ignores frame-ancestors there. A report-only CSP blocks nothing, so it does not count.
function headerFacts(view, https) {
  if (!view || !view.doc) return null;
  const h = view.doc.headers, csp = h['content-security-policy'] || '';
  return {
    url: view.doc.url, status: view.doc.status,
    'Content-Security-Policy': csp ? 'set' : view.csp ? 'set in a meta tag' : h['content-security-policy-report-only'] ? 'missing (report-only does not block)' : 'missing',
    'Strict-Transport-Security': !https ? 'not checked (not https)' : h['strict-transport-security'] ? 'set' : 'missing',
    'X-Content-Type-Options': /nosniff/i.test(h['x-content-type-options'] || '') ? 'set' : 'missing',
    'X-Frame-Options or frame-ancestors': /frame-ancestors/i.test(csp) ? 'set (frame-ancestors)' : h['x-frame-options'] ? 'set (X-Frame-Options)' : 'missing',
    'Referrer-Policy': h['referrer-policy'] ? 'set' : view.referrer ? 'set in a meta tag' : 'missing',
  };
}

// ---- Cookies -------------------------------------------------------------------------------------------
const SESSION_NAME = /session|sessid|(^|[^a-z])(sess|sid|ssid|access|refresh|identity)([^a-z]|$)|auth|token|jwt|login|logged|remember/i;
// Not a session cookie whatever its name: a CSRF token must be readable by the page, and the rest is
// consent, analytics and bot checks.
const NOT_SESSION = /csrf|xsrf|consent|cookie[_-]?(banner|notice|policy|pref)|last[_-]?login|login[_-]?(hint|method|redirect|return|page|url)|redirect|return[_-]?to|state$|nonce|verifier|pkce|^amp_|^_ga|^_gid|^_gat|^_gcl|^_fbp|^_hj|^ajs_|^mp_|^amplitude|^intercom|^ph_|^__cf|^_cf|^cf_|^__stripe|^_dd|^optimizely|^hubspot|^__hs|^_clck|^_clsk|^__utm|^_pk_/i;
// A value that looks like a token (long and opaque). Only this yes or no leaves the function.
const tokenLike = v => { const s = String(v || ''); return s.length >= 20 && !/\s/.test(s) && new Set(s).size >= 10; };
// One Set-Cookie header: the name and the flags. The value is read only to see whether the cookie is
// being cleared, and whether it looks like a token.
function readSetCookie(line) {
  const parts = String(line).split(';').map(s => s.trim());
  const eq = parts[0].indexOf('=');
  if (eq < 1) return null;
  const attrs = new Map(parts.slice(1).map(p => { const i = p.indexOf('='); return [(i < 0 ? p : p.slice(0, i)).toLowerCase(), i < 0 ? '' : p.slice(i + 1)]; }));
  const value = parts[0].slice(eq + 1);
  const cleared = value === '' || attrs.get('max-age') === '0' || (attrs.has('expires') && Date.parse(attrs.get('expires')) < Date.now());
  return { name: parts[0].slice(0, eq), cleared, token: tokenLike(value), http_only: attrs.has('httponly'), secure: attrs.has('secure'), same_site: attrs.has('samesite') ? attrs.get('samesite') || 'set' : null };
}
function cookieFacts(A, B, { https, signedIn, appSite, local }) {
  const byName = new Map();
  for (const rec of [...A.recs, ...(B ? B.recs : [])]) {
    if (!rec.own) continue;
    for (const line of rec.set_cookie) {
      const c = readSetCookie(line);
      if (!c || c.cleared) continue;
      const have = byName.get(c.name) || { pages: new Set(), passes: new Set() };
      byName.set(c.name, { ...have, ...c, seen_in: 'a Set-Cookie header' });
      byName.get(c.name).pages.add(local(rec.page)); byName.get(c.name).passes.add(rec.pass);
    }
  }
  const mine = jar => (jar || []).filter(c => siteOf(String(c.domain || '').replace(/^\./, '')) === appSite);
  const signedOutNames = new Set(mine(B && B.jar).map(c => c.name));
  for (const c of mine(A.jar)) {
    if (byName.has(c.name)) continue;
    // Set before this run (at sign-in) or by the page's own script: the browser knows its flags, but
    // not whether SameSite was sent or filled in by the browser.
    byName.set(c.name, { name: c.name, token: tokenLike(c.value), http_only: !!c.httpOnly, secure: !!c.secure, same_site: undefined, seen_in: 'the browser (no Set-Cookie header seen)', pages: new Set(), passes: new Set(['A']) });
  }
  return [...byName.values()].map(c => {
    // A session cookie: its name says so, or it is a token only the signed-in browser holds.
    const bySignIn = signedIn && !!B && c.token && c.passes.has('A') && !c.passes.has('B') && !signedOutNames.has(c.name);
    const session = !NOT_SESSION.test(c.name) && (SESSION_NAME.test(c.name) || bySignIn);
    const missing = !session ? [] : [!c.http_only && 'HttpOnly', https && !c.secure && 'Secure', c.same_site === null && 'SameSite'].filter(Boolean);
    return { name: c.name, session, http_only: c.http_only, secure: c.secure, same_site: c.same_site === undefined ? 'not seen' : c.same_site === null ? 'not set' : c.same_site, seen_in: c.seen_in, missing, pages: [...c.pages] };
  }).sort((a, b) => Number(b.session) - Number(a.session) || a.name.localeCompare(b.name));
}

// ---- Leaky errors ----------------------------------------------------------------------------------------
const NODE_FRAME = /\bat (?:async )?(?:[\w$.<>\[\] ]+ )?\(?(?:\/|[A-Za-z]:\\|file:\/\/)[^\s()]+:\d+:\d+\)?/g;
const OTHER_TRACE = /Traceback \(most recent call last\)|File "[^"\n]+\.py", line \d+|\bat [\w$.]+\([\w$]+\.(?:java|kt|scala|cs):\d+\)|(?:Fatal error|Warning|Parse error): [^\n]{0,200} in \/[^\s]+\.php(?: on line |:)\d+|\/[^\s:]+\.rb:\d+:in [`']/;
// A path on the server's disk: it has to end in a file, so the app's own "/home/settings" page is not one.
const SERVER_PATH = /(?:\/home\/[\w.-]+|\/var\/www|\/usr\/src\/app|\/srv\/[\w.-]+|\/opt\/[\w.-]+)\/[^\s"'<>():]*\.(?:js|mjs|cjs|ts|py|rb|php|java|go|cs|json|html|log|env)\b|[A-Za-z]:\\\\?inetpub|[A-Za-z]:\\\\?Users\\/;
// SQL in an error. The keywords count in capitals, or as "select a, b from t": "select a date from the list" is a sentence.
const SQL_ERROR = /SQLSTATE|syntax error at or near|You have an error in your SQL syntax|ORA-\d{5}|\b(?:SELECT\b[^;]{1,200}\bFROM|INSERT INTO|UPDATE\b[^;]{1,80}\bSET|DELETE FROM)\b|\bselect\s+(?:\*|[\w."`]+(?:\s*,\s*[\w."`]+)+)\s+from\s+[\w."`]+/;
const DEBUG_PAGE = [
  [/You're seeing this error because you have <code>DEBUG = True<\/code>|DEBUG = True in your Django settings/i, 'a Django debug page'],
  [/window\.ignite\(|(?:facade|spatie|laravel)\/ignition|Whoops! There was an error|class="Whoops container"/i, 'a Laravel debug page'],
  [/Action Controller: Exception caught/, 'a Rails error page'],
  [/Werkzeug Debugger|__debugger__/, 'a Werkzeug debugger page'],
  [/nextjs__container_errors|data-nextjs-dialog-overlay/, 'a Next.js development error overlay'],
];
// What a text shows a visitor about the server. On an error answer (4xx, 5xx) every sign counts. On a
// normal answer only the strong ones do: two or more stack frames, a traceback, a debug page.
function leaksIn(text, { error, debugOnly = false }) {
  const t = String(text || '');
  const out = [];
  const debug = DEBUG_PAGE.find(([re]) => re.test(t));
  if (debug) out.push(debug[1]);
  if (debugOnly) return out;
  const frames = (t.match(NODE_FRAME) || []).length;
  if (frames >= (error ? 1 : 2) || OTHER_TRACE.test(t)) out.push('a stack trace');
  if (error || out.length) { if (SERVER_PATH.test(t)) out.push('server file paths'); }
  if (error && SQL_ERROR.test(t)) out.push('SQL');
  return out;
}

// ---- What the other scripts already saw (never needed, only added when it is there) ------------------
function seenElsewhere(audit) {
  if (!audit) return [];
  const files = [['explore.mjs', join(audit, 'explore', 'explore.json')]];
  try { for (const d of readdirSync(join(audit, 'walks'))) files.push(['walk.mjs', join(audit, 'walks', d, 'walk.json')]); } catch {}
  const out = new Map();
  for (const [by, file] of files) {
    let data; try { data = JSON.parse(readFileSync(file, 'utf8')); } catch { continue; }
    const walk = v => {
      if (typeof v === 'string') { const m = v.match(/^(\d{3}|failed) (GET|POST|PUT|PATCH|DELETE) (\/[^\s?#]*)/); if (m) out.set(`${m[2]} ${endpoint(m[3])} ${m[1]}`, { call: `${m[2]} ${endpoint(m[3])}`, status: m[1], by }); }
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(data);
  }
  return [...out.values()].slice(0, 40);
}

// ---- The run ---------------------------------------------------------------------------------------------
async function main() {
  const args = process.argv.slice(2);
  const valueFlags = ['--routes', '--crawl', '--session', '--profile', '--out', '--audit'];
  const target = args.find((a, i) => !a.startsWith('--') && !valueFlags.includes(args[i - 1]));
  const flag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  if (!target) { console.error('usage: node <skill>/scripts/surface.mjs <index.html|url> --audit <audit folder> [--routes ...] [--crawl crawl.json] [--profile dir] [--session file] [--out dir]'); process.exit(2); }
  const paths = auditPaths(args, 'surface');
  const outDir = paths.out;
  mkdirSync(outDir, { recursive: true });
  const { session, profile, landed } = signInFlags(args, 'surface');

  const site = await openTarget(target, 'surface');
  const start = site.startUrl, appSite = siteOf(new URL(start).hostname), https = start.startsWith('https:');
  const local = u => String(u).replace(/^https?:\/\/127\.0\.0\.1:\d+/, '');
  const place = placeOf(start);
  const urls = pagesToVisit({ startUrl: start, remote: site.remote, routes: flag('--routes'), crawl: paths.crawl, landed, name: 'surface' });

  // Pass A: the pages, as the audit sees them (signed in when it has a sign-in).
  const opened = await openContext({ session, profile, name: 'surface', url: landedOn(landed, start) || start });
  const signedIn = opened.mode !== 'none';
  const A = watch(opened.context, appSite, 'A');
  A.views = []; A.jar = []; let userAgent = null;
  try {
    await keepErrorBodies(opened.context, opened.page, A);
    for (const url of urls) A.views.push(await visit(opened.page, url, A, site.remote));
    A.jar = await opened.context.cookies().catch(() => []);
    userAgent = await opened.page.evaluate(() => navigator.userAgent).catch(() => null);
  } finally {
    A.done = true; // the sign-in check that close() may run is not the app's traffic
    await opened.close();
  }
  const signedOutMidRun = process.exitCode === SIGNED_OUT_EXIT;

  // Pass B: what a signed-out visitor gets on the start page. Only when pass A was signed in:
  // otherwise pass A is that visitor already.
  let B = null;
  if (site.remote && signedIn) {
    const out = await openContext({ name: 'surface', url: start });
    B = watch(out.context, appSite, 'B');
    B.views = []; B.jar = [];
    try {
      await keepErrorBodies(out.context, out.page, B);
      B.views.push(await visit(out.page, start, B, true));
      B.jar = await out.context.cookies().catch(() => []);
    } finally { B.done = true; await out.close(); }
  }
  const recs = [...A.recs, ...(B ? B.recs : [])];
  const ownCalls = recs.filter(r => r.own && (r.type === 'fetch' || r.type === 'xhr'));

  // ---- What the script will ask itself: a fixed list, built before the first request ----------------
  // Source maps the scripts name.
  const maps = new Map(); // address -> { by: scripts that name it, pages }
  for (const r of recs) if (r.type === 'script' && r.own && r.map) { const m = maps.get(r.map) || { by: new Set(), pages: new Set() }; m.by.add(place(r.url)); m.pages.add(local(r.page)); maps.set(r.map, m); }
  const mapsAsked = [...maps.keys()].slice(0, MAP_MAX);
  // The signed-out replay: GET data calls the signed-in app made, that hold user data, that the
  // signed-out page did not make itself. Each exact address once.
  const replay = { ran: false, why_not: null, candidates: 0, asked: 0, skipped: 0, not_asked: { signed_out_page_calls_it: 0, no_user_data: 0, key_in_address: 0, looks_like_an_action: 0 }, answers_the_page_never_read: 0, same_data: 0, results: [] };
  const toAsk = [];
  if (!site.remote) replay.why_not = 'served from a local file';
  else if (!signedIn) replay.why_not = 'the audit has no sign-in, so there is no signed-in answer to compare with';
  else if (signedOutMidRun) replay.why_not = 'the app signed us out during the run, so the signed-in answers cannot be trusted';
  else {
    replay.ran = true;
    const signedOutCalls = new Set((B ? B.recs : []).filter(r => r.method === 'GET').map(r => r.url));
    const seen = new Set();
    for (const r of A.recs) {
      if (!r.own || r.method !== 'GET' || !['fetch', 'xhr'].includes(r.type) || r.status !== 200 || seen.has(r.url)) continue;
      // No signed-in answer on record (the page never read it, or it was over the size limit): nothing to compare with.
      if (r.body === null || r.cut) { if (!A.recs.some(x => x.url === r.url && x.method === 'GET' && x.status === 200 && x.body !== null && !x.cut)) { seen.add(r.url); replay.answers_the_page_never_read++; } continue; }
      if (!holdsData(r.body)) continue;
      seen.add(r.url); replay.candidates++;
      const facts = looksLikeUserData(r.body, new URL(r.url).pathname);
      if (looksLikeAnAction(r.url)) replay.not_asked.looks_like_an_action++;
      else if (signedOutCalls.has(r.url)) replay.not_asked.signed_out_page_calls_it++;
      else if (KEY_IN_QUERY.test(new URL(r.url).search)) replay.not_asked.key_in_address++;
      else if (!facts.user) replay.not_asked.no_user_data++;
      else if (!maps.has(r.url)) toAsk.push({ url: r.url, body: r.body, fields: facts.fields, pages: [...new Set(A.recs.filter(x => x.url === r.url).map(x => local(x.page)))] });
    }
    replay.skipped = Math.max(0, toAsk.length - REPLAY_MAX);
    toAsk.length = Math.min(toAsk.length, REPLAY_MAX);
  }
  const lookOnly = makeLookOnly({ appUrl: start, userAgent, allowed: [
    ...mapsAsked.map(url => ({ url, why: `source map named by ${[...maps.get(url).by].join(', ')}` })),
    ...toAsk.map(c => ({ url: c.url, why: 'the signed-in app called it: asked once more with no sign-in' })),
  ] });

  // ---- Secrets and source maps ------------------------------------------------------------------------
  const secrets = new Map(); // full value (in memory only) -> what is safe to print
  const noteSecrets = (found, file, where, page) => {
    for (const { raw, ...safe } of found) {
      const s = secrets.get(raw) || { ...safe, files: new Map(), pages: new Set() };
      if (!s.files.has(file)) s.files.set(file, where);
      if (page) s.pages.add(page);
      secrets.set(raw, s);
    }
  };
  for (const r of recs) {
    if (!r.own) continue; // another site's script is that site's business
    if (r.type === 'script') noteSecrets(r.secrets, place(r.url), 'script', local(r.page));
    if (r.type === 'document' && r.body) for (const m of r.body.matchAll(/<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi)) noteSecrets(scanText(m[1]), place(r.url), 'inline', local(r.page));
  }
  const publicMaps = [];
  for (const url of mapsAsked) {
    const res = await lookOnly(url);
    const isMap = res.status === 200 && /^\s*\{/.test(res.body) && /"mappings"\s*:|"version"\s*:\s*3\b/.test(res.body);
    if (!isMap) continue;
    publicMaps.push({ map: place(url), named_by: [...maps.get(url).by], pages: [...maps.get(url).pages] });
    const found = scanText(res.body); // the original source sits in the map as text, so a key in it reads the same
    for (const page of maps.get(url).pages) noteSecrets(found, place(url), 'map', page);
  }

  // ---- Leads ---------------------------------------------------------------------------------------------
  const leads = [];
  const lead = (kind, what, pages, detail) => leads.push({ id: null, kind, what, pages: [...new Set(pages)].filter(Boolean), detail });

  for (const s of secrets.values()) {
    const files = [...s.files.keys()], where = s.files.get(files[0]);
    const shown = `(pattern ${s.pattern}, value ${s.value})`;
    const kind = s.weight === 'check' ? `${s.label}` : `what looks like ${s.label}`;
    const first = where === 'script' ? `The page loads ${files[0]}, which holds ${kind} ${shown}.`
      : where === 'inline' ? `The page ${files[0]} holds ${kind} in its own script ${shown}.`
      : `The source map ${files[0]}, which anyone can load, holds ${kind} ${shown}.`;
    const also = files.length > 1 ? ` It is also in ${some(files.slice(1), 4)}.` : '';
    const end = s.weight === 'check' ? ' Keys of this kind are often meant to be public. Check that this key is restricted to your site.'
      : s.may_be_own ? ' Anyone who gets the page can read it. If it is your own sign-in token, reject this lead. If not, move it to the server and replace it.'
      : ' Anyone can read it in the browser. Move it to the server and replace the key.';
    lead('secret-in-page', first + also + end, [...s.pages], { pattern: s.pattern, value: s.value, weight: s.weight, files });
  }

  if (site.remote && publicMaps.length) {
    const names = publicMaps.map(m => m.map);
    lead('public-source-map', `The app serves ${names.length === 1 ? `its source map ${names[0]}` : `${names.length} source maps (${some(names, 4)})`} to anyone. With ${names.length === 1 ? 'it' : 'them'} a visitor can read the original source code, comments included. Stop publishing source maps, or keep them behind a sign-in.`,
      publicMaps.flatMap(m => m.pages), { maps: publicMaps.map(({ pages, ...m }) => m) });
  }

  // Headers, cookies, CORS, errors and backend health need a real server.
  const headers = site.remote ? { checked: true } : { checked: false, why: 'served from a local file: server headers and cookies not checked' };
  let cookies = [];
  const backend = { checked: site.remote, calls: [], seen_by_other_scripts: seenElsewhere(paths.audit) };
  if (site.remote) {
    const mainA = headerFacts(A.views[0], https), mainB = headerFacts(B && B.views[0], https);
    headers.main_page = mainA || { url: local(start), status: null, note: 'the start page gave no answer' };
    headers.main_page_signed_out = B ? (mainB || { url: local(start), status: null, note: 'the start page gave no answer signed out' }) : null;
    for (const v of [headers.main_page, headers.main_page_signed_out]) if (v && v.url) v.url = local(v.url);
    const missing = [];
    for (const h of HEADERS) {
      const a = mainA && /^missing/.test(mainA[h]), b = mainB && /^missing/.test(mainB[h]);
      if (a || b) missing.push({ header: h, where: mainB && a !== b ? (a ? 'the main page signed in' : 'the main page signed out') : 'the main page', note: /report-only/.test((a ? mainA : mainB)[h]) ? 'only in report-only mode, which blocks nothing' : null });
    }
    // An API answer only needs X-Content-Type-Options: nobody asks for a CSP on JSON.
    const answered = ownCalls.filter(r => r.status && ![204, 304].includes(r.status) && !(r.status >= 300 && r.status < 400));
    const bare = [...new Set(answered.filter(r => !/nosniff/i.test(r.headers['x-content-type-options'] || '')).map(r => endpoint(place(r.url))))];
    headers.api = { responses: answered.length, without_x_content_type_options: bare };
    if (missing.length || bare.length) {
      const names = missing.map(m => m.header + (m.note ? ` (${m.note})` : ''));
      const sameWhere = new Set(missing.map(m => m.where)).size <= 1;
      const parts = [];
      if (missing.length) parts.push(sameWhere ? `${missing[0].where[0].toUpperCase() + missing[0].where.slice(1)} is sent without ${list(names)}` : `The main page is sent without ${list(missing.map((m, i) => `${names[i]} (${m.where.replace('the main page ', '')})`))}`);
      if (bare.length) parts.push(`${plural(bare.length, 'API address', 'API addresses')} answer${bare.length === 1 ? 's' : ''} without X-Content-Type-Options (${some(bare, 4)})`);
      const all = [...new Set([...missing.map(m => m.header), ...(bare.length ? ['X-Content-Type-Options'] : [])])];
      const why = all.length <= 2 ? all.map(h => HEADER_WHY[h]).join(' ') : 'These headers tell the browser to block common attacks: injected scripts, the app shown inside another site, guessed file types.';
      lead('missing-security-headers', `${parts.join('. ')}. ${why} Add ${all.length === 1 ? 'it' : 'them'} on the server or the host.`, [local(start)], { main_page: missing, api_without_x_content_type_options: bare });
    }

    cookies = cookieFacts(A, B, { https, signedIn, appSite, local });
    const weak = cookies.filter(c => c.missing.length);
    if (weak.length) {
      const flags = [...new Set(weak.flatMap(c => c.missing))];
      const why = { HttpOnly: 'Without HttpOnly any script on the page can read the cookie, so one injected script can take over the session.', Secure: 'Without Secure the cookie can travel over an unprotected connection.', SameSite: 'Without SameSite another website can make requests that carry the cookie.' };
      const first = weak.length === 1 ? `The session cookie "${weak[0].name}" is set without ${list(weak[0].missing)}.` : `${weak.length} session cookies are set without a flag that protects them: ${weak.map(c => `"${c.name}" lacks ${list(c.missing)}`).join(', ')}.`;
      lead('weak-cookie', `${first} ${flags.map(f => why[f]).join(' ')} Set ${flags.length === 1 ? flags[0] : 'the missing flags'} on ${weak.length === 1 ? 'it' : 'them'} on the server.`, (weak.flatMap(c => c.pages).length ? weak.flatMap(c => c.pages) : [local(start)]).slice(0, 12), { cookies: weak.map(c => ({ name: c.name, missing: c.missing })) });
    }

    // Leaky errors: the app's own documents and data answers, and what a page shows. Never a script
    // file: a bundle that holds the words is not an error page.
    const leaks = new Map(); // where -> { shows, pages, call }
    const noteLeak = (where, shows, page, call = null) => { if (!shows.length) return; const l = leaks.get(where) || { where, shows: new Set(), pages: new Set(), call }; shows.forEach(s => l.shows.add(s)); l.pages.add(page); leaks.set(where, l); };
    for (const r of recs) {
      if (!r.own || r.body === null || !['document', 'fetch', 'xhr'].includes(r.type)) continue;
      const error = r.status >= 400, call = `${r.method} ${endpoint(place(r.url))}`;
      noteLeak(`${call} (${r.status})`, leaksIn(r.body, { error, debugOnly: !error && r.type === 'document' }), local(r.page), r.type === 'document' ? null : call);
    }
    // A page that shows a trace: only a short page (an error page), so a chat that quotes one is left alone.
    for (const v of [...A.views, ...(B ? B.views : [])]) {
      const shows = leaksIn(v.text, { error: false, debugOnly: v.text.length > 8000 });
      const call = [...leaks.values()].find(l => l.pages.has(local(v.url)));
      if (shows.length && !call) noteLeak(`the page ${place(v.url)}`, shows, local(v.url));
    }
    const leaky = [...leaks.values()];
    if (leaky.length) {
      const say = l => `${l.where}: ${list([...l.shows])}`;
      const first = leaky.length === 1
        ? (/^the page/.test(leaky[0].where) ? `${leaky[0].where[0].toUpperCase() + leaky[0].where.slice(1)} shows ${list([...leaky[0].shows])}.` : `${leaky[0].where.replace(/ \((\d+)\)$/, ' answers $1')} with ${list([...leaky[0].shows])} in its body.`)
        : `${leaky.length} answers show server details to a visitor: ${some(leaky.map(say), 4)}.`;
      lead('leaky-error', `${first} This shows a visitor how the server is built, which helps an attacker. Send a short error message and keep the details in the server log.`, leaky.flatMap(l => [...l.pages]), { answers: leaky.map(l => ({ where: l.where, shows: [...l.shows] })) });
    }
    const leakyCalls = new Set(leaky.map(l => l.call).filter(Boolean));

    // Data reachable signed out: each address once, exactly as the app called it.
    const open = new Map(); // endpoint -> { fields, pages }
    for (const c of toAsk) {
      const res = await lookOnly(c.url);
      replay.asked++;
      const same = res.status === 200 && !res.cut && sameData(c.body, res.body);
      const result = same ? 'the same data' : res.status === 200 ? 'a different answer' : res.status >= 300 && res.status < 400 ? 'a redirect, not followed' : res.status === 0 ? res.error : `refused (${res.status})`;
      const path = endpoint(place(c.url));
      replay.results.push({ address: path, signed_in: 200, signed_out: res.status || null, result });
      if (!same) continue;
      replay.same_data++;
      const o = open.get(path) || { fields: [], pages: new Set() };
      for (const f of looksLikeUserData(res.body, path).fields) if (!o.fields.includes(f)) o.fields.push(f);
      c.pages.forEach(p => o.pages.add(p));
      open.set(path, o);
    }
    for (const [path, o] of open) {
      lead('api-no-auth', `GET ${path} answers without a sign-in: asked once more with no session, it returned the same data as signed in (fields: ${some(o.fields, 12) || 'none named'}). Anyone who has the address can read it. Check the session on the server before answering. If this data is meant to be public, reject this lead.`,
        [...o.pages], { address: path, fields: o.fields.slice(0, 40) });
    }

    // Open CORS, from recorded answers only. No request with a made-up Origin is ever sent.
    const cors = [...new Set(recs.filter(r => r.own && /^(\*|null)$/.test((r.headers['access-control-allow-origin'] || '').trim()) && /true/i.test(r.headers['access-control-allow-credentials'] || '')).map(r => endpoint(place(r.url))))];
    headers.cors = { open: cors };
    if (cors.length) {
      lead('open-cors', `${some(cors, 4)} ${cors.length === 1 ? 'answers' : 'answer'} with Access-Control-Allow-Origin set to any site together with Access-Control-Allow-Credentials: true. That invites any website to call the app in a signed-in visitor's name. Name the sites that may call it.`,
        recs.filter(r => r.own && cors.includes(endpoint(place(r.url)))).map(r => local(r.page)), { addresses: cors });
    }

    // Backend health: the app's own data calls in pass A. A 401 or 403 with no sign-in is the app
    // asking "who is this?", not a failure.
    const groups = new Map();
    for (const r of A.recs) {
      if (!r.own || !['fetch', 'xhr'].includes(r.type)) continue;
      const call = `${r.method} ${endpoint(place(r.url))}`;
      const g = groups.get(call) || { call, times: 0, statuses: new Set(), slowest: 0, pages: new Set(), failed: new Set(), dead: false, repeats: 0, stream: false };
      g.times++; g.pages.add(local(r.page));
      if (r.status) g.statuses.add(r.status);
      if (/event-stream/.test(r.headers['content-type'] || '')) g.stream = true;
      const ms = r.ms ?? r.first_ms ?? 0; // a body the page never read has no end time: the time to the answer counts
      if (ms > g.slowest) g.slowest = ms;
      if (r.status === 404) g.dead = true;
      else if (r.status >= 400 && !(!signedIn && [401, 403].includes(r.status))) g.failed.add(String(r.status));
      else if (r.failed && !/abort|cancel/i.test(r.failed) && r.status === null) g.failed.add('no answer');
      groups.set(call, g);
    }
    // The same call 3 or more times in one page load, started within 1.5 seconds: a burst, not polling.
    const bursts = new Map();
    for (const r of A.recs) if (r.own && ['fetch', 'xhr'].includes(r.type)) { const k = `${r.page} ${r.method} ${r.url}`; bursts.set(k, [...(bursts.get(k) || []), r]); }
    for (const rs of bursts.values()) {
      const t = rs.map(r => r.t0).sort((a, b) => a - b);
      let most = 0;
      for (let i = 0; i < t.length; i++) most = Math.max(most, t.filter(x => x >= t[i] && x - t[i] <= 1500).length);
      const g = groups.get(`${rs[0].method} ${endpoint(place(rs[0].url))}`);
      if (most >= REPEATS && g) g.repeats = Math.max(g.repeats, most);
    }
    const capped = {};
    const health = (kind, g, what) => { capped[kind] = (capped[kind] || 0) + 1; if (capped[kind] <= PER_KIND) lead(kind, what, [...g.pages], { call: g.call, statuses: [...g.statuses], times: g.times, slowest_ms: g.slowest }); };
    for (const g of groups.values()) {
      const leaks = leakyCalls.has(g.call);
      g.note = [leaks && 'shows server details (see the leaky-error lead)', g.dead && 'answers 404', g.failed.size && !leaks && `failed (${[...g.failed].join(', ')})`, g.slowest > SLOW_MS && !g.stream && 'slow', g.repeats && `asked ${g.repeats} times in one load`].filter(Boolean).join(', ');
      if (g.failed.size && !leaks) health('failed-call', g, `${g.call} failed (${[...g.failed].join(', ')}) while ${plural(g.pages.size, 'page')} loaded. A part of the screen has no data behind it, often with no message to the visitor. Find why the server refuses or breaks on this call.`);
      if (g.slowest > SLOW_MS && !g.stream) health('slow-call', g, `${g.call} took ${(g.slowest / 1000).toFixed(1)} seconds to answer. Over 2 seconds a visitor sees a screen that looks stuck. Make the call faster, or show that it is loading.`);
      if (g.repeats) health('repeated-call', g, `The page asks for ${g.call} ${g.repeats} times in one load. The same answer is fetched again and again, which slows the page and loads the server. Ask once and reuse the answer.`);
      if (g.dead) health('dead-endpoint', g, `The app calls ${g.call}, which answers 404 (not found). This is a dead or leftover feature: the page asks for something the server no longer has. Remove the call, or bring the endpoint back.`);
    }
    backend.calls = [...groups.values()].map(g => ({ call: g.call, times: g.times, statuses: [...g.statuses].sort(), slowest_ms: g.slowest, pages: [...g.pages], note: g.note }));
    backend.not_listed_as_leads = Object.fromEntries(Object.entries(capped).filter(([, n]) => n > PER_KIND).map(([k, n]) => [k, n - PER_KIND]));
  }

  // One sequence, in a fixed order: security first, backend health after.
  const ORDER = ['secret-in-page', 'public-source-map', 'missing-security-headers', 'weak-cookie', 'leaky-error', 'api-no-auth', 'open-cors', 'failed-call', 'slow-call', 'repeated-call', 'dead-endpoint'];
  leads.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  leads.forEach((l, i) => { l.id = `B${String(i + 1).padStart(2, '0')}`; });

  // ---- Write ------------------------------------------------------------------------------------------------
  const requestsSent = lookOnly.sent.map(r => ({ method: r.method, url: local(r.url), why: r.why }));
  // What the pages sent by themselves that is not a GET (a token refresh, for one): the app's doing, said so the owner sees all of it.
  const notGet = [...new Set(recs.filter(r => r.own && !['GET', 'HEAD', 'OPTIONS'].includes(r.method)).map(r => `${r.method} ${endpoint(place(r.url))}`))];
  const otherSites = recs.filter(r => !r.own && /^https?:/.test(r.url)).length;
  const json = {
    target, pages: urls.map(local), signed_in_with: signedIn ? opened.label : null, look_only: LOOK_ONLY,
    local_file: !site.remote,
    traffic: { requests_recorded: recs.length, to_other_sites: otherSites, bodies_not_read: A.unread + (B ? B.unread : 0), signed_out_pass: !!B, calls_the_pages_made_that_are_not_get: notGet },
    requests_sent: requestsSent,
    replay,
    source_maps: { named: maps.size, asked: mapsAsked.length, not_asked: maps.size - mapsAsked.length, public: publicMaps.map(({ pages, ...m }) => m) },
    headers, cookies: cookies.map(({ pages, ...c }) => c), backend,
    leads, dialogs_closed: dialogList(local), not_followed: notFollowedList(local),
  };
  writeFileSync(join(outDir, 'surface.json'), scrub(JSON.stringify(json, null, 2)) + '\n');

  const KIND = { 'secret-in-page': 'Secret in the page', 'public-source-map': 'Public source map', 'missing-security-headers': 'Security headers', 'weak-cookie': 'Session cookie flags', 'leaky-error': 'Leaky error', 'api-no-auth': 'Data reachable signed out', 'open-cors': 'Open CORS', 'failed-call': 'Failed call', 'slow-call': 'Slow call', 'repeated-call': 'Repeated call', 'dead-endpoint': 'Dead endpoint' };
  const md = ['# Backend and security (look only)', '', LOOK_ONLY, '',
    `It loaded the same ${plural(urls.length, 'page')} a visitor loads, asked ${replay.asked} of the app's own GET URLs once more without the sign-in, read ${plural(mapsAsked.length, 'source map')} that the app's scripts name, sent no POST, PUT, PATCH or DELETE, changed no ID or parameter, tried no login and touched no other host.`, '',
    `${signedIn ? `Signed in with ${opened.label}${B ? ', and the start page once more signed out' : ''}.` : 'Not signed in: the pages were loaded as any visitor gets them.'} ${plural(leads.length, 'lead')}.`
    + (notGet.length ? ` While loading, the app's own pages made ${notGet.length === 1 ? '1 call that is not GET' : `${notGet.length} calls that are not GET`} (${some(notGet, 3)}): that is the app, as for any visitor, not this script.` : '')
    + (otherSites ? ` The pages also made ${plural(otherSites, 'request')} to other sites (fonts, analytics and the like): recorded, not judged.` : ''), ''];
  if (!site.remote) md.push('> **Served from a local file: server headers and cookies not checked.** A local file has no real server to judge, so errors, CORS, backend health and the signed-out replay are skipped too. Only the scripts and their source maps were scanned for secrets.', '');
  if (signedOutMidRun) md.push('> **The app signed us out during this run.** What was recorded after that point came from the sign-in page. Run login.mjs again, then run this again.', '');
  md.push('Copy this section into the pain map\'s **Backend and security (look only)** section. Every lead (B##) is for the reviewer to confirm: a pain ID, or Rejected with the reason.', '',
    '## Leads', '', '| Lead | Check | What it saw | Where |', '| --- | --- | --- | --- |',
    ...(leads.length ? leads.map(l => `| ${l.id} | ${KIND[l.kind]} | ${cell(l.what)} | ${cell(some(l.pages, 4)) || 'the start page'} |`) : ['| none | | Nothing to report from what the app sends | |']));
  for (const [kind, n] of Object.entries(backend.not_listed_as_leads || {})) md.push('', `${n} more ${KIND[kind].toLowerCase()} group(s) are in the backend health table below, not listed as leads.`);
  if (site.remote) {
    md.push('', '## Security headers', '', `| Header | Main page${B ? ' (signed in)' : ''} |${B ? ' Main page (signed out) |' : ''}`, `| --- | --- |${B ? ' --- |' : ''}`,
      ...HEADERS.map(h => `| ${h} | ${(headers.main_page || {})[h] || 'no answer'} |${B ? ` ${(headers.main_page_signed_out || {})[h] || 'no answer'} |` : ''}`),
      '', `API answers (the app's own data calls): ${headers.api.responses} read, ${headers.api.without_x_content_type_options.length ? `${headers.api.without_x_content_type_options.length} address(es) without X-Content-Type-Options (${some(headers.api.without_x_content_type_options, 6)})` : 'all sent with X-Content-Type-Options'}. Open CORS: ${headers.cors.open.length ? some(headers.cors.open, 6) : 'none seen'}. Strict-Transport-Security only counts on https.`,
      '', '## Cookies', '', 'Names and flags only, never a value. Only session cookies are judged. Secure only counts on https. SameSite is read from the Set-Cookie header, because the browser fills in a default.', '',
      '| Cookie | Session cookie | HttpOnly | Secure | SameSite | Seen in | Missing |', '| --- | --- | --- | --- | --- | --- | --- |',
      ...(cookies.length ? cookies.map(c => `| ${cell(c.name)} | ${c.session ? 'yes' : 'no'} | ${c.http_only ? 'yes' : 'no'} | ${c.secure ? 'yes' : 'no'} | ${c.same_site} | ${c.seen_in} | ${c.missing.join(', ') || (c.session ? 'nothing' : 'not judged')} |`) : ['| none | | | | | | |']),
      '', '## Asked again without the sign-in', '');
    if (!replay.ran) md.push(`Not done: ${replay.why_not}.`);
    else {
      md.push(`${plural(replay.candidates, 'GET address', 'GET addresses')} the signed-in app called returned data. ${replay.asked} ${replay.asked === 1 ? 'was' : 'were'} asked once more, exactly as the app called ${replay.asked === 1 ? 'it' : 'them'}, with no cookie and no Authorization header. ${replay.skipped} skipped (the limit is ${REPLAY_MAX}). Not asked: ${replay.not_asked.signed_out_page_calls_it} the signed-out page calls itself (public), ${replay.not_asked.no_user_data} with no user data in the answer, ${replay.not_asked.key_in_address} with a key in the address, ${replay.not_asked.looks_like_an_action} whose address reads like an action (sign out, delete, send, pay, export).${replay.answers_the_page_never_read ? ` ${replay.answers_the_page_never_read} more could not be compared: the page never read the answer, so there is no signed-in copy.` : ''}`, '',
        '| Address | Signed in | Without the sign-in | Result |', '| --- | --- | --- | --- |',
        ...(replay.results.length ? replay.results.map(r => `| GET ${cell(r.address)} | ${r.signed_in} | ${r.signed_out || 'no answer'} | ${r.result} |`) : ['| none asked | | | |']));
    }
    md.push('', '## Backend health', '', `The app's own data calls while the pages loaded. Failed: 4xx or 5xx. Slow: over ${SLOW_MS / 1000} seconds. Repeated: the same call ${REPEATS} or more times in one load. Dead: answers 404.`, '',
      '| Call | Times | Status | Slowest | Pages | Note |', '| --- | --- | --- | --- | --- | --- |',
      ...(backend.calls.length ? backend.calls.map(c => `| ${cell(c.call)} | ${c.times} | ${c.statuses.join(', ') || 'no answer'} | ${c.slowest_ms >= 1000 ? (c.slowest_ms / 1000).toFixed(1) + ' s' : c.slowest_ms ? c.slowest_ms + ' ms' : 'under 1 ms'} | ${cell(some(c.pages, 3))} | ${c.note || 'fine'} |`) : ['| none | | | | | The pages made no data calls to their own site |']));
    if (backend.seen_by_other_scripts.length) md.push('', 'Also seen by the other scripts of this audit (the host is not on record there, so these are signals, not leads):', '', '| Call | Answer | Seen by |', '| --- | --- | --- |', ...backend.seen_by_other_scripts.map(e => `| ${cell(e.call)} | ${e.status} | ${e.by} |`));
  }
  md.push('', '## Requests this script sent itself', '', 'On top of loading the pages. All GET, each address once, no cookie, no redirect followed.', '',
    '| Method | Address | Why |', '| --- | --- | --- |',
    ...(requestsSent.length ? requestsSent.map(r => `| ${r.method} | ${cell(r.url)} | ${cell(r.why)} |`) : ['| none | | It sent no request of its own |']));
  if (maps.size > mapsAsked.length) md.push('', `${maps.size - mapsAsked.length} more source map(s) are named by scripts and were not asked (the limit is ${MAP_MAX}).`);
  if (!site.remote && publicMaps.length) md.push('', `${plural(publicMaps.length, 'source map')} sit next to the scripts (${some(publicMaps.map(m => m.map), 4)}). Check that they are not published with the app.`);
  if (json.traffic.bodies_not_read) md.push('', `${json.traffic.bodies_not_read} answer(s) were not read (the limit is ${BODY_MAX} per pass).`);
  md.push(...dialogNote(local));
  md.push(...notFollowedNote(local));
  writeFileSync(join(outDir, 'surface.md'), scrub(md.join('\n')) + '\n');
  site.stop();
  console.log(`surface: ${plural(urls.length, 'page')}${signedIn ? ', signed in and signed out' : ''}, ${plural(leads.length, 'lead')}, ${requestsSent.length} GET request(s) of its own, nothing else sent · ${outDir}`);
  process.exit(process.exitCode || 0);
}

// Compare as file URLs so this also runs on Windows (D:\\... vs file:///D:/...).
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  // A failure never prints a body or a secret: only where it stopped.
  main().catch(e => { console.error(`surface: stopped: ${scrub(String((e && e.message) || e).split('\n')[0].slice(0, 200))}`); process.exit(1); });
}

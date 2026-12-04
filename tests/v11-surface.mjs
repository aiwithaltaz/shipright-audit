#!/usr/bin/env node
// Backend and security, look only (0.11, brief step 9): surface.mjs reads what an app sends to any
// visitor and reports a key in a script, a public source map, missing security headers, a weak session
// cookie, a leaky error and data that answers without a sign-in. It must never attack: these checks
// prove it sent nothing but GET, asked nothing the app did not name, and never shows a key in full.
// Run them alone: node tests/v11-surface.mjs
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { startSurfaceApp } from './fixtures/surface-app/server.mjs';
import { check, samplePainMap } from '../skills/shipright-audit/scripts/check-stage.mjs';
import { makeLookOnly, findSecrets, mask, scrub, sameData, looksLikeUserData, looksLikeAnAction, LOOK_ONLY } from '../skills/shipright-audit/scripts/surface.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const S = 'skills/shipright-audit/scripts/';
const tmp = name => mkdtempSync(join(tmpdir(), `${name}-`));
const readJson = (file, fallback = {}) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
const readText = file => (existsSync(file) ? readFileSync(file, 'utf8') : '');
const runNode = (args, env = {}) => new Promise(res => {
  const p = spawn(process.execPath, args, { cwd: root, env: { ...process.env, ...env } });
  let out = '', err = '';
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
  p.on('close', code => res({ code, out, err }));
});
// Run surface.mjs on the fixture server, signed in the way tests/run.mjs section 9 does: a session file
// that holds the fixture's cookie. Everything the server was asked is in app.log.
async function audit({ clean = false } = {}) {
  const app = await startSurfaceApp({ clean });
  const dir = tmp('v11-surface'), sess = join(dir, 'session.json');
  writeFileSync(sess, JSON.stringify({ cookies: [{ name: app.cookie, value: app.session, domain: '127.0.0.1', path: '/', expires: -1, httpOnly: clean, secure: false, sameSite: 'Lax' }], origins: [] }));
  const r = await runNode([S + 'surface.mjs', app.url, '--session', sess, '--audit', dir]);
  app.stop();
  const out = join(dir, 'surface');
  return { app, r, json: readJson(join(out, 'surface.json'), { leads: [], requests_sent: [], replay: { results: [] } }), jsonText: readText(join(out, 'surface.json')), md: readText(join(out, 'surface.md')) };
}
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = claims => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}.${['q7Lm2Pk5', 's1Gn4tu9'].join('')}`;

export async function surfaceTests(ok, { hasPw } = {}) {
  // The gate and the written rules (no browser needed).
  {
    const dir = leads => { const d = tmp('v11-surface-gate'); for (const sub of ['screens', 'surface']) mkdirSync(join(d, sub)); for (const f of ['screens/home-1280.png', 'screens/book-1280.png', 'screens/home-390.png']) writeFileSync(join(d, f), ''); if (leads) writeFileSync(join(d, 'surface/surface.json'), JSON.stringify({ look_only: LOOK_ONLY, leads })); return d; };
    const good = samplePainMap();
    const leads = [{ id: 'B01', kind: 'secret-in-page' }, { id: 'B02', kind: 'missing-security-headers' }];
    const d = dir(leads);
    const withLeads = good + '\n## Script leads\n| Lead | Check | Decision |\n|---|---|---|\n| B01 | secret-in-page | P01 |\n| B02 | missing-security-headers | Rejected: the host adds the header on the live site |\n';
    const HEAD = '\n## Backend and security (look only)\n\n';
    const TABLE = '| Check | What was seen | Verdict |\n|---|---|---|\n';
    const rows = ['| Secrets in the page | B01: a live payment secret key in /app.js, value ****6HcY | P01 |', '| Security headers | B02: no Content-Security-Policy on the main page | Fine: the host adds it on the live site |', '| Cookies | The session cookie has HttpOnly, Secure and SameSite | Fine |'];
    const sec = (line, list) => HEAD + (line ? LOOK_ONLY + '\n\n' : '') + TABLE + list.join('\n') + '\n';
    const fails = (map, words) => check(map, d).some(e => e.includes(words));
    const fake = ['sk', 'live', 'Zx8Kq2Lm9Tv4Rb7Yc3Nd6HcY'].join('_');
    const cases = [
      ['the section with the line, a row per check and both leads named passes', check(withLeads + sec(true, rows), d).length === 0],
      ['no section', fails(withLeads, 'Missing section "## Backend and security (look only)"')],
      ['the line is missing', fails(withLeads + sec(false, rows), `keep the line "${LOOK_ONLY}"`)],
      ['no table', fails(withLeads + HEAD + LOOK_ONLY + '\n', 'add the table (Check, What was seen, Verdict)')],
      ['a lead that is not named', fails(withLeads + sec(true, [rows[0], rows[2]]), 'the lead B02 (missing-security-headers) is not named')],
      ['a row with no verdict', fails(withLeads + sec(true, [rows[0], rows[1], '| Cookies | The session cookie has HttpOnly | |']), 'the verdict must be Fine, the pain ID')],
      ['a pain that is not in Pains', fails(withLeads + sec(true, [rows[0].replace('| P01 |', '| P77 |'), rows[1], rows[2]]), 'P77 is not in Pains')],
      ['a B## lead with no decision in Script leads', check(good + sec(true, rows), d).some(e => e.includes('Missing section "## Script leads"')) && check(withLeads.replace('| B02 | missing-security-headers | Rejected: the host adds the header on the live site |\n', '') + sec(true, rows), d).some(e => e.includes('Script leads: B02 not decided'))],
      ['a key written in full fails, and the message shows only 4 characters', (() => { const e = check(withLeads + sec(true, [rows[0].replace('****6HcY', fake), rows[1], rows[2]]), d).filter(x => x.includes('A key or token stands in full')); return e.length === 1 && e[0].includes('****6HcY') && !e.join(' ').includes(fake); })()],
      ['a full key fails in any pain map, with or without surface.json', check(good.replace('Rule shown late', `Rule shown late ${fake}`), null).some(e => e.includes('A key or token stands in full'))],
      ['no surface.json needs no section', check(good, dir(null)).length === 0],
    ];
    const lost = cases.filter(([, pass]) => !pass).map(([n]) => n);
    ok('gate: when surface.mjs ran, "Backend and security (look only)" has the line, a verdict per check and every B## lead, and no key stands in full', lost.length === 0, lost.join(', ') || `${cases.length} cases`);
    const tpl = readFileSync(join(root, 'skills/shipright-audit/templates/pain-map.md'), 'utf8'), skill = readFileSync(join(root, 'skills/shipright-audit/SKILL.md'), 'utf8');
    const never = skill.split('## Never')[1] || '';
    ok('backend and security: the template has the section with the line, and the skill (Step 5d) says look only: GET only, nothing changed, no sign-in tried, keys masked',
      new RegExp(`## Backend and security \\(look only\\)\\n[\\s\\S]*\\n${LOOK_ONLY.replace(/\./g, '\\.')}\\n[\\s\\S]*\\| Check \\| What was seen \\| Verdict \\|`).test(tpl) && /surface\/surface\.md` \(B##\)/.test(tpl)
      && /## Step 5d: Backend and security \(look only\)/.test(skill) && skill.includes(`**${LOOK_ONLY}**`) && /never sends POST, PUT, PATCH or DELETE, never changes an ID or a parameter, never tries a sign-in and never scans ports or other hosts/.test(skill)
      && /only its last 4 characters/.test(skill) && /Send POST, PUT, PATCH or DELETE/.test(never) && /Write a key, token or secret in full anywhere/.test(never)
      && ['secret-in-page', 'public-source-map', 'missing-security-headers', 'weak-cookie', 'leaky-error', 'api-no-auth', 'open-cors'].every(k => skill.includes(`**${k}:**`)), 'pain-map.md, SKILL.md');
  }
  {
    const acts = ['/api/logout', '/api/session/sign-out', '/api/items/41/delete', '/api/export.csv', '/api/invoices/7/send', '/api/billing/checkout', '/unsubscribe', '/api/keys/revoke', '/api/track'].filter(p => !looksLikeAnAction('https://app.example.test' + p));
    const reads = ['/api/me', '/api/orders', '/api/items/41', '/api/senders', '/api/payments', '/api/exports-list', '/api/reports/sharedWithMe', '/api/tracks'].filter(p => looksLikeAnAction('https://app.example.test' + p));
    ok('surface: a GET whose address reads like an action (sign out, delete, send, export) is never asked again, and plain reads still are', acts.length === 0 && reads.length === 0 && looksLikeAnAction('not an address') === true, `actions missed: ${acts.join(', ') || 'none'}; reads held: ${reads.join(', ') || 'none'}`);
  }
  // (f) The guard, with a stand-in for fetch so no request leaves: lookOnly sends one plain GET for an
  // address on its list, and refuses everything else before anything is sent.
  {
    const calls = [];
    const stub = async (url, init) => { calls.push({ url, init }); return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }); };
    const me = 'https://app.example.test/api/me', orders = 'https://app.example.test/api/orders', other = 'https://other.example.org/api/me';
    const look = makeLookOnly({ appUrl: 'https://app.example.test/', fetchImpl: stub, allowed: [{ url: me, why: 'test' }, { url: orders, why: 'test' }, { url: other, why: 'test' }] });
    const refused = async fn => { try { await fn(); return false; } catch (e) { return /^lookOnly refused/.test(e.message); } };
    const first = await look(me).catch(() => null);
    const sentHeaders = Object.keys((calls[0] || { init: { headers: {} } }).init.headers).map(h => h.toLowerCase());
    const plainGet = calls.length === 1 && calls[0].url === me && calls[0].init.method === 'GET' && calls[0].init.redirect === 'manual' && !('body' in calls[0].init) && !sentHeaders.includes('cookie') && !sentHeaders.includes('authorization');
    const again = await refused(() => look(me));
    const notRecorded = await refused(() => look('https://app.example.test/api/users/2')) && await refused(() => look(me + '?id=2')) && await refused(() => look(me + '/'));
    const otherHost = await refused(() => look(other));
    const withMethod = await refused(() => look(orders, { method: 'POST' }));
    ok('surface: the lookOnly guard sends one plain GET, and throws for an address that was not recorded, for another host, for a second ask and for a method',
      !!first && first.status === 200 && plainGet && again && notRecorded && otherHost && withMethod && calls.length === 1 && look.sent.length === 1 && look.sent[0].method === 'GET' && look.sent[0].url === me,
      `sent ${calls.length} request(s); plain GET ${plainGet}, second ask refused ${again}, not recorded refused ${notRecorded}, other host refused ${otherHost}, method refused ${withMethod}`);
  }

  // Strict patterns, not bare prefixes, and the answers that must not be called user data.
  {
    const quiet = ['<div class="sk-spinner-wave-container-element-wrapper">', `const key = '${['pk', 'live', 'T4nQ8zR2vK7mW9xB3dLp6HcY'].join('_')}';`, `const anon = '${token({ role: 'anon', iss: 'app' })}';`, "const role = 'service_role';", `const k = '${['sk', 'live', 'xxxxxxxxxxxxxxxxxxxxxxxx'].join('_')}';`, '"-----BEGIN PRIVATE KEY-----" + body'].join('\n');
    const service = token({ role: 'service_role', iss: 'app' });
    const loud = findSecrets(`const a = '${service}';`);
    const masked = scrub(`key ${service} end`);
    ok('surface: a CSS class named sk-spinner, a publishable key, an anon JWT, the bare word service_role and a placeholder are not secrets, and a service_role JWT is one',
      findSecrets(quiet).length === 0 && loud.length === 1 && /service_role/.test(loud[0].pattern) && loud[0].value === mask(service) && !JSON.stringify(loud).includes(service) && masked === `key ${mask(service)} end` && mask('abcdefgh12345678') === '****5678',
      `quiet: ${findSecrets(quiet).map(s => s.pattern).join(', ') || 'none'}; service_role JWT: ${loud.map(s => `${s.pattern} ${s.value}`).join(', ') || 'none'}`);
    const config = JSON.stringify({ version: '2.4.1', features: { exports: true }, locale: 'en' }), me = JSON.stringify({ id: 41, email: 'ana@example.test', name: 'Ana Lima' });
    ok('surface: public config is not user data, an account is, and the same answer with another timestamp still counts as the same',
      !looksLikeUserData(config, '/api/config').user && looksLikeUserData(me, '/api/me').user && looksLikeUserData(me, '/api/me').fields.join() === 'id,email,name'
      && sameData(me, me) && sameData(JSON.stringify({ id: 41, email: 'a@b.test', name: 'Ana', plan: 'team', role: 'owner', at: 1 }), JSON.stringify({ id: 41, email: 'a@b.test', name: 'Ana', plan: 'team', role: 'owner', at: 2 })) && !sameData(me, JSON.stringify({ error: 'Sign in first' })) && !sameData(me, ''),
      `config: ${looksLikeUserData(config, '/api/config').user}, account: ${looksLikeUserData(me, '/api/me').user}`);
  }
  if (!hasPw) return;

  const KINDS = ['secret-in-page', 'public-source-map', 'missing-security-headers', 'weak-cookie', 'leaky-error', 'api-no-auth'];
  const bad = await audit(), good = await audit({ clean: true });
  const leads = bad.json.leads || [], kinds = leads.map(l => l.kind), key = bad.app.key;
  const of = kind => leads.find(l => l.kind === kind) || { what: '', detail: {}, pages: [] };

  // (a) One lead of each planted kind, and nothing else.
  ok('surface: the planted app gives exactly one lead each of secret-in-page, public-source-map, missing-security-headers, weak-cookie, leaky-error and api-no-auth, and no other',
    bad.r.code === 0 && kinds.length === 6 && KINDS.every(k => kinds.filter(x => x === k).length === 1) && leads.map(l => l.id).join() === 'B01,B02,B03,B04,B05,B06' && leads.every(l => l.what && Array.isArray(l.pages) && l.pages.join() === '/' && l.detail)
    && (of('missing-security-headers').detail.main_page || []).map(h => h.header).join() === 'Content-Security-Policy' && (of('weak-cookie').detail.cookies || []).map(c => `${c.name}:${c.missing.join('+')}`).join() === `${bad.app.cookie}:HttpOnly`
    && /^GET \/api\/report answers 500 with a stack trace/.test(of('leaky-error').what) && (of('secret-in-page').detail.files || []).join() === '/app.js,/app.js.map',
    `exit ${bad.r.code}; leads: ${kinds.join(', ') || 'none'}${bad.r.code ? '; ' + bad.r.err.trim().split('\n').pop().slice(0, 160) : ''}`);

  // (b) The key is never written in full, anywhere, and only its last 4 characters show.
  const everything = [bad.jsonText, bad.md, bad.r.out, bad.r.err], secretPart = key.slice('sk_live_'.length);
  const windows = Array.from({ length: secretPart.length - 4 }, (_, i) => secretPart.slice(i, i + 5));
  const shown = windows.filter(w => everything.some(t => t.includes(w)));
  const maskedForm = '****' + key.slice(-4);
  ok('surface: the full key is nowhere in surface.json, surface.md, stdout or stderr, and the masked form shows exactly 4 characters of it',
    key.length >= 24 && everything.every(t => !t.includes(key)) && shown.length === 0 && of('secret-in-page').detail.value === maskedForm && bad.jsonText.includes(maskedForm) && bad.md.includes(maskedForm) && of('secret-in-page').what.includes(`(pattern sk_live_, value ${maskedForm})`),
    `masked as ${of('secret-in-page').detail.value || 'nothing'}; ${shown.length} longer piece(s) of the key in the output`);

  // (c) Look only: every request the fixture got in the whole run was a GET for a path it serves. The
  // form was never posted, the second page never opened, and each signed-out address was asked once.
  const log = bad.app.log, signedOut = log.filter(l => !l.session).map(l => l.path).sort();
  const notGet = log.filter(l => l.method !== 'GET'), unknown = log.filter(l => !bad.app.paths.includes(l.path));
  const sent = bad.json.requests_sent || [];
  ok('surface: no request other than GET was sent, /api/save and the second page were never asked, and every signed-out address was asked once',
    log.length > 0 && notGet.length === 0 && unknown.length === 0 && !log.some(l => l.path === '/api/save' || l.path === '/help')
    && signedOut.join() === ['/', '/api/config', '/api/me', '/api/orders', '/app.js', '/app.js.map'].join()
    && sent.map(s => `${s.method} ${s.url}`).join() === 'GET /app.js.map,GET /api/me,GET /api/orders' && sent[0].why === 'source map named by /app.js'
    && bad.json.replay.asked === 2 && bad.json.replay.same_data === 1 && bad.json.replay.skipped === 0,
    `${log.length} requests, ${notGet.length} not GET, ${unknown.length} for a path the app does not name; signed out: ${signedOut.join(' ')}; sent by the script: ${sent.map(s => `${s.method} ${s.url}`).join(', ')}`);

  // (d) An endpoint that refuses a visitor with no session, and public config, are not leads.
  const results = bad.json.replay.results || [];
  ok('surface: /api/orders (401 without a session) and /api/config (public, the signed-out page calls it) are not leads',
    !leads.some(l => /\/api\/(orders|config)/.test(l.what + JSON.stringify(l.detail))) && of('api-no-auth').detail.address === '/api/me' && /^GET \/api\/me answers without a sign-in/.test(of('api-no-auth').what) && (of('api-no-auth').detail.fields || []).join() === 'id,email,name,plan' && !/ana@|Ana Lima/.test(bad.jsonText + bad.md)
    && (results.find(x => x.address === '/api/orders') || {}).result === 'refused (401)' && !results.some(x => x.address === '/api/config') && bad.json.replay.not_asked.signed_out_page_calls_it === 1,
    `api-no-auth: ${of('api-no-auth').detail.address || 'none'}; asked again: ${results.map(x => `${x.address} ${x.result}`).join(', ')}`);

  // (e) The fixed app: every header set, an HttpOnly cookie, no key, no map, /api/me behind the sign-in.
  ok('surface: the fixed app gives 0 leads',
    good.r.code === 0 && (good.json.leads || [null]).length === 0 && (good.json.requests_sent || []).map(s => s.url).join() === '/api/me,/api/orders' && good.json.replay.same_data === 0 && good.app.log.every(l => l.method === 'GET' && good.app.paths.includes(l.path)) && !good.app.log.some(l => l.path === '/app.js.map'),
    `exit ${good.r.code}; leads: ${(good.json.leads || []).map(l => l.kind).join(', ') || 'none'}`);

  // (g) Both files say what this is not.
  ok('surface: surface.md and surface.json carry the line "This is not a penetration test. Nothing was attacked."',
    LOOK_ONLY === 'This is not a penetration test. Nothing was attacked.' && bad.json.look_only === LOOK_ONLY && bad.md.split('\n')[2] === LOOK_ONLY && good.json.look_only === LOOK_ONLY && good.md.includes(LOOK_ONLY)
    && /sent no POST, PUT, PATCH or DELETE, changed no ID or parameter, tried no login and touched no other host/.test(bad.md) && /asked 2 of the app's own GET URLs once more without the sign-in/.test(bad.md) && bad.md.includes('**Backend and security (look only)**'),
    `surface.md line 3: ${bad.md.split('\n')[2] || 'missing'}`);

  // The sign-in is left as it was found: on an app that swaps its sign-in token on every page load, the
  // profile still works for the next script. The POST the page makes to refresh its token is the app's
  // own, and it is said so. The script sent nothing itself.
  {
    const { startRotatingApp } = await import('./fixtures/rotating-app/server.mjs');
    const app = await startRotatingApp({ refreshDelay: 200 });
    const dir = tmp('v11-surface-rotate'), prof = join(dir, 'profile'), quiet = { SHIPRIGHT_NO_HEADED: '1' };
    const li = await runNode([S + 'login.mjs', `${app.url}?auto`, '--headless', '--timeout', '20', '--out', join(dir, 'session.json'), '--profile', prof], quiet);
    const first = await runNode([S + 'surface.mjs', app.url, '--profile', prof, '--routes', '/projects', '--out', join(dir, 'a')], quiet);
    const second = await runNode([S + 'surface.mjs', app.url, '--profile', prof, '--out', join(dir, 'b')], quiet);
    app.stop();
    const j = readJson(join(dir, 'a', 'surface.json'), { traffic: {}, cookies: [], requests_sent: [null] });
    const rt = (j.cookies || []).find(c => c.name === 'rt') || {};
    ok('surface: the sign-in profile still works after a run on an app that swaps its token, and the page\'s own POST is named as the app\'s',
      li.code === 0 && first.code === 0 && second.code === 0 && /signed in with the sign-in profile/.test(first.err) && /signed in with the sign-in profile/.test(second.err) && app.stats.refresh_lost === 0
      && (j.traffic.calls_the_pages_made_that_are_not_get || []).join() === 'POST /api/auth/refresh' && j.requests_sent.length === 0 && rt.session === true && rt.missing.length === 0,
      `login ${li.code}, first run ${first.code}, second run ${second.code}: ${second.err.trim().split('\n').pop().slice(0, 120)}; token swaps lost: ${app.stats.refresh_lost}`);
  }

  // (h) A local file has no server to judge: it runs, skips the server checks and gives no lead.
  const o = tmp('v11-surface-local');
  const lr = await runNode([S + 'surface.mjs', 'tests/fixtures/mini-app/index.html', '--out', o]);
  const lj = readJson(join(o, 'surface.json'), { leads: [null], headers: {} }), lmd = readText(join(o, 'surface.md'));
  ok('surface: a local file runs, skips the server checks and gives 0 leads',
    lr.code === 0 && lj.leads.length === 0 && lj.local_file === true && lj.headers.checked === false && (lj.cookies || [null]).length === 0 && lj.replay.ran === false && (lj.requests_sent || [null]).length === 0 && /served from a local file: server headers and cookies not checked/i.test(lmd) && lj.look_only === LOOK_ONLY,
    `exit ${lr.code}; ${lj.leads.length} lead(s); headers: ${lj.headers.why || 'checked'}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let hasPw = false;
  try { createRequire(join(root, 'package.json'))('playwright'); hasPw = true; } catch {}
  const results = [];
  await surfaceTests((name, pass, note = '') => results.push({ name, pass, note }), { hasPw });
  for (const t of results) console.log(`${t.pass ? 'PASS' : 'FAIL'}  ${t.name}${t.note ? `  (${t.note})` : ''}`);
  const failed = results.filter(t => !t.pass).length;
  console.log(`\n${results.length - failed} of ${results.length} checks pass${hasPw ? '' : ' (Playwright not installed: browser checks skipped)'}`);
  process.exit(failed ? 1 : 0);
}

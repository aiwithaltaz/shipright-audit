#!/usr/bin/env node
// 0.13: ShipRight Build, and 5 small fixes to improve (BRIEF-build-0.13.md). tests/run.mjs runs these
// through run13(ok, { hasPw }). Run them alone: node tests/v13.mjs [improve|setup|live|match|gate]
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, cpSync, existsSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { improved } from './v12.mjs';
import { checkMigrations } from '../skills/shipright-build/scripts/migrations.mjs';
import { stampsOf } from '../skills/shipright-improve/scripts/read-audit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const I = join(root, 'skills', 'shipright-improve', 'scripts');
const readJson = (file, fallback = {}) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
const run = (file, args, opts = {}) => spawnSync(process.execPath, [file, ...args], { cwd: root, encoding: 'utf8', ...opts });
const runAsync = (file, args, opts = {}) => new Promise(done => { const p = spawn(process.execPath, [file, ...args], { cwd: root, ...opts }); let stdout = '', stderr = ''; p.stdout.on('data', d => { stdout += d; }); p.stderr.on('data', d => { stderr += d; }); p.on('close', status => done({ status, stdout, stderr })); });
const hash = file => createHash('sha1').update(readFileSync(file)).digest('hex');
const last = text => text.trim().split('\n').pop();

// ---- 1. The 5 improve fixes ----------------------------------------------------------------------
export function improveGate(ok) {
  const gate = (change, step) => run(join(I, 'check-improve.mjs'), [improved(change).dir, '--step', step]);
  const short = gate((f, t) => (f === 'page-plan.md' ? t.replace('P03. Lost: the time and size, nobody finds a chat by them', 'P03') : t), 'layout');
  ok('improve gate: a Shorten that does not say what is lost fails, and nothing else', short.status === 1 && /^FAIL: 1 problem/.test(short.stdout) && /Library, "Date, time and size of each chat": Shorten, and no word on what is lost/.test(short.stdout), last(short.stdout).slice(0, 140));
  const keep = item => gate((f, t) => (f === 'decisions.json' ? t.replace('"keep": []', `"keep": ["${item}"]`) : t), '3');
  const moved = keep('Settings card'), kept = keep('Recent chats card');
  ok('improve gate: what the owner wants to keep must have Keep or Shorten in the page plan', kept.status === 0 && moved.status === 1 && /^FAIL: 1 problem/.test(moved.stdout) && /"Settings card": Move, and the owner wants to keep it/.test(moved.stdout), last(moved.stdout).slice(0, 140));
  const text = f => readFileSync(join(I, '..', f), 'utf8');
  ok('improve: the rule on loose controls stands in page-layout.md, and Step 2c asks for it in each layout', /No loose controls\.\*\* Every control touches the thing it changes, or stands in a group with a name\./.test(text('references/page-layout.md')) && /No loose controls: .* Look for one in each layout\./.test(text('SKILL.md')));
}

// One folder, three runs: all of it, only the screen that changed, all of it again.
export async function perScreen(ok) {
  const p = improved(), shoot = (...more) => runAsync(join(I, 'shoot-mockups.mjs'), [p.dir, ...more]), self = () => readJson(join(p.dir, 'self-check.json'));
  const first = await shoot(), one = self();
  const homeShot = join(p.dir, 'mockups', 'shots', 'home-1280.png'), was = hash(homeShot);
  // Chat loses its Send button, and gets a row of filters that a script slides to its end. The same row in
  // the right order, with the selected one next to the first, is on it too and is fine.
  const pills = (id, on) => `<div id="${id}" style="display:flex;gap:8px;overflow-x:auto;max-width:100%">${['All', 'Mine', 'Shared', 'Starred', 'Archived', 'Older ones'].map((n, i) => `<button type="button" style="flex:none;width:120px" aria-pressed="${i === on}">${n}</button>`).join('')}</div>`;
  const chat = join(p.dir, 'mockups', 'chat.html');
  writeFileSync(chat, readFileSync(chat, 'utf8').replace('<button type="submit">Send</button>', '').replace('</main>', `${pills('bad', 5)}${pills('good', 1)}<script>document.getElementById('bad').scrollLeft = 9999;</script></main>`));
  const second = await shoot(), two = self();
  const early = run(join(I, 'check-improve.mjs'), [p.dir, '--step', '6']).stdout;
  const third = await shoot('--all'), three = self();
  const plain = j => JSON.stringify({ leads: j.leads.map(l => [l.kind, l.what, l.screens, l.states, l.widths, l.known]).map(l => JSON.stringify(l)).sort(), pains: j.pains.map(x => [x.id, x.screen, x.verdict]), slop: j.slop, system: j.design_system, shots: j.mockups });
  const rows = two.leads.filter(l => l.kind === 'hidden-first-item');
  ok('improve shoot-mockups: a sliding row that opens with its first item out of view is a lead, and one in the right order is not', rows.length === 1 && /starts with "All" .*first item is not fully in view/.test(rows[0].what) && rows[0].widths.includes(390) && rows[0].screens.join() === 'Chat' && one.leads.length === 0, rows.map(l => `${l.id} ${l.what} @${l.widths}`).join(' | '));
  ok('improve shoot-mockups: only the screen that changed is checked again', first.status === 0 && second.status === 0 && one.checked.length === 3 && two.checked.join() === 'Chat' && /checked again: Chat\./.test(second.stdout) && hash(homeShot) === was, `${two.checked} ${second.stderr.trim().slice(0, 200)}`);
  ok('improve shoot-mockups: the per-screen check gives the same result as the full one', third.status === 0 && three.checked.length === 3 && two.leads.some(l => l.kind === 'no-submit') && plain(two) === plain(three), plain(two) === plain(three) ? `${two.leads.length} leads` : `${plain(two).slice(0, 700)}\n${plain(three).slice(0, 700)}`);
  ok('improve gate: after a per-screen check it asks for one full run', /Run shoot-mockups\.mjs with --all once/.test(early) && !/Run shoot-mockups\.mjs with --all once/.test(run(join(I, 'check-improve.mjs'), [p.dir, '--step', '6']).stdout));
}

// ---- 2. setup.mjs -------------------------------------------------------------------------------------
const B = join(root, 'skills', 'shipright-build', 'scripts');
const git = (cwd, ...args) => spawnSync('git', ['-c', 'user.name=Sample', '-c', 'user.email=sample@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' }).stdout.trim();
const tmp = name => mkdtempSync(join(tmpdir(), `${name}-`));

// An improve folder that passes its gate, without the time of a real check in the browser.
export function gated(change) {
  const p = improved(change), { screens } = readJson(join(p.dir, 'improve.json')), tokens = readFileSync(join(p.dir, 'tokens.css'), 'utf8');
  const shot = join(p.audit, 'screens', 's01-desktop.png'), stamps = {};
  for (const s of screens) { const f = join(p.dir, 'mockups', `${s.slug}.html`); writeFileSync(f, readFileSync(f, 'utf8').replace('<style id="tokens"></style>', `<style id="tokens">${tokens}</style>`)); }
  Object.assign(stamps, stampsOf(p.dir, screens));
  for (const d of ['mockups/shots', 'before-after']) { mkdirSync(join(p.dir, d), { recursive: true }); for (const s of screens) for (const w of [1280, 390]) copyFileSync(shot, join(p.dir, d, `${s.slug}-${w}.png`)); }
  writeFileSync(join(p.dir, 'self-check.md'), '# Self-check\n');
  writeFileSync(join(p.dir, 'self-check.json'), JSON.stringify({ made_from: stamps, full_from: stamps, checked: [], leads: [], pains: [], slop: null }));
  return p;
}
// The app of tests/fixtures/build-app in its own git repo, next to the plan's folder.
function theApp(env = 'CHATS_API_URL=https://api.chat.example/v1\n', name = 'quill-chat') {
  const dir = join(tmp('v13-app'), name);
  cpSync(join(root, 'tests', 'fixtures', 'build-app'), dir, { recursive: true });
  writeFileSync(join(dir, '.gitignore'), '.env\n'); writeFileSync(join(dir, '.env'), env);
  git(dir, 'init', '-q', '-b', 'main'); git(dir, 'add', '.'); spawnSync('git', ['-c', 'user.name=Sample', '-c', 'user.email=sample@example.com', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'The app as it is'], { cwd: dir, env: { ...process.env, GIT_COMMITTER_DATE: '2026-12-01T10:00:00Z', GIT_AUTHOR_DATE: '2026-12-01T10:00:00Z' } });
  return dir;
}
const setup = (args, cwd) => run(join(B, 'setup.mjs'), args, { cwd, env: { ...process.env, SHIPRIGHT_AUDITS_HOME: tmp('v13-home') } });
const buildOf = r => last(r.stdout).replace(/^setup: build folder: /, '');

export function setupTests(ok) {
  const p = gated(), app = theApp(), head = git(app, 'rev-parse', 'HEAD');
  const none = setup([], tmp('v13-empty')), half = improved(), early = setup([half.dir, '--app', app], half.cwd);
  ok('build setup: no plan, or a plan whose gate fails: it says so in one line and offers improve', none.status === 1 && /no improve folder found/.test(none.stderr) && /shipright-audit:improve/.test(none.stderr) && none.stderr.trim().split('\n').length === 1 && early.status === 1 && /is not finished: check-improve\.mjs finds/.test(early.stderr), none.stderr.trim().slice(0, 90));
  const where = setup([], p.cwd);
  ok('build setup: the code is not in the current folder: it asks, and never picks one', where.status === 5 && /Ask the owner which folder holds it/.test(where.stderr));

  // A changed file and a new one: both are the owner's.
  writeFileSync(join(app, 'README.md'), '# Quill Chat\n\nHalf written'); writeFileSync(join(app, 'notes.txt'), 'mine');
  const dirty = setup(['--app', app], p.cwd);
  ok('build setup: unsaved work stops it, by name, and nothing is made or touched', dirty.status === 3 && /README\.md, notes\.txt/.test(dirty.stderr) && git(app, 'branch', '--format=%(refname:short)') === 'main' && readFileSync(join(app, 'README.md'), 'utf8').endsWith('Half written') && git(app, 'stash', 'list') === '' && !existsSync(join(p.cwd, 'docs/shipright/build')), dirty.stderr.trim().slice(0, 100));
  git(app, 'checkout', '-q', '--', 'README.md');
  const left = setup(['--app', app, '--unsaved', 'leave my notes there'], p.cwd), leftInfo = readJson(join(buildOf(left), 'build.json')), said = readJson(join(buildOf(left), 'decisions.json')).decisions;
  ok('build setup: with the owner\'s words it goes on next to the unsaved file, and writes both down', left.status === 0 && leftInfo.unsaved_at_start.join() === 'notes.txt' && said[0].kind === 'unsaved work' && said[0].owner_words === 'leave my notes there' && existsSync(join(app, 'notes.txt')), left.stderr.trim().slice(0, 100));

  const other = theApp(undefined, 'bakery');
  writeFileSync(join(other, 'package.json'), '{ "name": "bakery-orders" }'); writeFileSync(join(other, 'README.md'), '# Bakery orders\n');
  for (const f of ['home', 'library']) writeFileSync(join(other, 'pages', `${f}.html`), '<title>Bakery</title><h1>Bread</h1>');
  writeFileSync(join(other, 'server.mjs'), ''); git(other, 'mv', 'pages/library.html', 'pages/orders.html'); git(other, 'rm', '-qr', 'pages.test.mjs', 'built'); git(other, 'commit', '-qam', 'Another app');
  const wrong = setup(['--app', other], p.cwd), named = theApp();
  ok('build setup: the wrong app is refused, with what differs, and gets no branch', wrong.status === 4 && /does not look like the app of the audit \(Quill Chat/.test(wrong.stderr) && /name: 0 of \d found/.test(wrong.stderr) && git(other, 'branch', '--format=%(refname:short)') === 'main', wrong.stderr.trim().slice(0, 170));

  // The code moved on after the audit of 2026-12-10, on the Library page.
  writeFileSync(join(named, 'pages', 'library.html'), `${readFileSync(join(named, 'pages', 'library.html'), 'utf8')}<!-- newer -->`); git(named, 'commit', '-qam', 'Library changed');
  git(named, 'switch', '-qc', 'side'); const r = setup([p.dir, '--app', named], p.cwd), dir = buildOf(r), info = readJson(join(dir, 'build.json'));
  ok('build setup: it makes the branch from main and the folder next to the plan, and commits, pushes and changes nothing', r.status === 0 && /^shipright\/\d{4}-\d{2}-\d{2}$/.test(info.branch) && git(named, 'branch', '--show-current') === info.branch && git(named, 'rev-parse', 'HEAD') === git(named, 'rev-parse', 'main') && git(named, 'status', '--porcelain') === '' && /docs\/shipright\/build\/\d{4}-\d{2}-\d{2}-chat-example-2$/.test(dir) && git(app, 'rev-parse', 'main') === head, r.stderr.trim() || dir.split('/').slice(-2).join('/'));
  ok('build setup: it says which screens changed since the audit, and finds the project\'s own checks', info.changed_since.commits === 1 && info.changed_since.screens.join() === 'Library' && info.commands.build === 'npm run build' && info.commands.test === 'npm run test' && info.commands.install === null, JSON.stringify(info.changed_since));
  ok('build setup: it names the live address in the env file, and never prints or keeps its value', /CHATS_API_URL \(live\)/.test(r.stdout) && !/api\.chat\.example/.test(r.stdout + r.stderr + readFileSync(join(dir, 'build.json'), 'utf8')) && info.env[0].kind === 'live');
  const again = setup([p.dir, '--app', named], p.cwd);
  ok('build setup: a second run points to the first build and makes nothing', again.status === 0 && buildOf(again) === dir && git(named, 'branch', '--format=%(refname:short)').split('\n').length === 3);

  const data = (...a) => setup([dir, ...a], p.cwd), envFile = join(dir, 'run.env');
  writeFileSync(envFile, 'CHATS_API_URL=https://api.chat.example/v1\n');
  const live = data('--data', 'live', '--is', 'the real one'), sneaky = data('--data', 'stand-in', '--is', 'a stand-in', '--env-file', envFile), twin = data('--data', 'test', '--is', 'a test project', '--env-file', envFile, '--owner-words', 'yes that is the test one'), unsure = data('--data', 'test', '--is', 'a test project', '--env-file', envFile);
  ok('build setup: the live data is refused by name, as a stand-in, as a test project, and when nobody said it is a test one', [live, sneaky, twin, unsure].every(x => x.status === 2) && readJson(join(dir, 'build.json')).data === null && /treat it as live/.test(unsure.stderr) && /counts as live/.test(twin.stderr) && !/api\.chat/.test(twin.stderr + sneaky.stderr), twin.stderr.trim().slice(0, 100));
}

// ---- 3. The live block --------------------------------------------------------------------------------
// The fake live API runs on this computer, so the build is told that its port leads to live data.
export async function liveTests(ok, hasPw) {
  const seen = [], listen = h => new Promise(done => { const s = createServer(h).listen(0, '127.0.0.1', () => done(s)); });
  const live = await listen((q, a) => { seen.push(`${q.method} ${q.url}`); a.writeHead(200, { 'access-control-allow-origin': '*' }).end('[{"title":"A real one"}]'); });
  const sample = await listen((q, a) => { a.writeHead(200, { 'content-type': 'application/json' }).end('[{"title":"Lease agreement, sample"}]'); });
  const at = s => `127.0.0.1:${s.address().port}`, p = gated(), app = theApp(`CHATS_API_URL=http://${at(live)}/v1\nCHATS_KEY=not-for-anyones-eyes\n`);
  const dir = buildOf(setup([p.dir, '--app', app], p.cwd)), file = join(dir, 'run.env'), R = join(B, 'run.mjs'), log = () => { try { return readFileSync(join(dir, 'live.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)); } catch { return []; } };
  setup([dir, '--live-too', at(live)], p.cwd);
  const early = await runAsync(R, [dir, '--', 'node', '-e', '0']);
  ok('build run: nothing starts before the data source is named', early.status === 2 && /name the data source first/.test(early.stderr));
  setup([dir, '--data', 'none', '--is', 'nothing yet'], p.cwd);
  const start = await runAsync(R, [dir, '--check', 'start']), checks = () => readJson(join(dir, 'checks.json'));
  ok('build run: the start is written down: build, lint and tests', start.status === 0 && ['build', 'lint', 'test'].every(c => checks().runs[0][c].ok), start.stdout.trim().split('\n')[0]);
  // The app's own server, started the way SKILL.md says.
  const serve = async () => { const s = spawn(process.execPath, [R, dir, '--', process.execPath, 'server.mjs'], { cwd: root }); let out = ''; const url = await new Promise(done => { const look = d => { out += d; const m = out.match(/ready (\S+)/); if (m) done(m[1]); }; s.stdout.on('data', look); s.stderr.on('data', look); s.on('exit', () => done(null)); }); return { url, stop: () => new Promise(done => { s.on('exit', done); s.kill(); }) }; };
  let s = await serve();
  const get = await fetch(`${s.url}/api/chats`), post = await fetch(`${s.url}/api/chats`, { method: 'POST' });
  await s.stop();
  const rows = log();
  ok('build live block: the app\'s server cannot read or write the live API, and each try is counted', get.status === 502 && post.status === 502 && seen.length === 0 && rows.length === 2 && rows.filter(r => r.write).length === 1 && rows.every(r => r.address === 'the address in CHATS_API_URL'), JSON.stringify(rows.map(r => `${r.method} ${r.address}${r.path}`)));

  // What does not read the env: addresses in the code itself, by fetch, by http, and by a bare connection.
  const tries = `const u='http://${at(live)}',[h,p]=u.slice(7).split(':');const q=f=>new Promise(d=>f(d));await fetch(u+'/a',{method:'DELETE'}).catch(()=>0);const http=await import('node:http');await q(d=>http.request({host:h,port:p,path:'/b',method:'PUT'}).on('error',d).end());const net=await import('node:net');await q(d=>net.connect(p,h).on('error',d).on('connect',d));await q(d=>http.get(u+'/c').on('error',d));await fetch('https://eu.posthog.com/e',{method:'POST'}).catch(()=>0);`;
  await runAsync(R, [dir, '--', process.execPath, '--input-type=module', '-e', tries]);
  const more = log().slice(2);
  ok('build live block: an address in the code is refused too, by fetch, by http and as a bare connection', seen.length === 0 && more.map(r => `${r.method}${r.write ? '!' : ''}`).join() === 'DELETE!,PUT!,CONNECTION!,GET,POST' && more[4].kind === 'tool', more.map(r => r.method).join());
  if (hasPw) {
    // The page itself calls the live API, in a browser that the audit's own code opens.
    const page = join(tmp('v13-page'), 'look.mjs');
    writeFileSync(page, `import { loadPlaywright } from ${JSON.stringify(pathToFileURL(join(root, 'skills/shipright-audit/scripts/browser.mjs')).href)};
const b = await loadPlaywright().chromium.launch(); const c = await b.newContext(); const p = await c.newPage(); await p.goto(process.argv[2]);
await p.evaluate(async u => { await fetch(u + '/browser', { method: 'POST' }).catch(() => 0); await new Promise(d => { const w = new WebSocket(u.replace('http', 'ws')); w.onclose = w.onerror = d; }); }, process.argv[3]); console.log(await p.title()); await b.close();`);
    s = await serve();
    const look = await runAsync(R, [dir, '--', process.execPath, page, s.url, `http://${at(live)}`]);
    await s.stop();
    const web = log().filter(r => r.from === 'browser');
    ok('build live block: the browser is covered too, and the local page still opens', /Quill Chat/.test(look.stdout) && seen.length === 0 && web.some(r => r.method === 'POST' && r.write) && web.some(r => r.method === 'CONNECTION'), look.stderr.trim().slice(0, 200) || web.map(r => r.method).join());
  }
  writeFileSync(file, `CHATS_API_URL=http://${at(sample)}/v1\n`);
  const named = setup([dir, '--data', 'stand-in', '--is', 'a small server with 1 sample chat', '--env-file', file], p.cwd), n = log().length;
  s = await serve(); const fine = await (await fetch(`${s.url}/api/chats`)).text(); await fetch(`${s.url}/api/chats`, { method: 'POST' }); await s.stop();
  ok('build run: with a stand-in the app works, and nothing more is refused', named.status === 0 && /sample/.test(fine) && log().length === n && seen.length === 0, fine.slice(0, 60));
  const solved = await runAsync(R, [dir, '--solved', 'the app uses the stand-in now']), count = await runAsync(R, [dir, '--live']);
  ok('build run: after a fix the earlier tries stay in the count, and none is open', solved.status === 0 && /write\(s\) and \d+ read\(s\) refused, 0 write\(s\) since the last fix/.test(count.stdout), count.stdout.trim().split('\n')[0]);
  writeFileSync(join(app, 'pages', 'home.html'), `${readFileSync(join(app, 'pages', 'home.html'), 'utf8')}<!-- TODO <h1 -->`);
  const bad = await runAsync(R, [dir, '--check', 'Starting a new chat']);
  ok('build run: a check that got worse since the start is named', bad.status === 1 && /lint: fails now, and passed at the start/.test(bad.stdout) && /test: fails now/.test(bad.stdout) && !/build: fails/.test(bad.stdout), bad.stdout.trim().split('\n').filter(l => /worse/.test(l)).join(' | '));
  ok('build run: no value of an env file stands in the build folder\'s notes', !['checks.json', 'build.json', 'live.jsonl'].some(f => /not-for-anyones-eyes/.test(readFileSync(join(dir, f), 'utf8'))));
  live.close(); sample.close();
}

// ---- 4. match.mjs -----------------------------------------------------------------------------------------
export async function matchTests(ok, hasPw) {
  if (!hasPw) return;
  const p = gated(), app = theApp(), dir = buildOf(setup([p.dir, '--app', app], p.cwd)), M = join(B, 'match.mjs');
  const page = readFileSync(join(app, 'built', 'home.html'), 'utf8'), css = `${readFileSync(join(p.dir, 'tokens.css'), 'utf8')}\n${readFileSync(join(app, 'built', 'app.css'), 'utf8')}`;
  // One server with a page per case, so the runs can go side by side: /good, /bad, /later and /old.
  const form = /<section id="form">[\s\S]*?<\/section>\n/, order = page.replace(form, '').replace('</section>\n</div>', `</section>\n${page.match(form)[0]}</div>`);
  const bad = order.replace('<style>', '<style>.main { height: 34px; } h1 { color: #7a1f1f; } #form { margin-top: 24px; } .page .chats { margin-top: 0; }');
  const slow = page.replace('<style>', '<style>.main { transition: background-color 400ms ease-in; }');
  const pages = { '/good': page, '/bad': bad, '/slow': slow, '/': readFileSync(join(app, 'pages', 'home.html'), 'utf8'), '/library': readFileSync(join(app, 'pages', 'library.html'), 'utf8'), '/chat': '<h1>Chat</h1>' };
  const server = await new Promise(done => { const s = createServer((q, a) => { if (q.url === '/app.css') return a.writeHead(200, { 'content-type': 'text/css' }).end(css); if (q.url === '/api/chats') return a.end('[{"title":"Lease agreement, sample"},{"title":"Board minutes, sample"}]'); if (!pages[q.url]) return a.writeHead(404).end(); a.writeHead(200, { 'content-type': 'text/html' }).end(pages[q.url]); }).listen(0, '127.0.0.1', () => done(s)); });
  const url = `http://127.0.0.1:${server.address().port}`;
  const live = run(M, [dir, '--screen', 'Home', '--url', 'https://chat.example']);
  ok('build match: it never opens the live app', live.status === 2 && /not on this computer/.test(live.stderr));
  const before = await runAsync(M, [dir, '--before', '--url', url, '--route', 'Home=/', '--route', 'Chat=/chat', '--route', 'Library=/library']);
  ok('build match: the before pictures of the 3 screens, at both widths', before.status === 0 && ['home', 'chat', 'library'].every(s => [1280, 390].every(w => existsSync(join(dir, 'before', `${s}-${w}.png`)))), before.stderr.trim().slice(0, 160));
  // Each case in a copy of the build folder, side by side.
  const at = (name, ...more) => { const d = join(tmp('v13-match'), name); cpSync(dir, d, { recursive: true }); return runAsync(M, [d, '--screen', 'Home', '--url', url, '--route', `/${name}`, ...more]).then(r => ({ ...r, d, json: readJson(join(d, 'match', 'home.json'), { differences: [] }) })); };
  const [good, wrong, moves] = await Promise.all([at('good'), at('bad'), at('slow')]);
  const saysOf = r => r.json.differences.map(d => d.said);
  ok('build match: a page that looks like the mockup passes, though its code is another', good.status === 0 && good.json.differences.length === 0 && existsSync(join(good.d, 'match', 'home-1280.png')) && existsSync(join(good.d, 'match', 'home-390.png')), good.stderr.trim().slice(0, 200) || saysOf(good).join(' | ').slice(0, 600));
  ok('build match: it finds the 3 planted differences: a size, a color and a block out of order', wrong.status === 1 && saysOf(wrong).some(s => s === 'Ask button or link: 34px high, the mockup has 44px') && saysOf(wrong).some(s => /^"Ask your files anything": text #7a1f1f, the mockup has #1c211e \(text\)$/.test(s)) && wrong.json.differences.some(d => d.what === 'order') && !wrong.json.differences.some(d => ['missing', 'extra', 'words', 'corner'].includes(d.what)), saysOf(wrong).join(' | ').slice(0, 900));
  ok('build match: motion that is not in the design system is a difference', moves.status === 1 && saysOf(moves).some(s => /Ask button or link: moves in 400ms/.test(s)) && saysOf(moves).some(s => /curve/.test(s)) && moves.json.differences.every(d => d.what === 'motion'), saysOf(moves).join(' | ').slice(0, 500));
  const why = await runAsync(M, [moves.d, '--screen', 'Home', '--url', url, ...moves.json.differences.flatMap(d => ['--explain', `${d.id}: the slow one is easier to follow`])]);
  ok('build match: a difference with a reason stays explained in the next run', why.status === 0 && /explained/.test(why.stdout), why.stdout.trim().split('\n').at(-2));
  const [plain, quick] = await Promise.all([
    runAsync(M, [good.d, '--picture', '--screen', 'Home', '--url', url]),
    (async () => { writeFileSync(join(wrong.d, 'mockups', 'help.html'), '<!doctype html><html><head><title>Help</title><style id="tokens"></style></head><body><h1 style="color: var(--accent)">Help</h1></body></html>'); return runAsync(M, [wrong.d, '--mockup', '--screen', 'Help']); })(),
  ]);
  ok('build match: --picture and --mockup make their pictures at both widths, and a quick mockup gets the approved tokens', plain.status === 0 && quick.status === 0 && [1280, 390].every(w => existsSync(join(wrong.d, 'mockups', 'shots', `help-${w}.png`)) && existsSync(join(good.d, 'match', `home-${w}.png`))) && /--accent: #1f6b4a/.test(readFileSync(join(wrong.d, 'mockups', 'help.html'), 'utf8')), `${plain.stderr} ${quick.stderr}`.trim().slice(0, 300));
  server.close();
}

// ---- 5. The gate and the migrations -------------------------------------------------------------------------
export async function gateTests(ok) {
  const self = run(join(B, 'check-build.mjs'), ['--self-test']);
  ok('build gate: --self-test, one failing case per rule and a complete folder', self.status === 0 && /cases, each caught by its own message/.test(self.stdout), self.stdout.trim().split('\n').join(' ').slice(0, 300));

  const m = (path, text, more = {}) => checkMigrations([{ path, text, status: 'added' }], more), way = '\n-- Way back:\n-- undo the step above;\n';
  const is = (list, re) => list.length === 1 && re.test(list[0]);
  ok('build migrations: dropping a column fails, a column that may be empty with a way back passes, a table with no access rules fails',
    is(m('migrations/3.sql', `ALTER TABLE "public"."chats" DROP COLUMN color;${way}`), /drops something from chats/) && m('migrations/3.sql', `alter table chats add column if not exists pinned_at timestamptz null;${way}`).length === 0 && is(m('migrations/3.sql', `create table if not exists pins (id int);${way}`), /new table pins has no access rules/));
  const rules = 'create table public.pins (id int, owner uuid);\nalter table public.pins enable row level security;\ncreate policy "own" on public.pins for all using (auth.uid() = owner);';
  ok('build migrations: with rules in the database it passes, with a rule that lets anyone write it fails', m('supabase/migrations/4.sql', rules + way, { rls: true }).length === 0 && is(m('supabase/migrations/4.sql', rules.replace('auth.uid() = owner', 'true') + way, { rls: true }), /anyone may write to pins/) && is(m('supabase/migrations/4.sql', `create table pins (id int);${way}`, { rls: true, access: [{ table: 'pins', where: 'server.js', row: [] }], exists: () => true }), /turn on row level security/));
  const cases = [
    ['a rename', 'alter table chats rename to talks;', /renames/], ['a new type', 'alter table chats alter column n type bigint;', /type of something/], ['a required column', 'alter table chats add column n int not null;', /required column/], ['now required', 'alter table chats alter column n set not null;', /required/],
    ['emptied', 'truncate table chats;', /empties chats/], ['deleted rows', 'delete from chats where old;', /deletes rows/], ['changed rows', "update chats set title = 'x';", /changes rows/], ['a dropped table', 'drop table if exists chats cascade;', /drops the table chats/], ['rules off', 'alter table chats disable row level security;', /turns off the access rules/], ['a hidden drop', 'alter table chats add column a int, drop column b;', /drops something/],
  ].filter(([, sql, re]) => !is(m('db/migrations/5.sql', sql + way), re)).map(([n]) => n);
  ok('build migrations: 10 more ways to harm data that is there each fail by name', !cases.length, cases.join(', '));
  const knex = (up, down = "t.dropColumn('pinned_at')") => `exports.up = k => k.schema.alterTable('chats', t => { ${up} });\nexports.down = k => k.schema.alterTable('chats', t => { ${down} });`;
  const door = (sql, access = []) => m('supabase/migrations/7.sql', sql + way, { rls: true, access });
  const finder = "create function find_chats() returns setof chats language sql security definer as $$ select * from chats $$;", row = [{ table: 'find_chats', where: 'the function', row: ['find_chats', 'a person with a chat link', 'nobody', 'the function checks the link'] }];
  const doors = [['a grant to visitors', 'grant all on chats to anon;', /lets people who are not signed in use chats/], ['a grant on everything', 'grant select on all tables in schema public to anon, authenticated;', /use everything in public/], ['an old rule opened', 'alter policy "own" on chats using (true);', /opens an access rule of chats/], ['a function past the rules', finder, /find_chats skips the access rules/], ['the same, said after the body', "create or replace function public.find_chats() returns int as $f$ begin return 1; end; $f$ language plpgsql security definer;", /find_chats skips/], ['a view past the rules', 'create view all_chats as select * from chats;', /all_chats skips the access rules/]].filter(([, sql, re]) => !is(door(sql), re)).map(([n]) => n);
  const fine = [door(finder, row), door(`${finder}\nrevoke execute on function find_chats() from public, anon;`), door('create view my_chats with (security_invoker = true) as select * from chats;'), door('grant select on chats to authenticated;'), m('supabase/migrations/4.sql', `${rules}\ngrant select on pins to anon;${way}`, { rls: true })].map((e, i) => [i, e]).filter(([, e]) => e.length);
  ok('build migrations: 6 doors around the access rules each fail, and 5 safe forms pass', !doors.length && !fine.length, `${doors.join(', ')} ${JSON.stringify(fine)}`);
  ok('build migrations: the same in a migration tool, where the way back may drop what the way there added', m('migrations/6.js', knex("t.timestamp('pinned_at').nullable()")).length === 0 && is(m('migrations/6.js', knex("t.dropColumn('color')")), /takes something away/) && is(m('db/migrate/7.rb', "class A < ActiveRecord::Migration\n def change\n  remove_column :chats, :color, :string\n end\nend"), /takes something away/) && m('db/migrate/7.rb', "class A < ActiveRecord::Migration\n def change\n  add_column :chats, :pinned_at, :datetime\n end\nend").length === 0 && is(m('migrations/8.sql', 'alter table chats add column a int;'), /no way back/));

  // The gate on the fixture app, with what git says and what the runner wrote.
  const p = gated(), app = theApp(), dir = buildOf(setup([p.dir, '--app', app], p.cwd)), info = () => readJson(join(dir, 'build.json')), gate = (...a) => run(join(B, 'check-build.mjs'), [dir, ...a]);
  writeFileSync(join(dir, 'run.env'), 'CHATS_API_URL=http://127.0.0.1:9/v1\n');
  setup([dir, '--data', 'stand-in', '--is', 'a small server with sample chats', '--env-file', join(dir, 'run.env')], p.cwd);
  await runAsync(join(B, 'run.mjs'), [dir, '--check', 'start']);
  for (const s of ['home', 'chat', 'library']) for (const w of [1280, 390]) for (const d of ['before', 'match']) copyFileSync(join(p.audit, 'screens', 's01-desktop.png'), join(dir, d, `${s}-${w}.png`));
  const one = gate('--step', '1');
  ok('build gate: a fresh start on the fixture passes step 1', one.status === 0 && /^PASS: steps 1 to 1/.test(one.stdout), one.stdout.trim().slice(0, 300));
  // A server that writes to the live address in its own code.
  await runAsync(join(B, 'run.mjs'), [dir, '--', process.execPath, '-e', "fetch('https://api.chat.example/v1/chats', { method: 'POST' }).catch(() => 0)"]);
  const hit = gate('--step', '1');
  ok('build gate: a write to the live API was refused and counted, and fails the gate', hit.status === 1 && /^FAIL: 1 problem/.test(hit.stdout) && /1 write\(s\) to a live address were tried and refused: POST api\.chat\.example/.test(hit.stdout), last(hit.stdout).slice(0, 160));
  await runAsync(join(B, 'run.mjs'), [dir, '--solved', 'the test script is gone']);

  const said = (kind, about, words) => { const f = join(dir, 'decisions.json'), j = readJson(f); j.decisions.push({ kind, about, answer: 'yes', asked: 'May I?', owner_words: words, at: new Date(Date.now() - 5000).toISOString() }); writeFileSync(f, JSON.stringify(j)); };
  said('plan', '', 'go');
  writeFileSync(join(dir, 'build-plan.md'), '# Build plan\n\n## Themes\n\n| # | Theme | What you will see | Screens | Pains | Size |\n|---|---|---|---|---|---|\n| 1 | Starting a new chat | One box to ask in | Home, Chat | P01, P02 | small |\n| 2 | Finding old work | A search on top | Library | P03 | small |\n\n## Needs your yes\n\nNone\n\n## No mockup yet\n\nNone\n');
  const two = gate('--step', '2');
  copyFileSync(join(app, 'built', 'home.html'), join(app, 'pages', 'home.html'));
  writeFileSync(join(app, 'package.json'), readFileSync(join(app, 'package.json'), 'utf8').replace('"scripts"', '"dependencies": { "tiny-search": "1.0.0" },\n  "scripts"'));
  mkdirSync(join(app, 'migrations')); writeFileSync(join(app, 'migrations', '001.sql'), 'alter table chats drop column color;');
  await runAsync(join(B, 'run.mjs'), [dir, '--check', 'Starting a new chat']);
  git(app, 'add', '.'); git(app, 'commit', '-qm', 'One box to start a chat');
  mkdirSync(join(dir, 'themes'), { recursive: true });
  writeFileSync(join(dir, 'themes', 'starting-a-new-chat.md'), `# Starting a new chat\n\nCommit: ${git(app, 'rev-parse', '--short', 'HEAD')}\nScreens: Home, Chat\n\n## Pains\n\n| Pain | Result | What I did and saw |\n|---|---|---|\n| P01 | Fixed | Asked a question at both widths |\n| P02 | Fixed | Read the heading at 390 wide |\n`);
  for (const s of ['home', 'chat']) writeFileSync(join(dir, 'match', `${s}.json`), JSON.stringify({ made_from: 'x', differences: [] }));
  const three = gate('--theme', 'Starting a new chat');
  ok('build gate: git shows the package, the database change and the dropped column, and nothing else is wrong', two.status === 0 && three.status === 1 && /^FAIL: 4 problem/.test(three.stdout) && /the package tiny-search was added/.test(three.stdout) && /hold a database change \(migrations\/001\.sql\)/.test(three.stdout) && /it drops something from chats/.test(three.stdout) && /no way back/.test(three.stdout), `${two.stdout.trim().slice(0, 200)} ${three.stdout.trim().slice(0, 700)}`);
  git(app, 'update-ref', `refs/remotes/origin/${info().branch}`, 'HEAD'); git(app, 'switch', '-q', 'main'); git(app, 'merge', '-q', info().branch);
  const out = gate('--step', '1').stdout;
  ok('build gate: a push and a merge with no yes are seen in git', /was pushed, and decisions\.json has no yes/.test(out) && /was merged, and decisions\.json has no yes/.test(out) && /is on its main branch, main/.test(out), out.trim().slice(0, 300));
}

const PARTS = {
  gate: async ok => gateTests(ok),
  match: matchTests,
  setup: async ok => setupTests(ok),
  live: liveTests,
  improve: async (ok, hasPw) => { improveGate(ok); if (hasPw) await perScreen(ok); },
};
export async function run13(ok, { hasPw, only } = {}) {
  await Promise.all(Object.entries(PARTS).filter(([n]) => !only || n === only).map(([, f]) => f(ok, hasPw)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let hasPw = false;
  try { createRequire(join(root, 'package.json'))('playwright'); hasPw = true; } catch {}
  let bad = 0, n = 0;
  await run13((name, pass, note = '') => { n++; if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`); }, { hasPw, only: process.argv[2] });
  console.log(`\n${n - bad} of ${n} checks pass`);
  process.exit(bad ? 1 : 0);
}

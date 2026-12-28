#!/usr/bin/env node
// Audit 0.15 (BRIEF-audit-0.15.md): views without an address, every control accounted for.
// Run one part alone: node tests/v15.mjs views
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const S = 'skills/shipright-audit/scripts/';
const only = process.argv.slice(2);
const want = p => !only.length || only.includes(p);
let n = 0, bad = 0;
const ok = (name, pass, note = '') => { n++; if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`); };
const tmp = name => mkdtempSync(join(tmpdir(), `sr15-${name}-`));
const read = (...p) => { try { return JSON.parse(readFileSync(join(...p), 'utf8')); } catch { return null; } };
const run = (...args) => new Promise(done => { const c = spawn(process.execPath, args, { cwd: root }); let out = ''; c.stdout.on('data', d => { out += d; }); c.stderr.on('data', d => { out += d; }); c.on('close', code => done({ code, out })); });

const serve = dir => new Promise(done => {
  const s = createServer((q, r) => { try { const f = new URL(q.url, 'http://x').pathname; r.writeHead(200, { 'content-type': f.endsWith('.json') ? 'application/json' : 'text/html' }); r.end(readFileSync(join(root, dir, f))); } catch { r.writeHead(404); r.end(); } });
  s.listen(0, '127.0.0.1', () => done({ url: `http://127.0.0.1:${s.address().port}`, stop: () => s.close() }));
});

// Part 1. Tabs with no address are screens, every script measures them, and every control is accounted for.
if (want('views')) {
  const app = 'tests/fixtures/no-address-app/index.html', audit = tmp('views');
  await run(S + 'crawl.mjs', app, '--audit', audit);
  const list = read(audit, 'screens.json') || [];
  const paths = list.map(s => s.clicks.join('>').replace(/ \(\d+\)/, ''));
  ok('views: every tab and menu item with no address is a screen, also the tabs inside Settings', paths.join() === ',Plants,Calendar,Settings,Settings>Reminders,Settings>Units', paths.join() || 'no screens.json');
  ok('views: each one has a name and pictures at both widths', list.length === 6 && list.every(s => s.name && existsSync(join(audit, 'screens', s.shots.desktop)) && existsSync(join(audit, 'screens', s.shots.phone))), list.map(s => s.name).join(', '));
  const c = read(audit, 'screens', 'crawl.json') || {};
  ok('views: "Log out" is never pressed, and is listed with the reason', c.views_held?.length === 1 && c.views_held[0].label === 'Log out' && /risky/.test(c.views_held[0].why), JSON.stringify(c.views_held));
  await Promise.all([run(S + 'visual.mjs', app, '--audit', audit), run(S + 'explore.mjs', app, '--audit', audit), run(S + 'consistency.mjs', app, '--audit', audit)]);
  const v = readFileSync(join(audit, 'visual', 'visual.md'), 'utf8'), co = JSON.stringify(read(audit, 'consistency', 'consistency.json') || {});
  ok('views: the measuring scripts run on all 6', /^6 page\(s\)/m.test(v) && /Reminders/.test(co), v.split('\n')[2]);
  const e = read(audit, 'explore', 'explore.json') || {}, k = e.coverage || {};
  ok('controls: each one ends as opened, same as, held or could not', k.controls > 20 && k.opened + k.same + k.held + k.could_not === k.controls && (e.accounted || []).every(a => a.why), JSON.stringify(k));
  ok('controls: a menu item that shows another view is not called dead', !(e.leads || []).some(l => l.kind === 'dead-control'), (e.leads || []).map(l => l.what).join(' | ').slice(0, 200));
}

// Part 2. Every new check has a view with the mistake and the same view done right (fixtures/behave-app).
// The wrong view gives its own lead and no other, the right one gives none.
const VIEWS = [...readFileSync(join(root, 'tests/fixtures/behave-app/index.html'), 'utf8').matchAll(/^  '?([a-z-]+)'?: w =>/gm)].map(m => m[1]);
async function pairOf(names, extra = []) {
  const app = 'tests/fixtures/behave-app/index.html';
  const [wrong, right] = await Promise.all(['wrong', 'right'].map(async which => {
    const audit = tmp(`behave-${which}`);
    if (names.includes('no-busy-look')) await run(S + 'explore.mjs', app, '--audit', audit, '--widths', '1280', '--routes', `#/no-busy-look/${which}`);
    const r = await run(S + 'behave.mjs', app, '--audit', audit, '--routes', names.map(v => `#/${v}/${which}`).join(','), ...extra);
    return { r, leads: (read(audit, 'behave', 'behave.json') || { leads: [{ kind: `behave.mjs failed: ${r.out.slice(-300)}`, pages: [] }] }).leads, dir: join(audit, 'behave') };
  }));
  for (const v of names) {
    const at = (list, which) => list.filter(l => l.pages.some(p => p.includes(`/${v}/${which}`)));
    const w = at(wrong.leads, 'wrong'), mine = w.find(l => l.kind === v), other = w.filter(l => l !== mine), r = at(right.leads, 'right');
    ok(`${v}: the mistake is found, and nothing else on that view`, !!mine && !other.length, w.map(l => `${l.kind}: ${l.what}`).join(' | ').slice(0, 300) || wrong.leads[0]?.kind || 'no lead');
    ok(`${v}: the same view done right gives no lead`, right.r.code === 0 && !r.length, r.map(l => `${l.kind}: ${l.what}`).join(' | ').slice(0, 300));
  }
}
// These look at each kind of button once in the whole app, or at the app's habit, so each gets a run of its own.
const ALONE = ['ring-on-click', 'no-focus-ring', 'no-press-state', 'message-jumps'];
const third = i => VIEWS.filter(v => !ALONE.includes(v)).filter((v, n) => n % 3 === i);
if (want('craft-one')) await pairOf(third(0));
if (want('craft-two')) await pairOf(third(1));
if (want('craft-three')) await pairOf(third(2));
if (want('craft-alone')) for (const v of ALONE) await pairOf([v], v === 'message-jumps' ? ['--use', '--quick'] : ['--quick']);
if (want('craft-frame')) {
  const [wrong, right] = await Promise.all(['frame.html?wrong', 'frame.html'].map(async file => {
    const audit = tmp('frame'), srv = await serve('tests/fixtures/behave-app');
    const base = `${srv.url}/${file}`, routes = ['home', 'long', 'odd'].map(r => `${base}#/${r}`).join(',');
    await run(S + 'explore.mjs', base, '--audit', audit, '--widths', '1280', '--routes', `${base}#/long`);
    await run(S + 'behave.mjs', base, '--audit', audit, '--quick', '--routes', routes);
    srv.stop();
    return (read(audit, 'behave', 'behave.json') || { leads: [] }).leads;
  }));
  for (const kind of ['content-jump', 'scrollbar-push', 'dialog-push']) {
    ok(`${kind}: the mistake is found`, wrong.some(l => l.kind === kind), wrong.map(l => `${l.kind}: ${l.what}`).join(' | ').slice(0, 400));
    ok(`${kind}: the same screens done right give no lead`, !right.some(l => l.kind === kind), right.map(l => l.what).join(' | ').slice(0, 300));
  }
}

console.log(`\n${n - bad} of ${n} checks pass`);
process.exit(bad ? 1 : 0);

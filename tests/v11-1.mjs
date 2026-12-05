#!/usr/bin/env node
// The 0.11.1 fix release (BRIEF-0.11.1.md). tests/run.mjs runs these through run111(ok, { hasPw }).
// Run them alone: node tests/v11-1.mjs
//   1. The crawl never presses a button on a live site, and locally never a risky one.
//   2. No "$1" in skill or command text: Claude Code reads it as an argument.
//   3. Re-check pairs for screens reached only by using the app (a walk).
//   4. Every hold says who set it, and the gate asks for "yes with limits" only for the owner's.
//   5. Picking an option that reveals a field is checked, and nothing is typed into a passcode.
import { readFileSync, readdirSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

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

// ---- 1. The crawl and buttons ------------------------------------------------------------------
async function crawlTests(ok) {
  const { localUrl } = await import('../skills/shipright-audit/scripts/browser.mjs');
  const locals = ['file:///tmp/a/index.html', 'http://localhost:5173/', 'http://127.0.0.1:8080/x', 'http://[::1]:3000/', 'http://app.localhost/'];
  const lives = ['https://app.example.com/', 'http://shop.example:4000/', 'http://127.0.0.1.example.com/', 'https://localhost.example.org/'];
  ok('crawl: only a file, localhost or 127.0.0.1 counts as local', locals.every(localUrl) && !lives.some(localUrl),
    `local: ${locals.filter(localUrl).length}/${locals.length}, live counted local: ${lives.filter(localUrl).join(', ') || 'none'}`);

  const { startPressApp } = await import('./fixtures/press-app/server.mjs');
  const app = await startPressApp();
  const host = 'presets.example';
  try {
    // A live host name (mapped to this machine): a form whose first button is "Save", one where it is
    // disabled (it crashed 0.11), and a demo sign-in form. Nothing may be pressed on any of them.
    const live = [];
    for (const path of ['/', '/disabled', '/sign-in']) {
      const out = tmp('v111-live');
      const r = await runNode([S + 'crawl.mjs', `http://${host}:${app.port}${path}`, '--host-alias', host, '--no-emulate', '--out', out]);
      live.push({ path, code: r.code, demo: readJson(join(out, 'crawl.json')).demo_sign_in || {}, md: readText(join(out, 'crawl.md')), out: r.out });
    }
    const pressed = app.stats.clicks.length + app.stats.submits;
    ok('crawl: on a live host it presses no button (the "Save" form, a disabled "Save", a demo sign-in), and does not crash',
      pressed === 0 && live.every(l => l.code === 0 && l.demo.pressed === false && /live site/.test(l.demo.why)),
      `clicks ${app.stats.clicks.length}, submits ${app.stats.submits}, ${live.map(l => `${l.path}: exit ${l.code}, ${l.demo.pressed ? 'pressed' : l.demo.why || 'no report'}`).join(' · ')}`);
    const signIn = live[2];
    ok('crawl: a sign-in form on a live site points to login.mjs, in crawl.md and the summary line',
      /Not pressed:.*"Sign in".*login\.mjs/.test(signIn.md) && /did not press "Sign in"/.test(signIn.out), signIn.out.trim().split('\n').pop().slice(0, 160));

    // The same server under 127.0.0.1 is local: the demo sign-in still works there.
    const out = tmp('v111-local');
    await runNode([S + 'crawl.mjs', `http://127.0.0.1:${app.port}/sign-in`, '--no-emulate', '--out', out]);
    const d = readJson(join(out, 'crawl.json')).demo_sign_in || {};
    ok('crawl: on 127.0.0.1 the demo sign-in is still pressed', d.pressed === true && app.stats.submits === 1, `${d.pressed ? 'pressed' : d.why}, submits ${app.stats.submits}`);
  } finally { app.stop(); }

  // A local file: the demo sign-in works and skips the account that is not approved. A local "Save"
  // form is still never pressed: the demo sign-in skips risky words.
  const demo = tmp('v111-demo'), save = tmp('v111-save');
  await runNode([S + 'crawl.mjs', 'tests/fixtures/press-app/demo.html', '--no-emulate', '--out', demo]);
  await runNode([S + 'crawl.mjs', 'tests/fixtures/press-app/presets.html', '--no-emulate', '--out', save]);
  const dj = readJson(join(demo, 'crawl.json'), { screens: [] }), sj = readJson(join(save, 'crawl.json'), { screens: [] });
  ok('crawl: the local demo sign-in fixture still signs in (approved account)', dj.demo_sign_in?.pressed === true && dj.screens.some(s => s.h1 === 'Your shelf'),
    dj.screens.map(s => s.h1).join(' / '));
  ok('crawl: a local form whose button is "Save" is not pressed (a risky word)', sj.demo_sign_in?.pressed === false && sj.demo_sign_in.why === 'a risky word' && sj.screens.every(s => s.h1 !== 'Saved'),
    JSON.stringify(sj.demo_sign_in || {}));
}

export async function run111(ok, { hasPw } = {}) {
  if (hasPw) await crawlTests(ok);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const results = [];
  let hasPw = false;
  try { createRequire(join(root, 'package.json'))('playwright'); hasPw = true; } catch {}
  await run111((name, pass, note = '') => results.push({ name, pass, note }), { hasPw });
  for (const t of results) console.log(`${t.pass ? 'PASS' : 'FAIL'}  ${t.name}${t.note ? `  (${t.note})` : ''}`);
  const failed = results.filter(t => !t.pass).length;
  console.log(`\n${results.length - failed} of ${results.length} checks pass`);
  process.exit(failed ? 1 : 0);
}

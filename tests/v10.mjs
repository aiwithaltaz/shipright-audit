#!/usr/bin/env node
// The checks added in 0.10: one group per "Done when" in the 0.10 brief. tests/run.mjs runs them all.
// Steps 1, 8 and 11 have their own files: v10-settings.mjs, v10-phone.mjs and v10-recheck.mjs.
// Run them alone:       node tests/v10.mjs
// Run some groups only: node tests/v10.mjs gate status
// Groups: gate status worksettings labels defaults clicks folder quiet
import { readFileSync, existsSync, mkdtempSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { check, samplePainMap } from '../skills/shipright-audit/scripts/check-stage.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const S = 'skills/shipright-audit/scripts/';
const tmp = name => mkdtempSync(join(tmpdir(), `${name}-`));
const readJson = (file, fallback = {}) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
const read = file => { try { return readFileSync(join(root, file), 'utf8'); } catch { return ''; } };
const runSync = (args, env = {}, cwd = root) => spawnSync(process.execPath, args, { cwd, encoding: 'utf8', env: { ...process.env, ...env } });
const runNode = (args, env = {}) => new Promise(res => {
  const p = spawn(process.execPath, args, { cwd: root, env: { ...process.env, ...env } });
  let out = '', err = '';
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
  p.on('close', code => res({ code, out, err }));
});
const visual = (target, extra = []) => { const o = tmp('v10-visual'); const r = runSync([S + 'visual.mjs', target, '--no-click', ...extra, '--out', o]); return { o, r, json: readJson(join(o, 'visual.json'), { leads: [{ kind: 'did not run', what: r.stderr.slice(0, 200), widths: [] }], pages: [] }) }; };
const say = leads => leads.map(l => `${l.kind} @${(l.widths || []).join('+')}: ${String(l.what).slice(0, 110)}`).join(' | ') || 'no lead';
const of = (run, kind) => run.json.leads.filter(l => l.kind === kind || l.kind === 'did not run');

export async function run10(ok, { hasPw, only = [] } = {}) {
  const want = g => !only.length || only.includes(g);
  const good = samplePainMap();

  // Steps 2, 3 and 12, and the gate parts of 8, 9 and 11: the gate and the documents.
  if (want('gate')) {
    const st = runSync([S + 'check-stage.mjs', '--self-test']);
    ok('gate self-test passes, with the 0.10 cases in it', st.status === 0 && !/FAIL/.test(st.stdout) && /0\.10 checks: \d+ cases/.test(st.stdout), st.stdout.split('\n').filter(l => /FAIL/.test(l)).join(' | ') || `exit ${st.status}`);
    const selfTest = read(S + 'check-stage.mjs');

    // Step 2. Keeps are guesses too.
    const newKeep = good.replace('| K2 | Steps | Clear | Book | First step (Category conventions) |', '| K2 | AI cut list | One click cuts or keeps a line | Editor | no convention |');
    const noLine = check(newKeep), withLine = check(newKeep.replace('| Editor | no convention |', '| Editor | no convention. How to use: "Click a line to cut or keep it" |'));
    ok('Keeps: the gate fails a Keep marked "no convention" that quotes no how-to line, and passes one that quotes it',
      newKeep !== good && noLine.length === 1 && /Keeps K2: this Keep is marked "no convention"/.test(noLine[0]) && withLine.length === 0, [...noLine, ...withLine].join(' | ').slice(0, 200));
    ok('Keeps: both cases are in the gate self-test', /a "no convention" Keep that quotes no how-to line fails/.test(selfTest) && /a "no convention" Keep that quotes the on-screen how-to line passes/.test(selfTest));
    ok('Keeps: a two-word quote is not a how-to line', check(newKeep.replace('| Editor | no convention |', '| Editor | no convention. How to use: "Click it" |')).some(e => /Keeps K2/.test(e)));

  }

}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let hasPw = false;
  try { createRequire(join(root, 'package.json'))('playwright'); hasPw = true; } catch {}
  const results = [];
  await run10((name, pass, note = '') => results.push({ name, pass, note }), { hasPw, only: process.argv.slice(2) });
  for (const t of results) console.log(`${t.pass ? 'PASS' : 'FAIL'}  ${t.name}${t.note ? `  (${t.note})` : ''}`);
  const failed = results.filter(t => !t.pass).length;
  console.log(`\n${results.length - failed} of ${results.length} checks pass${hasPw ? '' : ' (Playwright not installed: browser checks skipped)'}`);
  process.exit(failed ? 1 : 0);
}

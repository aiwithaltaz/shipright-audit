#!/usr/bin/env node
// 0.13: 5 small fixes to improve. The tests of Build went away with it in 0.15 (tag build-last). tests/run.mjs runs these
// through run13(ok, { hasPw }). Run them alone: node tests/v13.mjs
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, cpSync, existsSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { improved } from './v12.mjs';
import { stampsOf } from '../skills/shipright-improve/scripts/read-audit.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const I = join(root, 'skills', 'shipright-improve', 'scripts');
const readJson = (file, fallback = {}) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
const run = (file, args, opts = {}) => spawnSync(process.execPath, [file, ...args], { cwd: root, encoding: 'utf8', ...opts });
const runAsync = (file, args, opts = {}) => new Promise(done => { const p = spawn(process.execPath, [file, ...args], { cwd: root, ...opts }); let stdout = '', stderr = ''; p.stdout.on('data', d => { stdout += d; }); p.stderr.on('data', d => { stderr += d; }); p.on('close', status => done({ status, stdout, stderr })); });
const hash = file => createHash('sha1').update(readFileSync(file)).digest('hex');
const last = text => text.trim().split('\n').pop();

// ---- The 5 improve fixes ----------------------------------------------------------------------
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

const PARTS = {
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

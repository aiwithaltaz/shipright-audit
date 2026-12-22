#!/usr/bin/env node
// Improve 0.12.1: rework the page, not only the look (BRIEF-improve-0.12.1.md). tests/run.mjs runs these
// through run121(ok, { hasPw }). Run them alone: node tests/v12-1.mjs
//   1. shoot-mockups.mjs --layouts: 3 screens, 2 layouts, 2 widths, 12 screenshots.
//   2. check-improve.mjs --step layout, the page plan's template, and a moved item from Step 5 on.
//   3. greys.mjs: greys in every notation pass, a color in any of them fails.
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { improved } from './v12.mjs';
import { colorsIn } from '../skills/shipright-improve/scripts/greys.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const I = join(root, 'skills', 'shipright-improve', 'scripts');
const run = (script, args) => spawnSync(process.execPath, [join(I, script), ...args], { cwd: root, encoding: 'utf8' });
const runAsync = (script, args) => new Promise(done => { const p = spawn(process.execPath, [join(I, script), ...args], { cwd: root }); let stdout = '', stderr = ''; p.stdout.on('data', d => { stdout += d; }); p.stderr.on('data', d => { stderr += d; }); p.on('close', status => done({ status, stdout, stderr })); });
const pngs = dir => readdirSync(dir).filter(n => n.endsWith('.png')).sort();
const pngWidth = file => readFileSync(file).readUInt32BE(16);
const SCREENS = ['chat', 'home', 'library'];

// ---- 1. shoot-mockups.mjs --layouts --------------------------------------------------------------
export async function layoutShots(ok) {
  const p = improved(), dir = join(p.dir, 'layouts');
  const r = await runAsync('shoot-mockups.mjs', [p.dir, '--layouts']);
  const want = SCREENS.flatMap(s => [1, 2].flatMap(n => [1280, 390].map(w => `${s}-${n}-${w}.png`)));
  ok('improve layouts: --layouts saves 12 screenshots, 3 screens x 2 layouts x 2 widths, next to the files', r.status === 0 && pngs(dir).join() === want.join() && want.every(n => pngWidth(join(dir, n)) === Number(n.match(/(\d+)\.png/)[1])), `exit ${r.status}, ${pngs(dir).length} shots ${r.stderr.trim().slice(0, 160)}`);
  const half = improved();
  rmSync(join(half.dir, 'layouts', 'chat-2.html'));
  const h = await runAsync('shoot-mockups.mjs', [half.dir, '--layouts']);
  ok('improve layouts: --layouts names a layout that is not there yet', h.status === 0 && pngs(join(half.dir, 'layouts')).length === 10 && /not there yet: layouts\/chat-2\.html\./.test(h.stdout), h.stdout.trim().split('\n').pop().slice(0, 120));
}

// ---- 2. check-improve.mjs --------------------------------------------------------------------------
export function layoutGate(ok) {
  const gate = (dir, step) => run('check-improve.mjs', [dir, '--step', String(step)]);
  const p = improved(), r = gate(p.dir, 'layout');
  ok('improve gate: the fixture page plan and its 6 layouts pass --step layout, and each screen\'s count is printed',
    r.status === 0 && /^PASS: steps 1 to 2c meet the gate\.\nHome: 8 items to 4\. 1 hidden, 2 moved, 1 removed\.\nChat: 7 items to 4\. 2 hidden, 0 moved, 1 removed\.\nLibrary: 5 items to 3\. 1 hidden, 1 moved, 0 removed\./.test(r.stdout), (r.stdout + r.stderr).trim().slice(0, 300));
  // Step 2 does not ask for the page plan, and step 3 does.
  rmSync(join(p.dir, 'page-plan.md'));
  const two = gate(p.dir, 2), three = gate(p.dir, 3), bad = gate(p.dir, 'later');
  ok('improve gate: the layout step comes after 2 and before 3', two.status === 0 && three.status === 1 && /page-plan\.md is missing/.test(three.stdout) && bad.status === 2, `${two.status} ${three.status} ${bad.status}`);
  const said = improved((f, t) => (f === 'decisions.json' ? JSON.stringify({ ...JSON.parse(t), layouts: undefined }) : t));
  const before = gate(said.dir, 'layout'), after = gate(said.dir, 3);
  ok('improve gate: the owner\'s layout per screen is asked for from step 3 on, not before', before.status === 0 && after.status === 1 && /^FAIL: 3 problem/.test(after.stdout) && ['Home', 'Chat', 'Library'].every(s => after.stdout.includes(`no layout chosen for ${s}`)), after.stdout.trim().split('\n')[0]);
  const planted = improved((f, t) => (f === 'layouts/chat-1.html' ? t.replace('background: #333', 'background: hsl(212, 90%, 45%)') : t)), blue = gate(planted.dir, 'layout');
  ok('improve gate: a layout with a blue button fails the no-color rule, and nothing else', blue.status === 1 && /^FAIL: 1 problem/.test(blue.stdout) && /layouts\/chat-1\.html: it uses color \(hsl\(212, 90%, 45%\)\)/.test(blue.stdout), blue.stdout.trim().split('\n').pop().slice(0, 140));
  // A moved item: fine at step 4, and from step 5 on it has to have landed.
  const lost = improved((f, t) => (f === 'mockups/notes.md' ? t.replace('| Storage used | Library | Settings |\n', '') : t)), shots = join(lost.dir, 'mockups', 'shots');
  mkdirSync(shots);
  for (const s of SCREENS) for (const w of [1280, 390]) writeFileSync(join(shots, `${s}-${w}.png`), 'png');
  const four = gate(lost.dir, 4), five = gate(lost.dir, 5);
  ok('improve gate: a moved item that lands nowhere fails from step 5 on, and nothing else does', four.status === 0 && five.status === 1 && /^FAIL: 1 problem/.test(five.stdout) && /"Storage used" moved off Library, and it landed nowhere/.test(five.stdout), five.stdout.trim().split('\n').pop().slice(0, 140));
  // The template as it ships has every section the gate reads, and nobody passes with it unfilled.
  const raw = improved((f, t) => (f === 'page-plan.md' ? readFileSync(join(I, '..', 'templates', 'page-plan.md'), 'utf8').replace('## <Screen>', '## Home') : t)), empty = gate(raw.dir, 'layout').stdout;
  ok('improve gate: an unfilled page-plan template fails, and holds the sections the gate reads', /page-plan\.md: placeholders/.test(empty) && !/Repeat check" is missing/.test(empty), empty.trim().split('\n')[0]);
}

// ---- 3. greys.mjs ----------------------------------------------------------------------------------
export function greyTests(ok) {
  const css = v => colorsIn(`<style>:root { --grey: 0 0% 50%; --brand: 221 83% 53%; } button:hover { border: 1px solid ${v}; }</style>`);
  const greys = ['#fff', '#1a1a1aff', '#f6f6f7', 'rgb(34, 34, 34)', 'rgb(0 0 0 / 40%)', 'rgb(50% 50% 50%)', 'hsl(210, 0%, 40%)', 'hsl(210 90% 100%)', 'grey', 'DimGray', 'whitesmoke', 'black', 'transparent', 'currentColor', 'oklch(60% 0 0)', 'hsl(var(--grey))', 'linear-gradient(#eee, gray)', 'url(#blue)', 'var(--red)'];
  const colors = ['#00f', '#1f6feb', '#0000ff80', 'rgb(31, 111, 235)', 'rgba(0, 0, 255, .1)', 'hsl(210 90% 50%)', 'blue', 'Tomato', 'oklch(60% .2 250)', 'lab(50 40 0)', 'hsl(var(--brand))', 'linear-gradient(#eee, navy)', 'var(--x, red)'];
  const wrong = greys.filter(v => css(v).length), missed = colors.filter(v => !css(v).length);
  ok('improve greys: greys in hex, rgb, hsl and by name pass, and a color in any of them is found', !wrong.length && !missed.length, [...wrong.map(v => `${v} is a grey`), ...missed.map(v => `${v} was missed`)].join(', ') || `${greys.length} greys, ${colors.length} colors`);
  const names = colorsIn('<style>#fade .red a:hover, li:nth-child(2) { font-family: Orange, sans-serif; animation: tan 1s; content: "blue"; color: gray; } /* blue */</style><p class="blue" title="red">red: blue;</p>');
  const places = colorsIn('<b style="background: red"></b><svg fill="#0f0"></svg><script>a.style.color = "navy";</script><style>.b { &:hover { color: teal } }</style>');
  ok('improve greys: a color word in a class, a font, a name or the text is no color, and one in an attribute, a script or a nested rule is', !names.length && ['red', '#0f0', 'navy', 'teal'].every(c => places.includes(c)), `${names.join(', ') || 'none'} / ${places.join(', ')}`);
}

export async function run121(ok, { hasPw } = {}) {
  layoutGate(ok);
  greyTests(ok);
  if (hasPw) await layoutShots(ok);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let hasPw = false;
  try { createRequire(join(root, 'package.json'))('playwright'); hasPw = true; } catch {}
  let bad = 0, n = 0;
  await run121((name, pass, note = '') => { n++; if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`); }, { hasPw });
  console.log(`\n${n - bad} of ${n} checks pass`);
  process.exit(bad ? 1 : 0);
}

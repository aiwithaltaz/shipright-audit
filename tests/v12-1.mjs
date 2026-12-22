#!/usr/bin/env node
// Improve 0.12.1: rework the page, not only the look (BRIEF-improve-0.12.1.md). tests/run.mjs runs these
// through run121(ok, { hasPw }). Run them alone: node tests/v12-1.mjs
//   1. shoot-mockups.mjs --layouts: 3 screens, 2 layouts, 2 widths, 12 screenshots.
import { readFileSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { improved } from './v12.mjs';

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

export async function run121(ok, { hasPw } = {}) {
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

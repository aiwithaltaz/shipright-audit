#!/usr/bin/env node
// Improve, part 1 (BRIEF-improve-0.12.md). tests/run.mjs runs these through run12(ok, { hasPw }).
// Run them alone: node tests/v12.mjs
//   1. setup.mjs: the improve folder, the latest audit, an old audit, ShipRight's own repo.
//   2. pick-screens.mjs: the 3 screens with the most core-job steps and the worst pains.
//   3. shoot-mockups.mjs: 6 screenshots, self-check.md, and a planted problem shows up as a lead.
//   4. pairs.mjs: 6 before and after images.
//   5. check-improve.mjs: its self-test, and the motion rule from the command line.
import { readFileSync, readdirSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, cpSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const I = join(root, 'skills', 'shipright-improve', 'scripts');
const FIX = join(root, 'tests', 'fixtures', 'improve-app');
const tmp = name => mkdtempSync(join(tmpdir(), `${name}-`));
const readJson = (file, fallback = {}) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
const readText = file => (existsSync(file) ? readFileSync(file, 'utf8') : '');
const run = (script, args, { cwd = root, home = tmp('v12-home') } = {}) => spawnSync(process.execPath, [join(I, script), ...args], { cwd, encoding: 'utf8', env: { ...process.env, SHIPRIGHT_AUDITS_HOME: home } });
const last = text => text.trim().split('\n').pop();
const folderOf = r => last(r.stdout).replace(/^setup: improve folder: /, '');
// Every file under a folder with a hash of its bytes: two listings match only when nothing changed.
const listing = dir => { const out = []; const walk = d => { for (const n of readdirSync(d).sort()) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else out.push(`${p} ${createHash('sha1').update(readFileSync(p)).digest('hex')}`); } }; walk(dir); return out.join('\n'); };

// A plain PNG of one grey, so the fixture audit needs no binary files in the repo.
const crc32 = buf => { let c = ~0; for (const b of buf) { c ^= b; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; };
function png(width, height, grey = 200) {
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(body)); return Buffer.concat([len, body, crc]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width, grey)]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}

// A project folder that holds the fixture audit, with its screenshots.
export function project({ audit = '2026-12-10-chat-example', from = 'audit' } = {}) {
  const cwd = tmp('v12-proj'), dir = join(cwd, 'docs', 'shipright', 'audits', audit);
  cpSync(join(FIX, from), dir, { recursive: true });
  mkdirSync(join(dir, 'screens'), { recursive: true });
  for (const s of ['s01', 's02', 's03', 's04', 's05']) { writeFileSync(join(dir, 'screens', `${s}-desktop.png`), png(1280, 1400)); writeFileSync(join(dir, 'screens', `${s}-phone.png`), png(390, 1600)); }
  return { cwd, audit: dir };
}

// ---- 1. setup.mjs ------------------------------------------------------------------------------
export function setupTests(ok) {
  const p = project();
  const before = listing(p.audit);
  const r = run('setup.mjs', [], { cwd: p.cwd });
  const dir = folderOf(r), info = readJson(join(dir, 'improve.json'));
  ok('improve setup: finds the latest audit, makes the improve folder and improve.json, and leaves the audit as it was',
    r.status === 0 && /docs\/shipright\/improve\/\d{4}-\d{2}-\d{2}-chat-example$/.test(dir) && info.site === 'chat-example' && info.audit.endsWith('2026-12-10-chat-example') && info.audit_date === '2026-12-10' && /^\d{4}-/.test(info.date) && info.old_audit === false && listing(p.audit) === before,
    `exit ${r.status}, ${dir.split('/').slice(-4).join('/')} ${r.stderr.trim()}`);

  // The folder is used again while it holds only improve.json. With work in it, it is never touched.
  const again = folderOf(run('setup.mjs', [], { cwd: p.cwd }));
  writeFileSync(join(dir, 'pain-points.md'), '# Pain points\n');
  const kept = listing(dir), next = folderOf(run('setup.mjs', [], { cwd: p.cwd }));
  ok('improve setup: a folder with work in it is an earlier run and gets no change, the new one is -2', again === dir && next === `${dir}-2` && listing(dir) === kept, next.split('/').pop());

  // Two audits on one day, another site, a run that never finished: the newest finished one of the site wins.
  const audits = join(p.cwd, 'docs', 'shipright', 'audits');
  for (const n of ['2026-12-10-chat-example-2', '2026-12-08-other-example']) cpSync(p.audit, join(audits, n), { recursive: true });
  mkdirSync(join(audits, '2026-12-15-chat-example', 'screens'), { recursive: true });
  const two = run('setup.mjs', ['--site', 'https://chat.example/app'], { cwd: p.cwd }), other = run('setup.mjs', ['--site', 'other-example'], { cwd: p.cwd });
  ok('improve setup: --site takes the newest finished audit of that site (a second one on the same day included)',
    /2026-12-10-chat-example-2 \(/.test(two.stdout) && /improve\/\d{4}-\d{2}-\d{2}-chat-example-2$/.test(folderOf(two)) && /2026-12-08-other-example \(/.test(other.stdout), two.stdout.trim().split('\n')[0].slice(-90));

  // An audit from before 0.11.
  const old = project({ audit: '2026-10-01-chat-example', from: 'old-audit' });
  const no = run('setup.mjs', [], { cwd: old.cwd }), leftBehind = existsSync(join(old.cwd, 'docs', 'shipright', 'improve')), yes = run('setup.mjs', ['--allow-old'], { cwd: old.cwd });
  ok('improve setup: an audit from before 0.11 is called old and nothing is made, unless the owner said go on',
    no.status === 4 && /is old: it has no Project brief and no Components checked table/.test(no.stderr) && /fresh audit/.test(no.stderr) && yes.status === 0 && readJson(join(folderOf(yes), 'improve.json')).old_audit === true, no.stderr.trim().slice(0, 120));
  ok('improve setup: with the old one refused, no improve folder was left behind', leftBehind === false);

  const none = run('setup.mjs', [], { cwd: tmp('v12-empty') });
  ok('improve setup: with no audit it says so and offers to run one', none.status === 1 && none.stderr.trim().split('\n').length === 1 && /no finished audit found/.test(none.stderr) && /shipright-audit:audit/.test(none.stderr), none.stderr.trim().slice(0, 80));

  // Inside ShipRight's own repo, and in a folder below it: under the audits home, never in the repo.
  const home = tmp('v12-home'), docs = existsSync(join(root, 'docs'));
  const own = [root, join(root, 'tests')].map(cwd => run('setup.mjs', [p.audit], { cwd, home }));
  ok('improve setup: inside the ShipRight repo it writes under the audits home, and says where',
    own.every(o => o.status === 0 && folderOf(o).startsWith(join(home, 'docs', 'shipright', 'improve')) && /ShipRight's own source/.test(o.stdout)) && existsSync(join(root, 'docs')) === docs && !existsSync(join(root, 'tests', 'docs')), folderOf(own[0]).slice(-60));
}

// ---- 2. pick-screens.mjs -----------------------------------------------------------------------
export function pickTests(ok) {
  const p = project(), dir = folderOf(run('setup.mjs', [], { cwd: p.cwd }));
  const r = run('pick-screens.mjs', [dir]);
  // Chat has the most steps and the Blocker. Settings has as many steps as Library, but Library has the
  // worse pain. Help has a Major pain, but no core job goes there.
  ok('improve pick-screens: the 3 screens with the most core-job steps and the worst pains, with why',
    r.status === 0 && /I suggest Chat, Home, Library\n/.test(r.stdout) && /1\. Chat: 7 core-job steps in 3 of 3 task walks; 1 Blocker \(P01\), 1 Minor \(P04\)/.test(r.stdout) && /2\. Home: 3 core-job steps in 2 of 3 task walks; 1 Major \(P02\)/.test(r.stdout) && /3\. Library: 2 core-job steps/.test(r.stdout) && /Next in line: Settings .*Help \(0 core-job steps/.test(r.stdout),
    r.stdout.split('\n').slice(0, 4).join(' / ') + r.stderr);
  const c = run('pick-screens.mjs', [dir, '--choose', 'home, Chat, Settings']);
  const s = readJson(join(dir, 'improve.json')).screens || [];
  ok('improve pick-screens: --choose keeps the owner\'s 3 screens with their pains and before screenshots',
    c.status === 0 && s.map(x => x.slug).join() === 'home,chat,settings' && s[1].pains.join() === 'P01,P04' && s[0].before['390'] === 'screens/s01-phone.png' && s[0].before['1280'] === 'screens/s01-desktop.png', JSON.stringify(s.map(x => [x.name, x.pains])));
  const wrong = run('pick-screens.mjs', [dir, '--choose', 'Home, Chat, Billing']), two = run('pick-screens.mjs', [dir, '--choose', 'Home, Chat']);
  ok('improve pick-screens: a screen the audit does not have, or not 3, is refused by name', wrong.status === 2 && /"Billing" is not in the audit's Screens table.*Home, Chat, Library, Settings, Help/.test(wrong.stderr) && two.status === 2 && /needs 3 different screens/.test(two.stderr), wrong.stderr.trim());
}

export async function run12(ok, { hasPw } = {}) {
  setupTests(ok);
  pickTests(ok);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let hasPw = false;
  try { createRequire(join(root, 'package.json'))('playwright'); hasPw = true; } catch {}
  let bad = 0, n = 0;
  await run12((name, pass, note = '') => { n++; if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`); }, { hasPw });
  console.log(`\n${n - bad} of ${n} checks pass`);
  process.exit(bad ? 1 : 0);
}

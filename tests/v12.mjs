#!/usr/bin/env node
// Improve, part 1 (BRIEF-improve-0.12.md). tests/run.mjs runs these through run12(ok, { hasPw }).
// Run them alone: node tests/v12.mjs
//   1. setup.mjs: the improve folder, the latest audit, an old audit, ShipRight's own repo.
//   2. pick-screens.mjs: the 3 screens with the most core-job steps and the worst pains.
//   3. shoot-mockups.mjs: 6 screenshots, self-check.md, and a planted problem shows up as a lead.
//   4. pairs.mjs: 6 before and after images.
//   5. check-improve.mjs: its self-test, the motion rule from the command line, and a whole folder.
import { readFileSync, readdirSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, cpSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { checkMotion, motionTokens } from '../skills/shipright-improve/scripts/motion.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const I = join(root, 'skills', 'shipright-improve', 'scripts');
const FIX = join(root, 'tests', 'fixtures', 'improve-app');
const tmp = name => mkdtempSync(join(tmpdir(), `${name}-`));
const readJson = (file, fallback = {}) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
const readText = file => (existsSync(file) ? readFileSync(file, 'utf8') : '');
const run = (script, args, { cwd = root, home = tmp('v12-home') } = {}) => spawnSync(process.execPath, [join(I, script), ...args], { cwd, encoding: 'utf8', env: { ...process.env, SHIPRIGHT_AUDITS_HOME: home } });
const runAsync = (script, args, { cwd = root } = {}) => new Promise(done => { const p = spawn(process.execPath, [join(I, script), ...args], { cwd, env: { ...process.env, SHIPRIGHT_AUDITS_HOME: tmp('v12-home') } }); let stdout = '', stderr = ''; p.stdout.on('data', d => { stdout += d; }); p.stderr.on('data', d => { stderr += d; }); p.on('close', status => done({ status, stdout, stderr })); });
const last = text => text.trim().split('\n').pop();
const folderOf = r => last(r.stdout).replace(/^setup: improve folder: /, '');
// Every file under a folder with a hash of its bytes: two listings match only when nothing changed.
const listing = dir => { const out = []; const walk = d => { for (const n of readdirSync(d).sort()) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else out.push(`${p} ${createHash('sha1').update(readFileSync(p)).digest('hex')}`); } }; walk(dir); return out.join('\n'); };

// A plain PNG of one grey, so the fixture audit needs no binary files in the repo.
const crc32 = buf => { let c = ~0; for (const b of buf) { c ^= b; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; };
export function png(width, height, grey = 200) {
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

const PLAN = ['pain-points.md', 'ux-plan.md', 'look-hunt.md', 'references/board.html', 'images/list.md', 'images/index-cards.svg', 'directions.md', 'directions/a.html', 'directions/b.html', 'directions/c.html', 'design-system.md', 'decisions.json'];
const LAYOUTS = ['page-plan.md', ...['home', 'chat', 'library'].flatMap(s => [`layouts/${s}-1.html`, `layouts/${s}-2.html`])]; // since 0.12.1
// An improve folder with the 3 chosen screens, the fixture's plan files, page plan, layouts, tokens, mockups and notes. change(file, text)
// may return another text for a file, to plant a problem.
export function improved(change = (f, t) => t) {
  const p = project(), dir = folderOf(run('setup.mjs', [], { cwd: p.cwd }));
  run('pick-screens.mjs', [dir, '--choose', 'Home, Chat, Library']);
  for (const f of [...PLAN, ...LAYOUTS, 'tokens.css', 'mockups/home.html', 'mockups/chat.html', 'mockups/library.html', 'mockups/notes.md']) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), change(f, readFileSync(join(FIX, f), 'utf8'))); }
  // Since 0.14: the pictures of the hunt, and stand-ins 1px wide for the shots of the style tiles.
  for (let n = 1; n <= 7; n++) writeFileSync(join(dir, 'references', `r0${n}.png`), png(320, 200, 20 * n));
  for (const t of ['a', 'b', 'c']) for (const w of [1280, 390]) writeFileSync(join(dir, 'directions', `${t}-${w}.png`), png(1, 1));
  return { ...p, dir };
}
const pngs = dir => (existsSync(dir) ? readdirSync(dir).filter(n => n.endsWith('.png')).sort() : []);
const pngWidth = file => readFileSync(file).readUInt32BE(16);

// ---- 3. shoot-mockups.mjs ----------------------------------------------------------------------
export async function shootTests(ok) {
  const good = improved();
  // The planted ones: Chat lost its Send button, Home can show an "empty" state, Library one that it does not draw.
  const bad = improved((f, t) => (f === 'mockups/chat.html' ? t.replace('<button type="submit">Send</button>', '')
    : f === 'mockups/home.html' ? t.replace('<title>', '<meta name="shipright-states" content="empty">\n<title>').replace('</body>', '<script>if (/state=empty/.test(location.hash)) document.querySelector("ul").innerHTML = "<li>No chats yet. Your first question starts one.</li>";</script></body>')
      : f === 'mockups/library.html' ? t.replace('<title>', '<meta name="shipright-states" content="error">\n<title>') : t));
  const before = listing(good.audit);
  const [g, b] = await Promise.all([runAsync('shoot-mockups.mjs', [good.dir]), runAsync('shoot-mockups.mjs', [bad.dir])]);
  const shots = pngs(join(good.dir, 'mockups', 'shots')), gj = readJson(join(good.dir, 'self-check.json')), gm = readText(join(good.dir, 'self-check.md'));
  ok('improve shoot-mockups: 3 mockups give 6 screenshots at 1280 and 390, and a self-check.md',
    g.status === 0 && shots.join() === 'chat-1280.png,chat-390.png,home-1280.png,home-390.png,library-1280.png,library-390.png' && shots.every(n => pngWidth(join(good.dir, 'mockups', 'shots', n)) === Number(n.match(/(\d+)\.png/)[1])) && /^# Self-check/.test(gm), `exit ${g.status} ${g.stderr.trim().slice(0, 200)} ${shots.length} shots`);
  const verdict = (j, id) => ((j.pains || []).find(x => x.id === id) || {}).verdict;
  ok('improve shoot-mockups: a clean set has no lead, its fixed pains are gone, one the checks cannot see is judged by eye, slop and styles go down',
    (gj.leads || [1]).length === 0 && verdict(gj, 'P01') === 'Fixed' && verdict(gj, 'P02') === 'Fixed' && verdict(gj, 'P03') === 'Judge by eye' && verdict(gj, 'P04') === 'Left for later' && gj.slop.before === 4 && gj.slop.after === 0 && /1 button style/.test(gj.design_system.after),
    `${(gj.leads || []).map(l => `${l.id} ${l.kind}`).join(', ') || 'no leads'}; ${(gj.pains || []).map(x => `${x.id} ${x.verdict}`).join(', ')}`);
  ok('improve shoot-mockups: tokens.css is written into each mockup, and the audit is left as it was', ['home', 'chat', 'library'].every(n => readText(join(good.dir, 'mockups', `${n}.html`)).includes('--motion-base: 220ms')) && listing(good.audit) === before);
  const bj = readJson(join(bad.dir, 'self-check.json')), planted = (bj.leads || []).filter(l => l.kind === 'no-submit');
  ok('improve shoot-mockups: a field with no submit in one mockup is a lead on that screen, and its pain is still measured',
    b.status === 0 && planted.length === 1 && planted[0].screens.join() === 'Chat' && planted[0].known === 'U01' && verdict(bj, 'P01') === 'Still measured' && /no-submit/.test(readText(join(bad.dir, 'self-check.md'))), `${(bj.leads || []).map(l => `${l.id} ${l.kind} on ${l.screens}`).join(', ')}; P01 ${verdict(bj, 'P01')}`);
  ok('improve shoot-mockups: each named state is shot too, and one that looks like the main state is said',
    pngs(join(bad.dir, 'mockups', 'shots')).filter(n => /home-empty-(1280|390)/.test(n)).length === 2 && (bj.same_as_main || []).length === 2 && bj.same_as_main.every(x => /^Library, error/.test(x)), (bj.same_as_main || []).join('; '));
  // A lead that stays needs a reason, and the reason is kept.
  const vague = run('shoot-mockups.mjs', [bad.dir, '--explain', `${planted[0]?.id}: fine`]);
  const why = await runAsync('shoot-mockups.mjs', [bad.dir, '--explain', `${planted[0]?.id}: Enter sends here, as the hint says`]);
  const kept = readJson(join(bad.dir, 'self-check.json')).leads?.find(l => l.kind === 'no-submit');
  ok('improve shoot-mockups: --explain keeps a reason for a lead that stays, and refuses one with no reason', vague.status === 2 && why.status === 0 && kept?.explained === 'Enter sends here, as the hint says', kept?.explained || why.stderr.trim());
  return good;
}

// ---- 4. pairs.mjs ------------------------------------------------------------------------------
// The mockup screenshots are drawn here, so this does not wait for shoot-mockups.mjs.
export async function pairTests(ok) {
  const p = improved(), shots = join(p.dir, 'mockups', 'shots'), before = listing(p.audit);
  const early = run('pairs.mjs', [p.dir]);
  mkdirSync(shots);
  for (const n of ['home', 'chat', 'library']) { writeFileSync(join(shots, `${n}-1280.png`), png(1280, 900, 240)); writeFileSync(join(shots, `${n}-390.png`), png(390, 844, 240)); }
  const r = await runAsync('pairs.mjs', [p.dir]);
  const made = pngs(join(p.dir, 'before-after'));
  ok('improve pairs: 3 screens at 1280 and 390 give 6 before and after images, from the audit and the mockups',
    r.status === 0 && made.join() === 'chat-1280.png,chat-390.png,home-1280.png,home-390.png,library-1280.png,library-390.png' && made.every(n => pngWidth(join(p.dir, 'before-after', n)) === 1600) && pngs(join(p.dir, 'before-after', 'parts')).length === 12 && listing(p.audit) === before, `exit ${r.status}, ${made.length} images ${r.stderr.trim().slice(0, 160)}`);
  ok('improve pairs: with no mockup screenshots yet it stops and names them', early.status === 2 && /home-1280\.png.*Run shoot-mockups\.mjs first/.test(early.stderr), early.stderr.trim().slice(0, 100));
  return p;
}

// ---- 5. check-improve.mjs ----------------------------------------------------------------------
// Files only, no browser: the self-test, and the motion rule on a fixture mockup from the command line.
export function gateTests(ok) {
  const self = run('check-improve.mjs', ['--self-test']);
  ok('improve gate: the self-test passes, one failing case per rule and a passing folder', self.status === 0 && /PASS  one failing case per rule/.test(self.stdout) && /PASS  a complete improve folder passes/.test(self.stdout), self.stdout.trim().split('\n').slice(0, 3).join(' / ').slice(0, 300));
  const withShots = change => { const p = improved(change), shots = join(p.dir, 'mockups', 'shots'); mkdirSync(shots); for (const n of ['home', 'chat', 'library']) for (const w of [1280, 390]) writeFileSync(join(shots, `${n}-${w}.png`), png(w, 40)); return run('check-improve.mjs', [p.dir, '--step', '5']); };
  const plant = css => (f, t) => (f === 'mockups/home.html' ? t.replace('</head>', `<style>.planted { transition: ${css}; }</style></head>`) : t);
  const clean = withShots(), linear = withShots(plant('opacity var(--motion-base) linear')), slow = withShots(plant('opacity 900ms var(--ease)'));
  ok('improve gate: the fixture mockups pass up to step 5', clean.status === 0 && /steps 1 to 5 meet the gate/.test(clean.stdout), clean.stdout.trim().slice(0, 300) + clean.stderr);
  // The templates as they ship: nobody can pass with one left unfilled, and each has every section the gate reads.
  const T = { 'pain-points.md': 'pain-points.md', 'ux-plan.md': 'ux-plan.md', 'look-hunt.md': 'look-hunt.md', 'directions.md': 'directions.md', 'design-system.md': 'design-system.md', 'mockups/notes.md': 'mockup-notes.md', 'decisions.json': 'decisions.json' };
  const raw = improved((f, t) => (T[f] ? readText(join(I, '..', 'templates', T[f])) : t)), empty = run('check-improve.mjs', [raw.dir]).stdout;
  ok('improve gate: the templates hold every section the gate reads, and an unfilled one fails', Object.keys(T).filter(f => f.endsWith('.md')).every(f => empty.includes(`${f}: placeholders`)) && /no direction chosen/.test(empty) && /no choice for the theme/.test(empty) && !/the section "## .*" is missing|needs its map|direction\(s\), and it needs 3|not valid JSON/.test(empty), empty.trim().split('\n')[0]);
  ok('improve gate: a linear transition in a mockup fails the motion rule, and nothing else', linear.status === 1 && /^FAIL: 1 problem/.test(linear.stdout) && /home\.html, motion .*"linear"/.test(linear.stdout), linear.stdout.trim().split('\n').pop().slice(0, 160));
  ok('improve gate: a 900ms duration in a mockup fails the motion rule, and nothing else', slow.status === 1 && /^FAIL: 1 problem/.test(slow.stdout) && /home\.html, motion .*900ms/.test(slow.stdout), slow.stdout.trim().split('\n').pop().slice(0, 160));
}

// CSS a mockup may well hold, each with whether its motion is wrong. The hard ones: nested rules, a data:
// image with brackets in it, and a token that is 0 in the reduced-motion block (which must not hide it).
export function motionTests(ok) {
  const md = readText(join(I, '..', 'references', 'motion-system.md')), tokens = motionTokens(md), sampleCss = md.match(/```css\n([\s\S]*?)```/)[1], root_ = sampleCss.match(/:root \{[\s\S]*?\n\}/)[0];
  const rm = '@media (prefers-reduced-motion: reduce) { * { transition: none; } }';
  const cases = [
    ['a rule with a nested rule', '.b { transition: opacity 900ms var(--ease); &:hover { opacity: .5; } }', true],
    ['after a nested rule', '.b { &:hover { opacity: .5; } transition: opacity 220ms linear; }', true],
    ['inside @media', '@media (min-width: 700px) { .b { transition: opacity 500ms var(--ease); } }', true],
    ['a token that is 0 with reduced motion', ':root { --mine: 900ms; } a { transition: opacity var(--mine) var(--ease); } @media (prefers-reduced-motion: reduce) { :root { --mine: 0ms; } }', true],
    ['a system token given another value', ':root { --motion-base: 900ms; } a { transition: opacity var(--motion-base) var(--ease); }', true],
    ['no curve in the long form', 'a { transition-property: opacity; transition-duration: 150ms; }', true],
    ['next to a data: image', 'a { background: url("data:image/svg+xml;utf8,<svg>{}</svg>"); transition: opacity 900ms var(--ease); }', true],
    ['a linear loop that ends', 'a { animation: spin 1400ms linear; }', true],
    ['an endless linear loop', 'a { animation: spin 1400ms linear infinite; }', false],
    ['reduced motion that sets a system token to 0', 'a { transition: opacity var(--motion-base) var(--ease); } @media (prefers-reduced-motion: reduce) { :root { --motion-base: 0ms; } }', false],
    ['motion switched off with .01ms', '@media (prefers-reduced-motion: reduce) { * { animation-duration: .01ms !important; transition-duration: .01ms !important; } }', false],
    ['a stagger worked out from its token', '.b { animation: rise var(--motion-base) var(--ease) calc(var(--i) * var(--motion-stagger)) both; }', false],
    ['only another duration for an open menu', '.menu.open { transition-duration: var(--motion-base); }', false],
  ];
  const wrong = cases.filter(([, css, bad]) => (checkMotion(`<style>${root_} ${css} ${rm}</style>`, tokens).length > 0) !== bad).map(([name]) => name);
  const script = checkMotion("<script>a.animate(k, { duration: 900, easing: 'linear' }); b.style.transition = 'opacity 500ms ease';</script>", tokens);
  ok('improve motion: wrong motion is found in nested rules, media blocks, tokens and scripts, and right motion passes', wrong.length === 0 && ['900ms', '500ms', '"linear"', '"ease"', 'prefers-reduced-motion'].every(x => script.some(e => e.includes(x))), wrong.join(', ') || `${cases.length} cases and a script`);
  ok('improve motion: the sample CSS in motion-system.md follows its own table', tokens.curves.size === 2 && tokens.durations.size === 3 && checkMotion(`<style>${sampleCss}</style>`, tokens).length === 0, checkMotion(`<style>${sampleCss}</style>`, tokens).join(' | '));
}

// The whole way through: the folder shoot-mockups.mjs worked on gets its pairs and style tiles, then the full gate.
export async function wholeTests(ok, good) {
  const [pairs, tiles] = await Promise.all([runAsync('pairs.mjs', [good.dir]), runAsync('shoot-mockups.mjs', [good.dir, '--tiles'])]);
  const g = run('check-improve.mjs', [good.dir]);
  ok('improve: a folder made by the scripts themselves, start to end, passes the full gate', pairs.status === 0 && tiles.status === 0 && pngs(join(good.dir, 'directions')).join() === 'a-1280.png,a-390.png,b-1280.png,b-390.png,c-1280.png,c-390.png' && pngs(join(good.dir, 'directions')).every(n => pngWidth(join(good.dir, 'directions', n)) === Number(n.match(/(\d+)\.png/)[1])) && g.status === 0, (g.stdout + g.stderr + pairs.stderr + tiles.stderr).trim().slice(0, 400));
}

export async function run12(ok, { hasPw } = {}) {
  setupTests(ok);
  pickTests(ok);
  gateTests(ok);
  motionTests(ok);
  if (!hasPw) return;
  await Promise.all([shootTests(ok).then(good => wholeTests(ok, good)), pairTests(ok)]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let hasPw = false;
  try { createRequire(join(root, 'package.json'))('playwright'); hasPw = true; } catch {}
  let bad = 0, n = 0;
  await run12((name, pass, note = '') => { n++; if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`); }, { hasPw });
  console.log(`\n${n - bad} of ${n} checks pass`);
  process.exit(bad ? 1 : 0);
}

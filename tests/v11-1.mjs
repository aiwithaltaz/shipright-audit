#!/usr/bin/env node
// The 0.11.1 fix release (BRIEF-0.11.1.md). tests/run.mjs runs these through run111(ok, { hasPw }).
// Run them alone: node tests/v11-1.mjs
//   1. The crawl never presses a button on a live site, and locally never a risky one.
//   2. No "$1" in skill or command text: Claude Code reads it as an argument.
//   3. Re-check pairs for screens reached only by using the app (a walk).
//   4. Every hold says who set it, and the gate asks for "yes with limits" only for the owner's.
//   5. Picking an option that reveals a field is checked, and nothing is typed into a passcode.
import { readFileSync, readdirSync, existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { samplePainMap, check } from '../skills/shipright-audit/scripts/check-stage.mjs';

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
export async function crawlTests(ok) {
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

// ---- 2. No "$1" in skill or command text ----------------------------------------------------------
// Claude Code fills "$ARGUMENTS", "$ARGUMENTS[n]" and "$n" in a skill or a command with the arguments, so
// "under $1" read "under --recheck". A backslash before the "$" keeps it as text. Only the files
// Claude Code fills count: SKILL.md and commands/*.md (references, templates and AGENTS.md are read as
// they are). The one line meant to take the arguments is a command's "audit this app: $ARGUMENTS" (or "improve this app: ").
const FILLED = () => [...['shipright-audit', 'shipright-improve', 'shipright-build'].map(n => join(root, 'skills', n, 'SKILL.md')), ...readdirSync(join(root, 'commands')).filter(f => f.endsWith('.md')).map(f => join(root, 'commands', f))];
const ARG_LINE = /^Use the shipright-(?:audit skill to audit this app|improve skill to improve this app|build skill to build this design): \$ARGUMENTS$/;
export function bareDollars(text, file = '') {
  return text.split('\n').flatMap((line, i) => (ARG_LINE.test(line) && /commands/.test(file) ? [] : [...line.matchAll(/(?<!\\)\$(\d+|ARGUMENTS)/g)].map(m => `${file.slice(root.length + 1)}:${i + 1} ${m[0]}`)));
}
// What Claude Code 2.1 does with a skill's text and its arguments (the steps of its own function, in
// order): escaped "\$" kept, then "$ARGUMENTS[n]", "$n" and "$ARGUMENTS" filled.
export function fillArguments(text, args) {
  const words = args.split(/\s+/).filter(Boolean), keep = '\uFFFF';
  let out = text.replace(/(?<!\\)\\\$(?=\d|ARGUMENTS)/g, keep);
  out = out.replace(/\$ARGUMENTS\[(\d+)\]/g, (m, n) => words[+n] ?? '').replace(/\$(\d+)(?!\w)/g, (m, n) => words[+n] ?? '').replaceAll('$ARGUMENTS', args);
  return out.replaceAll(keep, '$');
}
export function dollarTests(ok) {
  const files = FILLED();
  const bare = files.flatMap(f => bareDollars(readFileSync(f, 'utf8'), f));
  ok('skill text: no bare "$" plus a digit or ARGUMENTS in SKILL.md or commands/*.md, outside the one argument line', bare.length === 0, bare.join(', ') || `${files.length} files`);
  ok('skill text: the check catches a bare "$1", and passes an escaped one and the argument line',
    bareDollars('spend under $1 or 10 credits', join(root, 'x.md')).length === 1 && bareDollars('spend under \\$1', join(root, 'x.md')).length === 0
    && bareDollars('Use the shipright-audit skill to audit this app: $ARGUMENTS', join(root, 'commands', 'audit.md')).length === 0);
  const skill = fillArguments(readFileSync(files[0], 'utf8'), 'https://app.example.com --recheck');
  const first = (skill.match(/One question while I start:[^\n]*/) || [''])[0];
  ok('skill text: run with arguments, the first message reads "under $1 or 10 credits" and "up to $5 or 50 credits"',
    first.includes('spending under $1 or 10 credits') && first.includes('yes, up to $5 or 50 credits') && !/--recheck|\\\$/.test(first), first.slice(first.indexOf('spending'), first.indexOf('spending') + 60));
  const command = fillArguments(readFileSync(join(root, 'commands', 'audit.md'), 'utf8'), 'https://app.example.com');
  ok('skill text: the command still passes its arguments', command.includes('audit this app: https://app.example.com'));
}

// ---- 3. Re-check pairs for screens reached only by using the app -----------------------------------
// The prompter appears only after pressing Start (the address stays the same). v1 shows its script in
// faint 11px text, v2 fixes it. The earlier pain cites the walk's step 1 at 1280.
const W1 = 'tests/fixtures/walk-recheck-app/v1/index.html', W2 = 'tests/fixtures/walk-recheck-app/v2/index.html';
const START = { task: 'Start the prompter', steps: [{ do: 'click', text: 'Start' }, { do: 'expect', text: 'Good evening' }] };
const DRAFT = { task: 'Start after a draft', steps: [{ do: 'click', text: 'Save draft' }, { do: 'click', text: 'Start' }] };
const slugOf = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-');
function walkPainMap(rows) {
  return samplePainMap().replace(/(## Pains\n\|[^\n]*\n\|[^\n]*\n)[\s\S]*?(\n\n## Missing)/, `$1${rows.join('\n')}$2`);
}
async function walkInto(dir, page, plan) {
  const file = join(dir, 'walks', `${slugOf(plan.task)}.json`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(plan));
  return runNode([S + 'walk.mjs', page, file, '--audit', dir]);
}
export async function recheckTests(ok) {
  const base = tmp('v111-recheck');
  const old = join(base, 'then', '2026-11-30-read-aloud');
  mkdirSync(old, { recursive: true });
  await runNode([S + 'crawl.mjs', W1, '--audit', old, '--no-emulate']);
  await walkInto(old, W1, START);
  await walkInto(old, W1, DRAFT);
  const oldWalk = readJson(join(old, 'walks', slugOf(START.task), 'walk.json'));
  ok('recheck fixture: the earlier walk reaches the prompter at step 1 and keeps its plan in walk.json',
    oldWalk.widths?.['1280']?.steps?.[1]?.h1 === 'Prompter' && Array.isArray(oldWalk.plan) && oldWalk.plan.length === 2, oldWalk.widths?.['1280']?.steps?.map(x => x.h1).join(' / ') || 'no walk');
  writeFileSync(join(old, 'pain-map.md'), walkPainMap([
    `| P01 | The prompter script is faint 11px text, hard to read from a distance | Prompter, walks/${slugOf(START.task)}/1280-01.png | Everyone | Visual craft | 2 | layout | Found |`,
    `| P02 | After a draft, the prompter keeps the faint script | Prompter, walks/${slugOf(DRAFT.task)}/1280-02.png | Everyone | Visual craft | 3 | layout | Found |`]));

  const pairOf = (json, id) => (json.pains || []).find(p => p.id === id) || { shots: [] };
  const same = (a, b) => existsSync(a) && existsSync(b) && readFileSync(a).equals(readFileSync(b));
  // (a) This audit walked the same task: its step is the "after", at both widths.
  {
    const now = join(base, 'now-a', '2026-12-05-read-aloud');
    mkdirSync(now, { recursive: true });
    await runNode([S + 'crawl.mjs', W2, '--audit', now, '--no-emulate']);
    await walkInto(now, W2, START);
    const r = await runNode([S + 'recheck.mjs', W2, '--audit', now, '--recheck', old]);
    const p1 = pairOf(readJson(join(now, 'recheck.json')), 'P01');
    const main = p1.shots.find(x => x.width === 1280) || {};
    ok('recheck: a screen reached only by pressing Start gets its "after" from this audit\'s walk, at 1280 and 390',
      p1.shots.length === 2 && p1.shots.every(x => x.after && /this audit's walk "Start the prompter"/.test(x.after_how)) && same(join(now, main.after || 'x'), join(now, 'walks', slugOf(START.task), '1280-01.png')) && existsSync(join(now, p1.image || 'x')),
      r.code ? `exit ${r.code}: ${r.err.trim().split('\n').pop()}` : p1.shots.map(x => `${x.width}: ${x.after ? x.after_how : x.after_how}`).join(' · '));
  }
  // (b) This audit has no walk: the earlier walk's read-only steps are walked again to reach it. P02's
  // walk presses "Save draft" first, which is not read-only: "after: not reached", with the reason.
  {
    const now = join(base, 'now-b', '2026-12-05-read-aloud');
    mkdirSync(now, { recursive: true });
    await runNode([S + 'crawl.mjs', W2, '--audit', now, '--no-emulate']);
    await runNode([S + 'visual.mjs', W2, '--audit', now]);
    const r = await runNode([S + 'recheck.mjs', W2, '--audit', now, '--recheck', old]);
    const json = readJson(join(now, 'recheck.json'));
    const p1 = pairOf(json, 'P01'), p2 = pairOf(json, 'P02');
    const again = readJson(join(now, 'before-after', 'walks', slugOf(START.task), 'walk.json'));
    ok('recheck: with no walk this time, the earlier walk\'s read-only steps are walked again and fill the pair',
      p1.shots.length === 2 && p1.shots.every(x => x.after && /walked again/.test(x.after_how)) && again.widths?.['1280']?.steps?.[1]?.h1 === 'Prompter',
      r.code ? `exit ${r.code}: ${r.err.trim().split('\n').pop()}` : p1.shots.map(x => x.after_how).join(' · '));
    const md = readText(join(now, 'recheck.md'));
    ok('recheck: a walk screen that needs a step that is not read-only says "after: not reached" and why, never a blank',
      p2.shots.length >= 1 && p2.shots.every(x => !x.after && /^after: not reached \(reaching it needs step 1 \(click "Save draft"\), which is not read-only/.test(x.after_how)) && p2.verdict === 'Decide' && /P02:[^\n]*after: not reached/.test(md) && existsSync(join(now, p2.image || 'x')) && !existsSync(join(now, 'before-after', 'walks', slugOf(DRAFT.task), 'walk.json')),
      p2.shots.map(x => x.after_how).join(' · ') || 'no shots');
  }
}

// ---- 4. Who set a hold ---------------------------------------------------------------------------
// The owner said a plain yes. The audit held "Save draft" itself, under its own rule. The walk holds the
// step and names the rule, the gate passes with "Used as a user: yes", and a header that says "yes with
// limits" is refused, because the owner set none.
export async function holdTests(ok) {
  const { useLimits, heldBy, holdText } = await import('../skills/shipright-audit/scripts/browser.mjs');
  const dir = tmp('v111-holds');
  const RULE = 'nothing is saved in the owner\'s app without its own yes';
  writeFileSync(join(dir, 'use-limits.json'), JSON.stringify({ answer: 'yes', owner_words: 'Yes, go ahead.', held: [{ action: 'save a draft', match: ['draft'], held_by: 'audit', rule: RULE }, { action: 'generate a video' }] }));
  const lim = useLimits(['--audit', dir]);
  const a = heldBy(lim, 'Save draft'), o = heldBy(lim, 'Generate video');
  ok('holds: use-limits.json says who set each hold, and the text says so', a?.by === 'audit' && o?.by === 'owner' && holdText(a) === `held by the audit's safety rules: ${RULE}` && holdText(o) === 'held by the owner\'s limit ("generate a video")',
    `${a ? holdText(a) : 'none'} · ${o ? holdText(o) : 'none'}`);

  const gate = tmp('v111-gate');
  writeFileSync(join(gate, 'use-limits.json'), JSON.stringify({ answer: 'yes', owner_words: 'Yes, go ahead.', held: [{ action: 'save a draft', match: ['draft'], held_by: 'audit', rule: RULE }] }));
  const plan = join(gate, 'walks', 'draft.json');
  mkdirSync(dirname(plan), { recursive: true });
  writeFileSync(plan, JSON.stringify({ task: 'Start and draft', steps: [{ do: 'click', text: 'Start', owner_said_yes: true }, { do: 'click', text: 'Stop', owner_said_yes: true }, { do: 'click', text: 'Save draft', owner_said_yes: true }] }));
  await runNode([S + 'walk.mjs', W1, plan, '--audit', gate]);
  const wj = readJson(join(gate, 'walks', 'start-and-draft', 'walk.json'));
  const step = (wj.widths?.['1280']?.steps || []).find(x => x.n === 3) || {};
  const wmd = readText(join(gate, 'walks', 'start-and-draft', 'walk.md'));
  ok('holds: a walk step the audit held records held_by "audit", and walk.md names the safety rule',
    step.held === true && step.held_by === 'audit' && step.held_rule === RULE && wmd.includes(`held by the audit's safety rules: ${RULE}`) && !/owner ruled|owner's limit/.test(wmd),
    `${step.held_by || 'no held_by'}: ${step.error || 'not held'}`);
  mkdirSync(join(gate, 'screens'));
  for (const f of ['screens/home-1280.png', 'screens/book-1280.png', 'screens/home-390.png']) writeFileSync(join(gate, f), '');
  const n = (wj.used_actions || []).length;
  const map = samplePainMap().replace('Used as a user: no', `Used as a user: yes (${n} actions)`)
    .replace('- Nothing: no test data was created', '| Where | What I created or changed | Removed? |\n|---|---|---|\n| The app | Pressed Start, then Stop (the prompter opened and closed) | yes, nothing was kept |')
    .replace('- Screen reader behavior', `- Screen reader behavior\n- Save draft: held by the audit's safety rules: ${RULE}`);
  const errs = check(map, gate);
  const limited = check(map.replace(`yes (${n} actions)`, `yes with limits: "Yes, go ahead." (${n} actions)`), gate);
  ok('holds: with a plain yes and one audit-held action the gate passes with "Used as a user: yes", and refuses "yes with limits"',
    n === 2 && errs.length === 0 && limited.some(e => e.includes("are the audit's own")), errs.join(' / ').slice(0, 200) || `${n} actions, yes with limits: ${limited.length} error(s)`);
}

// ---- 5. Reveal fields, never type secrets ----------------------------------------------------------
// The Pro passcode field shows only after picking "Pro". With the owner's yes, components.mjs picks Pro,
// checks the field (no-submit), records the Free / Pro mode, and puts Free back. Typed: nothing when the
// owner's limit holds the passcode, one fake value when the limit only says "not more than once".
async function serveReveal() {
  const hits = [];
  const server = createServer((req, res) => {
    if (req.url.startsWith('/api/')) { hits.push(decodeURIComponent(req.url.slice(5))); res.writeHead(204); return res.end(); }
    if (req.url.split('?')[0] !== '/') { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(readFileSync(join(root, 'tests/fixtures/reveal-app/index.html')));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/`, hits, stop: () => server.close() };
}
export async function revealTests(ok) {
  const run = async (extra, limits) => {
    const app = await serveReveal(), o = tmp('v111-reveal');
    if (limits) writeFileSync(join(o, 'limits.json'), JSON.stringify(limits));
    const r = await runNode([S + 'components.mjs', app.url, '--widths', '1280', ...extra, ...(limits ? ['--limits', join(o, 'limits.json')] : []), '--out', join(o, 'components')]);
    app.stop();
    const json = readJson(join(o, 'components', 'components.json'), { leads: [], modes: [], use: { reveals: [], not_typed: [] } });
    return { r, hits: app.hits, json, md: readText(join(o, 'components', 'components.md')) };
  };
  const held = await run(['--use'], { answer: 'yes with limits', owner_words: "Yes, but don't type the passcode.", held: [{ action: 'type the passcode', match: ['passcode'] }] });
  const pro = (held.json.use.reveals || []).find(x => x.option === 'Pro') || {};
  const lead = (held.json.leads || []).find(l => l.kind === 'no-submit' && /Pro passcode/.test(l.what));
  const mode = (held.json.modes || []).find(m => m.mode === 'Free / Pro');
  const typedHits = held.hits.filter(h => /^typed=|^enter/.test(h));
  ok('reveal: with the owner\'s yes, picking "Pro" shows the passcode field, gives its no-submit lead and a Free / Pro mode, and puts "Free" back',
    pro.revealed?.includes('Pro passcode') && pro.put_back === true && !!lead && pro.leads?.includes(lead.id) && !!mode && held.hits.join(',') === 'voice=pro,voice=free' && held.json.use.options_picked === 1 && /## Options that reveal more/.test(held.md),
    held.r.code ? `exit ${held.r.code}: ${held.r.err.trim().split('\n').pop()}` : `${JSON.stringify(pro).slice(0, 160)} · lead ${lead ? lead.id : 'none'} · mode ${mode ? mode.mode : 'none'} · hits ${held.hits.join(',')}`);
  const nt = (held.json.use.not_typed || []).find(x => x.field === 'Pro passcode') || {};
  ok('reveal: when the owner\'s limit says not to type the passcode, nothing is typed into it, and the hold is the owner\'s',
    typedHits.length === 0 && held.json.use.fields_typed === 0 && nt.held_by === 'owner' && /held by the owner's limit/.test(nt.why || ''), `typed hits ${typedHits.length}, ${nt.why || 'not listed'}`);
  const once = await run(['--use'], { answer: 'yes with limits', owner_words: "Yes, but don't enter the Pro passcode more than once.", held: [] });
  ok('reveal: "don\'t enter the passcode more than once" allows revealing the field and one fake try',
    once.json.use.fields_typed === 1 && (once.json.use.typed || [])[0]?.field === 'Pro passcode' && once.hits.filter(h => h === 'voice=pro').length === 1 && once.hits.at(-1) === 'voice=free',
    `typed ${once.json.use.fields_typed}, hits ${once.hits.join(',')}`);
  const off = await run([], null);
  ok('reveal: without --use no option is picked', off.hits.length === 0 && (off.json.use.reveals || []).length === 0 && !(off.json.leads || []).some(l => /Pro passcode/.test(l.what)), `hits ${off.hits.join(',') || 'none'}`);
}

export async function run111(ok, { hasPw } = {}) {
  dollarTests(ok);
  if (hasPw) await crawlTests(ok);
  if (hasPw) await recheckTests(ok);
  if (hasPw) await holdTests(ok);
  if (hasPw) await revealTests(ok);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const results = [];
  let hasPw = false;
  try { createRequire(join(root, 'package.json'))('playwright'); hasPw = true; } catch {}
  await run111((name, pass, note = '') => results.push({ name, pass, note }), { hasPw });
  for (const t of results) console.log(`${t.pass ? 'PASS' : 'FAIL'}  ${t.name}${t.note ? `  (${t.note})` : ''}`);
  const failed = results.filter(t => !t.pass).length;
  console.log(`\n${results.length - failed} of ${results.length} checks pass`);
  process.exit(failed ? 1 : 0);
}

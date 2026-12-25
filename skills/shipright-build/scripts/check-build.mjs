#!/usr/bin/env node
// Build's gate. Run it after each step and fix what it lists before going on.
// Usage: node <skill>/scripts/check-build.mjs <build folder> [--step 1 to 5] [--theme "<name>"]
//        node <skill>/scripts/check-build.mjs --self-test    prove the gate itself works
// Steps (each checks the ones before it too, no --step means all of them):
//   1 a safe start     the plan's own gate, the branch, unsaved work, the data source, the start written down,
//                      the before pictures. At every step: no open write to a live address, every yes with the
//                      owner's words, and nothing pushed, merged or deployed without one
//   2 build-plan.md    every "fix in code" theme is in it or skipped with the owner's words, and the owner said go
//   3 the themes       each with its commit, checks no worse than at the start, a result per pain, pictures at
//                      both widths, no open difference to the mockup, a yes for a quick mockup and for what needs
//                      one, safe migrations, the mockups' images in the app and no placeholder, and the owner's OK
//   4 the proof        the end checks, the re-check, no new Blocker or Major, the pairs, a clean diff
//   5 the hand-over    the going-live steps and the way back stand in build-plan.md
// --theme  check step 3 up to this theme, before it is shown: its own OK is not asked for yet.
// Exit 0 pass, 1 fail (fix and run again), 2 usage. It changes nothing.
import { check as checkImprove } from '../../shipright-improve/scripts/check-improve.mjs';
import { readAudit, readJson, readText, isFile, isDir, loose, readMd, slugOf, wordsOf, WIDTHS } from '../../shipright-improve/scripts/read-audit.mjs';
import { imagesIn, placeholdersIn, PICTURE } from '../../shipright-improve/scripts/images.mjs';
import { findSecrets } from '../../shipright-audit/scripts/surface.mjs';
import { checkMigrations, isMigration } from './migrations.mjs';
import { worse, liveLine } from './run.mjs';
import { readBuild, git, listOf, unsaved, stampOf, liveLog, themesOf, readPlan, readTheme, themeSlug, decisionsOf, whole, yes, same, KINDS, DATA } from './read-build.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const words = t => String(t || '').trim().split(/\s+/).filter(Boolean).length;
const MANIFEST = /(^|\/)(package\.json|requirements[^/]*\.txt|pyproject\.toml|Gemfile|composer\.json|go\.mod|Cargo\.toml|pubspec\.yaml)$/;
const AUTH = /(^|\/)(auth|middleware|permissions?|policies|policy|roles?|sessions?|sign-?in|log-?in|sign-?up)([./_-]|$)/i;
const TEST = /(^|\/)(tests?|__tests__|spec|e2e|cypress|\.storybook)\/|\.(test|spec|stories)\.\w+$|_test\.\w+$/i;

// What git says about the branch. The gate takes it as facts, so its self-test needs no repo.
export function factsOf({ dir, info }) {
  const app = info.app, g = (...a) => git(app, ...a).out, base = info.base, tip = `refs/heads/${info.branch}`;
  const commits = g('log', '--reverse', '--format=%H%x09%cI%x09%s', `${base}..${tip}`).split('\n').filter(Boolean).map(l => { const [hash, at, subject] = l.split('\t'); return { hash, at, subject, files: listOf(g('show', '--format=', '--name-only', '--relative', '-z', '-m', '--first-parent', hash)) }; });
  const names = listOf(g('diff', '--name-status', '--no-renames', '--relative', '-z', base, tip)), files = [];
  for (let i = 0; i + 1 < names.length; i += 2) files.push({ path: names[i + 1], status: { A: 'added', D: 'deleted' }[names[i]] || 'changed' });
  for (const f of files) {
    f.added = g('diff', '--unified=0', '--no-color', '--no-ext-diff', '--relative', base, tip, '--', f.path).split('\n').filter(l => /^\+(?!\+\+ )/.test(l)).map(l => l.slice(1));
    if (isMigration(f.path)) f.text = f.status === 'deleted' ? '' : g('show', `${tip}:./${f.path}`);
  }
  const deps = at => { const all = {}; for (const f of files.filter(x => /(^|\/)package\.json$/.test(x.path))) { try { const p = JSON.parse(git(app, 'show', `${at}:./${f.path}`).out); Object.assign(all, p.dependencies, p.devDependencies, p.optionalDependencies, p.peerDependencies); } catch {} } return Object.keys(all); };
  const was = deps(base), others = files.filter(f => MANIFEST.test(f.path) && !/package\.json$/.test(f.path)).flatMap(f => f.added.map(l => (l.match(/^\s*(?:gem\s+|require\s+)?["']?([A-Za-z][\w./@-]+)/) || [])[1]).filter(Boolean));
  return {
    improve: isFile(join(info.audit, 'pain-map.md')) && readJson(join(info.improve, 'improve.json')) ? checkImprove(info.improve, readJson(join(info.improve, 'improve.json'))) : ['the plan or its audit is gone.'],
    branch: g('branch', '--show-current'), commits, files, unsaved: unsaved(app), stamp: stampOf(app, base),
    packages: [...new Set([...deps(tip).filter(d => !was.includes(d)), ...others])],
    pushed: git(app, 'for-each-ref', '--format=%(refname)', 'refs/remotes').out.split('\n').some(r => r.endsWith(`/${info.branch}`)),
    merged: commits.length > 0 && [`refs/heads/${info.main}`, `refs/remotes/origin/${info.main}`].some(m => git(app, 'merge-base', '--is-ancestor', commits[0].hash, m).ok),
    rls: files.some(f => /(^|\/)supabase\//.test(f.path)) || isDir(join(app, 'supabase')) || /@supabase\//.test(readText(join(app, 'package.json'))),
    exists: f => isFile(join(app, f)), names: listOf(g('ls-tree', '-r', '--name-only', '-z', tip)),
  };
}

// Every problem in the build folder up to a step, in plain words.
export function check(dir, info, step, facts, only = null) {
  const errors = [], say = m => errors.push(m);
  const decided = decisionsOf(dir), ok = (kind, about) => yes(decided, kind, about);
  const checks = readJson(join(dir, 'checks.json'), { runs: [], started: [] }), start = checks.runs.find(r => r.name === 'start');

  // ---- 1. A safe start ----
  if (facts.improve.length) say(`the plan does not pass its own gate any more: ${facts.improve[0]} Finish it with improve first.`);
  if (info.branch === info.main || facts.branch === info.main) say(`the app is on its main branch, ${info.main}. Build only on ${info.branch === info.main ? 'a new branch' : info.branch}.`);
  else if (facts.branch !== info.branch) say(`the app is on ${facts.branch || 'no branch'}, and the build is on ${info.branch}. Switch to it.`);
  if (!Array.isArray(info.unsaved_at_start)) say('build.json does not say whether the owner had unsaved work at the start. Run setup.mjs.');
  else if (info.unsaved_at_start.length) {
    if (!decided?.some(d => d.kind === 'unsaved work' && whole(d))) say(`the owner had unsaved work at the start (${info.unsaved_at_start.slice(0, 4).join(', ')}), and decisions.json has no word from them about it. Tell them.`);
    const taken = facts.files.filter(f => info.unsaved_at_start.includes(f.path)).map(f => f.path);
    if (taken.length) say(`a commit holds the owner's own unsaved work: ${taken.join(', ')}. Tell them, and take it out of the commit together.`);
  }
  if (!info.data || !DATA.includes(info.data.kind) || words(info.data.is) < 2) say(/^live$/i.test(info.data?.kind) ? 'the data source is the live one. Never build on real data: use a local or test database, or a stand-in.' : 'the data source is not named. Run setup.mjs with --data and --is (references/safe-data.md).');
  else if (info.data.kind === 'test' && !ok('test data')) say('the data is a test project on another computer, and there is no yes from the owner that it is not the live one.');
  if (!start) say('the start was not written down: run run.mjs with --check start before any change.');
  const live = liveLog(dir);
  if (live.open_writes.length) say(`${live.open_writes.length} write(s) to a live address were tried and refused: ${[...new Set(live.open_writes.map(w => `${w.method} ${w.address}${w.path}`))].slice(0, 3).join(', ')}. Find what sends them, point it at the sample data, then run run.mjs with --solved.`);
  if (!decided) say('decisions.json is missing, or it is not valid JSON. It holds every yes of the owner.');
  for (const d of decided || []) {
    const name = `decisions.json, ${d.kind || 'no kind'}${d.about ? `, "${String(d.about).slice(0, 50)}"` : ''}`;
    if (!KINDS.includes(d.kind)) say(`${name}: the kind is one of ${KINDS.join(', ')}.`);
    else if (!whole(d)) say(`${name}: it needs what was asked, the owner's own words and the time. Silence is never a yes.`);
  }
  for (const [what, did, kind] of [['pushed', facts.pushed, 'push'], ['merged', facts.merged, 'merge'], ['deployed', false, 'deploy']]) if ((did || (info.went_live || []).includes(kind)) && !ok(kind)) say(`the branch was ${what}, and decisions.json has no yes from the owner for it. Tell them at once.`);
  const screens = info.screens.filter(s => s.designed), noBefore = screens.flatMap(s => WIDTHS.map(w => `before/${s.slug}-${w}.png`)).filter(f => !isFile(join(dir, f)));
  if (noBefore.length) say(`no before picture: ${noBefore.join(', ')}. Run match.mjs with --before, before any change.`);
  if (step < 2) return errors;

  // ---- 2. The plan and the first yes ----
  const planned = readText(join(dir, 'build-plan.md')), plan = readPlan(dir), all = themesOf(info.improve), toBuild = all.filter(t => t.choice === 'fix in code');
  if (!planned.trim()) { say('build-plan.md is missing. Step 2 writes it.'); return errors; }
  if (/<[a-z][^<>]*>/i.test(planned.replace(/`[^`]*`/g, ''))) say('build-plan.md: placeholders like <theme> are still in the file. Replace every one.');
  for (const [part, label] of [['needs', 'Needs your yes'], ['no_mockup', 'No mockup yet']]) if (!plan[part]) say(`build-plan.md: the section "## ${label}" is missing. Nothing there: write "None".`);
  const rows = plan.themes || [], skipped = t => ok('skip', t.name);
  for (const t of toBuild) if (!skipped(t) && !rows.some(r => same(r.name, t.name))) say(`build-plan.md: the theme "${t.name}" is "fix in code", and it is neither in the plan nor skipped with the owner's words.`);
  for (const r of rows) {
    const t = all.find(x => same(x.name, r.name));
    if (t && t.choice !== 'fix in code') say(`build-plan.md: "${r.name}" waits for a mockup from improve, so it is not built now.`);
    else if (!t && !/^foundations?\b/i.test(r.name)) say(`build-plan.md: "${r.name}" is no theme of the plan. Use the theme's own name, or "Foundations" for what they share.`);
    if (/^foundations?\b/i.test(r.name) && r !== rows[0]) say('build-plan.md: Foundations stands first, because the themes build on it.');
    if (!r.screens.length || words(r.see) < 3 || !/small|medium|large/i.test(r.size)) say(`build-plan.md, "${r.name}": say what the owner will see, which screens, and small, medium or large.`);
  }
  const first = ok('plan');
  if (!first) say('decisions.json: the owner has not said yes to the plan (kind "plan"). Ask "Shall I start?" and wait.');
  else if (facts.commits.length && Date.parse(first.at) > Date.parse(facts.commits[0].at)) say('the first commit is older than the owner\'s yes to the plan. Tell them.');
  if (step < 3) return errors;

  // ---- 3. The themes, in order ----
  const order = rows.filter(r => !ok('skip', r.name)), end = only ? order.findIndex(r => same(r.name, only)) : order.length - 1;
  if (only && end < 0) { say(`"${only}" is not in build-plan.md.`); return errors; }
  const themes = order.slice(0, end + 1), access = [], usedCommits = new Map(), purpose = new Set(), seenScreens = new Map();
  if (info.data?.kind !== 'none' && !checks.started.length) say('the app was never started with run.mjs, so the live block was not on. Start it that way, and try the themes again.');
  const left = facts.unsaved.filter(f => !(info.unsaved_at_start || []).includes(f));
  if (left.length) say(`not in a commit yet: ${left.slice(0, 5).join(', ')}. One commit per theme.`);
  for (const r of themes) {
    const t = all.find(x => same(x.name, r.name)), at = `themes/${themeSlug(r.name)}.md`, note = readTheme(dir, r.name);
    if (!note.found) { say(`"${r.name}" is neither built nor skipped: ${at} is missing.`); continue; }
    if (/<[a-z][^<>]*>/i.test(note.text.replace(/`[^`]*`/g, ''))) say(`${at}: placeholders like <screen> are still in the file.`);
    access.push(...note.access); note.on_purpose.filter(p => words(p.why) >= 3).forEach(p => purpose.add(p.file));
    const commit = note.commit && facts.commits.find(c => c.hash.startsWith(note.commit));
    if (!commit) say(`${at}: ${note.commit ? `the commit ${note.commit} is not on the branch` : 'no commit'}. Each theme has its own.`);
    else if (usedCommits.has(commit.hash)) say(`${at}: its commit is the one of "${usedCommits.get(commit.hash)}". One commit per theme.`);
    else usedCommits.set(commit.hash, r.name);
    const run = checks.runs.find(c => same(c.name, r.name));
    if (!run) say(`"${r.name}": build, lint and tests were not run after it. Run run.mjs with --check "${r.name}".`);
    else for (const w of start ? worse(start, run) : []) say(`"${r.name}": worse than at the start: ${w}.`);
    for (const id of (t?.ids || []).filter(i => i.startsWith('P'))) {
      const p = note.pains.find(x => x.id === id);
      if (!p || !/^(fixed|partly fixed|still there)\b/i.test(p.result)) say(`${at}: no result for ${id}. Try it in the real page, and write Fixed, Partly fixed or Still there.`);
      else if (words(p.seen) < 4) say(`${at}, ${id}: say what you did and saw in the page. Written code is not a fixed pain.`);
    }
    for (const m of note.moved) if (!wordsOf(m.now)) say(`${at}, Moved items, "${m.item.slice(0, 50)}": say where it stands now.`);
    for (const x of note.rules) if (words(x.test) < 1 || /^(none|no|todo)\b/i.test(x.test)) say(`${at}, Rules that changed, "${x.rule.slice(0, 50)}": no test for it.`);

    for (const name of [...new Map([...r.screens, ...note.screens].map(s => [loose(s), s])).values()]) {
      const s = info.screens.find(x => same(x.name, name)), slug = s?.slug || slugOf(name), reason = note.no_mockup_needed[loose(name)], match = readJson(join(dir, 'match', `${slug}.json`));
      if (!s?.designed && !reason) {
        const drawn = isFile(join(dir, 'mockups', `${slug}.html`)) && WIDTHS.every(w => isFile(join(dir, 'mockups', 'shots', `${slug}-${w}.png`))), d = ok('mockup', name);
        if (!drawn) say(`"${r.name}", ${name}: improve did not draw this screen, and there is no quick mockup of it at both widths. Make one (match.mjs --mockup) and show it first, or write "No mockup needed: ${name}: words, a rule or a color role only".`);
        else if (!d) say(`"${r.name}", ${name}: the quick mockup has no yes from the owner in decisions.json (kind "mockup").`);
        else if (commit && Date.parse(d.at) > Date.parse(commit.at)) say(`"${r.name}", ${name}: it was built before the owner said yes to its quick mockup. Tell them.`);
      } else if (reason && !/\b(words?|texts?|copy|rules?|colou?rs?|labels?)\b/i.test(reason)) say(`${at}: "No mockup needed" is for a change of words, a rule or a color role only. ${name} says "${reason.slice(0, 60)}".`);
      const pictures = WIDTHS.map(w => `match/${slug}-${w}.png`).filter(f => !isFile(join(dir, f)));
      if (pictures.length) say(`"${r.name}", ${name}: no picture at ${pictures.map(f => f.match(/-(\d+)\.png$/)[1]).join(' and ')}. Run match.mjs${reason ? ' with --picture' : ''}.`);
      if (match && !seenScreens.has(slug)) { seenScreens.set(slug, { name, match }); for (const d of match.differences.filter(x => !x.explained)) say(`match/${slug}.json, ${d.id}: ${d.said}. Fix it, or give the reason with --explain.`); }
      else if (!match && !pictures.length) say(`"${r.name}", ${name}: it was not compared with its mockup. Run match.mjs.`);
    }
    const last = only && r === themes[themes.length - 1];
    if (!last && !ok('theme', r.name) && !ok('all')) say(`"${r.name}": no OK from the owner in decisions.json (kind "theme", or "all" when they said to do them all). Show it and wait.`);
  }

  // What needs a yes: what the plan lists, and what the commits show.
  const when = test => facts.commits.find(c => c.files.some(test))?.at, need = (re, before) => (decided || []).find(d => d.kind === 'needs yes' && ok('needs yes', d.about) && re.test(d.about) && (!before || Date.parse(d.at) <= Date.parse(before)));
  for (const n of plan.needs || []) if (themes.some(t => same(t.name, n.theme)) && !decided?.some(d => d.kind === 'needs yes' && same(d.about, n.what) && whole(d))) say(`build-plan.md, Needs your yes, "${n.what.slice(0, 60)}": its theme is built, and the owner's answer is not in decisions.json (kind "needs yes").`);
  for (const p of facts.packages) if (!need(new RegExp(`(^|[^\\w-])${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\w-])`, 'i'), when(f => MANIFEST.test(f)))) say(`the package ${p} was added, and the owner did not say yes to it before. Ask, or take it out.`);
  const migrations = facts.files.filter(f => isMigration(f.path));
  if (migrations.length && !need(/database|table|column|migration/i, when(isMigration))) say(`the commits hold a database change (${migrations.map(f => f.path).slice(0, 3).join(', ')}), and the owner did not say yes to it before.`);
  const gates = facts.files.filter(f => AUTH.test(f.path) && !TEST.test(f.path) && !isMigration(f.path) && !purpose.has(f.path));
  if (gates.length && !need(/sign|log ?in|permission|access|role/i, when(f => gates.some(x => x.path === f)))) say(`sign-in or permission files changed (${gates.map(f => f.path).slice(0, 3).join(', ')}), and the owner did not say yes to it before. When only the look changed, write the file under "Kept on purpose" in the theme's notes, with that reason.`);
  errors.push(...checkMigrations(facts.files, { access, exists: facts.exists, rls: facts.rls }));
  if (facts.files.some(f => /schema\.prisma$/.test(f.path)) && !migrations.length) say('schema.prisma changed, and there is no migration file for it.');

  // The images of the mockups are in the app, and no drawn placeholder is. An SVG may live on in a component.
  for (const f of facts.files.filter(x => x.status !== 'deleted' && !TEST.test(x.path))) {
    if (/data-image-placeholder/.test(f.added.join('\n'))) say(`${f.path}: a placeholder image is in the app. It never ships: put the real picture in its place, or leave it out with the owner's yes.`);
    else if (f.status === 'added' && PICTURE.test(f.path) && /^placeholder\b/i.test(f.path.split('/').pop()) && !purpose.has(f.path)) say(`${f.path}: a placeholder image is in the app. When the app needs it (a user with no photo), write the file under "Kept on purpose" in the theme's notes, with that reason.`);
  }
  const mocks = join(info.improve, 'mockups'), stem = f => loose(f.split('/').pop().replace(/\.\w+$/, '').replace(/@\dx$/, '')).replace(/ /g, ''), extra = new Set();
  if (isFile(join(info.improve, 'images', 'list.md'))) for (const s of info.screens.filter(x => x.designed && themes.some(t => t.screens.some(n => same(n, x.name))))) {
    const html = readText(join(mocks, `${s.slug}.html`)), waits = placeholdersIn(html);
    for (const name of [...waits, ...imagesIn(html, mocks).filter(i => i.kind === 'file').map(i => i.name)]) {
      if (extra.has(name) || ok('skip', name) || facts.names.some(f => stem(f) === stem(name) && (/\.svg$/i.test(name) || PICTURE.test(f)))) continue;
      extra.add(name);
      say(`${s.name}: the mockup shows ${name}, and the app has no picture of that name. ${waits.includes(name) ? 'It is still a placeholder: ask the owner for the picture (its prompt is in images/prompts.md)' : 'Copy it from images/ in the improve folder into the project\'s asset folder'}, or leave it out with their yes (kind "skip").`);
    }
  }
  if (step < 4) return errors;

  // ---- 4. The proof ----
  const done = checks.runs.find(r => r.name === 'end'), tip = facts.commits[facts.commits.length - 1]?.hash;
  if (!done) say('the end checks were not run: run.mjs with --check end.');
  else if (tip && done.commit !== tip) say('there are commits after the end checks. Run run.mjs with --check end again.');
  else for (const w of start ? worse(start, done) : []) say(`at the end, worse than at the start: ${w}.`);
  for (const { name, match } of seenScreens.values()) {
    if (match.made_from !== facts.stamp) say(`${name}: the code changed after it was compared with the mockup. Run match.mjs again.`);
    for (const d of match.differences.filter(x => /^later\b/i.test(x.explained || ''))) say(`${name}, ${d.id}: "${d.explained.slice(0, 60)}" was a reason until that theme was built. Fix it, or say why it stays.`);
  }
  const re = readJson(join(dir, 'recheck', 'recheck.json')), earlier = readAudit(info.audit).pains;
  if (!re?.pains) say('the re-check is missing. Run it against the first audit, into recheck/ in the build folder.');
  else {
    const open = earlier.filter(p => !/^(fixed|partly fixed|still there)$/i.test(re.pains.find(x => x.id === p.id)?.verdict || ''));
    if (open.length) say(`recheck/recheck.json: no verdict for ${open.map(p => p.id).join(', ')}. Look at the pictures and pass --verdicts.`);
    for (const t of themes) for (const p of readTheme(dir, t.name).pains) if (/^fixed/i.test(p.result) && /still there/i.test(re.pains.find(x => x.id === p.id)?.verdict || '')) say(`${p.id}: the notes of "${t.name}" say Fixed, and the re-check says Still there.`);
    const now = readAudit(join(dir, 'recheck'));
    if (!now.md.trim()) say('recheck/pain-map.md is missing, so nobody can see whether there is a new Blocker or Major.');
    const known = p => earlier.some(e => { const a = new Set(wordsOf(e.summary).split(' ')), b = wordsOf(p.summary).split(' '); return e.id === p.id && b.filter(w => a.has(w)).length * 3 >= b.length; });
    for (const p of now.pains.filter(x => x.severity >= 3 && !known(x))) say(`recheck/pain-map.md, ${p.id}: a new ${p.severity === 4 ? 'Blocker' : 'Major'} is open: ${p.summary.slice(0, 80)}. Fix it before the end.`);
  }
  const pairs = screens.flatMap(s => WIDTHS.map(w => `before-after/${s.slug}-${w}.png`)).filter(f => !isFile(join(dir, f)));
  if (pairs.length) say(`no before and after pair: ${pairs.join(', ')}. Run match.mjs with --pairs.`);
  else if (info.pairs_from !== facts.stamp) say('the code changed after the pairs were made. Run match.mjs with --pairs again.');
  const moved = (() => { const md = readMd(readText(join(info.improve, 'mockups', 'notes.md'))), k = md.find(/^moved off/i); return k ? md.table(md.sections[k]).rows.map(r => ({ item: r[0], from: r[1] || '', to: r[2] || '' })).filter(r => wordsOf(r.item) && !/^none\b/i.test(r.item)) : []; })();
  const landed = themes.flatMap(t => readTheme(dir, t.name).moved);
  for (const m of moved) if (themes.some(t => t.screens.some(s => same(s, m.from))) && !landed.some(l => same(l.item, m.item))) say(`"${m.item.slice(0, 50)}" was moved off ${m.from} in the design (to ${m.to.slice(0, 40)}), and no theme's notes say where it stands now.`);
  for (const f of facts.files) {
    if (f.status === 'deleted') continue;
    const text = f.added.join('\n'), secret = findSecrets(text)[0];
    if (secret) say(`${f.path}: ${secret.label} is in the code (${secret.value}). Take it out of the commits too, and tell the owner to replace the key.`);
    if (/(^|\/)\.env($|\.(?!example|sample|template))/.test(f.path)) say(`${f.path}: an env file is in the commits. Take it out.`);
    if (/(^|\/)docs\/shipright\//.test(f.path)) say(`${f.path}: ShipRight's notes are in the app's commits. They stay in the build folder.`);
    if (TEST.test(f.path) || purpose.has(f.path)) continue;
    if (/(^|[^\w.])debugger\s*;?\s*$|\bconsole\.(log|debug|dir)\(|\b(var_dump|dd|binding\.pry|breakpoint)\(/m.test(text) && /\.\w*(js|ts|jsx|tsx|vue|svelte|php|py|rb|html)$/.test(f.path)) say(`${f.path}: debug output is left in the code.`);
    if (/stand-?in|sample-?data|fake-?(api|data|server)|mock-?(api|data|server)/i.test(f.path) || /shipright-blocked|SHIPRIGHT_/.test(text)) say(`${f.path}: the stand-in or its sample data is in the app's commits. Keep it in the build folder.`);
  }
  if (step < 5) return errors;

  // ---- 5. The hand-over ----
  const md = readMd(planned), key = md.find(/^going live/i), going = key ? md.sections[key].join('\n') : '';
  if (words(going) < 10) say('build-plan.md: the section "## Going live" is missing or empty. Write each step the owner says yes to: database change, push, preview, merge.');
  else {
    if (!/\bundo\b|\bgo(es)? back\b|\bway back\b/i.test(going)) say('build-plan.md, Going live: say how to undo it, with the commit or branch to go back to.');
    if (migrations.length && !migrations.filter(f => f.status === 'added').every(f => going.includes(f.path.split('/').pop()) || going.includes(f.path))) say('build-plan.md, Going live: name the database file, what it does, when to run it, and the backup before it.');
    if (migrations.length && !/\bbackup\b/i.test(going)) say('build-plan.md, Going live: remind the owner to make a backup before the database change.');
  }
  return errors;
}

// For the reply: "<N> of <M> pains fixed. 7 of 7 themes built."
export function totals(dir, info) {
  const re = readJson(join(dir, 'recheck', 'recheck.json')), ids = new Set(themesOf(info.improve).filter(t => t.choice === 'fix in code').map(t => loose(t.name))), rows = readPlan(dir).themes || [], decided = decisionsOf(dir);
  const built = rows.filter(r => ids.has(loose(r.name)) && !yes(decided, 'skip', r.name)).length;
  return `${re?.pains ? `${re.pains.filter(p => /^fixed$/i.test(p.verdict)).length} of ${re.pains.length} pains fixed. ` : ''}${built} of ${ids.size} themes built.`;
}

// ---- Self-test: a complete folder that passes, and one failing case for each rule --------------------------
function sample() {
  const at = n => new Date(Date.UTC(2026, 11, 20, 9, n)).toISOString(), stamp = 'stamp-of-the-end';
  const note = (name, commit, screens, pains, more = '') => `# ${name}\n\nCommit: ${commit}\nScreens: ${screens}\n\n## Pains\n\n| Pain | Result | What I did and saw |\n|---|---|---|\n${pains}\n\n## Moved items\n\n| Item | Now at |\n|---|---|\n| Settings card | Account menu |\n\n## Rules that changed\n\n| Rule | Test |\n|---|---|\n| Only open chats count | chats.test.js, "counts open chats" |\n\n${more}`;
  const run = (name, more = {}) => ({ name, commit: 'bbbbbbb222', build: { command: 'npm run build', ok: true, problems: 0, lines: [] }, lint: { command: 'npm run lint', ok: false, problems: 2, lines: ['a.js: error: x'] }, test: { command: 'npm test', ok: true, problems: 0, lines: [] }, ...more });
  const match = name => ({ screen: name, made_from: stamp, differences: [{ id: 'D01', what: 'size', said: 'Add a file button: 40px high, the mockup has 48px', explained: 'file picker of the phone kept, it opens the photos too' }] });
  const d = (kind, about, n, asked, owner_words) => ({ kind, ...(about ? { about } : {}), answer: 'yes', asked, owner_words, at: at(n) });
  const files = {
    'improve/pain-points.md': '## Themes\n\n| Theme | Pains | Screens | In short |\n|---|---|---|---|\n| Starting a new chat | P01, O01 | Home, Chat | x |\n| Finding old work | P02 | Library, Help | y |\n| Choosing a model | P03 | Chat | z |\n',
    'improve/decisions.json': JSON.stringify({ themes: [['Starting a new chat', 'fix in code'], ['Finding old work', 'fix in code'], ['Choosing a model', 'mockup first']].map(([theme, choice]) => ({ theme, choice, owner_words: 'ok' })) }),
    'improve/mockups/notes.md': '## Moved off these screens\n\n| Item | From | Goes to |\n|---|---|---|\n| Settings card | Home | Account menu |\n',
    'audit/pain-map.md': '# Pain map: Demo\n\n## Screens\n\n| Screen | Job |\n|---|---|\n| Home | Start |\n| Chat | Ask |\n| Library | Find |\n| Help | Learn |\n\n## Pains\n\n| ID | What happens | Where | Severity |\n|---|---|---|---|\n| P01 | No way to send | Chat | 4 |\n| P02 | Old chats have no search | Library | 3 |\n| P03 | The model is hard to find | Chat | 2 |\n',
    'decisions.json': JSON.stringify({ decisions: [
      d('plan', '', 1, 'Shall I start? Anything you want to skip or move?', 'go'),
      d('needs yes', 'Database: a new table for pinned chats', 2, 'May I add a table for pinned chats?', 'yes add it'),
      d('needs yes', 'New package: tiny-search', 3, 'May I add tiny-search?', 'fine'),
      d('theme', 'Starting a new chat', 12, 'OK to go on to Finding old work?', 'ok next'),
      d('mockup', 'Help', 13, 'Here is a quick mockup of Help. Build it like this?', 'yes like that'),
      d('theme', 'Finding old work', 22, 'OK to finish?', 'looks good')] }),
    'checks.json': JSON.stringify({ started: [{ at: at(4), command: 'npm run dev' }], runs: [run('start'), run('Starting a new chat'), run('Finding old work'), run('end')] }),
    'build-plan.md': '# Build plan\n\n## Themes\n\n| # | Theme | What you will see | Screens | Pains | Size |\n|---|---|---|---|---|---|\n| 1 | Starting a new chat | One box to type in | Home, Chat | P01 | medium |\n| 2 | Finding old work | A search above the list | Library, Help | P02 | small |\n\n## Needs your yes\n\n| What | Theme | Why |\n|---|---|---|\n| Database: a new table for pinned chats | Finding old work | pins |\n| New package: tiny-search | Finding old work | search |\n\n## No mockup yet\n\n| Screen | Theme |\n|---|---|\n| Help | Finding old work |\n\n## Going live\n\n1. Make a backup, then run migrations/002_pins.sql on the database. It adds one table.\n2. Push, look at the preview, merge.\n\nTo undo it: go back to the commit abc1234.\n',
    'themes/starting-a-new-chat.md': note('Starting a new chat', 'aaaaaaa', 'Home, Chat', '| P01 | Fixed | Typed a question and pressed Send at both widths |'),
    'themes/finding-old-work.md': note('Finding old work', 'bbbbbbb', 'Library, Help', '| P02 | Fixed | Searched "lease" and got one chat |', '## Access rules\n\n| Table | Who reads | Who writes | Where it is checked |\n|---|---|---|---|\n| pins | the owner of the chat | the owner of the chat | server/pins.js |\n'),
    'improve/images/list.md': '| File | How it was made |', 'improve/mockups/home.html': '<img src="../images/welcome-shelf.webp" alt=""><img src="../images/wave-line.svg" alt="">',
    'mockups/help.html': '<h1>Help</h1>',
    'recheck/recheck.json': JSON.stringify({ pains: [{ id: 'P01', verdict: 'Fixed' }, { id: 'P02', verdict: 'Fixed' }, { id: 'P03', verdict: 'Still there' }] }),
    'recheck/pain-map.md': '# Pain map: Demo\n\n## Screens\n\n| Screen | Job |\n|---|---|\n| Home | Start |\n\n## Pains\n\n| ID | What happens | Where | Severity |\n|---|---|---|---|\n| P03 | The model is hard to find | Home | 3 |\n| P04 | The search has no clear button | Home | 2 |\n',
    'live.jsonl': '{"method":"GET","address":"the address in API_URL","path":"/chats","kind":"data","write":false}\n{"method":"POST","address":"eu.stats.example","path":"","kind":"tool","write":false}\n',
  };
  for (const w of WIDTHS) { files[`mockups/shots/help-${w}.png`] = 'x'; for (const s of ['home', 'chat', 'library']) for (const p of ['before', 'before-after']) files[`${p}/${s}-${w}.png`] = 'x'; for (const s of ['home', 'chat', 'library', 'help']) files[`match/${s}-${w}.png`] = 'x'; }
  for (const s of ['Home', 'Chat', 'Library', 'Help']) files[`match/${s.toLowerCase()}.json`] = JSON.stringify(match(s));
  const info = { main: 'main', branch: 'shipright/2026-12-20', unsaved_at_start: [], data: { kind: 'stand-in', is: 'a small server with sample chats' }, pairs_from: stamp, screens: ['Home', 'Chat', 'Library', 'Help'].map(n => ({ name: n, slug: n.toLowerCase(), designed: n !== 'Help' })) };
  const table = 'create table pins (id int);\n-- Way back:\n-- drop table pins;';
  const facts = {
    improve: [], branch: info.branch, stamp, unsaved: [], packages: ['tiny-search'], pushed: false, merged: false, rls: false, exists: f => f === 'server/pins.js', names: ['src/home.js', 'src/assets/welcome-shelf.webp', 'src/icons/WaveLine.jsx'],
    commits: [{ hash: 'aaaaaaa111', at: at(10), subject: 'One box to start a chat', files: ['src/home.js'] }, { hash: 'bbbbbbb222', at: at(20), subject: 'Search and pins', files: ['package.json', 'migrations/002_pins.sql', 'src/library.js'] }],
    files: [{ path: 'src/home.js', status: 'changed', added: ['const box = 1;'] }, { path: 'package.json', status: 'changed', added: ['"tiny-search": "1.0.0"'] }, { path: 'migrations/002_pins.sql', status: 'added', added: [table], text: table }, { path: 'src/library.js', status: 'changed', added: [] }],
  };
  return { files, info, facts };
}

function selfTest() {
  const base = mkdtempSync(join(tmpdir(), 'check-build-'));
  let n = 0;
  const tryIt = (change, step = 5, only) => {
    const s = sample(), dir = join(base, String(n++));
    change(s);
    for (const [f, text] of Object.entries(s.files)) if (text !== null) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
    return check(dir, { ...s.info, improve: join(dir, 'improve'), audit: join(dir, 'audit') }, step, s.facts, only);
  };
  const edit = (f, a, b) => s => { if (!s.files[f].includes(a)) throw new Error(`self-test: "${a}" is not in ${f}`); s.files[f] = s.files[f].replace(a, () => b); };
  const json = (f, fn) => s => { const j = JSON.parse(s.files[f]); fn(j); s.files[f] = JSON.stringify(j); };
  const yeses = fn => json('decisions.json', j => { j.decisions = fn(j.decisions) || j.decisions; }), without = (kind, about) => yeses(all => all.filter(d => !(d.kind === kind && (!about || d.about.includes(about)))));
  const sql = text => s => { const f = s.facts.files.find(x => /sql$/.test(x.path)); f.text = text; f.added = text.split('\n'); };
  const added = (path, ...lines) => s => s.facts.files.push({ path, status: 'added', added: lines });
  const both = (...all) => s => all.forEach(f => f(s));
  const T1 = 'themes/starting-a-new-chat.md', T2 = 'themes/finding-old-work.md';
  const fails = [
    ['the plan fails its own gate', s => { s.facts.improve = ['no choice for a theme.']; }, /does not pass its own gate/],
    ['the start is not written down', json('checks.json', j => { j.runs.shift(); }), /the start was not written down/],
    ['on the main branch', s => { s.facts.branch = 'main'; }, /is on its main branch, main/],
    ['on another branch', s => { s.facts.branch = 'side'; }, /is on side, and the build is on/],
    ['unsaved work not looked at', s => { delete s.info.unsaved_at_start; }, /does not say whether the owner had unsaved work/],
    ['unsaved work not reported', s => { s.info.unsaved_at_start = ['notes.txt']; }, /had unsaved work at the start \(notes\.txt\), and decisions\.json has no word/],
    ['unsaved work in a commit', both(s => { s.info.unsaved_at_start = ['src/home.js']; }, yeses(all => { all.push({ ...all[0], kind: 'unsaved work' }); })), /a commit holds the owner's own unsaved work: src\/home\.js/],
    ['no data source', s => { s.info.data = null; }, /the data source is not named/],
    ['the live data', s => { s.info.data.kind = 'live'; }, /the data source is the live one/],
    ['a test project nobody confirmed', s => { s.info.data.kind = 'test'; }, /no yes from the owner that it is not the live one/],
    ['a write to a live address', s => { s.files['live.jsonl'] += '{"method":"POST","address":"the address in API_URL","path":"/chats","kind":"data","write":true}\n'; }, /1 write\(s\) to a live address were tried and refused: POST the address in API_URL\/chats/],
    ['a write after the last fix', s => { const w = '{"method":"PUT","address":"a","path":"","kind":"data","write":true}\n'; s.files['live.jsonl'] += `${w}{"solved":"uses the stand-in"}\n${w}`; }, /1 write\(s\) to a live address/],
    ['a yes with no words', yeses(all => { all[3].owner_words = ''; all.push({ ...all[0], kind: 'all' }); }), /decisions\.json, theme, "Starting a new chat": it needs what was asked/],
    ['a yes of no known kind', yeses(all => { all.push({ ...all[0], kind: 'maybe' }); }), /the kind is one of/],
    ['pushed with no yes', s => { s.facts.pushed = true; }, /was pushed, and decisions\.json has no yes/],
    ['merged with no yes', s => { s.facts.merged = true; }, /was merged, and decisions\.json has no yes/],
    ['deployed with no yes', s => { s.info.went_live = ['deploy']; }, /was deployed, and decisions\.json has no yes/],
    ['no before picture', s => { s.files['before/home-390.png'] = null; }, /no before picture: before\/home-390\.png/],
    ['no build plan', s => { s.files['build-plan.md'] = null; }, /build-plan\.md is missing/],
    ['a placeholder in the plan', edit('build-plan.md', 'One box to type in', 'One box for <what>'), /placeholders/],
    ['a theme that is neither planned nor skipped', both(edit('build-plan.md', '| 2 | Finding old work | A search above the list | Library, Help | P02 | small |\n', ''), s => { s.facts.files = s.facts.files.slice(0, 1); s.facts.packages = []; }), /"Finding old work" is "fix in code", and it is neither in the plan nor skipped/],
    ['a theme that waits for improve', edit('build-plan.md', '\n\n## Needs', '\n| 3 | Choosing a model | A better picker here | Chat | P03 | small |\n\n## Needs'), /"Choosing a model" waits for a mockup/, 2],
    ['a theme nobody knows', edit('build-plan.md', '\n\n## Needs', '\n| 3 | Nicer icons | New icons on all pages | Chat | none | small |\n\n## Needs'), /"Nicer icons" is no theme of the plan/, 2],
    ['foundations that come last', edit('build-plan.md', '\n\n## Needs', '\n| 3 | Foundations | Colors and buttons alike | Chat | none | small |\n\n## Needs'), /Foundations stands first/, 2],
    ['a theme with no size', edit('build-plan.md', '| medium |', '| |'), /small, medium or large/],
    ['no section for what needs a yes', edit('build-plan.md', '## Needs your yes', '## Other'), /"## Needs your yes" is missing/],
    ['no yes to the plan', without('plan'), /has not said yes to the plan/],
    ['built before the yes', yeses(all => { all[0].at = '2026-12-20T09:15:00Z'; }), /first commit is older than the owner's yes/],
    ['the app never ran behind the block', json('checks.json', j => { j.started = []; }), /never started with run\.mjs/],
    ['work that is not in a commit', s => { s.facts.unsaved = ['src/x.js']; }, /not in a commit yet: src\/x\.js/],
    ['a theme that is not built', s => { s.files[T1] = null; s.files['improve/mockups/notes.md'] = ''; }, /"Starting a new chat" is neither built nor skipped/],
    ['a theme with no commit', edit(T1, 'Commit: aaaaaaa', 'Commit:'), /no commit\. Each theme has its own/],
    ['two themes in one commit', both(edit(T2, 'Commit: bbbbbbb', 'Commit: aaaaaaa'), yeses(all => { all[4].at = '2026-12-20T09:05:00Z'; })), /its commit is the one of "Starting a new chat"/],
    ['checks not run for a theme', json('checks.json', j => { j.runs.splice(1, 1); }), /were not run after it/],
    ['a check that got worse', json('checks.json', j => { j.runs[1].test.ok = false; j.runs[1].test.problems = 1; }), /"Starting a new chat": worse than at the start: test: fails now/],
    ['more lint problems than at the start', json('checks.json', j => { j.runs[2].lint.problems = 5; }), /"Finding old work": worse than at the start: lint: 5 problem\(s\), 2 at the start/],
    ['a pain with no result', edit(T1, '| P01 | Fixed |', '| P01 | |'), /no result for P01/],
    ['a pain nobody tried', edit(T1, 'Typed a question and pressed Send at both widths', 'done'), /P01: say what you did and saw/],
    ['a moved item with no place', edit(T1, '| Settings card | Account menu |', '| Settings card | |'), /"Settings card": say where it stands now/],
    ['a rule with no test', edit(T1, 'chats.test.js, "counts open chats"', 'none'), /"Only open chats count": no test/],
    ['a screen with no quick mockup', s => { s.files['mockups/help.html'] = null; }, /Help: improve did not draw this screen/],
    ['a quick mockup with no yes', without('mockup'), /the quick mockup has no yes/],
    ['a quick mockup shown after it was built', yeses(all => { all[4].at = '2026-12-20T09:21:00Z'; }), /built before the owner said yes to its quick mockup/],
    ['"no mockup needed" for a new layout', both(edit(T2, '## Pains', 'No mockup needed: Help: it is a new page layout\n\n## Pains')), /for a change of words, a rule or a color role only/],
    ['a picture at one width only', s => { s.files['match/home-390.png'] = null; }, /Home: no picture at 390/],
    ['never compared with the mockup', s => { s.files['match/home.json'] = null; }, /Home: it was not compared with its mockup/],
    ['a difference with no reason', json('match/library.json', j => { j.differences[0].explained = null; }), /match\/library\.json, D01: Add a file button: 40px high, the mockup has 48px/],
    ['a theme with no OK', without('theme', 'Starting'), /"Starting a new chat": no OK from the owner/],
    ['something that needs a yes, with none', both(edit('build-plan.md', '| New package: tiny-search | Finding old work | search |', '| New package: tiny-search | Finding old work | search |\n| New service: a mail sender | Finding old work | mail |')), /"New service: a mail sender": its theme is built, and the owner's answer/],
    ['a package nobody said yes to', s => { s.facts.packages.push('left-lib'); }, /the package left-lib was added/],
    ['a yes to a package after the fact', yeses(all => { all[2].at = '2026-12-20T09:25:00Z'; }), /the package tiny-search was added, and the owner did not say yes to it before/],
    ['a database change nobody said yes to', yeses(all => { all[1].about = 'Pins'; }), /hold a database change/, 5, edit('build-plan.md', '| Database: a new table for pinned chats |', '| Pins |')],
    ['a sign-in file changed with no yes', s => { s.facts.files.push({ path: 'src/auth/session.js', status: 'changed', added: ['x'] }); }, /sign-in or permission files changed \(src\/auth\/session\.js\)/],
    ['a migration that drops a column', sql('alter table chats drop column color;\n-- Way back:\n-- alter table chats add column color text;'), /002_pins\.sql: it drops something from chats/],
    ['a migration that renames', sql('alter table chats rename column name to title;\n-- Way back:\n-- rename it again;'), /it renames something in chats/],
    ['a migration that retypes', sql('alter table chats alter column size type bigint;\n-- Way back:\n-- alter table chats alter column size type int;'), /it changes the type of something in chats/],
    ['a migration with no way back', sql('alter table chats add column pinned_at timestamptz;'), /no way back/],
    ['a new table with no access rules', edit(T2, '| pins | the owner', '| other | the owner'), /the new table pins has no access rules/],
    ['a migration that was there is changed', s => { s.facts.files.find(f => /sql$/.test(f.path)).status = 'changed'; }, /a migration that was there already is changed/],
    ['a placeholder image in the code', added('src/shelf.jsx', '<div data-image-placeholder="welcome-shelf.webp" />'), /src\/shelf\.jsx: a placeholder image is in the app/],
    ['a placeholder picture as a file', added('public/placeholder-shelf.png'), /public\/placeholder-shelf\.png: a placeholder image is in the app/],
    ['an image of the mockup that is not in the app', s => { s.facts.names.splice(1, 1); }, /Home: the mockup shows welcome-shelf\.webp, and the app has no picture/],
    ['a placeholder that never got its picture', edit('improve/mockups/home.html', '<img', '<div data-image-placeholder="tray.webp"></div><img'), /shows tray\.webp, .* It is still a placeholder/],
    ['the end checks are missing', json('checks.json', j => { j.runs.pop(); }), /the end checks were not run/],
    ['commits after the end checks', json('checks.json', j => { j.runs[3].commit = 'aaaaaaa111'; }), /there are commits after the end checks/],
    ['worse at the end', json('checks.json', j => { j.runs[3].build.ok = false; }), /at the end, worse than at the start: build/],
    ['a comparison from before the last change', json('match/chat.json', j => { j.made_from = 'old'; }), /Chat: the code changed after it was compared/],
    ['"later" is no reason at the end', json('match/chat.json', j => { j.differences[0].explained = 'later: Finding old work'; }), /was a reason until that theme was built/],
    ['no re-check', s => { s.files['recheck/recheck.json'] = null; }, /the re-check is missing/],
    ['a pain with no verdict', json('recheck/recheck.json', j => { j.pains[2].verdict = 'Decide'; }), /no verdict for P03/],
    ['called Fixed, and still there', json('recheck/recheck.json', j => { j.pains[0].verdict = 'Still there'; }), /P01: the notes of "Starting a new chat" say Fixed/],
    ['a new Major', edit('recheck/pain-map.md', 'clear button | Home | 2', 'clear button | Home | 3'), /P04: a new Major is open/],
    ['no pairs', s => { s.files['before-after/chat-1280.png'] = null; }, /no before and after pair: before-after\/chat-1280\.png/],
    ['old pairs', s => { s.info.pairs_from = 'old'; }, /changed after the pairs were made/],
    ['a moved item that never landed', both(edit(T1, '| Settings card | Account menu |', ''), edit(T2, '| Settings card | Account menu |', '')), /"Settings card" was moved off Home/],
    ['a secret in the code', added('src/pay.js', `const k = "sk_live_${'9aB3xQ7m'.repeat(3)}";`), /src\/pay\.js: a live payment secret key is in the code \(\*{4}/],
    ['an env file in the commits', added('.env.local', 'A=b'), /an env file is in the commits/],
    ['notes in the app\'s commits', added('docs/shipright/build/x.md', 'x'), /ShipRight's notes are in the app's commits/],
    ['debug output', added('src/list.js', 'console.log("here")'), /src\/list\.js: debug output/],
    ['the stand-in in the app', added('src/stand-in.js', 'x'), /the stand-in or its sample data/],
    ['no way to go live', edit('build-plan.md', '## Going live', '## Later'), /"## Going live" is missing/],
    ['no way back', edit('build-plan.md', 'To undo it: go back to the commit abc1234.', ''), /say how to undo it/],
    ['no backup before the database change', edit('build-plan.md', 'Make a backup, then run', 'Run'), /remind the owner to make a backup/],
  ];
  const passes = [
    ['a complete build folder', () => {}],
    ['a theme the owner skipped', both(edit('build-plan.md', '| 2 | Finding old work | A search above the list | Library, Help | P02 | small |\n', ''), s => { s.facts.files = s.facts.files.slice(0, 1); s.facts.packages = []; }, yeses(all => { all.push({ ...all[0], kind: 'skip', about: 'Finding old work', owner_words: 'leave that one' }); }))],
    ['"do them all"', both(without('theme'), yeses(all => { all.push({ ...all[0], kind: 'all', owner_words: 'do them all' }); }))],
    ['a push with a yes', both(s => { s.facts.pushed = true; }, yeses(all => { all.push({ ...all[0], kind: 'push', owner_words: 'push it' }); }))],
    ['a refused write whose cause is gone', s => { s.files['live.jsonl'] += '{"method":"PUT","address":"a","path":"","kind":"data","write":true}\n{"solved":"uses the stand-in"}\n'; }],
    ['a new column that may be empty, with a way back', sql('alter table chats add column pinned_at timestamptz;\n-- Way back:\n-- alter table chats drop column pinned_at;')],
    ['only words changed on a screen with no mockup', both(edit(T2, '## Pains', 'No mockup needed: Help: only words changed\n\n## Pains'), without('mockup'), s => { s.files['mockups/help.html'] = null; })],
    ['an image the owner wants left out', both(s => { s.facts.names.splice(1, 1); }, yeses(all => { all.push({ ...all[0], kind: 'skip', about: 'welcome-shelf.webp', owner_words: 'leave it out' }); }))],
    ['a placeholder picture the app needs', both(added('public/placeholder-user.png'), s => { s.files[T1] += '\n## Kept on purpose\n\n| File | Why |\n|---|---|\n| public/placeholder-user.png | a user with no photo gets it |\n'; })],
    ['--theme, before the owner has seen it', s => { s.files[T2] = null; without('theme')(s); s.facts.unsaved = []; s.facts.files = s.facts.files.slice(0, 1); s.facts.packages = []; }, 3, 'Starting a new chat'],
    ['--step 1 with nothing of the later steps', s => { for (const f of Object.keys(s.files)) if (/^(themes|match|recheck|before-after|mockups)\/|^build-plan/.test(f)) s.files[f] = null; }, 1],
  ];
  const wrong = [];
  for (const [name, change, expected, step, also] of fails) {
    const e = tryIt(also ? both(change, also) : change, step);
    if (e.length !== 1 || !expected.test(e[0])) wrong.push(`${name}: ${e.length ? e.join(' | ') : 'it passed'}`);
  }
  console.log(wrong.length ? `FAIL  one problem each:\n  ${wrong.join('\n  ')}` : `PASS  one failing case per rule: ${fails.length} cases, each caught by its own message`);
  const bad = passes.map(([name, change, step, only]) => [name, tryIt(change, step, only)]).filter(([, e]) => e.length);
  console.log(bad.length ? `FAIL  these should pass:\n  ${bad.map(([name, e]) => `${name}: ${e.join(' | ')}`).join('\n  ')}` : `PASS  a complete build folder passes, and so do ${passes.length - 1} others`);
  rmSync(base, { recursive: true, force: true });
  process.exit(wrong.length || bad.length ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2), value = n => { const i = args.indexOf(n); return i < 0 ? undefined : args[i + 1]; };
  if (args[0] === '--self-test') selfTest();
  const only = value('--theme'), step = args.includes('--step') ? Number(value('--step')) : only ? 3 : 5, folder = args.find((a, i) => !a.startsWith('--') && !['--step', '--theme'].includes(args[i - 1]));
  if (!folder || !isDir(folder) || !Number.isInteger(step) || step < 1 || step > 5 || (args.includes('--theme') && (!only || step !== 3))) { console.error('usage: node <skill>/scripts/check-build.mjs <build folder> [--step 1 to 5] [--theme "<name>"] | --self-test'); process.exit(2); }
  const build = readBuild(folder, 'check-build'), errors = check(build.dir, build.info, step, factsOf(build), only);
  if (!errors.length) {
    console.log(`PASS: ${only ? `"${only}" and the themes before it meet the gate. Show it to the owner now.` : step === 5 ? 'the build meets the gate.' : `steps 1 to ${step} meet the gate.`}`);
    if (step >= 4) console.log(totals(build.dir, build.info));
    console.log(`${liveLine(liveLog(build.dir))}.`);
    process.exit(0);
  }
  console.log(`FAIL: ${errors.length} problem(s). Fix them and run this again.\n`);
  errors.forEach(e => console.log(`- ${e}`));
  process.exit(1);
}

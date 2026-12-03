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

    // Step 3. Users can change what the AI decided.
    const skill = read('skills/shipright-audit/SKILL.md'), tpl = read('skills/shipright-audit/templates/pain-map.md'), agents = read('AGENTS.md');
    const step = (skill.split('## Step 4c')[1] || '').split('\n## ')[0];
    ok('AI control: SKILL.md has the step with its 3 questions', /Can the user change each choice the AI made\?/.test(step) && /at the level they work at/.test(step) && /add a choice of their own/.test(step) && /^1\. /m.test(step) && /^3\. /m.test(step) && /"AI control"/.test(step), `${step.length} chars`);
    ok('AI control: the template has the "AI control" lens, the AI choices table and the AI features column', /"AI control"/.test(tpl) && /## AI choices\n[\s\S]*\| Feature \| What it decides \| Can the user change it \| At what level[^|]*\| Can they add their own \|/.test(tpl) && /\| Screenshots \(1280 and 390\) \| AI features \|/.test(tpl));
    const aiScreen = good.replace('screens/home-1280.png, screens/home-390.png | none |', 'screens/home-1280.png, screens/home-390.png | Auto-cut, Draft reply |');
    const table = '\n## AI choices\n| Feature | What it decides | Can the user change it | At what level | Can add their own |\n|---|---|---|---|---|\n| Auto-cut | Which lines to cut | Yes | A word or a line | Yes: select any text and cut it |\n| Draft reply | The whole reply text | No: P01 | The whole draft only | No: P01 |\n';
    const none = check(aiScreen), one = check(aiScreen + table.replace(/\| Draft reply .*\n/, '')), both = check(aiScreen + table);
    ok('AI control: the gate wants a row in AI choices for each AI feature named in Screens',
      aiScreen !== good && none.some(e => /Missing section "## AI choices"/.test(e)) && one.length === 1 && /"Draft reply", but it has no row/.test(one[0]) && both.length === 0, [...none, ...one, ...both].join(' | ').slice(0, 240));
    ok('AI control: a "No" must name its pain', check(aiScreen + table.replace(/No: P01/g, 'No')).some(e => /lens "AI control"/.test(e)));

  }

  // Step 4. Lists with statuses.
  if (want('status') && hasPw) {
    const bad = visual('tests/fixtures/status-app/index.html'), fine = visual('tests/fixtures/status-app/sorted.html');
    const order = of(bad, 'status-order'), filter = of(bad, 'no-status-filter');
    ok('status lists: Paused first and no filter gives 1 status-order and 1 no-status-filter lead, at both widths',
      order.length === 1 && filter.length === 1 && order[0].widths.join() === '1280,390' && /Paused/.test(order[0].what) && /Active/.test(order[0].what) && !!order[0].shot && existsSync(join(bad.o, order[0].shot)), say([...order, ...filter]));
    ok('status lists: Active first with All, Active and Paused tabs gives none', !of(fine, 'status-order').length && !of(fine, 'no-status-filter').length, say(fine.json.leads));
  }

  // Step 5. Set-once settings on work screens.
  if (want('worksettings') && hasPw) {
    const dash = visual('tests/fixtures/work-settings-app/index.html'), settings = visual('tests/fixtures/work-settings-app/settings.html');
    const leads = of(dash, 'setting-on-work-screen');
    ok('set-once settings: a dashboard with an "Auto-draft new posts" switch and a "Connection" facts card gives 2 leads',
      leads.length === 2 && leads.some(l => /Auto-draft new posts/.test(l.what)) && leads.some(l => /Connection/.test(l.what)) && leads.every(l => /Set once\? Consider Settings, or a slim banner when it's on\./.test(l.what) && /IA3/.test(JSON.stringify(l))), say(leads));
    ok('set-once settings: the same switch and card inside a Settings page give none', !of(settings, 'setting-on-work-screen').length, say(settings.json.leads));
  }

  // Step 6. Label placement.
  if (want('labels') && hasPw) {
    const mid = visual('tests/fixtures/steps-app/index.html'), top = visual('tests/fixtures/steps-app/top.html');
    const leads = of(mid, 'label-placement');
    ok('label placement: 3 step numbers centered in tall boxes give 1 grouped lead', leads.length === 1 && /3 step numbers/.test(leads[0].what) && leads[0].widths.includes(1280), say(leads));
    ok('label placement: the numbers at the top-left give none', !of(top, 'label-placement').length, say(top.json.leads));
  }

  // Step 7. Risky checkboxes.
  if (want('defaults') && hasPw) {
    const ticked = visual('tests/fixtures/default-app/index.html'), unticked = visual('tests/fixtures/default-app/unticked.html'), preview = visual('tests/fixtures/default-app/preview.html');
    const leads = of(ticked, 'risky-default');
    ok('risky default: "Turn on right away" ticked gives 1 lead that offers the 2 fixes',
      leads.length === 1 && /"Turn on right away" is ticked by default/.test(leads[0].what) && /off by default/.test(leads[0].what) && /"Save and turn on" and "Save as paused"/.test(leads[0].what), say(leads));
    ok('risky default: unticked gives none, and ticked next to a preview panel gives none', !of(unticked, 'risky-default').length && !of(preview, 'risky-default').length, say([...unticked.json.leads, ...preview.json.leads]));
  }

  // The goal of 0.10: the page checks added here add 0 false alarms to the older fixtures and the 4
  // benchmark apps. (One real lead was found and fixed while building: a standing "Send reminder
  // emails" preference is not a risky default.)
  if (want('quiet') && hasPw) {
    const NEW = ['status-order', 'no-status-filter', 'setting-on-work-screen', 'label-placement', 'risky-default'];
    const BUILT = /fixtures\/(status-app|work-settings-app|steps-app|default-app)\//;
    const files = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? files(p) : [p]; });
    // One run per fixture folder: its first page is the target, the other pages are routes.
    const byDir = new Map();
    for (const p of files(join(root, 'tests/fixtures')).filter(p => p.endsWith('.html') && !BUILT.test(p.split('\\').join('/')))) { const d = dirname(p); byDir.set(d, [...(byDir.get(d) || []), p]); }
    const pages = [...byDir.values()].map(list => { const first = list.find(p => p.endsWith('index.html')) || list[0]; const rest = list.filter(p => p !== first).map(p => '/' + p.slice(dirname(p).length + 1)); return [first.slice(root.length + 1), rest.length ? ['--routes', rest.join(',')] : [], list.length]; });
    const apps = [['benchmarks/cases/s1-pawsh-grooming/app/index.html', '#/services,#/book,#/bookings,#/bookings/past,#/contact'], ['benchmarks/cases/s2-harvest-volunteers/app/index.html', '#/dashboard,#/shifts,#/shifts/s4,#/volunteers,#/settings,#/reports'],
      ['benchmarks/cases/s3-northwind-maintenance/app/index.html', '#/requests,#/urgent,#/properties,#/vendors'], ['benchmarks/cases/c7-ivc-app/app/index.html', '']].map(([p, routes]) => [p, routes ? ['--routes', routes] : [], 1]);
    const loud = [];
    let seen = 0;
    for (const [target, extra, count] of [...apps, ...pages]) {
      const run = visual(target, [...extra, '--widths', '1280']);
      seen += run.json.pages.length;
      if (run.json.pages.length < count) loud.push(`${target}: only ${run.json.pages.length} of ${count} pages were checked`);
      for (const l of run.json.leads.filter(x => NEW.includes(x.kind) || x.kind === 'did not run')) loud.push(`${target}: ${l.kind}: ${String(l.what).slice(0, 80)}`);
    }
    ok('the page checks added in 0.10 add 0 false alarms to the older fixtures and the 4 benchmark apps', loud.length === 0, loud.join(' | ') || `${apps.length} benchmark apps and ${pages.length} fixture folders, ${seen} pages`);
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

#!/usr/bin/env node
// The design-system inventory added in 0.11 (brief step 4): consistency.mjs counts every token in use,
// and reports off-system values, components with 3 or more styles, and controls that are native on one
// screen and custom-built on another.
// Run them alone: node tests/v11-inventory.mjs
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { check, samplePainMap } from '../skills/shipright-audit/scripts/check-stage.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const S = 'skills/shipright-audit/scripts/';
const tmp = name => mkdtempSync(join(tmpdir(), `${name}-`));
const readJson = (file, fallback = {}) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
const runNode = (args, env = {}) => new Promise(res => {
  const p = spawn(process.execPath, args, { cwd: root, env: { ...process.env, ...env } });
  let out = '', err = '';
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
  p.on('close', code => res({ code, out, err }));
});
const KINDS = ['off-system-value', 'component-versions', 'native-custom-mix'];
// One run of consistency.mjs the way the audit runs it (with --out). A run that fails comes back with no
// leads and no design_system, so every check on it fails with the reason.
async function inventory(target, routes = '') {
  const o = tmp('v11-inventory');
  const r = await runNode([S + 'consistency.mjs', target, ...(routes ? ['--routes', routes] : []), '--out', o]);
  const json = readJson(join(o, 'consistency.json'), { leads: [], inventory: [], design_system: { summary: `did not run: exit ${r.code} ${r.err.trim().split('\n').pop().slice(0, 160)}`, tokens: {}, off_system: [], component_versions: [], native_custom: [] } });
  return { o, r, json, leads: json.leads || [], ds: json.design_system || {}, md: existsSync(join(o, 'consistency.md')) ? readFileSync(join(o, 'consistency.md'), 'utf8') : '' };
}
const say = leads => leads.map(l => `${l.id} ${l.kind} ${l.component || l.token}`).join(', ') || 'no lead';

export async function inventoryTests(ok, { hasPw } = {}) {
  // The gate and the written rules need no browser.
  {
    const line = '3 card styles, 1 button style, 6 spacing values (1 off-system), 2 dropdown kinds (native and custom)';
    const dir = ds => { const d = tmp('v11-ds-gate'); for (const sub of ['screens', 'consistency']) mkdirSync(join(d, sub)); for (const f of ['screens/home-1280.png', 'screens/book-1280.png', 'screens/home-390.png']) writeFileSync(join(d, f), ''); writeFileSync(join(d, 'consistency/consistency.json'), JSON.stringify({ leads: [], ...(ds ? { design_system: ds } : {}) })); return d; };
    const good = samplePainMap(), d = dir({ summary: line });
    const sec = text => `\n## Design system\n\n${text}\n`;
    const cases = [
      ['the summary line quoted, with what it means, passes', check(good + sec(`${line}\n\nThree card styles is two too many: pick the thin border.`), d).length === 0],
      ['quoted in a blockquote, as consistency.md prints it, passes', check(good + sec(`> ${line}`), d).length === 0],
      ['no Design system section', check(good, d).some(e => e.includes('Missing section "## Design system"') && e.includes(line))],
      ['a section that does not quote the line', check(good + sec('The app has a few card styles.'), d).some(e => e.includes('Design system: quote the summary line'))],
      ['a changed count', check(good + sec(line.replace('3 card styles', '2 card styles')), d).some(e => e.includes('Design system: quote the summary line'))],
      ['an older consistency.json with no inventory needs no section', check(good, dir(null)).length === 0],
    ];
    const lost = cases.filter(([, pass]) => !pass).map(([n]) => n);
    ok('gate: when consistency.mjs built the inventory, "Design system" quotes its summary line', lost.length === 0, lost.join(', ') || `${cases.length} cases`);
    const tpl = readFileSync(join(root, 'skills/shipright-audit/templates/pain-map.md'), 'utf8'), skill = readFileSync(join(root, 'skills/shipright-audit/SKILL.md'), 'utf8'), craft = readFileSync(join(root, 'skills/shipright-audit/references/visual-craft.md'), 'utf8');
    ok('design system: the template has the section and the skill says to copy the summary line and names the 3 leads',
      /## Design system\n[\s\S]*4 card styles, 3 button styles, 11 spacing values \(4 off-system\), 2 dropdown kinds \(native and custom\)/.test(tpl)
      && /\*\*Design system\*\* section/.test(skill) && /\*\*off-system value\*\*/.test(skill) && /\*\*component versions\*\*/.test(skill) && /\*\*native and custom mixed\*\*/.test(skill)
      && /## V25\. One design system/.test(craft) && ['`off-system-value`', '`component-versions`', '`native-custom-mix`'].every(k => craft.includes(k)), 'pain-map.md, SKILL.md, visual-craft.md V25');
  }
  if (!hasPw) return;
  const [app, clean] = await Promise.all([inventory('tests/fixtures/system-app/index.html', 'plots.html,billing.html'), inventory('tests/fixtures/system-app/clean/index.html', 'plots.html,billing.html')]);
  const of = kind => app.leads.filter(l => l.kind === kind);
  const onDisk = l => !!l && (l.shots || []).length > 0 && l.shots.every(f => existsSync(join(app.o, f))) && l.shots.includes(l.shot);
  const PAGES = ['/index.html', '/plots.html', '/billing.html'];

  // (1) Three card styles, one native dropdown beside custom ones and one 14px padding: one lead of each
  // kind and nothing else, numbered in one sequence.
  ok('inventory: 3 card styles, a native dropdown beside custom ones and a 14px padding give exactly 1 lead of each kind',
    app.r.code === 0 && app.leads.length === 3 && KINDS.every(k => of(k).length === 1) && app.leads.map(l => l.id).join() === 'C01,C02,C03' && app.leads.every(l => l.widths.join() === '1280' && typeof l.what === 'string' && !!l.detail),
    say(app.leads));

  // (2) The cards: one component-versions lead that names the 3 styles, with a crop of each, and no
  // component-drift lead for cards on top of it.
  const cards = of('component-versions')[0] || { detail: { styles: [] }, pages: [], shots: [] };
  const looks = cards.detail.styles.map(s => `${s.look.radius}/${s.look.border}`);
  ok('component versions: the 3 card styles are one lead with a crop of each, and no drift lead for cards',
    cards.component === 'card' && looks.join(' ') === '8/1px #d9dee3 16/none 4/2px #1f2933' && cards.pages.join() === PAGES.join() && cards.shots.length === 3 && onDisk(cards)
    && /^Cards of a similar size come in 3 styles\. Style 1 on \/index\.html/.test(cards.what) && !app.leads.some(l => l.kind === 'component-drift'),
    `${cards.component || 'no lead'}: ${looks.join(' | ')}; crops ${cards.shots.join(', ') || 'none'}`);

  // (3) The 14px padding: one off-system-value lead for spacing, with the two common values next to it.
  const pad = of('off-system-value')[0] || { detail: { values: [] }, pages: [], shots: [], what: '' };
  const v = pad.detail.values[0] || { near: [] };
  ok('off-system value: the one 14px padding among 12px and 16px is one spacing lead that says where it is',
    pad.token === 'spacing' && pad.detail.values.length === 1 && v.value === '14px' && v.count === 1 && v.used_as === 'padding' && v.near.map(n => n.value).join() === '12px,16px' && v.near.every(n => n.count >= 5)
    && pad.pages.join() === '/billing.html' && /^Padding 14px is used 1 time, next to 12px \(\d+ times\) and 16px \(\d+ times\): on \/billing\.html$/.test(pad.what) && onDisk(pad),
    pad.what || 'no lead');

  // (4) The dropdowns: one native-custom-mix lead that names the pages of each kind.
  const mix = of('native-custom-mix')[0] || { detail: { native: { pages: [] }, custom: { pages: [] } }, shots: [], what: '' };
  ok('native and custom: a native <select> on one page and custom dropdowns on two is one lead that names the pages',
    mix.component === 'dropdown' && mix.detail.native.count === 1 && mix.detail.native.pages.join() === '/billing.html' && mix.detail.custom.count === 2 && mix.detail.custom.pages.join() === '/index.html,/plots.html'
    && mix.shots.length === 2 && onDisk(mix) && /Drawn by the browser: 1 on \/billing\.html.*Custom-built: 2 on \/index\.html, \/plots\.html/.test(mix.what),
    mix.what || 'no lead');

  // (5) The summary line, in consistency.json and under "## Design system" in consistency.md, and the
  // inventory behind it. Everything the file held before is still there.
  const ds = app.ds, tokens = ds.tokens || {};
  const count = (list, value) => ((list || []).find(t => t.value === value) || { count: 0 }).count;
  const SUMMARY = /^3 card styles, 1 button style, 1 input style, 1 pill style, \d+ spacing values \(1 off-system\), 2 dropdown kinds \(native and custom\)$/;
  const section = (app.md.split('## Design system')[1] || '').split('\n## ')[0];
  const versions = Object.fromEntries((ds.component_versions || []).map(c => [c.component, c]));
  const drop = (ds.native_custom || []).find(c => c.kind === 'dropdown') || { native: {}, custom: {} };
  ok('design system: the summary line reads as the pain map needs it, in consistency.json and consistency.md',
    SUMMARY.test(ds.summary || '') && section.includes('Copy this line into the pain map\'s **Design system** section:') && section.includes(`> ${ds.summary}`)
    && app.md.indexOf('## Design system') < app.md.indexOf('## Leads') && /consistency: 3 screen\(s\), .*3 lead\(s\)/.test(app.r.out) && app.r.out.includes(ds.summary),
    ds.summary);
  ok('design system: tokens with counts, off-system values, component versions and native vs custom are all in consistency.json',
    ['colors', 'spacing', 'radius', 'font_sizes', 'font_weights', 'shadows'].every(k => Array.isArray(tokens[k]) && tokens[k].length > 0 && tokens[k].every(t => typeof t.value === 'string' && t.count >= 1))
    && count(tokens.spacing, '14px') === 1 && count(tokens.spacing, '12px') >= 5 && count(tokens.spacing, '16px') >= 5 && count(tokens.radius, '8px') >= 5 && count(tokens.colors, '#1f2933') >= 5 && count(tokens.font_sizes, '14px') >= 5
    && (ds.off_system || []).length === 1 && ds.off_system[0].token === 'spacing' && ds.off_system[0].value === '14px' && ds.off_system[0].near.length === 2 && ds.off_system[0].pages.join() === '/billing.html'
    && (versions.card || {}).styles === 3 && versions.card.shots.length === 3 && versions.card.pages.length === 3 && (versions.button || {}).styles === 1 && (versions.input || {}).styles === 1 && (versions.pill || {}).styles === 1 && (versions.dropdown || {}).styles === 2
    && drop.native.count === 1 && drop.custom.count === 2
    && Array.isArray(app.json.inventory) && app.json.inventory.some(i => i.kind === 'card' && i.looks === 3) && app.json.screens.join() === PAGES.join(),
    `spacing ${(tokens.spacing || []).map(t => `${t.value} (${t.count})`).join(', ')}; versions ${(ds.component_versions || []).map(c => `${c.component} ${c.styles}`).join(', ')}`);

  // (6) The same app tidied up: one card style, one dropdown kind and 16px where the 14px was. No lead.
  ok('inventory: the tidy version of the app (one card style, one dropdown kind, an even spacing scale) gives no lead',
    clean.r.code === 0 && clean.leads.length === 0 && /^1 card style, 1 button style, 1 input style, 1 pill style, \d+ spacing values \(0 off-system\), 1 dropdown kind \(native\)$/.test(clean.ds.summary || '') && (clean.ds.off_system || []).length === 0
    && clean.json.screens.length === 3 && count((clean.ds.tokens || {}).spacing, '14px') === 0,
    `${say(clean.leads)}; ${clean.ds.summary}`);

  // (7) No false alarms: none of the 3 new kinds fires on the fixtures that were not built for them, or on
  // a busy app. Four runs at a time: each one opens its own browser.
  const others = [...['mini-app', 'visual-app', 'explore-app', 'gated-app', 'phone-app', 'owner-rules-app'].map(f => [f, `tests/fixtures/${f}/index.html`, '']),
    ['drift-app', 'tests/fixtures/drift-app/index.html', '#/library'],
    ['busy app', 'benchmarks/cases/s2-harvest-volunteers/app/index.html', '#/dashboard,#/shifts,#/shifts/s4,#/volunteers,#/settings,#/reports']];
  const loud = [];
  let ran = 0;
  for (let i = 0; i < others.length; i += 4) {
    await Promise.all(others.slice(i, i + 4).map(async ([name, target, routes]) => {
      const got = await inventory(target, routes);
      if (got.r.code !== 0 || !existsSync(join(got.o, 'consistency.json'))) return loud.push(`${name}: did not run (exit ${got.r.code})`);
      ran++;
      const fired = got.leads.filter(l => KINDS.includes(l.kind));
      if (fired.length) loud.push(`${name}: ${fired.map(l => `${l.kind} (${l.what.slice(0, 80)})`).join(', ')}`);
    }));
  }
  ok('inventory: no off-system-value, component-versions or native-custom-mix lead on the other fixtures or a busy app', loud.length === 0 && ran === others.length, loud.join(' | ') || `${ran - 1} fixtures and 7 busy screens`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let hasPw = false;
  try { createRequire(join(root, 'package.json'))('playwright'); hasPw = true; } catch {}
  const results = [];
  await inventoryTests((name, pass, note = '') => results.push({ name, pass, note }), { hasPw });
  for (const t of results) console.log(`${t.pass ? 'PASS' : 'FAIL'}  ${t.name}${t.note ? `  (${t.note})` : ''}`);
  const failed = results.filter(t => !t.pass).length;
  console.log(`\n${results.length - failed} of ${results.length} checks pass${hasPw ? '' : ' (Playwright not installed: browser checks skipped)'}`);
  process.exit(failed ? 1 : 0);
}

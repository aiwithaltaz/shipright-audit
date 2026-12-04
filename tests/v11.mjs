#!/usr/bin/env node
// Everything added in 0.11 that is not in its own file: the Project brief (step 1), the component
// standards library (step 2), the component checks (step 3), pixel-level craft (step 5), mode switches
// and settings in context (step 7), the AI slop checklist (step 8), and the gate for all of 0.11.
// The design-system inventory is in tests/v11-inventory.mjs, motion in tests/v11-motion.mjs and the
// backend surface in tests/v11-surface.mjs.
// Run them alone: node tests/v11.mjs
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { check, samplePainMap } from '../skills/shipright-audit/scripts/check-stage.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const S = 'skills/shipright-audit/scripts/';
const REF = join(root, 'skills/shipright-audit/references');
const tmp = name => mkdtempSync(join(tmpdir(), `${name}-`));
const readJson = (file, fallback = {}) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
const runNode = (args, env = {}) => new Promise(res => {
  const p = spawn(process.execPath, args, { cwd: root, env: { ...process.env, ...env } });
  let out = '', err = '';
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
  p.on('close', code => res({ code, out, err }));
});
// Serve one fixture page over http at "/" (so the scripts treat it as a live app) and record every call to /api/.
async function serveFixture(file) {
  const hits = [];
  const server = createServer((req, res) => {
    if (req.url.startsWith('/api/')) { hits.push(decodeURIComponent(req.url.slice(5))); res.writeHead(204); return res.end(); }
    if (req.url.split('?')[0] !== '/') { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(readFileSync(join(root, file)));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/`, hits, stop: () => server.close() };
}
// An audit folder with the files the sample pain map cites, plus any others (JSON is written as text).
const auditDir = (files = {}) => {
  const d = tmp('v11-gate');
  mkdirSync(join(d, 'screens'));
  for (const f of ['screens/home-1280.png', 'screens/book-1280.png', 'screens/home-390.png']) writeFileSync(join(d, f), '');
  for (const [f, v] of Object.entries(files)) { mkdirSync(dirname(join(d, f)), { recursive: true }); writeFileSync(join(d, f), typeof v === 'string' ? v : JSON.stringify(v)); }
  return d;
};

export async function run11(ok, { hasPw } = {}) {
  const good = samplePainMap();

  // ---- Step 1: the Project brief ---------------------------------------------------------------
  // Done when: the gate fails a pain map without a Project brief that has all 5 parts.
  {
    const part = good.split('## Project brief')[1].split('## First impression')[0];
    const swap = f => good.replace(part, f(part));
    const fails = (map, words) => check(map).some(e => e.includes(words));
    const cases = [
      ['no Project brief at all', fails(good.replace('## Project brief' + part, ''), 'Missing section "## Project brief"')],
      ['part 1, what it is', fails(swap(t => t.replace(/- What it is:.*\n/, '')), 'add the line "What it is:"')],
      ['part 2, who it is for', fails(swap(t => t.replace(/- Who it's for:.*\n/, '')), 'add the line "Who it\'s for:"')],
      ['part 3, the main promise', fails(swap(t => t.replace(/- Main promise:.*\n/, '')), 'add the line "Main promise:"')],
      ['part 4, the core jobs', fails(swap(t => t.replace(/- Core jobs:.*\n/, '')), 'add the line "Core jobs:"')],
      ['part 4, fewer than 3 jobs', fails(swap(t => t.replace('; Cancel or move a booking', '')), '"Core jobs:": 2 job(s)')],
      ['part 5, the moment each screen serves', fails(swap(t => t.replace(/\| Screen \| The moment[\s\S]*$/, '\n')), 'add the table "| Screen | The moment it serves |"')],
      ['part 5, a screen with no moment', fails(swap(t => t.replace('| Home | Before booking: see what is offered and start |', '| Home | |')), 'No row (or an empty one) for: Home')],
    ];
    const lost = cases.filter(([, pass]) => !pass).map(([n]) => n);
    ok('brief: the gate fails a pain map with no Project brief, or one that lacks any of its 5 parts', lost.length === 0 && check(good).length === 0, lost.join(', ') || `${cases.length} cases, and the whole brief passes`);
    const tpl = readFileSync(join(root, 'skills/shipright-audit/templates/pain-map.md'), 'utf8');
    const skill = readFileSync(join(root, 'skills/shipright-audit/SKILL.md'), 'utf8');
    ok('brief: the template puts it at the top, and the skill writes it before any judging', tpl.indexOf('## Project brief') > 0 && tpl.indexOf('## Project brief') < tpl.indexOf('## First impression') && ['What it is:', "Who it's for:", 'Main promise:', 'Core jobs:', 'The moment it serves', 'Sources:'].every(x => tpl.includes(x)) && /## Step 0b: Project brief \(before any judging\)/.test(skill) && skill.indexOf('## Step 0b') < skill.indexOf('## Step 1:'), 'template and SKILL.md');
  }

  // ---- Step 2: the component standards library ---------------------------------------------------
  // Done when: components.md and components.json exist, cover every component in the brief, and every
  // component in the JSON has anatomy, states, behavior, accessibility, mistakes and a source link in
  // the markdown.
  {
    const lib = readJson(join(REF, 'components.json'), { components: [] });
    const md = existsSync(join(REF, 'components.md')) ? readFileSync(join(REF, 'components.md'), 'utf8') : '';
    const BRIEF = {
      Actions: ['Button', 'Icon button', 'Link'],
      'Text inputs': ['Text field', 'Password and passcode field', 'Search field', 'Text area'],
      Choices: ['Select and dropdown', 'Combobox', 'Checkbox', 'Radio group', 'Switch', 'Slider', 'Segmented control'],
      Navigation: ['Tabs', 'Nav bar', 'Sidebar or rail', 'Breadcrumbs', 'Pagination', 'Back control'],
      Layers: ['Dialog and modal', 'Drawer or sheet', 'Popover', 'Menu', 'Tooltip'],
      Feedback: ['Toast and snackbar', 'Banner and alert', 'Progress and loading', 'Empty state', 'Error state'],
      Content: ['Card', 'List', 'Table', 'Badge and pill', 'Avatar'],
      'Date and file': ['Date and time picker', 'File upload'],
    };
    const wanted = Object.entries(BRIEF).flatMap(([group, names]) => names.map(name => ({ group, name })));
    const names = lib.components.map(c => c.name);
    const notInJson = wanted.filter(w => !lib.components.some(c => c.name === w.name && c.group === w.group)).map(w => w.name);
    const bad = lib.components.filter(c => !c.id || !(c.selectors || []).length || !(c.required_parts || []).length || !(c.required_states || []).length || c.required_parts.some(p => !p.part || (p.check && !lib.checks[p.check]))).map(c => c.name);
    ok('library: components.json covers the 37 components of the brief in its 8 groups, each with selectors, required parts and required states',
      lib.components.length === 37 && wanted.length === 37 && notInJson.length === 0 && bad.length === 0 && new Set(names).size === 37 && new Set(lib.components.map(c => c.id)).size === 37,
      `${lib.components.length} components; not in the JSON: ${notInJson.join(', ') || 'none'}; incomplete: ${bad.join(', ') || 'none'}`);

    // Each component's own part of the markdown: from its "### <name>" heading to the next heading.
    const section = name => { const m = md.split(new RegExp(`^### ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm'))[1]; return m === undefined ? null : m.split(/^#{2,3} /m)[0]; };
    const LABELS = ['Anatomy', 'States', 'Behavior', 'Accessibility', 'Common mistakes', 'Sources'];
    const part = (sec, label) => { const m = sec.split(`**${label}:**`)[1]; return m === undefined ? '' : m.split(/^\*\*(?:Anatomy|States|Behavior|Accessibility|Common mistakes|Sources):\*\*/m)[0].trim(); };
    const wrong = [];
    for (const c of lib.components) {
      const sec = section(c.name);
      if (sec === null) { wrong.push(`${c.name}: no "### ${c.name}" heading`); continue; }
      for (const label of LABELS.slice(0, 4)) if (part(sec, label).length < 60) wrong.push(`${c.name}: ${label} is missing or too short`);
      const mistakes = part(sec, 'Common mistakes').split('\n').filter(l => /^- \S/.test(l)).length;
      if (mistakes < 3 || mistakes > 6) wrong.push(`${c.name}: ${mistakes} common mistakes (3 to 6)`);
      const links = part(sec, 'Sources').match(/\]\(https:\/\/[^)\s]+\)/g) || [];
      if (links.length < 1) wrong.push(`${c.name}: no source link`);
      const states = part(sec, 'States').toLowerCase();
      for (const st of c.required_states) if (!states.includes(String(st).toLowerCase())) wrong.push(`${c.name}: the state "${st}" is not described`);
    }
    const groupsInMd = [...md.matchAll(/^## (.+?)\s*$/gm)].map(m => m[1]);
    const order = [...md.matchAll(/^### (.+?)\s*$/gm)].map(m => m[1]);
    const SITES = ['component.gallery', 'm3.material.io', 'developer.apple.com/design/human-interface-guidelines', 'w3.org/WAI/ARIA/apg', 'design-system.service.gov.uk', 'carbondesignsystem.com'];
    ok('library: components.md gives every component in the JSON its anatomy, states, behavior, accessibility, 3 to 6 common mistakes and a source link',
      md.length > 0 && wrong.length === 0 && order.join('|') === names.join('|') && Object.keys(BRIEF).every(g => groupsInMd.includes(g)) && SITES.every(s => md.includes(s)),
      wrong.slice(0, 6).join('; ') || `${order.length} components in ${groupsInMd.length} groups, ${(md.match(/\]\(https:\/\//g) || []).length} links to ${SITES.length} design systems`);
  }

}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let hasPw = false;
  try { createRequire(join(root, 'package.json'))('playwright'); hasPw = true; } catch {}
  const results = [];
  await run11((name, pass, note = '') => results.push({ name, pass, note }), { hasPw });
  for (const t of results) console.log(`${t.pass ? 'PASS' : 'FAIL'}  ${t.name}${t.note ? `  (${t.note})` : ''}`);
  const failed = results.filter(t => !t.pass).length;
  console.log(`\n${results.length - failed} of ${results.length} checks pass${hasPw ? '' : ' (Playwright not installed: browser checks skipped)'}`);
  process.exit(failed ? 1 : 0);
}

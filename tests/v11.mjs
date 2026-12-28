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
export async function run11(ok, { hasPw } = {}) {
  const good = readFileSync(new URL('./fixtures/old-pain-map.md', import.meta.url), 'utf8');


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

  // ---- Step 3: check every component -----------------------------------------------------------
  // Done when: a passcode field with no submit gives no-submit, a submit that changes nothing gives
  // silent-submit (with --use), a dialog with no close gives no-dialog-exit, a fully correct form gives
  // none, and no account password field is ever typed into.
  if (hasPw) {
    const comp = async (page, extra = []) => {
      const app = await serveFixture(`tests/fixtures/components-app/${page}.html`);
      const o = tmp('v11-components');
      const r = await runNode([S + 'components.mjs', app.url, ...extra, '--out', o]);
      app.stop();
      const j = readJson(join(o, 'components.json'), { leads: [{ kind: 'did not run', what: `exit ${r.code} ${r.err.slice(0, 200)}`, widths: [] }], use: { typed: [], not_typed: [] }, checked: [] });
      return { o, r, hits: app.hits, json: j, leads: j.leads, md: existsSync(join(o, 'components.md')) ? readFileSync(join(o, 'components.md'), 'utf8') : '' };
    };
    const say = leads => leads.map(l => `${l.kind} @${(l.widths || []).join('+')}: ${String(l.what).slice(0, 90)}`).join(' | ') || 'no lead';
    const typedHits = hits => hits.filter(h => /^typed=|^submit|^enter/.test(h));
    const [pass, silentOff, silentOn, dialog, goodOff, goodOn, login, toast] = await Promise.all([comp('passcode'), comp('silent'), comp('silent', ['--use']), comp('dialog'), comp('good'), comp('good', ['--use']), comp('login', ['--use']), comp('toast', ['--widths', '1280'])]);

    ok('components: a passcode field with no submit control and no Enter hint is 1 no-submit lead, with a crop, and nothing is typed without --use',
      pass.leads.length === 1 && pass.leads[0].id === 'U01' && pass.leads[0].kind === 'no-submit' && pass.leads[0].component === 'passcode-field' && /The "Access code" field has no submit control next to it, and no hint that Enter or autosave applies it/.test(pass.leads[0].what)
      && pass.leads[0].widths.join() === '1280,390' && !!pass.leads[0].shot && existsSync(join(pass.o, pass.leads[0].shot)) && typedHits(pass.hits).length === 0 && pass.json.use.fields_typed === 0 && /needs the owner's yes/.test((pass.json.use.not_typed[0] || {}).why || ''),
      `${say(pass.leads)}; page heard: ${pass.hits.join(' ') || 'nothing'}`);

    const sl = silentOn.leads[0] || {};
    ok('components: with --use, a submit that changes nothing is 1 silent-submit lead: the fake value is typed once, sent once, and the field is emptied again',
      silentOn.leads.length === 1 && sl.kind === 'silent-submit' && /After "shipright-test" was typed into the "Beta code" field and sent with the "Unlock" button, nothing visible changed in 3 seconds/.test(sl.what)
      && silentOn.hits.filter(h => h === 'submit=shipright-test').length === 1 && silentOn.hits.filter(h => h.startsWith('submit')).length === 1 && silentOn.hits.filter(h => h === 'typed=beta-code:14').length === 1 && silentOn.hits[silentOn.hits.length - 1] === 'typed=beta-code:0'
      && silentOn.json.use.fields_typed === 1 && silentOn.json.use.typed[0].emptied === true && silentOn.json.use.typed[0].changed === false && /\| \/ \| Beta code \| shipright-test \| the "Unlock" button \| nothing visible changed in 3 seconds \| yes \|/.test(silentOn.md),
      `${say(silentOn.leads)}; page heard: ${silentOn.hits.join(' ') || 'nothing'}`);
    ok('components: without --use the same page is not typed into and gives no lead',
      silentOff.leads.length === 0 && typedHits(silentOff.hits).length === 0 && silentOff.json.use.enabled === false && /this run had no `--use`/.test(silentOff.md), `${say(silentOff.leads)}; page heard: ${silentOff.hits.join(' ') || 'nothing'}`);

    const dl = dialog.leads[0] || {};
    ok('components: a dialog with no Close, Cancel or X is 1 no-dialog-exit lead, with a screenshot of the open dialog, and its own button is not pressed',
      dialog.leads.length === 1 && dl.kind === 'no-dialog-exit' && dl.component === 'dialog' && /The "Compare plans" dialog \(opened by "Compare plans"\) has no visible Close, Cancel or X: its only buttons are "Use the Team plan"/.test(dl.what)
      && !!dl.shot && existsSync(join(dialog.o, dl.shot)) && dialog.hits.includes('opened') && !dialog.hits.includes('picked'), `${say(dialog.leads)}; page heard: ${dialog.hits.join(' ') || 'nothing'}`);

    const kinds = goodOn.json.checked.map(c => c.component);
    ok('components: a fully correct form gives no lead, with and without --use, and every kind of component on it is listed',
      goodOff.leads.length === 0 && goodOn.leads.length === 0 && ['Button', 'Text field', 'Password and passcode field', 'Select and dropdown', 'Checkbox', 'Tabs', 'Dialog and modal', 'Table'].every(k => kinds.includes(k))
      && goodOn.json.use.fields_typed === 1 && /That code is not valid/.test(goodOn.json.use.typed[0].result) && goodOn.json.use.typed[0].changed === true && !goodOn.hits.includes('save') && typedHits(goodOff.hits).length === 0
      && /\| Component \| Where \| Parts missing \| States missing \|/.test(goodOn.md) && /\| Tabs \| \/ \(1 on one screen\) \| none measured \| none measured \|/.test(goodOn.md),
      `${say([...goodOff.leads, ...goodOn.leads])}; kinds: ${kinds.join(', ')}; typed: ${JSON.stringify(goodOn.json.use.typed).slice(0, 160)}`);

    // The proof: a sign-in page with an account password, a verification code, a card security code and
    // an API key. The page tells the server about every character typed into any field. With --use on,
    // it hears nothing, and the script names each field it left alone and why.
    const why = Object.fromEntries((login.json.use.not_typed || []).map(t => [t.field, t.why]));
    ok('components: an account password, a verification code, a card code and an API key field are never typed into, even with --use',
      login.r.code === 0 && login.hits.length === 0 && login.json.use.enabled === true && login.json.use.fields_typed === 0 && login.json.use.typed.length === 0
      && why.Password === 'an account password field' && /sign-in or verification code/.test(why['Verification code'] || '') && /card or bank/.test(why['Card security code'] || '') && /API key, token or secret/.test(why['API key'] || ''),
      `page heard: ${login.hits.join(' ') || 'nothing'}; left alone: ${JSON.stringify(why)}`);
    const src = readFileSync(join(root, S, 'components.mjs'), 'utf8');
    ok('components: the script types in one place only, one fixed fake value, and holds a limit of 5 fields an audit',
      (src.match(/page\.fill\(/g) || []).length === 2 && (src.match(/page\.fill\(sel, FAKE/g) || []).length === 1 && (src.match(/page\.fill\(sel, ''/g) || []).length === 1 && !/page\.(type|keyboard\.type|keyboard\.insertText)\(/.test(src) && /const FAKE = 'shipright-test', MAX_TYPED = 5\b/.test(src),
      'page.fill: once with the fake value, once to empty the field');

    const tl = toast.leads[0] || {};
    ok('components: a toast with no dismiss control that is still there after 8 seconds is 1 toast-no-dismiss lead',
      toast.leads.length === 1 && tl.kind === 'toast-no-dismiss' && /The toast "Note saved to your account" is still on screen after \d+ seconds and has no way to dismiss it/.test(tl.what) && tl.detail.seconds >= 8, say(toast.leads));

    // No false alarms: on the older fixtures and the 4 benchmark apps the component checks raise only
    // these leads. Each was checked by hand and is real: those apps have no hover style on their buttons
    // (no ":hover" rule in their CSS), and the explore fixture's Settings dialog has no button at all.
    const KNOWN = {
      'visual-app': ['no-hover-state'], 'explore-app': ['no-dialog-exit', 'no-hover-state'], 'phone-app': ['no-hover-state'], 'owner-rules-app': ['no-hover-state'],
      's2-harvest-volunteers': ['no-hover-state'], 's3-northwind-maintenance': ['no-hover-state'],
    };
    const targets = [...['mini-app', 'visual-app', 'explore-app', 'gated-app', 'phone-app', 'owner-rules-app', 'drift-app', 'labels-app', 'settings-app'].map(f => [f, `tests/fixtures/${f}/index.html`, []]),
      ['s1-pawsh-grooming', 'benchmarks/cases/s1-pawsh-grooming/app/index.html', []], ['s2-harvest-volunteers', 'benchmarks/cases/s2-harvest-volunteers/app/index.html', ['--routes', '#/dashboard,#/shifts,#/shifts/s4,#/volunteers,#/settings,#/reports']],
      ['s3-northwind-maintenance', 'benchmarks/cases/s3-northwind-maintenance/app/index.html', []], ['c7-ivc-app', 'benchmarks/cases/c7-ivc-app/app/index.html', []]];
    const sweep = [];
    for (let i = 0; i < targets.length; i += 4) sweep.push(...await Promise.all(targets.slice(i, i + 4).map(async ([name, page, extra]) => {
      const o = tmp('v11-sweep');
      const r = await runNode([S + 'components.mjs', page, ...extra, '--out', o]);
      return [name, readJson(join(o, 'components.json'), { leads: [{ kind: `did not run (exit ${r.code})` }] }).leads.map(l => l.kind).sort()];
    })));
    const loud = sweep.filter(([name, kinds]) => kinds.join() !== (KNOWN[name] || []).join()).map(([name, kinds]) => `${name}: ${kinds.join(', ') || 'none'} (expected ${(KNOWN[name] || []).join(', ') || 'none'})`);
    ok('components: no false alarms on 9 older fixtures and the 4 benchmark apps (only the leads checked by hand as real)', loud.length === 0, loud.join(' | ') || `${sweep.length} apps, ${sweep.reduce((n, [, k]) => n + k.length, 0)} real leads`);
  }


  // ---- Step 5: pixel-level craft -----------------------------------------------------------------
  // Done when: each check has a fixture that triggers it once and a clean fixture that triggers none.
  // (0 new leads on the older fixtures and the benchmark apps is checked in tests/run.mjs, section 19.)
  if (hasPw) {
    const CRAFT = ['off-grid', 'icon-size-mix', 'content-width', 'uneven-gaps'];
    const visual = async page => {
      const o = tmp('v11-pixel');
      const r = await runNode([S + 'visual.mjs', `tests/fixtures/pixel-app/${page}.html`, '--no-click', '--out', o]);
      const j = readJson(join(o, 'visual.json'), { leads: [{ kind: 'did not run', what: `exit ${r.code} ${r.err.slice(0, 200)}`, widths: [] }] });
      return { o, all: j.leads, leads: j.leads.filter(l => CRAFT.includes(l.kind) || l.kind === 'did not run') };
    };
    const say = leads => leads.map(l => `${l.kind} @${(l.widths || []).join('+')}: ${String(l.what).slice(0, 100)}`).join(' | ') || 'no lead';
    const [off, icons, narrow, long, gaps, clean] = await Promise.all(['off-grid', 'icons', 'narrow', 'long-lines', 'gaps', 'clean'].map(visual));
    const one = (run, kind) => run.leads.length === 1 && run.leads[0].kind === kind && !!run.leads[0].shot && existsSync(join(run.o, run.leads[0].shot));
    ok('off-grid: one card 4px right of the edge the others share is 1 lead, with a crop',
      one(off, 'off-grid') && /A block sits 4px right of the edge the 5 blocks around it share: section\.card "Order 1044/.test(off.leads[0].what) && off.leads[0].detail.off_px === 4 && off.leads[0].widths.join() === '1280,390', say(off.leads));
    ok('icon-size-mix: one 24px icon among four 20px icons in a toolbar is 1 lead',
      one(icons, 'icon-size-mix') && /Icons in one row of controls have different sizes: 4 are 20px, and "Link" is 24px/.test(icons.leads[0].what) && icons.leads[0].detail.sizes.join() === '20,20,24,20,20', say(icons.leads));
    ok('content-width: a working screen in a 392px column that scrolls on a 1280 screen is 1 lead, at 1280 only',
      one(narrow, 'content-width') && narrow.leads[0].detail.how === 'narrow column' && narrow.leads[0].detail.share === 31 && narrow.leads[0].widths.join() === '1280' && /sits in a column 392px wide, 31% of a 1280px desktop screen, with nothing beside it/.test(narrow.leads[0].what), say(narrow.leads));
    ok('content-width: text lines far over 90 characters are 1 lead, at 1280 only',
      one(long, 'content-width') && long.leads[0].detail.how === 'long lines' && long.leads[0].detail.chars_per_line > 120 && long.leads[0].widths.join() === '1280' && /Text lines run about \d+ characters wide/.test(long.leads[0].what), say(long.leads));
    ok('uneven-gaps: one gap of 24px among gaps of 16px between 6 cards is 1 lead that lists every gap',
      one(gaps, 'uneven-gaps') && gaps.leads[0].detail.gaps_px.join() === '16,16,24,16,16' && gaps.leads[0].detail.usual_px === 16 && gaps.leads[0].detail.odd_px === 24 && /16, 16, 24, 16, 16px\. One gap is 24px where the others are 16px/.test(gaps.leads[0].what), say(gaps.leads));
    ok('pixel craft: the clean page gives none (an indented quote, a card inset on both sides, one big round button, an arrow after a label, a gap that groups, lines of 62 characters)',
      clean.all.length === 0, say(clean.all));
    const crossed = [['off-grid', off], ['icons', icons], ['narrow', narrow], ['long-lines', long], ['gaps', gaps]].filter(([, run]) => run.leads.length !== 1).map(([n, run]) => `${n}: ${say(run.leads)}`);
    ok('pixel craft: each fixture triggers its own check and none of the other three', crossed.length === 0, crossed.join(' | ') || '5 fixtures, 1 lead each');
  }

  // ---- Step 7: mode switches and settings in context ------------------------------------------------
  // Done when: the gate requires a "Mode switches" row per mode found, and a fixture with 12 settings
  // above its Start button gives the lead.
  if (hasPw) {
    const visual = async (page, extra = []) => {
      const o = tmp('v11-mode');
      const r = await runNode([S + 'visual.mjs', `tests/fixtures/mode-app/${page}.html`, ...extra, '--no-click', '--out', o]);
      const j = readJson(join(o, 'visual.json'), { leads: [{ kind: 'did not run', what: `exit ${r.code} ${r.err.slice(0, 200)}`, widths: [] }], modes: [] });
      return { o, json: j, leads: j.leads, md: existsSync(join(o, 'visual.md')) ? readFileSync(join(o, 'visual.md'), 'utf8') : '' };
    };
    const say = leads => leads.map(l => `${l.kind} @${(l.widths || []).join('+')}: ${String(l.what).slice(0, 110)}`).join(' | ') || 'no lead';
    const [many, both, fine] = await Promise.all([visual('index'), visual('index', ['--routes', 'settings.html']), visual('ok')]);
    const ml = many.leads[0] || {};
    ok('settings in context: 12 settings above the Start button is 1 many-settings-before-action lead, with a crop',
      many.leads.length === 1 && ml.kind === 'many-settings-before-action' && /^12 settings sit above "Start", the screen's main action: 4 dropdowns, 4 checkboxes, 2 sliders, 2 number fields/.test(ml.what) && ml.detail.settings === 12 && ml.detail.action === 'Start' && !!ml.shot && existsSync(join(many.o, ml.shot)), say(many.leads));
    const inSet = both.leads.filter(l => l.kind === 'mode-in-settings');
    ok('mode switch: a "Test mode" switch that exists only on the Settings page is 1 mode-in-settings lead, and the mode is listed',
      both.leads.length === 2 && inSet.length === 1 && /^"Test mode" is switched only inside Settings\. On the screens where the user works, no control changes it/.test(inSet[0].what) && inSet[0].widths.join() === '1280,390' && !!inSet[0].shot && existsSync(join(both.o, inSet[0].shot))
      && both.json.modes.length === 1 && both.json.modes[0].mode === 'Test mode' && both.json.modes[0].only_in_settings === true && /## Mode switches seen[\s\S]*\| Test mode \| on, off \| off \| \/settings\.html \| yes \|/.test(both.md), `${say(both.leads)}; modes: ${JSON.stringify(both.json.modes)}`);
    ok('mode switch and settings: 3 settings above Start and a Live or Test control in the top bar give no lead, and the mode is still listed',
      fine.leads.length === 0 && fine.json.modes.length === 1 && fine.json.modes[0].mode === 'Live / Test' && fine.json.modes[0].current === 'Live' && fine.json.modes[0].only_in_settings === false, `${say(fine.leads)}; modes: ${JSON.stringify(fine.json.modes)}`);
  }
  // ---- Step 8: the AI slop checklist ---------------------------------------------------------------
  // Done when: a "slop" fixture page scores 6 or more hits and a crafted fixture scores 1 or fewer.
  if (hasPw) {
    const visual = async page => {
      const o = tmp('v11-slop');
      const r = await runNode([S + 'visual.mjs', `tests/fixtures/slop-app/${page}.html`, '--no-click', '--out', o]);
      const j = readJson(join(o, 'visual.json'), { leads: [{ kind: 'did not run', what: `exit ${r.code} ${r.err.slice(0, 200)}` }], slop: { signs: -1, hits: [], line: 'did not run' } });
      return { json: j, slop: j.slop || { signs: -1, hits: [], line: 'no slop in visual.json' }, md: existsSync(join(o, 'visual.md')) ? readFileSync(join(o, 'visual.md'), 'utf8') : '' };
    };
    const [bad, crafted] = await Promise.all([visual('index'), visual('crafted')]);
    const signs = bad.slop.hits.map(h => h.sign);
    ok('slop: the slop page scores 6 or more of the 10 signs, each named with what was seen',
      bad.slop.signs >= 6 && bad.slop.of === 10 && ['purple-gradient', 'emoji-icons', 'glass-blur', 'all-centered', 'identical-cards', 'hype-copy'].every(x => signs.includes(x)) && bad.slop.hits.every(h => h.what && h.pages.length === 1)
      && new RegExp(`^${bad.slop.signs} of 10 slop signs: a purple-to-blue gradient`).test(bad.slop.line) && /hype copy \("Unlock the power of", "Supercharge"/.test(bad.slop.line), bad.slop.line);
    ok('slop: the crafted page scores 1 or fewer', crafted.slop.signs >= 0 && crafted.slop.signs <= 1 && /^[01] of 10 slop signs/.test(crafted.slop.line), crafted.slop.line);
    ok('slop: the count is written to visual.md, and leads.mjs makes it 1 lead',
      bad.md.includes(`## Generic look`) && bad.md.includes(`**${bad.slop.line}.**`) && crafted.md.includes('**0 of 10 slop signs.**')
      && !bad.json.leads.some(l => /slop|gradient|emoji|hype|pill|blob|glass|centered/.test(l.kind)) && crafted.json.leads.length === 0, `slop page leads: ${bad.json.leads.map(l => l.kind).join(', ') || 'none'}; crafted leads: ${crafted.json.leads.map(l => l.kind).join(', ') || 'none'}`);
  }
  // ---- Re-check mode reads the 0.11 leads -----------------------------------------------------------
  // A pain that came from a component lead (U##) gets its verdict from the scripts in a re-check, like
  // any other: Fixed when the lead is gone, Still there when it is measured again.
  if (hasPw) {
    const base = tmp('v11-recheck');
    const page = (name, file) => { mkdirSync(join(base, name)); writeFileSync(join(base, name, 'index.html'), readFileSync(join(root, 'tests/fixtures/components-app', file))); return join(base, name, 'index.html'); };
    const v1 = page('v1', 'passcode.html'), v2 = page('v2', 'good.html'), v3 = page('v3', 'dialog.html');
    const folder = (group, date) => { const d = join(base, group, `${date}-recheck11-app`); mkdirSync(d, { recursive: true }); return d; };
    const old = folder('old', '2026-11-20'), fixed = folder('fixed', '2026-12-04'), same = folder('same', '2026-12-04'), added = folder('added', '2026-12-04');
    for (const [target, dir] of [[v1, old], [v2, fixed], [v1, same], [v3, added]]) { await runNode([S + 'crawl.mjs', target, '--audit', dir]); await runNode([S + 'components.mjs', target, '--audit', dir]); }
    const lead = (readJson(join(old, 'components/components.json'), { leads: [] }).leads || [])[0] || { id: 'none', kind: 'none', what: 'components.mjs gave no lead', shot: 'none.png' };
    const row = `| P01 | ${String(lead.what).replace(/\|/g, '/')} | Home, components/${lead.shot} | Everyone | Component: Text field | 3 | no submit control | Found |`;
    writeFileSync(join(old, 'pain-map.md'), good.replace(/(## Pains\n\|[^\n]*\n\|[^\n]*\n)[\s\S]*?(\n\n## Missing)/, `$1${row}$2`) + `\n## Script leads\n| Lead | Check | Decision |\n|---|---|---|\n| ${lead.id} | ${lead.kind} | P01 |\n`);
    const recheck = async dir => { const r = await runNode([S + 'recheck.mjs', dir === fixed ? v2 : dir === added ? v3 : v1, '--audit', dir, '--recheck', old]); return { r, json: readJson(join(dir, 'recheck.json'), { pains: [] }), md: existsSync(join(dir, 'recheck.md')) ? readFileSync(join(dir, 'recheck.md'), 'utf8') : '' }; };
    const a = await recheck(fixed), b = await recheck(same), c = await recheck(added);
    const verdict = x => ((x.json.pains || [])[0] || {}).verdict || `none (exit ${x.r.code} ${x.r.err.trim().slice(0, 120)})`;
    ok('recheck: a pain from a component lead (U##) is Fixed when the lead is gone and Still there when it is measured again',
      lead.kind === 'no-submit' && verdict(a) === 'Fixed' && /^1 of 1 fixed, 0 new/.test(a.md) && /U01 \(no-submit\) is not measured any more/.test(a.md) && verdict(b) === 'Still there' && /^0 of 1 fixed, 0 new/.test(b.md), `${lead.id} ${lead.kind}: ${verdict(a)}, then ${verdict(b)}`);
    ok('recheck: a new component problem (a dialog with no way out) is listed under New, with its screenshot',
      verdict(c) === 'Fixed' && /^1 of 1 fixed, 1 new/.test(c.md) && /## New[\s\S]*\| U01 \| no-dialog-exit \| The "Compare plans" dialog[^|]*\| `components\/U01-[^`]+\.png` \|/.test(c.md), c.md.split('\n')[0] || `exit ${c.r.code}`);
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

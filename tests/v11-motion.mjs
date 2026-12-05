#!/usr/bin/env node
// The motion checks added in 0.11 (brief step 6): explore.mjs records how each dialog, drawer, panel,
// menu and tab appears and goes, and reports 6 leads: motion-abrupt, motion-slow, motion-linear,
// motion-jank, motion-layout and motion-inconsistent. The app is compared with references/motion.md.
// Run them alone: node tests/v11-motion.mjs
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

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
const KINDS = ['motion-abrupt', 'motion-slow', 'motion-linear', 'motion-jank', 'motion-layout', 'motion-inconsistent'];
// Run explore.mjs on one page and keep its motion leads and its motion list.
async function explore(page, extra = []) {
  const o = tmp('v11-motion');
  const r = await runNode([S + 'explore.mjs', page, ...extra, '--out', o]);
  const json = readJson(join(o, 'explore.json'), { leads: [{ kind: 'motion-abrupt', what: `did not run: exit ${r.code} ${r.err.trim().split('\n').pop().slice(0, 160)}` }], motion: [] });
  return { o, r, json, motion: json.motion || [], leads: (json.leads || []).filter(l => KINDS.includes(l.kind)), md: existsSync(join(o, 'explore.md')) ? readFileSync(join(o, 'explore.md'), 'utf8') : '' };
}
// A few at a time. The pages that time the main thread run alone, so another browser cannot slow them.
async function inTurns(list, n, fn) {
  const out = [];
  for (let i = 0; i < list.length; i += n) out.push(...await Promise.all(list.slice(i, i + n).map(fn)));
  return out;
}
const say = leads => leads.map(l => `${l.kind}: ${l.what.slice(0, 90)}`).join(' | ') || 'no motion lead';
const only = (x, kind) => x.leads.length === 1 && x.leads[0].kind === kind && /^E\d+$/.test(x.leads[0].id);

export async function motionTests(ok, { hasPw } = {}) {
  {
    const read = f => readFileSync(join(root, f), 'utf8');
    const skill = read('skills/shipright-audit/SKILL.md'), craft = read('skills/shipright-audit/references/visual-craft.md'), agents = read('AGENTS.md');
    ok('motion: the skill and the visual-craft lens (V26) name the 6 motion leads, the Motion table and the new rules (700ms or blocking, loops, one piece, no system)',
      KINDS.every(k => skill.includes(`**${k}**`)) && /`## Motion` table in `explore\.md`/.test(skill) && /over 700ms as the answer to a click, or it blocks the next action: never for length alone/.test(skill) && /loops like a shimmer or a spinner are fine/.test(skill)
      && /a box that resizes as one piece is fine/.test(skill) && /more than 2 easing curves move things, or the durations follow no system/.test(skill) && /Read `references\/motion\.md`/.test(skill) && /reduce motion/.test(skill) && !/over 500ms/.test(skill)
      && /## V26\. Motion explains/.test(craft) && KINDS.every(k => craft.includes('`' + k + '`')) && /`references\/motion\.md`/.test(craft) && !/over 500ms/.test(craft)
      && KINDS.every(k => agents.includes('`' + k + '`')) && /references\/motion\.md/.test(agents) && !/over 500ms/.test(agents), 'SKILL.md Step 5, visual-craft.md V26, AGENTS.md');
    // references/motion.md: what premium motion looks like, in ShipRight's own words, as a guide.
    const file = join(root, 'skills/shipright-audit/references/motion.md'), guide = existsSync(file) ? readFileSync(file, 'utf8') : '';
    const marks = [/one strong ease-out curve/i, /one spring for presses/i, /hover and selection pills that slide/i, /boxes that resize as one piece/i, /menus that open from where they hang/i, /fades in, drops a few pixels and grows/i, /content swaps with a soft blur fade/i, /staggered rises/i, /about 30ms apart/i, /skeleton shimmer, then reveal/i, /reduced motion respected/i];
    const rows = guide.split('\n').filter(l => /^\| \d \|/.test(l));
    ok('motion.md: the 9 marks of premium motion (ease-out curve, press spring, sliding pills, one-piece resize, menus from their edge, blur-fade swaps, 30ms stagger, skeleton then reveal, reduced motion)',
      marks.every(re => re.test(guide)) && rows.length === 9 && rows.every(l => l.split('|').length === 6 && l.split('|')[2].trim().length > 10 && l.split('|').slice(3, 5).every(c => c.trim().length > 40)), `${marks.filter(re => !re.test(guide)).length} mark(s) missing, ${rows.length} row(s)`);
    ok('motion.md: it is a guide, not the only correct style, it says what the script measures (all 6 leads and reduced-motion) and a missing mark is not a pain',
      /\*\*It is a guide, not the only correct style\.\*\*/.test(guide) && [...KINDS, 'reduced-motion'].every(k => guide.includes('| `' + k + '` |')) && /over 700ms/.test(guide) && /blocks the next action/.test(guide) && /Linear is for loops/.test(guide)
      && /A missing mark is not a pain/.test(guide) && /Do not call another style wrong/.test(guide) && /Do not flag a duration for being long/.test(guide) && (guide.match(/\]\(https:\/\/[^)\s]+\)/g) || []).length >= 5 && /own words/.test(guide) && guide.split('\n').length < 120, `${guide.split('\n').length} lines`);
  }
  if (!hasPw) return;
  const F = 'tests/fixtures/motion-app/';
  const narrow = ['--widths', '1280'];
  // The dialog that pops in runs at both widths, as an audit does. Motion is recorded at 1280 only.
  const [abrupt, slow, linear, layout, quiet, unhurried, blocks, curves, durations, scattered, loops, onepiece, premium] = await inTurns(
    [['abrupt.html', []], ...['slow', 'linear', 'layout', 'quiet', 'unhurried', 'blocks', 'curves', 'durations', 'scattered', 'loops', 'onepiece', 'premium'].map(p => [`${p}.html`, narrow])], 3, ([page, extra]) => explore(F + page, extra));
  const good = await explore(F + 'good.html', narrow), jank = await explore(F + 'jank.html', narrow);
  const row = (x, control) => x.motion.find(m => m.control === control) || { appear: {}, disappear: null, long_tasks_ms: [] };
  const recorded = x => x.motion.map(m => `${m.control} (${m.opened}, ${m.appear.duration_ms}ms)`).join(', ');

  // (1) Each bad page is bad in one way: exactly 1 lead of its kind, and none of the others.
  let d = (abrupt.leads[0] || {}).detail || {};
  ok('motion-abrupt: a dialog that appears and disappears with no transition is 1 lead, and no other motion lead',
    only(abrupt, 'motion-abrupt') && /^Opening "Shortcuts" shows the dialog at once and closing it hides it at once: no transition runs either way\. A fade or a slide of 150 to 300ms/.test(abrupt.leads[0].what)
    && d.control === 'Shortcuts' && d.opened === 'dialog' && abrupt.leads[0].widths.join() === '1280' && !/wide only/.test(abrupt.leads[0].what) && !!abrupt.leads[0].shot && existsSync(join(abrupt.o, abrupt.leads[0].shot)), say(abrupt.leads));
  d = (slow.leads[0] || {}).detail || {};
  ok('motion-slow: a panel that takes 900ms (over 700ms after a click) is 1 lead, and no other motion lead',
    only(slow, 'motion-slow') && /^Opening "Filters" slides the panel in over 900ms, and closing it takes 900ms\. Over 700ms is a long wait after a click: most UI transitions run 150 to 300ms\.$/.test(slow.leads[0].what)
    && d.duration_ms === 900 && d.easing === 'ease-out' && d.properties.join() === 'opacity,transform' && d.opened === 'panel' && d.why === 'over 700ms' && d.blocks === false, say(slow.leads));
  // Length alone is not the lead: 600ms that takes clicks all the way is fine (it was a lead when the limit was 500ms).
  const un = row(unhurried, 'Shifts');
  ok('motion-slow: a panel that takes 600ms and takes clicks all the way gives no motion lead',
    unhurried.r.code === 0 && unhurried.leads.length === 0 && un.opened === 'panel' && un.appear.duration_ms === 600 && un.appear.blocks === false && un.disappear && un.disappear.duration_ms === 600 && un.disappear.blocks === false, `${say(unhurried.leads)}; ${recorded(unhurried)}`);
  d = (blocks.leads[0] || {}).detail || {};
  ok('motion-slow: a dialog that takes 600ms and takes no click until it ends blocks the next action: 1 lead, and no other motion lead',
    only(blocks, 'motion-slow') && /^Opening "Sharing" (fades|slides) the dialog in over 600ms, and for that time nothing in it can be clicked: the next action has to wait\. Let clicks through from the first frame, or keep the transition to 150 to 300ms\.$/.test(blocks.leads[0].what)
    && d.direction === 'open' && d.duration_ms === 600 && d.why === 'blocks the next action' && d.blocks === true && d.opened === 'dialog' && row(blocks, 'Sharing').appear.blocks === true && row(blocks, 'Sharing').disappear.blocks === false, say(blocks.leads));
  d = (linear.leads[0] || {}).detail || {};
  ok('motion-linear: a drawer that slides 300px from A to B with linear easing is 1 lead, and no other motion lead',
    only(linear, 'motion-linear') && /^Opening "Sections" moves the drawer \d+px at one constant speed \(linear easing\) over 300ms, and closing it does the same\. Linear suits a loop \(a spinner, a shimmer\)\./.test(linear.leads[0].what) && /ease-out suits what enters/.test(linear.leads[0].what)
    && d.easing === 'linear' && d.duration_ms === 300 && d.properties.join() === 'transform' && parseFloat(d.moved) >= 270 && parseFloat(d.moved) <= 300 && d.opened === 'drawer', say(linear.leads));
  // Linear is fine for loops: a band that fills the panel and drifts 28px 3 times at constant speed
  // (1200ms in all), a skeleton shimmer and a spinner. Not linear, and not slow either.
  ok('motion-linear: a panel with a band that drifts 3 times at constant speed, a shimmer and a spinner gives no motion lead (loops may be linear)',
    loops.r.code === 0 && loops.leads.length === 0 && row(loops, 'Queue').opened === 'panel' && row(loops, 'Queue').appear.duration_ms === 200 && row(loops, 'Queue').appear.properties.join() === 'opacity', `${say(loops.leads)}; ${recorded(loops)}`);
  d = (jank.leads[0] || {}).detail || {};
  ok('motion-jank: a dialog that blocks the page for 120ms while it animates in is 1 lead, and no other motion lead',
    only(jank, 'motion-jank') && /^Opening "Activity" blocks the page for \d+ms while the dialog is animating\. A task over 50ms drops frames/.test(jank.leads[0].what)
    && d.long_task_ms >= 100 && d.long_task_ms <= 600 && d.duration_ms === 300 && d.opened === 'dialog' && row(jank, 'Activity').long_tasks_ms[0] === d.long_task_ms, say(jank.leads));
  d = (layout.leads[0] || {}).detail || {};
  ok('motion-layout: a side panel that animates its width and squeezes the list next to it is 1 lead, and no other motion lead',
    only(layout, 'motion-layout') && /^Opening "Shelves" animates width, and that pushes other content around on every frame: .* squeezed or shoved sideways, up to 2\d\dpx\. A box that resizes as one piece is fine\./.test(layout.leads[0].what)
    && d.properties.join() === 'width' && d.easing === 'ease-out' && d.duration_ms === 250 && /^\d+ piece\(s\) of other content, up to 2\d\dpx$/.test(d.moved || ''), say(layout.leads));
  // A box may change size as one piece: a section that unfolds (the list after it moves down), and a
  // dialog that grows from 260 by 140 to 460 by 300 around its center.
  const fold = row(onepiece, 'Delivery details'), grow = row(onepiece, 'Label');
  ok('motion-layout: a section that unfolds and a dialog that grows as one piece give no motion lead (a size may animate when nothing is pushed around)',
    onepiece.r.code === 0 && onepiece.leads.length === 0 && fold.appear.properties.join() === 'grid-template-rows' && fold.appear.duration_ms === 250 && grow.opened === 'dialog' && grow.appear.properties.includes('width') && grow.appear.properties.includes('height'), `${say(onepiece.leads)}; ${recorded(onepiece)}`);

  // (1b) No system. Curves: 3 things move on 3 curves, all in 200ms. Durations: 3 dialogs on one curve
  // open in 180, 260 and 340ms. And 5 different durations when one kind of thing uses more than one.
  d = (curves.leads[0] || {}).detail || {};
  ok('motion-inconsistent: a drawer, a panel and a dialog that move on 3 different easing curves are 1 lead, and no other motion lead',
    only(curves, 'motion-inconsistent') && /^Things move on 3 different easing curves: /.test(curves.leads[0].what) && ['cubic-bezier(0.4,0,0.2,1) ("Sections")', 'ease-out ("Filters")', 'ease-in-out ("Shortcuts")'].every(t => curves.leads[0].what.includes(t))
    && /More than 2 reads as no system/.test(curves.leads[0].what) && !/durations/.test(curves.leads[0].what) && d.why.join() === 'more than 2 easing curves for movement' && d.easings.length === 3 && curves.leads[0].widths.join() === '1280', say(curves.leads));
  d = (durations.leads[0] || {}).detail || {};
  ok('motion-inconsistent: 3 dialogs on one curve that open in 180, 260 and 340ms are 1 lead, and no other motion lead',
    only(durations, 'motion-inconsistent') && /^The durations follow no system: dialogs open over 3 different durations \(180ms for "Legend", 260ms for "Sizes", 340ms for "Credits"\)\. A few set durations, the same for the same kind of thing, are enough\.$/.test(durations.leads[0].what)
    && d.why.join() === 'durations with no system' && d.easings.length === 1 && d.durations.open.map(x => x.ms).join() === '180,260,340' && d.durations.close.map(x => x.ms).join() === '200', say(durations.leads));
  d = (scattered.leads[0] || {}).detail || {};
  ok('motion-inconsistent: 2 dialogs, 2 drawers and a panel that open over 5 different durations are 1 lead, and no other motion lead',
    only(scattered, 'motion-inconsistent') && /^The durations follow no system: things open over 5 different durations \(150ms for "Legend", 200ms for "Scale", 250ms for "Stops", 300ms for "Notes", 350ms for "Layers"\)\./.test(scattered.leads[0].what)
    && d.durations.open.length === 5 && d.durations.close.length === 1, say(scattered.leads));

  // (2) The well-made dialog (200ms ease-out, transform and opacity, both ways) gives none of the 6.
  const g = row(good, 'Shortcuts');
  ok('motion: a dialog with a 200ms ease-out transform and opacity transition gives no motion lead',
    good.r.code === 0 && good.leads.length === 0 && good.motion.length === 1 && g.opened === 'dialog' && g.appear.animated === true && g.disappear && g.disappear.animated === true, `${say(good.leads)}; ${good.motion.length} thing(s) recorded`);
  // The style of references/motion.md passes its own audit: one curve, a press spring, a sliding
  // pill, a menu from its corner, a blur-fade tab, a skeleton and rows that rise 30ms apart.
  const sys = premium.json.motion_system || { easings: [], durations: { open: [], close: [] } };
  ok('motion: the style of references/motion.md (one curve, press spring, sliding pill, menu from its corner, blur-fade swap, 30ms stagger, skeleton) gives no motion lead',
    premium.r.code === 0 && premium.leads.length === 0 && row(premium, 'Sort').opened === 'menu' && row(premium, 'Sort').appear.duration_ms === 150 && row(premium, 'New trip').opened === 'dialog' && row(premium, 'New trip').appear.duration_ms === 250
    && row(premium, 'Done').opened === 'tab' && row(premium, 'Done').appear.properties.includes('filter') && sys.easings.length === 1 && sys.easings[0].curve === 'cubic-bezier(0.16,1,0.3,1)', `${say(premium.leads)}; ${recorded(premium)}; curves: ${sys.easings.map(e => e.curve).join(', ')}`);

  // (3) explore.json lists everything recorded, leads or not, and explore.md shows it as a table.
  const near = (n, want) => Math.abs(n - want) <= 10;
  const a = row(abrupt, 'Shortcuts'), sl = row(slow, 'Filters'), li = row(linear, 'Sections'), la = row(layout, 'Shelves');
  ok('motion: explore.json lists what was recorded (200ms ease-out for the well-made dialog) and explore.md has a Motion table with the curves and durations in use',
    near(g.appear.duration_ms, 200) && near(g.disappear.duration_ms, 200) && g.appear.easing === 'ease-out' && g.appear.properties.join() === 'opacity,transform' && g.width === 1280 && g.page === '/good.html' && g.long_tasks_ms.length === 0
    && a.appear.animated === false && a.appear.duration_ms === 0 && a.disappear && a.disappear.animated === false
    && sl.appear.duration_ms === 900 && sl.disappear && sl.disappear.duration_ms === 900 && li.appear.easing === 'linear' && la.appear.properties.join() === 'width' && la.opened === 'panel'
    && /## Motion\n\n.*references\/motion\.md.*\n\n\| Page \| Control \| Opened \| Appears \| Disappears \| Long tasks \|\n\| --- \| --- \| --- \| --- \| --- \| --- \|\n\| \/good\.html \| Shortcuts \| dialog \| 200ms ease-out \(opacity, transform\) \| 200ms ease-out \(opacity, transform\) \| none \|\n\nCurves that move things: ease-out \(1\)\. Durations when opening: 200ms \(1\)\. When closing: 200ms \(1\)\./.test(good.md)
    && /\| \/abrupt\.html \| Shortcuts \| dialog \| at once \| at once \| none \|/.test(abrupt.md) && JSON.stringify(good.json.motion_system) === '{"easings":[{"curve":"ease-out","controls":["Shortcuts"]}],"durations":{"open":[{"ms":200,"controls":["Shortcuts"]}],"close":[{"ms":200,"controls":["Shortcuts"]}]}}',
    `good: ${JSON.stringify(g.appear)} / ${JSON.stringify(g.disappear)}; abrupt: ${JSON.stringify(a.appear)}; system: ${JSON.stringify(good.json.motion_system)}`);

  // (4) What must stay quiet: a menu that pops in, a drawer that animates left over the page and pushes
  // nothing, a backdrop that fades with linear easing, a dot that pulses without end, tabs that switch at once.
  const q = c => row(quiet, c);
  ok('motion: a menu that pops in, a drawer that animates left over the page, a linear fade, an endless pulse and tabs give no motion lead',
    quiet.r.code === 0 && quiet.leads.length === 0 && q('Order').opened === 'menu' && q('Order').appear.animated === false && q('Sections').opened === 'drawer' && q('Sections').appear.properties.includes('left') && q('Sections').appear.duration_ms === 250 && q('Captions').opened === 'tab',
    `${say(quiet.leads)}; recorded: ${quiet.motion.map(m => `${m.control} (${m.opened})`).join(', ')}`);

  // (5) The long-task check is steady: 2 more runs each of the janky page and of the well-made one.
  const again = [];
  for (const page of ['jank.html', 'good.html', 'jank.html', 'good.html']) again.push({ page, x: await explore(F + page, narrow) });
  ok('motion-jank: 2 more runs give the lead on the janky page each time, and nothing on the well-made page',
    again.every(({ page, x }) => page === 'jank.html' ? only(x, 'motion-jank') : x.r.code === 0 && x.leads.length === 0), again.map(({ page, x }) => `${page}: ${say(x.leads)}`).join(' · '));

  // (6) None of the 6 kinds fires on the fixtures that were not built for them. The leads that stay are
  // real and all of one kind: a plain <dialog> with no transition, opened and closed at once, on 3 fixtures.
  const pops = name => new RegExp(`^motion-abrupt: Opening "${name}" shows the dialog at once and closing it hides it at once`);
  const KNOWN = { 'explore-app': [pops('Settings')], 'rail-app': [pops('Projects'), pops('Library'), pops('Reports')], 'button-cards-app': [pops('View')] };
  const old = ['mini-app', 'visual-app', 'explore-app', 'gated-app', 'phone-app', 'owner-rules-app', 'drift-app', 'shift-app', 'rail-app', 'button-cards-app'];
  const runs = await inTurns(old, 3, async f => ({ f, x: await explore(`tests/fixtures/${f}/index.html`) }));
  const loud = [], real = [];
  for (const { f, x } of runs) {
    const known = KNOWN[f] || [], lines = x.leads.map(l => `${l.kind}: ${l.what}`);
    const extra = lines.filter(t => !known.some(re => re.test(t))), missing = known.filter(re => !lines.some(t => re.test(t)));
    if (x.r.code !== 0 || extra.length || missing.length || lines.length !== known.length) loud.push(`${f}: ${x.r.code !== 0 ? `exit ${x.r.code} ` : ''}${extra.map(t => t.slice(0, 80)).join(', ')}${missing.length ? ` (the known real lead is missing)` : ''}`);
    else if (known.length) real.push(`${f}: ${x.leads[0].kind}`);
  }
  ok('motion: no motion lead on 10 older fixtures, apart from the known real ones (the plain <dialog> of explore-app, rail-app and button-cards-app pops in and out)', loud.length === 0 && real.length === 3, loud.join(' | ') || `known real: ${real.join(', ')}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let hasPw = false;
  try { createRequire(join(root, 'package.json'))('playwright'); hasPw = true; } catch {}
  const results = [];
  await motionTests((name, pass, note = '') => results.push({ name, pass, note }), { hasPw });
  for (const t of results) console.log(`${t.pass ? 'PASS' : 'FAIL'}  ${t.name}${t.note ? `  (${t.note})` : ''}`);
  const failed = results.filter(t => !t.pass).length;
  console.log(`\n${results.length - failed} of ${results.length} checks pass${hasPw ? '' : ' (Playwright not installed: browser checks skipped)'}`);
  process.exit(failed ? 1 : 0);
}

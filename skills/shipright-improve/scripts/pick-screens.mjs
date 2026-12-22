#!/usr/bin/env node
// Suggest the 3 screens to redesign first: the ones the core jobs use most, weighted by how bad their pains are.
// Usage: node <skill>/scripts/pick-screens.mjs <improve folder>
//        node <skill>/scripts/pick-screens.mjs <improve folder> --choose "Home, Chat, Library"
//        node <skill>/scripts/pick-screens.mjs --audit <audit folder>      (look only, writes nothing)
// Reads the audit's pain map (Screens, Task walks, Pains) and every walk.json.
//   steps  how many times a core job has the user on this screen (each recorded step of a walk, start
//          included). A job walked by hand has no walk.json: each screen its Task walks row names is 1 step.
//   pains  Blocker 8, Major 4, Minor 1, Polish 0.25
//   score  (1 + steps) x (1 + pains)
// --choose writes the owner's 3 screens into improve.json, each with its audit screenshots and its pains:
// the scripts after this one work from that list. The names are the ones in the audit's Screens table.
// Exit 0 ran, 2 usage.
import { readAudit, readImprove, loose, isFile, SEVERITY } from './read-audit.mjs';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const flag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const stop = msg => { console.error(`pick-screens: ${msg}`); process.exit(2); };
const folder = args.find((a, i) => !a.startsWith('--') && !['--choose', '--audit'].includes(args[i - 1]));
const auditOnly = flag('--audit');
if (!folder && !auditOnly) stop('usage: node <skill>/scripts/pick-screens.mjs <improve folder> [--choose "Home, Chat, Library"] | --audit <audit folder>');
if (auditOnly && !isFile(join(resolve(auditOnly), 'pain-map.md'))) stop(`${auditOnly} has no pain-map.md.`);
const improve = folder ? readImprove(folder, 'pick-screens') : null;
const audit = readAudit(improve ? improve.info.audit : resolve(auditOnly));
if (!audit.screens.length) stop(`the Screens table of ${audit.dir}/pain-map.md has no rows.`);

const WEIGHT = { 4: 8, 3: 4, 2: 1, 1: 0.25 };
const stats = new Map(audit.screens.map(s => [s.name, { screen: s, steps: 0, jobs: new Set(), pains: audit.pains.filter(p => p.screens.includes(s.name)) }]));
let lost = 0;
for (const w of audit.walks) for (const step of w.steps) {
  const at = stats.get(step.screen);
  if (at) { at.steps++; at.jobs.add(w.task); } else lost++;
}
const walked = new Set(audit.walks.map(w => loose(w.task)));
for (const t of audit.tasks) {
  if (walked.has(loose(t.task))) continue;
  for (const x of stats.values()) if (` ${loose(t.text)} `.includes(` ${x.screen.plain} `) || x.screen.cited.some(c => t.text.includes(c))) { x.steps++; x.jobs.add(t.task); }
}
const jobs = new Set([...audit.walks.map(w => loose(w.task)), ...audit.tasks.map(t => loose(t.task))]).size;
const painText = pains => [4, 3, 2, 1].map(n => pains.filter(p => p.severity === n)).filter(l => l.length).map(l => `${l.length} ${SEVERITY[l[0].severity]} (${l.map(p => p.id).join(', ')})`).join(', ') || 'no pains';
const ranked = [...stats.values()].map(x => ({ ...x, score: (1 + x.steps) * (1 + x.pains.reduce((n, p) => n + (WEIGHT[p.severity] || 0), 0)) }))
  .sort((a, b) => b.score - a.score || b.steps - a.steps);
const why = x => `${x.steps} core-job step${x.steps === 1 ? '' : 's'} in ${x.jobs.size} of ${jobs} task walks; ${painText(x.pains)}`;
const entry = x => ({ name: x.screen.name, slug: x.screen.slug, why: why(x), url: x.screen.url, before: x.screen.before, pains: x.pains.map(p => p.id) });

if (args.includes('--choose')) {
  if (!improve) stop('--choose needs the improve folder.');
  const said = String(flag('--choose') || '');
  const wanted = said.split(said.includes(';') ? ';' : ',').map(s => s.trim()).filter(Boolean);
  if (wanted.length !== 3 || new Set(wanted.map(loose)).size !== 3) stop(`--choose needs 3 different screens, split with commas, or with ";" when a name holds a comma (this version redesigns 3). You gave ${wanted.length}.`);
  const chosen = wanted.map(n => ranked.find(x => loose(x.screen.name) === loose(n)) || ranked.find(x => x.screen.plain === loose(n)));
  const unknown = wanted.filter((n, i) => !chosen[i]);
  if (unknown.length) stop(`${unknown.map(n => `"${n}"`).join(', ')} ${unknown.length === 1 ? 'is' : 'are'} not in the audit's Screens table. The screens are: ${audit.screens.map(s => s.name).join(', ')}.`);
  const screens = chosen.map(entry);
  // Two names can shorten to one file name: keep them apart.
  screens.forEach((s, i) => { if (screens.findIndex(o => o.slug === s.slug) !== i) s.slug += `-${i + 1}`; });
  improve.save({ screens });
  for (const s of screens) {
    console.log(`pick-screens: ${s.name}: mockups/${s.slug}.html, pains to fix or leave with a reason: ${s.pains.join(', ') || 'none'}`);
    for (const w of [1280, 390]) if (!s.before[w]) console.log(`pick-screens: ${s.name} has no ${w} screenshot in the audit, so its before side will be empty at that width`);
  }
  console.log(`pick-screens: the 3 screens are in ${join(improve.dir, 'improve.json')}`);
} else {
  const top = ranked.slice(0, 3);
  if (improve) improve.save({ suggested_screens: top.map(x => ({ name: x.screen.name, why: why(x) })) });
  console.log(`pick-screens: I suggest ${top.map(x => x.screen.name).join(', ')}`);
  top.forEach((x, i) => console.log(`${i + 1}. ${x.screen.name}: ${why(x)}`));
  if (ranked.length > 3) console.log(`Next in line: ${ranked.slice(3).map(x => `${x.screen.name} (${why(x)})`).join(' · ')}`);
  if (lost) console.log(`Note: ${lost} walk step(s) could not be tied to a screen in the Screens table, so they are not counted.`);
  if (audit.screens.length < 3) console.log(`Note: the audit has only ${audit.screens.length} screen(s).`);
}

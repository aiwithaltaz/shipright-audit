#!/usr/bin/env node
// findings.json: the one source of an audit since 0.15, and the gate that checks it.
// Usage: node <skill>/scripts/findings.mjs --audit <audit>    check it, print what is wrong (report.mjs does this too)
//        node <skill>/scripts/findings.mjs --self-test
//
// What the reviewer writes (see templates/findings.json for an example):
//   app, summary (one sentence), good (3 things that are great)
//   brief: { what, who, promise, jobs: [{ job, walk: "<folder in walks/>" } or { job, why: "why it was not walked" }] }
//   use: { answer: "yes" | "yes with limits" | "no", words: "the owner's words" }
//   findings: [{ id: "P01", kind, severity: 1-4, screens: ["s01"] or "all", component (optional: the shared part),
//     problem: one sentence, do: [1 to 4 lines], keep: what must stay, check: how to see it is done,
//     evidence: { leads: ["arrow-on-edge" or "V03"], note: "what I saw" }, picture (optional): { sheet: "s01", box: [x, y, w, h] }
//     as seen on that contact sheet, compare (optional): { app, does, link } }]
//   rejected: [{ lead, why }]   replace (optional): [{ what, from, to }]   private (optional): names to hide
//   judged (new in 0.17): one entry per `eye` row of references/checks.md: "ok" when it is right, "none" when the
//     app has nothing like it, the id of the finding when it is wrong, or a few words on why it is no finding
//   earlier (new in 0.17): one entry per finding of an earlier audit of this address (see earlier.mjs)
//   compare (--deep): [{ job, app, does, link, changes }]   questions (for the owner), not_seen, left_behind: lists of lines
//
// The gate checks what matters, not the form: coverage (every lead decided, every core job walked or explained,
// every screen and control accounted for), evidence and a fix for each finding, and nothing private in the files.
// auditText() turns findings.json into the sections of the old pain-map.md, so recheck.mjs and improve read
// a new audit and an old one the same way.
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { masker } from './privacy.mjs';
import { earlierFindings, notProblems } from './earlier.mjs';

export const KINDS = ['Broken', 'Hard to use', 'Looks unfinished', 'Missing'];
export const SEVERITY = { 4: 'Blocker', 3: 'Major', 2: 'Minor', 1: 'Polish' };
const readJson = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const said = t => String(t || '').trim().length > 2;
// The rows a person judges by eye, from the one list of checks.
const CHECKS = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'references', 'checks.md');
export const eyeRows = () => { try { return [...readFileSync(CHECKS, 'utf8').matchAll(/^\| ([A-Z]+\d+) \| ([^|]+) \| eye \|/gm)].map(m => ({ id: m[1], rule: m[2].trim() })); } catch { return []; } };
export const NOW = ['still', 'fixed', 'wrong', 'not seen'];

// A markdown file as "## Heading" sections, with the first table of a section.
export function parse(md) {
  const sections = {};
  let current = '_header';
  for (const line of md.split('\n')) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) { current = h[1].trim(); sections[current] = []; continue; }
    (sections[current] ??= []).push(line);
  }
  const table = lines => {
    const rows = lines.filter(l => l.trim().startsWith('|')).map(l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
    if (rows.length < 2) return { head: rows[0] || [], rows: [] };
    return { head: rows[0].map(h => h.toLowerCase()), rows: rows.slice(2).filter(r => r.some(c => c)) };
  };
  return { sections, table, header: (sections._header || []).join('\n') };
}

export const readFindings = audit => readJson(join(audit, 'findings.json'));
// The file that says an audit was finished: findings.json, or pain-map.md before 0.15.
export const auditFile = audit => ['findings.json', 'pain-map.md'].map(n => join(audit, n)).find(existsSync) || null;
export const screensOf = audit => readJson(join(audit, 'screens.json')) || ((readJson(join(audit, 'screens', 'crawl.json')) || {}).screens || []).map(s => ({ id: s.id, name: s.name || s.h1, url: s.url, clicks: [], shots: s.shots }));

// The leads a finding stands on. A lead is named by its kind, which stands for all its ids, or by one id.
const idsOf = (names, leads) => names.flatMap(n => { const l = leads.find(x => x.lead === n); return l ? l.ids : [n]; });

export function auditText(audit) {
  const old = join(audit, 'pain-map.md'), f = readFindings(audit);
  if (!f) return existsSync(old) ? readFileSync(old, 'utf8') : '';
  const screens = screensOf(audit), leads = (readJson(join(audit, 'leads.json')) || {}).leads || [], crawl = readJson(join(audit, 'screens', 'crawl.json')) || { screens: [] };
  const cell = t => String(t ?? '').replace(/\|/g, '/').replace(/\s*\n\s*/g, ' '), row = (...c) => `| ${c.map(cell).join(' | ')} |`, table = (head, rows) => [row(...head), row(...head.map(() => '---')), ...rows.map(r => row(...r))];
  const on = p => p.screens === 'all' ? 'every screen' : (p.screens || []).map(id => (screens.find(s => s.id === id) || { name: id }).name).join(', ');
  const crops = p => idsOf(p.evidence?.leads || [], leads).flatMap(id => leads.flatMap(l => l.crops.filter(c => c.id === id).map(c => c.file))).slice(0, 3).map(c => `\`${c}\``).join(' ');
  const jobs = f.brief?.jobs || [], walk = n => readJson(join(audit, 'walks', n || '-', 'walk.json'));
  const used = new Map(); for (const p of f.findings || []) for (const id of idsOf(p.evidence?.leads || [], leads)) used.set(id, [...(used.get(id) || []), p.id]);
  const comps = (readJson(join(audit, 'components', 'components.json')) || {}).checked || [];
  return [`# Audit: ${f.app}`, '', `Audited: ${f.date || ''}`, '',
    '## Project brief', '', `- What it is: ${f.brief?.what || ''}`, `- Who it's for: ${f.brief?.who || ''}`, `- Main promise: ${f.brief?.promise || ''}`, `- Core jobs: ${jobs.map(j => j.job).join('; ')}`, '',
    '## Screens', '', ...table(['Screen', 'Job', 'Primary action', 'Actions', 'Screenshots'], screens.map(s => [s.name, f.jobs_of_screens?.[s.id] || '', '', (crawl.screens.find(x => x.id === s.id)?.actions || []).length, `\`screens/${s.shots.desktop}\` \`screens/${s.shots.phone}\``])), '',
    '## Task walks', '', ...table(['Task', 'Business goal', 'Steps', 'Screens', 'Where it broke'], jobs.map(j => { const w = walk(j.walk), run = w ? Object.values(w.widths || {})[0] : null; return [j.job, '', (run?.steps || []).length, '', j.why || '']; })), '',
    '## Components checked', '', ...table(['Component', 'Where', 'Verdict'], comps.length ? comps.map(c => [c.component, c.pages.join(', '), c.leads.join(', ') || 'Pass']) : [['none found', '', '']]), '',
    '## Design system', '', (readJson(join(audit, 'consistency', 'consistency.json')) || {}).design_system?.summary || 'Not measured', '',
    '## Keeps', '', ...table(['Keep', 'Why'], (f.good || []).map(g => [g, ''])), '',
    '## Pains', '', ...table(['ID', 'What happens', 'Where', 'Kind', 'Fix', 'Severity', 'Cause'], (f.findings || []).map(p => [p.id, p.problem, `${on(p)} ${crops(p)}`, p.kind, (p.do || []).join(' '), `${p.severity} ${SEVERITY[p.severity]}`, p.kind])), '',
    '## Script leads', '', ...table(['Lead', 'Check', 'Decision'], leads.flatMap(l => l.ids.map(id => [id, l.lead, (used.get(id) || []).join(', ') || `Rejected: ${(f.rejected || []).find(r => r.lead === l.lead || r.lead === id)?.why || 'not decided'}`]))), ''].join('\n');
}

export function check(audit) {
  const errors = [], f = readFindings(audit), at = (...p) => readJson(join(audit, ...p));
  if (!f) return { errors: [`${join(audit, 'findings.json')} is missing or is not valid JSON.`] };
  const leadsFile = at('leads.json'), leads = (leadsFile || {}).leads || [], screens = screensOf(audit), ids = new Set(screens.map(s => s.id));
  // Coverage.
  if (!leadsFile) errors.push('leads.json is missing: run scan.mjs (or leads.mjs), then decide its leads.');
  else if (!leadsFile.coverage.controls) errors.push('explore.mjs has no result, so nobody can say which controls were tried. Run it, then leads.mjs.');
  for (const [k, what] of [['app', 'the name of the app'], ['summary', 'one sentence on the app']]) if (!said(f[k])) errors.push(`${k}: say ${what}.`);
  if ((f.good || []).filter(said).length < 3) errors.push('good: name 3 things that are great and must stay.');
  const jobs = f.brief?.jobs || [];
  if (!jobs.length) errors.push('brief.jobs: name the core jobs, each with its walk or why it was not walked.');
  for (const j of jobs) if (!(j.walk && existsSync(join(audit, 'walks', j.walk, 'walk.json'))) && !said(j.why)) errors.push(`The job "${j.job}" has no walk in walks/${j.walk || '<name>'}, and no "why".`);
  const list = f.findings || [], cited = new Set(list.flatMap(p => p.evidence?.leads || [])), rejected = new Map((f.rejected || []).map(r => [r.lead, r.why])), idsKnown = new Set(leads.flatMap(l => l.ids));
  for (const l of leads) {
    const open = !cited.has(l.lead) && !rejected.has(l.lead) ? l.ids.filter(id => !cited.has(id) && !rejected.has(id)) : [];
    if (open.length) errors.push(`The lead "${l.lead}"${open.length < l.ids.length ? ` (${open.join(', ')})` : ''} is not decided: name it in a finding, or in rejected with what you saw.`);
  }
  for (const [lead, why] of rejected) if (!said(why)) errors.push(`rejected "${lead}": say what you saw.`);
  if ((at('scan.json') || {}).use && !/^yes/i.test(f.use?.answer || '')) errors.push('The scripts used the app like a person (--use), and use.answer does not say the owner agreed.');
  // Each finding: evidence, a fix, and a fair weight.
  const seen = new Set();
  for (const p of list) {
    const id = p.id || '(no id)', bad = m => errors.push(`${id}: ${m}`);
    if (!/^P\d{2,}$/.test(p.id || '')) bad('give it an id like P01.');
    if (seen.has(p.id)) bad('this id is used twice.'); seen.add(p.id);
    if (!KINDS.includes(p.kind)) bad(`kind is one of ${KINDS.join(', ')}.`);
    if (![1, 2, 3, 4].includes(p.severity)) bad('severity is 1, 2, 3 or 4.');
    if (p.screens !== 'all' && !(Array.isArray(p.screens) && p.screens.length && p.screens.every(s => ids.has(s)))) bad(`screens is "all" or a list from screens.json (${[...ids].slice(0, 4).join(', ')}).`);
    if (!said(p.problem)) bad('say what is wrong in one sentence.');
    if (!(Array.isArray(p.do) && p.do.length && p.do.length <= 4 && p.do.every(said))) bad('do: say what to change in 1 to 4 lines.');
    if (!said(p.keep)) bad('keep: say what must stay as it is.');
    if (!said(p.check)) bad('check: say how to see that it is done.');
    const e = p.evidence || {}, wrong = (e.leads || []).filter(x => !leads.some(l => l.lead === x) && !idsKnown.has(x));
    if (wrong.length) bad(`${wrong.join(', ')} is not a lead in leads.json.`);
    if (!(e.leads || []).length && !(said(e.note) && p.picture)) bad('no evidence: name its leads, or give a picture and a note on what you saw.');
    if (p.picture && !existsSync(join(audit, 'sheets', `${p.picture.sheet}.png`))) bad(`there is no sheet "${p.picture.sheet}".`);
    if (p.severity === 1 && (p.screens === 'all' || leads.some(l => l.everywhere && (e.leads || []).includes(l.lead)))) bad('it shows on every screen, so it is at least a 2.');
    if (p.compare && !/^https?:\/\//.test(p.compare.link || '')) bad('compare needs a link to where you read it.');
  }
  // Every row of the list that needs an eye was judged. A row nobody answered is a problem nobody looked for.
  const judged = f.judged || {}, open = eyeRows().filter(r => !String(judged[r.id] ?? '').trim());
  if (open.length) errors.push(`judged: ${open.length} row(s) of references/checks.md have no answer. Look, then write "ok", "none", the finding's id, or why it is no finding: ${open.slice(0, 40).map(r => `${r.id} (${r.rule.length > 60 ? `${r.rule.slice(0, 57)}...` : r.rule})`).join('; ')}.`);
  for (const [row, a] of Object.entries(judged)) if (/^P\d+$/.test(String(a).trim()) && !seen.has(String(a).trim())) errors.push(`judged ${row}: there is no finding ${a}.`);
  // What the owner said is not a problem is not reported to them again.
  for (const x of notProblems(audit)) for (const p of f.findings || []) if (p.problem === x.problem) errors.push(`${p.id}: the owner said this is not a problem ("${x.because}"). Take it out.`);
  // Nothing an earlier audit found gets lost without a word.
  const before = earlierFindings(audit), answers = new Map((f.earlier || []).map(e => [e.was, e])), lost = before.filter(p => !answers.has(p.was));
  if (lost.length) errors.push(`earlier: ${lost.length} finding(s) of an earlier audit have no answer (${lost.slice(0, 6).map(p => p.was).join(', ')}${lost.length > 6 ? ', ...' : ''}). Run earlier.mjs --audit <audit>, look at each one again, and answer it.`);
  for (const e of f.earlier || []) {
    if (!NOW.includes(e.now)) errors.push(`earlier ${e.was}: now is one of ${NOW.join(', ')}.`);
    else if (e.now === 'still' && !seen.has(e.as)) errors.push(`earlier ${e.was}: it is still there, so "as" names the finding of this audit. ${e.as || 'Nothing'} is not one.`);
    else if (e.now !== 'still' && !said(e.saw)) errors.push(`earlier ${e.was}: say in "saw" what you saw.`);
  }
  // One cause is one finding.
  const twice = new Map(); for (const p of list) { const k = String(p.problem).toLowerCase().replace(/[^a-z]+/g, ' ').trim(); if (twice.has(k)) errors.push(`${p.id} says the same as ${twice.get(k)}: one finding per cause.`); else twice.set(k, p.id); }
  return { errors, findings: list.length };
}

// Nothing private may stand in a file that is meant to be shared. Pictures are covered by report.mjs.
export function leaks(audit, text) { const f = readFindings(audit) || {}; return [...new Set(masker(audit, f.private || []).private(text))]; }

export function sample(dir) {
  mkdirSync(join(dir, 'walks', 'plan'), { recursive: true }); mkdirSync(join(dir, 'sheets'), { recursive: true });
  const put = (n, j) => writeFileSync(join(dir, n), JSON.stringify(j));
  put('screens.json', [{ id: 's01', name: 'Beds', url: 'http://127.0.0.1/index.html', clicks: [], shots: { desktop: 's01-desktop.png', phone: 's01-phone.png' } }, { id: 's02', name: 'Plants', url: 'http://127.0.0.1/index.html', clicks: ['Plants'], shots: { desktop: 's02-desktop.png', phone: 's02-phone.png' } }]);
  put('leads.json', { coverage: { line: '2 of 2 screens.', controls: { controls: 4, opened: 2, same: 2, held: 0, could_not: 0 } }, leads: [{ lead: 'arrow-on-edge', ids: ['H01'], everywhere: true, crops: [] }, { lead: 'dead-control', ids: ['E01', 'E02'], everywhere: false, crops: [] }] });
  put('walks/plan/walk.json', { task: 'Plan a bed', widths: {} });
  writeFileSync(join(dir, 'sheets', 's01.png'), '');
  const f = { app: 'Green Patch', date: '2026-12-27', summary: 'A clear garden planner that hides its next step.', good: ['Fast', 'Clear words', 'Calm colors'], brief: { what: 'A garden planner', who: 'Home gardeners', promise: 'Never miss a watering', jobs: [{ job: 'Plan a bed', walk: 'plan' }] }, use: { answer: 'no' },
    findings: [{ id: 'P01', kind: 'Looks unfinished', severity: 2, screens: 'all', component: 'Dropdown', problem: 'The arrow of every dropdown sits on the edge.', do: ['Put the arrow 12px from the right edge.'], keep: 'The height of 40px.', check: 'Open Beds: the arrow has 12px of room.', evidence: { leads: ['arrow-on-edge'] } },
      { id: 'P02', kind: 'Broken', severity: 3, screens: ['s01'], problem: '"Print" does nothing.', do: ['Open the print view, or take the button away.'], keep: 'The other buttons.', check: 'Press Print: the print view opens.', evidence: { leads: ['E01'] } }], rejected: [{ lead: 'E02', why: 'It is the tab that is already open.' }], judged: Object.fromEntries(eyeRows().map(r => [r.id, 'ok'])) };
  put('findings.json', f);
  return f;
}
function selfTest() {
  const cases = [['a full audit passes', () => {}, null], ['an eye row nobody judged', f => { delete f.judged.U17; }, /judged: 1 row\(s\).*U17/], ['a row that names no finding', f => { f.judged.U17 = 'P09'; }, /judged U17: there is no finding P09/], ['a lead nobody decided', f => { f.rejected = []; }, /"dead-control" \(E02\) is not decided/], ['a finding with no fix', f => { f.findings[0].do = []; }, /P01: do:/], ['a finding with no evidence', f => { f.findings[1].evidence = {}; f.rejected.push({ lead: 'E01', why: 'seen it' }); }, /P02: no evidence/], ['5 lines of fix', f => { f.findings[0].do = ['one line', 'one line', 'one line', 'one line', 'one line']; }, /P01: do:/],
    ['a craft problem on every screen as a 1', f => { f.findings[0].severity = 1; }, /P01: it shows on every screen/], ['a screen nobody has', f => { f.findings[1].screens = ['s09']; }, /P02: screens is/], ['a job with no walk and no reason', f => { f.brief.jobs = [{ job: 'Share a bed' }]; }, /"Share a bed" has no walk/], ['a kind nobody knows', f => { f.findings[0].kind = 'Ugly'; }, /P01: kind is one of/], ['2 good things', f => { f.good.pop(); }, /good: name 3/], ['a comparison without a link', f => { f.findings[0].compare = { app: 'Joy', does: 'Lets the host reply' }; }, /compare needs a link/], ['one cause in 2 findings', f => { f.findings.push({ ...f.findings[0], id: 'P03' }); }, /P03 says the same as P01/]];
  let bad = 0;
  for (const [name, change, want] of cases) {
    const dir = mkdtempSync(join(tmpdir(), 'findings-')), f = sample(dir); change(f); writeFileSync(join(dir, 'findings.json'), JSON.stringify(f));
    const { errors } = check(dir), pass = want ? errors.some(e => want.test(e)) : !errors.length;
    if (!pass) bad++;
    console.log(`${pass ? 'PASS' : 'FAIL'}  gate: ${name}${pass ? '' : `  (${errors.join(' | ') || 'no error'})`}`);
  }
  const dir = mkdtempSync(join(tmpdir(), 'findings-')); sample(dir); const { sections, table } = parse(auditText(dir)), ok = table(sections.Pains).rows.length === 2 && table(sections['Script leads']).rows.some(r => r[0] === 'E01' && r[2] === 'P02');
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  gate: a new audit reads like an old one for the re-check and improve`);
  process.exit(bad ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv.includes('--self-test')) selfTest();
  else {
    const i = process.argv.indexOf('--audit'), dir = i > 0 ? process.argv[i + 1] : null;
    if (!dir || !existsSync(dir)) { console.error('usage: node <skill>/scripts/findings.mjs --audit <audit folder> | --self-test'); process.exit(2); }
    const { errors, findings } = check(resolve(dir));
    console.log(errors.length ? `findings: ${errors.length} to fix\n${errors.map(e => `- ${e}`).join('\n')}` : `findings: ${findings} findings, all good`);
    process.exit(errors.length ? 1 : 0);
  }
}

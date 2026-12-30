#!/usr/bin/env node
// What earlier audits of the same page found (new in 0.17), so a second audit never loses a finding.
// Usage: node <skill>/scripts/earlier.mjs --audit <audit folder>
// Run it AFTER findings.json holds what you found yourself: first your own eyes, then the old list.
// It prints every earlier finding with its key, where it was and how to check it. Look at each one again
// and write the answer in "earlier" of findings.json:
//   { "was": "2026-12-28/P07", "now": "still", "as": "P12" }          it is there: finding P12 of this audit
//   { "was": "2026-12-28/P08", "now": "fixed", "saw": "..." }         it is gone, and what you saw instead
//   { "was": "2026-12-28/P04", "now": "wrong", "saw": "..." }         it never was a problem, and why
//   { "was": "2026-12-28/P09", "now": "not seen", "saw": "..." }      you could not look, and why
// The gate (findings.mjs) lets no earlier finding go without an answer.
// What the owner said is not a problem (new in 0.17.1) is kept in <audits>/not-a-problem.json, for every
// later audit of the same address. It is not asked again, and it is not reported again.
//   node <skill>/scripts/earlier.mjs --audit <audit> --not-a-problem P35 --because "it opens, and it works"
// Which audits: folders <YYYY-MM-DD>-<site>[-N] next to this one, with a findings.json, that started at the
// same address (the public site and its /admin are two audits). The newest first, up to 3. An audit that
// answered for the ones before it covers them, so the search stops there. Nothing in them is changed.
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';
import { pathToFileURL } from 'node:url';

const MAX_AUDITS = 3;
const readJson = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const NAME = /^(\d{4}-\d{2}-\d{2})-(.+?)(?:-(\d+))?$/;
// "https://www.site.com/admin/" and "http://site.com/admin" are one place.
const place = t => { try { const u = new URL(t); return /^https?:$/.test(u.protocol) ? (u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/+$/, '')).toLowerCase() : null; } catch { return null; } };
const targetOf = dir => (readJson(join(dir, 'scan.json')) || {}).target || (readJson(join(dir, 'screens', 'crawl.json')) || {}).target || '';
const madeAt = dir => { try { return statSync(join(dir, 'findings.json')).mtimeMs; } catch { return 0; } };

export function earlierAudits(audit) {
  const here = resolve(audit), mine = NAME.exec(basename(here));
  if (!mine || !existsSync(dirname(here))) return [];
  const target = targetOf(here), out = [];
  const all = readdirSync(dirname(here)).map(n => ({ n, m: NAME.exec(n), dir: join(dirname(here), n) }))
    .filter(x => x.m && x.dir !== here && x.m[1] <= mine[1] && existsSync(join(x.dir, 'findings.json')))
    // Of the same day, only what was finished before this one counts.
    .filter(x => x.m[1] < mine[1] || !madeAt(here) || madeAt(x.dir) < madeAt(here) || Number(x.m[3] || 1) < Number(mine[3] || 1))
    .filter(x => { const a = place(target), b = place(targetOf(x.dir)); return a && b ? a === b : !a && !b && x.m[2] === mine[2]; })
    .sort((a, b) => b.m[1].localeCompare(a.m[1]) || Number(b.m[3] || 1) - Number(a.m[3] || 1));
  for (const x of all) {
    const f = readJson(join(x.dir, 'findings.json'));
    if (!f || !Array.isArray(f.findings)) continue;
    out.push({ dir: x.dir, key: x.m[3] ? `${x.m[1]}-${x.m[3]}` : x.m[1], date: x.m[1], f });
    if (out.length >= MAX_AUDITS || (f.earlier || []).length) break;
  }
  return out;
}

// The owner's own words on findings that were wrong, for the address of this audit.
const ownerFile = audit => join(dirname(resolve(audit)), 'not-a-problem.json');
export function notProblems(audit) {
  const list = readJson(ownerFile(audit)), here = place(targetOf(resolve(audit)));
  return Array.isArray(list) ? list.filter(x => x && x.problem && (here ? x.place === here : x.site === (NAME.exec(basename(resolve(audit))) || [])[2])) : [];
}
export function notAProblem(audit, id, because) {
  const dir = resolve(audit), p = ((readJson(join(dir, 'findings.json')) || {}).findings || []).find(x => x.id === id), m = NAME.exec(basename(dir));
  if (!p || !m || !String(because || '').trim()) return null;
  const list = readJson(ownerFile(dir)), screens = readJson(join(dir, 'screens.json')) || [], was = `${m[3] ? `${m[1]}-${m[3]}` : m[1]}/${id}`;
  const entry = { was, place: place(targetOf(dir)), site: m[2], where: p.screens === 'all' ? 'every screen' : (p.screens || []).map(s => (screens.find(x => x.id === s) || { name: s }).name).join(', '), problem: p.problem, because: String(because).trim() };
  writeFileSync(ownerFile(dir), JSON.stringify([...(Array.isArray(list) ? list : []).filter(x => x.was !== was), entry], null, 2) + '\n');
  return entry;
}

export function earlierFindings(audit) {
  const no = notProblems(audit), dropped = new Set(no.map(x => x.was)), words = new Set(no.map(x => x.problem));
  // A re-check has its own verdicts for the audit it was made for.
  const re = readJson(join(audit, 'recheck.json')), decided = re && Array.isArray(re.pains) ? new Set(re.pains.filter(p => p.verdict && p.verdict !== 'Decide').map(p => p.id)) : null;
  const reFor = re ? basename(String(re.earlier || re.recheck || '')) : '';
  return earlierAudits(audit).flatMap(a => {
    const screens = readJson(join(a.dir, 'screens.json')) || [];
    return a.f.findings.filter(p => !(decided && basename(a.dir) === reFor && decided.has(p.id)) && !dropped.has(`${a.key}/${p.id}`) && !words.has(p.problem)).map(p => ({
      was: `${a.key}/${p.id}`, date: a.date, problem: p.problem, check: p.check || '', kind: p.kind,
      where: p.screens === 'all' ? 'every screen' : (p.screens || []).map(id => (screens.find(s => s.id === id) || { name: id }).name).join(', '),
    }));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const i = process.argv.indexOf('--audit'), dir = i > 0 ? process.argv[i + 1] : null;
  if (!dir || !existsSync(dir)) { console.error('usage: node <skill>/scripts/earlier.mjs --audit <audit folder>'); process.exit(2); }
  const n = process.argv.indexOf('--not-a-problem');
  if (n > 0) {
    const b = process.argv.indexOf('--because'), kept = notAProblem(dir, process.argv[n + 1], b > 0 ? process.argv[b + 1] : '');
    console.log(kept ? `earlier: noted. No later audit of this address reports it again: ${kept.problem}` : 'usage: node <skill>/scripts/earlier.mjs --audit <audit folder> --not-a-problem P07 --because "<the owner\'s words>"');
    process.exit(kept ? 0 : 2);
  }
  if (!existsSync(join(dir, 'findings.json'))) { console.error('earlier: write findings.json with what you found yourself first. Then run this again.'); process.exit(1); }
  const list = earlierFindings(resolve(dir)), audits = earlierAudits(resolve(dir));
  const no = notProblems(resolve(dir));
  if (no.length) console.log(['earlier: the owner said these are not problems. Take them out of findings.json when they are in it:', ...no.map(x => `- ${x.where} | ${x.problem} | The owner: ${x.because}`), ''].join('\n'));
  if (!list.length) console.log('earlier: no earlier audit of this address. Nothing to do.');
  else console.log([`earlier: ${list.length} finding(s) of ${audits.length} earlier audit(s). Look at each one again, and answer it in "earlier" of findings.json.`, '', ...list.map(p => `- ${p.was} | ${p.where} | ${p.problem} | Done when: ${p.check}`)].join('\n'));
}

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
// Which audits: folders <YYYY-MM-DD>-<site>[-N] next to this one, with a findings.json, that started at the
// same address (the public site and its /admin are two audits). The newest first, up to 3. An audit that
// answered for the ones before it covers them, so the search stops there. Nothing in them is changed.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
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

export function earlierFindings(audit) {
  // A re-check has its own verdicts for the audit it was made for.
  const re = readJson(join(audit, 'recheck.json')), decided = re && Array.isArray(re.pains) ? new Set(re.pains.filter(p => p.verdict && p.verdict !== 'Decide').map(p => p.id)) : null;
  const reFor = re ? basename(String(re.earlier || re.recheck || '')) : '';
  return earlierAudits(audit).flatMap(a => {
    const screens = readJson(join(a.dir, 'screens.json')) || [];
    return a.f.findings.filter(p => !(decided && basename(a.dir) === reFor && decided.has(p.id))).map(p => ({
      was: `${a.key}/${p.id}`, date: a.date, problem: p.problem, check: p.check || '', kind: p.kind,
      where: p.screens === 'all' ? 'every screen' : (p.screens || []).map(id => (screens.find(s => s.id === id) || { name: id }).name).join(', '),
    }));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const i = process.argv.indexOf('--audit'), dir = i > 0 ? process.argv[i + 1] : null;
  if (!dir || !existsSync(dir)) { console.error('usage: node <skill>/scripts/earlier.mjs --audit <audit folder>'); process.exit(2); }
  if (!existsSync(join(dir, 'findings.json'))) { console.error('earlier: write findings.json with what you found yourself first. Then run this again.'); process.exit(1); }
  const list = earlierFindings(resolve(dir)), audits = earlierAudits(resolve(dir));
  if (!list.length) console.log('earlier: no earlier audit of this address. Nothing to do.');
  else console.log([`earlier: ${list.length} finding(s) of ${audits.length} earlier audit(s). Look at each one again, and answer it in "earlier" of findings.json.`, '', ...list.map(p => `- ${p.was} | ${p.where} | ${p.problem} | Done when: ${p.check}`)].join('\n'));
}

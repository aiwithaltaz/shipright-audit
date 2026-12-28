#!/usr/bin/env node
// Step 0 of improve: find the audit to improve on, check it is new enough, and make this run's own folder.
// Usage: node <skill>/scripts/setup.mjs [<audit folder>] [--site <url|name>] [--allow-old]
//   <audit folder>  the audit to use. Left out: the latest finished audit (one with a findings.json, or a pain-map.md from before 0.15) in
//                   ./docs/shipright/audits/, else in ~/shipright-audits/docs/shipright/audits/
//                   (SHIPRIGHT_AUDITS_HOME replaces ~/shipright-audits). With --site both are searched.
//   --site          only audits of this site: a URL, or the name in the folder ("app-example-com")
//   --allow-old     go on with an audit made before 0.11. Only after the owner said so.
// Makes docs/shipright/improve/<YYYY-MM-DD>-<site>/ in the current folder. When the current folder is
// ShipRight's own source, it goes to ~/shipright-audits/docs/shipright/improve/ instead, and one line says so.
// A folder of that name with work in it is an earlier run: it is never touched, the new one gets -2.
// Makes inspiration/ in it too, where the owner drops designs they love.
// Writes improve.json: the version that made it (check-improve.mjs asks less of an older folder), site, target, audit folder, dates, and whether the audit found a design system worth
// keeping. It never writes to the audit folder.
// Prints the improve folder as the last line. Exit 0 made, 1 no audit found, 2 usage, 4 the audit is old.
import { auditsHome, shipRightSource, siteSlug } from '../../shipright-audit/scripts/browser.mjs';
import { readAudit, auditFile, consistentSystem, isDir } from './read-audit.mjs';
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve, basename } from 'node:path';

const args = process.argv.slice(2);
const flag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const stop = (code, msg) => { console.error(`setup: ${msg}`); process.exit(code); };
const USAGE = 'usage: node <skill>/scripts/setup.mjs [<audit folder>] [--site <url|name>] [--allow-old]';
let given = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--site');
let wanted = flag('--site');
if (args.includes('--site') && (!wanted || wanted.startsWith('--'))) stop(2, USAGE);
if (given && /^https?:/.test(given)) { wanted ??= given; given = undefined; }
if (given === 'latest') given = undefined;
const wantedSite = !wanted ? null : /^https?:/.test(wanted) ? siteSlug(wanted) : wanted.toLowerCase().replace(/^www\./, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// <YYYY-MM-DD>-<site>, or <YYYY-MM-DD>-<site>-2 for a second audit on one day (its first one sits next to it).
function named(name, siblings) {
  const m = name.match(/^(\d{4}-\d{2}-\d{2})-(.+)$/);
  if (!m) return null;
  const again = m[2].match(/^(.+)-(\d+)$/);
  if (again && (siblings.includes(`${m[1]}-${again[1]}`) || again[1] === wantedSite)) return { date: m[1], site: again[1], n: Number(again[2]) };
  return { date: m[1], site: m[2], n: 1 };
}
const auditsIn = place => {
  const all = isDir(place) ? readdirSync(place) : [];
  return all.map(n => ({ ...named(n, all), dir: join(place, n) })).filter(a => a.date && auditFile(a.dir) && (!wantedSite || a.site === wantedSite))
    .map(a => ({ ...a, at: statSync(auditFile(a.dir)).mtimeMs }));
};

const places = [resolve('docs', 'shipright', 'audits'), join(auditsHome(), 'docs', 'shipright', 'audits')];
let audit, others = [];
if (given) {
  const dir = resolve(given);
  if (!isDir(dir)) stop(2, `the audit folder ${dir} does not exist.`);
  if (!auditFile(dir)) stop(1, `${dir} has no findings.json (and no pain-map.md), so that audit was never finished. Run /shipright-audit:audit first.`);
  audit = { ...(named(basename(dir), readdirSync(join(dir, '..'))) || { date: null, site: null }), dir };
} else {
  const here = auditsIn(places[0]), home = places[0] === places[1] ? [] : auditsIn(places[1]);
  const found = (wantedSite ? [...here, ...home] : here.length ? here : home).sort((a, b) => b.date.localeCompare(a.date) || b.n - a.n || b.at - a.at);
  if (!found.length) stop(1, `no finished audit${wantedSite ? ` of ${wantedSite}` : ''} found (looked in ${places.join(' and ')}). Improve works from an audit: offer to run /shipright-audit:audit first.`);
  audit = found[0];
  others = [...new Set(found.map(a => a.site))].filter(s => s !== audit.site);
}

const read = readAudit(audit.dir);
const site = audit.site || (read.target ? siteSlug(read.target) : siteSlug(audit.dir));
if (read.missing.length && !args.includes('--allow-old')) stop(4, `the audit ${audit.dir} is old: it has no ${read.missing.map(m => m.replace(/^the /, '')).join(' and no ')}, which audits have since 0.11. Offer a fresh audit${read.target ? ` (/shipright-audit:audit ${read.target})` : ''}. If the owner wants to go on with this one, run this again with --allow-old.`);

const now = new Date();
const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const source = shipRightSource();
const base = join(source ? auditsHome() : resolve('.'), 'docs', 'shipright', 'improve', `${day}-${site}`);
// Only a folder that holds nothing but improve.json and the owner's finds (setup ran, no work yet) is used again.
const hasWork = d => isDir(d) && readdirSync(d).some(n => !['improve.json', 'inspiration', '.DS_Store'].includes(n));
let folder = base;
for (let n = 2; hasWork(folder); n++) folder = `${base}-${n}`;
mkdirSync(join(folder, 'inspiration'), { recursive: true });

const system = consistentSystem(read.design_system);
writeFileSync(join(folder, 'improve.json'), JSON.stringify({
  made_by: '0.14', site, target: read.target, audit: audit.dir, audit_date: audit.date, date: day,
  old_audit: read.missing.length > 0, ...(read.missing.length ? { audit_lacks: read.missing } : {}),
  consistent_system: system.consistent, consistent_why: system.why, keep_system: false, screens: [],
}, null, 2) + '\n');

console.log(`setup: audit: ${audit.dir} (${audit.date || 'no date'}, ${read.screens.length} screens, ${read.pains.length} pains)`);
if (others.length) console.log(`setup: audits of other sites here: ${others.join(', ')}. For one of them, pass --site <name>.`);
if (read.missing.length) console.log(`setup: this audit is old: it lacks ${read.missing.join(' and ')}. Going on because --allow-old was given.`);
console.log(`setup: design system: ${system.consistent ? `worth keeping (${system.why}), so the Calm direction is "Your system, done right"` : `not consistent yet (${system.why})`}`);
if (source) console.log(`setup: ${source} is ShipRight's own source, so improve writes under ${auditsHome()}`);
console.log(`setup: improve folder: ${folder}`);

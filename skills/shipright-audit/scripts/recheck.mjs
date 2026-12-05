#!/usr/bin/env node
// Re-check an app after its owner fixed it: before and after proof for every pain of an earlier audit.
// Run it AFTER the normal audit scripts ran in the new audit folder (crawl, visual, and whichever of
// explore, samples, consistency and walk ran). It runs no checks itself: it compares what the scripts
// measured then with what they measure now, and shoots the same screens again.
// Usage: node <skill>/scripts/recheck.mjs <index.html|url> --audit <new audit folder>
//        [--recheck <earlier audit folder>|latest] [--verdicts "P04=Fixed,P07=Still there"]
//        (older sign-in flags still work: [--profile dir] [--session session.json])
// --audit    the new audit's folder. The sign-in comes from <audit>/signin.json, like every other script,
//            so a signed-in app is shot signed in.
// --recheck  the earlier audit's folder. Left out, or the word "latest": the latest earlier audit of the
//            same site is looked for in ~/shipright-audits/docs/shipright/audits/ (SHIPRIGHT_AUDITS_HOME
//            replaces ~/shipright-audits), in ./docs/shipright/audits/ and next to the new audit folder.
//            Folders are named <YYYY-MM-DD>-<site>: same <site>, an earlier or equal date, not the new
//            folder itself. Two on one day: the one whose pain-map.md is newest.
// --verdicts the reviewer's verdicts for rows the script could not decide: Fixed, Partly fixed or
//            Still there. They are kept in recheck.json, so a later run keeps them unless it names
//            the pain again.
// Reads, from the earlier folder: pain-map.md (the Pains table and the Script leads table), the leads in
// visual.json, explore.json, samples.json, consistency.json, components.json, surface.json (0.11) and
// each walk.json, crawl.json, and the
// screenshots the pains cite. It never moves, renames or edits anything in the earlier folder.
// Reads, from the new folder: the leads in the same JSON files, and recheck.json from an earlier run.
// A lead then and a lead now are the same lead when they have the same kind and a page in common (the
// path and hash are compared, not the host or port). With several of one kind on a page, the closest
// words win (numbers aside).
// Verdict per earlier pain:
//   Fixed         none of its script leads is measured any more
//   Still there   all of them are
//   Partly fixed  some are, or a lead is gone at one width and still there at the other
//   Decide        no script lead is linked to it (a judgment pain), its page can no longer be reached,
//                 or the script that found its lead did not run this time. A person looks at the image
//                 and decides, then passes --verdicts.
// Screens reached only by using the app (new in 0.11.1): a pain whose screenshot is a step of a walk
// (the prompter after "Start", a review screen) cannot be reached by its address. Its "after" is that
// step of this audit's walk with the same name, else a step of any walk of this audit with the same
// screen title. With neither, the earlier walk's read-only steps up to that one are walked again
// (walk.mjs, into before-after/walks/). A step that is not read-only (an owner-approved one, typing
// outside a search box, a risky or work-carrying button, Enter) is never walked again. Still not
// reached: the pair says "after: not reached" and why. It is never a blank or a wrong screen.
// Read-only: it loads pages by their address, at 1280 and 390 wide, waits for each to settle, and takes
// screenshots. It never clicks, other than through walk.mjs on a walk's read-only steps. A dialog that covers a page is closed the way every script does it
// (Escape first), and it says so.
// Writes, all inside the new folder:
//   before-after/<PainID>-<slug>.png   one image per earlier pain: its one-line summary, then before and
//                                      after side by side at 1280, then at 390
//   before-after/parts/                the single before and after shots the images are made of
//   recheck.json                       every pain with its verdict, how it was decided, leads then and now
//                                      and its files, plus the new leads and the totals
//   recheck.md                         first line "<N> of <M> fixed, <K> new", then the tables
// Prints one line: recheck: 2 of 3 fixed, 1 still there, 1 new · <folder>
// Exit 0 ran, 2 usage, missing Playwright or nothing to compare with, 3 the app signed us out.
import { openContext, signInFlags, openTarget, auditFolder, settle, viewportFor, uncover, normUrl, landedOn, shootFinding, dialogList, dialogNote, DANGER, CHANGES } from './browser.mjs';
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, mkdirSync, copyFileSync, rmSync, realpathSync } from 'node:fs';
import { resolve, join, dirname, basename, relative, extname, sep } from 'node:path';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const valueFlags = ['--audit', '--recheck', '--verdicts', '--session', '--profile'];
const target = args.find((a, i) => !a.startsWith('--') && !valueFlags.includes(args[i - 1]));
const flag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const stop = msg => { console.error(`recheck: ${msg}`); process.exit(2); };
const audit = auditFolder(args);
if (!target || !audit) stop('usage: node <skill>/scripts/recheck.mjs <index.html|url> --audit <new audit folder> [--recheck <earlier audit folder>|latest] [--verdicts "P04=Fixed,P07=Still there"]');
if (!existsSync(audit) || !statSync(audit).isDirectory()) stop(`the audit folder ${audit} does not exist. Run crawl.mjs and visual.mjs with --audit first.`);

const real = p => { try { return realpathSync(p); } catch { return resolve(p); } };
const slash = p => p.split(sep).join('/');
const readJson = file => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const NAMED = /^(\d{4}-\d{2}-\d{2})-(.+)$/;
const named = dir => { const m = basename(dir).match(NAMED); return m ? { date: m[1], site: m[2] } : null; };

// ---- Which earlier audit ------------------------------------------------------------------------
function latestEarlier() {
  const me = named(audit);
  if (!me) stop(`cannot look for the earlier audit: the folder "${basename(audit)}" is not named <YYYY-MM-DD>-<site>. Pass --recheck <earlier audit folder>.`);
  const home = process.env.SHIPRIGHT_AUDITS_HOME || join(homedir(), 'shipright-audits');
  const places = [...new Set([join(home, 'docs', 'shipright', 'audits'), resolve('docs', 'shipright', 'audits'), dirname(audit)])];
  const found = new Map();
  for (const place of places) {
    let names = [];
    try { names = readdirSync(place); } catch {}
    for (const n of names) {
      const dir = join(place, n), it = named(dir), map = join(dir, 'pain-map.md');
      if (!it || it.site !== me.site || it.date > me.date || real(dir) === real(audit) || !existsSync(map)) continue;
      found.set(real(dir), { dir, date: it.date, at: statSync(map).mtimeMs });
    }
  }
  const best = [...found.values()].sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at)[0];
  if (!best) stop(`no earlier audit of ${me.site} to compare with (looked in ${places.join(', ')}). Pass --recheck <earlier audit folder>.`);
  return best.dir;
}
const wanted = flag('--recheck');
if (args.includes('--recheck') && (!wanted || wanted.startsWith('--'))) stop('--recheck needs a folder, or the word latest.');
const earlier = !wanted || wanted === 'latest' ? latestEarlier() : resolve(wanted);
if (!existsSync(earlier) || !statSync(earlier).isDirectory()) stop(`the earlier audit folder ${earlier} does not exist.`);
if (real(earlier) === real(audit) || (real(earlier) + sep).startsWith(real(audit) + sep) || (real(audit) + sep).startsWith(real(earlier) + sep)) stop('--recheck must be another folder than --audit: the earlier audit is never written to.');
if (!existsSync(join(earlier, 'pain-map.md'))) stop(`the earlier audit ${earlier} has no pain-map.md, so there are no pains to check again.`);

// ---- The earlier pain map: the Pains table and the Script leads table -----------------------------
// Read the way check-stage.mjs reads it: "## Heading" sections, the first table in each.
function readPainMap(file) {
  const sections = {};
  let current = '_header';
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) { current = h[1].trim(); sections[current] = []; continue; }
    (sections[current] ??= []).push(line);
  }
  const table = lines => {
    const rows = (lines || []).filter(l => l.trim().startsWith('|')).map(l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
    if (rows.length < 2) return { head: rows[0] || [], rows: [] };
    return { head: rows[0].map(h => h.toLowerCase()), rows: rows.slice(2).filter(r => r.some(c => c)) };
  };
  const cell = (t, row, name, fallback) => { const i = t.head.findIndex(h => h.includes(name)); return (i >= 0 ? row[i] : row[fallback]) || ''; };
  const pt = table(sections['Pains']);
  const pains = pt.rows.filter(r => /^P\d+/.test(r[0] || '')).map(r => ({ id: r[0], summary: cell(pt, r, 'what happens', 1), where: cell(pt, r, 'where', 2), severity: cell(pt, r, 'severity', 5) }));
  const lt = table(sections['Script leads'] || sections['Visual leads']);
  const ledger = lt.rows.filter(r => r[0]).map(r => { const decision = cell(lt, r, 'decision', r.length - 1); return { lead: r[0], decision, pains: [...new Set(decision.match(/\bP\d{2,}\b/g) || [])] }; });
  const audited = ((sections._header || []).join('\n').match(/Audited:\s*(\d{4}-\d{2}-\d{2})/) || [])[1] || null;
  return { pains, ledger, audited };
}
const map = readPainMap(join(earlier, 'pain-map.md'));
if (!map.pains.length) stop(`the Pains table of ${join(earlier, 'pain-map.md')} has no rows, so there is nothing to check again.`);
const day = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dates = { earlier: named(earlier)?.date || map.audited || day(statSync(join(earlier, 'pain-map.md')).mtimeMs), now: named(audit)?.date || day(Date.now()) };

// ---- Verdicts given by the reviewer: this run's --verdicts, and the ones kept from an earlier run ----
const VERDICTS = { fixed: 'Fixed', 'partly fixed': 'Partly fixed', partly: 'Partly fixed', 'still there': 'Still there', still: 'Still there', decide: 'Decide' };
const given = new Map();
const lastRun = readJson(join(audit, 'recheck.json'));
if (lastRun && lastRun.earlier && real(lastRun.earlier) === real(earlier)) for (const p of (lastRun.pains || [])) if (p.decided_by === 'reviewer' && VERDICTS[String(p.verdict).toLowerCase()] && map.pains.some(x => x.id === p.id)) given.set(p.id, p.verdict);
if (args.includes('--verdicts')) {
  const text = flag('--verdicts');
  if (!text || text.startsWith('--')) stop('--verdicts needs a list like "P04=Fixed,P07=Still there".');
  for (const part of text.split(/[,;]/).map(s => s.trim()).filter(Boolean)) {
    const [id, word] = part.split('=').map(s => (s || '').trim());
    const verdict = VERDICTS[(word || '').toLowerCase()];
    if (!map.pains.some(p => p.id === id)) stop(`--verdicts names ${id || `"${part}"`}, which is not a pain in ${join(earlier, 'pain-map.md')}. The pains are ${map.pains.map(p => p.id).join(', ')}.`);
    if (!verdict) stop(`--verdicts: "${word || ''}" is not a verdict. Write ${id}=Fixed, ${id}=Partly fixed or ${id}=Still there.`);
    if (verdict === 'Decide') given.delete(id); else given.set(id, verdict);
  }
}

// ---- The script results of an audit folder --------------------------------------------------------
// Only these files are opened. The session file and signin.json are never read here.
const RESULT_FILES = ['crawl.json', 'visual.json', 'explore.json', 'samples.json', 'consistency.json', 'components.json', 'surface.json', 'walk.json'];
const SCRIPT = { visual: 'visual.mjs', explore: 'explore.mjs', samples: 'samples.mjs', consistency: 'consistency.mjs', components: 'components.mjs', surface: 'surface.mjs' };
// A page, whatever the host or port: "/index.html#/library" and "http://127.0.0.1:5123/#/library" are one.
const pageKey = u => {
  try {
    const x = new URL(normUrl(new URL(String(u), 'http://local').href));
    return x.pathname.replace(/\/index\.html?$/i, '/').replace(/(.)\/+$/, '$1') + x.search + x.hash.replace(/^#\/?$/, '');
  } catch { return String(u); }
};
function readResults(dir) {
  const files = [];
  const walk = (d, depth) => {
    if (depth > 4) return;
    let names = [];
    try { names = readdirSync(d).sort(); } catch {}
    for (const n of names) {
      const p = join(d, n);
      let isDir = false;
      try { isDir = statSync(p).isDirectory(); } catch {}
      if (isDir) { if (n !== 'before-after' && !n.startsWith('.')) walk(p, depth + 1); }
      else if (RESULT_FILES.includes(n)) { const json = readJson(p); if (json) files.push({ file: p, dir: d, name: n, json }); }
    }
  };
  walk(dir, 0);
  const sources = new Map(), leads = [];
  for (const f of files) {
    if (f.name === 'crawl.json') continue;
    const source = f.name === 'walk.json' ? `walk:${basename(f.dir)}` : f.name.replace('.json', '');
    if (sources.has(source)) continue; // the first one found wins (a copy deeper in the folder is not read twice)
    const j = f.json;
    const widths = Array.isArray(j.widths) ? j.widths.map(Number) : (j.widths && typeof j.widths === 'object') ? Object.keys(j.widths).map(Number) : source === 'consistency' ? [1280] : [1280, 390];
    // The pages this script looked at, when its file says so. A lead on a page nobody looked at is not "gone".
    const seen = source === 'visual' ? (j.pages || []).map(p => p.url) : source === 'consistency' ? j.screens : source === 'samples' ? (j.items || []).map(i => i.url) : null;
    sources.set(source, { file: f.file, widths: widths.filter(Boolean), visited: Array.isArray(seen) ? new Set(seen.filter(Boolean).map(pageKey)) : null });
    for (const l of (j.leads || [])) {
      if (!l || !l.id || !l.kind) continue;
      const pages = (l.pages || (l.page ? [l.page] : [])).map(String);
      const shots = [...new Set([l.shot, ...(l.shots || [])].filter(s => typeof s === 'string'))];
      leads.push({ id: String(l.id), kind: l.kind, what: String(l.what || ''), pages, keys: pages.map(pageKey), widths: (l.widths || []).map(Number), shot: l.shot && existsSync(join(f.dir, l.shot)) ? join(f.dir, l.shot) : null, shots, box: l.box || null, box_width: l.box_width || null, source, dir: f.dir, findings: (j.findings || []).filter(x => x && x.shot && shots.includes(x.shot)) });
    }
  }
  const crawls = files.filter(f => f.name === 'crawl.json').sort((a, b) => (basename(a.dir) === 'screens' ? 0 : 1) - (basename(b.dir) === 'screens' ? 0 : 1));
  return { files, sources, leads, crawls };
}
const then = readResults(earlier), now = readResults(audit);
if (!now.sources.size) stop(`${audit} holds no script results yet. Run crawl.mjs and visual.mjs with --audit "${audit}" first, then run this again.`);

// ---- Match earlier leads to new leads -------------------------------------------------------------
const plain = what => String(what).replace(/ \(at \d+ wide only\)$/, '').replace(/\d+/g, '#').toLowerCase();
// How alike two lines are, 0 to 1: the share of letter pairs they have in common.
function alike(a, b) {
  if (a === b) return 1;
  const pairs = s => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; };
  const x = pairs(a), y = pairs(b);
  let both = 0, all = 0;
  for (const [g, n] of x) { both += Math.min(n, y.get(g) || 0); all += n; }
  for (const n of y.values()) all += n;
  return all ? (2 * both) / all : 0;
}
const candidates = [];
for (const e of then.leads) for (const n of now.leads) {
  if (e.kind !== n.kind || !e.keys.some(k => n.keys.includes(k))) continue;
  candidates.push({ e, n, score: alike(plain(e.what), plain(n.what)) + (e.source === n.source ? 0.001 : 0) });
}
candidates.sort((a, b) => b.score - a.score);
const nowOf = new Map(), thenOf = new Map();
for (const c of candidates) { if (nowOf.has(c.e) || thenOf.has(c.n)) continue; nowOf.set(c.e, c.n); thenOf.set(c.n, c.e); }

// Is an earlier lead still measured? "gone", "still there", "partly gone" (gone at one width only), or
// "not checked" when the new audit cannot tell: the script did not run, or did not look at that page.
// Widths only count for the scripts that measure every lead at every width.
const widthsCount = l => ['visual', 'samples'].includes(l.source) || l.source.startsWith('walk:') || (l.source === 'explore' && ['clipped-text', 'no-name', 'back-goes-elsewhere'].includes(l.kind));
const scriptOf = source => SCRIPT[source] || `the walk "${source.replace(/^walk:/, '')}"`;
function stateOf(e) {
  const n = nowOf.get(e);
  if (n) {
    const ran = e.widths.filter(w => (now.sources.get(n.source)?.widths || []).includes(w));
    const gone = widthsCount(e) && widthsCount(n) ? ran.filter(w => !n.widths.includes(w)) : [];
    if (!gone.length) return { state: 'still there', why: `is still measured${n.id !== e.id ? ` (now ${n.id})` : ''}${n.widths.length ? ` at ${n.widths.join(' and ')} wide` : ''}` };
    const still = ran.filter(w => n.widths.includes(w));
    return { state: 'partly gone', why: `is gone at ${gone.join(' and ')} wide and still measured at ${(still.length ? still : n.widths).join(' and ')} wide${n.id !== e.id ? ` (now ${n.id})` : ''}` };
  }
  const src = now.sources.get(e.source);
  if (!src) return { state: 'not checked', why: `could not be checked: ${scriptOf(e.source)} did not run in the new audit` };
  if (e.widths.length && !e.widths.some(w => src.widths.includes(w))) return { state: 'not checked', why: `could not be checked: ${scriptOf(e.source)} did not run at ${e.widths.join(' or ')} wide this time` };
  if (src.visited && e.keys.length && !e.keys.some(k => src.visited.has(k))) return { state: 'not checked', why: `could not be checked: ${scriptOf(e.source)} did not look at ${e.pages[0]} this time` };
  return { state: 'gone', why: 'is not measured any more' };
}
for (const e of then.leads) Object.assign(e, stateOf(e));

// ---- Where each pain's screenshot was taken: the page, the width, and the box when it was a crop ----
const IMAGE = /[\w./-]+\.(?:png|jpe?g|webp)\b/gi;
const onDisk = new Map(); // file name -> every place it sits in the earlier folder
(function index(d, depth) {
  if (depth > 5) return;
  let names = [];
  try { names = readdirSync(d).sort(); } catch {}
  for (const n of names) {
    const p = join(d, n);
    let isDir = false;
    try { isDir = statSync(p).isDirectory(); } catch {}
    if (isDir) { if (!n.startsWith('.')) index(p, depth + 1); }
    else if (/\.(png|jpe?g|webp)$/i.test(n)) (onDisk.get(n) || onDisk.set(n, []).get(n)).push(p);
  }
})(earlier, 0);
const findFile = cited => { const direct = join(earlier, cited); return existsSync(direct) && statSync(direct).isFile() ? direct : (onDisk.get(basename(cited)) || [])[0] || null; };
// Look for a screenshot's name in the script results: the object that holds it knows its page (url, page
// or pages), and its width is the key it sits under ("1280", "desktop", "phone"), a width next to it, or
// the number in its name.
function shotInfo(file) {
  const base = basename(file), hits = [];
  const visit = (v, key, chain, f) => {
    if (typeof v === 'string') {
      if (v !== base && basename(v) !== base) return;
      const holder = [...chain].reverse().find(o => !Array.isArray(o) && (typeof o.url === 'string' || typeof o.page === 'string' || (Array.isArray(o.pages) && o.pages.length)));
      if (!holder) return;
      const parent = chain[chain.length - 1];
      const beside = [...chain].reverse().find(o => !Array.isArray(o) && typeof o.width === 'number');
      const inName = Number((base.match(/-(\d{3,4})\.\w+$/) || base.match(/^(\d{3,4})-/) || [])[1]);
      const own = holder.shot === v;
      const width = (!Array.isArray(parent) && Number(key) >= 240 ? Number(key) : key === 'desktop' ? 1280 : key === 'phone' ? 390 : null)
        ?? (beside ? beside.width : null) ?? (own && holder.box_width ? holder.box_width : null) ?? (inName >= 240 ? inName : null)
        ?? (Array.isArray(holder.widths) && holder.widths.length ? Math.max(...holder.widths) : 1280);
      // A step of a walk: the screen was reached by using the app, so its address alone does not show it.
      const walk = f.name === 'walk.json' && typeof holder.n === 'number' && holder.shot === v ? { dir: f.dir, name: basename(f.dir), task: f.json.task || basename(f.dir), n: holder.n, h1: holder.h1 || '', plan: Array.isArray(f.json.plan) ? f.json.plan : null } : null;
      hits.push({ page: holder.url || holder.page || holder.pages[0], width, box: own && holder.box ? holder.box : null, near: f.dir === dirname(file), exact: typeof holder.width === 'number', walk });
      return;
    }
    if (!v || typeof v !== 'object') return;
    chain.push(v);
    for (const [k, x] of Object.entries(v)) visit(x, k, chain, f);
    chain.pop();
  };
  for (const f of then.files) visit(f.json, null, [], f);
  hits.sort((a, b) => (b.near - a.near) || ((b.box ? 1 : 0) - (a.box ? 1 : 0)) || (b.exact - a.exact));
  const hit = hits[0] || null;
  const lead = then.leads.find(l => l.dir === dirname(file) && l.shots.includes(base)) || then.leads.find(l => l.shots.includes(base)) || null;
  return hit ? { ...hit, lead } : null;
}

const { session, profile, landed } = signInFlags(args, 'recheck');
const site = await openTarget(target, 'recheck');
const local = u => String(u).replace(/^https?:\/\/127\.0\.0\.1:\d+/, '');
// An earlier page on the new target: same path, query and hash, the new host and port.
const onNow = u => { try { const x = new URL(String(u), 'http://local'); return normUrl(new URL(x.pathname + x.search + x.hash, site.startUrl).href); } catch { return null; } };
const short = (t, max) => { const s = String(t).replace(/\s+/g, ' ').trim(); if (s.length <= max) return s; const cut = s.slice(0, max - 2); return cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 30)).replace(/[\s,.;:]+$/, '') + '...'; };
const slugOf = t => { const words = String(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean); let s = ''; for (const w of words) { if ((s + '-' + w).length > 40) break; s = s ? `${s}-${w}` : w; } return s || 'pain'; };
const otherWidth = w => (w <= 500 ? 1280 : 390);

const pains = map.pains.map(p => {
  const linked = map.ledger.filter(r => r.pains.includes(p.id));
  const leads = linked.flatMap(r => { const found = then.leads.filter(l => l.id === r.lead); return found.length ? found : [{ id: r.lead, kind: null, what: '', pages: [], keys: [], widths: [], shot: null, shots: [], source: null, state: 'not checked', why: 'could not be checked: it is not in the earlier audit\'s script results' }]; });
  // The first cited screenshot that the script results know. Else the first linked lead's own crop.
  let cited = null, proof = null;
  for (const c of (p.where.match(IMAGE) || [])) { const file = findFile(c); const info = file && shotInfo(file); if (info) { cited = file; proof = info; break; } cited ??= file; }
  if (!proof) { const l = leads.find(x => x.shot && x.pages.length); if (l) { cited = l.shot; proof = shotInfo(l.shot) || { page: l.pages[0], width: l.box_width || Math.max(1280, ...l.widths), box: l.box, lead: l }; } }
  return { id: p.id, summary: p.summary, severity: p.severity, leads, cited, proof, url: proof ? onNow(proof.page) : null, width: proof ? proof.width : null, slug: slugOf(p.summary) };
});

// ---- Plan the page loads: each page once per width, with every crop it needs ------------------------
const outDir = join(audit, 'before-after'), partsDir = join(outDir, 'parts');
const rel = p => slash(relative(audit, p));

// ---- Screens reached by a walk: this audit's walk, else the earlier walk's read-only steps again -----
const walksOf = r => r.files.filter(f => f.name === 'walk.json').map(f => ({ dir: f.dir, name: basename(f.dir), task: f.json.task || basename(f.dir), json: f.json }));
const reachedStep = s => s && !s.held && !s.once && (s.ok || s.do === 'expect') && s.shot;
const stepAt = (w, width, test) => (((w.json.widths || {})[width] || {}).steps || []).find(s => reachedStep(s) && existsSync(join(w.dir, s.shot)) && test(s));
const sameTitle = (a, b) => !!a && !!b && a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase();
// The step this audit's walks hold for an earlier walk step: same walk and step, else the same screen title.
function walkAfter(ws, pw, width) {
  for (const w of ws) if (w.name === pw.name || w.task === pw.task) { const s = stepAt(w, width, x => x.n === pw.n); if (s) return { file: join(w.dir, s.shot), how: `step ${s.n} of this audit's walk "${w.task}"` }; }
  if (pw.h1) for (const w of ws) { const s = stepAt(w, width, x => sameTitle(x.h1, pw.h1)); if (s) return { file: join(w.dir, s.shot), how: `step ${s.n} of this audit's walk "${w.task}", the same screen title ("${s.h1}")` }; }
  return null;
}
// Why a plan step may not be walked again, or null when it is read-only.
function notReadOnly(s) {
  const words = [s.text, s.field, s.key].filter(Boolean).join(' ');
  if (s.owner_said_yes) return 'it was approved by the owner for the earlier audit';
  if ((s.do === 'fill' || s.do === 'select') && !/search|find|filter/i.test(s.field || '')) return `it types into "${s.field}"`;
  if (s.do === 'click' && (DANGER.test(s.text || '') || CHANGES.test(s.text || ''))) return `"${s.text}" could change data`;
  if (s.do === 'press' && /enter|return/i.test(s.key || '')) return 'Enter can send or save';
  if (!['goto', 'click', 'fill', 'select', 'press', 'expect', 'note'].includes(s.do)) return `"${s.do}" is not a walk step`;
  return null;
}
// The earlier walk's plan: kept in its walk.json since 0.11.1, else its plan file next to it.
function planOf(pw) {
  if (pw.plan) return pw.plan;
  const tries = [join(dirname(pw.dir), `${pw.name}.json`), join(pw.dir, 'plan.json')];
  try { for (const n of readdirSync(dirname(pw.dir))) if (n.endsWith('.json')) tries.push(join(dirname(pw.dir), n)); } catch {}
  for (const f of tries) { const j = readJson(f); if (j && Array.isArray(j.steps) && (f === tries[0] || f === tries[1] || j.task === pw.task)) return j.steps; }
  return null;
}
const replays = new Map();
function replay(pw) {
  if (replays.has(pw.dir)) return replays.get(pw.dir);
  const plan = planOf(pw);
  let out;
  if (!plan) out = { why: `the earlier walk's plan was not found (walk.json or ${pw.name}.json), so it could not be walked again` };
  else {
    const steps = plan.slice(0, pw.n);
    const bad = steps.map((s, i) => ({ i: i + 1, s, why: notReadOnly(s) })).find(x => x.why);
    if (bad) out = { why: `reaching it needs step ${bad.i} (${bad.s.do} "${bad.s.text || bad.s.field || bad.s.key || bad.s.to || ''}"), which is not read-only: ${bad.why}` };
    else {
      const dir = join(outDir, 'walks', pw.name), planFile = join(outDir, 'walks', `${pw.name}.json`);
      mkdirSync(dirname(planFile), { recursive: true });
      writeFileSync(planFile, JSON.stringify({ task: pw.task, steps }, null, 2) + '\n');
      const r = spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'walk.mjs'), target, planFile, '--audit', audit, '--out', dir, ...['--profile', '--session'].flatMap(f => (flag(f) ? [f, flag(f)] : []))], { encoding: 'utf8', timeout: 180000 });
      const json = readJson(join(dir, 'walk.json'));
      if (r.status === 3) out = { why: 'the app signed us out while its walk was walked again' };
      else if (!json) out = { why: `walking it again failed (${String(r.stderr || r.error || '').trim().split('\n').pop().slice(0, 160) || `exit ${r.status}`})` };
      else out = { walk: { dir, name: pw.name, task: pw.task, json }, steps: steps.length };
    }
  }
  replays.set(pw.dir, out);
  return out;
}
const nowWalks = walksOf(now);
for (const p of pains) {
  const pw = p.proof && p.proof.walk;
  if (!pw) continue;
  p.walkScreen = { task: pw.task, n: pw.n, h1: pw.h1 };
  const before = width => { const s = (((then.files.find(f => f.dir === pw.dir && f.name === 'walk.json') || {}).json || {}).widths || {})[width]; const x = ((s && s.steps) || []).find(y => y.n === pw.n && y.shot && existsSync(join(pw.dir, y.shot))); return x ? join(pw.dir, x.shot) : null; };
  p.rows = [p.width, otherWidth(p.width)].map((width, i) => {
    let found = walkAfter(nowWalks, pw, width), note = '';
    if (!found) {
      const again = replay(pw);
      if (again.walk) {
        const s = stepAt(again.walk, width, x => x.n === pw.n);
        if (s) found = { file: join(again.walk.dir, s.shot), how: `the earlier walk "${pw.task}" walked again, read-only steps 1 to ${pw.n} (${rel(again.walk.dir)})` };
        else { const run = (again.walk.json.widths || {})[width] || {}; const stop = (run.steps || []).find(x => x.n === (run.broke_at || run.held_at)); note = `walking it again stopped at step ${run.broke_at || run.held_at || '?'}${stop && stop.error ? ` (${stop.error})` : ''}`; }
      } else note = again.why;
    }
    return { width, main: i === 0, walk: true, beforeFile: i === 0 ? null : before(width), copy: found, job: { reached: found ? true : false, note: found ? '' : note, shot: null }, before: null, after: null };
  });
  p.url = null;
}
const jobs = new Map();
const job = (url, width) => { const key = `${width} ${url}`; if (!jobs.has(key)) jobs.set(key, { url, width, crops: [], done: false, reached: null, note: '', shot: null }); return jobs.get(key); };
for (const p of pains) {
  if (!p.url) continue;
  const lead = p.proof.lead, n = lead ? nowOf.get(lead) : null;
  p.rows = [p.width, otherWidth(p.width)].map((width, i) => ({ width, main: i === 0, job: job(p.url, width), before: null, after: null }));
  const main = p.rows[0];
  if (lead && n) {
    // Still measured: the new audit's own crop of it shows where it is now.
    const f = n.findings.find(x => x.width === p.width && existsSync(join(n.dir, x.shot)));
    const own = f ? join(n.dir, f.shot) : (n.shot && (n.box_width || Math.max(...n.widths, 0)) === p.width ? n.shot : null);
    if (own && (!widthsCount(n) || n.widths.includes(p.width))) main.copy = { file: own, how: `the new audit's own crop of ${n.id}` };
  }
  if (!main.copy && p.proof.box) { main.crop = { box: p.proof.box, file: join(partsDir, `${p.id}-${p.width}-after.png`) }; main.job.crops.push(main.crop); }
}
// A lead that is gone may only be gone because its page is. Look at up to 2 of its pages.
for (const l of new Set(pains.flatMap(p => p.leads).filter(x => x.state === 'gone'))) l.probes = l.pages.slice(0, 2).map(onNow).filter(Boolean).map(u => job(u, 1280));

// ---- Load each page, shoot it, and build the images -------------------------------------------------
const opened = await openContext({ session, profile, name: 'recheck', url: landedOn(landed, site.startUrl) || site.startUrl, viewport: viewportFor(1280) });
const pathAndHash = u => { try { const x = new URL(u); return pageKey(x.pathname + x.hash); } catch { return u; } };
const samePage = (a, b) => { try { const x = new URL(a), y = new URL(b); return x.origin + x.pathname + x.search === y.origin + y.pathname + y.search; } catch { return false; } };
const knownNow = new Set([...now.crawls.flatMap(c => (c.json.screens || []).map(s => pageKey(s.url))), ...[...now.sources.values()].flatMap(s => (s.visited ? [...s.visited] : [])), ...now.leads.flatMap(l => l.keys)]);
const dataUrl = file => `data:image/${{ '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.webp': 'webp' }[extname(file).toLowerCase()] || 'png'};base64,${readFileSync(file).toString('base64')}`;
const pngSize = file => { try { const b = readFileSync(file); return b.length > 24 && b.toString('latin1', 1, 4) === 'PNG' ? { width: b.readUInt32BE(16), height: b.readUInt32BE(20) } : null; } catch { return null; } };
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
try {
  // Images from an earlier run of this script go first, so a pain that changed its name leaves no stray file.
  for (const d of [partsDir, outDir]) { let names = []; try { names = readdirSync(d); } catch {} for (const n of names) if (/^P\d+.*\.(png|jpe?g|webp)$/i.test(n)) rmSync(join(d, n), { force: true }); }
  mkdirSync(partsDir, { recursive: true });
  const page = opened.page;
  let at = null;
  for (const j of [...jobs.values()].sort((a, b) => b.width - a.width)) {
    if (j.width !== at) { await page.setViewportSize(viewportFor(j.width)); at = j.width; }
    const sameDocument = samePage(page.url(), j.url);
    let resp = await page.goto(j.url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => e);
    // A hash route swaps the page in place. Load it fresh, so the shot is what a person opening it sees.
    if (sameDocument && !(resp instanceof Error)) resp = await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(e => e);
    j.done = true;
    if (resp instanceof Error) { j.reached = false; j.note = `could not be opened (${String(resp.message).split('\n')[0].slice(0, 120)})`; continue; }
    await settle(page);
    await uncover(page, 'recheck');
    await page.evaluate(() => scrollTo(0, 0)).catch(() => {});
    const status = resp ? resp.status() : 200;
    if (status >= 400) { j.reached = false; j.note = `could not be reached (the app answered ${status})`; }
    else if (pathAndHash(page.url()) !== pathAndHash(j.url) && !knownNow.has(pageKey(j.url))) { j.reached = false; j.note = `now goes to ${local(page.url()).replace(/^https?:\/\/[^/]+/, '') || '/'}`; }
    else j.reached = true;
    j.shot = await page.screenshot().catch(() => null);
    for (const c of j.crops) c.ok = await shootFinding(page, { crop: c.box }, c.file).catch(() => false);
  }

  // A second tab builds the images. It loads nothing from the app: only the screenshots, as data.
  const tool = await opened.context.newPage();
  // The top of a full-page screenshot: what a person sees before scrolling.
  const topOf = async (src, dest, width) => {
    const size = pngSize(src), height = viewportFor(width).height;
    if (!size || size.height <= height || size.width < width) { copyFileSync(src, dest); return; }
    await tool.setViewportSize({ width: size.width, height });
    await tool.setContent(`<body style="margin:0"><img src="${dataUrl(src)}" style="display:block">`, { waitUntil: 'load' });
    await tool.evaluate(() => Promise.all([...document.images].map(i => i.decode().catch(() => {}))));
    await tool.screenshot({ path: dest, clip: { x: 0, y: 0, width: size.width, height } });
  };
  for (const l of then.leads.filter(x => x.state === 'gone' && x.probes && x.probes.length)) {
    if (l.probes.every(j => j.done && j.reached === false)) { l.state = 'not checked'; l.why = `could not be checked: its page ${local(l.pages[0])} ${l.probes[0].note}`; }
  }
  for (const p of pains) {
    // 1. The verdict.
    const main = p.rows ? p.rows[0] : null;
    p.reached = main ? main.job.reached : null;
    const said = p.leads.map(l => `${l.id}${l.kind ? ` (${l.kind})` : ''} ${l.why}`).join('; ');
    let why;
    if (main && p.reached === false && p.walkScreen) { p.measured = 'Decide'; why = `The screen${p.walkScreen.h1 ? ` "${p.walkScreen.h1}"` : ''} (step ${p.walkScreen.n} of the walk "${p.walkScreen.task}") was not reached this time: ${main.job.note}.`; }
    else if (main && p.reached === false) { p.measured = 'Decide'; why = `The page ${local(p.proof.page)} ${main.job.note}.`; }
    else if (!p.leads.length) { p.measured = 'Decide'; why = 'No script lead is linked to this pain.'; }
    else if (p.leads.some(l => l.state === 'not checked')) { p.measured = 'Decide'; why = `${said}.`; }
    else { p.measured = p.leads.every(l => l.state === 'gone') ? 'Fixed' : p.leads.every(l => l.state === 'still there') ? 'Still there' : 'Partly fixed'; why = `${said}.`; }
    p.verdict = given.get(p.id) || p.measured;
    p.decided_by = given.has(p.id) ? 'reviewer' : 'script';
    p.how = given.has(p.id) ? `Set by the reviewer with --verdicts. The script ${p.measured === 'Decide' ? 'could not decide' : `said ${p.measured}`}: ${why}`
      : p.measured === 'Decide' ? `${why} Look at the image and write Fixed, Partly fixed or Still there.` : why;

    // 2. The before and after shots, per width.
    const shots = [];
    // A screenshot the script results do not know (taken by hand): it is shown alone, with a note.
    if (!p.rows && p.cited && existsSync(p.cited)) p.rows = [{ width: null, main: true, lone: true, job: { reached: null, shot: null, note: 'of this screenshot is not known' }, before: null, after: null }];
    for (const r of (p.rows || [])) {
      const part = (when, from) => join(partsDir, `${p.id}-${r.width ? `${r.width}-` : ''}${when}${from ? extname(from).toLowerCase() || '.png' : '.png'}`);
      let from = null;
      if (r.main) from = p.cited && existsSync(p.cited) ? p.cited : null;
      else if (r.walk) from = r.beforeFile; // the earlier walk's same step at this width: a crawl shot of its address is another screen
      else {
        // The other width: the earlier crawl's screenshot of the same page.
        for (const c of then.crawls) {
          const s = (c.json.screens || []).find(x => x.url && pageKey(x.url) === pageKey(p.proof.page));
          const name = s && s.shots && s.shots[r.width <= 500 ? 'phone' : 'desktop'];
          if (name && existsSync(join(c.dir, name))) { from = join(c.dir, name); break; }
        }
      }
      if (!from) continue; // no earlier image at this width: the row is left out
      r.before = part('before', from);
      if (r.lone || (r.main && (p.proof.box || p.proof.lead))) copyFileSync(from, r.before); else await topOf(from, r.before, r.width);
      r.before_from = slash(relative(earlier, from));
      if (r.job.reached === false) r.after = null;
      else if (r.copy) { r.after = part('after', r.copy.file); copyFileSync(r.copy.file, r.after); r.after_how = r.copy.how; }
      else if (r.crop && r.crop.ok) { r.after = r.crop.file; r.after_how = `the same box as before, at ${r.width} wide`; }
      else if (r.job.shot && r.job.reached !== false) { r.after = part('after'); writeFileSync(r.after, r.job.shot); r.after_how = `the top of the page at ${r.width} wide`; }
      shots.push(r);
    }
    p.shots = shots;

    // 3. One image: the summary on top, then a row per width, before on the left and after on the right.
    const title = [p.id, p.verdict === 'Decide' ? null : p.verdict, short(p.summary, 110)].filter(Boolean).join(' · ');
    const half = (label, date, file, none) => `<div class="half"><p class="label">${label} <span>${esc(date)}</span></p>${file ? `<img src="${dataUrl(file)}" alt="">` : `<p class="none">${esc(none)}</p>`}</div>`;
    const rowsHtml = shots.map(r => `<section><p class="width">${r.width ? `${r.width} wide` : 'The earlier screenshot'}</p><div class="pair">${half('Before', dates.earlier, r.before)}${half('After', dates.now, r.after, r.walk ? `After: not reached (${r.job.note}).` : `Not shot again: the page ${r.job.note || 'did not load'}.`)}</div></section>`).join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>
* { box-sizing: border-box; }
body { margin: 0; padding: 40px; width: 1600px; background: #fff; color: #111; font: 18px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
h1 { margin: 0; font-size: 32px; line-height: 1.25; font-weight: 700; }
section { margin-top: 28px; }
p { margin: 0; }
.width { font-size: 16px; color: #555; margin-bottom: 10px; }
.pair { display: flex; gap: 24px; align-items: flex-start; }
.half { width: 748px; }
.label { font-size: 16px; font-weight: 700; margin-bottom: 8px; }
.label span { font-weight: 400; color: #555; }
img { display: block; max-width: 100%; max-height: 760px; width: auto; height: auto; border: 1px solid #c8c8c8; }
.none { border: 1px dashed #aaa; padding: 24px; color: #555; font-size: 16px; }
</style></head><body><h1>${esc(title)}</h1>${rowsHtml || `<section><p class="none">${esc(p.url ? 'No earlier screenshot of this page was found, so there is nothing to put side by side.' : 'The screenshot this pain cites is not in the earlier audit\'s script results, so its page is not known and it was not shot again.')}</p></section>`}</body></html>`;
    p.image = join(outDir, `${p.id}-${p.slug}.png`);
    await tool.setViewportSize({ width: 1600, height: 600 });
    await tool.setContent(html, { waitUntil: 'load' });
    await tool.evaluate(() => Promise.all([...document.images].map(i => i.decode().catch(() => {}))));
    await tool.screenshot({ path: p.image, fullPage: true });
  }
} finally {
  await opened.close();
  site.stop();
}

// ---- New leads, totals, and the two reports ---------------------------------------------------------
const leadOut = (l, base) => ({ id: l.id, kind: l.kind, what: l.what, pages: l.pages.map(local), widths: l.widths, shot: l.shot ? slash(relative(base, l.shot)) : null });
const fresh = now.leads.filter(n => !thenOf.has(n));
const count = v => pains.filter(p => p.verdict === v).length;
const totals = { pains: pains.length, fixed: count('Fixed'), partly_fixed: count('Partly fixed'), still_there: count('Still there'), decide: count('Decide'), new: fresh.length };
const summary = `${totals.fixed} of ${totals.pains} fixed, ${totals.new} new${totals.decide ? `, ${totals.decide} to decide` : ''}`;
const report = {
  target, audit, earlier, site: named(audit)?.site || named(earlier)?.site || null, dates, summary, totals,
  signed_in_with: opened.mode !== 'none' ? opened.label : null,
  pains: pains.map(p => ({
    id: p.id, summary: p.summary, severity: p.severity, verdict: p.verdict, decided_by: p.decided_by, measured: p.measured, how: p.how,
    page: p.proof ? local(p.proof.page) : null, reached: p.reached,
    leads_then: p.leads.map(l => ({ ...leadOut(l, earlier), state: l.state, why: l.why, now: nowOf.get(l)?.id || null })),
    leads_now: p.leads.map(l => nowOf.get(l)).filter(Boolean).map(n => ({ ...leadOut(n, audit), was: thenOf.get(n).id })),
    shots: (p.shots || []).map(r => ({ width: r.width, before: rel(r.before), before_from: r.before_from, after: r.after ? rel(r.after) : null, after_how: r.after ? r.after_how : r.walk ? `after: not reached (${r.job.note})` : `not shot again: the page ${r.job.note || 'did not load'}` })),
    ...(p.walkScreen ? { walk: p.walkScreen } : {}),
    image: rel(p.image),
  })),
  new: fresh.map(n => leadOut(n, audit)),
  // New leads that are an earlier lead again, with what the earlier audit decided: a help for the new ledger.
  seen_before: now.leads.filter(n => thenOf.has(n)).map(n => { const e = thenOf.get(n); return { id: n.id, was: e.id, kind: n.kind, earlier_decision: (map.ledger.find(r => r.lead === e.id) || {}).decision || null }; }),
  dialogs_closed: dialogList(local),
};
writeFileSync(join(audit, 'recheck.json'), JSON.stringify(report, null, 2) + '\n');

const bar = t => String(t ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
const at = ws => (ws.length ? ` at ${ws.join(' and ')}` : '');
const md = [summary, '', `# Re-check: ${report.site || basename(audit)}`, '',
  `Earlier audit: ${dates.earlier} (\`${earlier}\`) · This audit: ${dates.now} · ${totals.pains} pain(s) checked again: ${[`${totals.fixed} fixed`, totals.partly_fixed ? `${totals.partly_fixed} partly fixed` : '', totals.still_there ? `${totals.still_there} still there` : '', totals.decide ? `${totals.decide} to decide` : ''].filter(Boolean).join(', ')} · ${totals.new} new lead(s)${opened.mode !== 'none' ? ` · signed in with ${opened.label}` : ''}`, '',
  'Fixed: none of the pain\'s script leads is measured any more. Still there: all of them are. Partly fixed: some are, or one is gone at one width only. **Decide: the scripts cannot tell (no script lead is linked to the pain, or its page or its check was not there this time). Look at the image and write Fixed, Partly fixed or Still there.** Before and After paths are inside this audit folder.', '',
  '| Pain | Verdict | Before | After | Image |', '| --- | --- | --- | --- | --- |'];
for (const p of pains) {
  const main = (p.shots || []).find(r => r.main) || (p.shots || [])[0];
  const was = p.leads.map(l => `${l.id}${l.kind ? ` ${l.kind}` : ''}${at(l.widths)}`).join(', ') || 'no script lead';
  md.push(`| ${p.id}: ${bar(short(p.summary, 110))} | ${p.verdict}${p.decided_by === 'reviewer' ? ' (reviewer)' : ''} | ${main ? `\`${rel(main.before)}\` · ` : ''}${was} | ${main && main.after ? `\`${rel(main.after)}\` · ${main.walk ? `${bar(main.after_how)}. ` : ''}` : main && main.walk ? `after: not reached (${bar(main.job.note)}) · ` : ''}${bar(p.how)} | \`${rel(p.image)}\` |`);
}
md.push('', '## New', '', 'Leads of this audit that match no lead of the earlier one. Decide each one in this audit\'s pain map (Script leads). New judgment pains are added by hand.', '',
  '| Lead | Check | What it found | Screenshot |', '| --- | --- | --- | --- |');
for (const n of report.new) md.push(`| ${n.id} | ${n.kind} | ${bar(n.what)} | ${n.shot ? `\`${n.shot}\`` : 'none'} |`);
if (!report.new.length) md.push('| none | | No new lead | |');
const undecided = pains.filter(p => p.verdict === 'Decide').map(p => p.id);
md.push('', `To finish: ${undecided.length ? `look at the image of each "Decide" row (${undecided.join(', ')})` : 'no row is left to decide. To change a verdict, look at its image'}, then run this script again with \`--verdicts "${undecided[0] || pains[0].id}=Fixed${undecided[1] ? `,${undecided[1]}=Still there` : ''}"\` (Fixed, Partly fixed or Still there): it writes them into recheck.md, recheck.json and the image titles.`);
md.push(...dialogNote(local));
writeFileSync(join(audit, 'recheck.md'), md.join('\n') + '\n');
console.log(`recheck: ${[`${totals.fixed} of ${totals.pains} fixed`, totals.partly_fixed ? `${totals.partly_fixed} partly fixed` : '', totals.still_there ? `${totals.still_there} still there` : '', totals.decide ? `${totals.decide} to decide` : '', `${totals.new} new`].filter(Boolean).join(', ')} · ${audit}`);

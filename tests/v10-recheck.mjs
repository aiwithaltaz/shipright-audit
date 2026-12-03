#!/usr/bin/env node
// Re-check mode (0.10, brief step 11): before and after proof. tests/run.mjs can run these through
// recheckTests(ok, { hasPw }).
// Run them alone: node tests/v10-recheck.mjs
// Done when: a fixture app with 2 versions (v1 with 3 planted problems, v2 with 2 of them fixed and 1 new
// one) gives 2 Fixed, 1 Still there and 1 New, with 3 before-after images.
import { readFileSync, readdirSync, statSync, mkdtempSync, mkdirSync, writeFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { samplePainMap } from '../skills/shipright-audit/scripts/check-stage.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const S = join(root, 'skills', 'shipright-audit', 'scripts');
const V1 = join(root, 'tests', 'fixtures', 'recheck-app', 'v1', 'index.html'), V2 = join(root, 'tests', 'fixtures', 'recheck-app', 'v2', 'index.html');
const tmp = name => mkdtempSync(join(tmpdir(), `${name}-`));
const readJson = (file, fallback = {}) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
const readText = file => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };
const runSync = (script, args, { env = {}, cwd = root } = {}) => spawnSync(process.execPath, [join(S, script), ...args], { cwd, encoding: 'utf8', env: { ...process.env, ...env } });
// Every file under a folder with its size and a hash of its bytes: two listings match only when nothing changed.
const listing = dir => { const out = []; const walk = d => { for (const n of readdirSync(d).sort()) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else { const b = readFileSync(p); out.push(`${relative(dir, p)} ${b.length} ${createHash('sha1').update(b).digest('hex')}`); } } }; walk(dir); return out.join('\n'); };
const pngs = dir => { try { return readdirSync(dir).filter(f => f.endsWith('.png')); } catch { return []; } };
const pngWidth = file => readFileSync(file).readUInt32BE(16);
const say = pains => (pains || []).map(p => `${p.id} ${p.verdict}`).join(', ') || 'no pains';

// The earlier pain map: the sample one, with its Pains table replaced by one pain per lead (each cites
// the lead's own crop) and a Script leads table that maps V01..V03 to P01..P03.
function painMap(leads, extraRows = []) {
  const rows = [...leads.map((l, i) => `| P0${i + 1} | ${String(l.what).replace(/\|/g, '/')} | Home, visual/${l.shot} | Everyone | Visual craft | 2 | layout | Found |`), ...extraRows];
  return samplePainMap().replace(/(## Pains\n\|[^\n]*\n\|[^\n]*\n)[\s\S]*?(\n\n## Missing)/, `$1${rows.join('\n')}$2`)
    + `\n## Script leads\n| Lead | Check | Decision |\n|---|---|---|\n${leads.map((l, i) => `| ${l.id} | ${l.kind} | P0${i + 1} |`).join('\n')}\n`;
}

export async function recheckTests(ok, { hasPw } = {}) {
  // (d) No earlier audit: exit 2 with one clear line. It stops before any browser is needed.
  {
    const lone = join(tmp('v10-lone'), '2026-12-02-recheck-app'), emptyHome = tmp('v10-nohome'), cwd = tmp('v10-cwd');
    mkdirSync(lone);
    const r = runSync('recheck.mjs', [V2, '--audit', lone], { env: { SHIPRIGHT_AUDITS_HOME: emptyHome }, cwd });
    const lines = r.stderr.trim().split('\n');
    ok('recheck: with no earlier audit to compare with it exits 2 and says so in one line',
      r.status === 2 && lines.length === 1 && /no earlier audit of recheck-app to compare with/.test(lines[0]) && /--recheck/.test(lines[0]),
      `exit ${r.status}: ${r.stderr.trim().slice(0, 160)}`);
  }
  if (!hasPw) return;

  // The two audits. The earlier one: crawl and visual on v1, plus a pain map with 3 pains. The new one:
  // crawl and visual on v2. They sit in different folders, so only --recheck (or the audits home) links them.
  const old = join(tmp('v10-old'), '2026-11-20-recheck-app'), now = join(tmp('v10-new'), '2026-12-02-recheck-app');
  for (const [page, dir] of [[V1, old], [V2, now]]) { mkdirSync(dir); runSync('crawl.mjs', [page, '--audit', dir]); runSync('visual.mjs', [page, '--audit', dir]); }
  const leads1 = readJson(join(old, 'visual', 'visual.json'), { leads: [] }).leads, leads2 = readJson(join(now, 'visual', 'visual.json'), { leads: [] }).leads;
  const kinds = l => l.map(x => x.kind).sort().join(', ');
  ok('recheck fixture: visual.mjs measures exactly 3 leads on v1 and 2 on v2 (1 kept, 1 new), at both widths',
    kinds(leads1) === 'sentence-pill, template-text, tight-padding' && kinds(leads2) === 'faint-icon, sentence-pill' && [...leads1, ...leads2].every(l => l.widths.join() === '1280,390'),
    `v1: ${kinds(leads1) || 'none'} · v2: ${kinds(leads2) || 'none'}`);
  writeFileSync(join(old, 'pain-map.md'), painMap(leads1));
  const before = listing(old);

  // (a) The done-when: 2 Fixed, 1 Still there, 1 New, 3 images, and the earlier folder untouched.
  const a = runSync('recheck.mjs', [V2, '--audit', now, '--recheck', old]);
  const ja = readJson(join(now, 'recheck.json'), { pains: [], new: [], totals: {} });
  const verdictOf = kind => (ja.pains.find(p => (p.leads_then[0] || {}).kind === kind) || {}).verdict;
  ok('recheck: v1 then v2 gives 2 Fixed, 1 Still there and 1 New',
    a.status === 0 && ja.totals.fixed === 2 && ja.totals.still_there === 1 && ja.totals.new === 1 && ja.totals.pains === 3 && ja.totals.decide === 0
      && verdictOf('template-text') === 'Fixed' && verdictOf('tight-padding') === 'Fixed' && verdictOf('sentence-pill') === 'Still there'
      && ja.new.length === 1 && ja.new[0].kind === 'faint-icon' && /^recheck: 2 of 3 fixed, 1 still there, 1 new · /.test(a.stdout),
    `exit ${a.status}: ${a.stdout.trim().slice(0, 60) || a.stderr.trim().slice(0, 160)} · ${say(ja.pains)} · new: ${ja.new.map(n => n.kind).join(', ') || 'none'}`);
  const mda = readText(join(now, 'recheck.md'));
  ok('recheck: recheck.md starts with "2 of 3 fixed, 1 new", then the pain table and the New table',
    mda.startsWith('2 of 3 fixed, 1 new\n') && mda.includes('| Pain | Verdict | Before | After | Image |') && mda.includes('| Lead | Check | What it found | Screenshot |')
      && (mda.match(/^\| P0\d: /gm) || []).length === 3 && /^\| V\d+ \| faint-icon \|/m.test(mda) && /--verdicts "/.test(mda),
    mda.split('\n')[0]);
  const images = pngs(join(now, 'before-after'));
  const sizes = images.map(f => `${f.slice(0, 3)} ${pngWidth(join(now, 'before-after', f))}px ${Math.round(statSync(join(now, 'before-after', f)).size / 1024)} KB`);
  ok('recheck: 3 before-after images, one per earlier pain, each over 1000px wide and over 5 KB',
    images.length === 3 && ['P01-', 'P02-', 'P03-'].every(id => images.some(f => f.startsWith(id))) && images.every(f => pngWidth(join(now, 'before-after', f)) > 1000 && statSync(join(now, 'before-after', f)).size > 5000)
      && ja.pains.every(p => images.includes(p.image.replace('before-after/', '')) && p.shots.length === 2 && p.shots.every(s => s.before && s.after)),
    sizes.join(', ') || 'no images');
  ok('recheck: the earlier audit folder is byte for byte unchanged', listing(old) === before, `${before.split('\n').length} files`);

  // (b) and (c) An audits home that holds the earlier audit, with a 4th pain no lead is linked to. Around
  // it: an older audit of the same site, one dated after the new audit, and another site's audit.
  const home = tmp('v10-home'), cwd = tmp('v10-cwd'), audits = join(home, 'docs', 'shipright', 'audits'), kept = join(audits, '2026-11-20-recheck-app');
  mkdirSync(audits, { recursive: true });
  cpSync(old, kept, { recursive: true });
  writeFileSync(join(kept, 'pain-map.md'), painMap(leads1, ['| P04 | The page has no clear focal point | Home, screens/s01-desktop.png | New users | Taste: T2 | 2 | layout | Found |']));
  for (const other of ['2026-10-01-recheck-app', '2026-12-09-recheck-app', '2026-11-30-other-app']) { mkdirSync(join(audits, other)); writeFileSync(join(audits, other, 'pain-map.md'), painMap(leads1)); }
  const env = { SHIPRIGHT_AUDITS_HOME: home };
  const b = runSync('recheck.mjs', [V2, '--audit', now, '--recheck', 'latest'], { env, cwd });
  const jb = readJson(join(now, 'recheck.json'), { pains: [], totals: {} });
  ok('recheck: --recheck latest finds the latest earlier audit of the same site under SHIPRIGHT_AUDITS_HOME',
    b.status === 0 && resolve(jb.earlier || '.') === resolve(kept) && jb.dates.earlier === '2026-11-20' && jb.dates.now === '2026-12-02',
    `exit ${b.status}: ${(jb.earlier || b.stderr.trim()).slice(-70)}`);
  const p4 = jb.pains.find(p => p.id === 'P04') || {};
  const mdb = readText(join(now, 'recheck.md'));
  ok('recheck: a pain with no linked script lead comes out as Decide, and the table and the count line say so',
    p4.verdict === 'Decide' && p4.decided_by === 'script' && jb.totals.decide === 1 && jb.totals.fixed === 2 && mdb.startsWith('2 of 4 fixed, 1 new, 1 to decide\n')
      && /^\| P04: [^|]*\| Decide \|/m.test(mdb) && /Look at the image and write Fixed, Partly fixed or Still there/.test(mdb) && pngs(join(now, 'before-after')).length === 4,
    `${say(jb.pains)} · ${mdb.split('\n')[0]}`);
  const titleOf = () => { const f = pngs(join(now, 'before-after')).find(n => n.startsWith('P04-')); return f ? createHash('sha1').update(readFileSync(join(now, 'before-after', f))).digest('hex') : ''; };
  const undecided = titleOf();
  const c = runSync('recheck.mjs', [V2, '--audit', now, '--verdicts', 'P04=Partly fixed'], { env, cwd });
  const decided = titleOf();
  const jc = readJson(join(now, 'recheck.json'), { pains: [], totals: {} }), mdc = readText(join(now, 'recheck.md'));
  const again = runSync('recheck.mjs', [V2, '--audit', now], { env, cwd });
  const jd = readJson(join(now, 'recheck.json'), { pains: [], totals: {} }), mdd = readText(join(now, 'recheck.md'));
  const p4of = j => j.pains.find(p => p.id === 'P04') || {};
  ok('recheck: --verdicts "P04=Partly fixed" is written into recheck.md, recheck.json, the count line and the image, and the next run keeps it',
    c.status === 0 && decided && decided !== undecided && p4of(jc).verdict === 'Partly fixed' && p4of(jc).decided_by === 'reviewer' && jc.totals.partly_fixed === 1 && jc.totals.decide === 0
      && mdc.startsWith('2 of 4 fixed, 1 new\n') && /^\| P04: [^|]*\| Partly fixed/m.test(mdc) && /^recheck: 2 of 4 fixed, 1 partly fixed, 1 still there, 1 new · /.test(c.stdout)
      && again.status === 0 && p4of(jd).verdict === 'Partly fixed' && mdd.startsWith('2 of 4 fixed, 1 new\n'),
    `${c.stdout.trim().slice(0, 62) || c.stderr.trim().slice(0, 160)} · next run: P04 ${p4of(jd).verdict}`);
  const bad = runSync('recheck.mjs', [V2, '--audit', now, '--verdicts', 'P04=Maybe'], { env, cwd });
  ok('recheck: a verdict that is not Fixed, Partly fixed or Still there is a usage error (exit 2)', bad.status === 2 && /is not a verdict/.test(bad.stderr), `exit ${bad.status}: ${bad.stderr.trim().slice(0, 100)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let hasPw = false;
  try { createRequire(join(root, 'package.json'))('playwright'); hasPw = true; } catch {}
  const results = [];
  await recheckTests((name, pass, note = '') => results.push({ name, pass, note }), { hasPw });
  for (const t of results) console.log(`${t.pass ? 'PASS' : 'FAIL'}  ${t.name}${t.note ? `  (${t.note})` : ''}`);
  const failed = results.filter(t => !t.pass).length;
  console.log(`\n${results.length - failed} of ${results.length} checks pass${hasPw ? '' : ' (Playwright not installed: browser checks skipped)'}`);
  process.exit(failed ? 1 : 0);
}

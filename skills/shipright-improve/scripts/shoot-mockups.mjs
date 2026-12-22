#!/usr/bin/env node
// Shoot the mockups and run the audit's own page checks on them. Writes self-check.md.
// Usage: node <skill>/scripts/shoot-mockups.mjs <improve folder> [--explain "V02: why it stays"]...
//        node <skill>/scripts/shoot-mockups.mjs <improve folder> --tiles
//        node <skill>/scripts/shoot-mockups.mjs <improve folder> --layouts
// Reads improve.json (the 3 chosen screens), mockups/<screen>.html (one file per screen), mockups/notes.md
// (which pains each mockup fixes) and the audit's results.
//   Tokens: a mockup with <style id="tokens"></style> gets tokens.css written into it, so every file stands
//   on its own and all of them use the same values.
//   States: <meta name="shipright-states" content="empty, loading, error"> names the states a mockup can
//   show besides its main one. Each is opened as <file>.html#state=empty.
// Writes, all in the improve folder:
//   mockups/shots/<screen>-1280.png and -390.png, and <screen>-<state>-1280.png and -390.png
//   mockups/checks/      what visual.mjs, components.mjs and consistency.mjs of the audit wrote
//   self-check.md        the pains, the leads, the slop count and the design-system line, now against then
//   self-check.json      the same for check-improve.mjs
// --explain  a lead that stays, and why. Kept for later runs, for as long as the lead is the same. When no
//            mockup changed since the last run, nothing is shot or checked again.
// --tiles    only shoot directions/*.html (the style tiles) at 1280, next to each file
// --layouts  only shoot layouts/*.html (the grey box layouts) at 1280 and 390, the whole page, next to each
//            file: layouts/<screen>-1-1280.png. It names a layout of a chosen screen that is not there yet.
// It changes nothing in the app or the audit. Exit 0 ran, 2 usage, a missing mockup or no Playwright.
import { openContext, openTarget, settle, viewportFor } from '../../shipright-audit/scripts/browser.mjs';
import { readAudit, readImprove, readNotes, readJson, readText, isFile, isDir, stampOf, WIDTHS } from './read-audit.mjs';
import { mkdirSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const args = process.argv.slice(2);
const stop = msg => { console.error(`shoot-mockups: ${msg}`); process.exit(2); };
const folder = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--explain');
if (!folder) stop('usage: node <skill>/scripts/shoot-mockups.mjs <improve folder> [--explain "V02: why it stays"] | --tiles | --layouts');
const { dir, info } = readImprove(folder, 'shoot-mockups');
const TOKENS = /(<style[^>]*\bid=["']?tokens["']?[^>]*>)[\s\S]*?(<\/style>)/i;
const tokens = readText(join(dir, 'tokens.css')).trim();
const fillTokens = file => {
  const html = readText(file);
  if (!tokens || !TOKENS.test(html)) return TOKENS.test(html);
  const next = html.replace(TOKENS, (all, open, close) => `${open}\n${tokens}\n${close}`);
  if (next !== html) writeFileSync(file, next);
  return true;
};
const open = async url => openContext({ name: 'shoot-mockups', url, viewport: viewportFor(1280) });
// Everything a page loads from another host: a mockup must stand on its own.
const outside = (page, seen) => page.on('request', r => { const u = r.url(); if (/^https?:/.test(u) && !/^https?:\/\/127\.0\.0\.1[:/]/.test(u)) seen.add(new URL(u).host); });

// Two sets of single pages that are only shot, never checked: the style tiles and the grey box layouts.
const set = args.includes('--layouts') ? { folder: 'layouts', what: 'layout', widths: WIDTHS } : args.includes('--tiles') ? { folder: 'directions', what: 'style tile', widths: [1280] } : null;
if (set) {
  const from = join(dir, set.folder), files = (isDir(from) ? readdirSync(from) : []).filter(n => /\.html?$/i.test(n)).sort();
  if (!files.length) stop(`${from} holds no .html ${set.what}.`);
  const site = await openTarget(join(from, files[0]), 'shoot-mockups'), opened = await open(site.startUrl);
  try {
    for (const w of set.widths) {
      await opened.page.setViewportSize(viewportFor(w));
      for (const n of files) {
        await opened.page.goto(new URL(encodeURIComponent(n), site.startUrl).href, { waitUntil: 'load' });
        await settle(opened.page);
        const layout = set.folder === 'layouts';
        await opened.page.screenshot({ path: join(from, n.replace(/\.html?$/i, layout ? `-${w}.png` : '.png')), fullPage: layout });
      }
    }
  } finally { await opened.close(); site.stop(); }
  console.log(`shoot-mockups: ${files.length} ${set.what}(s) at ${set.widths.join(' and ')}, ${files.length * set.widths.length} screenshots · ${from}`);
  const absent = set.folder === 'layouts' ? (info.screens || []).flatMap(s => [1, 2].map(n => `${s.slug}-${n}.html`)).filter(n => !files.includes(n)) : [];
  if (absent.length) console.log(`shoot-mockups: not there yet: ${absent.map(n => `layouts/${n}`).join(', ')}. Each chosen screen needs 2 layouts.`);
  process.exit(0);
}

const screens = info.screens || [];
if (!screens.length) stop('improve.json names no screens yet. Run pick-screens.mjs with --choose first.');
const mock = join(dir, 'mockups'), shotsDir = join(mock, 'shots'), checks = join(mock, 'checks');
const missing = screens.filter(s => !isFile(join(mock, `${s.slug}.html`)));
if (missing.length) stop(`no mockup for ${missing.map(s => `${s.name} (mockups/${s.slug}.html)`).join(', ')}. Mockups made in Claude Design are saved there as HTML too.`);

// ---- What the last run said, and the reasons given for its leads ------------------------------------
const last = readJson(join(dir, 'self-check.json'), {});
const keyOf = l => `${l.kind}|${l.screens.join(',')}|${String(l.what).replace(/\d+/g, '#')}`;
const reasons = new Map((last.leads || []).filter(l => l.explained).map(l => [keyOf(l), l.explained]));
args.forEach((a, i) => {
  if (a !== '--explain') return;
  const m = String(args[i + 1] || '').match(/^\s*([VUC]\d+)\s*[:=]\s*(.+)$/s);
  if (!m || m[2].trim().split(/\s+/).length < 3) stop('--explain needs a lead and a reason, like --explain "V02: the row scrolls sideways on purpose".');
  const lead = (last.leads || []).find(l => l.id === m[1]);
  if (!lead) stop(`--explain names ${m[1]}, which is not a lead in self-check.md. The leads are: ${(last.leads || []).map(l => l.id).join(', ') || 'none'}.`);
  reasons.set(keyOf(lead), m[2].trim());
});

// ---- 1. Screenshots -----------------------------------------------------------------------------------
const noTokens = screens.filter(s => !fillTokens(join(mock, `${s.slug}.html`))).map(s => s.name);
const made = stampOf(dir, screens);
// Only a reason was added and no mockup changed: the last screenshots and checks still hold.
const shoot = !(args.includes('--explain') && last.made_from === made && (last.mockups || []).length && last.mockups.every(m => Object.values(m.shots).every(x => WIDTHS.every(w => isFile(join(dir, x[w]))))) && ['visual', 'components', 'consistency'].every(n => isFile(join(checks, n, `${n}.json`))));
const hosts = new Set(shoot ? [] : last.loads_from), shot = shoot ? [] : last.mockups, same = shoot ? [] : last.same_as_main || [];
if (shoot) {
  rmSync(shotsDir, { recursive: true, force: true });
  rmSync(checks, { recursive: true, force: true });
  mkdirSync(shotsDir, { recursive: true });
  const site = await openTarget(join(mock, `${screens[0].slug}.html`), 'shoot-mockups');
  const opened = await open(site.startUrl);
  outside(opened.page, hosts);
  try {
    const page = opened.page;
    for (const s of screens) {
      const url = new URL(`${s.slug}.html`, site.startUrl).href;
      const meta = (readText(join(mock, `${s.slug}.html`)).match(/<meta[^>]*name=["']shipright-states["'][^>]*>/i) || [''])[0];
      const states = ((meta.match(/content=["']([^"']*)["']/i) || [])[1] || '').split(',').map(x => x.trim().toLowerCase()).filter(x => /^[a-z0-9-]+$/.test(x) && x !== 'main');
      const row = { screen: s.name, slug: s.slug, states: ['main', ...states], shots: {} };
      for (const w of WIDTHS) {
        await page.setViewportSize(viewportFor(w));
        let main = null;
        for (const state of row.states) {
          await page.goto('about:blank'); // a new state is a new load, never a change of the hash in place
          await page.goto(state === 'main' ? url : `${url}#state=${state}`, { waitUntil: 'load' });
          await settle(page);
          const name = `${s.slug}${state === 'main' ? '' : `-${state}`}-${w}.png`;
          const image = await page.screenshot({ path: join(shotsDir, name), fullPage: true });
          if (state === 'main') main = image; else if (main && image.equals(main)) same.push(`${s.name}, ${state}, at ${w}`);
          (row.shots[state] ??= {})[w] = `mockups/shots/${name}`;
        }
      }
      shot.push(row);
    }
  } finally { await opened.close(); site.stop(); }

  // ---- 2. The audit's own checks, on the mockups ----------------------------------------------------------
  const auditScripts = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'shipright-audit', 'scripts');
  const first = join(mock, `${screens[0].slug}.html`), mainPages = screens.slice(1).map(s => `${s.slug}.html`);
  const statePages = shot.flatMap(r => r.states.slice(1).map(st => `${r.slug}.html#state=${st}`));
  // The 3 checks share nothing (no sign-in, no files), so they run at the same time.
  const check = (name, pages) => new Promise(done => {
    const p = spawn(process.execPath, [join(auditScripts, `${name}.mjs`), first, '--out', join(checks, name), ...(pages.length ? ['--routes', pages.join(',')] : [])], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.on('error', e => done(`${name}.mjs (${e.message})`));
    p.on('close', code => done(code === 0 ? null : `${name}.mjs (exit ${code}: ${err.trim().split('\n').pop()})`));
  });
  const failed = (await Promise.all([check('visual', [...mainPages, ...statePages]), check('components', [...mainPages, ...statePages]), check('consistency', mainPages)])).filter(Boolean);
  if (failed.length) stop(`the audit's checks did not run on the mockups: ${failed.join('; ')}`);
}

const audit = readAudit(info.audit);
const results = from => ['visual', 'components', 'consistency'].map(n => ({ n, json: readJson(join(from, n, `${n}.json`), null) }));
const pathOf = u => { try { const x = new URL(String(u), 'http://local'); return x.pathname.replace(/\/index\.html?$/i, '/') + x.hash.replace(/^#\/?$/, ''); } catch { return String(u); } };
const pagesOf = l => (l.pages || (l.page ? [l.page] : [])).map(String);
const leads = results(checks).flatMap(({ n, json }) => ((json && json.leads) || []).map(l => {
  const on = [...new Set(pagesOf(l).map(p => screens.find(s => decodeURIComponent(pathOf(p)).split('#')[0].endsWith(`/${s.slug}.html`))?.name).filter(Boolean))];
  const states = [...new Set(pagesOf(l).map(p => (String(p).match(/#state=([\w-]+)/) || [, 'main'])[1]))];
  return { id: l.id, kind: l.kind, what: l.what, screens: on, states, widths: l.widths || [], shot: l.shot ? `mockups/checks/${n}/${l.shot}` : null };
}));
// A lead the audit had on the same screen is an old one that is still there. The rest came with the mockup.
const thenLeads = results(info.audit).flatMap(({ json }) => ((json && json.leads) || []).map(l => ({ id: l.id, kind: l.kind, screens: screens.filter(s => s.url && pagesOf(l).some(p => pathOf(p) === pathOf(s.url))).map(s => s.name) })));
for (const l of leads) {
  l.known = (thenLeads.find(t => t.kind === l.kind && t.screens.some(s => l.screens.includes(s))) || {}).id || null;
  l.explained = reasons.get(keyOf(l)) || null;
}

// ---- 3. Every pain on the 3 screens: gone, still measured, or out of the checks' sight --------------------
const notes = readNotes(dir, screens);
const pains = screens.flatMap(s => audit.pains.filter(p => (s.pains || []).includes(p.id)).map(p => {
  const note = notes.get(s.name).pains.get(p.id);
  const linked = audit.ledger.filter(r => r.pains.includes(p.id)).map(r => ({ id: r.lead, kind: (thenLeads.find(t => t.id === r.lead) || {}).kind || null }));
  const seen = linked.filter(l => l.kind), blind = linked.filter(l => !l.kind);
  const still = leads.filter(l => l.screens.includes(s.name) && seen.some(x => x.kind === l.kind));
  let verdict, why;
  if (!note || !note.status) { verdict = 'Not named'; why = 'mockups/notes.md does not say Fixed or Later for it'; }
  else if (note.status === 'Later') { verdict = 'Left for later'; why = note.text || 'no reason given'; }
  else if (still.length) { verdict = 'Still measured'; why = `${still.map(l => `${l.id} (${l.kind})`).join(', ')}: fix the mockup, or explain the lead`; if (still.every(l => l.explained)) { verdict = 'Fixed'; why = still.map(l => `${l.id} is explained: ${l.explained}`).join('; '); } }
  else if (seen.length && !blind.length) { verdict = 'Fixed'; why = `${seen.map(l => `${l.id} (${l.kind})`).join(', ')} is not measured any more`; }
  else { verdict = 'Judge by eye'; why = `the checks cannot see it: ${linked.length ? `${blind.map(l => l.id).join(', ')} came from a check that does not run on mockups` : 'no script lead is linked to it'}. Notes: ${note.text || 'nothing said'}`; }
  return { id: p.id, screen: s.name, severity: p.severity, summary: p.summary, verdict, why };
}));

// ---- 4. The slop count and the design-system line, then and now --------------------------------------------
const visual = readJson(join(checks, 'visual', 'visual.json'), {}), consistency = readJson(join(checks, 'consistency', 'consistency.json'), {});
const slop = { before: audit.slop ? audit.slop.signs : null, after: visual.slop ? visual.slop.signs : null, line: visual.slop ? visual.slop.line : '' };
const system = { before: audit.design_system || null, after: consistency.design_system ? consistency.design_system.summary : null };
const stylesIn = line => (line ? [...line.matchAll(/(\d+)\s+[a-z -]+?\s+styles?\b/gi)].reduce((n, m) => n + Number(m[1]), 0) : null);
const less = (a, b, what) => (a === null || a === undefined ? `the audit has no ${what} to compare with` : b < a ? 'down' : b === a ? (b === 0 ? 'still none' : '**not down**') : '**up**');

const open_ = leads.filter(l => !l.explained);
writeFileSync(join(dir, 'self-check.json'), JSON.stringify({ made_from: made, mockups: shot, leads, pains, slop, design_system: system, loads_from: [...hosts], same_as_main: same }, null, 2) + '\n');
const bar = t => String(t ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
const md = [`# Self-check: ${info.site}`, '', `${screens.length} mockups at 1280 and 390 wide, checked with the audit's own scripts. ${pains.filter(p => p.verdict === 'Fixed').length} pain(s) gone in the checks, ${pains.filter(p => p.verdict === 'Judge by eye').length} to judge by eye, ${pains.filter(p => p.verdict === 'Left for later').length} left for later. ${leads.length} lead(s), ${open_.length} to fix or explain.`, '',
  '## Then and now', '', '| | The audit | The mockups | |', '|---|---|---|---|',
  `| Slop signs | ${slop.before ?? 'not counted'} of 10 | ${bar(slop.line)} | ${less(slop.before, slop.after, 'slop count')} |`,
  `| Design system | ${bar(system.before) || 'not measured'} | ${bar(system.after) || 'not measured'} | ${less(stylesIn(system.before), stylesIn(system.after) ?? 0, 'design-system line')} |`, '',
  'The audit counted the whole app and this counts 3 screens, so a small drop on its own proves little.', '',
  '## Pains on these screens', '', '| Pain | Screen | What happens | Verdict | Why |', '|---|---|---|---|---|',
  ...(pains.length ? pains.map(p => `| ${p.id} | ${bar(p.screen)} | ${bar(p.summary)} | ${p.verdict} | ${bar(p.why)} |`) : ['| none | | The audit has no pain on these screens | | |']), '',
  '## Leads on the mockups', '', 'Fix each one in the mockup, or say why it stays: run this again with `--explain "V02: <why>"`. **New** means the audit did not have it on that screen.', '',
  '| Lead | Check | What it measured | Screens | Widths | New | Screenshot | Decision |', '|---|---|---|---|---|---|---|---|',
  ...(leads.length ? leads.map(l => `| ${l.id} | ${l.kind} | ${bar(l.what)} | ${bar(l.screens.join(', '))}${l.states.some(x => x !== 'main') ? ` (${l.states.join(', ')})` : ''} | ${l.widths.join(', ')} | ${l.known ? `no, was ${l.known}` : '**yes**'} | ${l.shot || 'none'} | ${l.explained ? `Stays: ${bar(l.explained)}` : '**Fix or explain**'} |`) : ['| none | | No lead | | | | | |']), '',
  '## Screenshots', '', '| Screen | State | 1280 | 390 |', '|---|---|---|---|',
  ...shot.flatMap(r => r.states.map(st => `| ${bar(r.screen)} | ${st} | \`${r.shots[st][1280]}\` | \`${r.shots[st][390]}\` |`))];
const notesOut = [
  ...(hosts.size ? [`- Not self-contained: a mockup loads from ${[...hosts].join(', ')}. Put what it needs in the file.`] : []),
  ...(tokens && noTokens.length ? [`- ${noTokens.join(', ')} has no \`<style id="tokens"></style>\`, so tokens.css is not in it.`] : []),
  ...(same.length ? [`- A state that looks the same as the main one: ${same.join('; ')}. Does the mockup read \`#state=\`?`] : []),
];
if (notesOut.length) md.push('', '## Look at', '', ...notesOut);
writeFileSync(join(dir, 'self-check.md'), md.join('\n') + '\n');
console.log(`shoot-mockups: ${screens.length} mockups, ${shot.reduce((n, r) => n + r.states.length * 2, 0)} screenshots, ${leads.length} lead(s), ${open_.length} to fix or explain, slop ${slop.before ?? '?'} to ${slop.after ?? '?'} · ${join(dir, 'self-check.md')}`);
for (const n of notesOut) console.log(n.replace(/^- /, 'shoot-mockups: '));

#!/usr/bin/env node
// Compare a built page with its approved mockup, at 1280 and 390, and make the picture for the owner.
// Usage: node <skill>/scripts/match.mjs <build folder> --screen <name> --url <http://localhost:...> [--route </path>]
//                                       [--explain "D02: why it stays"]...
//        node <skill>/scripts/match.mjs <build folder> --picture --screen <name> --url <http://localhost:...>
//        node <skill>/scripts/match.mjs <build folder> --before --url <http://localhost:...> [--route "<Screen>=/path"]...
//        node <skill>/scripts/match.mjs <build folder> --pairs --url <http://localhost:...>
//        node <skill>/scripts/match.mjs <build folder> --mockup --screen <name>
//   --screen   opens the built page and the mockup (mockups/<screen>.html in the improve folder, or a quick one
//              in the build folder) and measures both: the order of the parts, place and size, type, color
//              roles, space, corners and motion. Under 4px is not a difference. The page must show the same
//              sample content as the mockup, or every changed word counts.
//   --route    where the screen is in the local app, when that is not the audit's address. Kept in build.json
//   --explain  a difference that stays, and why. "D02: later: <theme>" holds until that theme is built.
//              "rest: later: <theme>" says it for every difference that has no reason yet
//   --picture  for a screen that needs no mockup (only words, a rule or a color role): before and built, no comparing
//   --before   the "before" pictures of the 3 screens, from the local app before any change
//   --pairs    the before and after pairs at the end, with the re-check's own maker
//   --mockup   fill a quick mockup with tokens.css and take its picture, to show before building
//   --session, --profile   a sign-in for the local app, made with the audit's login.mjs on the local address
// Only a page on this computer is opened, with the live block on.
// Writes match/<screen>.json, match/<screen>-1280.png and -390.png (before, mockup, built, and the differences
// in words). Exit 0 no open difference, 1 some are open, 2 usage or a page that does not open.
import { readJson, readText, isFile, loose, slugOf, WIDTHS } from '../../shipright-improve/scripts/read-audit.mjs';
import { motionTokens } from '../../shipright-improve/scripts/motion.mjs';
import { dataUrl, esc, topOf, shootPair } from '../../shipright-audit/scripts/pair.mjs';
import { openContext, openTarget, settle, viewportFor, signInFlags } from '../../shipright-audit/scripts/browser.mjs';
import { readBuild, git, stampOf, changedFiles, isLocal } from './read-build.mjs';
import { PARTS, ROLES, compare } from './measure.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2), stop = msg => { console.error(`match: ${msg}`); process.exit(2); };
const TAKES = ['--screen', '--url', '--route', '--explain', '--session', '--profile'];
const all = n => args.flatMap((a, i) => (a === n ? [args[i + 1] || stop(`${n} needs a value.`)] : [])), flag = n => all(n)[0];
const folder = args.find((a, i) => !a.startsWith('--') && !TAKES.includes(args[i - 1]));
const mode = ['--before', '--pairs', '--mockup', '--picture'].find(m => args.includes(m)) || '--screen';
if (!folder || (['--screen', '--mockup', '--picture'].includes(mode) && !flag('--screen'))) stop('usage: node <skill>/scripts/match.mjs <build folder> --screen <name> --url <http://localhost:...> | --before | --pairs | --mockup');
const build = readBuild(folder, 'match'), { dir, info } = build;
const url = flag('--url');
if (mode !== '--mockup') {
  let u; try { u = new URL(url); } catch { stop('--url is the local address of the app, like http://localhost:3000.'); }
  if (!isLocal(u.hostname)) stop(`${u.hostname} is not on this computer. Build never opens the live app.`);
}
process.env.SHIPRIGHT_BLOCK_LIVE ||= join(dir, 'live.jsonl');
process.env.SHIPRIGHT_LIVE_TOO ||= (info.live_too || []).join(',');
createRequire(import.meta.url)('./block-live.cjs');

const screenOf = name => info.screens.find(s => loose(s.name) === loose(name)) || info.screens.find(s => s.slug === slugOf(name));
const three = info.screens.filter(s => s.designed);
for (const r of all('--route')) {
  const [, name, path] = r.match(/^(?:([^=/]+)=)?(\/.*)$/) || stop('--route is a path, like /library, or "Library=/library".');
  const s = screenOf(name || flag('--screen') || '') || stop(`no screen called ${name || flag('--screen') || '(none)'}. The screens are: ${info.screens.map(x => x.name).join(', ')}.`);
  s.local = path; build.save({ screens: info.screens });
}
const addressOf = s => new URL(s.local || s.route.replace(/^\/index\.html(?=$|#)/, '/'), url).href;
const signIn = signInFlags(args, 'match');
const opened = await openContext({ name: 'match', url: mode === '--mockup' ? 'about:blank' : url, viewport: viewportFor(1280), session: signIn.session, profile: signIn.profile });
const { page } = opened;
const fail = async msg => { await opened.close(); stop(msg); };
const visit = async (address, w, what) => {
  await page.setViewportSize(viewportFor(w));
  // A page with only another #part does not load again by itself.
  await page.goto('about:blank');
  const r = await page.goto(address, { waitUntil: 'load', timeout: 30000 }).catch(e => ({ error: String(e.message).split('\n')[0] }));
  if (r?.error || (r && r.status() >= 400)) await fail(`${what} does not open at ${address}: ${r.error || `status ${r.status()}`}. Is the app running (run.mjs <build folder> -- <start command>)? Another address: --route.`);
  await settle(page);
};
const shoot = async (to, name) => { mkdirSync(join(dir, to), { recursive: true }); await page.evaluate(() => { scrollTo(0, 0); document.getAnimations().forEach(a => { try { a.finish(); } catch {} }); }); const file = join(dir, to, name); await page.screenshot({ path: file, fullPage: true }); return file; };
const TOKENS = /(<style[^>]*\bid=["']?tokens["']?[^>]*>)[\s\S]*?(<\/style>)/i;

if (mode === '--before' || mode === '--pairs') {
  if (mode === '--before' && changedFiles(info.app, info.base).some(f => !info.unsaved_at_start.includes(f))) await fail('the app has changes already, so this is not "before" any more.');
  const to = mode === '--before' ? 'before' : 'before-after/after', titles = new Map();
  for (const s of three) for (const w of WIDTHS) { await visit(addressOf(s), w, s.name); await shoot(to, `${s.slug}-${w}.png`); titles.set(s.name, await page.evaluate(() => document.body.innerText.slice(0, 2000))); }
  const twins = [...titles].filter(([n, t]) => [...titles].some(([m, u]) => m !== n && t === u)).map(([n]) => n);
  if (twins.length) console.log(`match: ${twins.join(' and ')} show the same page. Is the address right? Pass --route "<Screen>=/path".`);
  if (mode === '--pairs') for (const s of three) for (const w of WIDTHS) {
    const parts = join(dir, 'before-after', 'parts'); mkdirSync(parts, { recursive: true });
    const was = isFile(join(dir, 'before', `${s.slug}-${w}.png`)) ? join(parts, `${s.slug}-${w}-before.png`) : null, now = join(parts, `${s.slug}-${w}-after.png`);
    if (was) await topOf(page, join(dir, 'before', `${s.slug}-${w}.png`), was, w);
    await topOf(page, join(dir, to, `${s.slug}-${w}.png`), now, w);
    await shootPair(page, { title: s.name, rows: [{ width: w, before: was, beforeDate: `${info.date}, sample data`, after: now, afterDate: `${info.branch}, sample data`, none: 'No picture was taken before the build.' }] }, join(dir, 'before-after', `${s.slug}-${w}.png`));
  }
  if (mode === '--pairs') build.save({ pairs_from: stampOf(info.app, info.base) });
  await opened.close();
  console.log(`match: ${three.length * WIDTHS.length} ${mode === '--before' ? 'before pictures' : 'before and after pairs'} · ${join(dir, mode === '--before' ? 'before' : 'before-after')}`);
  process.exit(0);
}

const screen = screenOf(flag('--screen')) || { name: flag('--screen'), slug: slugOf(flag('--screen')), route: '/' };
if (mode === '--picture') {
  for (const w of WIDTHS) {
    await visit(addressOf(screen), w, screen.name);
    const parts = join(dir, 'match', 'parts'), built = await shoot('match/parts', `${screen.slug}-${w}-built.png`), now = join(parts, `${screen.slug}-${w}-top2.png`);
    const old = join(dir, 'before', `${screen.slug}-${w}.png`), was = isFile(old) ? join(parts, `${screen.slug}-${w}-top0.png`) : null;
    if (was) await topOf(page, old, was, w);
    await topOf(page, built, now, w);
    await shootPair(page, { title: screen.name, rows: [{ width: w, before: was, beforeDate: info.date, after: now, afterDate: 'built', none: 'No picture from before the build.' }] }, join(dir, 'match', `${screen.slug}-${w}.png`));
  }
  writeFileSync(join(dir, 'match', `${screen.slug}.json`), JSON.stringify({ screen: screen.name, slug: screen.slug, at: new Date().toISOString(), mockup: null, made_from: stampOf(info.app, info.base), differences: [] }, null, 2) + '\n');
  await opened.close();
  console.log(`match: ${screen.name}, before and built, at ${WIDTHS.join(' and ')} · ${join(dir, 'match')}`);
  process.exit(0);
}
const mockups = [join(info.improve, 'mockups', `${screen.slug}.html`), join(dir, 'mockups', `${screen.slug}.html`)], mockup = (mode === '--mockup' ? mockups.slice(1) : mockups).find(isFile);
if (!mockup) await fail(`no mockup of ${screen.name}${mode === '--mockup' ? ` in ${mockups[1]}` : ''}. Improve did not draw this screen: make a quick one first, with the approved tokens.css, and show it to the owner.`);
if (mockup === mockups[1]) {
  const html = readText(mockup), tokens = readText(join(info.improve, 'tokens.css')).trim();
  if (!TOKENS.test(html)) await fail(`${mockup} has no <style id="tokens"></style>. Put an empty one first in its head: it is filled from the approved tokens.css.`);
  writeFileSync(mockup, html.replace(TOKENS, (x, a, b) => `${a}\n${tokens}\n${b}`));
}
const site = await openTarget(mockup, 'match');
if (mode === '--mockup') {
  for (const w of WIDTHS) { await visit(site.startUrl, w, 'the mockup'); await shoot('mockups/shots', `${screen.slug}-${w}.png`); }
  await opened.close(); site.stop();
  console.log(`match: the quick mockup of ${screen.name} at ${WIDTHS.join(' and ')} · ${join(dir, 'mockups', 'shots')}. Show it, and wait for the owner's yes.`);
  process.exit(0);
}

// ---- Measure both, at both widths ------------------------------------------------------------------------
const system = readText(join(info.improve, 'design-system.md')), kept = /motion system:\**\s*kept from the app/i.test(system) ? motionTokens(system) : null;
const motion = kept?.durations.size && kept.curves.size ? kept : motionTokens(readText(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'shipright-improve', 'references', 'motion-system.md')));
const found = new Map(), shots = {};
let roles = {};
for (const w of WIDTHS) {
  await visit(site.startUrl, w, 'the mockup');
  roles = { ...await page.evaluate(ROLES), ...roles };
  const mock = await page.evaluate(PARTS), mockShot = await shoot('match/parts', `${screen.slug}-${w}-mockup.png`);
  await visit(addressOf(screen), w, screen.name);
  const built = await page.evaluate(PARTS), builtShot = await shoot('match/parts', `${screen.slug}-${w}-built.png`);
  if (!built.parts.length) await fail(`${addressOf(screen)} shows nothing.`);
  shots[w] = [isFile(join(dir, 'before', `${screen.slug}-${w}.png`)) ? join(dir, 'before', `${screen.slug}-${w}.png`) : null, mockShot, builtShot];
  for (const d of compare(mock, built, { roles, motion })) { const k = `${d.part}|${d.what}|${d.said}`; found.set(k, { ...d, widths: [...(found.get(k)?.widths || []), w] }); }
}
site.stop();

// A reason holds while the difference is the same one. Numbers may move a little.
const file = join(dir, 'match', `${screen.slug}.json`), last = readJson(file, { differences: [] }), same = d => `${d.part}|${d.what}|${d.said.replace(/\d+/g, '#')}`;
const reasons = new Map(last.differences.filter(d => d.explained).map(d => [same(d), d.explained]));
let rest = null;
for (const e of all('--explain')) {
  if (/^\s*rest\s*[:=]\s*later\b.{4,}/i.test(e)) { rest = e.replace(/^\s*rest\s*[:=]\s*/i, '').trim(); continue; }
  const [, id, why] = e.match(/^\s*(D\d+)\s*[:=]\s*(.+)$/s) || [], d = last.differences.find(x => x.id === id);
  if (!why || why.trim().split(/\s+/).length < 3) await fail('--explain needs a difference and a reason, like --explain "D02: file picker of the phone kept, it opens the photos too".');
  if (!d) await fail(`${id} is not in ${file}. The differences there are: ${last.differences.map(x => x.id).join(', ') || 'none'}.`);
  reasons.set(same(d), why.trim());
}
const ORDER = ['missing', 'extra', 'order', 'size', 'place', 'space', 'type', 'color', 'corner', 'shadow', 'kind', 'words', 'motion'];
const differences = [...found.values()].sort((a, b) => ORDER.indexOf(a.what) - ORDER.indexOf(b.what)).map((d, i) => ({ id: `D${String(i + 1).padStart(2, '0')}`, ...d, explained: reasons.get(same(d)) || rest }));
const open = differences.filter(d => !d.explained);
writeFileSync(file, JSON.stringify({ screen: screen.name, slug: screen.slug, at: new Date().toISOString(), address: new URL(addressOf(screen)).pathname, mockup: mockup === mockups[0] ? 'improve' : 'quick', made_from: stampOf(info.app, info.base), commit: git(info.app, 'rev-parse', 'HEAD').out, differences }, null, 2) + '\n');

for (const w of WIDTHS) {
  const top = [];
  for (const [i, src] of shots[w].entries()) { const to = join(dir, 'match', 'parts', `${screen.slug}-${w}-top${i}.png`); if (src) await topOf(page, src, to, w); top.push(src ? to : null); }
  const here = differences.filter(d => d.widths.includes(w));
  const column = (label, src) => `<div class="col"><p class="label">${label}</p>${src ? `<img src="${dataUrl(src)}" alt="">` : '<p class="none">No picture from before the build.</p>'}</div>`;
  await page.setViewportSize({ width: 1800, height: 600 });
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>* { box-sizing: border-box; } body { margin: 0; padding: 40px; width: 1800px; background: #fff; color: #111; font: 18px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; } h1 { margin: 0 0 24px; font-size: 32px; line-height: 1.25; } p { margin: 0; } .cols { display: flex; gap: 24px; align-items: flex-start; } .col { width: 557px; } .label { font-weight: 700; margin-bottom: 8px; } img { display: block; max-width: 100%; max-height: 820px; border: 1px solid #c8c8c8; } .none { border: 1px dashed #aaa; padding: 24px; color: #555; } ul { margin: 28px 0 0; padding-left: 22px; } li { margin-bottom: 6px; } li span { color: #555; }</style><h1>${esc(screen.name)}, ${w} wide</h1><div class="cols">${column('Before', top[0])}${column('Mockup', top[1])}${column('Built', top[2])}</div>${here.length ? `<ul>${here.slice(0, 20).map(d => `<li>${esc(d.said)}${d.explained ? ` <span>· stays: ${esc(d.explained)}</span>` : ''}</li>`).join('')}${here.length > 20 ? `<li>and ${here.length - 20} more, in match/${screen.slug}.json</li>` : ''}</ul>` : '<ul><li>No difference to the mockup.</li></ul>'}`, { waitUntil: 'load' });
  await page.evaluate(() => Promise.all([...document.images].map(i => i.decode().catch(() => {}))));
  await page.screenshot({ path: join(dir, 'match', `${screen.slug}-${w}.png`), fullPage: true });
}
await opened.close();
differences.forEach(d => console.log(`${d.id} @${d.widths.join(' and ')}  ${d.said}${d.explained ? `  (stays: ${d.explained})` : ''}`));
console.log(open.length ? `match: ${open.length} difference(s) to fix, or to explain with --explain "D01: <why it stays>".` : `match: ${screen.name} matches the mockup${differences.length ? `, ${differences.length} difference(s) explained` : ''}.`);
console.log(`match: pictures: ${WIDTHS.map(w => join(dir, 'match', `${screen.slug}-${w}.png`)).join(' and ')}`);
process.exit(open.length ? 1 : 0);

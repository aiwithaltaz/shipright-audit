#!/usr/bin/env node
// One list from everything the scripts measured, and the pictures to judge (new in 0.15).
// Usage: node <skill>/scripts/leads.mjs --audit <audit>
// Reads the JSON the other scripts left in the audit folder. Leads of one kind are one row, ranked, with the
// rule's exception and fix from references/checks.md next to it, so nobody has to read the JSON or look a
// rule up. Writes:
//   leads.md      coverage, the ranked leads, what was held or could not be opened, states not seen
//   leads.json    the same, with every place. A lead is named by its kind ("arrow-on-edge"), and "ids" are the
//                 leads it was made of (V03, H01). report.mjs, check-findings.mjs and recheck.mjs read it.
//   sheets/<screen>.png   one per screen: 1280 and 390 side by side
//   sheets/leads-N.png    the crops of the leads, 9 on a sheet, each with its lead's name
// Exit 0 ran, 2 usage or missing Playwright.
import { auditFolder, loadPlaywright, launch, splitView } from './browser.mjs';
import { dataUrl, esc, pngSize } from './pair.mjs';
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const readJson = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const refs = join(dirname(fileURLToPath(import.meta.url)), '..', 'references');

// references/checks.md as data: [{ id, group, rule, how, kinds, not, fix, from }].
export function readChecks(text = readFileSync(join(refs, 'checks.md'), 'utf8')) {
  let group = '';
  return text.split('\n').flatMap(line => {
    const h = line.match(/^## (.+)/); if (h) { group = h[1].trim(); return []; }
    const c = line.startsWith('| ') ? line.replace(/^\| | \|$/g, '').split(' | ') : [];
    if (c.length !== 6 || !/^[A-Z]\d+$/.test(c[0])) return [];
    return [{ id: c[0], group, rule: c[1], how: c[2].startsWith('script') ? 'script' : 'eye', kinds: c[2].startsWith('script') ? c[2].replace(/^script:\s*/, '').split(/,\s*/) : [], not: c[3], fix: c[4], from: c[5] }];
  });
}

const BROKEN = new Set(['dead-control', 'error-on-click', 'nothing-opened', 'no-dialog-exit', 'silent-submit', 'setting-not-kept', 'setting-not-restored', 'toggle-side-effect', 'toggle-not-restored', 'toggle-back-after-reload', 'option-vanished', 'option-not-restored', 'back-goes-elsewhere', 'count-mismatch', 'media-not-loaded', 'covered-menu', 'offscreen-menu', 'bar-covers-last', 'failed-call', 'dead-endpoint', 'console-error', 'secret-in-page', 'api-no-auth', 'leaky-error', 'template-text', 'false-empty', 'sideways-scroll', 'clipped-text', 'overflow-box', 'see-through-layer', 'walk']);
const MISSING = new Set(['no-loading-state', 'no-error-state', 'no-busy-look', 'no-press-state', 'no-hover-state', 'no-focus-ring', 'no-status-filter', 'marker-no-filter', 'no-submit', 'no-selected-state', 'missing-security-headers', 'toast-no-dismiss']);
const FIRST = new Set(['secret-in-page', 'api-no-auth', 'no-dialog-exit', 'dead-control', 'error-on-click', 'walk', 'setting-not-kept', 'option-vanished', 'toggle-side-effect', 'silent-submit', 'back-goes-elsewhere']);
export const kindOf = (lead, check) => BROKEN.has(lead) ? 'Broken' : MISSING.has(lead) ? 'Missing' : check && 'Look,Words'.includes(check.group) ? 'Looks unfinished' : 'Hard to use';

// The part of an address that says which screen it is, whatever server it was measured on.
const placeOf = u => { const { real, clicks } = splitView(String(u)); let x; try { x = new URL(real, 'http://local'); } catch { return String(u); } return x.pathname.replace(/\/index\.html?$/i, '/').replace(/(.)\/+$/, '$1') + x.search + x.hash.replace(/^#\/?$/, '') + (clicks.length ? '~' + clicks.join('~') : ''); };

export function gather(audit) {
  const at = (...p) => readJson(join(audit, ...p));
  const crawl = at('screens', 'crawl.json') || { screens: [] }, screens = (at('screens.json') || crawl.screens.map(s => ({ id: s.id, name: s.name || s.h1, url: s.url, clicks: [], shots: s.shots })));
  const checks = readChecks(), names = new Map(screens.map(s => [placeOf(s.clicks && s.clicks.length ? `${s.url.split('#::')[0]}#::${s.clicks.map(c => encodeURIComponent(c).replace(/%20/g, '+')).join('~')}` : s.url), s]));
  const files = [['visual', 'visual.json'], ['explore', 'explore.json'], ['samples', 'samples.json'], ['consistency', 'consistency.json'], ['components', 'components.json'], ['surface', 'surface.json'], ['behave', 'behave.json']];
  const raw = [], missing = [];
  for (const [dir, file] of files) { const j = at(dir, file); if (!j) { missing.push(dir); continue; } for (const l of j.leads || []) raw.push({ ...l, dir }); }
  const walks = existsSync(join(audit, 'walks')) ? readdirSync(join(audit, 'walks')).map(n => [n, at('walks', n, 'walk.json')]).filter(([, j]) => j) : [];
  for (const [n, j] of walks) for (const l of j.leads || []) raw.push({ ...l, dir: `walks/${n}` });
  // What no script calls a lead by itself.
  const wide = crawl.screens.filter(s => s.sideways_scroll), loud = crawl.screens.filter(s => (s.console_errors || []).length);
  if (wide.length) raw.push({ id: 'S01', kind: 'sideways-scroll', what: `The page scrolls sideways on a phone`, pages: wide.map(s => s.url), widths: [390], shot: wide[0].shots.phone, dir: 'screens' });
  if (loud.length) raw.push({ id: 'S02', kind: 'console-error', what: `The browser reports an error: ${String(loud[0].console_errors[0]).slice(0, 120)}`, pages: loud.map(s => s.url), widths: [1280], dir: 'screens' });
  for (const [i, d] of (crawl.label_drift || []).entries()) raw.push({ id: `S03.${i + 1}`, kind: 'label-drift', what: `${d.labels.length} names for one place: ${d.labels.slice(0, 5).map(l => `"${l}"`).join(', ')}`, pages: crawl.screens.filter(s => Object.values(d.where).some(ids => ids.includes(s.id))).map(s => s.url), widths: [1280], dir: 'screens' });
  for (const h of (((at('visual', 'visual.json') || {}).slop || {}).hits || [])) raw.push({ id: `slop ${h.sign}`, kind: 'slop', what: h.what, pages: h.pages, widths: [1280], dir: 'visual' });

  const byKind = new Map();
  for (const l of raw) (byKind.get(l.kind) || byKind.set(l.kind, []).get(l.kind)).push(l);
  const leads = [...byKind.entries()].map(([lead, list]) => {
    const check = checks.find(c => c.kinds.includes(lead)) || null;
    const places = [...new Set(list.flatMap(l => (l.pages || []).map(placeOf)))], on = [...new Map(places.map(p => [names.get(p)?.id || p, names.get(p) || { id: null, name: p }])).values()];
    const share = screens.length ? Math.min(1, on.length / screens.length) : 0, kind = kindOf(lead, check);
    const severity = FIRST.has(lead) ? 3 : kind === 'Broken' || share >= 0.8 || ['Use', 'Everyone'].includes(check?.group) ? 2 : 1;
    return { lead, check: check?.id || null, kind, severity, ids: list.map(l => l.id), what: [...new Set(list.map(l => l.what))], places: list.reduce((n, l) => n + (l.detail?.places || 1), 0), screens: on.map(s => ({ id: s.id, name: s.name })), everywhere: screens.length > 2 && share >= 0.8, widths: [...new Set(list.flatMap(l => l.widths || []))].sort((a, b) => b - a), crops: list.filter(l => l.shot).map(l => ({ id: l.id, file: `${l.dir}/${l.shot}`, box: l.box || null, width: l.box_width || null, screen: names.get(placeOf((l.pages || [])[0] || ''))?.id || null, what: l.what })), rule: check?.rule || '', not: check?.not || '', fix: check?.fix || '', score: severity * 10 + share * 6 + Math.min(4, list.length) };
  }).sort((a, b) => b.score - a.score);

  const ex = at('explore', 'explore.json') || {}, held = crawl.views_held || [], skipped = crawl.not_visited || [];
  const c = ex.coverage || null;
  const coverage = { screens: { seen: screens.length, of: screens.length + held.length + skipped.length }, controls: c, line: `${screens.length} of ${screens.length + held.length + skipped.length} screens.${c ? ` ${c.controls} controls: ${c.opened} opened, ${c.same} the same as those, ${c.held} held for safety, ${c.could_not} could not be opened.` : ''}` };
  const scan = at('scan.json') || { scripts: [] };
  return { crawl, screens, checks, leads, coverage, missing, failed: scan.scripts.filter(s => s.code !== 0).map(s => `${s.name}: ${s.says}`), accounted: ex.accounted || [], held, skipped, states: (at('behave', 'behave.json') || {}).states || [], modes: (at('visual', 'visual.json') || {}).modes || [], items: (at('visual', 'visual.json') || {}).item_states || [], values: ((at('consistency', 'consistency.json') || {}).design_system) || null, dialogs: crawl.dialogs_closed || [], signin: crawl.not_followed || [], widths: (at('behave', 'behave.json') || {}).widths || [] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const audit = auditFolder(process.argv.slice(2));
  if (!audit || !existsSync(audit)) { console.error('usage: node <skill>/scripts/leads.mjs --audit <audit folder>'); process.exit(2); }
  const g = gather(audit), sheets = join(audit, 'sheets');
  // Only the sheets this script makes go away. A picture the reviewer added here stays, with its entry.
  mkdirSync(sheets, { recursive: true });
  const OWN = /^(s\d+|leads-\d+)$/, added = (() => { try { return Object.fromEntries(Object.entries(JSON.parse(readFileSync(join(sheets, 'sheets.json'), 'utf8'))).filter(([n]) => !OWN.test(n))); } catch { return {}; } })();
  for (const n of readdirSync(sheets)) if (/\.png$/.test(n) && OWN.test(n.replace(/\.png$/, ''))) rmSync(join(sheets, n), { force: true });

  const { chromium } = loadPlaywright('leads'), browser = await launch(chromium, {}, 'leads');
  const page = await browser.newPage({ viewport: { width: 1240, height: 800 } });
  const css = '*{box-sizing:border-box}body{margin:0;padding:12px;width:1240px;background:#fff;color:#111;font:600 15px/1.3 system-ui,sans-serif}p{margin:0 0 6px}img{display:block;border:1px solid #bbb}';
  const shoot = async (html, file) => { await page.setContent(`<style>${css}</style>${html}`, { waitUntil: 'load' }); await page.evaluate(() => Promise.all([...document.images].map(i => i.decode().catch(() => {})))); await page.screenshot({ path: join(sheets, file), fullPage: true }); };
  // The top of each screenshot, up to 2 screens long: what comes later is in the raw picture.
  const half = (file, w, h) => file && existsSync(join(audit, 'screens', file)) ? `<div style="width:${w}px;max-height:${h}px;overflow:hidden"><img style="width:100%" src="${dataUrl(join(audit, 'screens', file))}"></div>` : `<div style="width:${w}px">no picture</div>`;
  // Where each picture sits on its sheet, so report.mjs can find a box given in sheet pixels.
  const onSheet = { ...added };
  for (const s of g.screens) {
    await shoot(`<p>${esc(s.id)} ${esc(s.name)} (1280 and 390)</p><div style="display:flex;gap:16px;align-items:flex-start">${half(s.shots.desktop, 880, 1100)}${half(s.shots.phone, 300, 1100)}</div>`, `${s.id}.png`);
    onSheet[s.id] = (await page.evaluate(() => [...document.images].map(i => { const r = i.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, scale: i.naturalWidth / r.width }; }))).map((r, i) => ({ ...r, file: `screens/${[s.shots.desktop, s.shots.phone][i]}` }));
  }
  writeFileSync(join(sheets, 'sheets.json'), JSON.stringify(onSheet));
  // 9 crops on a sheet: the first of each lead, then a second one for the leads with several causes.
  const crops = [0, 1].flatMap(n => g.leads.filter(l => l.crops[n]).map(l => ({ lead: l, ...l.crops[n] }))).filter(c => existsSync(join(audit, c.file)));
  for (let i = 0; i < crops.length; i += 9) {
    const cells = crops.slice(i, i + 9).map(c => {
      const size = pngSize(join(audit, c.file)) || { width: 380, height: 200 }, w = Math.min(380, size.width);
      return `<div style="width:396px"><p style="font-size:13px">${esc(c.lead.lead)} · ${esc(c.id)}</p><div style="max-height:300px;overflow:hidden"><img style="width:${w}px" src="${dataUrl(join(audit, c.file))}"></div></div>`;
    }).join('');
    await shoot(`<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start">${cells}</div>`, `leads-${i / 9 + 1}.png`);
    for (const c of crops.slice(i, i + 9)) c.lead.sheet ||= `leads-${i / 9 + 1}.png`;
  }
  await browser.close();

  writeFileSync(join(audit, 'leads.json'), JSON.stringify({ coverage: g.coverage, leads: g.leads.map(({ score, ...l }) => l), states: g.states, values: g.values }, null, 2) + '\n');
  const cell = t => String(t).replace(/\|/g, '/').replace(/\s*\n\s*/g, ' ');
  const some = (xs, n = 4) => xs.length > n ? `${xs.slice(0, n).join(', ')} and ${xs.length - n} more` : xs.join(', ');
  const whys = list => { const by = new Map(); for (const a of list) (by.get(a.why) || by.set(a.why, []).get(a.why)).push(a.control); return [...by.entries()].map(([why, cs]) => `- ${cell(why)}: ${some([...new Set(cs)], 12)}`); };
  const unseen = ['loading', 'error', 'empty', 'one_item', 'many_items', 'long_text'].map(k => { const no = g.states.filter(s => /^not seen|^not tried/.test(s[k])).length; return no ? `${k.replace('_', ' ')} (${no} of ${g.states.length} screens)` : null; }).filter(Boolean);
  const md = ['# Leads', '', `**${g.coverage.line}**`, '',
    'Every row is measured, none is judged. Look at the sheets, then decide each row: a finding, or rejected with what you saw. One cause is one finding, also when 2 rows show it. One row with several causes is several findings.', '',
    `Sheets: ${g.screens.map(s => `\`sheets/${s.id}.png\` ${cell(s.name)}`).join(', ')}. Crops: ${crops.length ? Array.from({ length: Math.ceil(crops.length / 9) }, (_, i) => `\`sheets/leads-${i + 1}.png\``).join(', ') : 'none'}.`, '',
    '| Lead | Check | Kind | Measured | Where | Not a problem | Fix |', '| --- | --- | --- | --- | --- | --- | --- |',
    ...g.leads.map(l => `| ${l.lead}${l.sheet ? ` (${l.sheet.replace('.png', '')})` : ''} | ${l.check || 'none'} | ${l.kind}, ${l.severity} | ${l.what.slice(0, 4).map(w => cell(w).slice(0, 260)).join(' <br> ')}${l.what.length > 4 ? ` <br> and ${l.what.length - 4} more, in leads.json` : ''} | ${l.everywhere ? 'every screen' : some(l.screens.map(s => cell(s.id || s.name)), 6)}${l.widths.length === 1 ? `, at ${l.widths[0]}` : ''} | ${cell(l.not)} | ${cell(l.fix)} |`),
    ...(g.leads.length ? [] : ['| none | | | | | | |']), '',
    ...(g.failed.length || g.missing.length ? ['## Did not run', '', ...g.failed.map(f => `- ${cell(f)}`), ...g.missing.map(m => `- ${m}: no result in this folder`), ''] : []),
    ...(g.held.length ? ['## Screens held for safety', '', ...g.held.map(h => `- ${cell(h.label)}: ${cell(h.why)}`), ''] : []),
    ...(g.skipped.length ? ['## Screens not visited', '', ...g.skipped.slice(0, 20).map(h => `- ${cell(h.url || h.label || h)}${h.why ? `: ${cell(h.why)}` : ''}`), ''] : []),
    ...(g.accounted.some(a => a.status === 'held') ? ['## Controls held for safety', '', ...whys(g.accounted.filter(a => a.status === 'held')), ''] : []),
    ...(g.accounted.some(a => a.status === 'could not') ? ['## Controls that could not be opened', '', ...whys(g.accounted.filter(a => a.status === 'could not')), ''] : []),
    ...(g.modes.length || g.items.length ? ['## Look at these yourself', '', ...g.modes.map(m => `- Mode switch "${cell(m.mode)}" (${cell(m.options.join(', '))})${m.only_in_settings ? ', only inside Settings' : ''}: is it near the work, does it show which one is on, is it kept?`), ...g.items.map(i => `- ${cell(i.item)} show the states ${cell(i.states.join(', '))}: does each have one clear next step and a way back?`), ''] : []),
    ...(unseen.length ? ['## States nobody saw', '', `${unseen.join(', ')}. Judge what you can from the screens, and say in the report what was not seen. Never create data to see one without the owner's yes.`, ''] : []),
    ...(g.values ? ['## The app\'s own values', '', `${g.values.summary}. The fix pack lists them.`, ''] : []),
    ...(g.dialogs.length ? [`${g.dialogs.length} dialog(s) covered a page and were closed: see \`screens/crawl.md\`.`, ''] : []),
    ...(g.signin.length ? ['Links to a sign-in on another site were not followed: see `screens/crawl.md`.', ''] : [])];
  writeFileSync(join(audit, 'leads.md'), md.join('\n') + '\n');
  console.log(`leads: ${g.leads.length} lead(s) from ${g.leads.reduce((n, l) => n + l.ids.length, 0)} measured, ${g.screens.length} contact sheet(s). ${g.coverage.line} · ${join(audit, 'leads.md')}`);
}

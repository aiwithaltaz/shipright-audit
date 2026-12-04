#!/usr/bin/env node
// Measure visual craft the eye misses or argues about: alignment and spacing inside repeated cards,
// sentence-length pills, crowded pills, too many labels per card, a main action buried at the bottom, corner drift, menus covered by other layers, text that is cut off, media that never loaded,
// a page that jumps while it loads (layout shift over 0.1), and counts that promise items a page does not have.
// Since 0.8 also: template text left in view ("[topic]", "{name}", "undefined"), icons too faint to see
// (under 3:1), a chip or button that sticks out of its card, the same text or control twice on one
// screen, and two stacked rows of controls that could be one row.
// Since 0.9 also: inputs, dropdowns and outline buttons whose border is too faint to see (under 3:1), and
// one card, notice or row with much tighter padding than the others like it. And it scrolls the content
// under every sticky and fixed layer (top bar, chip, message box, bottom bar): one with no solid
// background, so the content shows through or prints over it, is a lead with a screenshot taken then.
// Every finding gets a cropped screenshot when there is something to crop.
// Usage: node <skill>/scripts/visual.mjs <index.html|url> --audit <audit> [--routes "#/,#/library"]
//        [--widths 1280,390] [--no-click]
//        (older form, still works: [--crawl crawl.json] [--profile dir] [--session session.json] [--out dir])
// --audit    this audit's folder: the sign-in comes from <audit>/signin.json, the screens from
//            <audit>/screens/crawl.json, and the results go to <audit>/visual
// --routes   extra pages to check (hash routes, paths or URLs), in addition to the start page
// --crawl    take every screen URL from a crawl.json written by crawl.mjs
// --widths   screen widths to check. Both 1280 and 390 run by default: every page is checked on phone too
// --profile  the sign-in window's browser profile (login.mjs prints its path). Tried first.
// --session  a signed-in session file saved by login.mjs. The fallback.
//            With either, it stops with exit 3 if the app no longer knows us.
// --no-click do not open menus (skips the layering check)
// Opens only menus and popovers (aria-haspopup or aria-expanded). Never clicks risky words
// (delete, publish, send, generate, save, sign out and the rest of DANGER in browser.mjs).
// Waits for each page to settle first, and groups the same problem on several pages or widths into one
// lead. A lead that shows at one width only says so ("at 390 wide only").
// Since 0.10 the page checks also report lists with statuses (status-order, no-status-filter), set-once
// settings on work screens (setting-on-work-screen), labels floating mid-box (label-placement) and risky
// checkboxes ticked by default (risky-default). Each finding keeps where its crop sits on the page
// ("box"), so recheck.mjs can crop the same place in a later audit.
// Writes visual.json, visual.md and V##-*.png crops to --out (the skill passes <audit>/visual).
// Findings are leads for the reviewer to confirm, not verdicts. Exit 0 ran, 2 usage or missing Playwright,
// 3 the app signed us out.
import { openContext, signInFlags, openTarget, pagesToVisit, widthsFlag, viewportFor, analyzeScript, mergeLeads, settle, auditPaths, landedOn, shootFinding, checkLayers, uncover, dialogList, dialogNote, notFollowedList, notFollowedNote, DANGER } from './browser.mjs';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';

const args = process.argv.slice(2);
const valueFlags = ['--routes', '--crawl', '--session', '--profile', '--out', '--widths', '--audit'];
const target = args.find((a, i) => !a.startsWith('--') && !valueFlags.includes(args[i - 1]));
const flag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
if (!target) { console.error('usage: node <skill>/scripts/visual.mjs <index.html|url> --audit <audit folder> [--routes ...] [--widths 1280,390] [--no-click] [--crawl crawl.json] [--profile dir] [--session file] [--out dir]'); process.exit(2); }
const paths = auditPaths(args, 'visual');
const outDir = paths.out;
mkdirSync(outDir, { recursive: true });
const { session, profile, landed } = signInFlags(args, 'visual');
const noClick = args.includes('--no-click');
const widths = widthsFlag(args);

// Find menus and popovers to open. Destructive or session-ending words are never clicked.
const TRIGGERS = `[aria-haspopup]:not([aria-haspopup="false"]), [aria-expanded="false"]`;

async function openMenus(page, routeId, startFinding, suffix) {
  const out = [];
  const triggers = await page.$$eval(TRIGGERS, (els, danger) => els.map((el, i) => {
    const r = el.getBoundingClientRect();
    const t = (el.innerText || el.getAttribute('aria-label') || el.title || '').replace(/\s+/g, ' ').trim();
    el.dataset.srvTrigger = String(i);
    return { i, label: t.slice(0, 60), visible: r.width > 0 && r.height > 0, danger: new RegExp(danger, 'i').test(t) };
  }), DANGER.source);
  let n = startFinding;
  for (const t of triggers.filter(t => t.visible && !t.danger).slice(0, 8)) {
    const before = await page.evaluate(() => new Set([...document.querySelectorAll('body *')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })).size);
    await page.click(`[data-srv-trigger="${t.i}"]`, { timeout: 3000 }).catch(() => null);
    await page.waitForTimeout(350);
    const overlay = await page.evaluate(() => {
      const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 80 && r.height > 30 && s.visibility !== 'hidden' && s.display !== 'none'; };
      const cands = [...document.querySelectorAll('[role=menu], [role=dialog], [role=listbox], [data-state=open], [popover]')].filter(vis);
      const el = cands.sort((a, b) => b.getBoundingClientRect().width * b.getBoundingClientRect().height - a.getBoundingClientRect().width * a.getBoundingClientRect().height)[0];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      // Sample a 3x3 grid inside the overlay: whatever is on top at each point should belong to it.
      const covered = [];
      for (const fx of [0.15, 0.5, 0.85]) for (const fy of [0.15, 0.5, 0.85]) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
        const top = document.elementFromPoint(x, y);
        if (top && !el.contains(top) && !top.contains(el)) covered.push(`${top.tagName.toLowerCase()}${top.className && typeof top.className === 'string' ? '.' + top.className.trim().split(/\s+/)[0] : ''}`);
      }
      const offscreen = r.bottom > innerHeight + 1 || r.right > innerWidth + 1 || r.top < -1 || r.left < -1;
      return { box: { x: Math.max(0, r.left - 8), y: Math.max(0, r.top - 8), width: Math.min(innerWidth, r.width + 16), height: Math.min(innerHeight - Math.max(0, r.top - 8), r.height + 16) }, radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, covered: [...new Set(covered)], coveredShare: covered.length, offscreen, role: el.getAttribute('role') || el.tagName.toLowerCase() };
    });
    if (overlay) {
      const shot = `V${String(++n).padStart(2, '0')}-${routeId}-menu${suffix}.png`;
      await page.screenshot({ path: join(outDir, shot), clip: overlay.box }).catch(() => null);
      out.push({ trigger: t.label, ...overlay, shot });
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    const after = await page.evaluate(() => new Set([...document.querySelectorAll('body *')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })).size);
    if (after !== before) await page.reload({ waitUntil: 'domcontentloaded' }).then(() => settle(page, { timeout: 6000 })).catch(() => null);
  }
  return { menus: out, next: n };
}

const site = await openTarget(target, 'visual');
const opened = await openContext({ session, profile, name: 'visual', url: landedOn(landed, site.startUrl) || site.startUrl, viewport: viewportFor(widths[0]) });
const page = opened.page;
const urls = pagesToVisit({ startUrl: site.startUrl, remote: site.remote, routes: flag('--routes'), crawl: paths.crawl, landed, name: 'visual' });

const pages = [];
const findings = [];
const modeMap = new Map();
let n = 0;
const samePage = (a, b) => { try { const x = new URL(a), y = new URL(b); return x.origin + x.pathname + x.search === y.origin + y.pathname + y.search; } catch { return false; } };
try {
  for (const width of widths) {
    await page.setViewportSize(viewportFor(width));
    const suffix = width === widths[0] ? '' : `-${width}`;
    for (const url of urls) {
      const routeId = (new URL(url).hash || new URL(url).pathname).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 40) || 'home';
      const sameDocument = samePage(page.url(), url);
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
      // A hash route change swaps the page in place: everything moves, and it is not a load. Load the
      // route fresh, so layout shift measures what a person opening this page sees.
      if (sameDocument) await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
      const settled = await settle(page);
      await uncover(page, 'visual');
      await page.evaluate(() => scrollTo(0, 0)).catch(() => {}); // a crop on the last page may have scrolled this one
      const a = await page.evaluate(analyzeScript());
      a.settled = settled;
      const seenHere = new Set();
      for (const f of a.findings) {
        if (seenHere.has(f.kind + f.what)) continue; // the same lead twice on one page is one lead
        seenHere.add(f.kind + f.what);
        const id = `V${String(++n).padStart(2, '0')}`;
        const shot = `${id}-${routeId}-${f.kind}${suffix}.png`;
        await shootFinding(page, f, join(outDir, shot));
        findings.push({ id, page: url, width, kind: f.kind, what: f.what, group: f.group, detail: f.detail, shot: existsSync(join(outDir, shot)) ? shot : null, box: f.box || null });
      }
      // Sticky and fixed layers: scroll the content under each one and see whether it shows through.
      let ln = n;
      for (const f of await checkLayers(page, lf => join(outDir, `V${String(++ln).padStart(2, '0')}-${routeId}-see-through-${lf.detail.layer.replace(/\W+/g, '-')}${suffix}.png`)).catch(() => [])) {
        const id = `V${String(++n).padStart(2, '0')}`;
        const shot = `${id}-${routeId}-see-through-${f.detail.layer.replace(/\W+/g, '-')}${suffix}.png`;
        findings.push({ id, page: url, width, kind: f.kind, what: f.what, group: f.group, detail: f.detail, shot: existsSync(join(outDir, shot)) ? shot : null });
      }
      await page.evaluate(() => scrollTo(0, 0)).catch(() => {});
      let menus = [];
      if (!noClick) {
        const r = await openMenus(page, routeId, n, suffix);
        menus = r.menus;
        for (const m of menus) {
          const id = `V${String(++n).padStart(2, '0')}`;
          if (m.covered.length) findings.push({ id, page: url, width, kind: 'covered-menu', what: `The "${m.trigger}" ${m.role} is partly hidden behind ${m.covered.join(', ')} (${m.coveredShare} of 9 sample points)`, detail: { covered_by: m.covered }, shot: m.shot });
          if (m.offscreen) findings.push({ id: `V${String(++n).padStart(2, '0')}`, page: url, width, kind: 'offscreen-menu', what: `The "${m.trigger}" ${m.role} runs past the edge of the screen`, detail: {}, shot: m.shot });
          if (m.radius < 2 && a.medianRadius >= 6) findings.push({ id: `V${String(++n).padStart(2, '0')}`, page: url, width, kind: 'sharp-corners', what: `The "${m.trigger}" ${m.role} has square corners while cards and buttons use about ${a.medianRadius}px`, detail: { radius: m.radius, usual: a.medianRadius }, shot: m.shot });
        }
      }
      // The style inventory and the count check read each page once, at the first width.
      if (width === widths[0]) pages.push({ url, title: a.title, settled: a.settled, empty: a.empty, style: a.style, corner_scale: a.scale, median_radius: a.medianRadius, counts: a.counts, item_states: (a.item_states || []).map(({ mark, ...x }) => x), modes: (a.modes || []).map(({ mark, ...x }) => x), slop: a.slop || { hits: [] }, menus: menus.map(({ box, ...m }) => m) });
      else { const p = pages.find(x => x.url === url); if (p && !settled) p.settled = false; }
    }
  }
  // Count check: a number on a link should match what its page shows.
  await page.setViewportSize(viewportFor(widths[0]));
  const seenCount = new Set();
  for (const p of pages) for (const c of p.counts) {
    if (!c.href || c.count === 0 || seenCount.has(c.href + c.count)) continue;
    seenCount.add(c.href + c.count);
    const url = /^https?:/.test(c.href) ? c.href : new URL(c.href, p.url).href;
    if (new URL(url).origin !== new URL(p.url).origin) continue;
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
    await settle(page);
    const empty = await page.evaluate(() => /\b(no ([\w-]+ ){0,3}(yet|found)|nothing (here|yet)|get started|create your first|you (don't|do not) have any|is empty)\b/i.test((document.querySelector('main') || document.body).innerText));
    if (empty) {
      const id = `V${String(++n).padStart(2, '0')}`, shot = `${id}-count.png`;
      await page.screenshot({ path: join(outDir, shot) }).catch(() => null);
      findings.push({ id, page: url, width: widths[0], kind: 'count-mismatch', what: `"${c.label}" shows ${c.count}, but its page says there is nothing there`, detail: { label: c.label, count: c.count }, shot });
    }
  }
  // Mode switches (new in 0.11): every mode control seen, across the pages. A mode that is switched
  // only inside a settings page or panel, while the app has other screens, is a lead.
  for (const p of pages) for (const m of p.modes || []) {
    const key = m.mode.toLowerCase();
    const have = modeMap.get(key) || { mode: m.mode, options: m.options, current: m.current, seen: [] };
    have.seen.push({ page: p.url, in_settings: m.in_settings, shown: m.shown });
    modeMap.set(key, have);
  }
  for (const m of modeMap.values()) {
    m.only_in_settings = m.seen.every(x => x.in_settings) && (pages.length > 1 || m.seen.some(x => !x.shown));
    if (!m.only_in_settings) continue;
    const at = m.seen.find(x => x.shown) || m.seen[0];
    const id = `V${String(++n).padStart(2, '0')}`, shot = `${id}-mode-in-settings.png`;
    await page.goto(at.page, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
    await settle(page);
    await page.screenshot({ path: join(outDir, shot) }).catch(() => null);
    for (const w of widths) findings.push({ id, page: at.page, width: w, kind: 'mode-in-settings', group: `mode-in-settings|${m.mode}`, what: `${/mode$/i.test(m.mode) ? `"${m.mode}"` : `The "${m.mode}" mode`} is switched only inside Settings${at.shown ? '' : ' (in a panel that is closed)'}. On the screens where the user works, no control changes it. Is the current mode at least shown there? (Lens: Mode switch)`, detail: { mode: m.mode, options: m.options, screens_seen: pages.length }, shot: existsSync(join(outDir, shot)) ? shot : null });
  }
} finally {
  await opened.close();
  site.stop();
}

const local = u => u.replace(/^https?:\/\/127\.0\.0\.1:\d+/, '');
const leads = mergeLeads(findings, widths, local);
// Layout shift on several pages is one lead: say how many pages, and which one jumps most.
for (const l of leads.filter(x => x.kind === 'layout-shift')) {
  const all = findings.filter(f => f.kind === 'layout-shift').sort((a, b) => b.detail.total - a.detail.total);
  if (l.pages.length > 1) l.what = `The page jumps after it has loaded on ${l.pages.length} pages. Worst: ${local(all[0].page)} at ${all[0].width} wide, layout shift ${all[0].detail.total.toFixed(2)} (over 0.1 is easy to notice). What moved most: ${all[0].detail.moved}`;
  l.detail = { ...all[0].detail, per_page: all.map(f => ({ page: local(f.page), width: f.width, total: f.detail.total })) };
  l.shot = all[0].shot || l.shot;
}
// The states each kind of item was seen in, across every page: "Projects: Editing, Rendering, Ready".
const stateMap = new Map();
for (const p of pages) for (const it of p.item_states || []) {
  const have = stateMap.get(it.item.toLowerCase()) || { item: it.item, states: new Set(), pages: new Set() };
  it.states.forEach(st => have.states.add(st)); have.pages.add(local(p.url));
  stateMap.set(it.item.toLowerCase(), have);
}
const itemStates = [...stateMap.values()].map(x => ({ item: x.item, states: [...x.states].sort(), pages: [...x.pages] }));
// The generic look (new in 0.11): the slop signs measured on any page, each with the pages it was seen on.
const slopMap = new Map();
for (const p of pages) for (const h of (p.slop || {}).hits || []) { const have = slopMap.get(h.sign) || { sign: h.sign, what: h.what, pages: [] }; have.pages.push(local(p.url)); slopMap.set(h.sign, have); }
const slop = { of: 10, measured: 9, signs: slopMap.size, hits: [...slopMap.values()], line: `${slopMap.size} of 10 slop signs${slopMap.size ? ': ' + [...slopMap.values()].map(h => h.what).join(', ') : ''}` };
const modes = [...modeMap.values()].map(m => ({ mode: m.mode, options: m.options, current: m.current, pages: [...new Set(m.seen.map(x => local(x.page)))], only_in_settings: !!m.only_in_settings }));
writeFileSync(join(outDir, 'visual.json'), JSON.stringify({ target, widths, signed_in_with: opened.mode !== 'none' ? opened.label : null, item_states: itemStates, modes, slop, dialogs_closed: dialogList(local), not_followed: notFollowedList(local), pages: pages.map(p => ({ ...p, url: local(p.url) })), leads, findings: findings.map(({ group, ...f }) => ({ ...f, page: local(f.page) })) }, null, 2) + '\n');
const KIND = { 'sentence-pill': 'Sentence used as a pill', 'crowded-pills': 'Too many pills', misaligned: 'Misaligned in repeated cards', 'big-gap': 'Big empty gap in a card', 'covered-menu': 'Menu covered by another layer', 'offscreen-menu': 'Menu runs off screen', 'sharp-corners': 'Corner shape drift', 'count-mismatch': 'Count with nothing behind it', 'buried-action': 'Main action buried at the bottom', 'label-overload': 'Too many labels on a card', 'clipped-text': 'Text cut off', 'media-not-loaded': 'Media that never loaded', 'layout-shift': 'Page jumps while loading', 'reduced-motion': 'Moves with "reduce motion" on', 'template-text': 'Template text showing', 'faint-icon': 'Icons too faint to see', 'overflow-box': 'Sticks out of its box', 'duplicate-on-screen': 'Shown twice on one screen', 'stacked-controls': 'Two control rows that could be one', 'faint-border': 'Component outline too faint to see', 'tight-padding': 'Padding much tighter than the others', 'see-through-layer': 'Content shows through a sticky or fixed layer', 'status-order': 'Status list in the wrong order', 'no-status-filter': 'Status list with no filter', 'setting-on-work-screen': 'Set-once setting on a work screen', 'label-placement': 'Label floating mid-box', 'risky-default': 'Risky checkbox ticked by default', 'off-grid': 'Block a few pixels off the shared edge', 'icon-size-mix': 'Icons of different sizes in one row', 'content-width': 'Content too narrow or lines too long', 'uneven-gaps': 'Gaps between siblings not the same', 'many-settings-before-action': 'Many settings before the main action', 'mode-in-settings': 'Mode switched only inside Settings' };
const md = ['# Visual checks', '', `${pages.length} page(s) at ${widths.join(' and ')} wide${opened.mode !== 'none' ? `, signed in with ${opened.label}` : ''}, ${leads.length} lead(s).`, '',
  'Every lead below must appear in the pain map\'s **Script leads** table: as a pain (P##), or as Rejected with the reason you saw on the crop. The gate checks this.', ''];
const unsettledPages = pages.filter(p => p.settled === false).map(p => local(p.url));
if (unsettledPages.length) md.push(`> **Still loading:** ${unsettledPages.join(', ')} kept changing for 10 seconds. Leads there may describe the loading state.`, '');
md.push('| Lead | Check | What it measured | Widths | Pages | Screenshot |', '| --- | --- | --- | --- | --- | --- |');
for (const l of leads) md.push(`| ${l.id} | ${KIND[l.kind] || l.kind} | ${l.what.replace(/\|/g, '/')} | ${l.widths.join(', ')} | ${l.pages.join(', ')} | ${l.shot || 'none'} |`);
if (!leads.length) md.push('| none | | No visual problems measured | | | |');
md.push('', '## Style inventory (for the taste pass)', '', 'Signals, not verdicts. Read them with `references/taste.md`: 1 or 2 families, about 5 to 7 sizes, one accent, lines of 45 to 75 characters.', '', '| Page | Font families | Font sizes | Accent colors | Line length (median / max chars) | Long all-caps text | Emoji as icons |', '| --- | --- | --- | --- | --- | --- | --- |');
for (const p of pages) { const st = p.style || {}; md.push(`| ${local(p.url)} | ${(st.font_families || []).join(', ').replace(/\|/g, '/') || 'none'} (${(st.font_families || []).length}) | ${(st.font_sizes || []).length}: ${(st.font_sizes || []).join(' ')} | ${st.accent_colors ?? 0} | ${st.line_length_chars ? `${st.line_length_chars.median} / ${st.line_length_chars.max}` : 'no long text'} | ${st.all_caps_long || 0} | ${st.emoji_icons || 0} |`); }
md.push('', `## Corner scale (px: how many cards, buttons and fields use it, at ${widths[0]} wide)`, '');
for (const p of pages) md.push(`- ${local(p.url)}: ${Object.entries(p.corner_scale).map(([r, c]) => `${r}px x${c}`).join(', ') || 'none measured'}`);
if (itemStates.length) md.push('', '## Item states seen (for Step 2b, Item lifecycles)', '', 'Status labels on repeated items. Add the states this missed (open one item in each state when you can). An item type with 3 or more states needs a row per state in the pain map\'s **Item lifecycles** table, and the gate checks it.', '', '| Items | States seen | Pages |', '| --- | --- | --- |', ...itemStates.map(x => `| ${x.item.replace(/\|/g, '/')} | ${x.states.join(', ')}${x.states.length >= 3 ? ' (needs Item lifecycles)' : ''} | ${x.pages.join(', ')} |`));
md.push('', '## Generic look (for T8)', '', `**${slop.line}.**`, '', 'Measured against `references/ai-slop.md`: 9 of its 10 signs can be measured, and the 10th (a default component-library look) is yours to judge by eye. Quote this line in the T8 row of the First impression, with your own count if you saw more. Slop alone is not a pain: it is handed to the improve step.', ...(slop.hits.length ? ['', '| Sign | What was measured | Pages |', '| --- | --- | --- |', ...slop.hits.map(h => `| ${h.sign} | ${h.what.replace(/\|/g, '/')} | ${h.pages.join(', ')} |`)] : []));
if (modes.length) md.push('', '## Mode switches seen (for Step 5c)', '', 'Each one needs a row in the pain map\'s **Mode switches** table, with the 4 questions answered.', '', '| Mode | Options | Now | Where | Only inside Settings |', '| --- | --- | --- | --- | --- |', ...modes.map(m => `| ${m.mode} | ${m.options.join(', ').replace(/\|/g, '/')} | ${m.current || 'not shown'} | ${m.pages.join(', ')} | ${m.only_in_settings ? 'yes' : 'no'} |`));
const allCounts = pages.flatMap(p => p.counts.map(c => `${c.label} ${c.count}`));
if (allCounts.length) md.push('', '## Numbers on navigation', '', ...[...new Set(allCounts)].map(c => `- ${c}`), '', 'Check what each number counts. A number on a tab reads as "this many need you".');
const emptyPages = pages.filter(p => p.empty).length;
if (emptyPages) md.push('', `## Empty pages: ${emptyPages} of ${pages.length}`, '', 'Pages with little or no data hide density, pill and alignment problems. Prefer an account with realistic data.');
md.push(...dialogNote(local));
md.push(...notFollowedNote(local));
writeFileSync(join(outDir, 'visual.md'), md.join('\n') + '\n');
console.log(`visual: ${pages.length} page(s) at ${widths.join(' and ')} wide, ${leads.length} lead(s)${emptyPages ? `, ${emptyPages} empty page(s)` : ''} · ${outDir}`);

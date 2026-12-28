#!/usr/bin/env node
// Check an improve folder against the gate. Every failure names the file, the row and what to fix.
// Usage: node <skill>/scripts/check-improve.mjs <improve folder> [--step N | --step hunt | --step layout]
//        node <skill>/scripts/check-improve.mjs --self-test
// --step N checks the work up to and with step N only, so the gate can run after each step:
//   1 pain-points.md    every audit pain is in it, 3 outside sources or more, no quote without its link
//   2 ux-plan.md        a Now and a New map, every change names a pain or a research finding, the jobs' steps
//   hunt                look-hunt.md, between 2 and 2c: the app's world in 8 concrete words, 15 pages looked at in
//                       5 kinds of place, the 8 best kept with link, picture and lesson, the board, the owner's
//                       finds, and each idea taken or left with a reason. A rejected round hunts again
//   layout              Step 2c, between hunt and 3: page-plan.md has an inventory of each chosen screen with a
//                       verdict per item (Keep, Shorten, Hide, Move, Remove) and what the verdict needs, the
//                       repeat check, 2 apps from other categories or more, and 2 layouts per screen in
//                       layouts/ that differ and hold no color. A Shorten also says what is lost
//   3 directions.md     the owner's layout per screen stands in decisions.json, and what they want to keep
//                       has Keep or Shorten in the page plan. 3 directions, Calm, Bold and Wild card, each
//                       with a signature, a swap test, a screenshot test and its own style tile at 1280 and
//                       390. Bold differs from today in 5 of 8 dials. Calm is "Your system, done right" when
//                       the audit found a consistent system (or the owner wants to keep theirs). None repeats
//                       a rejected one
//   4 design-system.md  the owner's direction stands in decisions.json, tokens.css, where each motion is used,
//                       and the image plan, or "Images: none, because ..."
//   5 mockups/          3 screens on desktop and phone, only the motion system's curves and durations, and
//                       every pain on a screen is Fixed or Later with a reason in mockups/notes.md, which
//                       also names the layout of each screen and where every moved item landed. Each image is in
//                       the plan and in images/list.md, light enough, with alt text, and a tool that costs has a yes
//   6 self-check        up to date for each screen, one full check (--all) at the end, every lead fixed or explained, no pain called fixed that is still measured, 6 pairs
//   7 decisions.json    a choice for every theme: "fix in code" or "mockup first"
// Without --step it checks all 7, the layout step included. It never asks for a number of removed items: a
// page where every item is Keep passes. When it passes, it prints each screen's count of items. The curves
// and durations come from references/motion-system.md, or from the Motion table in design-system.md when
// that says "Motion system: kept from the app: <why>".
// No picture from references/ or inspiration/ is used in a tile, a layout or a mockup, under any name (the
// contents are compared: a copy that was cut or saved again is not caught), and none loads from another host.
// A folder from before 0.14 whose direction was chosen by then keeps the rules it was made under, plus that
// comparison. The gate cannot judge beauty: it checks that the work was done and the owner was asked.
// Exit 0 pass, 1 fail (fix and run again), 2 usage. No dependencies.
import { readAudit, readNotes, readPagePlan, readMd, readJson, readText, isFile, isDir, loose, wordsOf, slugOf, stampsOf, consistentSystem, readImprove, readHunt, readDirections, readImages, findsOf, DIALS, WIDTHS } from './read-audit.mjs';
import { imagesIn, placeholdersIn, withoutAlt, weightOf } from './images.mjs';
import { checkMotion, motionTokens } from './motion.mjs';
import { colorsIn, filesLoaded } from './greys.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const LINK = /https?:\/\/[^\s|)>\]"]+/g;
const QUOTE = /["“]([^"“”]+)["”]/g;
const ID = /\b[POM]\d{2,}\b/g;
const words = t => String(t || '').trim().split(/\s+/).filter(Boolean).length;
const CHOICES = ['fix in code', 'mockup first'];
const HUNT = 2.25, LAYOUT = 2.5; // "--step hunt" and "--step layout" (2c): after 2 and before 3
const VAGUE = new Set('modern clean simple elegant premium sleek minimal minimalist minimalistic beautiful nice professional fresh stylish cool luxury luxurious intuitive friendly calm bold and very the a'.split(' '));
const GALLERIES = /(^|\.)(awwwards|dribbble|behance|pinterest|godly|land-book)\./i;
const PLACES = [['Design gallery', /galler/i], ['App screens', /\bscreens?\b/i], ['Image search', /image search/i], ['Thread', /thread/i], ['Other category', /other categor/i], ['Outside software', /outside/i]];
const ROLES = [['Calm', /^calm\b/i], ['Bold', /^bold\b/i], ['Wild card', /^wild ?card\b/i]];
const FREE = /^((the )?owner|drawn in code|placeholder)\b/i; // how an image was made, when no tool was paid
const EACH = 200, SCREEN = 600; // KB
const sha = bytes => createHash('sha1').update(bytes).digest('hex');
const aboutPlace = r => /organi[sz]|layout|structure/i.test(r?.off || '');
// Is this the same signature, type or color, said again? 7 of 10 words of the shorter one, without the words
// that every direction uses.
const FILLER = new Set('a an the of on in to for with and or its it is one each every per at by background surface text muted border accent title heading body small px'.split(' '));
const alike = (a, b) => { const [x, y] = [a, b].map(t => new Set(wordsOf(t).split(' ').filter(w => w && !FILLER.has(w) && !/^\d+(px|rem|pt)?$/.test(w)))), [few, many] = x.size <= y.size ? [x, y] : [y, x]; return few.size > 0 && [...few].filter(w => many.has(w)).length >= few.size * 0.7; };
// Made before 0.14, and the owner had chosen a direction: its earlier steps are not asked again.
export const isEarlier = (dir, info) => !info.made_by && !!wordsOf(String(readJson(join(dir, 'decisions.json'))?.direction?.choice || '').replace(/<[^>]*>/g, ''));
// The contents of everything saved from other people's work.
function foreignFiles(dir) {
  const all = new Map(), walk = d => { for (const e of isDir(d) ? readdirSync(d, { withFileTypes: true }) : []) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (!/\.(html?|md|txt)$/i.test(e.name) && e.name !== '.DS_Store') { const bytes = readFileSync(p); if (bytes.length) all.set(sha(bytes), relative(dir, p)); } } };
  for (const d of ['references', 'inspiration']) walk(join(dir, d));
  return all;
}
const VERDICTS = ['keep', 'shorten', 'hide', 'move', 'remove'];
// A cell that says something: not empty, not a dash, not "none" or "to do".
const filled = t => !!wordsOf(t) && !/^(none|no|n a|tbd|todo|to do|to be decided|somewhere( else)?|elsewhere|another (screen|page|place))$/.test(wordsOf(t));
// Is the item named in this text? Its full name, or the part before a comma or a bracket. Whole words only.
const shortName = item => wordsOf(String(item).replace(/\([^)]*\)/g, ' ').split(/[,:;]/)[0]) || wordsOf(item);
const mentions = (text, item) => [wordsOf(item), shortName(item)].some(n => n && ` ${wordsOf(text)} `.includes(` ${n} `));
// Two layouts with another title, number or comment are still the same layout.
const bare = html => html.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|<title>[\s\S]*?<\/title>/gi, '').replace(/\blayout\s*[12]\b/gi, 'layout').replace(/\s+/g, '');
const systemTokens = () => motionTokens(readText(join(dirname(fileURLToPath(import.meta.url)), '..', 'references', 'motion-system.md')));

// Every problem in the folder up to a step, in plain words.
export function check(dir, info, step = 7) {
  const errors = [];
  const audit = readAudit(info.audit), earlier = isEarlier(dir, info), foreign = foreignFiles(dir);
  const decided = readJson(join(dir, 'decisions.json')), rejected = Array.isArray(decided?.rejected) ? decided.rejected : [];
  // What a tile, a layout or a mockup may never show. Returns its pictures.
  const lookAt = name => {
    const images = imagesIn(readText(join(dir, name)), dirname(join(dir, name)));
    for (const i of images) {
      const from = i.bytes && foreign.get(sha(i.bytes));
      if (from) errors.push(`${name}: it shows ${from}${i.kind === 'file' && relative(dir, i.path) !== from ? ` (as ${i.name})` : ''}, which is someone else's work. Learn the pattern and draw your own.`);
      if (i.kind === 'far' && !earlier) errors.push(`${name}: it loads an image from another host (${i.name}). A picture comes from images/, or it is drawn in the file.`);
    }
    return images;
  };
  const file = (name, made) => { const text = readText(join(dir, name)); if (!text.trim()) errors.push(`${name} is missing or empty. ${made}`); else if (name.endsWith('.md') && /<[a-z][^<>]*>/i.test(text.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '').replace(/<https?:[^>]*>/g, ''))) errors.push(`${name}: placeholders like <app name> are still in the file. Replace every one.`); return text; };
  const rowsOf = (md, re, label, name) => {
    const key = md.find(re);
    if (!key) { errors.push(`${name}: the section "## ${label}" is missing.`); return { rows: [], head: [], text: '' }; }
    return { ...md.table(md.sections[key]), text: md.sections[key].join('\n') };
  };

  // ---- 1. pain-points.md ----
  const pp = file('pain-points.md', 'Step 1 writes it.'), ppMd = readMd(pp);
  const known = new Set(audit.pains.map(p => p.id));
  let themes = [];
  if (pp.trim()) {
    const own = rowsOf(ppMd, /^from the audit/i, 'From the audit', 'pain-points.md');
    const listed = new Set(own.rows.map(r => (r[0].match(ID) || [])[0]));
    const lost = audit.pains.filter(p => !listed.has(p.id)).map(p => p.id);
    if (lost.length) errors.push(`pain-points.md, From the audit: no row for ${lost.join(', ')}. Every pain of the audit stands here.`);
    const out = rowsOf(ppMd, /^from outside/i, 'From outside', 'pain-points.md');
    const miss = rowsOf(ppMd, /^missing/i, 'Missing', 'pain-points.md');
    const links = new Set();
    for (const [t, letter, label] of [[out, 'O', 'From outside'], [miss, 'M', 'Missing']]) for (const r of t.rows) {
      if (/^none\b/i.test(r[0])) continue;
      const id = (r[0].match(new RegExp(`^\\**(${letter}\\d{2,})\\b`)) || [])[1], line = r.join(' | '), found = line.match(LINK) || [];
      if (!id) { errors.push(`pain-points.md, ${label}: the row "${r[0].slice(0, 40)}" needs an ID like ${letter}01.`); continue; }
      if (known.has(id)) errors.push(`pain-points.md, ${label}: ${id} is used twice.`);
      known.add(id);
      if (!found.length) errors.push(`pain-points.md, ${id}: ${[...line.matchAll(QUOTE)].length ? 'a quote with no link' : 'no source link'}. Add the link, or take the row out.`);
      if (letter !== 'O') continue;
      found.forEach(u => links.add(u.replace(/[.,;#/]+$/, '')));
      if (!/\bverified\b/i.test(line)) errors.push(`pain-points.md, ${id}: say Verified (you opened the source and read it) or Not verified (seen in a search result only).`);
    }
    if (links.size < 3) errors.push(`pain-points.md: ${links.size} outside source(s), and it needs 3 or more different links.`);
    // Quotes, wherever they stand. What the audit's own pains quote is the app's text, not a user's.
    for (const [name, lines] of Object.entries(ppMd.sections)) for (const l of lines) for (const q of l.matchAll(QUOTE)) {
      if (/^from the audit/i.test(name)) continue;
      const n = words(q[1]);
      if (n >= 15) errors.push(`pain-points.md: the quote "${q[1].slice(0, 40)}..." has ${n} words. Keep a quote under 15.`);
      if (n >= 5 && !/^(from outside|missing)/i.test(name) && !l.match(LINK) && !/\bO\d{2,}\b/.test(l)) errors.push(`pain-points.md, ${name.replace('_header', 'the top')}: a quote with no link: "${q[1].slice(0, 60)}".`);
    }
    const tt = rowsOf(ppMd, /^themes/i, 'Themes', 'pain-points.md');
    themes = tt.rows.map(r => ({ name: r[0].replace(/\*/g, '').trim(), ids: r.join(' | ').match(ID) || [] })).filter(t => t.name);
    if (!themes.length) errors.push('pain-points.md, Themes: no theme yet. Group the pains by what the user is trying to do.');
    for (const t of themes) {
      const wrong = t.ids.filter(i => !known.has(i));
      if (!t.ids.length) errors.push(`pain-points.md, Themes, "${t.name}": name the pains behind it (P01, O02, M01).`);
      if (wrong.length) errors.push(`pain-points.md, Themes, "${t.name}": ${wrong.join(', ')} is not in the lists above.`);
    }
  }
  if (step < 2) return errors;

  // ---- 2. ux-plan.md ----
  const ux = file('ux-plan.md', 'Step 2 writes it.'), uxMd = readMd(ux);
  if (ux.trim()) {
    for (const label of ['Now', 'New']) { const key = uxMd.find(new RegExp(`^${label}\\b`, 'i')); if (!key || !/```mermaid\s*\n[\s\S]*?\S[\s\S]*?```/.test(uxMd.sections[key].join('\n'))) errors.push(`ux-plan.md: "## ${label}" needs its map as a mermaid diagram.`); }
    const ch = rowsOf(uxMd, /^changes/i, 'Changes', 'ux-plan.md');
    if (!ch.rows.length && ch.head.length) errors.push('ux-plan.md, Changes: no change yet.');
    for (const r of ch.rows) {
      const why = uxMd.cell(ch, r, 'why', 1), ids = why.match(ID) || [], wrong = ids.filter(i => !known.has(i));
      if (!ids.length && !why.match(LINK)) errors.push(`ux-plan.md, Changes, "${r[0].slice(0, 60)}": names no pain and no research finding. Put its ID (P01, O02, M01) or a link under Why, or drop the change.`);
      if (wrong.length) errors.push(`ux-plan.md, Changes, "${r[0].slice(0, 60)}": ${wrong.join(', ')} is not in pain-points.md.`);
    }
    const jobs = rowsOf(uxMd, /^core jobs/i, 'Core jobs', 'ux-plan.md');
    if (!jobs.rows.length && jobs.head.length) errors.push('ux-plan.md, Core jobs: no job yet.');
    for (const r of jobs.rows) if (!/\d/.test(uxMd.cell(jobs, r, 'now', 1)) || !/\d/.test(uxMd.cell(jobs, r, 'new', 2))) errors.push(`ux-plan.md, Core jobs, "${r[0].slice(0, 60)}": give the steps now and the steps new as numbers.`);
  }
  if (step < HUNT) return errors;

  // ---- The look hunt ----
  const hunt = readHunt(dir), finds = findsOf(dir);
  if (!earlier && file('look-hunt.md', 'The look hunt writes it, between Step 2 and 2c.').trim()) {
    const at = 'look-hunt.md';
    const world = [...new Set((hunt.world || []).map(wordsOf))].filter(w => w.split(' ').some(x => !VAGUE.has(x)));
    if (hunt.world === null) errors.push(`${at}: the app's world is missing. Under "## The app's world" write "World: " and 8 to 12 concrete words: places, objects, materials, colors, rituals, light.`);
    else if (world.length < 8) errors.push(`${at}, The app's world: ${world.length} concrete word(s), and it needs 8 or more. "Modern" and "clean" do not count: name things you could take a photo of.`);
    const links = [...new Set(hunt.seen.map(r => r.link).filter(Boolean))], kinds = PLACES.filter(([, re]) => hunt.seen.some(r => re.test(r.kind))), hostOf = u => { try { return new URL(u).hostname; } catch { return ''; } };
    if (links.length < 15) errors.push(`${at}, Looked at: ${links.length} page(s) with a link of their own, and it needs 15 or more.`);
    if (kinds.length < 5) errors.push(`${at}, Looked at: ${kinds.length} kind(s) of place, and it needs 5 or more of these: ${PLACES.map(p => p[0]).join(', ')}.`);
    const own = links.filter(u => !GALLERIES.test(hostOf(u))).length;
    if (own < 3) errors.push(`${at}, Looked at: ${own} page(s) from places the reference does not name, and it needs 3 or more.`);
    if (!wordsOf(hunt.closed)) errors.push(`${at}, Looked at: no "Would not open:" line. Say which places did not open and what they did, or "none".`);
    const row = (k, round) => {
      const lacks = [!k.link && 'link', !k.lessons.length && 'lesson', !(k.file ? isFile(join(dir, k.file)) : /^none\b/i.test(k.picture) && words(k.picture) >= 3) && (k.file ? `picture (${k.file} is not there)` : 'picture (a file in references/, or "none: why")')].filter(Boolean);
      if (lacks.length) errors.push(`${at}, Kept${round}, ${k.id || k.what}: no ${lacks.join(', no ')}.`);
    };
    const best = hunt.kept[1] || [], saved = best.filter(k => k.file);
    best.forEach(k => row(k, ''));
    if (best.length < 8) errors.push(`${at}, Kept: ${best.length} reference(s), and it needs the 8 best.`);
    else if (saved.length < 6) errors.push(`${at}, Kept: ${saved.length} with a saved picture, and it needs 6 or more of the 8.`);
    const others = best.filter(k => k.other).length;
    if (best.length >= 8 && others < 4) errors.push(`${at}, Kept: ${others} from another category, and it needs 4 or more. Mark them "Other category: <which>" under Category.`);
    // Each round the owner turned down for its look has a hunt of its own. After 3, their own pictures lead.
    const rounds = rejected.filter(r => !aboutPlace(r)).slice(0, 2).map((r, i) => i + 2);
    for (const n of rounds) {
      const more = hunt.kept[n] || [], before = new Set(Object.entries(hunt.kept).filter(([k]) => Number(k) < n).flatMap(([, l]) => l.map(k => k.link)));
      more.forEach(k => row(k, `, round ${n}`));
      const fresh = more.filter(k => k.link && !before.has(k.link)).length;
      if (fresh < 5) errors.push(`${at}: the owner turned a round down, and "## Kept, round ${n}" has ${fresh} new reference(s). Hunt again in new places and keep 5 or more.`);
    }
    const board = readText(join(dir, 'references', 'board.html')).replace(/&amp;/g, '&');
    if (!board.trim()) errors.push('references/board.html is missing: one page with the kept pictures, their lessons and links, for the owner.');
    else { const off = Object.values(hunt.kept).flat().filter(k => (k.link && !board.includes(k.link)) || (k.file && !board.includes(k.file.split('/').pop()))); if (off.length) errors.push(`references/board.html: it does not show ${off.map(k => k.id || k.what).join(', ')} with its picture and link.`); }
    if (!hunt.ideas.length) errors.push(`${at}: no table under "## Compared with the app". Say what the best ones do, what the app does now, and take or leave each idea.`);
    for (const i of hunt.ideas) if (!/^(take|leave)\b/i.test(i.verdict) || !filled(i.why)) errors.push(`${at}, Compared with the app, "${i.idea.slice(0, 50)}": ${/^(take|leave)\b/i.test(i.verdict) ? 'no reason' : 'no verdict'}. Say Take or Leave, and why.`);
    const unseen = finds.filter(f => !hunt.text.replace(/&amp;/g, '&').includes(f));
    if (unseen.length) errors.push(`${at}, The owner's finds: nothing about ${unseen.slice(0, 5).join(', ')}. The owner put it in inspiration/, so study it first.`);
  }
  if (step < LAYOUT) return errors;

  // ---- 2c. page-plan.md and layouts/ ----
  const screens = info.screens || [];
  if (screens.length !== 3) errors.push(`improve.json: ${screens.length} screen(s) chosen, and this version makes 3. Run pick-screens.mjs with --choose.`);
  const plan = readPagePlan(dir, screens), planned = file('page-plan.md', 'Step 2c writes it: a verdict for every item on the 3 screens.').trim();
  if (planned) {
    for (const s of screens) {
      const own = plan.screens.get(s.name), at = `page-plan.md, ${s.name}`;
      if (!own.items.length) { errors.push(`${at}: no inventory. Under "## ${s.name}", list every item on the screen in a table with the columns Item, Verdict, Goes to and Why.`); continue; }
      for (const i of own.items) {
        const verdict = loose(i.verdict), name = `${at}, "${i.item.slice(0, 60)}"`;
        if (!verdict) errors.push(`${name}: no verdict. Say Keep, Shorten, Hide, Move or Remove.`);
        else if (!VERDICTS.includes(verdict)) errors.push(`${name}: "${i.verdict.slice(0, 40)}" is not a verdict. Say Keep, Shorten, Hide, Move or Remove.`);
        else if (verdict === 'hide' && !filled(i.to)) errors.push(`${name}: Hide, and no trigger. Name what opens it under Goes to, like "Filters button" or "opens with the row".`);
        else if (verdict === 'move' && !filled(i.to)) errors.push(`${name}: Move, and no place. Name the screen or the step it goes to under Goes to.`);
        else if (verdict === 'shorten' && !filled(i.to)) errors.push(`${name}: Shorten, and no short form. Write the short form under Goes to.`);
        else if (verdict === 'shorten' && words((i.why.match(/\blost:\s*(.+)/i) || [])[1]) < 4) errors.push(`${name}: Shorten, and no word on what is lost. Write under Why "Lost: <what the short form drops>, <why nobody misses it>". A short form keeps the word the user decides with.`);
        else if (verdict === 'remove' && !filled(i.why)) errors.push(`${name}: Remove, and no reason. Say under Why who does not need it, or what already says it.`);
      }
      const counted = audit.screens.find(x => x.name === s.name)?.actions || 0;
      if (own.items.length < counted && words(own.grouped) < 3) errors.push(`${at}: ${own.items.length} item(s), and the audit counted ${counted} actions on this screen. Add what is not listed, or a line "Grouped: ..." that says which actions stand together in one row.`);
      for (const m of own.missing) {
        const ids = m.match(ID) || [], wrong = ids.filter(i => !known.has(i));
        if (!ids.length) errors.push(`${at}, Missing, "${m.slice(0, 60)}": no pain or finding behind it. Put its ID (P01, O02, M01) next to it, or drop it.`);
        if (wrong.length) errors.push(`${at}, Missing, "${m.slice(0, 60)}": ${wrong.join(', ')} is not in pain-points.md.`);
      }
    }
    if (!plan.repeat) errors.push('page-plan.md: the section "## Repeat check" is missing or empty. List what appears more than once and which copy stays, or write "None found".');
    const others = plan.inspiration.filter(i => i.other), apps = new Set(others.map(i => wordsOf(i.app)));
    if (apps.size < 2) errors.push(`page-plan.md, Layout inspiration: ${apps.size} app(s) from another category, and it needs 2 or more. Mark them "Other category: <which>" under Category.`);
    for (const i of plan.inspiration) if (!i.text.match(LINK)) errors.push(`page-plan.md, Layout inspiration, "${i.app.slice(0, 40)}": no link. Add the page you opened, or take the row out.`);
  }
  for (const s of screens) {
    const pair = [1, 2].map(n => ({ name: `layouts/${s.slug}-${n}.html`, html: readText(join(dir, 'layouts', `${s.slug}-${n}.html`)) }));
    const none = pair.filter(l => !l.html.trim());
    if (none.length) errors.push(`${s.name}: it needs 2 layouts. Missing: ${none.map(l => l.name).join(', ')}.`);
    else if (bare(pair[0].html) === bare(pair[1].html)) errors.push(`${s.name}: ${pair[0].name} and ${pair[1].name} are the same. The 2 layouts differ in structure.`);
    for (const l of pair) {
      const colors = colorsIn(l.html), far = filesLoaded(l.html);
      if (colors.length) errors.push(`${l.name}: it uses color (${colors.slice(0, 5).join(', ')}${colors.length > 5 ? `, and ${colors.length - 5} more` : ''}). A layout has greys, black and white only, so the owner judges the layout and nothing else.`);
      lookAt(l.name);
      if (far) errors.push(`${l.name}: it loads ${far} style or script file(s), so its colors cannot be read. Put them in the file.`);
    }
  }
  if (step < 3) return errors;

  // ---- The owner's layout per screen ----
  const said = d => words(String(d?.owner_words || '').replace(/<[^>]*>/g, '')) > 0;
  if (!decided) errors.push('decisions.json is missing, or it is not valid JSON. Write the owner\'s answers in it.');
  else for (const s of screens) {
    const d = (Array.isArray(decided.layouts) ? decided.layouts : []).find(x => loose(x?.screen) === loose(s.name)), choice = String(d?.choice ?? '').replace(/<[^>]*>/g, '').trim();
    if (!choice) errors.push(`decisions.json: no layout chosen for ${s.name}. Ask the owner and wait for the answer. "You decide" is an answer, silence is not.`);
    else if (!/\b[12]\b/.test(choice)) errors.push(`decisions.json: the layout "${choice.slice(0, 60)}" for ${s.name} names neither 1 nor 2. For a mix, name them: "1 with the search of 2".`);
    else if (!said(d)) errors.push(`decisions.json, layout for ${s.name}: put the owner's own words in owner_words.`);
    // What the owner wants to keep stays on the page: the row with that very name, else the closest ones.
    for (const keep of [d?.keep || []].flat().map(k => String(k).replace(/<[^>]*>/g, '').trim()).filter(wordsOf)) {
      const items = plan.screens.get(s.name).items, same = [i => wordsOf(i.item) === wordsOf(keep), i => shortName(i.item) === shortName(keep), i => mentions(i.item, keep) || mentions(keep, i.item)].map(f => items.filter(f)).find(l => l.length) || [];
      const gone = same.find(i => !['keep', 'shorten'].includes(loose(i.verdict)));
      if (!items.length) continue; // said above: there is no inventory yet
      if (!same.length) errors.push(`decisions.json, layout for ${s.name}: the owner wants to keep "${keep.slice(0, 60)}", and page-plan.md has no item of that name on this screen. Use the item's name.`);
      else if (gone) errors.push(`page-plan.md, ${s.name}, "${gone.item.slice(0, 60)}": ${gone.verdict}, and the owner wants to keep it (decisions.json). Give it Keep or Shorten, and put it back in the layout.`);
    }
  }

  // ---- 3. directions.md ----
  const di = file('directions.md', 'Step 3 writes it.'), { list: directions, dials } = readDirections(dir);
  if (di.trim()) {
    if (new Set(directions.map(d => d.letter)).size !== 3 || directions.length !== 3) errors.push(`directions.md: ${directions.length} direction(s), and it needs 3: "## A: <name>", "## B: <name>" and "## C: <name>".`);
    const used = new Map();
    for (const d of directions) {
      const tile = (d.text.match(/directions\/[\w.-]+\.(?:html?|png|jpe?g|webp)\b/gi) || []).find(t => isFile(join(dir, t)));
      if (!tile) { errors.push(`directions.md, ${d.letter} (${d.name}): no style tile. Name its file (directions/${d.letter.toLowerCase()}.html), and the file must exist.`); continue; }
      const key = tile.replace(/\.\w+$/, '').replace(/-(1280|390)$/, '');
      if (used.has(key)) errors.push(`directions.md: ${used.get(key)} and ${d.letter} show the same style tile (${tile}). Each direction needs its own.`);
      else if (!earlier) for (const w of WIDTHS) if (!isFile(join(dir, `${key}-${w}.png`))) errors.push(`directions.md, ${d.letter} (${d.name}): the style tile has no ${w === 390 ? 'phone' : 'desktop'} picture, ${key}-${w}.png. Run shoot-mockups.mjs with --tiles.`);
      used.set(key, d.letter);
      if (/\.html?$/i.test(tile)) lookAt(tile);
      else if (foreign.has(sha(readFileSync(join(dir, tile))))) errors.push(`${tile}: it is ${foreign.get(sha(readFileSync(join(dir, tile))))}, which is someone else's work.`);
    }
    const system = consistentSystem(audit.design_system), theirs = directions.find(d => /your system,? done right/i.test(d.name));
    if ((system.consistent || info.keep_system) && !theirs) errors.push(`directions.md: one direction must be "Your system, done right", because ${info.keep_system ? 'the owner wants to keep their system' : `the audit found a consistent one (${system.why})`}.`);
    if (!earlier) {
      const lost = ROLES.filter(([, re]) => directions.filter(d => re.test(d.role)).length !== 1).map(r => r[0]);
      if (directions.length === 3 && lost.length) errors.push(`directions.md: the 3 roles are Calm, Bold and Wild card, one each, on a line "Role:". Not there once: ${lost.join(', ')}.`);
      else if (theirs && !/^calm\b/i.test(theirs.role)) errors.push(`directions.md, ${theirs.letter}: "Your system, done right" is the Calm direction, and its role says ${theirs.role}.`);
      if (dials.length < DIALS.length) errors.push(`directions.md: the table "## The dials" needs a value under Today for each of the 8: ${DIALS.filter(x => !dials.includes(x)).join(', ')} ${DIALS.length - dials.length === 1 ? 'is' : 'are'} missing.`);
      for (const d of directions) {
        const at = `directions.md, ${d.letter} (${d.name})`, bold = /^bold\b/i.test(d.role);
        if (words(d.signature) < 3) errors.push(`${at}: no signature. Name the one thing people would remember and that belongs only to this app.`);
        if (words(d.swap) < 4) errors.push(`${at}: no swap test. Put a rival's name on it: does it still fit, and why not?`);
        if (!/^(yes|no)\b/i.test(d.screenshot) || words(d.screenshot) < 4) errors.push(`${at}: no answer to the screenshot test. Would someone screenshot this and send it to a friend? Yes or no, and why.`);
        else if (bold && /^no\b/i.test(d.screenshot)) errors.push(`${at}: the bold tile has a "no" on the screenshot test. Redo it before the owner sees it.`);
        if (bold && dials.length === DIALS.length && d.dials.length < 5) errors.push(`${at}: Bold differs from today in ${d.dials.length} of 8 dials (${d.dials.join(', ') || 'none'}), and it needs 5 or more.`);
      }
      if (finds.length && !finds.some(f => di.replace(/&amp;/g, '&').includes(f))) errors.push(`directions.md: no direction names one of the owner's finds (${finds.slice(0, 5).join(', ')}). At least one learns from them: say which, by its file name or link.`);
    }
    rejected.forEach((r, i) => {
      const old = Array.isArray(r?.directions) ? r.directions : [], at = `decisions.json, rejected round ${i + 1}`;
      if (!said(r) || !filled(r.off)) errors.push(`${at}: say what was off, and put the owner's own words in owner_words.`);
      if (old.length < 3 || old.some(o => ![o?.signature, o?.type, o?.color].every(filled))) { errors.push(`${at}: list all 3 directions with their name, signature, type and color, so none comes back.`); return; }
      if (aboutPlace(r)) return; // the layout was wrong, not the look
      for (const d of directions) { const same = old.find(o => ['signature', 'type', 'color'].every(k => alike(o[k], d[k]))); if (same) errors.push(`directions.md, ${d.letter} (${d.name}): it has the signature, type and color of "${same.name}", which the owner turned down. Draw a new one.`); }
    });
  }
  if (step < 4) return errors;

  // ---- The owner's direction ----
  if (decided) {
    const choice = String(decided.direction?.choice || '').replace(/<[^>]*>/g, '').trim();
    if (!choice) errors.push('decisions.json: no direction chosen. Ask the owner and wait for the answer. Never choose for them.');
    else {
      if (directions.length && !directions.some(d => new RegExp(`\\b${d.letter}\\b`).test(choice) || loose(choice).includes(loose(d.name)))) errors.push(`decisions.json: the direction "${choice}" is none of ${directions.map(d => `${d.letter} (${d.name})`).join(', ')}. For a mix, name them: "A's colors with B's type".`);
      if (!said(decided.direction)) errors.push('decisions.json, direction: put the owner\'s own words in owner_words.');
    }
  }

  // ---- 4. design-system.md and tokens.css ----
  const ds = file('design-system.md', 'Step 4 writes it.'), dsMd = readMd(ds), css = file('tokens.css', 'Step 4 writes it.');
  let tokens = systemTokens(), system = 'references/motion-system.md';
  if (ds.trim()) {
    const mo = rowsOf(dsMd, /^motion/i, 'Motion', 'design-system.md');
    const kept = mo.text.match(/motion system:\**\s*kept from the app\s*:?\s*(.*)/i);
    if (kept) {
      const own = motionTokens(mo.text);
      if (words(kept[1]) < 3) errors.push('design-system.md, Motion: say why the app\'s own motion is kept.');
      if (!own.curves.size || !own.durations.size) errors.push('design-system.md, Motion: the app\'s own motion is kept, so list its curves and durations as tokens: "| `--ease` | `cubic-bezier(...)` | ... |".');
      else { tokens = own; system = 'the Motion table in design-system.md'; }
    }
    if (mo.head.length && !mo.rows.some(r => !/^`?--/.test(r[0]) && r[1])) errors.push('design-system.md, Motion: list each motion with where it is used, like "Sliding pill | sidebar, tabs".');
  }
  const pictures = readImages(dir);
  if (!earlier && ds.trim()) {
    const at = 'design-system.md, Images';
    if (!pictures.found || (pictures.none === null && !pictures.plan.length)) errors.push('design-system.md: no image plan. Under "## Images" list each image with its job, or write "Images: none, because <reason>".');
    else if (pictures.none !== null && words(pictures.none) < 4) errors.push(`${at}: say why there are none, "Images: none, because <reason>".`);
    if (pictures.plan.length && words(pictures.style) < 5) errors.push(`${at}: no style line. Name the medium, the light, the palette, the point of view and the level of detail, so the images look like one family.`);
    for (const p of pictures.plan) if (p.empty.length || p.lacks.length) errors.push(`${at}, ${p.file}: nothing under ${[...p.empty, ...p.lacks].join(', ')}.`);
  }
  if (step < 5) return errors;

  // ---- 5. The mockups ----
  const notes = readNotes(dir, screens);
  if (screens.length) file('mockups/notes.md', 'Step 5 writes it: per screen the change, its pains and its motion.');
  for (const s of screens) {
    const name = `mockups/${s.slug}.html`, html = readText(join(dir, name));
    if (!html.trim()) errors.push(`${s.name}: no mockup, ${name} is missing. One made in Claude Design is saved there as HTML too.`);
    for (const [w, what] of [[1280, 'desktop'], [390, 'phone']]) if (!isFile(join(dir, 'mockups', 'shots', `${s.slug}-${w}.png`))) errors.push(`${s.name}: no ${what} mockup, mockups/shots/${s.slug}-${w}.png is missing. Run shoot-mockups.mjs.`);
    if (html.trim()) {
      const full = html.replace(/(<style[^>]*\bid=["']?tokens["']?[^>]*>)\s*(<\/style>)/i, (all, a, b) => a + css + b);
      const far = [...full.matchAll(/<link\b[^>]*>/gi)].map(m => m[0]).filter(l => /stylesheet/i.test(l) && !/fonts\.googleapis\.com/.test(l)).length + (full.match(/<script\b[^>]*\bsrc\s*=/gi) || []).length + (full.replace(/@import[^;]*fonts\.googleapis\.com[^;]*;/gi, '').match(/@import\b/gi) || []).length;
      if (far) errors.push(`${name}: it loads ${far} style or script file(s), so its motion cannot be read. Put them in the file: a mockup stands on its own.`);
      for (const p of checkMotion(full, tokens)) errors.push(`${name}, motion (${system}): ${p}.`);
      const shown = lookAt(name);
      if (!earlier) {
        const mine = foreign.size || shown.length ? new Set((isDir(join(dir, 'images')) ? readdirSync(join(dir, 'images')) : []).filter(n => isFile(join(dir, 'images', n))).map(n => sha(readFileSync(join(dir, 'images', n))))) : new Set();
        const planned = n => { for (const [there, where] of [[pictures.plan, 'the image plan in design-system.md'], [pictures.list, 'images/list.md']]) if (!there.some(p => p.file === n)) errors.push(`${name}: ${n} is not in ${where}.`); };
        for (const i of shown.filter(x => x.kind === 'file')) {
          if (!i.bytes) { errors.push(`${name}: ${i.name} is not there. Images live in images/, and a mockup names them as ../images/<file>.`); continue; }
          planned(i.name);
          if (i.bytes.length > EACH * 1024) errors.push(`${name}: ${i.name} is ${Math.round(i.bytes.length / 1024)} KB, and the limit is ${EACH}. Save it as WebP or AVIF in the size it is shown at.`);
        }
        for (const i of shown.filter(x => x.kind === 'data' && !x.svg)) if (!mine.has(sha(i.bytes)) && !foreign.has(sha(i.bytes))) errors.push(`${name}: it holds a picture that is not in images/. Save it there and name it as ../images/<file>, so it is in the plan and the list.`);
        placeholdersIn(html).forEach(planned);
        const heavy = weightOf(shown);
        if (heavy > SCREEN * 1024) errors.push(`${name}: its images weigh ${Math.round(heavy / 1024)} KB together, and the limit for one screen is ${SCREEN}.`);
        const mute = withoutAlt(html);
        if (mute.length) errors.push(`${name}: no alt attribute on ${mute.join(', ')}. Say what the picture tells, or write alt="" when it is only decoration.`);
      }
    }
    const note = notes.get(s.name);
    if (!note.found) { errors.push(`mockups/notes.md: no section "## ${s.name}".`); }
    else {
      if (words(note.change) < 3) errors.push(`mockups/notes.md, ${s.name}: write the change in one line, "Change: ...". It stands above the before and after pair.`);
      if (!note.layout) errors.push(`mockups/notes.md, ${s.name}: no "Layout:" line. Say which layout this mockup follows: 1, 2 or the mix.`);
      if (!note.motion.length) errors.push(`mockups/notes.md, ${s.name}: no Motion note. Say what moves, on which trigger, with which token.`);
    }
    for (const p of audit.pains.filter(x => x.screens.includes(s.name))) {
      const n = note.pains.get(p.id);
      if (!n || !n.status) errors.push(`mockups/notes.md, ${s.name}: ${p.id} (${p.summary.slice(0, 60)}) is neither Fixed nor Later.`);
      else if (words(n.text) < 3) errors.push(`mockups/notes.md, ${s.name}: ${p.id} is ${n.status}, say ${n.status === 'Fixed' ? 'how' : 'why it waits'}.`);
    }
  }
  if (!earlier) {
    for (const p of pictures.list) if (!wordsOf(p.how) || !/\d/.test(p.day)) errors.push(`images/list.md, ${p.file}: say how it was made, with which tool, and on which day.`);
    // An image from a tool that may cost has a yes behind it, for that tool and for that many.
    const asked = Array.isArray(decided?.images) ? decided.images : [], made = new Map();
    for (const p of pictures.list) if (wordsOf(p.how) && !FREE.test(p.how)) made.set(loose(p.tool) || 'a tool with no name', [...(made.get(loose(p.tool) || 'a tool with no name') || []), p]);
    for (const [tool, files] of made) {
      const yes = asked.filter(a => loose(a?.tool) === tool && /^yes\b/i.test(String(a.answer || '')) && said(a) && filled(a.cost)), n = yes.reduce((sum, a) => sum + (Number(a.images) || 0), 0);
      if (n < files.length) errors.push(`images/list.md: ${files.length} image(s) made with ${files[0].tool || tool}, and decisions.json has the owner's yes for ${n}. Say how many, which tool and what it costs, and wait for a yes before you make one.`);
    }
  }
  // Every moved item lands: on another screen of this round, in another step of its own screen ("Moved here:"),
  // or in the list the coding tool works from.
  const notesMd = readMd(readText(join(dir, 'mockups', 'notes.md'))), offKey = notesMd.find(/^moved off these screens/i);
  const off = offKey ? notesMd.table(notesMd.sections[offKey]) : { head: [], rows: [] };
  for (const s of screens) for (const i of plan.screens.get(s.name).items.filter(x => loose(x.verdict) === 'move')) {
    if (screens.some(o => mentions(o === s ? notes.get(o.name).here : notes.get(o.name).text, i.item))) continue;
    const row = off.rows.find(r => r[0] && (mentions(r[0], i.item) || mentions(i.item, r[0])));
    if (!row) errors.push(`mockups/notes.md: "${i.item.slice(0, 60)}" moved off ${s.name}, and it landed nowhere. Name it in the notes of the mockup it is in now ("Moved here: ..."), or under "## Moved off these screens" with where it goes.`);
    else if (!filled(notesMd.cell(off, row, 'goes', 2).replace(/<[^>]*>/g, ''))) errors.push(`mockups/notes.md, Moved off these screens, "${i.item.slice(0, 60)}": say where it goes.`);
  }
  if (step < 6) return errors;

  // ---- 6. The self-check and the pairs ----
  const self = readJson(join(dir, 'self-check.json'));
  if (!self || !isFile(join(dir, 'self-check.md'))) errors.push('self-check.md is missing. Run shoot-mockups.mjs.');
  else {
    const now = stampsOf(dir, screens), old = from => screens.filter(s => (from || {})[s.slug] !== now[s.slug]).map(s => s.name);
    if (old(self.made_from).length) errors.push(`self-check.md is older than the mockups (${old(self.made_from).join(', ')}). Run shoot-mockups.mjs again.`);
    else if (old(self.full_from).length) errors.push(`The last full check is from before the last change (${old(self.full_from).join(', ')}). Run shoot-mockups.mjs with --all once.`);
    for (const l of (self.leads || []).filter(x => !x.explained)) errors.push(`self-check.md, ${l.id} (${l.kind}, ${(l.screens || []).join(', ')}): fix it in the mockup, or run shoot-mockups.mjs with --explain "${l.id}: <why it stays>".`);
    for (const p of (self.pains || []).filter(x => x.verdict === 'Still measured' && notes.get(x.screen)?.pains.get(x.id)?.status === 'Fixed')) errors.push(`self-check.md: ${p.id} on ${p.screen} is called Fixed, and the checks still measure it.`);
    if (self.slop && self.slop.before !== null && self.slop.after > self.slop.before) errors.push(`self-check.md: the slop count went up, from ${self.slop.before} to ${self.slop.after}.`);
  }
  const pairs = screens.flatMap(s => WIDTHS.map(w => `before-after/${s.slug}-${w}.png`)).filter(p => !isFile(join(dir, p)));
  if (pairs.length) errors.push(`No before and after pair: ${pairs.join(', ')}. Run pairs.mjs.`);
  if (step < 7) return errors;

  // ---- 7. The owner's choice per theme ----
  if (decided) for (const t of themes) {
    const d = (Array.isArray(decided.themes) ? decided.themes : []).find(x => loose(x.theme) === loose(t.name));
    if (!d || !CHOICES.includes(loose(d.choice))) errors.push(`decisions.json: no choice for the theme "${t.name}". Ask the owner: "fix in code" or "mockup first".`);
    else if (!said(d)) errors.push(`decisions.json, "${t.name}": put the owner's own words in owner_words.`);
  }
  return errors;
}

// ---- Self-test: a complete folder that passes, and one failing case for each rule --------------------------
function sample() {
  const mock = (title, extra = '', main = '') => `<!doctype html><html lang="en"><head><title>${title}</title><style id="tokens"></style><style>button { transition: transform var(--motion-fast) var(--ease-spring); } li { animation: rise var(--motion-base) var(--ease) both; }${extra} @media (prefers-reduced-motion: reduce) { * { transition: none; animation: none; } }</style></head><body><h1>${title}</h1>${main}</body></html>`;
  const notes = (name, pain, here = '') => `## ${name}\n\nChange: One clear way to start here.\n\nLayout: 1\n\n${here}| Pain | Status | How it is fixed, or why it waits |\n|---|---|---|\n${pain}\n\n### Motion\n\n| What moves | Trigger | Token |\n|---|---|---|\n| The button gives a little | Press | --motion-fast, --ease-spring |\n`;
  const page = (title, main) => `<!doctype html><html lang="en"><head><title>${title}</title><style>body { background: #fff; color: rgb(34, 34, 34); } a:hover { color: black; } .box { border: 1px solid hsl(0 0% 80%); }</style></head><body><h1>${title}</h1>${main}</body></html>`;
  const inventory = (name, rows, missing = 'none') => `## ${name}\n\nThe one job: start or go on.\n\n| # | Item | Who needs it, and when | Seen elsewhere | Verdict | Goes to | Why |\n|---|---|---|---|---|---|---|\n${rows.map((r, i) => `| ${i + 1} | ${r[0]} | every visit | no | ${r[1]} | ${r[2] || ''} | ${r[3] || ''} |`).join('\n')}\n\n### Missing on this page\n\n${missing}\n`;
  const kept = (n, more = '') => `| R0${n} | Page ${n} | ${n > 4 ? 'Other category: post' : 'Same category'} | references/r0${n}.png | https://example.org/kept/${n}${more} | One thing first | | One color per place | | | | |`;
  const keptHead = '| # | What | Category | Picture | Link | Organization | First look | Color | Type | Images | Charts and numbers | Phone |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n';
  const places = ['Design gallery', 'App screens', 'Image search', 'Thread', 'Other category'];
  const look = (letter, name, role, signature, type, color, shot) => `## ${letter}: ${name}\n\nOne sentence about it.\n\n- **Role:** ${role}\n- **Signature:** ${signature}\n- **Swap test:** No, a rival has no post room to show\n- **Style tile:** directions/${letter.toLowerCase()}.html\n- **Screenshot test:** ${shot}\n- **Type:** ${type}\n- **Color roles:** ${color}\n\n`;
  return {
    'look-hunt.md': `# Look hunt: Demo\n\n## The app's world\n\nOffice people between two meetings.\n\nWorld: pigeonholes, brown envelopes, rubber stamps, twine, brass scales, wax seals, ink pads, sorting trays\n\n## The owner's finds\n\n| Find | What the owner may love |\n|---|---|\n| none | |\n\n## Looked at\n\n| # | What | Kind of place | Searched for | Link |\n|---|---|---|---|---|\n${Array.from({ length: 15 }, (_, i) => `| ${i + 1} | Page ${i + 1} | ${places[i % 5]} | post room list | https://${i < 12 ? 'www.behance.net' : 'example.org'}/seen/${i + 1} |`).join('\n')}\n\nWould not open: none\n\n## Kept\n\n${keptHead}${[1, 2, 3, 4, 5, 6, 7, 8].map(n => kept(n)).join('\n')}\n\n## Compared with the app\n\n| What the best ones do | This app now | What it gives | Goes to | Verdict | Why |\n|---|---|---|---|---|---|\n| One tray per topic | One long list | Less reading | Layout | Take | People look by topic |\n`,
    'references/board.html': [1, 2, 3, 4, 5, 6, 7, 8].map(n => `<img src="r0${n}.png" alt=""><a href="https://example.org/kept/${n}">Page ${n}</a>`).join('\n'),
    ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map(n => [`references/r0${n}.png`, `kept picture ${n}`])),
    'audit/pain-map.md': `# Pain map: Demo\n\n## Screens\n\n| Screen | Job | Primary action | Actions | Screenshots |\n|---|---|---|---|---|\n| Home | Start | New | 4 | screens/s01-desktop.png |\n| Chat | Ask | Send | 2 | screens/s02-desktop.png |\n| Library | Find | Open | 2 | screens/s03-desktop.png |\n| Help | Get unstuck | Search | 1 | screens/s04-desktop.png |\n\n## Pains\n\n| ID | What happens | Where | Severity |\n|---|---|---|---|\n| P01 | No way to send | Chat, screens/s02-desktop.png | 4 |\n| P02 | The heading is cut | Home, screens/s01-desktop.png | 3 |\n| P03 | Help finds nothing | Help, screens/s04-desktop.png | 2 |\n\n## Design system\n\n4 card styles, 3 button styles, 14 spacing values (6 off-system)\n`,
    'pain-points.md': `# Pain points: Demo\n\n## From the audit\n\n| ID | Pain | Severity | Screens |\n|---|---|---|---|\n| P01 | No way to send | Blocker | Chat |\n| P02 | The heading is cut | Major | Home |\n| P03 | Help finds nothing | Minor | Help |\n\n## From outside\n\n| ID | App | What users say | Source | Places | Checked |\n|---|---|---|---|---|---|\n| O01 | Leader A | "I can never find my old chats again" | https://example.com/a/reviews | 4 | Verified |\n| O02 | Leader B | Users like one button to start | https://example.com/b/thread | 2 | Verified |\n| O03 | Leader C | Search is slow with many chats | https://example.org/c/forum | 1 | Not verified |\n\n## Missing\n\n| ID | Feature | Apps that have it | Screens |\n|---|---|---|---|\n| M01 | Pin a chat | Leader A, https://example.com/a/help/pin | Library |\n\n## Themes\n\n| Theme | Pains | Screens | In short |\n|---|---|---|---|\n| Starting a new chat | P01, P02, O02 | Home, Chat | Nothing says how to begin |\n| Finding old work | O01, O03, M01 | Library | One long list |\n`,
    'ux-plan.md': `# UX plan: Demo\n\n## Now\n\n\`\`\`mermaid\nflowchart LR\n  Home --> Chat\n\`\`\`\n\n## New\n\n\`\`\`mermaid\nflowchart LR\n  Home --> Chat --> Library\n\`\`\`\n\n## Changes\n\n| Change | Why | Screens |\n|---|---|---|\n| One New button | P01, O02 | Home, Chat |\n| Search on top of the list | O01 | Library |\n\n## Core jobs\n\n| Job | Steps now | Steps new |\n|---|---|---|\n| Start a chat | 6 | 3 |\n`,
    'page-plan.md': `# Page plan: Demo\n\n${inventory('Home', [['New button', 'Keep'], ['4 totals', 'Shorten', '"3 open chats"', 'P02. Lost: the other 3 totals, the list below shows them'], ['Filters', 'Hide', '"Filters" button', 'P02'], ['Tips, 3 lines', 'Move', 'Chat, before the first message', 'P01'], ['Theme switch', 'Move', 'Settings', 'P02'], ['Second New button', 'Remove', '', 'It says what item 1 says']], '| What the user cannot see | Pain or finding |\n|---|---|\n| The last chat | O01 |')}\n${inventory('Chat', [['Message box', 'Keep'], ['Answer', 'Keep']])}\n${inventory('Library', [['List of chats', 'Keep'], ['Open', 'Keep']])}\n## Repeat check\n\nNone found\n\n## Layout inspiration\n\n| App | Category | Kind of page | The one layout idea | Link | Screenshot |\n|---|---|---|---|---|---|\n| Leader A | Same category | A list | Search stays on top | https://example.com/a/help/list | none |\n| Mailbox | Other category: email | A list | The detail opens beside the list | https://example.net/mailbox/tour | none |\n| Pipeline | Other category: sales | A list | One item at a time | https://example.net/pipeline/tour | none |\n`,
    ...Object.fromEntries(['Home', 'Chat', 'Library'].flatMap(s => [[`layouts/${slugOf(s)}-1.html`, page(s, '<div class="box">The list, and the detail beside it</div>')], [`layouts/${slugOf(s)}-2.html`, page(s, '<div class="box">One item at a time</div>')]])),
    'directions.md': `# Directions: Demo\n\n## What looks weak now\n\nFour card styles.\n\n## The dials\n\n| Dial | Today | A | B | C |\n|---|---|---|---|---|\n| Density | Medium | as now | Large rows | Tight |\n| Type | Neutral sans | as now | Slab serif | Mono labels |\n| Color | Blue accent | as now | Kraft brown and red | Black on yellow |\n| Surfaces | White cards | Flat | Paper layers | Flat |\n| Shape | Round | as now | Square | Square |\n| Emphasis | None | Medium | Loud | Quiet |\n| Voice | Short labels | as now | as now | Codes |\n| Images | None | None | Drawn stamps | None |\n\n${look('A', 'Calm studio', 'Calm', 'the blue edge on the open chat', 'Neutral sans, 4 sizes', 'white, grey, one blue', 'No, it is tidy and quiet')}${look('B', 'Warm paper', 'Bold', 'a rubber stamp marks each finished chat', 'Slab serif headings, sans body', 'kraft brown, cream, stamp red', 'Yes, the stamps look like real post')}${look('C', 'Sorting wall', 'Wild card', 'pigeonholes that fill up with chats', 'Mono labels, wide sans', 'black on signal yellow', 'Yes, nobody has seen a list like it')}`,
    ...Object.fromEntries(['a', 'b', 'c'].flatMap(x => [[`directions/${x}.html`, `<h1>${x}</h1>`], ...WIDTHS.map(w => [`directions/${x}-${w}.png`, 'png'])])),
    'design-system.md': `# Design system: Demo\n\n## Images\n\nStyle line: Flat ink stamp, one red, seen from straight above, few details\n\n| File | Job | Where | Desktop | Phone | Text goes | Without it |\n|---|---|---|---|---|---|---|\n| stamp.webp | Says the chat is done | Home, top right | 200 x 200 | 96 x 96 | Beside it | The word Done stays |\n| empty-tray.webp | Shows where chats land | Chat, empty | 640 x 400 | 390 x 240 | Below it | Plain cream |\n\n## Motion\n\n| Motion | Where it is used | Tokens |\n|---|---|---|\n| Press | every button | --motion-fast, --ease-spring |\n`,
    'images/stamp.webp': 'a stamp', 'images/list.md': '# Images: Demo\n\n| File | How it was made | Tool | Day |\n|---|---|---|---|\n| stamp.webp | Made with a tool | Paintbox | 2026-12-20 |\n| empty-tray.webp | Placeholder, waits for the owner | none | 2026-12-20 |\n',
    'tokens.css': ':root { --ease: cubic-bezier(.32,.72,0,1); --ease-spring: cubic-bezier(.34,1.56,.64,1); --motion-fast: 150ms; --motion-base: 220ms; --motion-slow: 320ms; --motion-loop: 1400ms; }\n',
    'mockups/home.html': mock('Home', '', '<img src="../images/stamp.webp" alt="Done">'), 'mockups/chat.html': mock('Chat', '', '<div data-image-placeholder="empty-tray.webp"></div>'), 'mockups/library.html': mock('Library', ' .bone { animation: shimmer var(--motion-loop) linear infinite; }'),
    'mockups/notes.md': `# Mockup notes\n\n${notes('Home', '| P02 | Fixed | The heading wraps now |')}\n${notes('Chat', '| P01 | Later | Sending needs the new API first |', 'Moved here: Tips, from Home\n\n')}\n${notes('Library', '| none | | |')}\n## Moved off these screens\n\n| Item | From | Goes to |\n|---|---|---|\n| Theme switch | Home | Settings |\n`,
    ...Object.fromEntries(['home', 'chat', 'library'].flatMap(s => WIDTHS.flatMap(w => [[`mockups/shots/${s}-${w}.png`, 'png'], [`before-after/${s}-${w}.png`, 'png']]))),
    'self-check.md': '# Self-check\n',
    'self-check.json': '{"leads":[],"pains":[],"slop":{"before":4,"after":1}}',
    'decisions.json': JSON.stringify({ layouts: [{ screen: 'Home', choice: '1', keep: [], owner_words: 'the first one' }, { screen: 'Chat', choice: 2, keep: [], owner_words: 'you decide' }, { screen: 'Library', choice: '1 with the search of 2', keep: ['Open'], owner_words: '1, but with the search of 2' }], direction: { choice: "A's colors with B's type", owner_words: 'A, but with the type of B' }, rejected: [], images: [{ tool: 'Paintbox', images: 1, cost: '2 credits', answer: 'yes', owner_words: 'go ahead' }], themes: [{ theme: 'Starting a new chat', choice: 'fix in code', owner_words: 'build it' }, { theme: 'Finding old work', choice: 'mockup first', owner_words: 'show me more' }] }),
  };
}

function selfTest() {
  const base = mkdtempSync(join(tmpdir(), 'gate-improve-'));
  let n = 0;
  const tryIt = (change = () => {}, step = 7, more = {}) => {
    const dir = join(base, String(++n)), files = sample();
    change(files);
    for (const [f, text] of Object.entries(files)) { if (text === null) continue; mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
    const info = { made_by: '0.14', site: 'demo', audit: join(dir, 'audit'), screens: ['Home', 'Chat', 'Library'].map(name => ({ name, slug: slugOf(name) })), ...more };
    // The stamps are made after a change, unless the case is about an old one.
    if (files['self-check.json']) { const now = stampsOf(dir, info.screens); writeFileSync(join(dir, 'self-check.json'), JSON.stringify({ made_from: now, full_from: now, ...JSON.parse(files['self-check.json']) })); }
    return check(dir, info, step);
  };
  const edit = (f, from, to) => files => { if (!files[f].includes(from)) throw new Error(`self-test: "${from}" is not in ${f}`); files[f] = files[f].replace(from, to); };
  const decisions = fn => files => { const d = JSON.parse(files['decisions.json']); fn(d); files['decisions.json'] = JSON.stringify(d); };
  const selfCheck = more => files => { files['self-check.json'] = JSON.stringify({ ...JSON.parse(files['self-check.json']), ...more }); };
  const css = rule => edit('mockups/home.html', 'li {', `${rule} li {`);
  const right = '1 card style, 2 button styles, 8 spacing values (1 off-system)';
  // A round the owner turned down for its look, with the second hunt that follows it.
  const turnedDown = (more = () => {}) => files => {
    const old = [['Front desk', 'a bell on every page', 'thin sans', 'mint and white'], ['Night shift', 'a moon that grows', 'condensed caps', 'navy, silver'], ['Ledger', 'a red margin line', 'typewriter face', 'pale green lines']].map(([name, signature, type, color]) => ({ name, signature, type, color }));
    more(old);
    decisions(d => { d.rejected = [{ round: 1, off: 'the feeling', owner_words: 'it feels like a bank', directions: old }]; })(files);
    const fresh = [9, 10, 11, 12, 13].map(n => `| R${n} | Page ${n} | Other category: post | none: the site allows no picture | https://example.org/kept/${n} | One thing first | | | | | | |`);
    edit('look-hunt.md', '## Compared', `## Kept, round 2\n\n| # | What | Category | Picture | Link | Organization | First look | Color | Type | Images | Charts and numbers | Phone |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n${fresh.join('\n')}\n\n## Compared`)(files);
    files['references/board.html'] += [9, 10, 11, 12, 13].map(n => `<a href="https://example.org/kept/${n}">Page ${n}</a>`).join('');
  };
  const noImages = files => { files['mockups/home.html'] = files['mockups/home.html'].replace(/<img[^>]*>/, ''); files['mockups/chat.html'] = files['mockups/chat.html'].replace(/<div data-image[^>]*><\/div>/, ''); };
  // As a folder looked before 0.14: no hunt, no roles, no phone tiles, no image plan.
  const before014 = files => {
    for (const f of Object.keys(files)) if (/^(look-hunt|references|images|directions\/.*png)/.test(f)) files[f] = null;
    files['directions.md'] = ['A: Calm studio', 'B: Warm paper', 'C: Sharp console'].map(x => `## ${x}\n\nStyle tile: directions/${x[0].toLowerCase()}.html\n`).join('\n');
    files['design-system.md'] = files['design-system.md'].replace(/## Images[\s\S]*?(?=## Motion)/, ''); noImages(files);
    decisions(d => { delete d.rejected; delete d.images; })(files);
  };
  // Each case fails with this one message and nothing else, so a rule never hides behind another.
  const fails = [
    ['fewer than 3 outside sources', edit('pain-points.md', 'https://example.org/c/forum', 'https://example.com/a/reviews'), /2 outside source\(s\)/],
    ['a quote with no link', edit('pain-points.md', '| Starting a new chat | P01, P02, O02 | Home, Chat | Nothing says how to begin |', '| Starting a new chat | P01, P02 | Home, Chat | "I never know where to begin here" |'), /a quote with no link: "I never/],
    ['an outside row with a quote and no link', files => { edit('pain-points.md', 'https://example.com/a/reviews', 'an app store')(files); edit('pain-points.md', 'https://example.org/c/forum |', 'https://example.org/c/forum https://example.org/c/2 |')(files); }, /O01: a quote with no link/],
    ['a quote of 15 words', edit('pain-points.md', 'I can never find my old chats again', 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen'), /has 15 words/],
    ['an outside row that is neither Verified nor Not verified', edit('pain-points.md', '| 4 | Verified |', '| 4 | |'), /O01: say Verified/],
    ['an audit pain left out', edit('pain-points.md', '| P03 | Help finds nothing | Minor | Help |\n', ''), /no row for P03/],
    ['a theme with a pain that is not listed', edit('pain-points.md', 'O01, O03, M01', 'O01, O09'), /O09 is not in the lists/],
    ['a change that names no pain or finding', edit('ux-plan.md', '| One New button | P01, O02 |', '| One New button | it looks nicer |'), /"One New button": names no pain/],
    ['a change that names a pain nobody has', edit('ux-plan.md', 'P01, O02', 'P44'), /P44 is not in pain-points\.md/],
    ['no New map', files => { files['ux-plan.md'] = files['ux-plan.md'].replace(/## New\n[\s\S]*?(?=## Changes)/, '## New\n\nTo do.\n\n'); }, /"## New" needs its map/],
    ['a job with no step count', edit('ux-plan.md', '| 6 | 3 |', '| 6 | fewer |'), /steps now and the steps new/],
    ['no look hunt', files => { files['look-hunt.md'] = null; }, /look-hunt\.md is missing/],
    ['no world of the app', edit('look-hunt.md', 'World: ', 'It has '), /the app's world is missing/],
    ['a world of 7 words', edit('look-hunt.md', ', sorting trays', ''), /7 concrete word\(s\)/],
    ['a world of vague words', files => { files['look-hunt.md'] = files['look-hunt.md'].replace(/World: .*/, 'World: modern, clean, simple, elegant, premium, sleek, very modern, minimal, beautiful'); }, /0 concrete word\(s\)/],
    ['14 pages looked at', edit('look-hunt.md', 'https://www.behance.net/seen/2 |', 'https://www.behance.net/seen/1 |'), /14 page\(s\) with a link/],
    ['4 kinds of place', files => { files['look-hunt.md'] = files['look-hunt.md'].replaceAll('| Thread |', '| Image search |'); }, /4 kind\(s\) of place/],
    ['2 pages off the list', edit('look-hunt.md', 'https://example.org/seen/13', 'https://dribbble.com/seen/13'), /2 page\(s\) from places the reference does not name/],
    ['no word on places that did not open', edit('look-hunt.md', 'Would not open: none\n', ''), /no "Would not open:" line/],
    ['7 kept', files => { files['look-hunt.md'] = files['look-hunt.md'].replace(/\| R02 .*\n/, ''); }, /Kept: 7 reference\(s\)/],
    ['3 kept from another category', edit('look-hunt.md', '| R05 | Page 5 | Other category: post |', '| R05 | Page 5 | Same category |'), /Kept: 3 from another category/],
    ['a kept one with no link', edit('look-hunt.md', '| https://example.org/kept/3 |', '| |'), /Kept, R03: no link/],
    ['a kept one whose picture is not there', files => { files['references/r03.png'] = null; }, /Kept, R03: no picture \(references\/r03\.png is not there\)/],
    ['a kept one with no lesson', edit('look-hunt.md', 'https://example.org/kept/3 | One thing first | | One color per place |', 'https://example.org/kept/3 | | | |'), /Kept, R03: no lesson/],
    ['5 saved pictures of 8', files => { for (const n of [1, 2, 3]) edit('look-hunt.md', `references/r0${n}.png`, 'none: the site allows no picture')(files); }, /Kept: 5 with a saved picture/],
    ['no board', files => { files['references/board.html'] = null; }, /board\.html is missing/],
    ['a kept one that is not on the board', edit('references/board.html', 'https://example.org/kept/8', '#'), /does not show R08/],
    ['no compare table', files => { files['look-hunt.md'] = files['look-hunt.md'].replace('| One tray per topic | One long list | Less reading | Layout | Take | People look by topic |\n', ''); }, /no table under "## Compared with the app"/],
    ['an idea with no verdict', edit('look-hunt.md', '| Take | People', '| | People'), /"One tray per topic": no verdict/],
    ['a find of the owner that nobody studied', files => { files['inspiration/lamp.png'] = 'lamp'; files['directions.md'] += 'It learns from lamp.png.\n'; }, /The owner's finds: nothing about lamp\.png/],
    ['a find of the owner that no direction names', files => { files['inspiration/links.md'] = 'I love https://example.net/lamp/'; edit('look-hunt.md', '| none | |', '| https://example.net/lamp | the warm light |')(files); }, /no direction names one of the owner's finds \(https:\/\/example\.net\/lamp\)/],
    ['a round turned down, and no new hunt', files => { turnedDown()(files); edit('look-hunt.md', '## Kept, round 2', '## Other pages')(files); }, /"## Kept, round 2" has 0 new reference/],
    ['a round turned down, and old references again', files => { turnedDown()(files); edit('look-hunt.md', 'https://example.org/kept/9 ', 'https://example.org/kept/1 ')(files); }, /"## Kept, round 2" has 4 new reference/],
    ['a new direction that repeats a rejected one', turnedDown(o => { Object.assign(o[1], { name: 'Post office', signature: 'a rubber stamp on each chat', type: 'slab serif, 20px', color: 'cream, kraft brown and red' }); }), /B \(Warm paper\): it has the signature, type and color of "Post office"/],
    ['a rejected round without the owner\'s words', files => { turnedDown()(files); decisions(d => { d.rejected[0].owner_words = ''; })(files); }, /rejected round 1: say what was off/],
    ['a rejected round that lists 2 directions', turnedDown(o => { o.pop(); }), /rejected round 1: list all 3 directions/],
    ['no page plan', files => { files['page-plan.md'] = null; }, /page-plan\.md is missing/],
    ['a chosen screen with no inventory', edit('page-plan.md', '## Chat\n', '## The chat page\n'), /page-plan\.md, Chat: no inventory/],
    ['an item with no verdict', edit('page-plan.md', '| Answer | every visit | no | Keep |', '| Answer | every visit | no | |'), /Chat, "Answer": no verdict/],
    ['a verdict that is not one of the 5', edit('page-plan.md', '| Answer | every visit | no | Keep |', '| Answer | every visit | no | Maybe later |'), /"Maybe later" is not a verdict/],
    ['a Hide with no trigger', edit('page-plan.md', '| Hide | "Filters" button |', '| Hide | ... |'), /"Filters": Hide, and no trigger/],
    ['a Move with no place', edit('page-plan.md', '| Move | Settings |', '| Move | somewhere else |'), /"Theme switch": Move, and no place/],
    ['a Shorten with no short form', edit('page-plan.md', '| Shorten | "3 open chats" |', '| Shorten | |'), /"4 totals": Shorten, and no short form/],
    ['a Shorten that does not say what is lost', edit('page-plan.md', '. Lost: the other 3 totals, the list below shows them', ''), /"4 totals": Shorten, and no word on what is lost/],
    ['an item the owner keeps, with another verdict', decisions(d => { d.layouts[0].keep = ['Filters']; }), /Home, "Filters": Hide, and the owner wants to keep it/],
    ['an item the owner keeps that is not in the plan', decisions(d => { d.layouts[0].keep = ['Calendar']; }), /keep "Calendar", and page-plan\.md has no item/],
    ['a Remove with no reason', edit('page-plan.md', 'It says what item 1 says', ''), /"Second New button": Remove, and no reason/],
    ['fewer items than the audit counted actions', edit('audit/pain-map.md', '| Library | Find | Open | 2 |', '| Library | Find | Open | 9 |'), /Library: 2 item\(s\), and the audit counted 9 actions/],
    ['something missing with no ID', edit('page-plan.md', '| The last chat | O01 |', '| The last chat | people want it |'), /Missing, "The last chat.*": no pain or finding/],
    ['something missing with an ID nobody has', edit('page-plan.md', '| The last chat | O01 |', '| The last chat | O44 |'), /Missing, "The last chat.*": O44 is not in pain-points\.md/],
    ['no repeat check', edit('page-plan.md', '## Repeat check\n\nNone found\n', ''), /"## Repeat check" is missing/],
    ['1 app from another category', edit('page-plan.md', '| Pipeline | Other category: sales |', '| Pipeline | Same category |'), /1 app\(s\) from another category/],
    ['an inspiration source with no link', edit('page-plan.md', 'https://example.net/pipeline/tour', 'seen once'), /"Pipeline": no link/],
    ['a screen with 1 layout', files => { files['layouts/chat-2.html'] = null; }, /Chat: it needs 2 layouts\. Missing: layouts\/chat-2\.html/],
    ['2 layouts that are the same', files => { files['layouts/chat-2.html'] = files['layouts/chat-1.html'].replace('<title>Chat', '<title>Chat, layout 2'); }, /chat-1\.html and layouts\/chat-2\.html are the same/],
    ['a layout with a blue button', edit('layouts/home-1.html', '</style>', 'button { background: #1f6feb; }</style>'), /layouts\/home-1\.html: it uses color \(#1f6feb\)/],
    ['a layout with a style file of its own', edit('layouts/home-1.html', '<style>', '<link rel="stylesheet" href="home.css"><style>'), /layouts\/home-1\.html: it loads 1 style or script file/],
    ['no layout chosen for a screen', decisions(d => { d.layouts.pop(); }), /no layout chosen for Library/],
    ['a layout that is neither 1 nor 2', decisions(d => { d.layouts[0].choice = 'the nice one'; }), /"the nice one" for Home names neither 1 nor 2/],
    ['a layout without the owner\'s words', decisions(d => { d.layouts[0].owner_words = ''; }), /layout for Home: put the owner's own words/],
    ['a mockup with no Layout line', edit('mockups/notes.md', 'Layout: 1\n\n', ''), /Home: no "Layout:" line/],
    ['a moved item that landed nowhere', edit('mockups/notes.md', '| Theme switch | Home | Settings |\n', ''), /"Theme switch" moved off Home, and it landed nowhere/],
    ['a moved item that its own screen only talks about', files => { edit('mockups/notes.md', '| Theme switch | Home | Settings |\n', '')(files); edit('mockups/notes.md', 'Change: One clear way to start here.', 'Change: The theme switch is gone from here.')(files); }, /"Theme switch" moved off Home, and it landed nowhere/],
    ['a moved item with no place in the list', edit('mockups/notes.md', '| Theme switch | Home | Settings |', '| Theme switch | Home | |'), /Moved off these screens, "Theme switch": say where it goes/],
    ['2 directions', edit('directions.md', '## C: Sorting wall', '## Sorting wall'), /2 direction\(s\), and it needs 3/],
    ['a direction with no style tile', files => { files['directions/b.html'] = null; }, /B \(Warm paper\): no style tile/],
    ['2 directions with one style tile', edit('directions.md', 'directions/b.html', 'directions/a.html'), /A and B show the same style tile/],
    ['a consistent system, and no "Your system, done right"', edit('audit/pain-map.md', '4 card styles, 3 button styles, 14 spacing values (6 off-system)', right), /one direction must be "Your system, done right", because the audit/],
    ['the owner keeps their system, and no "Your system, done right"', () => {}, /because the owner wants/, { keep_system: true }],
    ['"Your system, done right" that is the bold one', edit('directions.md', '## B: Warm paper', '## B: Your system, done right'), /"Your system, done right" is the Calm direction/],
    ['no wild card', edit('directions.md', 'Wild card', 'Calm'), /Not there once: Calm, Wild card/],
    ['a direction with no signature', edit('directions.md', 'pigeonholes that fill up with chats', ''), /C \(Sorting wall\): no signature/],
    ['a direction with no swap test', edit('directions.md', 'No, a rival has no post room to show', ''), /A \(Calm studio\): no swap test/],
    ['a table with 7 dials', edit('directions.md', '| Voice | Short labels | as now | as now | Codes |\n', ''), /voice is missing/],
    ['a bold direction that differs in 4 dials', files => { for (const x of ['| as now | Large rows |', '| as now | Slab serif |', '| as now | Square |']) edit('directions.md', x, '| as now | as now |')(files); }, /Bold differs from today in 4 of 8 dials/],
    ['a tile with no phone picture', files => { files['directions/b-390.png'] = null; }, /the style tile has no phone picture, directions\/b-390\.png/],
    ['a tile with no answer to the screenshot test', edit('directions.md', 'No, it is tidy and quiet', ''), /A \(Calm studio\): no answer to the screenshot test/],
    ['a bold tile nobody would send on', edit('directions.md', 'Yes, the stamps look like real post', 'No, the stamps look a bit dull'), /the bold tile has a "no"/],
    ['a tile that shows a reference', files => { files['directions/b.html'] = '<img src="../references/r02.png" alt="">'; }, /directions\/b\.html: it shows references\/r02\.png, which/],
    ['a tile with an image from another host', files => { files['directions/b.html'] = '<div style="background: url(//pictures.example/a.jpg)"></div>'; }, /directions\/b\.html: it loads an image from another host/],
    ['no image plan', files => { files['design-system.md'] = files['design-system.md'].replace(/## Images[\s\S]*?(?=## Motion)/, ''); noImages(files); }, /no image plan/],
    ['no images, and no reason', files => { files['design-system.md'] = files['design-system.md'].replace(/## Images[\s\S]*?(?=## Motion)/, '## Images\n\nImages: none\n\n'); noImages(files); }, /say why there are none/],
    ['an image with no job', edit('design-system.md', 'Says the chat is done', ''), /Images, stamp\.webp: nothing under job/],
    ['images with no style line', edit('design-system.md', 'Style line: ', ''), /no style line/],
    ['a layout that shows a find of the owner', files => { files['inspiration/lamp.png'] = 'lamp'; edit('look-hunt.md', '| none | |', '| lamp.png | the light |')(files); files['directions.md'] += 'It learns from lamp.png.\n'; edit('layouts/home-1.html', '<div class="box">', '<img src="../inspiration/lamp.png" alt=""><div class="box">')(files); }, /layouts\/home-1\.html: it shows inspiration\/lamp\.png/],
    ['a mockup that shows a reference under another name', files => { files['images/stamp.webp'] = files['references/r04.png']; }, /mockups\/home\.html: it shows references\/r04\.png \(as stamp\.webp\)/],
    ['a mockup with a reference inside the file', edit('mockups/home.html', '../images/stamp.webp', `data:image/png;base64,${Buffer.from('kept picture 4').toString('base64')}`), /mockups\/home\.html: it shows references\/r04\.png/],
    ['a mockup with an image from another host', edit('mockups/home.html', '../images/stamp.webp', 'https://pictures.example/stamp.webp'), /mockups\/home\.html: it loads an image from another host/],
    ['an image that is not in the plan', edit('design-system.md', '| stamp.webp |', '| other.webp |'), /stamp\.webp is not in the image plan/],
    ['an image that is not in the list', edit('images/list.md', '| stamp.webp |', '| other.webp |'), /stamp\.webp is not in images\/list\.md/],
    ['a placeholder that is not in the list', edit('images/list.md', '| empty-tray.webp | Placeholder, waits for the owner | none | 2026-12-20 |\n', ''), /chat\.html: empty-tray\.webp is not in images\/list\.md/],
    ['an image that is not there', files => { files['images/stamp.webp'] = null; }, /home\.html: stamp\.webp is not there/],
    ['an image of 201 KB', files => { files['images/stamp.webp'] = 'x'.repeat(201 * 1024); }, /stamp\.webp is 201 KB, and the limit is 200/],
    ['a screen with 4 images of 160 KB', files => { const more = ['a', 'b', 'c', 'd'].map(n => `${n}.webp`); more.forEach((n, i) => { files[`images/${n}`] = String(i).repeat(160 * 1024); }); edit('mockups/home.html', '<img', `${more.map(n => `<img src="../images/${n}" alt="">`).join('')}<img`)(files); edit('design-system.md', '| stamp.webp |', `${more.map(n => `| ${n} | job | here | big | small | below | text |\n`).join('')}| stamp.webp |`)(files); edit('images/list.md', '| stamp.webp |', `${more.map(n => `| ${n} | Drawn in code | none | 2026-12-20 |\n`).join('')}| stamp.webp |`)(files); }, /weigh 640 KB together, and the limit for one screen is 600/],
    ['an image with no alt', edit('mockups/home.html', ' alt="Done"', ''), /no alt attribute on stamp\.webp/],
    ['a picture inside the file that is in no list', edit('mockups/home.html', '../images/stamp.webp', 'data:image/webp;base64,eHl6'), /it holds a picture that is not in images\//],
    ['an image with no word on how it was made', edit('images/list.md', 'Made with a tool | Paintbox', ' | Paintbox'), /images\/list\.md, stamp\.webp: say how it was made/],
    ['a paid tool with no yes', decisions(d => { d.images = []; }), /1 image\(s\) made with Paintbox, and decisions\.json has the owner's yes for 0/],
    ['a yes that names no cost', decisions(d => { d.images[0].cost = ''; }), /the owner's yes for 0/],
    ['no motion list in the design system', edit('design-system.md', '| Press | every button | --motion-fast, --ease-spring |\n', ''), /list each motion with where/],
    ['a screen with no desktop mockup', files => { files['mockups/shots/chat-1280.png'] = null; }, /Chat: no desktop mockup/],
    ['a screen with no phone mockup', files => { files['mockups/shots/chat-390.png'] = null; }, /Chat: no phone mockup/],
    ['a linear transition', css('a { transition: opacity var(--motion-base) linear; }'), /home\.html, motion .*the curve "linear"/],
    ['a 900ms duration', css('a { transition: opacity 900ms var(--ease); }'), /home\.html, motion .*900ms is over 700ms/],
    ['a duration that is no token', css('a { transition: opacity 200ms var(--ease); }'), /200ms is not a duration/],
    ['a transition with no curve', css('a { transition: opacity 150ms; }'), /no curve is named/],
    ['motion with no reduced motion', edit('mockups/home.html', '@media (prefers-reduced-motion: reduce) { * { transition: none; animation: none; } }', ''), /prefers-reduced-motion/],
    ['a mockup with a style file of its own', edit('mockups/home.html', '<style id="tokens">', '<link rel="stylesheet" href="home.css"><style id="tokens">'), /it loads 1 style or script file/],
    ['a pain that is neither fixed nor later', edit('mockups/notes.md', '| P02 | Fixed | The heading wraps now |', '| none | | |'), /P02 .* is neither Fixed nor Later/],
    ['a pain that waits with no reason', edit('mockups/notes.md', 'Sending needs the new API first', ''), /P01 is Later, say why/],
    ['a mockup with no Motion note', edit('mockups/notes.md', '| The button gives a little | Press | --motion-fast, --ease-spring |\n', ''), /Home: no Motion note/],
    ['a lead that is neither fixed nor explained', selfCheck({ leads: [{ id: 'V01', kind: 'overflow', screens: ['Home'], explained: null }] }), /V01 \(overflow, Home\)/],
    ['a pain called fixed that is still measured', selfCheck({ pains: [{ id: 'P02', screen: 'Home', verdict: 'Still measured' }] }), /P02 on Home is called Fixed/],
    ['a self-check from before the last change', selfCheck({ made_from: { home: 'old' } }), /older than the mockups/],
    ['no full check after the last change', selfCheck({ full_from: { home: 'old' } }), /Run shoot-mockups\.mjs with --all once/],
    ['more slop than before', selfCheck({ slop: { before: 2, after: 3 } }), /went up, from 2 to 3/],
    ['a missing before and after pair', files => { files['before-after/home-390.png'] = null; }, /before-after\/home-390\.png/],
    ['no direction chosen', decisions(d => { d.direction.choice = ''; }), /no direction chosen/],
    ['a direction that was not offered', decisions(d => { d.direction.choice = 'Neon'; }), /"Neon" is none of A/],
    ['a direction without the owner\'s words', decisions(d => { d.direction.owner_words = ''; }), /direction: put the owner's own words/],
    ['no choice for a theme', decisions(d => { d.themes.pop(); }), /no choice for the theme "Finding old work"/],
    ['a choice that is neither of the two', decisions(d => { d.themes[0].choice = 'maybe'; }), /no choice for the theme "Starting a new chat"/],
    ['a reference in a mockup of a folder from before 0.14', files => { before014(files); files['references/shot.png'] = 'their page'; edit('mockups/chat.html', '</body>', '<img src="../references/shot.png"></body>')(files); }, /mockups\/chat\.html: it shows references\/shot\.png/, { made_by: undefined }],
    ['a placeholder left in a file', edit('ux-plan.md', '# UX plan: Demo', '# UX plan: <app name>'), /placeholders/],
  ];
  const system = '\nMotion system: kept from the app: its one curve is calm and the owner likes it\n\n| Token | Value | For |\n|---|---|---|\n| `--ease` | `cubic-bezier(.2,0,0,1)` | everything |\n| `--motion-fast` | `180ms` | everything |\n';
  const keepOwn = files => { files['design-system.md'] += system; for (const f of ['home', 'chat', 'library']) files[`mockups/${f}.html`] = '<style>a { transition: opacity 180ms cubic-bezier(.2, 0, 0, 1); } @media (prefers-reduced-motion: reduce) { a { transition: none; } }</style>'; };
  const passes = [
    ['a complete improve folder', () => {}],
    ['"Your system, done right" on a consistent system', files => { edit('audit/pain-map.md', '4 card styles, 3 button styles, 14 spacing values (6 off-system)', right)(files); edit('directions.md', '## A: Calm studio', '## A: Your system, done right')(files); }],
    ['a dense work app with "Images: none, because ..."', files => { files['design-system.md'] = files['design-system.md'].replace(/## Images[\s\S]*?(?=## Motion)/, '## Images\n\nImages: none, because people scan 200 rows a day here\n\n'); noImages(files); files['images/list.md'] = null; files['images/stamp.webp'] = null; decisions(d => { d.images = []; })(files); }],
    ['a round turned down, then 3 new directions', turnedDown()],
    ['a new direction with the type of a rejected one', turnedDown(o => { o[1].type = 'slab serif headings, sans body'; })],
    ['a round turned down for its organization, with the same looks', files => { turnedDown(o => { Object.assign(o[1], { signature: 'a rubber stamp marks each finished chat', type: 'slab serif headings, sans body', color: 'kraft brown, cream, stamp red' }); })(files); decisions(d => { d.rejected[0].off = "the way it's organized"; })(files); edit('look-hunt.md', '## Kept, round 2', '## Other pages')(files); }],
    ['finds of the owner that a direction learns from', files => { files['inspiration/lamp.png'] = 'lamp'; files['inspiration/.DS_Store'] = 'x'; files['inspiration/links.md'] = 'https://example.net/lamp/?a=1&b=2'; edit('look-hunt.md', '| none | |', '| lamp.png | the light |\n| https://example.net/lamp/?a=1&b=2 | the calm |')(files); files['directions.md'] += 'It learns from lamp.png.\n'; }],
    ['2 of 8 with no picture, and the reason', files => { for (const n of [1, 2]) edit('look-hunt.md', `references/r0${n}.png`, 'none: the site allows no picture')(files); }],
    ['a folder from before 0.14 that is past Step 3', before014, 7, { made_by: undefined }],
    ['the app\'s own motion, kept with its tokens', keepOwn],
    ['a page plan where every item is Keep', files => { files['page-plan.md'] = files['page-plan.md'].replace(/\| (Shorten|Hide|Move|Remove) \|[^|]*\|[^|]*\|/g, '| Keep | | |'); }],
    ['fewer items than actions, with a line that says which ones are grouped', files => { edit('audit/pain-map.md', '| Library | Find | Open | 2 |', '| Library | Find | Open | 9 |')(files); edit('page-plan.md', '| 2 | Open | every visit | no | Keep |  |  |\n', '| 2 | Open | every visit | no | Keep |  |  |\n\nGrouped: Open, Pin and Share stand in row 2\n')(files); }],
    ['an explained lead', selfCheck({ leads: [{ id: 'V01', kind: 'overflow', screens: ['Home'], explained: 'the row scrolls on purpose' }] })],
    ...[1, 2, HUNT, LAYOUT, 3, 4, 5, 6].map(s => [`--step ${s === HUNT ? 'hunt' : s === LAYOUT ? 'layout' : s} with nothing of the later steps`, files => { const later = { 1: ['ux-plan.md'], 2: ['look-hunt.md', 'references/board.html'], [HUNT]: ['page-plan.md', ...['home', 'chat', 'library'].flatMap(x => [`layouts/${x}-1.html`, `layouts/${x}-2.html`])], [LAYOUT]: ['directions.md', 'decisions.json'], 3: ['design-system.md', 'tokens.css', 'images/list.md', 'images/stamp.webp'], 4: ['mockups/notes.md', 'mockups/home.html', 'mockups/shots/home-1280.png'], 5: ['self-check.md', 'self-check.json', 'before-after/home-1280.png'], 6: [] }; for (const i of [1, 2, HUNT, LAYOUT, 3, 4, 5, 6].filter(x => x >= s)) for (const f of later[i]) files[f] = null; if (files['decisions.json']) decisions(d => { d.themes = []; if (s === 3) d.direction = {}; })(files); }, s]),
  ];
  const wrong = [];
  for (const [name, change, expected, more] of fails) {
    const e = tryIt(change, 7, more);
    if (e.length !== 1 || !expected.test(e[0])) wrong.push(`${name}: ${e.length ? e.join(' | ') : 'it passed'}`);
  }
  console.log(wrong.length ? `FAIL  one problem each:\n  ${wrong.join('\n  ')}` : `PASS  one failing case per rule: ${fails.length} cases, each caught by its own message`);
  const bad = passes.map(([name, change, step, more]) => [name, tryIt(change, step, more)]).filter(([, e]) => e.length);
  console.log(bad.length ? `FAIL  these should pass:\n  ${bad.map(([name, e]) => `${name}: ${e.join(' | ')}`).join('\n  ')}` : `PASS  a complete improve folder passes, and so do ${passes.length - 1} others`);
  rmSync(base, { recursive: true, force: true });
  process.exit(wrong.length || bad.length ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2), at = args.indexOf('--step');
  if (args[0] === '--self-test') selfTest();
  const step = at < 0 ? 7 : /^(layout|2c)$/i.test(args[at + 1] || '') ? LAYOUT : /^hunt$/i.test(args[at + 1] || '') ? HUNT : Number(args[at + 1]), folder = args.find((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1));
  if (!folder || !isDir(folder) || !([HUNT, LAYOUT].includes(step) || (Number.isInteger(step) && step >= 1 && step <= 7))) { console.error('usage: node <skill>/scripts/check-improve.mjs <improve folder> [--step 1 to 7, hunt or layout] | --self-test'); process.exit(2); }
  const { dir, info } = readImprove(folder, 'check-improve');
  const errors = check(dir, info, step);
  if (!errors.length) {
    console.log(`PASS: ${step === 7 ? 'the improve folder meets the gate.' : `steps 1 to ${step === HUNT ? '2 and the look hunt' : step === LAYOUT ? '2c' : step} meet the gate.`}`);
    if (isEarlier(dir, info)) console.log('This folder is from before 0.14, so the look hunt, the 3 roles and the image plan are not asked for. To add them, make a new improve folder with setup.mjs.');
    if (step >= LAYOUT) for (const [name, { counts: c }] of readPagePlan(dir, info.screens).screens) console.log(`${name}: ${c.all} items to ${c.stay}. ${c.hidden} hidden, ${c.moved} moved, ${c.removed} removed.`);
    process.exit(0);
  }
  console.log(`FAIL: ${errors.length} problem(s). Fix them and run this again.\n`);
  errors.forEach(e => console.log(`- ${e}`));
  process.exit(1);
}

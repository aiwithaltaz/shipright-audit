#!/usr/bin/env node
// Check an improve folder against the gate. Every failure names the file, the row and what to fix.
// Usage: node <skill>/scripts/check-improve.mjs <improve folder> [--step N]
//        node <skill>/scripts/check-improve.mjs --self-test
// --step N checks the work up to and with step N only, so the gate can run after each step:
//   1 pain-points.md    every audit pain is in it, 3 outside sources or more, no quote without its link
//   2 ux-plan.md        a Now and a New map, every change names a pain or a research finding, the jobs' steps
//   3 directions.md     3 directions, each with its own style tile, and "Your system, done right" when the
//                       audit found a consistent system (or the owner wants to keep theirs)
//   4 design-system.md  the owner's direction stands in decisions.json, tokens.css, where each motion is used
//   5 mockups/          3 screens on desktop and phone, only the motion system's curves and durations, and
//                       every pain on a screen is Fixed or Later with a reason in mockups/notes.md
//   6 self-check        every lead fixed or explained, no pain called fixed that is still measured, 6 pairs
//   7 decisions.json    a choice for every theme: "fix in code" or "mockup first"
// Without --step it checks all 7. The curves and durations come from references/motion-system.md, or from
// the Motion table in design-system.md when that says "Motion system: kept from the app: <why>".
// Exit 0 pass, 1 fail (fix and run again), 2 usage. No dependencies.
import { readAudit, readNotes, readMd, readJson, readText, isFile, isDir, loose, slugOf, stampOf, consistentSystem, readImprove, WIDTHS } from './read-audit.mjs';
import { checkMotion, motionTokens } from './motion.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const LINK = /https?:\/\/[^\s|)>\]"]+/g;
const QUOTE = /["“]([^"“”]+)["”]/g;
const ID = /\b[POM]\d{2,}\b/g;
const words = t => String(t || '').trim().split(/\s+/).filter(Boolean).length;
const CHOICES = ['fix in code', 'mockup first'];
const systemTokens = () => motionTokens(readText(join(dirname(fileURLToPath(import.meta.url)), '..', 'references', 'motion-system.md')));

// Every problem in the folder up to a step, in plain words.
export function check(dir, info, step = 7) {
  const errors = [];
  const audit = readAudit(info.audit);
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
  if (step < 3) return errors;

  // ---- 3. directions.md ----
  const di = file('directions.md', 'Step 3 writes it.'), diMd = readMd(di);
  const directions = Object.keys(diMd.sections).map(k => ({ key: k, m: k.match(/^(?:direction\s+)?([A-C])\s*[:.]\s*(.+)$/i) })).filter(d => d.m).map(d => ({ letter: d.m[1].toUpperCase(), name: d.m[2].trim(), text: diMd.sections[d.key].join('\n') }));
  if (di.trim()) {
    if (new Set(directions.map(d => d.letter)).size !== 3 || directions.length !== 3) errors.push(`directions.md: ${directions.length} direction(s), and it needs 3: "## A: <name>", "## B: <name>" and "## C: <name>".`);
    const used = new Map();
    for (const d of directions) {
      const tile = (d.text.match(/directions\/[\w.-]+\.(?:html?|png|jpe?g|webp)\b/gi) || []).find(t => isFile(join(dir, t)));
      if (!tile) { errors.push(`directions.md, ${d.letter} (${d.name}): no style tile. Name its file (directions/${d.letter.toLowerCase()}.html), and the file must exist.`); continue; }
      const key = tile.replace(/\.\w+$/, '');
      if (used.has(key)) errors.push(`directions.md: ${used.get(key)} and ${d.letter} show the same style tile (${tile}). Each direction needs its own.`);
      used.set(key, d.letter);
    }
    const system = consistentSystem(audit.design_system);
    if ((system.consistent || info.keep_system) && !directions.some(d => /your system,? done right/i.test(d.name))) errors.push(`directions.md: one direction must be "Your system, done right", because ${info.keep_system ? 'the owner wants to keep their system' : `the audit found a consistent one (${system.why})`}.`);
  }
  if (step < 4) return errors;

  // ---- The owner's direction ----
  const decided = readJson(join(dir, 'decisions.json'));
  const said = d => words(String(d?.owner_words || '').replace(/<[^>]*>/g, '')) > 0;
  if (!decided) errors.push('decisions.json is missing, or it is not valid JSON. Write the owner\'s answers in it.');
  else {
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
  if (step < 5) return errors;

  // ---- 5. The mockups ----
  const screens = info.screens || [];
  if (screens.length !== 3) errors.push(`improve.json: ${screens.length} screen(s) chosen, and this version makes 3. Run pick-screens.mjs with --choose.`);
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
    }
    const note = notes.get(s.name);
    if (!note.found) { errors.push(`mockups/notes.md: no section "## ${s.name}".`); }
    else {
      if (words(note.change) < 3) errors.push(`mockups/notes.md, ${s.name}: write the change in one line, "Change: ...". It stands above the before and after pair.`);
      if (!note.motion.length) errors.push(`mockups/notes.md, ${s.name}: no Motion note. Say what moves, on which trigger, with which token.`);
    }
    for (const p of audit.pains.filter(x => x.screens.includes(s.name))) {
      const n = note.pains.get(p.id);
      if (!n || !n.status) errors.push(`mockups/notes.md, ${s.name}: ${p.id} (${p.summary.slice(0, 60)}) is neither Fixed nor Later.`);
      else if (words(n.text) < 3) errors.push(`mockups/notes.md, ${s.name}: ${p.id} is ${n.status}, say ${n.status === 'Fixed' ? 'how' : 'why it waits'}.`);
    }
  }
  if (step < 6) return errors;

  // ---- 6. The self-check and the pairs ----
  const self = readJson(join(dir, 'self-check.json'));
  if (!self || !isFile(join(dir, 'self-check.md'))) errors.push('self-check.md is missing. Run shoot-mockups.mjs.');
  else {
    if (self.made_from !== stampOf(dir, screens)) errors.push('self-check.md is older than the mockups. Run shoot-mockups.mjs again.');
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
  const mock = (title, extra = '') => `<!doctype html><html lang="en"><head><title>${title}</title><style id="tokens"></style><style>button { transition: transform var(--motion-fast) var(--ease-spring); } li { animation: rise var(--motion-base) var(--ease) both; }${extra} @media (prefers-reduced-motion: reduce) { * { transition: none; animation: none; } }</style></head><body><h1>${title}</h1></body></html>`;
  const notes = (name, pain) => `## ${name}\n\nChange: One clear way to start here.\n\n| Pain | Status | How it is fixed, or why it waits |\n|---|---|---|\n${pain}\n\n### Motion\n\n| What moves | Trigger | Token |\n|---|---|---|\n| The button gives a little | Press | --motion-fast, --ease-spring |\n`;
  return {
    'audit/pain-map.md': `# Pain map: Demo\n\n## Screens\n\n| Screen | Job | Screenshots |\n|---|---|---|\n| Home | Start | screens/s01-desktop.png |\n| Chat | Ask | screens/s02-desktop.png |\n| Library | Find | screens/s03-desktop.png |\n| Help | Get unstuck | screens/s04-desktop.png |\n\n## Pains\n\n| ID | What happens | Where | Severity |\n|---|---|---|---|\n| P01 | No way to send | Chat, screens/s02-desktop.png | 4 |\n| P02 | The heading is cut | Home, screens/s01-desktop.png | 3 |\n| P03 | Help finds nothing | Help, screens/s04-desktop.png | 2 |\n\n## Design system\n\n4 card styles, 3 button styles, 14 spacing values (6 off-system)\n`,
    'pain-points.md': `# Pain points: Demo\n\n## From the audit\n\n| ID | Pain | Severity | Screens |\n|---|---|---|---|\n| P01 | No way to send | Blocker | Chat |\n| P02 | The heading is cut | Major | Home |\n| P03 | Help finds nothing | Minor | Help |\n\n## From outside\n\n| ID | App | What users say | Source | Places | Checked |\n|---|---|---|---|---|---|\n| O01 | Leader A | "I can never find my old chats again" | https://example.com/a/reviews | 4 | Verified |\n| O02 | Leader B | Users like one button to start | https://example.com/b/thread | 2 | Verified |\n| O03 | Leader C | Search is slow with many chats | https://example.org/c/forum | 1 | Not verified |\n\n## Missing\n\n| ID | Feature | Apps that have it | Screens |\n|---|---|---|---|\n| M01 | Pin a chat | Leader A, https://example.com/a/help/pin | Library |\n\n## Themes\n\n| Theme | Pains | Screens | In short |\n|---|---|---|---|\n| Starting a new chat | P01, P02, O02 | Home, Chat | Nothing says how to begin |\n| Finding old work | O01, O03, M01 | Library | One long list |\n`,
    'ux-plan.md': `# UX plan: Demo\n\n## Now\n\n\`\`\`mermaid\nflowchart LR\n  Home --> Chat\n\`\`\`\n\n## New\n\n\`\`\`mermaid\nflowchart LR\n  Home --> Chat --> Library\n\`\`\`\n\n## Changes\n\n| Change | Why | Screens |\n|---|---|---|\n| One New button | P01, O02 | Home, Chat |\n| Search on top of the list | O01 | Library |\n\n## Core jobs\n\n| Job | Steps now | Steps new |\n|---|---|---|\n| Start a chat | 6 | 3 |\n`,
    'directions.md': `# Directions: Demo\n\n## What looks weak now\n\nFour card styles.\n\n## A: Calm studio\n\nQuiet greys. Style tile: directions/a.html\n\n## B: Warm paper\n\nCream and ink. Style tile: directions/b.html\n\n## C: Sharp console\n\nDense and dark. Style tile: directions/c.html\n`,
    'directions/a.html': 'a', 'directions/b.html': 'b', 'directions/c.html': 'c',
    'design-system.md': `# Design system: Demo\n\n## Motion\n\n| Motion | Where it is used | Tokens |\n|---|---|---|\n| Press | every button | --motion-fast, --ease-spring |\n`,
    'tokens.css': ':root { --ease: cubic-bezier(.32,.72,0,1); --ease-spring: cubic-bezier(.34,1.56,.64,1); --motion-fast: 150ms; --motion-base: 220ms; --motion-slow: 320ms; --motion-loop: 1400ms; }\n',
    'mockups/home.html': mock('Home'), 'mockups/chat.html': mock('Chat'), 'mockups/library.html': mock('Library', ' .bone { animation: shimmer var(--motion-loop) linear infinite; }'),
    'mockups/notes.md': `# Mockup notes\n\n${notes('Home', '| P02 | Fixed | The heading wraps now |')}\n${notes('Chat', '| P01 | Later | Sending needs the new API first |')}\n${notes('Library', '| none | | |')}`,
    ...Object.fromEntries(['home', 'chat', 'library'].flatMap(s => WIDTHS.flatMap(w => [[`mockups/shots/${s}-${w}.png`, 'png'], [`before-after/${s}-${w}.png`, 'png']]))),
    'self-check.md': '# Self-check\n',
    'self-check.json': '{"leads":[],"pains":[],"slop":{"before":4,"after":1}}',
    'decisions.json': JSON.stringify({ direction: { choice: "A's colors with B's type", owner_words: 'A, but with the type of B' }, themes: [{ theme: 'Starting a new chat', choice: 'fix in code', owner_words: 'build it' }, { theme: 'Finding old work', choice: 'mockup first', owner_words: 'show me more' }] }),
  };
}

function selfTest() {
  const base = mkdtempSync(join(tmpdir(), 'gate-improve-'));
  let n = 0;
  const tryIt = (change = () => {}, step = 7, more = {}) => {
    const dir = join(base, String(++n)), files = sample();
    change(files);
    for (const [f, text] of Object.entries(files)) { if (text === null) continue; mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
    const info = { site: 'demo', audit: join(dir, 'audit'), screens: ['Home', 'Chat', 'Library'].map(name => ({ name, slug: slugOf(name) })), ...more };
    // The stamp is made after a change, unless the case is about an old one.
    if (files['self-check.json'] && !files['self-check.json'].includes('made_from')) writeFileSync(join(dir, 'self-check.json'), JSON.stringify({ ...JSON.parse(files['self-check.json']), made_from: stampOf(dir, info.screens) }));
    return check(dir, info, step);
  };
  const edit = (f, from, to) => files => { if (!files[f].includes(from)) throw new Error(`self-test: "${from}" is not in ${f}`); files[f] = files[f].replace(from, to); };
  const decisions = fn => files => { const d = JSON.parse(files['decisions.json']); fn(d); files['decisions.json'] = JSON.stringify(d); };
  const selfCheck = more => files => { files['self-check.json'] = JSON.stringify({ ...JSON.parse(files['self-check.json']), ...more }); };
  const css = rule => edit('mockups/home.html', 'li {', `${rule} li {`);
  const right = '1 card style, 2 button styles, 8 spacing values (1 off-system)';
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
    ['2 directions', edit('directions.md', '## C: Sharp console', '## Sharp console'), /2 direction\(s\), and it needs 3/],
    ['a direction with no style tile', files => { files['directions/b.html'] = null; }, /B \(Warm paper\): no style tile/],
    ['2 directions with one style tile', edit('directions.md', 'directions/b.html', 'directions/a.html'), /A and B show the same style tile/],
    ['a consistent system, and no "Your system, done right"', edit('audit/pain-map.md', '4 card styles, 3 button styles, 14 spacing values (6 off-system)', right), /one direction must be "Your system, done right", because the audit/],
    ['the owner keeps their system, and no "Your system, done right"', () => {}, /because the owner wants/, { keep_system: true }],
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
    ['a self-check from before the last change', selfCheck({ made_from: 'old' }), /older than the mockups/],
    ['more slop than before', selfCheck({ slop: { before: 2, after: 3 } }), /went up, from 2 to 3/],
    ['a missing before and after pair', files => { files['before-after/home-390.png'] = null; }, /before-after\/home-390\.png/],
    ['no direction chosen', decisions(d => { d.direction.choice = ''; }), /no direction chosen/],
    ['a direction that was not offered', decisions(d => { d.direction.choice = 'Neon'; }), /"Neon" is none of A/],
    ['a direction without the owner\'s words', decisions(d => { d.direction.owner_words = ''; }), /direction: put the owner's own words/],
    ['no choice for a theme', decisions(d => { d.themes.pop(); }), /no choice for the theme "Finding old work"/],
    ['a choice that is neither of the two', decisions(d => { d.themes[0].choice = 'maybe'; }), /no choice for the theme "Starting a new chat"/],
    ['a placeholder left in a file', edit('ux-plan.md', '# UX plan: Demo', '# UX plan: <app name>'), /placeholders/],
  ];
  const system = '\nMotion system: kept from the app: its one curve is calm and the owner likes it\n\n| Token | Value | For |\n|---|---|---|\n| `--ease` | `cubic-bezier(.2,0,0,1)` | everything |\n| `--motion-fast` | `180ms` | everything |\n';
  const keepOwn = files => { files['design-system.md'] += system; for (const f of ['home', 'chat', 'library']) files[`mockups/${f}.html`] = '<style>a { transition: opacity 180ms cubic-bezier(.2, 0, 0, 1); } @media (prefers-reduced-motion: reduce) { a { transition: none; } }</style>'; };
  const passes = [
    ['a complete improve folder', () => {}],
    ['"Your system, done right" on a consistent system', files => { edit('audit/pain-map.md', '4 card styles, 3 button styles, 14 spacing values (6 off-system)', right)(files); edit('directions.md', '## B: Warm paper', '## B: Your system, done right')(files); }],
    ['the app\'s own motion, kept with its tokens', keepOwn],
    ['an explained lead', selfCheck({ leads: [{ id: 'V01', kind: 'overflow', screens: ['Home'], explained: 'the row scrolls on purpose' }] })],
    ...[1, 2, 3, 4, 5, 6].map(s => [`--step ${s} with nothing of the later steps`, files => { const later = { 1: ['ux-plan.md'], 2: ['directions.md'], 3: ['design-system.md', 'tokens.css', 'decisions.json'], 4: ['mockups/notes.md', 'mockups/home.html', 'mockups/shots/home-1280.png'], 5: ['self-check.md', 'self-check.json', 'before-after/home-1280.png'], 6: [] }; for (let i = s; i <= 6; i++) for (const f of later[i]) files[f] = null; decisions(d => { d.themes = []; })(files['decisions.json'] ? files : sample()); }, s]),
  ];
  const wrong = [];
  for (const [name, change, expected, more] of fails) {
    const e = tryIt(change, 7, more);
    if (e.length !== 1 || !expected.test(e[0])) wrong.push(`${name}: ${e.length ? e.join(' | ') : 'it passed'}`);
  }
  console.log(wrong.length ? `FAIL  one problem each:\n  ${wrong.join('\n  ')}` : `PASS  one failing case per rule: ${fails.length} cases, each caught by its own message`);
  const bad = passes.map(([name, change, step]) => [name, tryIt(change, step)]).filter(([, e]) => e.length);
  console.log(bad.length ? `FAIL  these should pass:\n  ${bad.map(([name, e]) => `${name}: ${e.join(' | ')}`).join('\n  ')}` : `PASS  a complete improve folder passes, and so do ${passes.length - 1} others`);
  rmSync(base, { recursive: true, force: true });
  process.exit(wrong.length || bad.length ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2), at = args.indexOf('--step');
  if (args[0] === '--self-test') selfTest();
  const step = at < 0 ? 7 : Number(args[at + 1]), folder = args.find((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1));
  if (!folder || !isDir(folder) || !(step >= 1 && step <= 7)) { console.error('usage: node <skill>/scripts/check-improve.mjs <improve folder> [--step 1 to 7] | --self-test'); process.exit(2); }
  const { dir, info } = readImprove(folder, 'check-improve');
  const errors = check(dir, info, step);
  if (!errors.length) { console.log(`PASS: ${step === 7 ? 'the improve folder meets the gate.' : `steps 1 to ${step} meet the gate.`}`); process.exit(0); }
  console.log(`FAIL: ${errors.length} problem(s). Fix them and run this again.\n`);
  errors.forEach(e => console.log(`- ${e}`));
  process.exit(1);
}

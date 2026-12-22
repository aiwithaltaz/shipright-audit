#!/usr/bin/env node
// Before and after pairs: the audit's screenshot on the left, the mockup on the right, the change in one
// line above. The same maker as the audit's re-check (pair.mjs).
// Usage: node <skill>/scripts/pairs.mjs <improve folder>
// Reads improve.json (the 3 chosen screens and their screenshots in the audit), mockups/shots/ (made by
// shoot-mockups.mjs, or saved there by hand from Claude Design as <screen>-1280.png and <screen>-390.png)
// and the "Change:" line of each screen in mockups/notes.md.
// Writes before-after/<screen>-1280.png and <screen>-390.png, and the single shots in before-after/parts/.
// It opens no page of the app: only the screenshots. Exit 0 ran, 2 usage, a missing mockup screenshot or
// no Playwright.
import { openContext, viewportFor } from '../../shipright-audit/scripts/browser.mjs';
import { topOf, shootPair } from '../../shipright-audit/scripts/pair.mjs';
import { readImprove, readNotes, isFile, WIDTHS } from './read-audit.mjs';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const stop = msg => { console.error(`pairs: ${msg}`); process.exit(2); };
const folder = process.argv.slice(2).find(a => !a.startsWith('--'));
if (!folder) stop('usage: node <skill>/scripts/pairs.mjs <improve folder>');
const { dir, info } = readImprove(folder, 'pairs');
const screens = info.screens || [];
if (!screens.length) stop('improve.json names no screens yet. Run pick-screens.mjs with --choose first.');
const shotOf = (s, w) => join(dir, 'mockups', 'shots', `${s.slug}-${w}.png`);
const missing = screens.flatMap(s => WIDTHS.filter(w => !isFile(shotOf(s, w))).map(w => `mockups/shots/${s.slug}-${w}.png`));
if (missing.length) stop(`no mockup screenshot ${missing.join(', ')}. Run shoot-mockups.mjs first.`);
const notes = readNotes(dir, screens);

const out = join(dir, 'before-after'), parts = join(out, 'parts');
rmSync(out, { recursive: true, force: true });
mkdirSync(parts, { recursive: true });
const opened = await openContext({ name: 'pairs', url: 'about:blank', viewport: viewportFor(1280) });
const alone = [];
try {
  const tool = await opened.context.newPage();
  for (const s of screens) for (const w of WIDTHS) {
    const was = s.before && s.before[w] && isFile(join(info.audit, s.before[w])) ? join(info.audit, s.before[w]) : null;
    const before = was ? join(parts, `${s.slug}-${w}-before.png`) : null, after = join(parts, `${s.slug}-${w}-after.png`);
    if (was) await topOf(tool, was, before, w); else alone.push(`${s.name} at ${w}`);
    await topOf(tool, shotOf(s, w), after, w);
    await shootPair(tool, {
      title: [s.name, notes.get(s.name).change].filter(Boolean).join(' · '),
      rows: [{ width: w, before, beforeDate: info.audit_date || 'the audit', after, afterDate: 'mockup', none: `The audit has no screenshot of this screen at ${w} wide.` }],
    }, join(out, `${s.slug}-${w}.png`));
  }
} finally { await opened.close(); }
const plain = screens.filter(s => !notes.get(s.name).change).map(s => s.name);
if (plain.length) console.log(`pairs: ${plain.join(', ')} has no "Change:" line in mockups/notes.md, so the pair does not say what changed. Add it and run this again.`);
if (alone.length) console.log(`pairs: no screenshot in the audit for ${alone.join(', ')}, so that side is empty`);
console.log(`pairs: ${screens.length * WIDTHS.length} before and after images · ${out}`);

#!/usr/bin/env node
// Check a pain map against the shipright-audit gate. Every failure names the row and the field to fix.
// Usage: node <skill>/scripts/check-stage.mjs <pain-map.md>
// When the audit folder holds owner-rules.md, the pain map needs "## Owner decisions respected", and every
// owner quote in it (and in an "Owner rule:" lens) must stand word for word in owner-rules.md.
// "## Item lifecycles" (one row per item and state: ID, Item, State, Actions shown, Verdict) is needed when
// visual/visual.json saw an item type in 3 or more states ("item_states"), with a row for every state seen.
// A Keep about the actions on an item must point to lifecycle rows (LC01, LC02) that passed all 4 questions.
// When the audit folder holds visual/visual.json, explore/explore.json, samples/samples.json,
// consistency/consistency.json or a walk.json with result leads, every lead must be listed in "## Script leads"
// as a pain or as Rejected with a reason. When screens/crawl.json marks a screen as still loading,
// a pain may not cite that screen's screenshot.
// New in 0.10:
//   - Keeps has a "Convention" column: the convention each Keep follows, or "no convention" for a new kind
//     of control or an AI feature. A "no convention" Keep must quote the on-screen line that says how to
//     use it (How to use: "Click a line to cut or keep it"). No such line on screen: it is a pain, not a Keep.
//   - Screens has an "AI features" column. Every AI feature named there needs a row in "## AI choices"
//     (feature, what it decides, can the user change it, at what level, can they add their own). A "no"
//     there cites a pain with the lens "AI control".
//   - Taste scores never need pains of their own: a low score is handed to the improve step in the reply.
//   - When screens/crawl.json lists device features (camera, microphone, downloads...), Not verified has
//     the part "Test on a real phone" and names each one, with any quality setting (1080p 60fps).
//   - A link a script did not follow because it leads to a sign-in page on another site ("not_followed"
//     in a script's JSON) is named in Not verified by its host.
//   - When the audit folder holds recheck.md (a re-check of an earlier audit), the header says "Re-check
//     of:", and every earlier pain has a verdict: Fixed, Partly fixed or Still there.
// New in 0.11:
//   - "## Project brief" stands at the top, written before any judging (Step 0b), with 5 parts: what
//     the app is, who it's for, its main promise, the 3 to 5 core jobs, and the moment each screen
//     serves (a row for every screen in Screens). It also names its sources.
//   - When components/components.json exists (components.mjs), its U## leads are decided in Script leads
//     like the others, each field it typed into counts as an action, and "## Components checked" has a
//     row for every kind of component it found: Component, Where, Parts missing, States missing, Verdict
//     (Pass, the pain ID, or "Not verified:" and why).
//   - When surface/surface.json exists (surface.mjs), its B## leads are decided in Script leads and the pain
//     map has "## Backend and security (look only)" with the line "This is not a penetration test.
//     Nothing was attacked." and a row with a verdict per check. No key or token may stand in full
//     anywhere in the pain map: only its last 4 characters.
//   - When consistency/consistency.json holds the design-system inventory ("design_system"), the pain map
//     has a "## Design system" section that quotes its summary line.
//   - When visual/visual.json lists modes ("modes": Free or Pro, Live or Test, Personal or Team, Draft
//     or Live), "## Mode switches" has a row for each, with the 4 questions answered (Yes, No, Not
//     needed or Not verified). A "No" names its pain. A control that is no mode says "Not a mode:" and why.
//   - When visual/visual.json counts slop signs ("slop", references/ai-slop.md), the T8 row of the First
//     impression quotes the count with the signs named ("5 of 10 slop signs: ...").
// New in 0.11.2:
//   - The Project brief also says the launch stage ("Launch stage:" live, beta, preview or not sure, and
//     where that came from) and the signature elements ("Signature elements:" the creative choices that
//     make the product distinct, or "none found").
//   - When the launch stage is preview or beta, "## Launch checklist" lists what is off or unfinished on
//     purpose now and must change before launch (or says "None" and why).
//        node <skill>/scripts/check-stage.mjs --self-test
// Exit 0 pass, 1 fail (fix and rerun), 2 usage. No dependencies.
import { readFileSync, existsSync, readdirSync, statSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const SECTIONS = ['Project brief', 'First impression', 'Category conventions', 'Screens', 'Task walks', 'Keeps', 'Pains', 'Missing', 'Fix map', 'Themes', 'Not verified', 'Left behind'];
const CAUSES = ['layout', 'flow', 'copy', 'missing feature', 'data model', 'rules or prerequisites', 'performance', 'trust', 'access'];
const SEVERITY_WORDS = { blocker: 4, major: 3, minor: 2, polish: 1 };

// Split the file into "## Heading" sections and parse the first table in each.
function parse(md) {
  const sections = {};
  let current = '_header';
  for (const line of md.split('\n')) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) { current = h[1].trim(); sections[current] = []; continue; }
    (sections[current] ??= []).push(line);
  }
  const table = lines => {
    const rows = lines.filter(l => l.trim().startsWith('|')).map(l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
    if (rows.length < 2) return { head: rows[0] || [], rows: [] };
    return { head: rows[0].map(h => h.toLowerCase()), rows: rows.slice(2).filter(r => r.some(c => c)) };
  };
  return { sections, table, header: (sections._header || []).join('\n') };
}

// dir: the pain map's folder. When given, every screenshot a pain cites must exist somewhere under it.
export function check(md, dir = null) {
  const errors = [];
  // A key or token never stands in full in a pain map (new in 0.11): only its last 4 characters.
  const KEYS = [/(?<![A-Za-z0-9_])sk_live_[0-9a-zA-Z]{16,}/, /(?<![A-Za-z0-9_-])sk-(?:proj-|ant-)?[A-Za-z0-9]{20,}/, /(?<![A-Za-z0-9])AKIA[0-9A-Z]{16}(?![A-Za-z0-9])/, /(?<![A-Za-z0-9_-])AIza[0-9A-Za-z_-]{35}(?![A-Za-z0-9_-])/,
    /(?<![A-Za-z0-9_])ghp_[A-Za-z0-9]{36}/, /(?<![A-Za-z0-9_])xox[baprs]-[A-Za-z0-9-]{10,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{6,}\.eyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}/];
  const fullKey = KEYS.map(re => (md.match(re) || [null])[0]).find(Boolean);
  if (fullKey) errors.push(`A key or token stands in full in the pain map (it ends in "${fullKey.slice(-4)}"). Never write a secret in full: show only its last 4 characters, like ****${fullKey.slice(-4)}.`);
  const { sections, table, header } = parse(md);
  const col = (t, name) => t.head.findIndex(h => h.includes(name));
  const cell = (t, row, name) => { const i = col(t, name); return i >= 0 ? (row[i] || '') : ''; };

  if (/<[a-z][^>]*>/i.test(md.replace(/```[\s\S]*?```/g, ''))) errors.push('Template placeholders like <app name> are still in the file. Replace every one.');
  for (const s of SECTIONS) if (!sections[s]) errors.push(`Missing section "## ${s}".`);
  for (const f of ['Scope:', 'Out of scope:', 'Reviewers:', 'Controls opened:', 'Phone coverage:', 'Used as a user:', 'Competitor research:']) if (!header.includes(f)) errors.push(`Header is missing "${f}". State it under the title.`);

  // Taste pass: a score and a reason for each of T1 to T9, and a short verdict above the table.
  if (sections['First impression']) {
    const fi = table(sections['First impression']);
    for (let t = 1; t <= 9; t++) {
      const row = fi.rows.find(r => new RegExp(`^T${t}\\b`).test(r[0]));
      if (!row) { errors.push(`First impression: add a row for T${t} (see references/taste.md).`); continue; }
      if (!/^[1-5]$/.test(cell(fi, row, 'score').trim())) errors.push(`First impression T${t}: score must be 1 to 5.`);
      if (cell(fi, row, 'why').split(/\s+/).filter(Boolean).length < 3) errors.push(`First impression T${t}: say why in a few words.`);
    }
    const verdict = sections['First impression'].filter(l => l.trim() && !l.trim().startsWith('|')).join(' ');
    if (verdict.split(/\s+/).filter(Boolean).length < 12) errors.push('First impression: write a 2 or 3 sentence verdict above the table.');
  }

  const convIds = [];
  // Competitor research: live (a web tool was used today) or from knowledge (no web tool exists).
  const research = header.match(/Competitor research:\s*([^\n·|]*)/i);
  const live = !!research && /\blive\b/i.test(research[1]);
  if (research && !live && !(/from knowledge/i.test(research[1]) && /no web/i.test(research[1]))) errors.push('Header "Competitor research:" must read "live, checked <date>" or, only when no web search or fetch tool exists, "from knowledge, no web tool".');
  const LINK = /https?:\/\/[^\s|)\]]+/i, DATE = /\b\d{4}-\d{2}-\d{2}\b/;
  // Category conventions: the app compared with the leaders its users already know.
  if (sections['Category conventions']) {
    const cc = table(sections['Category conventions']);
    if (cc.rows.length < 10) errors.push(`Category conventions: ${cc.rows.length} row(s). Compare at least 10 areas with the category leaders (references/conventions.md).`);
    // How it works, not only where it sits: at least 3 rows compare behavior (references/conventions.md, C3).
    if (col(cc, 'kind') < 0) errors.push('Category conventions: add a "Kind" column. Each row is "Where it sits" or "How it works".');
    else {
      const how = cc.rows.filter(r => /^how\b/i.test(cell(cc, r, 'kind'))).length;
      if (how < 3) errors.push(`Category conventions: ${how} row(s) about how something works. Add at least 3 "How it works" rows: set once or per item, how it is called up, what happens before anything is sent, how users make their own, what it looks like on phone (references/conventions.md, C3).`);
      cc.rows.forEach((r, i) => { if (!/^(how|where)\b/i.test(cell(cc, r, 'kind'))) errors.push(`Category conventions row ${i + 1} ("${r[0]}"): Kind must be "Where it sits" or "How it works".`); });
    }
    // Sources: with a web tool, at least half the rows cite the page that was opened and the date it was checked.
    if (col(cc, 'source') < 0) errors.push('Category conventions: add a "Source" column: the URL you opened and the date you checked it, or "from knowledge, not checked today" when no web tool exists.');
    else {
      const linked = cc.rows.filter(r => LINK.test(cell(cc, r, 'source')) && DATE.test(cell(cc, r, 'source'))).length;
      if (live && linked * 2 < cc.rows.length) errors.push(`Category conventions: ${linked} of ${cc.rows.length} row(s) have a linked Source with the date checked. With a web tool, at least half must (a URL and a date like 2026-11-12).`);
      cc.rows.forEach((r, i) => { if (!cell(cc, r, 'source')) errors.push(`Category conventions row ${i + 1} ("${r[0]}"): Source is empty. Give the URL and the date checked, or "from knowledge, not checked today".`); });
    }
    cc.rows.forEach((r, i) => {
      const v = (cell(cc, r, 'verdict') || r[r.length - 1] || '').trim();
      if (!/^matches\b/i.test(v) && !/\bP\d{2,}\b/.test(v) && !/^differs on purpose\W+\w+/i.test(v)) errors.push(`Category conventions row ${i + 1} ("${r[0]}"): verdict must be Matches, a pain ID, or "Differs on purpose:" with the reason.`);
      const pid = v.match(/\bP\d{2,}\b/);
      if (pid) convIds.push(pid[0]);
    });
    if (!/leaders compared:/i.test(sections['Category conventions'].join('\n'))) errors.push('Category conventions: name the leaders on a "Leaders compared:" line.');
  }

  const screens = table(sections['Screens'] || []);
  if (!screens.rows.length) errors.push('Screens: no rows. List every screen in scope.');
  // AI features (new in 0.10): each screen names the AI features it holds, or "none". Every feature
  // named needs a row in "## AI choices": what it decides, and whether the user can change that.
  const aiNamed = [];
  if (screens.rows.length) {
    if (col(screens, 'ai feature') < 0) errors.push('Screens: add an "AI features" column. For each screen, name the features where AI makes choices for the user (cuts, drafts, tags, picks, summaries), or write "none".');
    else for (const r of screens.rows) for (const name of cell(screens, r, 'ai feature').split(/[,;]/).map(x => x.trim()).filter(x => x && !/^(none|no|n\/?a|-+|\u2013|\u2014)$/i.test(x))) if (!aiNamed.some(a => a.toLowerCase() === name.toLowerCase())) aiNamed.push(name);
  }
  // Phone coverage: every screen in scope was seen at 390 wide, or Not verified names it.
  const PHONE_SHOT = /[\w./-]*(?:phone|390)[\w.-]*\.(?:png|jpe?g|webp)\b/i;
  const notVerifiedText = (sections['Not verified'] || []).join('\n').toLowerCase();
  const phoneShots = [];
  let onPhone = 0;
  for (const r of screens.rows) {
    const shot = r.join(' | ').match(PHONE_SHOT);
    if (shot) { onPhone++; phoneShots.push([r[0], shot[0]]); }
    else if (!r[0] || !notVerifiedText.includes(r[0].toLowerCase())) errors.push(`Screens "${r[0]}": has no 390 screenshot. Add its phone screenshot (for example screens/s03-phone.png), or name the screen in Not verified.`);
  }
  const coverage = header.match(/Phone coverage:\s*(\d+)\s+of\s+(\d+)/i);
  if (header.includes('Phone coverage:')) {
    if (!coverage) errors.push('Header "Phone coverage:" must read "X of Y in-scope screens".');
    else if (screens.rows.length && (Number(coverage[1]) !== onPhone || Number(coverage[2]) !== screens.rows.length)) errors.push(`Header says "Phone coverage: ${coverage[1]} of ${coverage[2]}", but Screens lists ${screens.rows.length} screen(s) and ${onPhone} with a 390 screenshot. Write "Phone coverage: ${onPhone} of ${screens.rows.length} in-scope screens".`);
  }

  // Project brief (new in 0.11, Step 0b): written before any judging, at the top of the pain map. Its
  // 5 parts: what the app is, who it's for, its main promise, the 3 to 5 core jobs, and the moment each
  // screen serves. Later steps quote it when they judge (settings in context, mode switches, the generic look).
  if (sections['Project brief']) {
    const pb = sections['Project brief'];
    const said = re => { const m = pb.map(l => l.match(re)).find(Boolean); return m ? m[1].replace(/\*+/g, '').trim() : null; };
    const words = t => String(t || '').split(/\s+/).filter(Boolean).length;
    const LINES = [
      ['What it is', /^\s*[-*]?\s*\**\s*what (?:it|the app|this app) is\**\s*:\s*(.*)$/i, 'the app in one line', 3],
      ["Who it's for", /^\s*[-*]?\s*\**\s*who (?:it['’]?s|it is|the app is) for\**\s*:\s*(.*)$/i, 'the people it is built for', 2],
      ['Main promise', /^\s*[-*]?\s*\**\s*(?:its |the )?main promise\**\s*:\s*(.*)$/i, 'what it promises them', 3],
      ['Sources', /^\s*[-*]?\s*\**\s*sources?\**\s*:\s*(.*)$/i, 'where the brief comes from (the landing page, the app\'s own copy, a README, the owner\'s answer)', 2],
      ['Launch stage', /^\s*[-*]?\s*\**\s*launch stage\**\s*:\s*(.*)$/i, 'live, beta, preview or not sure, and where that came from', 1],
      ['Signature elements', /^\s*[-*]?\s*\**\s*signature elements?\**\s*:\s*(.*)$/i, 'the creative choices that make the product distinct, or "none found"', 2],
    ];
    for (const [name, re, what, min] of LINES) {
      const v = said(re);
      if (v === null) errors.push(`Project brief: add the line "${name}:" (${what}).`);
      else if (words(v) < min) errors.push(`Project brief, "${name}:": say ${what}.`);
    }
    // Launch stage (new in 0.11.2): judging a preview as if it were live flags the owner's own choices.
    const stage = said(/^\s*[-*]?\s*\**\s*launch stage\**\s*:\s*(.*)$/i);
    if (stage !== null && words(stage) && !/\b(live|beta|preview|not sure)\b/i.test(stage)) errors.push('Project brief, "Launch stage:": say live, beta, preview or not sure.');
    if (stage && /\b(preview|beta)\b/i.test(stage) && !/\bnot sure\b/i.test(stage)) {
      const lc = sections['Launch checklist'];
      if (!lc) errors.push('Missing section "## Launch checklist". The launch stage is preview or beta: list what is off or unfinished on purpose now and must change before launch, or write "None" and why.');
      else if (!lc.some(l => /^\s*(?:[-*]|\d+[.)])\s+\S/.test(l) || /^\s*\|/.test(l)) && !/\bnone\b/i.test(lc.join('\n'))) errors.push('Launch checklist: list each item (what it is now, what it must be at launch), or write "None" and why.');
    }
    // Core jobs: 3 to 5, on the line (split by ";") or as a list under it.
    const at = pb.findIndex(l => /^\s*[-*]?\s*\**\s*(?:the )?core jobs\**\s*:/i.test(l));
    if (at < 0) errors.push('Project brief: add the line "Core jobs:" with the 3 to 5 jobs the app exists for, each as a user goal.');
    else {
      const jobs = pb[at].replace(/^.*?:/, '').split(';').map(x => x.replace(/\*+/g, '').trim()).filter(Boolean);
      for (let i = at + 1; i < pb.length && /^\s+(?:[-*]|\d+[.)])\s+\S/.test(pb[i]); i++) jobs.push(pb[i].trim());
      if (jobs.length < 3 || jobs.length > 5) errors.push(`Project brief, "Core jobs:": ${jobs.length} job(s). Name the 3 to 5 jobs the app exists for (split them with ";" or list them under the line).`);
    }
    // The moment each screen serves ("Before recording: set up once"): a row for every screen in Screens.
    const mt = table(pb);
    if (col(mt, 'screen') < 0 || col(mt, 'moment') < 0 || !mt.rows.length) errors.push('Project brief: add the table "| Screen | The moment it serves |" with a row for every screen in Screens (for example "Before recording: set up once").');
    else {
      const loose = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const have = mt.rows.filter(r => words(cell(mt, r, 'moment')) >= 2).map(r => loose(r[col(mt, 'screen')]));
      const lost = screens.rows.map(r => r[0]).filter(n => n && !have.some(h => h && (h === loose(n) || h.includes(loose(n)) || loose(n).includes(h))));
      if (lost.length) errors.push(`Project brief: say the moment each screen serves. No row (or an empty one) for: ${lost.join(', ')}.`);
    }
  }

  const walks = table(sections['Task walks'] || []);
  if (walks.rows.length < 3) errors.push(`Task walks: ${walks.rows.length} row(s). Walk at least 3 core tasks.`);
  walks.rows.forEach((r, i) => { if (!/\d/.test(cell(walks, r, 'steps'))) errors.push(`Task walks row ${i + 1} ("${r[0]}"): Steps needs a count.`); });

  const keeps = table(sections['Keeps'] || []);
  if (keeps.rows.length < 3) errors.push(`Keeps: ${keeps.rows.length} row(s). Name at least 3 things that work.`);

  // Keeps are guesses too (new in 0.10). Each Keep names the convention it follows. A Keep about a new
  // kind of control or an AI feature ("no convention") is only a Keep when the screen itself says how to
  // use it and what the result will be, and the row quotes that on-screen line.
  if (keeps.rows.length) {
    if (col(keeps, 'convention') < 0) errors.push('Keeps: add a "Convention" column. For each Keep, name the convention it follows (a Category conventions row), or write "no convention" for a new kind of control or an AI feature.');
    else for (const r of keeps.rows) {
      const conv = cell(keeps, r, 'convention');
      if (!conv) { errors.push(`Keeps ${r[0]}: Convention is empty. Name the convention this follows, or write "no convention".`); continue; }
      if (!/\bno convention\b/i.test(conv)) continue;
      const how = r.join(' | ').match(/how to use\W*["\u201c]([^"\u201d]+)["\u201d]/i);
      if (!how || how[1].trim().split(/\s+/).length < 3) errors.push(`Keeps ${r[0]}: this Keep is marked "no convention", so it must quote the on-screen line that says how to use it, like: How to use: "Click a line to cut or keep it". If the screen has no such line, or does not say what the result will be, it is a pain (H10 or H2), not a Keep.`);
    }
  }

  const pains = table(sections['Pains'] || []);
  if (!pains.rows.length) errors.push('Pains: no rows.');
  const ids = new Set();
  for (const r of pains.rows) {
    const id = r[0] || '(no ID)';
    if (ids.has(id)) errors.push(`Pains ${id}: duplicate ID. Merge duplicates into one pain.`);
    ids.add(id);
    const where = cell(pains, r, 'where');
    if (!where) errors.push(`Pains ${id}: Where is empty. Name the screen.`);
    else if (!/\.(png|jpe?g|webp)\b|screens\//i.test(where)) errors.push(`Pains ${id}: Where has no screenshot path. Add one, for example screens/home-390.png.`);
    if (!cell(pains, r, 'heuristic')) errors.push(`Pains ${id}: name the heuristic or lens it breaks.`);
    const sev = cell(pains, r, 'severity').toLowerCase();
    if (!/\b[1-4]\b/.test(sev) && !Object.keys(SEVERITY_WORDS).some(w => sev.includes(w))) errors.push(`Pains ${id}: severity "${sev || 'empty'}" must be 1 to 4 or Blocker, Major, Minor, Polish.`);
    const cause = cell(pains, r, 'cause').toLowerCase();
    if (!CAUSES.includes(cause)) errors.push(`Pains ${id}: cause "${cause || 'empty'}" must be one of: ${CAUSES.join(', ')}.`);
    if (!/^(found|reported)\b/i.test(cell(pains, r, 'source'))) errors.push(`Pains ${id}: source must start with Found or Reported.`);
    // One problem per row. Quotes, code and parentheses are ignored, so quoting the app's own text is fine.
    const what = cell(pains, r, 'what happens').replace(/"[^"]*"|\u201c[^\u201d]*\u201d|`[^`]*`|\([^)]*\)/g, ' ');
    if (what.includes(';')) errors.push(`Pains ${id}: "What happens" joins problems with ";". Give each problem its own row.`);
    const sentences = what.split(/[.!?]+(?:\s+|$)/).filter(x => x.trim().length > 2).length;
    if (sentences > 2) errors.push(`Pains ${id}: "What happens" has ${sentences} sentences. Describe one problem in one sentence (two at most); split the rest into new rows.`);
  }

  for (const pid of convIds) if (!ids.has(pid)) errors.push(`Category conventions: ${pid} is not in Pains.`);

  // AI choices (new in 0.10): for every AI feature that makes choices for the user, can the user change
  // each choice, at the level they work at, and add a choice of their own? A "no" is a pain (lens "AI control").
  const ai = sections['AI choices'] ? table(sections['AI choices']) : null;
  if (aiNamed.length && (!ai || !ai.rows.length)) errors.push(`${ai ? 'AI choices has no rows' : 'Missing section "## AI choices"'}. Screens names ${aiNamed.length} AI feature(s) (${aiNamed.join(', ')}). Add one row for each: Feature, What it decides, Can the user change it, At what level, Can they add their own.`);
  if (ai && ai.rows.length) {
    const loose = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const have = ai.rows.map(r => loose(r[0]));
    for (const name of aiNamed) if (!have.some(h => h && (h.includes(loose(name)) || loose(name).includes(h)))) errors.push(`AI choices: Screens names the AI feature "${name}", but it has no row here. Add it: what it decides, whether the user can change each choice, at what level, and whether they can add their own.`);
    ai.rows.forEach((r, i) => {
      const id = r[0] || `row ${i + 1}`;
      const can = cell(ai, r, 'change'), level = cell(ai, r, 'level');
      if (!cell(ai, r, 'decides')) errors.push(`AI choices "${id}": say what it decides for the user.`);
      if (!/^(yes|no|partly|not verified)\b/i.test(can)) errors.push(`AI choices "${id}": "Can the user change it" must start with Yes, No, Partly or Not verified.`);
      if (!level) errors.push(`AI choices "${id}": say at what level the user can change it (a word, a line, one field, the whole draft).`);
      const said = r.slice(1).join(' | ');
      const pid = said.match(/\bP\d{2,}\b/);
      if (/(^|\|)\s*(no|partly)\b/i.test(r.slice(2).join(' | ')) && !pid) errors.push(`AI choices "${id}": a "No" or "Partly" is a pain with the lens "AI control". Write its pain ID in the row.`);
      if (pid && !ids.has(pid[0])) errors.push(`AI choices "${id}": ${pid[0]} is not in Pains.`);
    });
  }

  // Item lifecycles (Step 2b): each item type's states, the actions offered in each, and a verdict
  // against the 4 questions: one clear next step, a way back into unfinished work, final actions only
  // when ready, and a failed state that says why and how to fix it.
  const life = sections['Item lifecycles'] ? table(sections['Item lifecycles']) : null;
  const lifeRows = new Map();
  if (life) {
    if (!life.rows.length && !/\bnone\b/i.test(sections['Item lifecycles'].join('\n'))) errors.push('Item lifecycles: add one row per item and state, or write "None: no item type shows 3 or more states".');
    life.rows.forEach((r, i) => {
      const id = r[0] || '';
      if (!/^LC\d{2,}$/.test(id)) { errors.push(`Item lifecycles row ${i + 1}: the ID must look like LC01.`); return; }
      if (lifeRows.has(id)) errors.push(`Item lifecycles ${id}: duplicate ID.`);
      const verdict = (cell(life, r, 'verdict') || r[r.length - 1] || '').trim();
      const pid = verdict.match(/\bP\d{2,}\b/);
      const pass = /^pass\b/i.test(verdict) && !pid;
      if (!cell(life, r, 'item') || !cell(life, r, 'state')) errors.push(`Item lifecycles ${id}: name the item and the state.`);
      if (!cell(life, r, 'actions')) errors.push(`Item lifecycles ${id}: Actions shown is empty. List the buttons the item offers in this state, or write "none".`);
      if (!pass && !pid && !/^not verified\W+\w+/i.test(verdict)) errors.push(`Item lifecycles ${id}: the verdict must be Pass (all 4 questions), the pain ID with the question it fails (P07: Q3), or "Not verified:" with the reason.`);
      if (pid && !ids.has(pid[0])) errors.push(`Item lifecycles ${id}: ${pid[0]} is not in Pains.`);
      lifeRows.set(id, { state: cell(life, r, 'state'), pass });
    });
  }
  // A Keep about the actions on an item ("the card buttons fit each state") is only true once the
  // item's life is mapped: it must point to lifecycle rows that passed all 4 questions.
  const ABOUT_ACTIONS = /\b(actions?|buttons?|ctas?|next steps?)\b/i, ABOUT_ITEMS = /\b(cards?|items?|rows?|states?|status(es)?|stages?|lifecycles?|each)\b/i;
  for (const r of keeps.rows) {
    const said = `${cell(keeps, r, 'keep')} ${cell(keeps, r, 'why')}`;
    if (!ABOUT_ACTIONS.test(said) || !ABOUT_ITEMS.test(said)) continue;
    const cited = [...new Set((r.join(' ').match(/\bLC\d{2,}\b/g) || []))];
    if (!cited.length) errors.push(`Keeps ${r[0]}: this Keep is about the actions on an item. Map the item's life first (Step 2b), then point to the Item lifecycles row(s) that passed all 4 questions, for example "LC02, LC03". No lifecycle row, no Keep.`);
    for (const id of cited) {
      if (!lifeRows.has(id)) errors.push(`Keeps ${r[0]}: ${id} is not a row in Item lifecycles.`);
      else if (!lifeRows.get(id).pass) errors.push(`Keeps ${r[0]}: ${id} did not pass all 4 lifecycle questions, so it cannot back a Keep.`);
    }
  }

  // The page inventory is the part of Missing above its first "###" heading.
  const missingAll = sections['Missing'] || [], firstSub = missingAll.findIndex(l => /^###\s+/.test(l));
  const missingMain = firstSub < 0 ? missingAll : missingAll.slice(0, firstSub);
  const missingRows = table(missingMain).rows;
  if (sections['Missing'] && !missingRows.length && !/none found/i.test(missingMain.join('\n'))) errors.push('Missing: no rows. Check the page inventory and list what is missing, or write "None found" with what you checked.');
  // Missing also holds what the leaders have and this app does not, with the leaders named and linked.
  if (sections['Missing']) {
    const lines = sections['Missing'];
    const at = lines.findIndex(l => /^###\s+/.test(l) && /what leaders have/i.test(l));
    if (at < 0) errors.push('Missing: add the part "### What leaders have that this app doesn\'t", with the leaders named and linked, or "None found".');
    else {
      const rest = lines.slice(at + 1), end = rest.findIndex(l => /^###\s+/.test(l));
      const part = end < 0 ? rest : rest.slice(0, end);
      const rows = table(part).rows;
      if (!rows.length && !/none found/i.test(part.join('\n'))) errors.push('Missing, "What leaders have that this app doesn\'t": list each feature with the leaders that have it, or write "None found".');
      if (live) rows.forEach((r, i) => { if (!LINK.test(r.join(' '))) errors.push(`Missing, "What leaders have that this app doesn't" row ${i + 1} ("${r[0]}"): name the leaders and link the page that shows it.`); });
    }
  }

  const fix = table(sections['Fix map'] || []);
  const nowIds = [];
  for (const r of fix.rows) {
    const id = r[0] || '(no ID)';
    const bucket = (r[r.length - 1] || '').toLowerCase();
    if (!['now', 'next', 'later'].includes(bucket)) errors.push(`Fix map ${id}: last column must be Now, Next or Later.`);
    if (bucket === 'now') {
      nowIds.push(id);
      for (const f of ['chosen', 'principle', 'test']) if (!cell(fix, r, f)) errors.push(`Fix map ${id}: Now pains need a ${f === 'chosen' ? 'chosen fix' : f}.`);
    }
    if (!ids.has(id)) errors.push(`Fix map ${id}: no pain with this ID in Pains.`);
  }
  if (!fix.rows.length && pains.rows.length) errors.push('Fix map: no rows. Rank the pains.');

  const themes = table(sections['Themes'] || []);
  if (nowIds.length && !themes.rows.length) errors.push('Themes: group the Now pains into 3 to 5 themes.');
  if (themes.rows.length && (themes.rows.length < 3 || themes.rows.length > 5) && nowIds.length >= 3) errors.push(`Themes: ${themes.rows.length} theme(s). Use 3 to 5.`);

  // Used as a user: "yes (N actions)" needs every action listed in Left behind. "no" needs the Not verified line.
  // "yes with limits" also quotes the owner's words. "not answered" is only for a session nobody is
  // watching (scheduled or headless): in a live session the audit stops and waits for the answer.
  const usedLine = header.match(/Used as a user:\s*(yes with limits|yes|not answered|no)\b([^\n·|]*)/i);
  let usedYes = false, usedCount = 0, usedLimits = false, usedQuote = '';
  if (header.includes('Used as a user:')) {
    if (!usedLine) errors.push('Header "Used as a user:" must read "yes (N actions)", "yes with limits: "<owner\'s words>" (N actions)", "no" or "not answered (unattended)".');
    else if (/^not answered/i.test(usedLine[1])) {
      if (!/\bunattended\b/i.test(usedLine[2])) errors.push('Header says "Used as a user: not answered". In a live session, stop and wait for the owner\'s answer: silence is not a no. Only a session nobody is watching (scheduled or headless) may go on read-only, and then the header reads "not answered (unattended)".');
      if (!/how features behave when used/i.test(notVerifiedText)) errors.push('Used as a user: not answered. Add this line to Not verified: "How features behave when used (switches, sending, results)".');
    } else if (/yes/i.test(usedLine[1])) {
      usedYes = true;
      usedLimits = /limits/i.test(usedLine[1]);
      const n = usedLine[2].match(/\(\s*(\d+)\s+actions?\s*\)/i);
      if (!n) errors.push(`Header "Used as a user: ${usedLine[1].toLowerCase()}" must give the count: "${usedLimits ? 'yes with limits: "<owner\'s words>" (N actions)' : 'yes (N actions)'}".`);
      else usedCount = Number(n[1]);
      if (usedLimits) {
        usedQuote = (usedLine[2].match(/["\u201c]([^"\u201d]{3,})["\u201d]/) || [])[1] || '';
        if (!usedQuote) errors.push('Header "Used as a user: yes with limits" must quote the owner\'s words: yes with limits: "yes, but don\'t generate a video" (N actions).');
      }
      const lbLines = sections['Left behind'] || [];
      const listed = table(lbLines).rows.length + lbLines.filter(l => /^\s*[-*]\s+\S/.test(l) && !/^\s*[-*]\s+nothing\b/i.test(l)).length;
      if (!listed && !(usedLimits && usedCount === 0)) errors.push('Used as a user: yes, but Left behind lists nothing. List every switch flipped, every test message and every test item, so the owner can delete them.');
    } else if (!/how features behave when used/i.test(notVerifiedText)) errors.push('Used as a user: no. Add this line to Not verified: "How features behave when used (switches, sending, results)".');
  }

  if (dir) {
    const walk = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [n]; });
    const onDisk = new Set(walk(dir));
    for (const r of pains.rows) {
      for (const shot of (cell(pains, r, 'where').match(/[\w./-]+\.(?:png|jpe?g|webp)\b/gi) || [])) {
        if (!onDisk.has(basename(shot))) errors.push(`Pains ${r[0]}: screenshot ${shot} does not exist. Cite a file you saved, or move the claim to Not verified.`);
      }
    }
    for (const [screen, shot] of phoneShots) if (!onDisk.has(basename(shot))) errors.push(`Screens "${screen}": 390 screenshot ${shot} does not exist. Cite a file you saved, or name the screen in Not verified.`);
  }

  if (dir) {
    const find = (d, name, depth = 0) => { if (depth > 3 || !existsSync(d)) return null; for (const n of readdirSync(d)) { const p = join(d, n); if (n === name) return p; if (statSync(p).isDirectory()) { const f = find(p, name, depth + 1); if (f) return f; } } return null; };
    // Script leads ledger: no lead a script measured may vanish without a decision.
    let leads = [];
    const findAll = (d, name, depth = 0) => { if (depth > 4 || !existsSync(d)) return []; return readdirSync(d).flatMap(n => { const p = join(d, n); return n === name ? [p] : (statSync(p).isDirectory() ? findAll(p, name, depth + 1) : []); }); };
    for (const name of ['visual.json', 'explore.json', 'samples.json', 'consistency.json', 'components.json', 'surface.json']) {
      const f = find(dir, name);
      if (!f) continue;
      try { const v = JSON.parse(readFileSync(f, 'utf8')); leads.push(...(v.leads || v.findings || []).map(l => l.id)); } catch {}
    }
    // Every task walk has its own walk.json. Result checks after owner-approved actions are leads too.
    let scriptActions = 0;
    // Held for its cost (new in 0.10): a step or setting a script held because its cost was over the
    // owner's limit or unclear. The owner is asked in the chat before it is skipped, so what is still
    // held when the map is written is named in Not verified, with the answer.
    const heldCost = [];
    for (const f of findAll(dir, 'walk.json')) {
      try { const v = JSON.parse(readFileSync(f, 'utf8')); leads.push(...(v.leads || []).map(l => l.id)); scriptActions += (v.used_actions || []).length; heldCost.push(...((v.spend || {}).held || []).map(x => String(x.target || ''))); } catch {}
    }
    try { const ex = find(dir, 'explore.json'); if (ex) { const use = JSON.parse(readFileSync(ex, 'utf8')).use || {}; scriptActions += (use.switches_flipped || 0) + (use.option_picks || 0) + (use.settings_changed || 0); heldCost.push(...(use.ask_owner || []).map(x => String(x.name || ''))); } } catch {}
    // Each field components.mjs typed its one fake value into is an action too (new in 0.11).
    let comp = null;
    try { const cf = find(dir, 'components.json'); if (cf) { comp = JSON.parse(readFileSync(cf, 'utf8')); scriptActions += ((comp.use || {}).fields_typed || 0) + ((comp.use || {}).options_picked || 0); } } catch {}
    const plainly = t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    for (const name of [...new Set(heldCost.filter(Boolean))]) {
      if (!plainly(notVerifiedText).includes(plainly(name))) errors.push(`Held for its cost: "${name}" was held because its cost was over the owner's limit or unclear. Ask the owner in the chat before you skip it. On yes, run it ("cost_ok") and it leaves this list. On no, or with nobody to ask, name "${name}" in Not verified with the answer.`);
    }
    // The owner's limits: when use-limits.json holds anything back, the header says so in the owner's words.
    const limitsFile = find(dir, 'use-limits.json');
    if (limitsFile) {
      let lim = null;
      try { lim = JSON.parse(readFileSync(limitsFile, 'utf8')); } catch { errors.push('use-limits.json is not valid JSON. It holds the owner\'s limits: fix it.'); }
      const loose = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      // Only the owner's holds make it "yes with limits". A hold the audit added under its own rules
      // ("held_by": "audit") is not a limit the owner set (new in 0.11.1).
      const ownerHeld = lim ? (lim.held || []).filter(h => !(h && typeof h === 'object' && h.held_by === 'audit')) : [];
      const auditHeld = lim ? (lim.held || []).filter(h => h && typeof h === 'object' && h.held_by === 'audit') : [];
      if (ownerHeld.length && usedYes && !usedLimits) errors.push(`use-limits.json holds back ${ownerHeld.length} action(s) the owner ruled out, but the header says "Used as a user: yes". Write: yes with limits: "<owner's words>" (N actions).`);
      if (lim && usedLimits && !ownerHeld.length && auditHeld.length && /^yes\b/i.test(String(lim.answer || '')) && !/limit/i.test(String(lim.answer || ''))) errors.push(`The owner said a plain yes: the ${auditHeld.length} hold(s) in use-limits.json are the audit's own ("held_by": "audit"), not limits the owner set. Write "Used as a user: yes (N actions)", and name each in Not verified as held by the audit's safety rules, with the rule.`);
      if (lim && usedLimits && usedQuote && lim.owner_words && !loose(lim.owner_words).includes(loose(usedQuote)) && !loose(usedQuote).includes(loose(lim.owner_words))) errors.push('Header "Used as a user: yes with limits" must quote the owner\'s words exactly as they stand in use-limits.json ("owner_words").');
    }
    // A dialog a script closed on load (a "What's new" notice) changed something for the owner: it may
    // not show again. Left behind must name it, with how it was closed.
    const closed = [];
    for (const name of ['crawl.json', 'explore.json', 'visual.json', 'samples.json', 'consistency.json', 'components.json', 'surface.json']) {
      for (const f of findAll(dir, name)) { try { for (const d of (JSON.parse(readFileSync(f, 'utf8')).dialogs_closed || [])) if (d.how && !closed.some(c => c.dialog === d.dialog)) closed.push(d); } catch {} }
    }
    if (closed.length && !/dialog/i.test((sections['Left behind'] || []).join('\n'))) errors.push(`Left behind: the scripts closed ${closed.length === 1 ? 'a dialog' : `${closed.length} dialogs`} that covered a page (${closed.map(c => `"${c.dialog}" with ${c.how}`).join(', ')}). Name each one in Left behind, with how it was closed.`);
    if (scriptActions && !usedYes) errors.push(`Header says "Used as a user: no", but the scripts flipped switches or ran owner-approved steps (${scriptActions} action(s)). Write "Used as a user: yes (${scriptActions} actions)" and list them in Left behind.`);
    else if (scriptActions && usedCount < scriptActions) errors.push(`Header says "Used as a user: yes (${usedCount} actions)", but the scripts recorded ${scriptActions}. Count every flipped switch and every owner-approved step.`);
    leads = [...new Set(leads)];
    if (leads.length) {
      const heading = sections['Script leads'] ? 'Script leads' : (sections['Visual leads'] ? 'Visual leads' : null);
      if (!heading) errors.push(`Missing section "## Script leads". The scripts found ${leads.length} lead(s); list each as a pain (P##) or Rejected with the reason.`);
      else {
        const ledger = table(sections[heading]);
        const rows = new Map(ledger.rows.map(r => [r[0], r]));
        const missingLeads = leads.filter(id => !rows.has(id));
        if (missingLeads.length) errors.push(`Script leads: ${missingLeads.join(', ')} not decided. Add a row for each: the pain ID it became, or "Rejected: <what you saw>".`);
        for (const [id, r] of rows) {
          const decision = cell(ledger, r, 'decision') || r[r.length - 1] || '';
          const pain = decision.match(/\bP\d{2,}\b/);
          if (pain && !ids.has(pain[0])) errors.push(`Script leads ${id}: ${pain[0]} is not in Pains.`);
          if (!pain && !(/^rejected\b/i.test(decision) && decision.replace(/^rejected\W*/i, '').split(/\s+/).length >= 3)) errors.push(`Script leads ${id}: decision must be a pain ID, or "Rejected:" with a reason of 3 words or more.`);
        }
      }
    }
    // Item lifecycles: an item type the scripts saw in 3 or more states needs a row for every state.
    let staged = [];
    try { const vj = find(dir, 'visual.json'); if (vj) staged = (JSON.parse(readFileSync(vj, 'utf8')).item_states || []).filter(x => (x.states || []).length >= 3); } catch {}
    for (const it of staged) {
      if (!life || !life.rows.length) { errors.push(`${life ? 'Item lifecycles has no rows' : 'Missing section "## Item lifecycles"'}. The scripts saw "${it.item}" in ${it.states.length} states (${it.states.join(', ')}). Map its life before you judge its buttons (Step 2b): one row per state, with the actions shown and a verdict.`); break; }
      const have = life.rows.map(r => cell(life, r, 'state').toLowerCase());
      const missing = it.states.filter(st => !have.some(h => h.includes(st.toLowerCase())));
      if (missing.length) errors.push(`Item lifecycles: the scripts saw "${it.item}" in ${it.states.length} states (${it.states.join(', ')}). Add a row for: ${missing.join(', ')}.`);
    }
    // The owner's own rules. When owner-rules.md exists: decisions the app follows on purpose are listed
    // (they are not pains), and every quote is real.
    const rulesFile = find(dir, 'owner-rules.md');
    if (rulesFile) {
      const norm = t => String(t).toLowerCase().replace(/["'\u201c\u201d\u2018\u2019`*_]/g, '').replace(/\s+/g, ' ').trim();
      const rulesRaw = readFileSync(rulesFile, 'utf8');
      const rulesText = norm(rulesRaw);
      const quoted = t => { const n = norm(t).replace(/[.:;,\s]+$/, ''); return n.length >= 12 && rulesText.includes(n); };
      const inQuotes = t => (String(t).match(/["\u201c]([^"\u201d]{12,})["\u201d]?/) || [])[1] || t;
      if (!sections['Owner decisions respected']) errors.push('Missing section "## Owner decisions respected". The folder has owner-rules.md: list each thing that differs from the leaders or from good practice but matches a decision the owner wrote down, with the quote. Or write "None" and why.');
      else {
        const od = table(sections['Owner decisions respected']);
        if (!od.rows.length && !/\bnone\b/i.test(sections['Owner decisions respected'].join('\n'))) errors.push('Owner decisions respected: list each owner decision the app follows, with the quote, or write "None" and why.');
        od.rows.forEach((r, i) => { const words = cell(od, r, 'owner') || r[1] || ''; if (!quoted(inQuotes(words))) errors.push(`Owner decisions respected row ${i + 1} ("${r[0]}"): quote the owner's words exactly as they stand in owner-rules.md.`); });
      }
      for (const r of pains.rows) {
        const lens = cell(pains, r, 'heuristic').match(/owner rule:?\s*(.*)$/i);
        if (lens && !quoted(inQuotes(lens[1]))) errors.push(`Pains ${r[0]}: an "Owner rule:" lens must quote the rule exactly as it stands in owner-rules.md.`);
      }
      // Files skipped for fairness (they may list the owner's current complaints) are named, not hidden.
      for (const m of rulesRaw.matchAll(/^- (.+?): its name says it may list/gm)) if (!md.includes(basename(m[1]))) errors.push(`owner-rules.md skipped ${m[1]} without opening it. Say so in the "Context used" line: "skipped ${basename(m[1])} (may list current complaints)".`);
    }
    // Test on a real phone (new in 0.10): features that depend on the device (camera, microphone, speech
    // recognition, downloads, notifications, payments) are named in Not verified, with any quality
    // setting the app offers. No emulator proves them.
    const loosely = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    for (const f of findAll(dir, 'crawl.json')) {
      let feats = [];
      try { feats = JSON.parse(readFileSync(f, 'utf8')).device_features || []; } catch {}
      if (!feats.length) continue;
      const nvLoose = loosely(notVerifiedText);
      if (!/test on a real phone/i.test(notVerifiedText)) { errors.push(`Not verified: add the part "Test on a real phone". The crawl saw features no emulator can prove (${feats.map(x => x.feature).join(', ')}). Copy the lines under "Test on a real phone" in crawl.md.`); break; }
      for (const x of feats) {
        if (!nvLoose.includes(loosely(x.feature))) errors.push(`Not verified, "Test on a real phone": name "${x.feature}" (seen on ${(x.screens || []).join(', ') || 'a screen'}).`);
        else if ((x.quality || []).length && !x.quality.some(q => nvLoose.includes(loosely(q)))) errors.push(`Not verified, "Test on a real phone": the app offers a quality setting for ${x.feature} (${x.quality.join(', ')}). Name it, so the owner tests at that setting.`);
      }
      break;
    }
    // A link or redirect a script did not follow, because it leads to a sign-in, consent or permission
    // page on another site (new in 0.10): Not verified names each host.
    const outside = new Set();
    for (const name of ['crawl.json', 'explore.json', 'visual.json', 'samples.json', 'consistency.json', 'components.json', 'surface.json', 'walk.json', 'recheck.json']) {
      for (const f of findAll(dir, name)) { try { for (const n of (JSON.parse(readFileSync(f, 'utf8')).not_followed || [])) if (n.host) outside.add(n.host); } catch {} }
    }
    for (const host of outside) if (!notVerifiedText.includes(host.toLowerCase())) errors.push(`Not verified: a script did not follow a link or redirect to a sign-in page on another site. Add the line: "leads to ${host} sign-in, not followed".`);
    // A re-check of an earlier audit (new in 0.10): the header says which audit, every earlier pain has
    // Backend and security, look only (new in 0.11): when surface.mjs ran, the pain map has the section
    // with the line that says what the check is not, and a row with a verdict for each lead kind it raised.
    const LOOK_ONLY = 'This is not a penetration test. Nothing was attacked.';
    let surf = null;
    try { const sj = find(dir, 'surface.json'); if (sj) surf = JSON.parse(readFileSync(sj, 'utf8')); } catch {}
    if (surf) {
      const sec = sections['Backend and security (look only)'];
      if (!sec) errors.push(`Missing section "## Backend and security (look only)". surface.mjs ran: add the section, start it with the line "${LOOK_ONLY}", and give each check a row with a verdict.`);
      else {
        if (!sec.join(' ').replace(/\s+/g, ' ').includes(LOOK_ONLY)) errors.push(`Backend and security (look only): keep the line "${LOOK_ONLY}" in the section.`);
        const bs = table(sec);
        if (!bs.rows.length) errors.push('Backend and security (look only): add the table (Check, What was seen, Verdict), one row per check.');
        else {
          const all = bs.rows.map(r => r.join(' ')).join(' ');
          for (const l of surf.leads || []) if (l.id && !new RegExp(`\\b${l.id}\\b`).test(all)) errors.push(`Backend and security (look only): the lead ${l.id} (${l.kind}) is not named in the table. Name it in the row of its check.`);
          for (const r of bs.rows) {
            const verdict = (cell(bs, r, 'verdict') || '').trim(), pid = verdict.match(/\bP\d+\b/);
            if (!/^fine\b/i.test(verdict) && !pid && !/^not (verified|checked)\W+\w+/i.test(verdict)) errors.push(`Backend and security (look only) "${r[0]}": the verdict must be Fine, the pain ID, or "Not verified:" and why.`);
            if (pid && !ids.has(pid[0])) errors.push(`Backend and security (look only) "${r[0]}": ${pid[0]} is not in Pains.`);
          }
        }
      }
    }
    // Design system (new in 0.11): when consistency.mjs built the inventory, the pain map has a "Design
    // system" section that quotes its summary line (card styles, spacing values, dropdown kinds).
    let dsLine = '';
    try { const cj = find(dir, 'consistency.json'); if (cj) dsLine = ((JSON.parse(readFileSync(cj, 'utf8')).design_system || {}).summary || '').trim(); } catch {}
    if (dsLine) {
      const flat = t => String(t).toLowerCase().replace(/[`*>"]/g, '').replace(/\s+/g, ' ');
      const sec = sections['Design system'];
      if (!sec) errors.push(`Missing section "## Design system". consistency.mjs built the inventory: copy its summary line from consistency/consistency.md ("${dsLine}"), then say in a line or two what it means for the owner.`);
      else if (!flat(sec.join(' ')).includes(flat(dsLine))) errors.push(`Design system: quote the summary line from consistency/consistency.md as it is: "${dsLine}".`);
    }
    // Components checked (new in 0.11): components.mjs lists every kind of component it found. Each one
    // needs a row with a verdict, so no component is skipped: Pass, the pain ID, or Not verified and why.
    if (comp && (comp.checked || []).length) {
      const cc = sections['Components checked'] ? table(sections['Components checked']) : null;
      const kinds = comp.checked.map(c => c.component);
      if (!cc || !cc.rows.length) errors.push(`${cc ? 'Components checked has no rows' : 'Missing section "## Components checked"'}. components.mjs found ${kinds.length} kind(s) of component (${kinds.join(', ')}). Copy the table from components/components.md and give every row a verdict: Pass, the pain ID, or "Not verified:" with the reason.`);
      else {
        for (const col of ['component', 'where', 'parts missing', 'states missing', 'verdict']) if (!cc.head.some(h => h.includes(col))) errors.push(`Components checked: add the column "${col}". The columns are Component, Where, Parts missing, States missing, Verdict.`);
        const loose = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const decided = new Map(table(sections['Script leads'] || []).rows.map(r => [r[0], r[r.length - 1] || '']));
        for (const c of comp.checked) {
          const r = cc.rows.find(row => loose(row[0]) === loose(c.component)) || cc.rows.find(row => loose(row[0]).includes(loose(c.component)));
          if (!r) { errors.push(`Components checked: components.mjs found "${c.component}" on ${(c.pages || []).slice(0, 2).join(', ') || 'a screen'}, but it has no row here. Add it with its verdict.`); continue; }
          const verdict = cell(cc, r, 'verdict') || '';
          const pid = verdict.match(/\bP\d{2,}\b/);
          if (!/^pass\b/i.test(verdict) && !pid && !/^not verified\W+\w+/i.test(verdict)) errors.push(`Components checked "${c.component}": the verdict must be Pass, the pain ID, or "Not verified:" with the reason.`);
          if (pid && !ids.has(pid[0])) errors.push(`Components checked "${c.component}": ${pid[0]} is not in Pains.`);
          const became = (c.leads || []).filter(id => /\bP\d{2,}\b/.test(decided.get(id) || ''));
          if (/^pass\b/i.test(verdict) && became.length) errors.push(`Components checked "${c.component}": the verdict says Pass, but ${became.join(', ')} became a pain in Script leads. Write that pain ID as the verdict.`);
        }
      }
    }
    // The generic look (new in 0.11): when visual.mjs counted slop signs (references/ai-slop.md), the T8
    // row quotes the count with the signs named, like "5 of 10 slop signs: ...".
    let slopSeen = null;
    try { const vj = find(dir, 'visual.json'); if (vj) slopSeen = JSON.parse(readFileSync(vj, 'utf8')).slop || null; } catch {}
    if (slopSeen && slopSeen.signs >= 1 && sections['First impression']) {
      const fi = table(sections['First impression']);
      const row = fi.rows.find(r => /^T8\b/.test(r[0]));
      const why = row ? cell(fi, row, 'why') : '';
      if (row && !/\b\d+ of 10 slop signs?\b\W+\w+/i.test(why)) errors.push(`First impression T8: the scripts counted ${slopSeen.line || slopSeen.signs + ' of 10 slop signs'}. Quote the count and name the signs in the T8 row, like "${slopSeen.signs} of 10 slop signs: ...", with your own count if you saw more or fewer (references/ai-slop.md).`);
    }
    // Mode switches (new in 0.11): every mode the scripts saw (Free or Pro, Live or Test, Personal or
    // Team, Draft or Live) needs a row with the 4 questions answered. A "No" names its pain.
    let modesSeen = [];
    try { const vj = find(dir, 'visual.json'); if (vj) modesSeen = JSON.parse(readFileSync(vj, 'utf8')).modes || []; } catch {}
    // A mode components.mjs found by picking an option that revealed more of the page (new in 0.11.1).
    try { const cj = find(dir, 'components.json'); if (cj) for (const m of (JSON.parse(readFileSync(cj, 'utf8')).modes || [])) if (m && m.mode && !modesSeen.some(x => String(x.mode).toLowerCase() === String(m.mode).toLowerCase())) modesSeen.push(m); } catch {}
    if (modesSeen.length) {
      const ms = sections['Mode switches'] ? table(sections['Mode switches']) : null;
      const said = modesSeen.map(m => `${m.mode} on ${(m.pages || []).join(', ') || 'a screen'}`).join('; ');
      if (!ms || !ms.rows.length) errors.push(`${ms ? 'Mode switches has no rows' : 'Missing section "## Mode switches"'}. The scripts saw ${modesSeen.length} mode(s) (${said}). Add one row for each: Mode, Where it is switched, Current mode always visible, Says what changes first, Confirms when it costs, hides data or goes live, Way back, Verdict.`);
      else {
        const loose = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        for (const m of modesSeen) {
          // "Live / Test", "Live or Test" and "Test and Live" name the same mode.
          const key = t => loose(t).split(' ').filter(w => w && !['or', 'and', 'vs', 'the'].includes(w)).sort().join(' ');
          const r = ms.rows.find(row => row[0] && (key(row[0]) === key(m.mode) || loose(row[0]).includes(loose(m.mode))));
          if (!r) { errors.push(`Mode switches: the scripts saw the mode "${m.mode}" (${(m.options || []).join(', ')}) on ${(m.pages || []).join(', ') || 'a screen'}, but it has no row here. Add it with the 4 questions answered.`); continue; }
          const verdict = cell(ms, r, 'verdict') || '';
          if (/^not a mode\W+\w+/i.test(verdict)) continue;
          const answers = [['visible', 'Current mode always visible'], ['what changes', 'Says what changes first'], ['confirm', 'Confirms when it costs, hides data or goes live'], ['way back', 'Way back']].map(([key, name]) => [name, cell(ms, r, key)]);
          for (const [name, v] of answers) if (!/^(yes|no|not needed|not verified)\b/i.test(v)) errors.push(`Mode switches "${r[0]}": "${name}" must start with Yes, No, Not needed or Not verified.`);
          const pid = verdict.match(/\bP\d{2,}\b/);
          if (!/^pass\b/i.test(verdict) && !pid && !/^not verified\W+\w+/i.test(verdict)) errors.push(`Mode switches "${r[0]}": the verdict must be Pass, the pain ID, "Not verified:" with the reason, or "Not a mode:" with the reason.`);
          if (answers.some(([, v]) => /^no\b/i.test(v)) && !pid) errors.push(`Mode switches "${r[0]}": a "No" is a pain with the lens "Mode switch". Write its pain ID as the verdict.`);
          if (pid && !ids.has(pid[0])) errors.push(`Mode switches "${r[0]}": ${pid[0]} is not in Pains.`);
        }
      }
    }
    // a verdict, and each has its before and after image.
    const rj = find(dir, 'recheck.json');
    if (rj) {
      let rc = null;
      try { rc = JSON.parse(readFileSync(rj, 'utf8')); } catch { errors.push('recheck.json is not valid JSON. Run recheck.mjs again.'); }
      if (rc) {
        if (!/^Re-check of:\s*\S/im.test(md.split(/^## /m)[0])) errors.push('Header: this folder holds a re-check (recheck.json). Add the line "Re-check of: <the earlier audit folder> · <N> of <M> fixed, <K> new".');
        const open = (rc.pains || []).filter(x => !/^(fixed|partly fixed|still there)$/i.test(x.verdict || ''));
        if (open.length) errors.push(`Re-check: ${open.map(x => x.id).join(', ')} ${open.length === 1 ? 'has' : 'have'} no verdict yet. Look at each before and after pair, then run recheck.mjs again with --verdicts "${open[0].id}=Fixed" (Fixed, Partly fixed or Still there).`);
        for (const x of rc.pains || []) if (!x.image || !existsSync(join(dirname(rj), x.image))) errors.push(`Re-check ${x.id}: the before and after image is missing${x.image ? ` (${x.image})` : ''}. Run recheck.mjs again.`);
        const rcText = (sections['Re-check'] || []).join('\n');
        if (!sections['Re-check']) errors.push('Missing section "## Re-check". Copy the table from recheck.md: one row per earlier pain with its verdict (Fixed, Partly fixed or Still there), before and after.');
        else for (const id of (rc.pains || []).map(x => x.id)) if (!new RegExp(`\\b${id}\\b`).test(rcText)) errors.push(`Re-check: ${id} from the earlier audit has no row. Copy it from recheck.md.`);
      }
    }
    // Mid-load screenshots: a screen the crawl saw still changing cannot carry a claim on its own.
    const cj = find(dir, 'crawl.json');
    if (cj) {
      let unsettled = [];
      try { unsettled = JSON.parse(readFileSync(cj, 'utf8')).unsettled || []; } catch {}
      for (const r of pains.rows) for (const sid of unsettled) {
        if (new RegExp(`\\b${sid}-(desktop|phone)\\.png`).test(cell(pains, r, 'where'))) errors.push(`Pains ${r[0]}: ${sid} was still loading when the crawl saved it. Cite a screenshot taken after the page settled, unless the loading state is the pain.`);
      }
    }
  }

  const lb = sections['Left behind'] || [];
  if (sections['Left behind'] && !table(lb).rows.length && !/nothing/i.test(lb.join('\n'))) errors.push('Left behind: list what you created or changed in the app or folder, or write "Nothing".');

  const nv = (sections['Not verified'] || []).filter(l => /^\s*[-*]\s+\S/.test(l));
  if (!nv.length) errors.push('Not verified: list what you could not check (or write "- Nothing: every check ran").');
  return errors;
}

// A complete pain map that passes the gate. The self-test and the repo tests start from it.
export function samplePainMap() {
  return `# Pain map: Demo
Audited: 2026-10-23 · Screens in scope: 2 · Tasks walked: 3 · Controls opened: 12 of 14 · Reviewers: 1 · Method: crawl
Phone coverage: 1 of 1 in-scope screens · Used as a user: no · Competitor research: live, checked 2026-10-23
Scope: booking
Out of scope: admin
Context used: none given

## Project brief
- What it is: A booking page for a small hair salon
- Who it's for: Local clients who book on their phone, and the owner who runs the calendar
- Main promise: Book a visit in under a minute, without calling
- Launch stage: live (the owner said so in the chat)
- Signature elements: none found
- Core jobs: Book a visit; Find prices; Cancel or move a booking
- Sources: the landing page and the app's own copy

| Screen | The moment it serves |
|---|---|
| Home | Before booking: see what is offered and start |

## First impression
It reads as a calm booking tool, but four equal stat cards compete with the booking button. One clear focal point would help most.
| Area | Score (1-5) | Why |
|---|---|---|
| T1 Area | 3 | fine but plain here |
| T2 Area | 3 | fine but plain here |
| T3 Area | 3 | fine but plain here |
| T4 Area | 3 | fine but plain here |
| T5 Area | 3 | fine but plain here |
| T6 Area | 3 | fine but plain here |
| T7 Area | 3 | fine but plain here |
| T8 Area | 3 | fine but plain here |
| T9 Area | 3 | fine but plain here |

## Category conventions
Leaders compared: Calendly, Booksy, Square Appointments (what local salons use)
| Area | Kind | What the leaders do | This app | Source | Verdict |
|---|---|---|---|---|---|
| Sign in | Where it sits | Google sign-in on the first screen | Email only | https://example.com/leader-a/help/sign-in (checked 2026-10-23) | P02 |
| First step | Where it sits | Pick a time first | Pick a time first | https://example.com/leader-a/help/book (checked 2026-10-23) | Matches |
| Price | Where it sits | Shown before booking | Shown before booking | https://example.com/leader-b/pricing (checked 2026-10-23) | Matches |
| Cancel | Where it sits | Link in email | Link in email | from knowledge, not checked today | Matches |
| Reminders | How it works | Set once per account: text and email | Set once per account: email | https://example.com/leader-b/help/reminders (checked 2026-10-23) | Differs on purpose: owner's clients prefer email |
| Search | Where it sits | Search by service | Search by service | from knowledge, not checked today | Matches |
| Reschedule | How it works | A draft of the new time, then Confirm | Changes at once, no confirm | https://example.com/leader-c/help/reschedule (checked 2026-10-23) | P01 |
| Booking page | How it works | Owners start from a template | Owners start from a template | https://example.com/leader-a/help/templates (checked 2026-10-23) | Matches |
| Pick a service | How it works | A button on every page | A button on every page | from knowledge, not checked today | Matches |
| Booking on phone | How it works | One step per screen | One step per screen | from knowledge, not checked today | Matches |

## Screens
| Screen | Job | Primary action | Actions | States seen | Screenshot | AI features |
|---|---|---|---|---|---|---|
| Home | Start | Book | 4 | default | screens/home-1280.png, screens/home-390.png | none |

## Task walks
| Task | Business goal | Steps | Screens | Dead ends | Where it broke |
|---|---|---|---|---|---|
| Book a visit | Revenue | 9 | 4 | 1 | Step 4 |
| Find prices | Trust | 3 | 1 | 0 | none |
| Cancel | Retention | 5 | 2 | 1 | My bookings |

## Keeps
| ID | Keep | Why it works | Where | Convention |
|---|---|---|---|---|
| K1 | Price table | Clear | Services | Price (Category conventions) |
| K2 | Steps | Clear | Book | First step (Category conventions) |
| K3 | Hours | Clear | Contact | Opening hours in the footer, as on most local business sites |

## Pains
| ID | What happens | Where (screens + screenshot) | Who | Heuristic or lens | Severity (1-4) | Cause | Source |
|---|---|---|---|---|---|---|---|
| P01 | Rule shown late | Book step 4, screens/book-1280.png | Owners | H5 | 4 | rules or prerequisites | Found |
| P02 | No phone nav | Header, screens/home-390.png | Phone users | H3 | Blocker | layout | Found, by 2 of 2 reviewers |

## Missing
| Page or job | Why it matters | Pain ID (if it blocks a task) |
|---|---|---|
| 404 | Lost users | |

### What leaders have that this app doesn't
| Feature | Leaders that have it | Pain ID |
|---|---|---|
| Add to calendar after booking | Leader A (https://example.com/leader-a/help/calendar), Leader B (https://example.com/leader-b/help/calendar) | |

## Fix map
| ID | Fix A | Fix B | Chosen | Principle | Test that proves it | Impact | Confidence | Effort | Score | Now / Next / Later |
|---|---|---|---|---|---|---|---|---|---|---|
| P01 | Warn late | Block early | B | Prevent errors | Earliest slot is valid | 5 | 5 | 2 | 12.5 | Now |
| P02 | Menu | Tab bar | A | Exit always | Menu opens at 390 | 5 | 4 | 2 | 10 | Next |

## Themes
| Theme | Pain IDs |
|---|---|
| Book with confidence | P01 |

## Not verified
- Screen reader behavior
- How features behave when used (switches, sending, results)

## Left behind
- Nothing: no test data was created
`;
}

function selfTest() {
  const good = samplePainMap();
  const bad = good
    .replace('| P02 | No phone nav | Header, screens/home-390.png | Phone users | H3 | Blocker | layout | Found, by 2 of 2 reviewers |', '| P01 | No phone nav | Header | Phone users |  | High | navigation | Guess |')
    .replace('| B | Prevent errors | Earliest slot is valid |', '| B |  |  |')
    .replace('Reviewers: 1', 'Reviewer count: 1')
    .replace('- Screen reader behavior', '')
    .replace('| P01 | Rule shown late |', '| P01 | Rule shown late; no Back button. Users lose work. Cancel wipes it. |')
    .replace('| 404 | Lost users | |', '')
    .replace('- Nothing: no test data was created', '')
    .replace('| T9 Area | 3 | fine but plain here |', '')
    .replace('| T8 Area | 3 | fine but plain here |', '| T8 Area | 7 | x |')
    .replace('Controls opened: 12 of 14 · ', '')
    .replace('Phone coverage: 1 of 1 in-scope screens · Used as a user: no · Competitor research: live, checked 2026-10-23\n', '')
    .replace('screens/home-1280.png, screens/home-390.png |', 'screens/home-1280.png |')
    .replace('Differs on purpose: owner\'s clients prefer email |', 'Different |')
    .replace('| Search | Where it sits | Search by service | Search by service | from knowledge, not checked today | Matches |', '')
    .replace('It reads as a calm booking tool, but four equal stat cards compete with the booking button. One clear focal point would help most.', '');
  // Folder checks: an undecided visual lead, a lead pointing at a missing pain, a vague rejection,
  // and a pain that cites a screenshot the crawl saved mid-load.
  const d = mkdtempSync(join(tmpdir(), 'gate-'));
  for (const sub of ['screens', 'visual', 'samples']) mkdirSync(join(d, sub));
  for (const f of ['screens/home-1280.png', 'screens/book-1280.png', 'screens/home-390.png', 'screens/s05-desktop.png']) writeFileSync(join(d, f), '');
  writeFileSync(join(d, 'visual/visual.json'), JSON.stringify({ leads: [{ id: 'V01' }, { id: 'V02' }, { id: 'V03' }, { id: 'V04' }] }));
  writeFileSync(join(d, 'samples/samples.json'), JSON.stringify({ leads: [{ id: 'R01' }] }));
  writeFileSync(join(d, 'screens/crawl.json'), JSON.stringify({ unsettled: ['s05'] }));
  const ledger = '\n## Script leads\n| Lead | Check | Decision |\n|---|---|---|\n| V01 | pill | P01 |\n| V02 | gap | Rejected: the gap holds a chart that loads later |\n| V03 | menu | P09 |\n';
  const withDir = check(good.replace('Book step 4, screens/book-1280.png', 'Book step 4, screens/s05-desktop.png') + ledger.replace('| V02 | gap | Rejected: the gap holds a chart that loads later |', '| V02 | gap | Rejected: fine |'), d);
  const dirExpect = ['V04, R01 not decided', 'P09 is not in Pains', 'V02: decision must be', 's05 was still loading'];
  const dirMissed = dirExpect.filter(e => !withDir.some(x => x.includes(e)));
  const dirGood = check(good + ledger.replace('| V03 | menu | P09 |', '| V03 | menu | P02 |\n| V04 | count | Rejected: the badge counts all drafts, as labeled |\n| R01 | media | P01 |'), d);
  console.log(dirMissed.length === 0 ? `PASS  folder checks caught all ${dirExpect.length} problems` : `FAIL  folder checks missed: ${dirMissed.join(', ')}`);
  console.log(dirGood.length === 0 ? 'PASS  a complete ledger passes' : `FAIL  complete ledger: ${dirGood.join(' | ')}`);
  // Phone coverage: a wrong count fails, a missing 390 file fails, and a screen named in Not verified passes.
  const twoScreens = good.replace('| Home | Start | Book | 4 | default | screens/home-1280.png, screens/home-390.png |', '| Home | Start | Book | 4 | default | screens/home-1280.png, screens/home-390.png |\n| Admin | Manage | Add | 9 | default | screens/admin-1280.png |')
    .replace('| Home | Before booking: see what is offered and start |', '| Home | Before booking: see what is offered and start |\n| Admin | After hours: the owner manages the calendar |');
  const cov = [
    ['a screen with no 390 screenshot fails', check(twoScreens.replace('Phone coverage: 1 of 1', 'Phone coverage: 1 of 2')).some(e => e.includes('"Admin": has no 390 screenshot'))],
    ['a screen named in Not verified passes', check(twoScreens.replace('Phone coverage: 1 of 1', 'Phone coverage: 1 of 2').replace('- Screen reader behavior', '- Screen reader behavior\n- Admin at 390 wide: the page needs a role this account does not have')).length === 0],
    ['a wrong coverage count fails', check(good.replace('Phone coverage: 1 of 1', 'Phone coverage: 6 of 6')).some(e => e.includes('Write "Phone coverage: 1 of 1'))],
    ['a 390 screenshot that is not on disk fails', check(good.replace('screens/home-390.png |', 'screens/gone-390.png |'), d).some(e => e.includes('gone-390.png does not exist'))],
  ];
  // Used as a user: yes needs a count and a Left behind list; no needs the Not verified line; and the
  // header may not say no when the scripts recorded owner-approved actions.
  const yes = good.replace('Used as a user: no', 'Used as a user: yes (3 actions)');
  const listed = yes.replace('- Nothing: no test data was created', '| Where | What I created or changed | Removed? |\n|---|---|---|\n| The app | Test message "ShipRight test" in a new chat | no, delete it from the chat list |\n| The app | Switches Web search and Images flipped and turned back | yes |');
  const d3 = mkdtempSync(join(tmpdir(), 'gate-use-'));
  for (const sub of ['screens', 'walks', 'walks/send']) mkdirSync(join(d3, sub));
  for (const f of ['screens/home-1280.png', 'screens/book-1280.png', 'screens/home-390.png']) writeFileSync(join(d3, f), '');
  writeFileSync(join(d3, 'walks/send/walk.json'), JSON.stringify({ used_actions: [{ step: 1 }, { step: 2 }], leads: [{ id: 'W-send-1' }] }));
  const dCost = mkdtempSync(join(tmpdir(), 'gate-cost-'));
  for (const sub of ['screens', 'walks', 'walks/hd', 'explore']) mkdirSync(join(dCost, sub));
  for (const f of ['screens/home-1280.png', 'screens/book-1280.png', 'screens/home-390.png']) writeFileSync(join(dCost, f), '');
  writeFileSync(join(dCost, 'walks/hd/walk.json'), JSON.stringify({ used_actions: [{ step: 1 }, { step: 2 }, { step: 3 }], leads: [], spend: { spent: [], held: [{ step: 4, target: 'Generate HD', why: 'it costs 30 credits, over the limit' }] } }));
  writeFileSync(join(dCost, 'explore/explore.json'), JSON.stringify({ leads: [], use: { ask_owner: [{ name: 'HD previews (5 credits each)' }] } }));
  cov.push(
    ['used: yes with nothing in Left behind fails', check(yes).some(e => e.includes('Left behind lists nothing'))],
    ['used: yes with a count and a list passes', check(listed).length === 0],
    ['used: yes without a count fails', check(listed.replace('yes (3 actions)', 'yes')).some(e => e.includes('must give the count'))],
    ['used: no without the Not verified line fails', check(good.replace('- How features behave when used (switches, sending, results)\n', '')).some(e => e.includes('How features behave when used'))],
    ['a step held for its cost and not named in Not verified fails', check(listed, dCost).some(e => e.includes('Held for its cost: "Generate HD"'))],
    ['a setting held for its cost and not named in Not verified fails', check(listed, dCost).some(e => e.includes('Held for its cost: "HD previews (5 credits each)"'))],
    ['held costs named in Not verified, with the answer, pass', check(listed.replace('- Screen reader behavior', '- Screen reader behavior\n- Generate HD: not run. It costs 30 credits, over the limit of 10, and the owner said no\n- HD previews (5 credits each): not changed. It shows a cost and the owner said no'), dCost).length === 0],
    ['used: no fails when a walk recorded owner-approved steps', check(good, d3).some(e => e.includes('the scripts flipped switches or ran owner-approved steps (2 action(s))'))],
    ['a result lead from a walk must be decided', check(listed + '\n## Script leads\n| Lead | Check | Decision |\n|---|---|---|\n', d3).some(e => e.includes('W-send-1 not decided'))],
    ['a decided walk lead passes', check(listed + '\n## Script leads\n| Lead | Check | Decision |\n|---|---|---|\n| W-send-1 | media | P01 |\n', d3).length === 0],
    ['option picks count as actions (new in 0.9)', (() => { const d = mkdtempSync(join(tmpdir(), 'gate-opt-')); for (const sub of ['screens', 'explore']) mkdirSync(join(d, sub)); for (const f of ['screens/home-1280.png', 'screens/book-1280.png', 'screens/home-390.png']) writeFileSync(join(d, f), ''); writeFileSync(join(d, 'explore/explore.json'), JSON.stringify({ leads: [], use: { switches_flipped: 2, option_picks: 3 } })); return check(listed.replace('yes (3 actions)', 'yes (5 actions)'), d).length === 0 && check(listed.replace('yes (3 actions)', 'yes (4 actions)'), d).some(e => e.includes('the scripts recorded 5')); })()],
    ['a dialog a script closed must be named in Left behind (new in 0.9)', (() => { const d = mkdtempSync(join(tmpdir(), 'gate-dlg-')); for (const sub of ['screens', 'visual']) mkdirSync(join(d, sub)); for (const f of ['screens/home-1280.png', 'screens/book-1280.png', 'screens/home-390.png']) writeFileSync(join(d, f), ''); writeFileSync(join(d, 'visual/visual.json'), JSON.stringify({ leads: [], dialogs_closed: [{ page: '/', dialog: "What's new", how: 'Escape' }] })); return check(good, d).some(e => e.includes('closed a dialog that covered a page ("What\'s new" with Escape)')) && check(good.replace('- Nothing: no test data was created', '- Closed the "What\'s new" dialog with Escape. Nothing else: no test data was created'), d).length === 0; })()],
  );
  // The use-it question is waited for: "not answered" passes only when the session was unattended. A yes
  // with limits quotes the owner, and the header may not hide limits that use-limits.json holds.
  const limited = listed.replace('yes (3 actions)', 'yes with limits: "yes, but leave the image tools off" (3 actions)');
  const d5 = mkdtempSync(join(tmpdir(), 'gate-limits-'));
  mkdirSync(join(d5, 'screens'));
  for (const f of ['screens/home-1280.png', 'screens/book-1280.png', 'screens/home-390.png']) writeFileSync(join(d5, f), '');
  writeFileSync(join(d5, 'use-limits.json'), JSON.stringify({ answer: 'yes with limits', owner_words: 'Yes, but leave the image tools off.', held: [{ action: 'turn on the image tools', match: ['images'] }] }));
  cov.push(
    ['used: "not answered" without "unattended" fails', check(good.replace('Used as a user: no', 'Used as a user: not answered')).some(e => e.includes('stop and wait for the owner'))],
    ['used: "not answered (unattended)" passes', check(good.replace('Used as a user: no', 'Used as a user: not answered (unattended)')).length === 0],
    ['used: "not answered (unattended)" still needs the Not verified line', check(good.replace('Used as a user: no', 'Used as a user: not answered (unattended)').replace('- How features behave when used (switches, sending, results)\n', '')).some(e => e.includes('How features behave when used'))],
    ['used: yes with limits, quoted and counted, passes', check(limited, d5).length === 0],
    ['used: yes with limits without the owner\'s words fails', check(listed.replace('yes (3 actions)', 'yes with limits (3 actions)')).some(e => e.includes('must quote the owner'))],
    ['used: a plain yes fails when use-limits.json holds actions back', check(listed, d5).some(e => e.includes('holds back 1 action(s)'))],
    ['used: yes with limits must quote the words in use-limits.json', check(limited.replace('leave the image tools off', 'do whatever you like'), d5).some(e => e.includes('exactly as they stand in use-limits.json'))],
  );
  // A hold the audit added itself is not the owner's limit (new in 0.11.1): a plain yes passes with it,
  // and "yes with limits" is refused when the owner set none.
  const d5a = mkdtempSync(join(tmpdir(), 'gate-audit-hold-'));
  mkdirSync(join(d5a, 'screens'));
  for (const f of ['screens/home-1280.png', 'screens/book-1280.png', 'screens/home-390.png']) writeFileSync(join(d5a, f), '');
  writeFileSync(join(d5a, 'use-limits.json'), JSON.stringify({ answer: 'yes', owner_words: 'Yes, go ahead.', held: [{ action: 'type the Pro passcode', match: ['passcode'], held_by: 'audit', rule: 'a passcode is typed at most once' }] }));
  cov.push(
    ['used: a plain yes passes when the only hold is the audit\'s own (new in 0.11.1)', check(listed, d5a).length === 0],
    ['mode switches: a mode components.mjs revealed needs its row, and its option picks count as actions (new in 0.11.1)', (() => { const dm = mkdtempSync(join(tmpdir(), 'gate-reveal-')); for (const sub of ['screens', 'components']) mkdirSync(join(dm, sub)); for (const f of ['screens/home-1280.png', 'screens/book-1280.png', 'screens/home-390.png']) writeFileSync(join(dm, f), ''); writeFileSync(join(dm, 'components/components.json'), JSON.stringify({ leads: [], checked: [], modes: [{ mode: 'Free / Pro', options: ['Free', 'Pro'], pages: ['/'] }], use: { fields_typed: 0, options_picked: 4 } })); const errs = check(listed, dm); return errs.some(e => e.includes('"Free / Pro"') || e.includes('Mode switches')) && errs.some(e => e.includes('the scripts recorded 4')); })()],
    ['used: "yes with limits" fails when the owner set no limit and the holds are the audit\'s (new in 0.11.1)', check(listed.replace('yes (3 actions)', 'yes with limits: "Yes, go ahead." (3 actions)'), d5a).some(e => e.includes("are the audit's own"))],
  );
  // Item lifecycles: an item seen in 3 or more states needs the table, with a row per state. A Keep about
  // the actions on an item must point to a lifecycle row that passed all 4 questions.
  const d6 = mkdtempSync(join(tmpdir(), 'gate-life-'));
  for (const sub of ['screens', 'visual']) mkdirSync(join(d6, sub));
  for (const f of ['screens/home-1280.png', 'screens/book-1280.png', 'screens/home-390.png']) writeFileSync(join(d6, f), '');
  writeFileSync(join(d6, 'visual/visual.json'), JSON.stringify({ leads: [], item_states: [{ item: 'Projects', states: ['Editing', 'Ready', 'Rendering'], pages: ['/projects'] }] }));
  const lifeTable = '\n## Item lifecycles\n| ID | Item | State | Actions shown | Verdict |\n|---|---|---|---|---|\n| LC01 | Project | Editing | Continue editing, Delete | Pass |\n| LC02 | Project | Rendering | Cancel render | Pass |\n| LC03 | Project | Ready | Publish, Schedule, Edit | P01: Q1 |\n';
  const cardKeep = good.replace('| K2 | Steps | Clear | Book |', '| K2 | Card buttons fit each state | One clear action per card | Projects |');
  cov.push(
    ['lifecycle: an item in 3 or more states with no Item lifecycles table fails', check(good, d6).some(e => e.includes('Missing section "## Item lifecycles"') && e.includes('Editing, Ready, Rendering'))],
    ['lifecycle: a row for every state passes', check(good + lifeTable, d6).length === 0],
    ['lifecycle: a state with no row fails', check(good + lifeTable.replace(/\| LC02 .*\n/, ''), d6).some(e => e.includes('Add a row for: Rendering'))],
    ['lifecycle: a vague verdict fails', check(good + lifeTable.replace('| Cancel render | Pass |', '| Cancel render | Looks fine |'), d6).some(e => e.includes('LC02: the verdict must be Pass'))],
    ['lifecycle: a Keep about card actions that cites no lifecycle row fails', check(cardKeep + lifeTable, d6).some(e => e.includes('Keeps K2: this Keep is about the actions on an item'))],
    ['lifecycle: a Keep that cites rows that passed all 4 questions passes', check(cardKeep.replace('| One clear action per card |', '| One clear action per card (LC01, LC02) |') + lifeTable, d6).length === 0],
    ['lifecycle: a Keep that cites a row that failed a question fails', check(cardKeep.replace('| One clear action per card |', '| One clear action per card (LC03) |') + lifeTable, d6).some(e => e.includes('LC03 did not pass all 4 lifecycle questions'))],
    ['lifecycle: a Keep that cites a row that does not exist fails', check(cardKeep.replace('| One clear action per card |', '| One clear action per card (LC09) |') + lifeTable, d6).some(e => e.includes('LC09 is not a row in Item lifecycles'))],
    ['lifecycle: no staged items and no item Keep, no table needed', check(good, d).filter(e => /lifecycle/i.test(e)).length === 0],
  );
  // Competitor research: fewer than 10 rows, no Source column and no how-it-works rows each fail. A table
  // that has them passes (the good pain map above). Without a web tool, "from knowledge" must say so.
  const conv = good.split('## Category conventions')[1].split('## Screens')[0];
  const swapConv = f => good.replace(conv, f(conv));
  const dropCol = (t, n) => t.split('\n').map(l => { if (!l.startsWith('|')) return l; const c = l.split('|'); c.splice(n + 1, 1); return c.join('|'); }).join('\n');
  const fromKnowledge = swapConv(t => t.replace(/https:\/\/example\.com\S* \(checked 2026-10-23\)/g, 'from knowledge, not checked today'));
  cov.push(
    ['conventions: fewer than 10 rows fails', check(swapConv(t => t.replace(/\| Booking on phone .*\n/, ''))).some(e => e.includes('Compare at least 10'))],
    ['conventions: no Source column fails', check(swapConv(t => dropCol(t, 4))).some(e => e.includes('add a "Source" column'))],
    ['conventions: no how-it-works rows fails', check(swapConv(t => t.replace(/\| How it works \|/g, '| Where it sits |'))).some(e => e.includes('0 row(s) about how something works'))],
    ['conventions: with a web tool, too few linked sources fails', check(fromKnowledge).some(e => e.includes('0 of 10 row(s) have a linked Source'))],
    ['conventions: from knowledge passes only when the header says there is no web tool', check(fromKnowledge.replace('Competitor research: live, checked 2026-10-23', 'Competitor research: from knowledge, no web tool').replace(/Leader A \(https[^)]*\), Leader B \(https[^)]*\)/, 'Leader A, Leader B')).length === 0],
    ['conventions: a vague research line fails', check(good.replace('Competitor research: live, checked 2026-10-23', 'Competitor research: from knowledge')).some(e => e.includes('must read "live, checked'))],
    ['missing: no "What leaders have" part fails', check(good.replace(/### What leaders have[\s\S]*?\n\n/, '\n')).some(e => e.includes('What leaders have that this app doesn'))],
    ['missing: a leader with no link fails when research is live', check(good.replace(/Leader A \(https[^)]*\), Leader B \(https[^)]*\)/, 'Leader A, Leader B')).some(e => e.includes('name the leaders and link the page'))],
  );
  // Owner rules: when owner-rules.md sits in the audit folder, the section is required and quotes must be real.
  const d4 = mkdtempSync(join(tmpdir(), 'gate-rules-'));
  mkdirSync(join(d4, 'screens'));
  for (const f of ['screens/home-1280.png', 'screens/book-1280.png', 'screens/home-390.png']) writeFileSync(join(d4, f), '');
  writeFileSync(join(d4, 'owner-rules.md'), '# Owner rules\n\n| # | Kind | Quote | File and line |\n| --- | --- | --- | --- |\n| O01 | rule | "Cards always sit 16px apart, on every screen." | DESIGN.md:5 |\n| O02 | decision | "The greeting is blunt on purpose. Keep it: "Back again? Fine."" | DESIGN.md:10 |\n\n## Skipped on purpose (benchmark fairness)\n\n- current-complaints.md: its name says it may list the owner\'s current complaints. Not opened.\n');
  const ruled = good.replace('Context used: none given', 'Context used: DESIGN.md (owner rules); skipped current-complaints.md (may list current complaints)')
    .replace('| P01 | Rule shown late | Book step 4, screens/book-1280.png | Owners | H5 |', '| P01 | Cards sit 28px apart | Book step 4, screens/book-1280.png | Owners | Owner rule: "Cards always sit 16px apart, on every screen." |');
  const respected = '\n## Owner decisions respected\n| What the app does | Owner\'s words | File and line | What it differs from |\n|---|---|---|---|\n| The greeting says "Back again? Fine." | "The greeting is blunt on purpose. Keep it: "Back again? Fine."" | DESIGN.md:10 | Leaders greet warmly |\n';
  cov.push(
    ['owner rules: the section is required when owner-rules.md exists', check(ruled, d4).some(e => e.includes('Missing section "## Owner decisions respected"'))],
    ['owner rules: a rule break as a pain with an Owner rule lens, and a respected decision, pass', check(ruled + respected, d4).length === 0],
    ['owner rules: "None" with a reason passes', check(ruled + '\n## Owner decisions respected\nNone: nothing in the app differs from the leaders in a way the owner chose.\n', d4).length === 0],
    ['owner rules: an invented quote in a lens fails', check(ruled.replace('Cards always sit 16px apart, on every screen.', 'Cards should feel airy and light.') + respected, d4).some(e => e.includes('must quote the rule exactly'))],
    ['owner rules: an invented quote in a respected decision fails', check(ruled + respected.replace('The greeting is blunt on purpose. Keep it:', 'We like a rude greeting:'), d4).some(e => e.includes('quote the owner\'s words exactly'))],
    ['owner rules: a skipped complaints file must be named', check(ruled.replace('; skipped current-complaints.md (may list current complaints)', '') + respected, d4).some(e => e.includes('skipped current-complaints.md without opening it'))],
    ['owner rules: no owner-rules.md, no section needed', check(good, d).filter(e => /owner/i.test(e)).length === 0],
  );
  // New in 0.10. Keeps are guesses too: a "no convention" Keep quotes the on-screen how-to line.
  const newKeep = good.replace('| K2 | Steps | Clear | Book | First step (Category conventions) |', '| K2 | AI cut list | One click cuts or keeps a line | Editor | no convention |');
  const aiScreen = good.replace('screens/home-1280.png, screens/home-390.png | none |', 'screens/home-1280.png, screens/home-390.png | Auto-cut, Draft reply |');
  const aiTable = '\n## AI choices\n| Feature | What it decides | Can the user change it | At what level | Can add their own |\n|---|---|---|---|---|\n| Auto-cut | Which lines of the transcript to cut | Yes | A word or a line | Yes: select any text and cut it |\n| Draft reply | The whole reply text | No: P01 | The whole draft only | No: P01 |\n';
  const lowTaste = good.replace('| T5 Area | 3 | fine but plain here |', '| T5 Area | 2 | fine but plain here |').replace('| T8 Area | 3 | fine but plain here |', '| T8 Area | 2 | fine but plain here |').replace('| T9 Area | 3 | fine but plain here |', '| T9 Area | 3 | fine but plain here |');
  const dirWith = (files) => { const x = mkdtempSync(join(tmpdir(), 'gate-v10-')); for (const sub of ['screens', 'visual', 'before-after']) mkdirSync(join(x, sub)); for (const f of ['screens/home-1280.png', 'screens/book-1280.png', 'screens/home-390.png']) writeFileSync(join(x, f), ''); for (const [f, v] of Object.entries(files)) writeFileSync(join(x, f), typeof v === 'string' ? v : JSON.stringify(v)); return x; };
  const dPhone = dirWith({ 'screens/crawl.json': { device_features: [{ feature: 'camera', screens: ['s02'], signals: ['a "Record" button'], quality: ['1080p 60fps', '720p 30fps'], try: 'record 30 seconds' }] } });
  const phoneLine = '- Screen reader behavior\n\n### Test on a real phone\n\n- Camera (Record on s02): record 30 seconds at 1080p 60fps on a real phone, then play it back';
  const dOut = dirWith({ 'visual/visual.json': { leads: [], not_followed: [{ host: 'signin.fake-provider.test', path: '/oauth/authorize', from: '/', note: 'leads to signin.fake-provider.test sign-in, not followed' }] } });
  const rcJson = verdict => ({ pains: [{ id: 'P01', verdict: 'Fixed', image: 'before-after/P01-rule.png' }, { id: 'P02', verdict, image: 'before-after/P02-nav.png' }], new: [] });
  const dRe = dirWith({ 'recheck.json': rcJson('Still there'), 'before-after/P01-rule.png': '', 'before-after/P02-nav.png': '' });
  const dReOpen = dirWith({ 'recheck.json': rcJson('Decide'), 'before-after/P01-rule.png': '', 'before-after/P02-nav.png': '' });
  const reHead = good.replace('Scope: booking', 'Re-check of: docs/shipright/audits/2026-10-01-demo · 1 of 2 fixed, 0 new\nScope: booking');
  const reTable = '\n## Re-check\n| Pain | Verdict | Before | After |\n|---|---|---|---|\n| P01 | Fixed | before-after/P01-rule.png | before-after/P01-rule.png |\n| P02 | Still there | before-after/P02-nav.png | before-after/P02-nav.png |\n';
  cov.push(
    ['keeps: a "no convention" Keep that quotes no how-to line fails (new in 0.10)', check(newKeep).some(e => e.includes('Keeps K2: this Keep is marked "no convention"'))],
    ['keeps: a "no convention" Keep that quotes the on-screen how-to line passes', check(newKeep.replace('| Editor | no convention |', '| Editor | no convention. How to use: "Click a line to cut or keep it" |')).length === 0],
    ['keeps: a Keeps table with no Convention column fails', check(good.replace('| ID | Keep | Why it works | Where | Convention |', '| ID | Keep | Why it works | Where | Notes |')).some(e => e.includes('Keeps: add a "Convention" column'))],
    ['ai: an AI feature named in Screens with no AI choices table fails', check(aiScreen).some(e => e.includes('Missing section "## AI choices"') && e.includes('Auto-cut, Draft reply'))],
    ['ai: a row for every AI feature passes', check(aiScreen + aiTable).length === 0],
    ['ai: an AI feature with no row fails', check(aiScreen + aiTable.replace(/\| Draft reply .*\n/, '')).some(e => e.includes('"Draft reply", but it has no row'))],
    ['ai: a "No" with no pain ID fails', check(aiScreen + aiTable.replace('| No: P01 | The whole draft only | No: P01 |', '| No | The whole draft only | No |')).some(e => e.includes('a "No" or "Partly" is a pain with the lens "AI control"'))],
    ['ai: a pain ID that is not in Pains fails', check(aiScreen + aiTable.replace(/P01/g, 'P77')).some(e => e.includes('P77 is not in Pains'))],
    ['ai: Screens with no AI features column fails', check(good.replace('| Screenshot | AI features |', '| Screenshot | Extra |')).some(e => e.includes('add an "AI features" column'))],
    ['ai: every screen "none", no table needed', check(good).filter(e => /AI choices/.test(e)).length === 0],
    ['taste: 3 or more scores of 3 or less need no pains of their own', check(lowTaste).length === 0 && !/Taste: T/.test(lowTaste.split('## Pains')[1].split('## ')[0])],
    ['phone: device features with no "Test on a real phone" part fail', check(good, dPhone).some(e => e.includes('add the part "Test on a real phone"') && e.includes('camera'))],
    ['phone: the part must name the quality setting the app offers', check(good.replace('- Screen reader behavior', '- Screen reader behavior\n\n### Test on a real phone\n\n- Camera: record a clip on a real phone'), dPhone).some(e => e.includes('offers a quality setting for camera (1080p 60fps, 720p 30fps)'))],
    ['phone: a line that names the feature and the setting passes', check(good.replace('- Screen reader behavior', phoneLine), dPhone).length === 0],
    ['outside sign-in: a host a script did not follow must be named in Not verified', check(good, dOut).some(e => e.includes('leads to signin.fake-provider.test sign-in, not followed'))],
    ['outside sign-in: named in Not verified passes', check(good.replace('- Screen reader behavior', '- Screen reader behavior\n- Connect: leads to signin.fake-provider.test sign-in, not followed'), dOut).length === 0],
    ['re-check: the header line and the Re-check table are required', (e => e.some(x => x.includes('Add the line "Re-check of:')) && e.some(x => x.includes('Missing section "## Re-check"')))(check(good, dRe))],
    ['re-check: a verdict for every earlier pain, with its image, passes', check(reHead + reTable, dRe).length === 0],
    ['re-check: a pain still on "Decide" fails', check(reHead + reTable, dReOpen).some(e => e.includes('P02 has no verdict yet'))],
    ['re-check: an earlier pain with no row fails', check(reHead + reTable.replace(/\| P02 .*\n/, ''), dRe).some(e => e.includes('P02 from the earlier audit has no row'))],
    ['settings changed count as actions', (() => { const x = dirWith({}); mkdirSync(join(x, 'explore')); writeFileSync(join(x, 'explore/explore.json'), JSON.stringify({ leads: [], use: { switches_flipped: 1, option_picks: 0, settings_changed: 4 } })); return check(listed.replace('yes (3 actions)', 'yes (5 actions)'), x).length === 0 && check(listed, x).some(e => e.includes('the scripts recorded 5')); })()],
  );
  // New in 0.11. The Project brief is written before any judging and has all 5 parts.
  const briefPart = good.split('## Project brief')[1].split('## First impression')[0];
  const swapBrief = f => good.replace(briefPart, f(briefPart));
  cov.push(
    ['brief: a pain map with no Project brief fails (new in 0.11)', check(good.replace('## Project brief' + briefPart, '')).some(e => e.includes('Missing section "## Project brief"'))],
    ['brief: no "What it is" line fails', check(swapBrief(t => t.replace(/- What it is:.*\n/, ''))).some(e => e.includes('add the line "What it is:"'))],
    ['brief: no "Who it\'s for" line fails', check(swapBrief(t => t.replace(/- Who it's for:.*\n/, ''))).some(e => e.includes('add the line "Who it\'s for:"'))],
    ['brief: an empty "Main promise" fails', check(swapBrief(t => t.replace(/- Main promise:.*\n/, '- Main promise:\n'))).some(e => e.includes('"Main promise:": say'))],
    ['brief: 2 core jobs fail, 3 to 5 pass', check(swapBrief(t => t.replace('; Cancel or move a booking', ''))).some(e => e.includes('"Core jobs:": 2 job(s)')) && check(swapBrief(t => t.replace(/- Core jobs:.*\n/, '- Core jobs:\n  1. Book a visit\n  2. Find prices\n  3. Cancel a booking\n  4. Move a booking\n'))).length === 0],
    ['brief: 6 core jobs fail', check(swapBrief(t => t.replace('; Cancel or move a booking', '; Cancel; Move; Pay; Review'))).some(e => e.includes('"Core jobs:": 6 job(s)'))],
    ['brief: no moment table fails', check(swapBrief(t => t.replace(/\| Screen \| The moment[\s\S]*$/, '\n'))).some(e => e.includes('add the table "| Screen | The moment it serves |"'))],
    ['brief: a screen with no moment fails', check(swapBrief(t => t.replace('| Home | Before booking: see what is offered and start |', '| Prices | While choosing: compare services |'))).some(e => e.includes('No row (or an empty one) for: Home'))],
    ['brief: no Sources line fails', check(swapBrief(t => t.replace(/- Sources:.*\n/, ''))).some(e => e.includes('add the line "Sources:"'))],
    ['brief: no "Launch stage" line fails (new in 0.11.2)', check(swapBrief(t => t.replace(/- Launch stage:.*\n/, ''))).some(e => e.includes('add the line "Launch stage:"'))],
    ['brief: a launch stage that is not live, beta, preview or not sure fails', check(swapBrief(t => t.replace(/- Launch stage:.*\n/, '- Launch stage: soon\n'))).some(e => e.includes('say live, beta, preview or not sure'))],
    ['brief: no "Signature elements" line fails', check(swapBrief(t => t.replace(/- Signature elements:.*\n/, ''))).some(e => e.includes('add the line "Signature elements:"'))],
    ['launch checklist: a preview with no Launch checklist fails', check(swapBrief(t => t.replace(/- Launch stage:.*\n/, '- Launch stage: preview (the button says "Preview only")\n'))).some(e => e.includes('Missing section "## Launch checklist"'))],
    ['launch checklist: a preview with its checklist passes', check(swapBrief(t => t.replace(/- Launch stage:.*\n/, '- Launch stage: preview (the button says "Preview only")\n')) + '\n## Launch checklist\n- Signups: off on purpose now ("Preview only"), on at launch\n').length === 0],
  );
  // 0.11: components, mode switches, the slop count, the design system, backend and security, full keys.
  const dir11 = files => { const d = mkdtempSync(join(tmpdir(), 'gate-11-')); mkdirSync(join(d, 'screens')); for (const f of ['screens/home-1280.png', 'screens/book-1280.png', 'screens/home-390.png']) writeFileSync(join(d, f), ''); for (const [f, v] of Object.entries(files)) { mkdirSync(dirname(join(d, f)), { recursive: true }); writeFileSync(join(d, f), JSON.stringify(v)); } return d; };
  const dsLine = '3 card styles, 1 button style, 6 spacing values (1 off-system), 2 dropdown kinds (native and custom)';
  const lookOnly = 'This is not a penetration test. Nothing was attacked.';
  const backend = (line, verdict = 'Fine') => `\n## Backend and security (look only)\n\n${line}\n\n| Check | What was seen | Verdict |\n|---|---|---|\n| Security headers | Every header is set on the main page | ${verdict} |\n`;
  const fakeKey = ['sk', 'live', 'Zx8Kq2Lm9Tv4Rb7Yc3Nd6HcY'].join('_');
  const dSurf = dir11({ 'surface/surface.json': { leads: [] } }), dDs = dir11({ 'consistency/consistency.json': { leads: [], design_system: { summary: dsLine } } });
  cov.push(
    ['components: a kind of component components.mjs found needs its row (new in 0.11)', check(good, dir11({ 'components/components.json': { leads: [], checked: [{ component: 'Button', pages: ['/'], instances: 4, parts_missing: [], states_missing: [], leads: [] }] } })).some(e => e.includes('Missing section "## Components checked"'))],
    ['mode switches: a mode the scripts saw needs its row (new in 0.11)', check(good, dir11({ 'visual/visual.json': { leads: [], modes: [{ mode: 'Test mode', options: ['on', 'off'], pages: ['/settings'] }] } })).some(e => e.includes('Missing section "## Mode switches"'))],
    ['slop: T8 quotes the count the scripts made (new in 0.11)', check(good, dir11({ 'visual/visual.json': { leads: [], slop: { of: 10, signs: 5, hits: [], line: '5 of 10 slop signs: emoji used as icons' } } })).some(e => e.includes('First impression T8: the scripts counted 5 of 10 slop signs'))],
    ['design system: the summary line is quoted (new in 0.11)', check(good, dDs).some(e => e.includes('Missing section "## Design system"')) && check(good + `\n## Design system\n\n${dsLine}\n`, dDs).length === 0 && check(good + '\n## Design system\n\nA few card styles.\n', dDs).some(e => e.includes('quote the summary line'))],
    ['backend: the section is required when surface.mjs ran, with its line (new in 0.11)', check(good, dSurf).some(e => e.includes('Missing section "## Backend and security (look only)"')) && check(good + backend(lookOnly), dSurf).length === 0 && check(good + backend('We looked at the backend.'), dSurf).some(e => e.includes(`keep the line "${lookOnly}"`))],
    ['backend: a row needs a verdict', check(good + backend(lookOnly, ''), dSurf).some(e => e.includes('the verdict must be Fine, the pain ID'))],
    ['a key written in full fails, and the message shows 4 characters only (new in 0.11)', (() => { const e = check(good.replace('Rule shown late', `Rule shown late ${fakeKey}`)); return e.some(x => x.includes('A key or token stands in full') && x.includes('****6HcY')) && !e.join(' ').includes(fakeKey); })()],
    ['a masked key passes', check(good.replace('Rule shown late', 'Rule shown late ****6HcY')).length === 0],
  );
  const covFailed = cov.filter(([, pass]) => !pass).map(([name]) => name);
  console.log(covFailed.length === 0 ? `PASS  header, research, owner-rule, use-limit, lifecycle, 0.10 and 0.11 checks: ${cov.length} cases` : `FAIL  header, research, owner-rule, use-limit, lifecycle, 0.10 and 0.11 checks: ${covFailed.join(', ')}`);
  const g = check(good), b = check(bad);
  const expect = ['Controls opened:', 'Phone coverage:', 'Used as a user:', 'has no 390 screenshot', 'Competitor research:', 'verdict must be Matches', 'Compare at least 10', 'row for T9', 'T8: score must be', 'T8: say why', 'sentence verdict', 'duplicate ID', 'no screenshot path', 'heuristic or lens', 'severity "high"', 'cause "navigation"', 'source must start', 'need a principle', 'need a test', 'Reviewers:', 'Not verified', 'joins problems', 'sentences', 'Missing: no rows', 'Left behind'];
  const missing = expect.filter(e => !b.some(x => x.includes(e)));
  console.log(g.length === 0 ? 'PASS  good pain map passes' : `FAIL  good pain map: ${g.join(' | ')}`);
  console.log(missing.length === 0 ? `PASS  bad pain map caught all ${expect.length} problems` : `FAIL  bad pain map missed: ${missing.join(', ')}`);
  process.exit(g.length === 0 && missing.length === 0 && dirMissed.length === 0 && dirGood.length === 0 && covFailed.length === 0 ? 0 : 1);
}

// Compare as file URLs so this also runs on Windows (D:\\... vs file:///D:/...).
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const arg = process.argv[2];
  if (arg === '--self-test') selfTest();
  if (!arg || !existsSync(arg)) { console.error('usage: node <skill>/scripts/check-stage.mjs <pain-map.md> | --self-test'); process.exit(2); }
  const errors = check(readFileSync(arg, 'utf8'), dirname(arg));
  if (!errors.length) { console.log('PASS: the pain map meets the gate.'); process.exit(0); }
  console.log(`FAIL: ${errors.length} problem(s). Fix them and run this again.\n`);
  errors.forEach(e => console.log(`- ${e}`));
  process.exit(1);
}

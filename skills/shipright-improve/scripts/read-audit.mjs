// Shared by the improve scripts: read a finished audit folder and the improve folder. No browser, no writes
// to the audit. Not a command.
import { parse, auditText, auditFile } from '../../shipright-audit/scripts/findings.mjs';
import { normUrl } from '../../shipright-audit/scripts/browser.mjs';
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { imagesIn } from './images.mjs';

export const readJson = (file, fallback = null) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
export const readText = file => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };
export const isDir = p => { try { return statSync(p).isDirectory(); } catch { return false; } };
export const isFile = p => { try { return statSync(p).isFile(); } catch { return false; } };
export const loose = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// The words of a text in any script: an item on the page may be named in Arabic or Greek.
export const wordsOf = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const slugOf = t => loose(String(t).replace(/\([^)]*\)/g, ' ')).split(' ').slice(0, 6).join('-') || loose(t).replace(/ /g, '-') || 'screen';
export const WIDTHS = [1280, 390];
export const SEVERITY = { 4: 'Blocker', 3: 'Major', 2: 'Minor', 1: 'Polish' };
const IMAGE = /[\w./-]+\.(?:png|jpe?g|webp)\b/gi;

// A markdown file as "## Heading" sections, read the way the audit reads them.
export function readMd(text) {
  const { sections, table, header } = parse(text);
  const col = (t, name) => t.head.findIndex(h => h.includes(name));
  const cell = (t, row, name, fallback = -1) => { const i = col(t, name); return (i >= 0 ? row[i] : row[fallback]) || ''; };
  const find = re => Object.keys(sections).find(s => re.test(s));
  return { sections, table, header, col, cell, find };
}

// The name without what stands in brackets: "Script editor (first screen)" is "script editor".
const plainName = n => loose(String(n).replace(/\([^)]*\)/g, ' ')) || loose(n);
// Is this name one of the words of the text? Whole words only: "Home" is not in "Homework".
const names = (text, name) => !!name && ` ${loose(text)} `.includes(` ${name} `);
const widthOf = path => (/iphone/i.test(path) ? null : /(?:^|[^0-9])390(?:[^0-9]|$)|phone/i.test(basename(path)) ? 390 : /(?:^|[^0-9])1280(?:[^0-9]|$)|desktop/i.test(basename(path)) ? 1280 : null);
const pathOf = u => { try { const x = new URL(normUrl(new URL(String(u), 'http://local').href)); return x.pathname.replace(/\/index\.html?$/i, '/').replace(/(.)\/+$/, '$1') + x.search + x.hash.replace(/^#\/?$/, ''); } catch { return String(u); } };

export { auditFile };
export function severityOf(text) {
  const n = (String(text).match(/\b[1-4]\b/) || [])[0];
  if (n) return Number(n);
  const word = Object.entries(SEVERITY).find(([, w]) => new RegExp(w, 'i').test(text));
  return word ? Number(word[0]) : 0;
}

// Every walk.json of the audit (the ones a re-check made again are not this audit's tasks).
function readWalks(dir) {
  const out = [];
  const look = (d, depth) => {
    for (const n of existsSync(d) ? readdirSync(d).sort() : []) {
      const p = join(d, n);
      if (isDir(p)) { if (depth < 4 && n !== 'before-after' && !n.startsWith('.')) look(p, depth + 1); }
      else if (n === 'walk.json') { const json = readJson(p); if (json) out.push({ dir: d, name: basename(d), task: json.task || basename(d), widths: json.widths || {} }); }
    }
  };
  look(dir, 0);
  return out;
}

// What is missing from an audit made before 0.11. Empty: it is new enough.
export function oldAudit(md) {
  const { sections, table } = readMd(md);
  const missing = [];
  if (!sections['Project brief']) missing.push('the Project brief');
  if (!sections['Components checked'] || !table(sections['Components checked']).rows.length) missing.push('the Components checked table');
  return missing;
}

// Did the audit find a design system worth keeping? Read from its summary line ("1 card style, 2 button
// styles, 11 spacing values (2 off-system)"): no component with 3 or more styles, no control that is
// native here and custom there, and at most 1 spacing value in 4 off the scale.
export function consistentSystem(summary) {
  const line = String(summary || '');
  const styles = [...line.matchAll(/(\d+)\s+([a-z -]+?)\s+styles?\b/gi)].map(m => ({ n: Number(m[1]), what: m[2] }));
  if (!styles.length) return { consistent: false, why: 'the audit has no design-system line with component styles' };
  const many = styles.filter(s => s.n >= 3);
  if (many.length) return { consistent: false, why: `${many.map(s => `${s.n} ${s.what} styles`).join(', ')}` };
  if (/native and custom/i.test(line)) return { consistent: false, why: 'one kind of control is native on one screen and custom on another' };
  const sp = line.match(/(\d+)\s+spacing values?(?:\s*\((\d+)\s+off-system\))?/i);
  if (sp && Number(sp[2] || 0) * 4 > Number(sp[1])) return { consistent: false, why: `${sp[2]} of ${sp[1]} spacing values are off-system` };
  return { consistent: true, why: line.trim() };
}

export function readAudit(dir) {
  // findings.json of a new audit, or pain-map.md of one before 0.15: the same sections either way.
  const md = auditText(dir);
  const { sections, table, cell } = readMd(md);
  const crawl = readJson(join(dir, 'screens', 'crawl.json'), {}), visual = readJson(join(dir, 'visual', 'visual.json'), {}), consistency = readJson(join(dir, 'consistency', 'consistency.json'), {});
  const crawled = (crawl.screens || []).map(s => ({ id: s.id, url: s.url, path: pathOf(s.url), h1: s.h1 || '', shots: { 1280: s.shots?.desktop, 390: s.shots?.phone } }));

  const st = table(sections['Screens'] || []);
  const screens = st.rows.filter(r => r[0]).map(r => {
    const cited = (r.join(' | ').match(IMAGE) || []);
    const ids = [...new Set(cited.map(c => (basename(c).match(/^(s\d+)-/) || [])[1]).filter(Boolean))];
    const before = {};
    for (const w of WIDTHS) {
      const own = cited.find(c => widthOf(c) === w && isFile(join(dir, c)));
      const page = crawled.find(s => ids.includes(s.id) && s.shots[w] && isFile(join(dir, 'screens', s.shots[w])));
      before[w] = own || (page ? `screens/${page.shots[w]}` : null);
    }
    // How many actions the audit counted on it. Only the column called Actions, never "Primary action".
    const at = st.head.findIndex(h => /^(number of )?actions\b/.test(h));
    return { name: r[0], plain: plainName(r[0]), slug: slugOf(r[0]), job: cell(st, r, 'job', 1), actions: Number((String(r[at] || '').match(/\d+/) || [0])[0]), cited, ids, before, url: crawled.find(s => ids.includes(s.id))?.url || null };
  });

  const pt = table(sections['Pains'] || []);
  const pains = pt.rows.filter(r => /^P\d+/.test(r[0] || '')).map(r => {
    const where = cell(pt, r, 'where', 2), images = where.match(IMAGE) || [];
    const text = where.replace(IMAGE, ' ');
    const everywhere = /\b(every|all|each) (screen|page)s?\b/i.test(text);
    // A pain is on a screen when its Where names the screen, or cites a screenshot the Screens row cites.
    let on = screens.filter(s => names(text, s.plain) || images.some(i => s.cited.includes(i)));
    // "New chat" also holds the words of a screen called "Chat": the longer name wins.
    on = on.filter(s => images.some(i => s.cited.includes(i)) || !on.some(o => o !== s && o.plain !== s.plain && names(o.plain, s.plain) && !names(` ${loose(text)} `.split(` ${o.plain} `).join(' | '), s.plain)));
    return { id: r[0], summary: cell(pt, r, 'what happens', 1), where, severity: severityOf(cell(pt, r, 'severity', 5)), cause: cell(pt, r, 'cause'), screens: (everywhere ? screens : on).map(s => s.name) };
  });

  const lt = table(sections['Script leads'] || []);
  const ledger = lt.rows.filter(r => r[0]).map(r => ({ lead: r[0], kind: cell(lt, r, 'check', 1), pains: [...new Set((cell(lt, r, 'decision', r.length - 1).match(/\bP\d{2,}\b/g) || []))] }));

  // Which screen a recorded step of a walk shows: the screenshot the Screens row cites, then the page's
  // title, then its address.
  const byAddress = path => { const c = crawled.filter(s => s.path === path); return screens.filter(s => c.some(x => s.ids.includes(x.id))).map(s => ({ s, h1: c[0].h1 })); };
  const allCrawled = screens.every(s => s.ids.length);
  const placeOf = (walk, step) => {
    const shot = `${walk.name}/${step.shot}`;
    const cited = screens.find(s => step.shot && s.cited.some(c => c.endsWith(shot)));
    if (cited) return cited;
    const title = loose(step.h1);
    const titled = title && (screens.find(s => s.plain === title) || screens.find(s => names(title, s.plain) || names(s.plain, title)));
    if (titled) return titled;
    const at = byAddress(pathOf(step.url));
    if (at.length === 1 && (allCrawled || !title || loose(at[0].h1) === title)) return at[0].s;
    return null;
  };
  const walks = readWalks(dir).map(w => {
    const run = Object.values(w.widths).sort((a, b) => (b.steps || []).length - (a.steps || []).length || (b.width || 0) - (a.width || 0))[0] || {};
    const steps = (run.steps || []).filter(s => !['expect', 'note'].includes(s.do) && !s.held && s.url);
    return { name: w.name, task: w.task, steps: steps.map(s => ({ n: s.n, do: s.do, screen: placeOf(w, s)?.name || null })) };
  });
  const tw = table(sections['Task walks'] || []);
  const tasks = tw.rows.filter(r => r[0]).map(r => ({ task: r[0], steps: Number((cell(tw, r, 'steps', 2).match(/\d+/) || [0])[0]), text: r.join(' | ') }));

  const summary = consistency.design_system?.summary || ((sections['Design system'] || []).join('\n').match(/^.*\b\d+ [a-z -]+ styles?\b.*$/mi) || [''])[0].replace(/^>\s*/, '').trim();
  return { dir, md, sections, target: crawl.target || visual.target || null, screens, pains, ledger, walks, tasks, crawled, design_system: summary, slop: visual.slop || null, missing: oldAudit(md) };
}

// The improve folder a script was given: it must hold improve.json (setup.mjs makes it).
export function readImprove(folder, name) {
  const dir = resolve(folder || '.');
  const info = readJson(join(dir, 'improve.json'));
  if (!info) { console.error(`${name}: ${dir} holds no improve.json. Run setup.mjs first, and pass the improve folder it prints.`); process.exit(2); }
  if (!info.audit || !auditFile(info.audit)) { console.error(`${name}: the audit ${info.audit || '(none)'} named in improve.json has no findings.json (and no pain-map.md). Run setup.mjs again.`); process.exit(2); }
  return { dir, info, save: more => { Object.assign(info, more); writeFileSync(join(dir, 'improve.json'), JSON.stringify(info, null, 2) + '\n'); } };
}

// A stamp per mockup as it is now, with the pictures it shows: another stamp in self-check.json means that
// screen's check is out of date.
export const stampsOf = (dir, screens) => Object.fromEntries(screens.map(s => {
  const html = readText(join(dir, 'mockups', `${s.slug}.html`)), hash = createHash('sha1').update(html);
  for (const i of imagesIn(html, join(dir, 'mockups'))) if (i.kind === 'file' && i.bytes) hash.update(i.bytes);
  return [s.slug, hash.digest('hex')];
}));

// The section of a file that belongs to a chosen screen: its heading is the screen's name.
const sectionOf = (sections, s) => Object.keys(sections).find(k => loose(k) === loose(s.name)) || Object.keys(sections).find(k => slugOf(k) === s.slug);
const unmark = t => String(t || '').replace(/<[^>]*>/g, '').replace(/[*`]/g, '').trim();
// "Label: text" on a line of its own, bold or in a list. Null when the line is not there.
const labelled = (lines, label) => { const l = lines.find(x => new RegExp(`^\\s*[-*]?\\s*\\**${label}\\**\\s*:`, 'i').test(x)); return l === undefined ? null : unmark(l.replace(/^[^:]*:/, '')); };

// page-plan.md: one "## <Screen>" section per chosen screen, with its inventory (the tables with a Verdict
// column), a "Grouped:" line and "### Missing on this page", then "## Repeat check" and "## Layout
// inspiration". Counts are of items: what stays in view is Keep and Shorten.
export function readPagePlan(dir, screens) {
  const { sections, table, cell, find } = readMd(readText(join(dir, 'page-plan.md')));
  const out = { screens: new Map(), repeat: null, inspiration: [] };
  for (const s of screens) {
    const lines = sections[sectionOf(sections, s)] || [];
    const from = lines.findIndex(l => /^###\s.*\bmissing\b/i.test(l)), next = from < 0 ? -1 : lines.findIndex((l, i) => i > from && /^###\s/.test(l)), to = next < 0 ? lines.length : next;
    const own = from < 0 ? lines : [...lines.slice(0, from), '', ...lines.slice(to)], lacks = from < 0 ? [] : lines.slice(from + 1, to);
    // A long inventory may stand in more than one table, one per part of the page.
    const blocks = [[]];
    for (const l of own) { if (l.trim().startsWith('|')) blocks[blocks.length - 1].push(l); else if (blocks[blocks.length - 1].length) blocks.push([]); }
    const items = blocks.map(table).filter(t => t.head.some(h => h.includes('verdict'))).flatMap(t => t.rows.map(r => ({ item: unmark(cell(t, r, 'item', 1)), verdict: unmark(cell(t, r, 'verdict')), to: unmark(cell(t, r, 'goes')), why: unmark(cell(t, r, 'why')) }))).filter(i => wordsOf(i.item));
    const listed = [...table(lacks).rows.map(r => r.join(' | ')), ...lacks.filter(l => /^\s*([-*]|\d+[.)])\s+\S/.test(l)).map(l => l.replace(/^\s*([-*]|\d+[.)])\s+/, ''))].filter(l => wordsOf(l) && !/^\W*(none|nothing)( is missing| found)?\W*$/i.test(l));
    const count = v => items.filter(i => loose(i.verdict) === v).length;
    out.screens.set(s.name, { items, grouped: labelled(own, 'grouped'), missing: listed, counts: { all: items.length, stay: count('keep') + count('shorten'), hidden: count('hide'), moved: count('move'), removed: count('remove') } });
  }
  const repeat = find(/\brepeat check\b/i), ideas = find(/\binspiration\b/i);
  if (repeat) out.repeat = sections[repeat].join('\n').trim();
  if (ideas) { const t = table(sections[ideas]); out.inspiration = t.rows.map(r => ({ app: unmark(r[0]), other: /\bother\b/i.test(cell(t, r, 'category', 1)), text: r.join(' | ') })).filter(r => r.app); }
  return out;
}

// mockups/notes.md: one "## <Screen>" section per chosen screen, with "Change: <one line>", "Layout: <1, 2 or
// the mix>", "Moved here:", a pain table (Pain, Status, How it is fixed or why it waits) and a "### Motion"
// table.
export function readNotes(dir, screens) {
  const text = readText(join(dir, 'mockups', 'notes.md'));
  const { sections, table } = readMd(text);
  const out = new Map();
  for (const s of screens) {
    const key = sectionOf(sections, s);
    const lines = key ? sections[key] : [];
    const at = lines.findIndex(l => /^###\s+motion\b/i.test(l));
    const main = at < 0 ? lines : lines.slice(0, at);
    const pains = new Map();
    for (const r of table(main).rows) {
      const id = (r[0].match(/\bP\d+\b/) || [])[0];
      if (id) pains.set(id, { status: /^\**fixed\b/i.test(r[1] || '') ? 'Fixed' : /^\**(later|not fixed)\b/i.test(r[1] || '') ? 'Later' : null, text: (r[2] || '').trim() });
    }
    const change = ((main.find(l => /^\s*[-*]?\s*\**change\**\s*:/i.test(l)) || '').replace(/^[^:]*:\**\s*/, '')).trim();
    out.set(s.name, { found: !!key, change, layout: labelled(main, 'layout') || '', here: labelled(main, 'moved here') || '', text: lines.join('\n'), pains, motion: at < 0 ? [] : table(lines.slice(at)).rows });
  }
  return out;
}

const LINKS = /https?:\/\/[^\s|)>\]"]+/g;
const cut = u => u.replace(/&amp;/g, '&').replace(/[.,;#/]+$/, '');
const linkIn = t => (String(t).match(LINKS) || []).map(cut)[0] || null;

// What the owner dropped into inspiration/: each file, and each link in a text file there.
export function findsOf(dir) {
  const place = join(dir, 'inspiration');
  return (isDir(place) ? readdirSync(place) : []).filter(n => !n.startsWith('.') && isFile(join(place, n))).sort()
    .flatMap(n => (/\.(md|txt|url|webloc)$/i.test(n) ? [...new Set((readText(join(place, n)).replace(/<!DOCTYPE[^>]*>/i, '').match(LINKS) || []).map(cut))] : [n]));
}

// look-hunt.md: the app's world, the pages looked at, the ones kept (one list per round), and what they do
// better than the app.
export const LESSONS = ['organization', 'first look', 'color', 'type', 'images', 'charts', 'phone'];
export function readHunt(dir) {
  const text = readText(join(dir, 'look-hunt.md')), { sections, table, cell, find } = readMd(text), linesOf = re => sections[find(re)] || [];
  const world = labelled(linesOf(/\bworld\b/i), 'world'), looked = linesOf(/^looked at/i), lt = table(looked), ct = table(linesOf(/^compared/i));
  const kept = {};
  for (const key of Object.keys(sections)) {
    const m = key.match(/^kept\b(?:.*?\bround\s*(\d+))?/i);
    if (!m) continue;
    const t = table(sections[key]);
    kept[m[1] || 1] = t.rows.filter(r => wordsOf(r[1] || r[0])).map(r => {
      const picture = unmark(cell(t, r, 'picture'));
      return { id: unmark(r[0]), what: unmark(cell(t, r, 'what', 1)), other: /\bother\b/i.test(cell(t, r, 'category')), picture, file: (picture.match(IMAGE) || [])[0] || null, link: linkIn(cell(t, r, 'link')), lessons: LESSONS.filter(l => wordsOf(cell(t, r, l))) };
    });
  }
  return {
    text, world: world === null ? null : world.split(/[,;·]/).map(w => w.trim()).filter(wordsOf),
    seen: lt.rows.map(r => ({ what: unmark(cell(lt, r, 'what', 1)), kind: unmark(cell(lt, r, 'kind')), link: linkIn(cell(lt, r, 'link', r.length - 1)) })).filter(r => wordsOf(r.what) || r.link),
    closed: labelled(looked, 'would not open'), kept,
    ideas: ct.rows.filter(r => wordsOf(r[0])).map(r => ({ idea: unmark(r[0]), verdict: unmark(cell(ct, r, 'verdict')), why: unmark(cell(ct, r, 'why')) })),
  };
}

// directions.md: the 3 directions with their lines, and the table of dials (how each differs from today).
export const DIALS = ['density', 'type', 'color', 'surfaces', 'shape', 'emphasis', 'voice', 'images'];
export function readDirections(dir) {
  const { sections, table, find } = readMd(readText(join(dir, 'directions.md')));
  const t = table(sections[find(/\bdials\b/i)] || []), at = re => t.head.findIndex(h => re.test(unmark(h))), today = at(/^(today|now)\b/i);
  const rowOf = d => t.rows.find(r => loose(unmark(r[0])).startsWith(d.replace(/s$/, '')));
  const list = Object.keys(sections).map(key => ({ key, m: key.match(/^(?:direction\s+)?([A-C])\s*[:.]\s*(.+)$/i) })).filter(d => d.m).map(d => {
    const lines = sections[d.key], letter = d.m[1].toUpperCase(), own = at(new RegExp(`^(direction\\s+)?${letter}\\b`, 'i'));
    // A value may stand on the lines below its label, as a list of its own.
    const said = label => { const v = labelled(lines, label); if (v === null || wordsOf(v)) return v || ''; const from = lines.findIndex(l => labelled([l], label) !== null) + 1, to = lines.findIndex((l, i) => i >= from && l.trim() && !/^\s/.test(l)); return lines.slice(from, to < 0 ? lines.length : to).map(unmark).join(' ').trim(); };
    const dials = DIALS.filter(x => { const r = rowOf(x), now = wordsOf(unmark(r?.[today])), next = wordsOf(unmark(r?.[own])); return r && today > 0 && own > 0 && next && next !== now && !/^(as (now|today|is)|same|unchanged|no change|like today)\b/.test(next); });
    return { letter, name: d.m[2].trim(), text: lines.join('\n'), dials, role: said('role'), signature: said('signature'), swap: said('swap test'), screenshot: said('screenshot test'), type: said('type'), color: said('color roles') || said('colors?') };
  });
  return { list, dials: today > 0 ? DIALS.filter(d => wordsOf(unmark(rowOf(d)?.[today]))) : [] };
}

// The image plan in design-system.md, and images/list.md: which file, how it was made.
export function readImages(dir) {
  const ds = readMd(readText(join(dir, 'design-system.md'))), key = ds.find(/^images\b/i), lines = key ? ds.sections[key] : [], t = ds.table(lines);
  const none = labelled(lines, 'images'), list = readMd(readText(join(dir, 'images', 'list.md'))), nameOf = c => basename(unmark(c));
  const rows = Object.values(list.sections).flatMap(s => { const lt = list.table(s); return lt.head.some(h => h.includes('file')) ? lt.rows.map(r => ({ file: nameOf(list.cell(lt, r, 'file', 0)), how: unmark(list.cell(lt, r, 'how', 1)), tool: unmark(list.cell(lt, r, 'tool', 2)), day: unmark(list.cell(lt, r, 'day', 3)) })) : []; });
  return {
    found: !!key, none: none !== null && /^none\b/i.test(none) ? none.replace(/^none\W*/i, '') : null, style: labelled(lines, 'style line') || '',
    plan: t.rows.filter(r => wordsOf(r[0])).map(r => ({ file: nameOf(ds.cell(t, r, 'file', 0)), empty: t.head.filter((h, i) => !wordsOf(unmark(r[i]))), lacks: ['job', 'where', 'desktop', 'phone', 'text', 'without'].filter(c => ds.col(t, c) < 0) })),
    list: rows.filter(r => wordsOf(r.file)),
  };
}

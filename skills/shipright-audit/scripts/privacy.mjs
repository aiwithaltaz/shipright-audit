// What must not leave the audit folder: names, emails, phone numbers, private links and keys (new in 0.15).
// Not a command. browser.mjs calls watchShots() on every page it opens: each screenshot then leaves a small
// file next to it (<folder>/.text/<picture>.json) with the words in the picture and where they stand.
// report.mjs asks masker() to hide the private ones, in text and in pictures. A picture without that file is
// not used in the report, because nobody can say what is in it.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';

// In the page: every visible line of text with its box, the row or card it stands in, its column's heading,
// and whether it is part of a control.
const TEXTS = () => {
  const out = [], rows = new Map(), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const row = el => { const r = el.closest('tr, li, [role=row], [role=listitem], dl, article, [class*=card i], [class*=row i], [class*=item i]'); if (!r) return null; if (!rows.has(r)) rows.set(r, rows.size); return rows.get(r); };
  const push = (t, r, el) => {
    const td = el.closest('td'), th = td && td.closest('table') && td.closest('table').querySelectorAll('thead th')[td.cellIndex];
    out.push({ t, x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.ceil(r.width), h: Math.ceil(r.height), r: row(el), ...(th ? { c: th.innerText.trim().slice(0, 40) } : {}), ...(el.closest('button, [role=button], [role=tab], nav, label, th, h1, option') ? { b: 1 } : {}) });
  };
  for (let n = w.nextNode(); n && out.length < 4000; n = w.nextNode()) {
    const t = n.textContent.replace(/\s+/g, ' ').trim(), el = n.parentElement;
    if (!t || !el || el.closest('script, style, noscript')) continue;
    const g = document.createRange(); g.selectNodeContents(n);
    const rs = [...g.getClientRects()].filter(r => r.width > 0 && r.height > 0); if (!rs.length) continue;
    // Words that run over several lines are one piece with the box around them all.
    const l = Math.min(...rs.map(r => r.left)), tp = Math.min(...rs.map(r => r.top));
    push(t.slice(0, 600), { left: l, top: tp, width: Math.max(...rs.map(r => r.right)) - l, height: Math.max(...rs.map(r => r.bottom)) - tp, lines: rs.length }, el);
    if (new Set(rs.map(r => Math.round(r.top))).size > 1) out[out.length - 1].m = 1;
  }
  for (const f of document.querySelectorAll('input:not([type=password]):not([type=hidden]), textarea')) { const r = f.getBoundingClientRect(); if (f.value && r.width > 0 && !['checkbox', 'radio', 'submit', 'button', 'range'].includes(f.type)) push(String(f.value).slice(0, 300), r, f); }
  return { texts: out, scroll: [scrollX, scrollY] };
};
const keep = (file, seen, origin) => { if (!seen) return; try { const dir = join(dirname(file), '.text'); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, `${basename(file)}.json`), JSON.stringify({ origin, texts: seen.texts })); } catch {} };

let patched = false;
export function watchShots(page) {
  const shoot = page.screenshot.bind(page);
  page.screenshot = async (o = {}) => {
    const seen = o.path ? await page.evaluate(TEXTS).catch(() => null) : null;
    const png = await shoot(o);
    if (seen) { const at = o.fullPage ? [0, 0] : seen.scroll; keep(o.path, seen, [at[0] + (o.clip ? o.clip.x : 0), at[1] + (o.clip ? o.clip.y : 0)]); }
    return png;
  };
  if (patched) return page;
  patched = true;
  const proto = Object.getPrototypeOf(page.locator('body')), own = proto.screenshot;
  proto.screenshot = async function (o = {}) {
    const png = await own.call(this, o);
    // After the picture: taking it may have scrolled the page.
    if (o.path) { const p = this.page(), box = await this.boundingBox().catch(() => null), seen = await p.evaluate(TEXTS).catch(() => null); if (box && seen) keep(o.path, seen, [box.x + seen.scroll[0], box.y + seen.scroll[1]]); }
    return png;
  };
  return page;
}

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
// A phone number: +, brackets or a leading 0, 3-3-4 digits, or 10 digits in
// a row that can be a US number (new in 0.17.1). "16 24 32 48" and dates are not one.
const PHONE = /(?<![\w.\-/])(?:\+\d[\d\s().-]{7,17}\d|\(\d{2,5}\)[\s.-]?\d[\d\s.-]{4,12}\d|0\d{1,4}[\s.-]\d{3,4}[\s.-]?\d{3,5}|\d{3}[\s.-]\d{3}[\s.-]\d{4}|\d{3}-\d{4}|[2-9]\d{2}[2-9]\d{6}|1[2-9]\d{2}[2-9]\d{6})(?![\w-])/g;
export const KEYS = [/sk_(?:live|test)_[0-9a-zA-Z]{10,}/g, /sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}/g, /AKIA[0-9A-Z]{16}/g, /AIza[0-9A-Za-z_-]{35}/g, /gh[pousr]_[A-Za-z0-9]{30,}/g, /xox[baprs]-[A-Za-z0-9-]{10,}/g, /-----BEGIN [A-Z ]*PRIVATE KEY-----/g, /eyJ[A-Za-z0-9_-]{6,}\.eyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}/g];
// A link that lets anyone in who has it: a long random part in the path or the query.
// A help article ("/11547607-extend-a-service") is a number and plain words: anyone may read it.
const LINK = /https?:\/\/[^\s"'<>)\]]*(?:[/=](?!\d+(?:-[a-z]+){2,}(?![\w-]))(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{12,}|[?&](?:token|key|code|invite|secret|sig)=[^\s"'<>)\]]+)[^\s"'<>)\]]*/g;
const RULES = [[LINK, '(private link hidden)'], ...KEYS.map(k => [k, '(key hidden)']), [EMAIL, '(email hidden)'], [PHONE, '(phone hidden)']];
const NAME = /^\p{Lu}[\p{L}'’.-]+(?:\s+(?:\p{Lu}[\p{L}'’.-]*|de|van|der|von|bin|al|da|di)){1,3}$/u, ONE = /^\p{Lu}[\p{L}'’.-]+(?:\s+\p{Lu}[\p{L}'’.-]*){0,3}$/u;
const WHO = '(?:full |first |last |guest |customer |client |contact |tenant |patient |user |member |host )?name|guests?|customers?|clients?|tenants?|patients?|members?|contacts?|attendees?|volunteers?|assignee|assigned to|owner|host|from|signed in as|created by|booked by';
const LABEL = new RegExp(`^(?:${WHO})$`, 'i'), LABELED = new RegExp(`(?:^|[\\s·(])(?:${WHO}):\\s*(\\p{Lu}[\\p{L}'’.-]+(?:\\s+\\p{Lu}[\\p{L}'’.-]*){0,3})`, 'iu');
const has = (re, t) => { re.lastIndex = 0; const r = re.test(t); re.lastIndex = 0; return r; };

function sidecars(audit) {
  const out = new Map(), look = (d, depth) => { for (const n of existsSync(d) ? readdirSync(d) : []) { const p = join(d, n); if (n === '.text') for (const f of readdirSync(p)) { try { out.set(join(d, f.replace(/\.json$/, '')), JSON.parse(readFileSync(join(p, f), 'utf8'))); } catch {} } else if (depth < 4 && !n.startsWith('.') && statSync(p).isDirectory()) look(p, depth + 1); } };
  look(audit, 0);
  return out;
}

// The names in the app's data: next to an email or a phone in one row, in a column or after a label that says
// it is a person. What stands in many rows is a word of the app, not a person.
export function namesIn(pictures) {
  const names = new Set(), seen = new Map();
  for (const { texts } of pictures) {
    const rows = new Map();
    for (const t of texts) if (t.r !== null) (rows.get(t.r) || rows.set(t.r, []).get(t.r)).push(t);
    for (const list of rows.values()) {
      const person = list.some(t => has(EMAIL, t.t) || has(PHONE, t.t));
      for (const [i, t] of list.entries()) if (!t.b && (person && NAME.test(t.t) || (i && LABEL.test(list[i - 1].t.replace(/:$/, '')) && ONE.test(t.t)))) seen.set(t.t, (seen.get(t.t) || new Set()).add(list.map(x => x.t).join('|').slice(0, 200)));
    }
    // A column that only says "Name" may hold plants or products: there it takes a first and a last name.
    for (const t of texts) { if (t.c && LABEL.test(t.c) && (/^name$/i.test(t.c) ? NAME : ONE).test(t.t)) names.add(t.t); const m = t.t.match(LABELED); if (m) names.add(m[1].trim()); }
  }
  for (const [n, where] of seen) if (where.size <= 3) names.add(n);
  return [...names].filter(n => !/^(none|all|any|not|no|unknown|yes|today|tomorrow)\b/i.test(n));
}

// more: names the reviewer adds (findings.json, "private"). Returns { names, text(t), private(t), boxes(file) }.
export function masker(audit, more = []) {
  const pictures = sidecars(audit), given = more.map(n => String(n).trim()).filter(Boolean);
  const names = [...new Set([...given, ...namesIn(pictures.values())])];
  // "Hi Priya" gives a person away as much as the full name does.
  // A part the app also writes in small letters ("water" next to "Water Heater") is a word, not a person.
  const words = new Set([...pictures.values()].flatMap(p => p.texts.flatMap(t => t.t.replace(LINK, ' ').replace(EMAIL, ' ').match(/(?<!\p{L})\p{Ll}\p{L}+/gu) || [])));
  // So is a last part that stands on its own somewhere: "Plumbing" the label, next to "Clearflow Plumbing".
  const alone = new Set([...pictures.values()].flatMap(p => p.texts.flatMap(t => [t.t, t.t.replace(/^[^:]+:\s*/, '')])));
  const parts = names.filter(n => !given.includes(n) || /\s/.test(n)).flatMap(n => n.split(/\s+/).filter((p, i) => p.length > 2 && /^\p{Lu}/u.test(p) && (given.includes(n) || (!words.has(p.toLowerCase()) && (!i || !alone.has(p))))));
  const all = [...new Set([...names, ...parts])].sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const NAMES = all.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${all.join('|')})(?![\\p{L}\\p{N}])`, 'gu') : null;
  const rules = [...RULES, ...(NAMES ? [[NAMES, '(name hidden)']] : [])];
  const text = t => rules.reduce((s, [re, to]) => s.replace(re, to), String(t)).replace(/\(name hidden\)(?:\s+\(name hidden\))+/g, '(name hidden)');
  return {
    names, text,
    private: t => rules.flatMap(([re]) => String(t).match(re) || []),
    // Where to cover this picture, in its own pixels. null: nobody knows what is in it.
    boxes(file) {
      const p = pictures.get(file); if (!p) return null;
      return p.texts.flatMap(t => {
        const hits = rules.flatMap(([re]) => [...t.t.matchAll(re)].map(m => [m.index, m[0].length])); if (!hits.length) return [];
        const x = t.x - p.origin[0], y = t.y - p.origin[1];
        if (t.m) return [{ x, y, w: t.w, h: t.h }];
        // The place of the word is worked out from its letters, with room for wide and narrow ones.
        const per = t.w / t.t.length;
        return hits.map(([at, n]) => { const from = Math.max(0, at - 1 - n * 0.08) * per, to = Math.min(t.t.length, at + n + 1 + n * 0.08) * per; return { x: x + from, y, w: to - from, h: t.h }; });
      });
    },
  };
}

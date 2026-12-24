// What match.mjs measures on a page, and how two pages are compared. Not a command.
// PARTS runs in the page: every part a person sees, with its place, size, type, colors, corners and motion.
export const PARTS = () => {
  document.getAnimations().forEach(a => { try { a.finish(); } catch {} }); // an entrance that still runs moves things
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = v => { c.clearRect(0, 0, 1, 1); c.fillStyle = '#000'; c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
  const over = (top, under) => { const a = top[3] / 255; return [0, 1, 2].map(i => Math.round(top[i] * a + under[i] * (1 - a))).concat(255); };
  const behind = el => { const all = []; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e), b = rgba(s.backgroundColor); if (b[3]) all.push(b); if (b[3] === 255) break; } return all.reverse().reduce((u, t) => over(t, u), [255, 255, 255, 255]); };
  const hex = v => `#${v.slice(0, 3).map(x => x.toString(16).padStart(2, '0')).join('')}`;
  const text = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const seen = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
  const CONTROL = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=switch], [role=checkbox], [role=combobox]';
  const FIELD = 'input:not([type=button]):not([type=submit]):not([type=reset]), select, textarea, [role=combobox]';
  const ownText = el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
  const named = el => (el.getAttribute('aria-label') || (el.labels?.[0] && text(el.labels[0])) || (el.matches(FIELD) ? el.getAttribute('placeholder') || el.name : text(el) || el.value || el.getAttribute('title')) || '').replace(/\s+/g, ' ').trim();
  const ms = t => Math.round(parseFloat(t) * (/ms$/.test(t) ? 1 : 1000));
  const list = v => v.split(/,(?![^(]*\))/).map(x => x.trim());
  const motionOf = s => {
    const out = [], pick = (l, i) => l[i % l.length];
    const td = list(s.transitionDuration), tc = list(s.transitionTimingFunction), ad = list(s.animationDuration), ac = list(s.animationTimingFunction), ai = list(s.animationIterationCount);
    list(s.transitionProperty).forEach((p, i) => { if (p !== 'none' && ms(pick(td, i)) > 1) out.push({ kind: 'transition', ms: ms(pick(td, i)), curve: pick(tc, i), endless: false }); });
    list(s.animationName).forEach((n, i) => { if (n !== 'none' && ms(pick(ad, i)) > 1) out.push({ kind: 'animation', ms: ms(pick(ad, i)), curve: pick(ac, i), endless: pick(ai, i) === 'infinite' }); });
    return out;
  };
  const parts = [], add = (kind, el, name) => {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el), line = parseFloat(s.lineHeight), b = parseFloat(s.borderTopWidth) || parseFloat(s.borderLeftWidth) || 0;
    parts.push({ kind, name: name.slice(0, 80), x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height, size: parseFloat(s.fontSize), weight: Number(s.fontWeight) || 400, font: s.fontFamily.split(',')[0].replace(/["']/g, '').trim().toLowerCase(), line: Number.isNaN(line) ? 0 : line,
      color: hex(over(rgba(s.color), behind(el))), back: hex(behind(el)), border: b ? hex(over(rgba(parseFloat(s.borderTopWidth) ? s.borderTopColor : s.borderLeftColor), behind(el.parentElement || el))) : 'none', shadow: s.boxShadow !== 'none',
      corner: Math.min(/%/.test(s.borderTopLeftRadius) ? r.width * parseFloat(s.borderTopLeftRadius) / 100 : parseFloat(s.borderTopLeftRadius) || 0, r.height / 2, r.width / 2), motion: motionOf(s) });
  };
  const walk = el => {
    if (!(el instanceof Element) || el.matches('script, style, template, noscript, head') || !seen(el)) { if (el instanceof Element && getComputedStyle(el).display === 'contents') [...el.children].forEach(walk); return; }
    const s = getComputedStyle(el);
    if (el.matches(CONTROL)) {
      const leaves = [...el.querySelectorAll('*')].filter(x => ownText(x) && seen(x)).length;
      if (leaves + ownText(el) <= 1 || el.matches(FIELD)) return add(el.matches(FIELD) ? 'field' : 'control', el, named(el));
    } else if (el.matches('img, picture, video, canvas, svg')) {
      const r = el.getBoundingClientRect();
      if (r.width >= 24 && r.height >= 24) add('picture', el, el.getAttribute('alt') || el.getAttribute('aria-label') || 'picture');
      return;
    }
    const lone = ownText(el), b = rgba(s.backgroundColor), framed = ['Top', 'Left', 'Right', 'Bottom'].filter(k => parseFloat(s[`border${k}Width`]) > 0 && s[`border${k}Style`] !== 'none' && rgba(s[`border${k}Color`])[3]).length;
    if (el !== document.body && ((b[3] && hex(behind(el)) !== hex(behind(el.parentElement || el))) || framed === 4 || s.boxShadow !== 'none')) add('box', el, text(el).split(/(?<=[.!?])\s/)[0] || 'box');
    if (lone) { add('text', el, text(el)); [...el.querySelectorAll(CONTROL)].forEach(walk); if (!parts.length || el.children.length === 0) return; [...el.children].filter(x => !x.matches(CONTROL) && getComputedStyle(x).display !== 'inline').forEach(walk); return; }
    [...el.children].forEach(walk);
  };
  walk(document.body);
  const s = getComputedStyle(document.body);
  return { parts: parts.slice(0, 600), back: hex(behind(document.body)), font: s.fontFamily.split(',')[0].replace(/["']/g, '').trim().toLowerCase(), wide: document.documentElement.scrollWidth, title: document.title };
};
// The color roles of tokens.css as the browser reads them: { "#1f6b4a": "accent" }.
export const ROLES = () => { const c = document.createElement('canvas').getContext('2d'), out = {}, root = getComputedStyle(document.documentElement); for (const sheet of document.styleSheets) for (const r of sheet.cssRules) for (const p of r.style || []) if (p.startsWith('--')) { const v = root.getPropertyValue(p).trim(); if (!v || !CSS.supports('color', v)) continue; c.fillStyle = v; c.fillRect(0, 0, 1, 1); const d = [...c.getImageData(0, 0, 1, 1).data]; out[`#${d.slice(0, 3).map(x => x.toString(16).padStart(2, '0')).join('')}`] ??= p.slice(2); } return out; };

const CLOSE = 4; // px in size or place that nobody sees
const key = t => String(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const far = (a, b) => [1, 3, 5].some(i => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) > 3);
const px = n => `${Math.round(n)}px`;
const curveKey = v => v.replace(/\s+/g, '').replace(/(^|[(,-])0?\.(\d)/g, '$1.$2').replace(/^ease$/, 'cubic-bezier(.25,.1,.25,1)').replace(/^linear\(0,1\)$/, 'linear');

// Pairs of the same part: same kind and same words, in order; then what is left by kind and place, so a
// changed word is one difference and not two.
function pairUp(mock, built) {
  const left = new Set(built), pairs = [], alone = [];
  for (const m of mock) { const b = [...left].find(x => x.kind === m.kind && key(x.name) === key(m.name)); if (b) { left.delete(b); pairs.push([m, b]); } else alone.push(m); }
  const missing = [];
  for (const m of alone) {
    // A link that became a button is still that part. Boxes are named by what is in them, so place decides.
    const b = [...left].filter(x => (x.kind === m.kind || (key(x.name) === key(m.name) && m.kind !== 'box' && x.kind !== 'box')) && Math.abs(x.x - m.x) < 60 && Math.abs(x.y - m.y) < 90 && (key(x.name) === key(m.name) || Math.abs(x.size - m.size) < 3)).sort((p, q) => Math.hypot(p.x - m.x, p.y - m.y) - Math.hypot(q.x - m.x, q.y - m.y))[0];
    if (b) { left.delete(b); pairs.push([m, b]); } else missing.push(m);
  }
  return { pairs, missing, extra: [...left] };
}

// Every difference between the mockup and the built page at one width: { part, what, said }. what is the kind of
// difference, said is the sentence the owner reads. motion: motionTokens() of the design system.
export function compare(mock, built, { roles = {}, motion } = {}) {
  const out = [], name = p => (p.kind === 'box' ? `The box with "${p.name.slice(0, 40)}"` : p.kind === 'text' ? `"${p.name.slice(0, 50)}"` : `${p.name.slice(0, 40) || 'No name'} ${{ control: 'button or link', field: 'field', picture: 'picture' }[p.kind]}`);
  const color = v => (v === 'none' ? 'none' : `${v}${roles[v] ? ` (${roles[v]})` : ''}`), say = (part, what, said) => out.push({ part: `${part.kind}:${key(part.name).slice(0, 60)}`, what, said: `${name(part)}: ${said}` });
  const { pairs, missing, extra } = pairUp(mock.parts, built.parts);
  if (far(mock.back, built.back)) out.push({ part: 'page', what: 'color', said: `The page: background ${color(built.back)}, the mockup has ${color(mock.back)}` });
  if (built.wide > mock.wide + CLOSE) out.push({ part: 'page', what: 'size', said: `The page is ${px(built.wide)} wide and scrolls sideways, the mockup is ${px(mock.wide)}` });
  for (const m of missing) say(m, 'missing', 'in the mockup, and not on the built page');
  for (const b of extra) say(b, 'extra', 'on the built page, and not in the mockup');

  // Order: of two parts that stand one above the other in the mockup, the built page keeps which is first. The
  // part that is wrong with the most others is named, then the rest is looked at again.
  const above = (a, b) => a.y + a.h <= b.y + 2, wrong = new Map();
  const real = pairs.filter(([m]) => m.kind !== 'box');
  for (const p of real) for (const q of real) if (above(p[0], q[0]) && above(q[1], p[1])) { wrong.set(p, new Set([...(wrong.get(p) || []), q])); wrong.set(q, new Set([...(wrong.get(q) || []), p])); }
  const moved = new Set();
  for (;;) {
    const [p, others] = [...wrong].sort((a, b) => b[1].size - a[1].size)[0] || [];
    if (!others?.size) break;
    moved.add(p); wrong.delete(p); for (const s of wrong.values()) s.delete(p);
    const next = [...others].sort((a, b) => Math.abs(a[0].y - p[0].y) - Math.abs(b[0].y - p[0].y))[0], below = p[1].y > next[1].y;
    say(p[0], 'order', `stands ${below ? 'below' : 'above'} "${next[0].name.slice(0, 40)}", the mockup has it ${below ? 'above' : 'below'}`);
  }

  // The space to the nearest part above, or beside. The top of the page alone would blame every part below one that moved.
  const gap = ([m, b]) => {
    const near = (test, dist) => pairs.filter(q => q[0] !== m && !moved.has(q) && test(q[0], m)).sort((p, q) => dist(p[0]) - dist(q[0]))[0];
    const row = near((a, x) => a.kind !== 'box' && a.y < x.y + x.h && x.y < a.y + a.h && a.x + a.w <= x.x + 1, a => m.x - a.x - a.w);
    const up = near((a, x) => a.kind !== 'box' && a.y + a.h <= x.y + 1, a => m.y - a.y - a.h);
    // A part that moved in between is already said: the space it leaves is not a second difference.
    const between = up && [...moved].some(([, x]) => x.y >= up[1].y && x.y <= b.y);
    return { row, up, between, beside: row && [m.x - row[0].x - row[0].w, b.x - row[1].x - row[1].w], over: up ? [m.y - up[0].y - up[0].h, b.y - up[1].y - up[1].h] : [m.y, b.y] };
  };
  for (const pair of pairs) {
    const [m, b] = pair, control = m.kind === 'control' || m.kind === 'field';
    if (m.kind !== 'box' && key(m.name) !== key(b.name)) say(m, 'words', `says "${b.name.slice(0, 50)}", the mockup says "${m.name.slice(0, 50)}"`);
    if (m.kind !== b.kind && key(m.name) === key(b.name)) say(m, 'kind', `is ${b.kind === 'text' ? 'plain text' : `a ${b.kind}`}, the mockup has ${m.kind === 'text' ? 'plain text' : `a ${m.kind}`}`);
    if (control || m.kind === 'picture') if (Math.abs(m.h - b.h) > CLOSE) say(m, 'size', `${px(b.h)} high, the mockup has ${px(m.h)}`);
    if (control || m.kind === 'picture' || m.kind === 'box') if (Math.abs(m.w - b.w) > CLOSE) say(m, 'size', `${px(b.w)} wide, the mockup has ${px(m.w)}`);
    if (m.kind !== 'picture' && m.kind !== 'box') {
      if (Math.abs(m.size - b.size) > 0.5) say(m, 'type', `text of ${px(b.size)}, the mockup has ${px(m.size)}`);
      if (Math.abs(m.weight - b.weight) >= 100) say(m, 'type', `weight ${b.weight}, the mockup has ${m.weight}`);
      if (m.font !== b.font && !(m.font === mock.font && b.font === built.font)) say(m, 'type', `font ${b.font}, the mockup has ${m.font}`);
      if (m.kind === 'text' && m.line && b.line && Math.abs(m.line - b.line) > 2) say(m, 'type', `lines ${px(b.line)} apart, the mockup has ${px(m.line)}`);
      if (far(m.color, b.color)) say(m, 'color', `text ${color(b.color)}, the mockup has ${color(m.color)}`);
    }
    if (control || m.kind === 'box') {
      if (far(m.back, b.back)) say(m, 'color', `background ${color(b.back)}, the mockup has ${color(m.back)}`);
      if ((m.border === 'none') !== (b.border === 'none') || (m.border !== 'none' && far(m.border, b.border))) say(m, 'color', `border ${color(b.border)}, the mockup has ${color(m.border)}`);
      if (Math.abs(m.corner - b.corner) > 1) say(m, 'corner', `corners of ${px(b.corner)}, the mockup has ${px(m.corner)}`);
      if (m.shadow !== b.shadow) say(m, 'shadow', b.shadow ? 'has a shadow, the mockup has none' : 'has no shadow, the mockup has one');
    }
    if (m.motion.length && !b.motion.length) say(m, 'motion', 'does not move, the mockup moves it');
    if (motion) for (const v of b.motion) {
      const fits = v.endless ? v.ms === motion.loop || motion.durations.has(v.ms) : motion.durations.has(v.ms);
      if (!fits) say(m, 'motion', `moves in ${v.ms}ms, and the design system has ${[...motion.durations].sort((p, q) => p - q).map(d => `${d}ms`).join(', ')}`);
      if (![...motion.curves].some(k => curveKey(k) === curveKey(v.curve)) && !(v.endless && /^linear/.test(v.curve))) say(m, 'motion', `moves with the curve ${v.curve}, which is not in the design system`);
    }
    if (moved.has(pair) || m.kind === 'box') continue;
    const g = gap(pair);
    if (g.beside) { if (Math.abs(g.beside[0] - g.beside[1]) > CLOSE) say(m, 'space', `${px(g.beside[1])} from "${g.row[0].name.slice(0, 30)}" beside it, the mockup has ${px(g.beside[0])}`); }
    else {
      if (Math.abs(m.x - b.x) > CLOSE) say(m, 'place', `starts ${px(b.x)} from the left, the mockup has ${px(m.x)}`);
      if (!g.between && Math.abs(g.over[0] - g.over[1]) > CLOSE) say(m, 'space', `${px(g.over[1])} below ${g.up ? `"${g.up[0].name.slice(0, 30)}"` : 'the top'}, the mockup has ${px(g.over[0])}`);
    }
  }
  if (mock.font !== built.font) out.push({ part: 'page', what: 'type', said: `The page: font ${built.font}, the mockup has ${mock.font}` });
  // 12 rows with the same difference are one line.
  const groups = new Map();
  for (const d of out) { const rest = d.said.slice(d.said.indexOf(': ') + 2), k = ['missing', 'extra', 'words', 'order'].includes(d.what) ? `${d.part}|${d.said}` : `${d.part.split(':')[0]}|${d.what}|${rest}`; if (groups.has(k)) groups.get(k).more++; else groups.set(k, { ...d, more: 0 }); }
  return [...groups.values()].map(({ more, ...d }) => ({ ...d, said: more ? d.said.replace(': ', `, and ${more} more like it: `) : d.said }));
}

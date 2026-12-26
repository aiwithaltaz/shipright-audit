// Which pictures does a page use? Read from its HTML, with no browser. Shared by the gates of improve and
// build and by shoot-mockups.mjs. Not a command.
import { readFileSync } from 'node:fs';
import { resolve, join, basename, extname } from 'node:path';

export const PICTURE = /\.(?:png|jpe?g|gif|webp|avif|svg|bmp|ico)$/i;
const NAMED = '[^"\'`<>\\n]+\\.(?:png|jpe?g|gif|webp|avif|svg|bmp|ico)(?:[?#][^"\'`<>\\n]*)?';
const TAG = /<(img|source|video|object|embed|input|image|feimage|link|base)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
const plain = t => t.replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;/gi, "'").replace(/&amp;/gi, '&');
const attrsOf = text => Object.fromEntries([...text.matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)].map(m => [m[1].toLowerCase(), plain(m[2] ?? m[3] ?? m[4] ?? '')]));
const readable = html => String(html || '').replace(/<!--[\s\S]*?-->/g, '');
// "a.webp 1x, b.webp 2x". A data: address holds a comma of its own, so a part ends at a comma with a space.
const srcset = t => t.split(/,\s+/).map(p => p.trim().split(/\s+/)[0]).filter(Boolean);

function one(ref, folder) {
  const r = String(ref).trim();
  if (!r || r.startsWith('#') || /^(blob|about|javascript|mailto):/i.test(r) || /\$\{|\{\{/.test(r)) return null;
  const data = r.match(/^data:image\/([\w.+-]+)((?:;[^,;]+)*),([\s\S]*)$/i);
  if (data) { let bytes; try { bytes = /;base64/i.test(data[2]) ? Buffer.from(data[3], 'base64') : Buffer.from(decodeURIComponent(data[3])); } catch { bytes = Buffer.from(data[3]); } return { kind: 'data', key: r, name: `a picture inside the file (${data[1]})`, svg: /svg/i.test(data[1]), bytes }; }
  if (/^data:/i.test(r)) return null;
  if (/^(https?:)?\/\//i.test(r)) return { kind: 'far', key: r, name: r.slice(0, 80), bytes: null };
  let path = r.replace(/^file:\/\//i, '').replace(/[?#].*$/, '');
  try { path = decodeURIComponent(path); } catch {}
  path = /^file:/i.test(r) ? resolve(path) : path.startsWith('/') ? join(folder, path) : resolve(folder, path);
  let bytes = null;
  try { bytes = readFileSync(path); } catch {}
  return { kind: 'file', key: path, path, name: basename(path), svg: /^\.svg$/i.test(extname(path)), bytes };
}

// Every picture the page names: { kind: file | data | far, name, path, bytes, svg, group }. The files of one
// <picture> or one srcset share a group, because a browser loads one of them.
// shortcut: a name put together by a script ("a" + i + ".webp") is not seen. Read the page's requests instead if that comes up.
export function imagesIn(html, folder) {
  const text = readable(html), out = [], have = new Set();
  let group = 0;
  const add = (refs, g) => { for (const r of refs) { const x = r && one(r, folder); if (x && !(have.has(x.key))) { have.add(x.key); out.push({ ...x, group: g }); } } };
  const pictures = [...text.matchAll(/<picture\b[\s\S]*?<\/picture>/gi)].map(m => ({ from: m.index, to: m.index + m[0].length, group: ++group }));
  for (const m of text.matchAll(TAG)) {
    const tag = m[1].toLowerCase(), a = attrsOf(m[2]), g = pictures.find(p => m.index >= p.from && m.index < p.to)?.group || ++group;
    if (tag === 'base') { if (/^(https?:)?\/\//i.test(a.href || '')) add([a.href], g); continue; }
    if (tag === 'link') { if (/\bicon\b/i.test(a.rel || '') || (a.as || '') === 'image') add([a.href, ...srcset(a.imagesrcset || '')], g); continue; }
    if (tag === 'source' && !a.srcset && !PICTURE.test((a.src || '').replace(/[?#].*$/, ''))) continue; // sound or film
    if (tag === 'video') { add([a.poster], g); continue; }
    if ((tag === 'object' || tag === 'embed') && !PICTURE.test((a.data || a.src || '').replace(/[?#].*$/, ''))) continue;
    add([a.src, a.data, a.href, a['xlink:href'], ...srcset(a.srcset || '')], g);
  }
  const css = plain(text).replace(/@font-face\s*\{[^}]*\}/gi, '').replace(/@import[^;]*;/gi, '');
  for (const m of css.matchAll(/\burl\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi)) add([m[1] ?? m[2] ?? m[3]], ++group);
  for (const m of text.matchAll(/<(script|style)\b[^>]*>([\s\S]*?)<\/\1>/gi)) for (const s of m[2].matchAll(new RegExp(`["'\`](${NAMED})["'\`]`, 'gi'))) add([s[1]], ++group);
  return out;
}

// The names on the drawn placeholders, and the <img> tags that say nothing about alt.
export const placeholdersIn = html => [...new Set([...readable(html).matchAll(/\bdata-image-placeholder\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)].map(m => basename((m[1] ?? m[2] ?? m[3]).trim())))].filter(Boolean);
export const withoutAlt = html => [...readable(html).matchAll(TAG)].filter(m => m[1].toLowerCase() === 'img' && !('alt' in attrsOf(m[2]))).map(m => basename((attrsOf(m[2]).src || 'an image').slice(0, 80)));
// What the page loads at most, in bytes: the largest file of each group.
export const weightOf = images => { const most = new Map(); for (const i of images) most.set(i.group, Math.max(most.get(i.group) || 0, i.bytes?.length || 0)); return [...most.values()].reduce((a, b) => a + b, 0); };

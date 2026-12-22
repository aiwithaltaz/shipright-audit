// The before and after pair: one image with a title, then a row per width, before on the left and after on
// the right. Used by recheck.mjs and by the improve skill's pairs.mjs. Not a command.
import { viewportFor } from './browser.mjs';
import { readFileSync, copyFileSync } from 'node:fs';
import { extname } from 'node:path';

export const dataUrl = file => `data:image/${{ '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.webp': 'webp' }[extname(file).toLowerCase()] || 'png'};base64,${readFileSync(file).toString('base64')}`;
export const pngSize = file => { try { const b = readFileSync(file); return b.length > 24 && b.toString('latin1', 1, 4) === 'PNG' ? { width: b.readUInt32BE(16), height: b.readUInt32BE(20) } : null; } catch { return null; } };
export const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// The top of a full-page screenshot: what a person sees before scrolling. tool: a blank tab to draw in.
export async function topOf(tool, src, dest, width) {
  const size = pngSize(src), height = viewportFor(width).height;
  if (!size || size.height <= height || size.width < width) { copyFileSync(src, dest); return; }
  await tool.setViewportSize({ width: size.width, height });
  await tool.setContent(`<body style="margin:0"><img src="${dataUrl(src)}" style="display:block">`, { waitUntil: 'load' });
  await tool.evaluate(() => Promise.all([...document.images].map(i => i.decode().catch(() => {}))));
  await tool.screenshot({ path: dest, clip: { x: 0, y: 0, width: size.width, height } });
}

// title: the line on top. rows: [{ width, before, beforeDate, after, afterDate, none }], where before and
// after are image files (or null) and none is what to say in place of a missing image. empty: what to say
// when there is no row at all.
export async function shootPair(tool, { title, rows, empty = '' }, file) {
  const half = (label, date, image, none) => `<div class="half"><p class="label">${label} <span>${esc(date)}</span></p>${image ? `<img src="${dataUrl(image)}" alt="">` : `<p class="none">${esc(none)}</p>`}</div>`;
  const rowsHtml = rows.map(r => `<section><p class="width">${r.width ? `${r.width} wide` : 'The earlier screenshot'}</p><div class="pair">${half('Before', r.beforeDate, r.before, r.none)}${half('After', r.afterDate, r.after, r.none)}</div></section>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
* { box-sizing: border-box; }
body { margin: 0; padding: 40px; width: 1600px; background: #fff; color: #111; font: 18px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
h1 { margin: 0; font-size: 32px; line-height: 1.25; font-weight: 700; }
section { margin-top: 28px; }
p { margin: 0; }
.width { font-size: 16px; color: #555; margin-bottom: 10px; }
.pair { display: flex; gap: 24px; align-items: flex-start; }
.half { width: 748px; }
.label { font-size: 16px; font-weight: 700; margin-bottom: 8px; }
.label span { font-weight: 400; color: #555; }
img { display: block; max-width: 100%; max-height: 760px; width: auto; height: auto; border: 1px solid #c8c8c8; }
.none { border: 1px dashed #aaa; padding: 24px; color: #555; font-size: 16px; }
</style></head><body><h1>${esc(title)}</h1>${rowsHtml || `<section><p class="none">${esc(empty)}</p></section>`}</body></html>`;
  await tool.setViewportSize({ width: 1600, height: 600 });
  await tool.setContent(html, { waitUntil: 'load' });
  await tool.evaluate(() => Promise.all([...document.images].map(i => i.decode().catch(() => {}))));
  await tool.screenshot({ path: file, fullPage: true });
}

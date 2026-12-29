#!/usr/bin/env node
// The 2 files an audit is for (new in 0.15), made from findings.json.
// Usage: node <skill>/scripts/report.mjs --audit <audit>
// First the gate of findings.mjs: with anything to fix it says so and writes nothing. Then:
//   fix-pack.md    for any coding tool: rules, the app's own values, the fixes in parts of at most 8
//   report.html    for the owner: one file, no internet needed. A card per finding with its picture and a
//                  "Copy fix" button, and a "Copy part" button per part of the pack
//   ui-rules.md    a copy, so the next AI edit doesn't bring the mistakes back
//   DO-NOT-SHARE.txt in every folder with raw screenshots
// Names, emails, phone numbers, private links and keys are hidden in the text and covered in the pictures.
// Exit 0 written, 1 findings.json needs work or something private is left, 2 usage or missing Playwright.
import { auditFolder, loadPlaywright, launch } from './browser.mjs';
import { check, readFindings, screensOf, SEVERITY } from './findings.mjs';
import { masker } from './privacy.mjs';
import { earlierFindings } from './earlier.mjs';
import { dataUrl, esc, pngSize } from './pair.mjs';
import { readFileSync, writeFileSync, existsSync, readdirSync, copyFileSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const readJson = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const PART = 8;

// Blockers and major problems first, whatever their kind (new in 0.15.2: a major "Missing" ended up in part 3).
// Then what is broken, what is hard to use, what sits in a shared component, and single screens.
const groupOf = p => p.kind === 'Broken' ? 0 : p.kind === 'Hard to use' ? 1 : p.component || p.screens === 'all' ? 2 : 3;
const GROUP = ['what is broken', 'what is hard to use', 'shared components', 'single screens'];
export function partsOf(findings) {
  const big = p => p.severity >= 3 ? p.severity : 0;
  const list = [...findings].sort((a, b) => big(b) - big(a) || groupOf(a) - groupOf(b) || b.severity - a.severity), parts = [];
  for (let i = 0; i < list.length; i += PART) {
    const fixes = list.slice(i, i + PART), groups = [...new Set(fixes.map(groupOf))];
    parts.push({ title: i ? groups.map(g => GROUP[g]).join(', ').replace(/, ([^,]*)$/, ' and $1') : 'the biggest problems', fixes });
  }
  return parts;
}

export function rulesText(width) {
  return ['## Before you start', '', 'These rules are for you, the AI that makes the changes.', '',
    '- Work on a new branch.', '- Change only what is listed here. Nothing else gets better, moves or goes away.', '- Reuse the app\'s own components and values. Fix a shared component once, in its own file.',
    '- Never touch the live database, payments or messages. Use sample data.', '- Do one screen at a time, and look at it before you go on.',
    `- Check every changed screen at 390, 1280 and ${width || 'the width of the owner\'s own window'}, with as much data as the real app has.`, '- When a fix clashes with something the owner decided on purpose, keep the decision and say so.', ''];
}

const px = v => /^\d+(\.\d+)?$/.test(String(v)) ? `${v}px` : String(v);
export function valuesText(audit, f, t = x => x) {
  const ds = (readJson(join(audit, 'consistency', 'consistency.json')) || {}).design_system, motion = (readJson(join(audit, 'explore', 'explore.json')) || {}).motion_system, tk = ds?.tokens || {};
  // A value is one to use or one to replace, never both. When the audit rejected the lead, nothing is odd.
  const off = (f.rejected || []).some(x => x.lead === 'off-system-value') ? [] : (ds?.off_system || []).filter(o => o.near?.length);
  const list = (name, xs, n = 8, show = px) => { const drop = new Set([...off.filter(o => name.toLowerCase().startsWith(o.token) || o.token === 'radius' && name === 'Corners').map(o => String(o.value)), ...(f.replace || []).map(x => String(x.from))]), own = (xs || []).filter(x => x.count > 1 && !drop.has(String(x.value))).slice(0, n); return own.length ? [`- ${name}: ${own.map(x => show(x.value)).join(', ')}`] : []; };
  const odd = off.map(o => `- ${o.token}: ${px(o.value)} becomes ${px(o.near[0].value)}${o.used_as ? ` (${o.used_as})` : ''}`), chosen = (f.replace || []).map(r => `- ${r.what}: ${r.from} becomes ${r.to}`);
  const moves = [...new Set(['open', 'close'].flatMap(d => (motion?.durations?.[d] || []).map(x => `${x.ms}ms to ${d}`)))], curves = (motion?.easings || []).map(e => e.curve);
  const lines = [...list('Colors', tk.colors, 12, String), ...list('Font sizes', tk.font_sizes), ...list('Font weights', tk.font_weights, 5, String), ...list('Spacing', tk.spacing, 10), ...list('Corners', tk.radius, 6), ...list('Shadows', tk.shadows, 4, String), ...(moves.length || curves.length ? [`- Motion: ${[...moves, ...curves].slice(0, 6).join(', ')}`] : [])];
  if (!lines.length && !chosen.length) return [];
  return ['## This app\'s own values', '', 'Measured in the app, the most used first. Use these. Add no new ones.', '', ...lines, '', ...(odd.length || chosen.length ? ['Replace the odd ones:', '', ...chosen, ...odd.slice(0, 12), ''] : [])].map(t);
}

const wayTo = (s, first) => s.clicks?.length ? `open ${s.id === first ? 'the app' : pathOf(s.url)}, then press ${s.clicks.map(c => `"${c}"`).join(', then ')}` : `open ${pathOf(s.url)}`;
const pathOf = u => { try { const x = new URL(u); return /\/(index\.html?)?$/.test(x.pathname) && !x.search && !x.hash.split('#::')[0] ? 'the app' : x.pathname.replace(/.*\/(?=index\.html?$)/, '/') + x.search + x.hash.split('#::')[0]; } catch { return 'the app'; } };
export function whereOf(p, screens) {
  if (p.screens === 'all') return 'Every screen';
  const on = p.screens.map(id => screens.find(s => s.id === id));
  return `${on.map(s => s.name).join(', ')} (${wayTo(on[0], screens[0]?.id)}${on.length > 1 ? ' for the first one' : ''})`;
}
export function fixText(p, screens) {
  return [`### ${p.id} ${p.kind}: ${p.component || (p.screens === 'all' ? 'every screen' : p.screens.map(id => screens.find(s => s.id === id)?.name).join(', '))}`, '', `- Where: ${whereOf(p, screens)}`, `- Wrong: ${p.problem}`, '- Do:', ...p.do.map((d, i) => `  ${i + 1}. ${d}`), `- Keep: ${p.keep}`, `- Check: ${p.check}`, ''];
}

// Folders with raw pictures of the app, and the note in each.
function noteFolders(audit) {
  const NOTE = 'Do not share this folder.\n\nThese are raw screenshots and results of your app. They can show names, emails, phone numbers and private links.\nShare report.html or fix-pack.md instead: there these are hidden.\n';
  const raw = d => readdirSync(d).some(n => /\.(png|jpe?g|json)$/i.test(n) || (statSync(join(d, n)).isDirectory() && raw(join(d, n))));
  for (const n of readdirSync(audit)) { const d = join(audit, n); if (statSync(d).isDirectory() && raw(d)) writeFileSync(join(d, 'DO-NOT-SHARE.txt'), NOTE); }
}

// Which picture shows the finding, and where in it the problem is.
function pictureOf(p, audit, leads, screens, sheets) {
  if (p.picture) {
    const [x, y, w, h] = p.picture.box || [], on = (sheets[p.picture.sheet] || []).filter(r => x >= r.x - 4).pop();
    if (on && w > 0) return [{ file: on.file, box: { x: (x - on.x) * on.scale, y: (y - on.y) * on.scale, width: w * on.scale, height: h * on.scale } }];
  }
  const names = p.evidence?.leads || [];
  const crops = names.flatMap(n => leads.flatMap(l => l.crops.filter(c => l.lead === n || c.id === n)));
  // The place on the whole screen says more than the crop. The browser checks that it is the same thing.
  return crops.flatMap(c => {
    const s = screens.find(s => s.id === c.screen), shot = s && c.box && ({ 1280: s.shots.desktop, 390: s.shots.phone })[c.width];
    return [...(shot ? [{ file: `screens/${shot}`, box: c.box, same: c.file }] : []), { file: c.file, box: null }];
  });
}

// In the page: cover what is private, mark the problem, cut to the part that matters. Returns a data URL, or
// null when the crop is not in this picture (an open menu that the screenshot of the screen does not show).
const DRAW = async ({ src, covers, box, same }) => {
  const load = async u => { const i = new Image(); i.src = u; await i.decode(); return i; };
  const img = await load(src), W = img.naturalWidth, H = img.naturalHeight, c = document.createElement('canvas');
  if (same) {
    const s = await load(same), w = Math.min(s.naturalWidth, Math.round(box.width)), h = Math.min(s.naturalHeight, Math.round(box.height));
    if (w < 2 || h < 2 || box.x + w > W + 2 || box.y + h > H + 2) return null;
    const px = (im, x, y) => { c.width = 64; c.height = 64; const g = c.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, 64, 64); g.drawImage(im, x, y, w, h, 0, 0, 64, 64); return g.getImageData(0, 0, 64, 64).data; };
    const a = px(s, 0, 0).slice(), b = px(img, box.x, box.y); let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
    if (d / a.length > 6) return null;
  }
  let x = 0, y = 0, w = W, h = Math.min(H, 1000);
  if (box) {
    w = Math.min(W, Math.max(box.width + 120, Math.min(W, 420))); h = Math.min(H, Math.max(box.height + 100, 300), 900);
    x = Math.max(0, Math.min(W - w, box.x + box.width / 2 - w / 2)); y = Math.max(0, Math.min(H - h, box.height > 800 ? box.y - 50 : box.y + box.height / 2 - h / 2));
  }
  c.width = Math.round(w); c.height = Math.round(h);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, -x, -y);
  g.fillStyle = '#8a8f98'; for (const b of covers) g.fillRect(Math.floor(b.x - x) - 2, Math.floor(b.y - y) - 2, Math.ceil(b.w) + 4, Math.ceil(b.h) + 4);
  if (box) { g.strokeStyle = '#d92d20'; g.lineWidth = 3; const l = Math.max(2, box.x - x - 6), t = Math.max(2, box.y - y - 6); g.beginPath(); g.roundRect(l, t, Math.min(w - 2, box.x - x + box.width + 6) - l, Math.min(h - 2, box.y - y + box.height + 6) - t, 8); g.stroke(); }
  return { url: c.toDataURL('image/jpeg', 0.86), w: c.width, h: c.height };
};

const CSS = `*{box-sizing:border-box}html{scrollbar-gutter:stable;-webkit-text-size-adjust:100%}
body{margin:0;background:#f6f7f8;color:#1b1f24;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
main{max-width:960px;margin:0 auto;padding:48px 24px}h1,h2,h3,p,ul,ol{margin:0}
h1{font-size:32px;line-height:1.25}h2{font-size:20px;line-height:1.3;margin:32px 0 12px}h3{font-size:18px;line-height:1.4}
.lead{font-size:18px;margin-top:8px;max-width:640px}.soft{color:#57606a}.cover{margin-top:16px;max-width:640px}
.good{padding-left:20px;max-width:640px}.good li{margin-top:4px}
button{font:inherit;font-size:16px;line-height:1;height:40px;border-radius:8px;border:1px solid #868e99;background:#fff;color:#1b1f24;padding:0 16px;cursor:pointer;transition:background-color .15s}
button:hover{background:#eceff2}button:active{background:#dde2e7}
button.main{background:#1f5fbf;border-color:#1f5fbf;color:#fff}button.main:hover{background:#194f9f}button.main:active{background:#143f80}
button:focus-visible,li:focus-visible,a:focus-visible{outline:2px solid #1f5fbf;outline-offset:2px}
.tally{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}.tally button{display:flex;align-items:center;gap:8px}.tally .level{min-width:0}.tally button{padding-left:8px}
.level{flex:none;display:inline-block;min-width:64px;padding:2px 8px;border-radius:6px;font-size:14px;line-height:20px;text-align:center;font-weight:600;background:#e4e8ec;color:#3a424b}.level.l4{background:#b42318;color:#fff}.level.l3{background:#ffdfb8;color:#6b3600}.level.l2{background:#dbe8fb;color:#17407f}
.how{max-width:640px;margin-bottom:16px}.parts{display:grid;gap:12px}.part{background:#fff;border:1px solid #d5dade;border-radius:12px;padding:16px}
.head{display:flex;align-items:center;justify-content:space-between;gap:16px}.head h3{font-size:16px}.part>.more{margin-top:4px}.part:has(>.more[aria-expanded=false]){padding-bottom:8px}.part button[data-copy],.card button[data-copy]{flex:none;min-width:132px}
.part .fix{margin-top:0}.rows{list-style:none;padding:8px 0 0}.rows li{display:flex;align-items:flex-start;gap:12px;padding:8px 0}.rows li:last-child{padding-bottom:0}.rows a{flex:1;color:inherit;text-decoration:none}.rows a:hover{text-decoration:underline}.rows li.done a{color:#57606a;text-decoration:line-through}
input[type=checkbox]{flex:none;width:20px;height:20px;margin:2px 0 0;accent-color:#1f5fbf;cursor:pointer}input:focus-visible{outline:2px solid #1f5fbf;outline-offset:2px}
.tick{flex:none;display:grid;place-items:center;width:44px;height:44px;margin:-10px -12px;cursor:pointer}.tick input{margin:0}.fixed{display:flex;align-items:center;gap:8px;min-height:40px;cursor:pointer}.fixed input{margin:0}.card .do{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px}.meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}
.top{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 16px;margin:32px 0 12px}.top h2{margin:0}.top .meta{font-size:16px;color:#1b1f24}.why{max-width:640px;margin-bottom:12px}.why+h3,.good+h3{font-size:16px;margin:16px 0 4px}.ask{margin-top:12px}
.filters{display:flex;flex-wrap:wrap;gap:16px;margin-bottom:16px}.filters>div{display:grid;gap:4px}.filters span.name{font-size:14px;color:#57606a}
.pick{position:relative}.pick>button{display:flex;align-items:center;justify-content:space-between;gap:8px;width:240px;text-align:left}.pick>button span{line-height:1.4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pick svg{flex:none}
.pick ul{position:absolute;z-index:1;left:0;top:44px;width:100%;max-height:296px;overflow:auto;margin:0;padding:4px;list-style:none;background:#fff;border:1px solid #868e99;border-radius:8px;box-shadow:0 8px 24px rgba(27,31,36,.16)}.pick ul.up{top:auto;bottom:44px}.pick ul[hidden]{display:none}
.pick li{padding:8px 12px;border-radius:4px;cursor:pointer}.pick li:hover{background:#eceff2}.pick li[aria-selected=true]{background:#e3ecf8;font-weight:600}.pick li:focus-visible{outline-offset:-2px}
.cards{display:grid;gap:16px}.card{display:grid;grid-template-columns:minmax(0,1fr) 400px;gap:24px;background:#fff;border:1px solid #d5dade;border-radius:12px;padding:24px}
.card[hidden],.none[hidden]{display:none}.card{scroll-margin-top:16px}.card .text{display:flex;flex-direction:column;align-items:flex-start;gap:12px}.card .fix{margin-top:-12px}.card.plain{grid-template-columns:minmax(0,1fr)}
.meta{font-size:14px;color:#57606a}.card:target{border-color:#1f5fbf}.card img{display:block;justify-self:start;max-width:100%;width:auto;height:auto;max-height:420px;border:1px solid #d5dade;border-radius:8px;background:#fff}
button.more{border:0;background:none;color:#1f5fbf;padding:0 8px;margin-left:-8px;min-width:0}button.more:hover{background:#eceff2}button.more:active{background:#dde2e7}
.fix{display:grid;grid-template-rows:0fr;visibility:hidden;transition:grid-template-rows .24s ease-out,visibility .24s}.fix.open{grid-template-rows:1fr;visibility:visible}.fix>div{overflow:hidden}.fix ol{padding:4px 0 0 20px}.fix p{margin-top:8px}a{color:#1f5fbf}.none{background:#fff;border:1px solid #d5dade;border-radius:12px;padding:24px}.none button{margin-top:12px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
@media (max-width:760px){main{padding:24px 16px}h1{font-size:28px}.card{grid-template-columns:minmax(0,1fr);padding:16px;gap:16px}.head{flex-direction:column;align-items:stretch;gap:12px}button,.fixed{height:44px}.rows li{padding:12px 0;gap:8px}.rows li{flex-wrap:wrap}.rows a{flex:1 1 100%;order:3;padding:10px 0;margin:-10px 0 0}.card button[data-copy]{width:100%}.filters{display:grid;gap:12px}.pick>button{width:100%}.pick ul{top:48px}.pick ul.up{top:auto;bottom:48px}.pick li{padding:12px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}`;

// In the page, once. Copying works from a file on the disk too, where some browsers refuse the clipboard.
const JS = `const T=JSON.parse(document.getElementById('texts').textContent),say=document.getElementById('say');
async function copy(b){const t=T[b.dataset.copy];let ok=false;try{await navigator.clipboard.writeText(t);ok=true}catch{const a=document.createElement('textarea');a.value=t;a.style.position='fixed';a.style.opacity='0';document.body.append(a);a.select();try{ok=document.execCommand('copy')}catch{}a.remove();b.focus({preventScroll:true})}
const was=b.dataset.was||(b.dataset.was=b.textContent);b.textContent=ok?'Copied':'Not copied';say.textContent=ok?'Copied. Paste it into your coding tool.':'Your browser refused to copy. Open fix-pack.md and copy it there.';clearTimeout(b.t);b.t=setTimeout(()=>{b.textContent=was},2000)}
document.addEventListener('click',e=>{const b=e.target.closest('[data-copy]');if(b)copy(b);const m=e.target.closest('.more');if(m){const o=m.getAttribute('aria-expanded')!=='true';m.setAttribute('aria-expanded',o);m.nextElementSibling.classList.toggle('open',o)}if(e.target.closest('#all')){clear();picks[0].firstElementChild.focus()}const l=e.target.closest('[data-level]');if(l){clear();set(picks[0],[...picks[0].querySelectorAll('li')].find(x=>x.dataset.v===l.dataset.level));document.getElementById('findings').scrollIntoView({behavior:calm?'auto':'smooth'})}const j=e.target.closest('a[href^="#P"]');if(j)clear();for(const p of picks)if(!p.contains(e.target))shut(p)});
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,clear=()=>{for(const p of picks)set(p,p.querySelector('li'))};
const cards=[...document.querySelectorAll('.card')],picks=[...document.querySelectorAll('.pick')],on=p=>p.querySelector('[aria-selected=true]').dataset.v;
function shut(p,back){p.lastElementChild.hidden=true;p.firstElementChild.setAttribute('aria-expanded','false');if(back)p.firstElementChild.focus()}
function set(p,li){for(const x of p.querySelectorAll('li'))x.setAttribute('aria-selected',x===li);p.querySelector('button span').textContent=li.textContent;show()}
for(const p of picks){const [b,ul]=p.children,open=()=>{ul.hidden=false;ul.classList.remove('up');const r=ul.getBoundingClientRect();ul.classList.toggle('up',r.bottom>innerHeight-8&&b.getBoundingClientRect().top>r.height+8);b.setAttribute('aria-expanded','true');p.querySelector('[aria-selected=true]').focus()};
b.addEventListener('click',()=>ul.hidden?open():shut(p));b.addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();open()}});
ul.addEventListener('click',e=>{const li=e.target.closest('li');if(li){set(p,li);shut(p,1)}});
ul.addEventListener('keydown',e=>{const all=[...ul.children],i=all.indexOf(document.activeElement),to={ArrowDown:i+1,ArrowUp:i-1,Home:0,End:all.length-1}[e.key];if(to!==undefined){e.preventDefault();(all[to]||all[i]).focus()}else if(e.key==='Enter'||e.key===' '){e.preventDefault();set(p,all[i]);shut(p,1)}else if(e.key==='Escape')shut(p,1);else if(e.key==='Tab')shut(p)})}
function show(){const [l,s,k]=picks.map(on);let n=0;for(const c of cards){const y=(!l||c.dataset.severity===l)&&(!s||c.dataset.screens==='all'||c.dataset.screens.split(' ').includes(s))&&(!k||c.dataset.kind===k);c.hidden=!y;n+=y}document.querySelector('.none').hidden=n>0;document.getElementById('count').textContent=n===cards.length?'All '+n+' shown':n+' of '+cards.length+' shown'}
// Ticking off a fix: in the list and on its card. Kept in this browser when it allows that for a file.
const KEY='shipright:'+document.body.dataset.audit,ticks=[...document.querySelectorAll('[data-done]')];let done=new Set;try{done=new Set(JSON.parse(localStorage.getItem(KEY)||'[]'))}catch{}
function tick(){for(const x of ticks){x.checked=done.has(x.dataset.done);const li=x.closest('.rows li');if(li)li.classList.toggle('done',x.checked)}const n=cards.filter(c=>done.has(c.id)).length;document.getElementById('progress').textContent=n+' of '+cards.length+' fixed'}
document.addEventListener('change',e=>{const x=e.target.closest('[data-done]');if(!x)return;x.checked?done.add(x.dataset.done):done.delete(x.dataset.done);try{localStorage.setItem(KEY,JSON.stringify([...done]))}catch{}tick()});tick();show()`;

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const level = n => `<span class="level l${n}">${SEVERITY[n]}</span>`;
// "3 Major, 5 Minor", the worst first.
const levels = fixes => [4, 3, 2, 1].map(n => [n, fixes.filter(p => p.severity === n).length]).filter(([, k]) => k);

function html({ f, t, screens, parts, pictures, coverage, texts, held, unseen, id, since }) {
  const arrow = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="#57606a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4l4 4 4-4"/></svg>';
  const pick = (id, label, all, options) => `<div><span class="name" id="${id}">${label}</span><div class="pick"><button type="button" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="${id} ${id}-now"><span id="${id}-now">${all}</span>${arrow}</button><ul role="listbox" aria-labelledby="${id}" hidden>${[['', all], ...options].map(([v, n], i) => `<li role="option" tabindex="-1" data-v="${esc(v)}" aria-selected="${!i}">${esc(t(n))}</li>`).join('')}</ul></div></div>`;
  const inPart = new Map(parts.flatMap((p, i) => p.fixes.map(x => [x.id, i + 1])));
  // The worst first, and inside a priority in the order of the parts.
  const all = parts.flatMap(p => p.fixes).sort((a, b) => b.severity - a.severity), kinds = [...new Set(all.map(p => p.kind))], on = screens.filter(s => all.some(p => p.screens === 'all' || p.screens.includes(s.id)));
  const list = lines => `<ul class="good">${lines.map(n => `<li>${esc(t(n))}</li>`).join('')}</ul>`;
  const section = (title, lines) => lines?.length ? `<h2>${title}</h2>${list(lines)}` : '';
  // A view of the same page ("Home (#book)") is the same place to a reader.
  const whereOf = p => { if (p.screens === 'all') return 'Every screen'; const names = [...new Set(p.screens.map(id => screens.find(s => s.id === id).name.replace(/ \(#[^)]*\)$/, '')))]; return names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more screens` : names.join(', '); };
  const card = p => { const pic = pictures.get(p.id); return `<article class="card${pic ? '' : ' plain'}" id="${p.id}" data-severity="${p.severity}" data-kind="${esc(p.kind)}" data-screens="${p.screens === 'all' ? 'all' : p.screens.join(' ')}"><div class="text"><p class="meta">${level(p.severity)}<span>${p.id} · ${esc(p.kind)} · ${esc(t(whereOf(p)))}${parts.length > 1 ? ` · in part ${inPart.get(p.id)}` : ''}</span></p><h3>${esc(t(p.problem))}</h3>${p.compare ? `<p class="soft">${esc(t(p.compare.app))}: ${esc(t(p.compare.does))} (<a href="${esc(p.compare.link)}">source</a>)</p>` : ''}<div class="do"><button type="button" data-copy="${p.id}" aria-label="Copy fix ${p.id}">Copy fix</button><label class="fixed"><input type="checkbox" data-done="${p.id}"> Fixed</label></div><button type="button" class="more" aria-expanded="false">See the fix</button><div class="fix"><div><ol>${p.do.map(d => `<li>${esc(t(d))}</li>`).join('')}</ol><p class="soft">Stays: ${esc(t(p.keep))}</p><p class="soft">Done when: ${esc(t(p.check))}</p></div></div></div>${pic ? `<img src="${pic.url}" width="${pic.w}" height="${pic.h}" alt="${esc(`Where ${p.id} is on the screen`)}">` : ''}</article>`; };
  // A part says which problems it fixes, so nobody has to paste it blind.
  const part = (p, i) => `<section class="part"><div class="head"><div><h3>Part ${i + 1} of ${parts.length}: ${esc(p.title)}</h3><p class="meta">${many(p.fixes.length, 'fix', 'fixes')}: ${levels(p.fixes).map(([n, k]) => `${k} ${SEVERITY[n]}`).join(', ')}</p></div><button type="button"${i ? '' : ' class="main"'} data-copy="part${i + 1}">Copy part ${i + 1}</button></div><button type="button" class="more" aria-expanded="${!i}">What this part fixes</button><div class="fix${i ? '' : ' open'}"><div><ul class="rows">${p.fixes.map(x => `<li><label class="tick"><input type="checkbox" data-done="${x.id}" aria-label="${x.id} is fixed"></label>${level(x.severity)}<a href="#${x.id}">${esc(t(x.problem))}</a></li>`).join('')}</ul></div></div></section>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(t(f.app))}: audit</title><style>${CSS}</style></head><body data-audit="${esc(id)}"><main>
<h1>${esc(t(f.app))}</h1><p class="lead">${esc(t(f.summary))}</p>
${all.length ? `<div class="tally" role="group" aria-label="Show the problems by priority">${levels(all).map(([n, k]) => `<button type="button" data-level="${n}">${level(n)}${many(k, 'problem')}</button>`).join('')}</div>` : ''}
<p class="cover soft">${esc(coverage)}</p>
${since.line ? `<p class="cover">${esc(since.line)}</p>` : ''}<h2>What is great</h2>${list(f.good)}
${since.fixed.length ? `<h2>Fixed since the last audit</h2>${list(since.fixed)}` : ''}${parts.length ? `<div class="top"><h2>Fix it</h2><p class="meta" id="progress" role="status">0 of ${all.length} fixed</p></div>
<p class="how">Copy part 1 and paste it into your coding tool. When it is done, look at your app, tick off what is fixed, and go on with the next part. Want only one fix? Click a problem and copy just that one.</p>
<div class="parts">${parts.map(part).join('')}${parts.length > 1 ? `<section class="part"><div class="head"><div><h3>All parts in one go</h3><p class="meta">For tools that can work for a long time. Your AI still does them part by part.</p></div><button type="button" data-copy="all">Copy all ${all.length}</button></div></section>` : ''}</div>
${f.questions?.length ? `<h2>${many(f.questions.length, 'question')} only you can answer</h2><p class="why">These may be on purpose, so they are not in the fixes. Copy them, write your answers, and paste them into your coding tool. Fine as it is? Then skip them.</p>${list(f.questions)}<button type="button" class="ask" data-copy="questions">Copy the questions</button>` : ''}
<div class="top" id="findings"><h2>Every finding</h2><p class="meta" id="count" role="status">All ${all.length} shown</p></div><p class="why">Is one of these wrong? Tell the AI that ran the audit: "${all[0].id} is not a problem, because ...". Then no later audit brings it back.</p><div class="filters">${pick('level', 'Priority', 'All priorities', levels(all).map(([n]) => [String(n), SEVERITY[n]]))}${pick('screen', 'Screen', 'All screens', on.map(s => [s.id, s.name]))}${pick('kind', 'Kind', 'All kinds', kinds.map(k => [k, k]))}</div>
<div class="cards">${all.map(card).join('')}<div class="none" hidden><p>Nothing here with these filters.</p><button type="button" id="all">Show all</button></div></div>` : `<h2>Nothing to fix</h2><p>The audit found no problems.</p>${section('Questions for you', f.questions)}`}
${f.compare?.length ? `<h2>How others do it</h2><ul class="good">${f.compare.map(c => `<li>${esc(t(`${c.job}: ${c.app} ${c.does}`))} (<a href="${esc(c.link)}">source</a>)${c.changes ? `. ${esc(t(c.changes))}` : ''}</li>`).join('')}</ul>` : ''}
${held.length || unseen.length ? `<h2>Not checked, and why</h2><p class="why">Try these yourself once. Or run the audit again on a test copy of your app, where nothing it presses can reach a real person.</p>${held.length ? `<h3>Not pressed, to be safe</h3><p class="why soft">In a live app these could send, change or delete something.</p>${list(held)}` : ''}${unseen.length ? `<h3>Not seen</h3>${list(unseen)}` : ''}` : ''}${section('Left in your app', f.left_behind)}
<p class="sr" role="status" id="say"></p></main><script type="application/json" id="texts">${JSON.stringify(texts).replace(/</g, '\\u003c')}</script>${parts.length ? `<script>${JS}</script>` : ''}</body></html>`;
}

export async function report(audit) {
  const { errors } = check(audit);
  if (errors.length) return { errors };
  const f = readFindings(audit), screens = screensOf(audit), { leads, coverage } = readJson(join(audit, 'leads.json')), sheets = readJson(join(audit, 'sheets', 'sheets.json')) || {};
  const m = masker(audit, f.private || []), t = m.text, parts = partsOf(f.findings || []);
  const folder = relative(process.cwd(), audit), rulesAt = folder && !folder.startsWith('..') ? `\`${folder}/ui-rules.md\`` : '`ui-rules.md`, which lies next to this file,';
  const intro = [...rulesText(f.owner_width), ...valuesText(audit, f, t)], after = ['## From now on', '', `Copy ${rulesAt} into the project. Follow ui-rules.md from now on.`, ''];
  const partText = (p, i) => [`## Paste ${i + 1} of ${parts.length}: ${p.title}`, '', ...p.fixes.flatMap(x => fixText(x, screens).map(t))];
  const pack = [`# Fix pack: ${t(f.app)}`, '', `${coverage.line} ${(f.findings || []).length} fixes in ${parts.length} part${parts.length === 1 ? '' : 's'}. Paste one part at a time into your coding tool, with the rules and values above it.`, '', ...intro, ...parts.flatMap(partText), ...after].join('\n');
  const texts = Object.fromEntries([...parts.map((p, i) => [`part${i + 1}`, [...intro, ...partText(p, i), ...after].join('\n')]), ...(f.findings || []).map(p => [p.id, [...rulesText(f.owner_width), ...fixText(p, screens).map(t)].join('\n')])]);

  if (parts.length > 1) texts.all = [...intro, `Do these ${parts.length} parts one after another. After each part, stop, check the changed screens, and say in one line what you did.`, '', ...parts.flatMap(partText), ...after].join('\n');
  if (f.questions?.length) texts.questions = [`An audit of ${t(f.app)} left ${many(f.questions.length, 'question')}. My answers stand under each one. Change the app only where my answer asks for it.`, '', ...f.questions.flatMap((q, i) => [`${i + 1}. ${t(q)}`, '   My answer: ', ''])].join('\n');
  const pictures = new Map(), without = [], { chromium } = loadPlaywright('report'), browser = await launch(chromium, {}, 'report');
  try {
    const page = await browser.newPage();
    for (const p of f.findings || []) {
      for (const pic of pictureOf(p, audit, leads, screens, sheets)) {
        const file = join(audit, pic.file), covers = m.boxes(file);
        if (!covers || !pngSize(file)) continue;
        const drawn = await page.evaluate(DRAW, { src: dataUrl(file), covers, box: pic.box, same: pic.same ? dataUrl(join(audit, pic.same)) : null }).catch(() => null);
        if (drawn) { pictures.set(p.id, drawn); break; }
      }
      if (!pictures.has(p.id)) without.push(p.id);
    }
  } finally { await browser.close(); }

  const explore = readJson(join(audit, 'explore', 'explore.json')) || {}, short = n => n.length > 40 ? `${n.slice(0, 37).replace(/\s+\S*$/, '')}...` : n;
  const some = xs => { const q = [...new Set(xs.map(x => `"${short(x)}"`))]; return q.length > 12 ? `${q.slice(0, 12).join(', ')} and ${q.length - 12} more` : q.join(', '); };
  // A link to another site or a mail address was not followed, but there is nothing to check about it either.
  const left = status => [...new Set((explore.accounted || []).filter(a => a.status === status && !/^(leads to another site|leaves the browser)/.test(a.why || '')).map(a => t(a.control)).filter(n => !/^\([a-z ]+hidden\)$/.test(n)))];
  const walked = existsSync(join(audit, 'walks')) ? readdirSync(join(audit, 'walks')).map(n => readJson(join(audit, 'walks', n, 'walk.json'))).filter(Boolean) : [];
  const steps = [...new Set(walked.flatMap(w => Object.values(w.widths || {}).flatMap(r => (r.steps || []).filter(x => x.held).map(x => `"${x.target || x.do}", while trying to: ${w.task}`))))];
  const held = [...(left('held').length ? [some(left('held'))] : []), ...steps];
  const unseen = [...(left('could not').length ? [`Would not open: ${some(left('could not'))}`] : []), ...((readJson(join(audit, 'screens', 'crawl.json')) || {}).not_followed || []).map(n => n.note), ...(f.not_seen || [])];
  const c = coverage.controls, plain = coverage.screens && c ? `The audit saw ${coverage.screens.seen} of ${coverage.screens.of} screens and ${many(c.controls, 'button, link and field', 'buttons, links and fields')}. It opened ${c.opened}, ${c.same} work the same as those${c.held ? `, and it left ${c.held} alone to be safe` : ''}${c.could_not ? `. ${c.could_not} would not open` : ''}.` : coverage.line;
  // What became of the findings of earlier audits. Two of them may be one finding now.
  const before = f.earlier || [], still = new Set(before.filter(e => e.now === 'still').map(e => e.as)), known = new Map(earlierFindings(audit).map(p => [p.was, p]));
  const fixedNow = before.filter(e => e.now === 'fixed' && known.has(e.was)), fixedText = [...new Set(fixedNow.map(e => known.get(e.was).problem))];
  const days = [...new Set([...known.values()].map(p => p.date))].sort(), fresh = (f.findings || []).filter(p => !still.has(p.id)).length;
  const since = { fixed: fixedText, line: before.length && days.length ? `Since the audit of ${days[days.length - 1]}: ${fixedText.length} fixed, ${still.size} still there, ${fresh} new.` : '' };
  unseen.push(...before.filter(e => e.now === 'not seen' && known.has(e.was)).map(e => `Found last time, not looked at now: ${known.get(e.was).problem} ${e.saw}`));
  const page = html({ f, t, screens, parts, pictures, coverage: plain, texts, held, unseen, id: basename(audit), since });
  // The last look: nothing private in the words of either file.
  const left2 = [...new Set([pack, page.replace(/data:image\/[^"]+/g, '')].flatMap(m.private))];
  if (left2.length) return { errors: [`Something private is still in the text (${left2.length} place(s)). Take it out of findings.json, or add it to "private".`] };
  writeFileSync(join(audit, 'fix-pack.md'), pack);
  writeFileSync(join(audit, 'report.html'), page);
  // The skill carries its own copy: an installed skill has no repository around it.
  copyFileSync(join(here, '..', 'references', 'ui-rules.md'), join(audit, 'ui-rules.md'));
  noteFolders(audit);
  return { errors: [], parts, findings: (f.findings || []).length, without, names: m.names.length, bytes: page.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const audit = auditFolder(process.argv.slice(2));
  if (!audit || !existsSync(audit)) { console.error('usage: node <skill>/scripts/report.mjs --audit <audit folder>'); process.exit(2); }
  const r = await report(resolve(audit));
  if (r.errors.length) { console.log(`report: nothing written, ${r.errors.length} to fix in findings.json\n${r.errors.map(e => `- ${e}`).join('\n')}`); process.exit(1); }
  console.log(`report: ${r.findings} fixes in ${r.parts.length} part(s), ${Math.round(r.bytes / 1024)} KB · ${join(audit, 'report.html')} · ${join(audit, 'fix-pack.md')}${r.without.length ? `\nNo picture for ${r.without.join(', ')}: give them "picture": { "sheet", "box" }.` : ''}\nHidden: ${r.names} name(s), and every email, phone number, private link and key. Look at the pictures once: add a name that still shows to "private" in findings.json and run this again.`);
}

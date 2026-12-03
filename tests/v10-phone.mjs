#!/usr/bin/env node
// The phone checks added in 0.10 (brief step 8): every screen is also saved as an emulated iPhone 15,
// and the crawl lists what only a real phone can prove ("## Test on a real phone").
// Run them alone: node tests/v10-phone.mjs
import { readFileSync, existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const S = 'skills/shipright-audit/scripts/';
const tmp = name => mkdtempSync(join(tmpdir(), `${name}-`));
const readJson = (file, fallback = {}) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
const runNode = (args, env = {}) => new Promise(res => {
  const p = spawn(process.execPath, args, { cwd: root, env: { ...process.env, ...env } });
  let out = '', err = '';
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
  p.on('close', code => res({ code, out, err }));
});
// Serve a fixture folder over http (so the crawl treats it as a live app). It records every page it
// hands out, with the user agent that asked, and every call to /api/. The cookie tells the pages a test
// is listening: without it they stay quiet, so a crawl by file path gets no 404.
async function serveApp(dir) {
  const hits = [], loads = [];
  const server = createServer((req, res) => {
    const path = req.url.split('?')[0];
    if (path.startsWith('/api/')) { hits.push(decodeURIComponent(req.url.slice(5))); res.writeHead(204); return res.end(); }
    const file = join(root, dir, path === '/' ? 'index.html' : path.slice(1));
    if (!/^\/[\w.-]*$/.test(path) || !file.endsWith('.html') || !existsSync(file)) { res.writeHead(404); return res.end(); }
    loads.push({ page: path.slice(1) || 'index.html', phone: /iPhone/.test(req.headers['user-agent'] || '') });
    res.writeHead(200, { 'content-type': 'text/html', 'set-cookie': 'sr_tell=1; Path=/' }); res.end(readFileSync(file));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/index.html`, hits, loads, stop: () => server.close() };
}
// A PNG keeps its width in bytes 16 to 19 and its height in bytes 20 to 23.
const pngWidth = file => { try { return readFileSync(file).readUInt32BE(16); } catch { return 0; } };

export async function phoneTests(ok, { hasPw } = {}) {
  if (!hasPw) return;
  const PAGES = ['index.html', 'plain.html', 'record.html'];
  const crawl = async (extra = []) => {
    const app = await serveApp('tests/fixtures/device-app');
    const o = tmp('v10-phone');
    const r = await runNode([S + 'crawl.mjs', app.url, ...extra, '--out', o]);
    app.stop();
    const json = readJson(join(o, 'crawl.json'), { screens: [], device_features: [], phone_emulation: { how: `did not run: exit ${r.code} ${r.err.trim().split('\n').pop().slice(0, 160)}`, notes: [] } });
    return { o, r, json, hits: app.hits, loads: app.loads, md: existsSync(join(o, 'crawl.md')) ? readFileSync(join(o, 'crawl.md'), 'utf8') : '' };
  };
  const on = await crawl(), off = await crawl(['--no-emulate']);
  const screens = on.json.screens, pe = on.json.phone_emulation || { notes: [] };
  const idOf = page => (screens.find(s => s.url.endsWith('/' + page)) || {}).id;

  // (1) Every screen has an emulated-phone screenshot, on disk, as wide as the phone's screen.
  const shots = screens.map(s => (s.shots || {}).iphone);
  ok('phone: every screen has shots.iphone in crawl.json and the file is on disk, 393px wide',
    on.r.code === 0 && screens.length === 3 && shots.every(f => f && existsSync(join(on.o, f)) && pngWidth(join(on.o, f)) === 393) && pe.device === 'iPhone 15' && pe.screens === 3 && /CDP|second browser context/.test(pe.how || '') && /Emulated phone: 3 of 3 screens were also seen as an iPhone 15 and saved as sNN-iphone\.png/.test(on.md),
    `${screens.length} screens, shots: ${shots.map(f => f ? `${f} ${pngWidth(join(on.o, f))}px` : 'none').join(', ')}; how: ${pe.how}`);

  // (2) The emulated pass looked like a phone to the app: each page was asked for once more with an
  // iPhone user agent, and ran with touch at 393 wide. The crawl before it was not touched: its loads
  // came first, as a desktop, and its shots are 1280 and 390 wide. The page ended as a desktop again.
  const seen = on.hits.filter(h => h.startsWith('seen?')).map(h => Object.fromEntries(new URLSearchParams(h.slice(5))));
  const asPhone = seen.filter(h => h.ua === 'iphone'), asDesktop = seen.filter(h => h.ua === 'desktop');
  const phoneLoads = on.loads.filter(l => l.phone).map(l => l.page).sort(), desktopLoads = on.loads.filter(l => !l.phone).map(l => l.page).sort();
  const firstPhone = on.loads.findIndex(l => l.phone);
  const widths = n => screens.map(s => pngWidth(join(on.o, (s.shots || {})[n] || 'none')));
  ok('phone: the emulated pass loaded each page once more with touch and an iPhone user agent, and the 1280 and 390 shots are unchanged',
    phoneLoads.join() === PAGES.join() && desktopLoads.join() === PAGES.join() && firstPhone === 3 && on.loads.slice(firstPhone).every(l => l.phone)
    && asPhone.length === 3 && asPhone.every(h => h.touch === '1' && h.width === '393') && asDesktop.length === 3 && asDesktop.every(h => h.touch === '0')
    && widths('desktop').every(w => w === 1280) && widths('phone').every(w => w === 390) && (pe.desktop_restored === true || /second browser context/.test(pe.how || '')) && screens.every(s => s.sideways_scroll === false),
    `page loads: ${on.loads.map(l => `${l.page}${l.phone ? ' (iPhone)' : ''}`).join(', ')}; pages said: ${seen.map(h => `${h.page} touch=${h.touch} ua=${h.ua} width=${h.width}`).join(' | ')}; desktop shots ${widths('desktop').join('/')}, phone shots ${widths('phone').join('/')}, desktop restored: ${pe.desktop_restored}`);

  // (3) The camera page with a "1080p 60fps" option: one line under "Test on a real phone" names it.
  const features = on.json.device_features || [];
  const camera = features.find(f => f.feature === 'camera') || { screens: [], signals: [], quality: [] };
  const section = (on.md.split('## Test on a real phone')[1] || '').split('\n## ')[0];
  const line = section.split('\n').find(l => l.startsWith('- Camera')) || '';
  ok('real phone: the camera page with a "1080p 60fps" option gives a "Test on a real phone" line that names it',
    new RegExp(`^- Camera \\(Record on ${idOf('record.html')}\\): record 30 seconds at 1080p 60fps on a real phone, then play it back\\. No emulator proves resolution or frame rate\\.`).test(line)
    && camera.screens.join() === idOf('record.html') && camera.signals[0] === 'a Record button' && camera.signals.includes('getUserMedia') && (camera.quality || [])[0] === '1080p 60fps' && camera.quality.includes('720p 30fps') && /at 1080p 60fps/.test(camera.try || ''),
    line || `no Camera line; features: ${features.map(f => f.feature).join(', ') || 'none'}`);

  // (4) The About page says "Download our brochure by mail" in plain text, and every page has a "Record"
  // link in its navigation. Neither is a feature: nothing is listed for the About page or the home page.
  const elsewhere = features.filter(f => f.screens.some(id => id !== idOf('record.html')));
  ok('real phone: "Download our brochure by mail" as plain text adds no feature, and a "Record" link in the navigation adds none',
    !!idOf('plain.html') && elsewhere.length === 0 && !features.some(f => ['downloads', 'payments', 'notifications', 'speech recognition'].includes(f.feature)) && !/Downloads|Payments/.test(section),
    `features: ${features.map(f => `${f.feature} on ${f.screens.join('+')}`).join(', ') || 'none'}`);

  // (5) --no-emulate skips the pass: no iPhone shots, no page asked for as a phone, and crawl.md says so.
  // The list of device features does not need the pass: it is still there.
  const offShots = existsSync(off.o) ? readdirSync(off.o).filter(f => /-iphone\.png$/.test(f)) : ['?'];
  const offPe = off.json.phone_emulation || {};
  ok('phone: --no-emulate skips the emulated pass and says so',
    off.r.code === 0 && off.json.screens.length === 3 && offShots.length === 0 && off.json.screens.every(s => !('iphone' in s.shots) && !('sideways_scroll' in s)) && offPe.screens === 0 && /skipped \(--no-emulate\)/.test(offPe.how || '')
    && off.loads.length === 3 && off.loads.every(l => !l.phone) && /Emulated phone: skipped \(--no-emulate\)/.test(off.md) && (off.json.device_features || []).some(f => f.feature === 'camera' && (f.quality || [])[0] === '1080p 60fps'),
    `${offShots.length} iPhone shot(s), ${off.loads.filter(l => l.phone).length} page load(s) as a phone, how: ${offPe.how}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let hasPw = false;
  try { createRequire(join(root, 'package.json'))('playwright'); hasPw = true; } catch {}
  const results = [];
  await phoneTests((name, pass, note = '') => results.push({ name, pass, note }), { hasPw });
  for (const t of results) console.log(`${t.pass ? 'PASS' : 'FAIL'}  ${t.name}${t.note ? `  (${t.note})` : ''}`);
  const failed = results.filter(t => !t.pass).length;
  console.log(`\n${results.length - failed} of ${results.length} checks pass${hasPw ? '' : ' (Playwright not installed: browser checks skipped)'}`);
  process.exit(failed ? 1 : 0);
}

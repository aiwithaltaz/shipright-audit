#!/usr/bin/env node
// Improve 0.14: a look people would remember (BRIEF-improve-0.14.md). tests/run.mjs runs these through
// run14(ok, { hasPw }). Run them alone: node tests/v14.mjs
//   1. deal-look.mjs: another card on most runs, the same card for the same seed.
//   2. images.mjs: every way a page can name a picture, and what is none.
//   3. setup.mjs: inspiration/, and a folder that holds only the owner's finds is still a fresh one.
//   4. check-improve.mjs on the fixture: --step hunt, a reference in a mockup (under another name too), a
//      rejected round, and a folder from before 0.14.
//   5. shoot-mockups.mjs: a mockup shows the pictures in images/, and a changed picture is shot again.
// The one failing case per rule stands in the self-tests of check-improve.mjs and check-build.mjs, and the 6 tile
// pictures and the whole way through in tests/v12.mjs.
import { readFileSync, writeFileSync, copyFileSync, rmSync, existsSync, readdirSync, mkdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { improved, png } from './v12.mjs';
import { imagesIn, placeholdersIn, withoutAlt, weightOf } from '../skills/shipright-improve/scripts/images.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const I = join(root, 'skills', 'shipright-improve', 'scripts');
const run = (script, args, cwd = root) => spawnSync(process.execPath, [join(I, script), ...args], { cwd, encoding: 'utf8' });
const runAsync = (script, args) => new Promise(done => { const p = spawn(process.execPath, [join(I, script), ...args], { cwd: root }); let stdout = '', stderr = ''; p.stdout.on('data', d => { stdout += d; }); p.stderr.on('data', d => { stderr += d; }); p.on('close', status => done({ status, stdout, stderr })); });
const gate = (dir, step) => run('check-improve.mjs', [dir, '--step', String(step)]);
const one = r => r.status === 1 && /^FAIL: 1 problem/.test(r.stdout);
const lastLine = r => (r.stdout + r.stderr).trim().split('\n').pop().slice(0, 200);
const editJson = (file, fn) => { const j = JSON.parse(readFileSync(file, 'utf8')); fn(j); writeFileSync(file, JSON.stringify(j)); };

// ---- 1. deal-look.mjs ----------------------------------------------------------------------------
export function dealTests(ok) {
  const cards = [1, 2, 3, 4, 5, 6].map(() => run('deal-look.mjs', []).stdout), same = [1, 2].map(() => run('deal-look.mjs', ['--seed', '7']).stdout), bad = run('deal-look.mjs', ['--seed', 'x']);
  ok('improve deal-look: another card on most runs, the same card for the same seed, and a wrong seed is refused', new Set(cards).size >= 5 && same[0] === same[1] && /type/i.test(same[0]) && bad.status === 2, `${new Set(cards).size} of 6 differ`);
}

// ---- 2. images.mjs -------------------------------------------------------------------------------
export function imageTests(ok) {
  const at = html => imagesIn(html, '/m'), names = html => at(html).map(i => i.name).join();
  const cases = [
    ['<img src="a.png">', 'a.png'], ["<img alt='x > y' src='a%20b.png?v=2'>", 'a b.png'], ['<img srcset="a.webp 1x, b.webp 2x">', 'a.webp,b.webp'],
    ['<div style="background: url(&quot;a.jpg&quot;)">', 'a.jpg'], ['<style>i { background: url(a.avif) }</style>', 'a.avif'], ['<style>i { background: image-set("a.png" 1x) }</style>', 'a.png'],
    ['<svg><image href="a.png"/></svg>', 'a.png'], ['<video poster="a.jpg"><source src="film.mp4"></video>', 'a.jpg'], ['<script>x.src = "../images/a.webp"</script>', 'a.webp'],
    ['<object data="a.svg"></object>', 'a.svg'], ['<!-- <img src="a.png"> -->', ''], ['<a href="a.png">open</a>', ''], ['<style>@font-face { src: url(a.woff2) } i { mask: url(#m) }</style>', ''], ['<link rel="stylesheet" href="a.css">', ''],
  ];
  const wrong = cases.filter(([html, want]) => names(html) !== want).map(([html]) => `${html} gives "${names(html)}"`);
  const far = ['<img src="https://x.example/a.png">', '<i style="background:url(//x.example/a.png)">', '<base href="https://x.example/">'].every(h => at(h).some(i => i.kind === 'far'));
  const data = at(`<img src="data:image/png;base64,${Buffer.from('abc').toString('base64')}">`)[0];
  ok('improve images: every way a page names a picture is read, and a comment, a link or a font is not one', !wrong.length && far && data?.bytes.toString() === 'abc', wrong.join(' | ') || `${cases.length} cases`);
  ok('improve images: placeholders, a missing alt, and one weight for the files of one picture', placeholdersIn('<i data-image-placeholder="a.webp"></i>').join() === 'a.webp' && withoutAlt('<img src="a.png"><img src="b.png" alt><img alt="" src="c.png">').join() === 'a.png' && weightOf([{ group: 1, bytes: Buffer.alloc(5) }, { group: 1, bytes: Buffer.alloc(9) }, { group: 2, bytes: Buffer.alloc(1) }]) === 10);
}

// ---- 3 and 4. A run's folder, and the gate -------------------------------------------------------
export function folderTests(ok) {
  const p = improved(), info = JSON.parse(readFileSync(join(p.dir, 'improve.json'), 'utf8'));
  const hunt = gate(p.dir, 'hunt'), early = improved((f, t) => (f === 'decisions.json' ? '' : t)), noAnswer = gate(early.dir, 'hunt');
  ok('improve hunt: the fixture hunt passes --step hunt, with and without an answer from the owner, and setup made inspiration/', hunt.status === 0 && /^PASS: steps 1 to 2 and the look hunt/.test(hunt.stdout) && noAnswer.status === 0 && existsSync(join(p.dir, 'inspiration')) && info.made_by === '0.14', lastLine(hunt));
  rmSync(join(p.dir, 'look-hunt.md'));
  const two = gate(p.dir, 2), without = gate(p.dir, 'layout');
  ok('improve hunt: it comes after Step 2 and before the layouts', two.status === 0 && one(without) && /look-hunt\.md is missing/.test(without.stdout), lastLine(without));

  // A picture from the references in a mockup: by its own name, and as a copy with another name.
  const named = improved((f, t) => (f === 'directions/c.html' ? t.replace('</main>', '<img src="../references/r03.png" alt=""></main>') : t)), direct = gate(named.dir, 3);
  const copied = improved((f, t) => (f === 'mockups/library.html' ? t.replace('index-cards.svg', 'my-own-drawing.png') : f === 'design-system.md' || f === 'images/list.md' ? t.replace('index-cards.svg', 'my-own-drawing.png') : t)), shots = join(copied.dir, 'mockups', 'shots');
  copyFileSync(join(copied.dir, 'references', 'r05.png'), join(copied.dir, 'images', 'my-own-drawing.png'));
  mkdirSync(shots, { recursive: true });
  for (const s of ['home', 'chat', 'library']) for (const w of [1280, 390]) writeFileSync(join(shots, `${s}-${w}.png`), 'png');
  const hidden = gate(copied.dir, 5);
  ok('improve gate: a picture from references/ fails in a tile, and in a mockup under another name', one(direct) && /directions\/c\.html: it shows references\/r03\.png/.test(direct.stdout) && one(hidden) && /mockups\/library\.html: it shows references\/r05\.png \(as my-own-drawing\.png\)/.test(hidden.stdout), `${lastLine(direct)} / ${lastLine(hidden)}`);

  // The owner turned a round down. The 3 directions of the fixture are the new ones.
  const round = old => {
    const q = improved((f, t) => (f === 'look-hunt.md' ? t.replace('## Compared', `## Kept, round 2\n\n| # | What | Category | Picture | Link | Organization |\n|---|---|---|---|---|---|\n${[9, 10, 11, 12, 13].map(n => `| R${n} | Page ${n} | Other category: print | none: the page allows no picture | https://second.example/${n} | One thing first |`).join('\n')}\n\n## Compared`)
      : f === 'references/board.html' ? t + [9, 10, 11, 12, 13].map(n => `<a href="https://second.example/${n}">${n}</a>`).join('') : t));
    editJson(join(q.dir, 'decisions.json'), d => { d.rejected = [{ round: 1, off: 'too plain', owner_words: 'boring, all three', directions: [{ name: 'Quiet office', signature: 'a thin line that follows you', type: 'one light sans', color: 'white, pale blue' }, { name: 'Morning paper', signature: 'a headline for each chat', type: 'condensed newspaper serif', color: 'newsprint grey, black' }, old] }]; });
    return gate(q.dir, 3);
  };
  const fresh = round({ name: 'Filing room', signature: 'paper clips hold chats together', type: 'rounded sans', color: 'manila, blue ink' }), again = round({ name: 'Marker', signature: 'a yellow stroke under the words an answer comes from', type: 'large serif question, sans controls', color: 'highlighter yellow, white, ink black' });
  ok('improve gate: after a rejected round 3 new directions pass, and one that comes back fails by name', fresh.status === 0 && one(again) && /B \(Highlighter\): it has the signature, type and color of "Marker"/.test(again.stdout), `${lastLine(fresh)} / ${lastLine(again)}`);

  // A folder made before 0.14: no hunt, no roles, no phone tiles, no image plan, and nothing in improve.json.
  const old = improved((f, t) => (f === 'directions.md' ? ['A: Calm studio', 'B: Warm paper', 'C: Night console'].map(x => `## ${x}\n\nStyle tile: directions/${x[0].toLowerCase()}.html\n`).join('\n') : f === 'design-system.md' ? t.replace(/## Images[\s\S]*?(?=## Motion)/, '') : t));
  for (const f of ['look-hunt.md', 'references', 'images', ...readdirSync(join(old.dir, 'directions')).filter(n => n.endsWith('.png')).map(n => `directions/${n}`)]) rmSync(join(old.dir, f), { recursive: true });
  editJson(join(old.dir, 'improve.json'), j => { delete j.made_by; });
  const past = gate(old.dir, 4);
  editJson(join(old.dir, 'decisions.json'), d => { d.direction.choice = ''; });
  const before = gate(old.dir, 3);
  ok('improve gate: a folder from before 0.14 passes when its direction was chosen, and is told what is new when it was not', past.status === 0 && /from before 0\.14/.test(past.stdout) && before.status === 1 && /look-hunt\.md is missing/.test(before.stdout), `${lastLine(past)} / ${before.stdout.split('\n')[0]}`);
}

// ---- 5. shoot-mockups.mjs ------------------------------------------------------------------------
export async function shotTests(ok) {
  const use = (f, t) => (f === 'mockups/library.html' ? t.replace('index-cards.svg', 'block.png') : t);
  const p = improved(use), file = join(p.dir, 'images', 'block.png'), shot = () => readFileSync(join(p.dir, 'mockups', 'shots', 'library-1280.png')), stamp = () => JSON.parse(readFileSync(join(p.dir, 'self-check.json'), 'utf8')).made_from;
  writeFileSync(file, png(96, 64, 40));
  const first = await runAsync('shoot-mockups.mjs', [p.dir]), dark = shot(), was = stamp();
  writeFileSync(file, png(96, 64, 160));
  const second = await runAsync('shoot-mockups.mjs', [p.dir]), light = shot(), now = stamp();
  ok('improve shoot-mockups: a mockup shows the pictures in images/, and a changed picture makes only its own screen shoot again', first.status === 0 && second.status === 0 && !dark.equals(light) && was.library !== now.library && was.home === now.home, `${first.stderr}${second.stderr}`.trim().slice(0, 200));
}

export async function run14(ok, { hasPw } = {}) {
  dealTests(ok);
  imageTests(ok);
  folderTests(ok);
  if (hasPw) await shotTests(ok);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let hasPw = false;
  try { createRequire(join(root, 'package.json'))('playwright'); hasPw = true; } catch {}
  let bad = 0, n = 0;
  await run14((name, pass, note = '') => { n++; if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`); }, { hasPw });
  console.log(`\n${n - bad} of ${n} checks pass`);
  process.exit(bad ? 1 : 0);
}

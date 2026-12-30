#!/usr/bin/env node
// Audit 0.15 (BRIEF-audit-0.15.md): views without an address, every control accounted for,
// the list of checks, and the fix pack with its report.
// Run one part alone: node tests/v15.mjs views
import { readFileSync, readdirSync, writeFileSync, existsSync, mkdtempSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const S = 'skills/shipright-audit/scripts/';
const only = process.argv.slice(2);
const want = p => !only.length || only.includes(p);
let n = 0, bad = 0;
const ok = (name, pass, note = '') => { n++; if (!pass) bad++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${note ? `  (${note})` : ''}`); };
const tmp = name => mkdtempSync(join(tmpdir(), `sr15-${name}-`));
const read = (...p) => { try { return JSON.parse(readFileSync(join(...p), 'utf8')); } catch { return null; } };
const run = (...args) => new Promise(done => { const c = spawn(process.execPath, args, { cwd: root }); let out = ''; c.stdout.on('data', d => { out += d; }); c.stderr.on('data', d => { out += d; }); c.on('close', code => done({ code, out })); });

const serve = dir => new Promise(done => {
  const s = createServer((q, r) => { try { const f = new URL(q.url, 'http://x').pathname; r.writeHead(200, { 'content-type': f.endsWith('.json') ? 'application/json' : 'text/html' }); r.end(readFileSync(join(root, dir, f))); } catch { r.writeHead(404); r.end(); } });
  s.listen(0, '127.0.0.1', () => done({ url: `http://127.0.0.1:${s.address().port}`, stop: () => s.close() }));
});

// Part 1. Tabs with no address are screens, every script measures them, and every control is accounted for.
if (want('views')) {
  const app = 'tests/fixtures/no-address-app/index.html', audit = tmp('views');
  await run(S + 'crawl.mjs', app, '--audit', audit);
  const list = read(audit, 'screens.json') || [];
  const paths = list.map(s => s.clicks.join('>').replace(/ \(\d+\)/, ''));
  ok('views: every tab and menu item with no address is a screen, also the tabs inside Settings', paths.join() === ',Plants,Calendar,Settings,Settings>Reminders,Settings>Units', paths.join() || 'no screens.json');
  ok('views: each one has a name and pictures at both widths', list.length === 6 && list.every(s => s.name && existsSync(join(audit, 'screens', s.shots.desktop)) && existsSync(join(audit, 'screens', s.shots.phone))), list.map(s => s.name).join(', '));
  const c = read(audit, 'screens', 'crawl.json') || {};
  ok('views: "Log out" is never pressed, and is listed with the reason', c.views_held?.length === 1 && c.views_held[0].label === 'Log out' && /risky/.test(c.views_held[0].why), JSON.stringify(c.views_held));
  await Promise.all([run(S + 'visual.mjs', app, '--audit', audit), run(S + 'explore.mjs', app, '--audit', audit), run(S + 'consistency.mjs', app, '--audit', audit)]);
  const v = readFileSync(join(audit, 'visual', 'visual.md'), 'utf8'), co = JSON.stringify(read(audit, 'consistency', 'consistency.json') || {});
  ok('views: the measuring scripts run on all 6', /^6 page\(s\)/m.test(v) && /Reminders/.test(co), v.split('\n')[2]);
  const e = read(audit, 'explore', 'explore.json') || {}, k = e.coverage || {};
  ok('controls: each one ends as opened, same as, held or could not', k.controls > 20 && k.opened + k.same + k.held + k.could_not === k.controls && (e.accounted || []).every(a => a.why), JSON.stringify(k));
  ok('controls: a menu item that shows another view is not called dead', !(e.leads || []).some(l => l.kind === 'dead-control'), (e.leads || []).map(l => l.what).join(' | ').slice(0, 200));
}

// Part 2. Every new check has a view with the mistake and the same view done right (fixtures/behave-app).
// The wrong view gives its own lead and no other, the right one gives none.
const VIEWS = [...readFileSync(join(root, 'tests/fixtures/behave-app/index.html'), 'utf8').matchAll(/^  '?([a-z-]+)'?: w =>/gm)].map(m => m[1]);
async function pairOf(names, extra = []) {
  const app = 'tests/fixtures/behave-app/index.html';
  const [wrong, right] = await Promise.all(['wrong', 'right'].map(async which => {
    const audit = tmp(`behave-${which}`);
    if (names.includes('no-busy-look')) await run(S + 'explore.mjs', app, '--audit', audit, '--widths', '1280', '--routes', `#/no-busy-look/${which}`);
    const r = await run(S + 'behave.mjs', app, '--audit', audit, '--routes', names.map(v => `#/${v}/${which}`).join(','), ...extra);
    return { r, leads: (read(audit, 'behave', 'behave.json') || { leads: [{ kind: `behave.mjs failed: ${r.out.slice(-300)}`, pages: [] }] }).leads, dir: join(audit, 'behave') };
  }));
  for (const v of names) {
    const at = (list, which) => list.filter(l => l.pages.some(p => p.includes(`/${v}/${which}`)));
    const w = at(wrong.leads, 'wrong'), mine = w.find(l => l.kind === v), other = w.filter(l => l !== mine), r = at(right.leads, 'right');
    ok(`${v}: the mistake is found, and nothing else on that view`, !!mine && !other.length, w.map(l => `${l.kind}: ${l.what}`).join(' | ').slice(0, 300) || wrong.leads[0]?.kind || 'no lead');
    ok(`${v}: the same view done right gives no lead`, right.r.code === 0 && !r.length, r.map(l => `${l.kind}: ${l.what}`).join(' | ').slice(0, 300));
  }
}
// These look at each kind of button once in the whole app, or at the app's habit, so each gets a run of its own.
const ALONE = ['ring-on-click', 'no-focus-ring', 'no-press-state', 'message-jumps', 'phone-not-formatted'];
const third = i => VIEWS.filter(v => !ALONE.includes(v)).filter((v, n) => n % 3 === i);
if (want('craft-one')) await pairOf(third(0));
if (want('craft-two')) await pairOf(third(1));
if (want('craft-three')) await pairOf(third(2));
if (want('craft-alone')) for (const v of ALONE) await pairOf([v], /^(message-jumps|phone-not-formatted)$/.test(v) ? ['--use', '--quick'] : ['--quick']);
if (want('real-run')) {
  // What the first real run of 0.15 got wrong, each as a small copy (0.15.2).
  const app = 'tests/fixtures/paws-app/index.html', audit = tmp('paws');
  writeFileSync(join(audit, 'use-limits.json'), JSON.stringify({ answer: 'yes', owner_words: 'Yes', held: [{ action: 'send a request', match: ['Send request', 'Sign and'], held_by: 'audit', rule: 'Never send' }] }));
  const { useLimits, heldBy } = await import('../skills/shipright-audit/scripts/browser.mjs'), lim = useLimits(['--audit', audit]);
  ok('limits: a phrase holds a control only with all its words', !heldBy(lim, 'Leash and name tag') && !!heldBy(lim, 'Sign and send') && !!heldBy(lim, 'Send my request'));
  await run(S + 'crawl.mjs', app, '--audit', audit);
  const names = (read(audit, 'screens.json') || []).map(s => s.name);
  ok('names: a screen behind a # address gets its own name, not the hidden home heading', names.join() === 'Visit a garden,What to bring,Daily tips', names.join(', '));
  await Promise.all([run(S + 'explore.mjs', app, '--audit', audit, '--widths', '1280', '--use'), run(S + 'behave.mjs', app, '--audit', audit)]);
  const ex = read(audit, 'explore', 'explore.json') || { leads: [], toggles: [] }, be = read(audit, 'behave', 'behave.json') || { leads: [{ kind: 'none' }] };
  const kinds = ex.leads.map(l => l.kind);
  ok('switches: a picked day and a list with one open tip are not "not turned back"', !kinds.some(k => /^toggle-/.test(k)), ex.leads.filter(l => /^toggle/.test(l.kind)).map(l => l.what).join(' | ').slice(0, 300));
  ok('switches: the real checkbox is still tried and turned back', JSON.stringify(ex).includes('Leash and name tag') && (ex.toggles || ex.switches || []).some(t => /Leash/.test(t.switch) && t.flipped && t.restored), JSON.stringify((ex.toggles || ex.switches || []).map(t => [t.switch, t.flipped, t.restored, t.skipped])).slice(0, 400));
  ok('focus ring: a ring on the box around a field counts', !be.leads.some(l => l.kind === 'no-focus-ring'), be.leads.filter(l => l.kind === 'no-focus-ring').map(l => l.what).join(' | '));
  await run(S + 'leads.mjs', '--audit', audit);
  writeFileSync(join(audit, 'sheets', 'h01.png'), readFileSync(join(audit, 'sheets', 's01.png')));
  writeFileSync(join(audit, 'sheets', 'sheets.json'), JSON.stringify({ ...read(audit, 'sheets', 'sheets.json'), h01: [{ x: 0, y: 0, w: 10, scale: 1, file: 'sheets/h01.png' }] }));
  await run(S + 'leads.mjs', '--audit', audit);
  ok('sheets: a picture the reviewer added stays when the leads are made again', existsSync(join(audit, 'sheets', 'h01.png')) && !!(read(audit, 'sheets', 'sheets.json') || {}).h01 && !!(read(audit, 'sheets', 'sheets.json') || {}).s01);
  const { partsOf } = await import('../skills/shipright-audit/scripts/report.mjs');
  const many = [...Array(9)].map((_, i) => ({ id: `B${i}`, kind: 'Broken', severity: 2, screens: ['s01'] })), first = partsOf([...many, { id: 'M', kind: 'Missing', severity: 3, screens: ['s01'] }])[0];
  ok('fix pack: a major "Missing" problem comes before a minor broken one', first.fixes[0].id === 'M' && first.title === 'the biggest problems', first.fixes.map(f => f.id).join());
}
if (want('craft-fields')) {
  // The form sits in a dialog: explore.mjs opens it, and behave.mjs looks at its fields and tries the phone number.
  const app = 'tests/fixtures/behave-app/fields.html', [seen, used] = [tmp('fields'), tmp('fields-use')];
  await Promise.all([seen, used].map(async audit => { await run(S + 'explore.mjs', app, '--audit', audit, '--widths', '1280'); await run(S + 'behave.mjs', app, '--audit', audit, '--quick', ...(audit === used ? ['--use'] : [])); }));
  const at = a => read(a, 'behave', 'behave.json') || { leads: [], phones: {} }, kinds = a => at(a).leads.map(l => l.kind);
  ok('fields: a form inside a dialog is looked at too', kinds(seen).includes('wrong-keyboard') && at(seen).leads.some(l => l.what.includes('(in "Add helper")')), at(seen).leads.map(l => l.what).join(' | ').slice(0, 300));
  ok('fields: without the owner\'s yes nothing is typed', at(seen).phones.tried === 0 && !kinds(seen).includes('phone-not-formatted'), JSON.stringify(at(seen).phones));
  ok('fields: with it a made-up number is typed once and taken out, and an app that saved it is named', at(used).phones.tried === 1 && kinds(used).includes('phone-not-formatted') && /the app sent something/.test((at(used).phones.left_behind || []).join()), JSON.stringify(at(used).phones));
  // The same form in the middle of a job: walk.mjs looks at the fields on each step, and at what the plan typed.
  const job = tmp('fields-walk'), plan = join(job, 'add.json');
  writeFileSync(plan, JSON.stringify({ task: 'Add a helper', steps: [{ do: 'click', text: 'Add helper' }, { do: 'fill', field: 'Phone number', value: '2025550142' }, { do: 'fill', field: 'Name', value: 'Test helper' }] }));
  const w = await run(S + 'walk.mjs', app, plan, '--out', join(job, 'add')), steps = read(job, 'add', 'walk.json') || { leads: [] };
  ok('fields: a walk finds them on the step where they show up, once each', w.code === 0 && steps.leads.map(l => l.kind).sort().join() === 'phone-not-formatted,wrong-keyboard' && steps.leads.every(l => l.widths.length === 2), `${steps.leads.map(l => `${l.kind} at ${l.widths}`).join(' | ')} ${w.out.trim().slice(-200)}`);
}
if (want('craft-frame')) {
  const [wrong, right] = await Promise.all(['frame.html?wrong', 'frame.html'].map(async file => {
    const audit = tmp('frame'), srv = await serve('tests/fixtures/behave-app');
    const base = `${srv.url}/${file}`, routes = ['home', 'long', 'odd'].map(r => `${base}#/${r}`).join(',');
    await run(S + 'explore.mjs', base, '--audit', audit, '--widths', '1280', '--routes', `${base}#/long`);
    await run(S + 'behave.mjs', base, '--audit', audit, '--quick', '--routes', routes);
    srv.stop();
    return (read(audit, 'behave', 'behave.json') || { leads: [] }).leads;
  }));
  for (const kind of ['content-jump', 'scrollbar-push', 'dialog-push']) {
    ok(`${kind}: the mistake is found`, wrong.some(l => l.kind === kind), wrong.map(l => `${l.kind}: ${l.what}`).join(' | ').slice(0, 400));
    ok(`${kind}: the same screens done right give no lead`, !right.some(l => l.kind === kind), right.map(l => l.what).join(' | ').slice(0, 300));
  }
}

// Parts 2 and 5. The list of checks is whole: every rule of ui-rules.md, and every lead a script can raise.
if (want('checks')) {
  const { readChecks } = await import('../skills/shipright-audit/scripts/leads.mjs');
  const checks = readChecks(), text = f => readFileSync(join(root, f), 'utf8'), rules = text('ui-rules.md');
  const from = new Set(checks.flatMap(c => [...c.from.matchAll(/ui ([\d, -]+)/g)].flatMap(m => m[1].split(',').flatMap(x => { const [a, b] = x.trim().split('-').map(Number); return a ? Array.from({ length: (b || a) - a + 1 }, (_, i) => a + i) : []; }))));
  const numbers = [...rules.matchAll(/^(\d+)\. /gm)].map(m => Number(m[1])), lost = numbers.filter(x => !from.has(x));
  ok('checks.md: all 70 rules of ui-rules.md have a check', numbers.length === 70 && !lost.length, lost.join(', ') || `${checks.length} checks`);
  const kinds = new Set(readdirSync(join(root, S)).flatMap(f => [...text(S + f).matchAll(/(?:kind: |add\(|lead\(|push\()'([a-z]+(?:-[a-z0-9]+)+)'/g)].map(m => m[1]))), known = new Set(checks.flatMap(c => c.kinds)), stray = [...kinds].filter(k => !known.has(k));
  ok('checks.md: every lead a script can raise has a row, with its exception and its fix', kinds.size > 90 && !stray.length && checks.every(c => c.not && c.fix), stray.join(', ') || `${kinds.size} kinds`);
  ok('checks.md: no check stands there twice', new Set(checks.map(c => c.id)).size === checks.length && new Set(checks.map(c => c.rule)).size === checks.length);
  ok('ui-rules.md: the copy inside the skill is the same as the free one', rules === text('skills/shipright-audit/references/ui-rules.md'));
  // The app's own values: a value is one to use or one to replace, never both. A rejected lead replaces nothing.
  const { valuesText } = await import('../skills/shipright-audit/scripts/report.mjs'), vals = tmp('values');
  mkdirSync(join(vals, 'consistency'));
  writeFileSync(join(vals, 'consistency', 'consistency.json'), JSON.stringify({ design_system: { tokens: { font_sizes: [{ value: '16px', count: 9 }, { value: '15px', count: 2 }], spacing: [{ value: '8px', count: 9 }, { value: '10px', count: 2 }] }, off_system: [{ token: 'font size', value: '15px', near: [{ value: '16px' }] }, { token: 'spacing', value: '10px', near: [{ value: '8px' }] }] } }));
  const odd = valuesText(vals, { rejected: [] }).join('\n'), kept = valuesText(vals, { rejected: [{ lead: 'off-system-value', why: 'on purpose' }] }).join('\n');
  ok('fix pack: an odd value is replaced and not listed as one to use, and a rejected one stays', /Font sizes: 16px$/m.test(odd) && /Spacing: 8px$/m.test(odd) && /font size: 15px becomes 16px/.test(odd) && /Font sizes: 16px, 15px$/m.test(kept) && !/becomes/.test(kept), odd.replace(/\n+/g, ' / ').slice(0, 300));
  const skill = text('skills/shipright-audit/SKILL.md'), words = skill.split(/\s+/).length, refs = [...skill.matchAll(/(?:references|templates)\/[\w-]+\.\w+/g)].map(m => m[0]);
  ok('SKILL.md: at most 4,000 words, and every file it names is there', words <= 4000 && refs.every(r => existsSync(join(root, 'skills/shipright-audit', r))), `${words} words`);
}

// Part 6. A whole audit of an app with planted people: the fix pack and the report hide them, in words and in pictures.
if (want('report')) {
  const audit = tmp('people'), SECRETS = /Marta|Oduya|Tobias|Lindqvist|Ines|Carvalho|@example\.org|014-\d{4}|a8Kd93LmQz71|9fKq27LmTx4Rb8Yc3NdW/;
  const scan = await run(S + 'scan.mjs', 'tests/fixtures/people-app/index.html', '--audit', audit);
  const nowhere = await run(S + 'scan.mjs', 'no-such-app/index.html', '--audit', tmp('nowhere'));
  ok('scan: an app that is not there is an error, not a finding', nowhere.code === 1 && /not found/.test(nowhere.out), nowhere.out.trim().slice(0, 200));
  const { leads = [] } = read(audit, 'leads.json') || {}, screens = read(audit, 'screens.json') || [], sheets = read(audit, 'sheets', 'sheets.json') || {};
  const accounted = (read(audit, 'explore', 'explore.json') || {}).accounted || [];
  ok('controls: those of the first view are still tried after a tab replaced the page', ['All roles', 'Print'].every(n => accounted.some(a => a.control === n && a.status === 'opened')), JSON.stringify(accounted.map(a => [a.control, a.status])).slice(0, 300));
  ok('scan: one command finds both views and writes leads.md with a contact sheet per screen', scan.code === 0 && screens.length === 2 && screens.every(s => existsSync(join(audit, 'sheets', `${s.id}.png`))) && leads.length > 3, scan.out.trim().split('\n').pop().slice(0, 200));
  const sheet = sheets.s01?.[0] || { x: 0, y: 0 }, make = (i, o) => ({ id: `P${String(i + 1).padStart(2, '0')}`, kind: 'Looks unfinished', severity: 2, screens: ['s01'], problem: `Problem ${i + 1} on this screen.`, do: ['Use 12px here.'], keep: 'The words.', check: 'Open People and look.', evidence: { note: 'Seen on the sheet.' }, ...o });
  const all = leads.map((l, i) => make(i, { evidence: { leads: [l.lead] }, problem: `Marta Oduya sees "${l.lead}" and calls 555-014-2201.` }));
  const WORDS = ['title', 'tabs', 'table head', 'first row', 'second row', 'last row', 'role list', 'print button', 'page edge', 'phone column', 'email column', 'name column', 'row lines', 'intro line', 'empty side', 'tab text', 'arrow', 'top space'];
  while (all.length < 18) all.push(make(all.length, { problem: `The ${WORDS[all.length]} looks loose.`, do: [`Line up the ${WORDS[all.length]} with the left edge.`], component: WORDS[all.length], evidence: { note: 'Tobias was the name in the first row.' }, picture: { sheet: 's01', box: [sheet.x + 40, sheet.y + 150, 200, 60] } }));
  Object.assign(all[17], { screens: ['s02'] });
  const f = { app: 'Helping Hands', date: '2026-12-28', summary: 'A short list of helpers. Marta Oduya is on top.', good: ['One list', 'Clear words', 'Two tabs'], brief: { what: 'A list of helpers', who: 'Organizers', promise: 'Find help fast', jobs: [{ job: 'Reach a helper', why: 'There is no button for it.' }] }, use: { answer: 'no' }, findings: all, rejected: [], replace: [], not_seen: ['The empty list'], questions: ['Is one list enough?'], left_behind: [] };
  f.judged = Object.fromEntries((await import('../skills/shipright-audit/scripts/findings.mjs')).eyeRows().map(r => [r.id, 'ok']));
  const save = j => writeFileSync(join(audit, 'findings.json'), JSON.stringify(j));
  save({ ...f, findings: all.map((p, i) => (i ? p : { ...p, do: [] })) });
  const refused = await run(S + 'report.mjs', '--audit', audit);
  ok('report: a finding without a fix is refused, and nothing is written', refused.code === 1 && /P01: do/.test(refused.out) && !existsSync(join(audit, 'fix-pack.md')), refused.out.slice(0, 160));
  save(f);
  const made = await run(S + 'report.mjs', '--audit', audit), file = n => { try { return readFileSync(join(audit, n), 'utf8'); } catch { return ''; } };
  const pack = file('fix-pack.md'), page = file('report.html'), parts = pack.split(/^## Paste \d+ of \d+/m).slice(1), fixes = parts.map(p => (p.match(/^### P\d+/gm) || []).length);
  ok('fix-pack.md: parts of at most 8 fixes, and every finding has where, wrong, do, keep and check', made.code === 0 && fixes.length === Math.ceil(all.length / 8) && fixes.every(x => x > 0 && x <= 8) && fixes.reduce((a, b) => a + b, 0) === all.length
    && parts.flatMap(p => p.split(/^### /m).slice(1)).every(x => ['- Where: ', '- Wrong: ', '- Do:\n  1. ', '- Keep: ', '- Check: '].every(w => x.includes(w))), `${fixes.join(' + ')} · ${made.out.slice(0, 200)}`);
  ok('fix pack and report: planted names, emails, phone numbers, the private link and the key are gone from the words', pack.length > 500 && page.length > 5000 && !SECRETS.test(pack) && !SECRETS.test(page.replace(/data:image\/[^"]+/g, '')) && /\(name hidden\)/.test(page), (pack.match(SECRETS) || page.replace(/data:image\/[^"]+/g, '').match(SECRETS) || ['none left'])[0]);
  ok('report: one file, nothing loaded from the internet, a copy of ui-rules.md, a do-not-share note by the raw pictures', !/(?:src|href)="(?:https?:)?\/\//.test(page.replace(/<a [^>]+>/g, '')) && existsSync(join(audit, 'ui-rules.md')) && existsSync(join(audit, 'screens', 'DO-NOT-SHARE.txt')));
  // Everything private is purple in this app, so a picture that still shows it has purple in it.
  const { chromium } = createRequire(join(root, 'package.json'))('playwright'), b = await chromium.launch(), pg = await b.newPage();
  const purple = src => pg.evaluate(async u => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k + 2] - d[k + 1] > 110 && d[k] - d[k + 1] > 50) n++; return n; }, src);
  const raw = await purple(`data:image/png;base64,${readFileSync(join(audit, 'screens', screens[0].shots.desktop)).toString('base64')}`), pics = [...page.matchAll(/src="(data:image\/[^"]+)"/g)].map(m => m[1]), shown = [];
  for (const u of pics) shown.push(await purple(u));
  ok('report: in the pictures they are covered too', raw > 200 && pics.length >= 10 && shown.every(x => x < 5), `purple dots: ${raw} in the raw screenshot, ${Math.max(0, ...shown)} at most in ${pics.length} pictures`);
  await pg.goto(pathToFileURL(join(audit, 'report.html')).href);
  const shows = () => pg.evaluate(() => document.querySelectorAll('.card:not([hidden])').length), before = await shows();
  await pg.click('[data-copy="part1"]'); await pg.waitForFunction(() => document.querySelector('[data-copy="part1"]').textContent !== 'Copy part 1'); const said = await pg.textContent('[data-copy="part1"]');
  await pg.click('[aria-labelledby^="screen "]'); await pg.click('[aria-labelledby="screen"] li:last-child'); const after = await shows(), told = await pg.textContent('#count');
  ok('report: a card per finding, the copy button copies, and the screen filter filters', before === all.length && said === 'Copied' && after < before && after > 0 && told === `${after} of ${before} shown`, `${before} cards, "${said}", ${after} on the last screen`);
  // The priorities on top open their problems, each part lists what it fixes, and a tick counts.
  const major = all.filter(p => p.severity === 2).length;
  await pg.click('[data-level="2"]'); const level = await shows();
  const listed = await pg.evaluate(() => [...document.querySelectorAll('.part .rows')].map(u => u.children.length)), copies = await pg.evaluate(() => JSON.parse(document.getElementById('texts').textContent));
  await pg.click('.part [data-done]'); await pg.reload(); const progress = await pg.textContent('#progress'), ticked = await pg.evaluate(() => document.querySelectorAll('[data-done]:checked').length);
  ok('report: a priority button shows its problems, each part lists its own, and a ticked fix is counted and kept', level === major && listed.join() === fixes.join() && progress === `1 of ${all.length} fixed` && ticked === 2, `${level} of ${major}, parts ${listed.join(' + ')}, "${progress}", ${ticked} ticks`);
  ok('report: "Copy all" holds every fix once, "Copy the questions" every question', all.every(p => copies.all.split(`### ${p.id}`).length === 2) && /Is one list enough\?/.test(copies.questions) && /My answer:/.test(copies.questions) && page.includes('question only you can answer'), copies.questions.slice(0, 200));
  await b.close();
  // The re-check and improve read it like any audit.
  const { readAudit } = await import('../skills/shipright-improve/scripts/read-audit.mjs').catch(() => ({}));
  if (readAudit) { const a = readAudit(audit); ok('improve reads the new audit', JSON.stringify(a).includes('P01')); }
}
// A public site: a button whose name doesn't say what it does is pressed in a window that can't send.
if (want('guarded')) {
  const { startPublicApp } = await import('./fixtures/public-app/server.mjs'), app = await startPublicApp(), out = tmp('guarded');
  try {
    await run(S + 'explore.mjs', app.url, '--out', out);
    const { controls = [], leads = [] } = read(out, 'explore.json') || {}, of = n => controls.find(c => c.control === n) || {};
    ok('public site: nothing was sent, not at once, not later, not over an open line', app.sent.length === 0, app.sent.join(', ') || '0 sent');
    ok('public site: unclear buttons that only show something are opened', /^opened dialog/.test(of('My stays').result) && ['Check availability', 'Start tour', 'Increase nights'].every(n => /^changed/.test(of(n).result) && of(n).guarded), ['My stays', 'Check availability', 'Start tour', 'Increase nights'].map(n => `${n}: ${of(n).result}`).join(' / '));
    ok('public site: a calendar arrow and a question are plain clicks', ['Next month', 'When do I pay?'].every(n => /^changed/.test(of(n).result) && !of(n).guarded), `${of('Next month').result} / ${of('When do I pay?').result}`);
    ok('public site: a button that sends is held, with the reason', ['Ring the host', 'Hold these dates'].every(n => /^not clicked: it sends something/.test(of(n).result)), of('Ring the host').result);
    ok('public site: only the dead button is called dead', leads.filter(l => l.kind === 'dead-control').map(l => l.what).join().includes('Weather') && leads.filter(l => l.kind === 'dead-control').length === 1, leads.map(l => l.what).join(' / '));
  } finally { app.stop(); }
}
// One test that reaches a person: only with the owner's words, marked TEST, never with a payment, once per audit.
if (want('test-send')) {
  const { startBookingApp } = await import('./fixtures/booking-app/server.mjs'), app = await startBookingApp(), audit = tmp('send');
  const go = async (name, { path = '', who = 'ShipRight TEST', send = { test_send: 'yes, and send one test' } } = {}) => {
    const plan = join(audit, `${name}.json`), yes = { owner_said_yes: true };
    writeFileSync(plan, JSON.stringify({ task: name, steps: [{ do: 'fill', field: 'Your name', value: who, ...yes }, { do: 'click', text: 'Continue', ...yes }, { do: 'fill', field: 'Notes', value: 'Please ignore', ...yes }, { do: 'click', text: 'Request a boat', ...send }, { do: 'expect', text: 'Your code is' }] }));
    await run(S + 'walk.mjs', app.url + path, plan, '--audit', audit, '--out', join(audit, 'walks', name));
    const w = read(audit, 'walks', name, 'walk.json') || {}, steps = w.widths?.['1280']?.steps || [];
    return { w, last: steps[steps.length - 1] || {}, press: steps.find(x => x.n === 4) || {} };
  };
  try {
    const none = await go('no-yes', { send: {} }), loose = await go('loose', { send: { owner_said_yes: true } }), plain = await go('no-mark', { who: 'Ana Reyes' }), card = await go('card', { path: 'card' });
    ok('one test: held without the owner\'s own yes to it', none.press.held === true && loose.press.held === true && /test_send/.test(loose.press.error || '') && !app.sent.length, `${none.press.error} / ${loose.press.error}`);
    ok('one test: held when nothing says TEST', plain.press.held === true && /nothing filled in says TEST/.test(plain.press.error || '') && !app.sent.length, plain.press.error);
    ok('one test: held when the form takes a payment', card.press.held === true && /payment/.test(card.press.error || '') && !app.sent.length, card.press.error);
    const sent = await go('sent'), again = await go('again');
    ok('one test: with the yes and the mark it is sent once, and the walk sees what comes after it', app.sent.length === 1 && /ShipRight TEST/.test(app.sent[0]) && sent.last.n === 5 && sent.last.ok === true && sent.w.test_sent?.owner_words === 'yes, and send one test', `${app.sent.length} sent: ${app.sent.join(' ')}`);
    ok('one test: a second one is held', again.press.held === true && /already sent/.test(again.press.error || '') && app.sent.length === 1, again.press.error);
  } finally { app.stop(); }
}
// A second audit of the same address answers for every finding of the ones before it.
if (want('earlier')) {
  const { sample, check } = await import('../skills/shipright-audit/scripts/findings.mjs'), { earlierFindings } = await import('../skills/shipright-audit/scripts/earlier.mjs');
  const home = tmp('earlier'), make = (name, target, change = () => {}) => { const dir = join(home, name); mkdirSync(dir, { recursive: true }); const f = sample(dir); change(f); writeFileSync(join(dir, 'findings.json'), JSON.stringify(f)); writeFileSync(join(dir, 'scan.json'), JSON.stringify({ target })); return { dir, f, save: () => writeFileSync(join(dir, 'findings.json'), JSON.stringify(f)) }; };
  const site = 'https://green.example/';
  make('2026-11-01-green-example', site, f => { f.findings[0].problem = 'An old one that a later audit answered for.'; });
  make('2026-11-05-green-example', site, f => { f.earlier = [{ was: '2026-11-01/P01', now: 'fixed', saw: 'Gone.' }]; f.findings[1].problem = 'The season list is empty.'; });
  make('2026-11-06-green-example', `${site}admin`, f => { f.findings[0].problem = 'Only the admin has this.'; });
  make('2026-11-08-green-example', 'https://www.green.example', f => { f.findings[0].problem = 'The title is too small.'; });
  make('2026-11-20-green-example', site, f => { f.findings[0].problem = 'A later audit.'; });
  const now = make('2026-11-10-green-example', site), keys = earlierFindings(now.dir).map(p => p.was);
  ok('earlier: the audits of the same address, up to the one that answered for the rest, and never the admin or a later one', keys.join() === '2026-11-08/P01,2026-11-08/P02,2026-11-05/P01,2026-11-05/P02', keys.join(', '));
  ok('earlier: the gate names what has no answer', check(now.dir).errors.some(e => /^earlier: 4 finding/.test(e)), check(now.dir).errors.join(' | ').slice(0, 200));
  now.f.earlier = [{ was: keys[0], now: 'still', as: 'P09' }, { was: keys[1], now: 'fixed' }, { was: keys[2], now: 'gone', saw: 'x' }, { was: keys[3], now: 'wrong', saw: 'It lists 4 seasons.' }]; now.save();
  const bad = check(now.dir).errors.join(' | ');
  ok('earlier: "still" needs its finding, "fixed" needs what was seen, and only 4 answers count', /P09 is not one/.test(bad) && /2026-11-08\/P02: say in "saw"/.test(bad) && /2026-11-05\/P01: now is one of/.test(bad), bad.slice(0, 300));
  now.f.earlier = [{ was: keys[0], now: 'fixed', saw: 'It is 28px now.' }, { was: keys[1], now: 'still', as: 'P02' }, { was: keys[2], now: 'still', as: 'P01' }, { was: keys[3], now: 'not seen', saw: 'The list did not load.' }]; now.save();
  const done = await run(S + 'report.mjs', '--audit', now.dir), html = readFileSync(join(now.dir, 'report.html'), 'utf8');
  ok('earlier: the report says what is fixed, what is still there and what is new', /Since the audit of 2026-11-08: 1 fixed, 2 still there, 0 new\./.test(html) && /Fixed since the last audit<\/h2><ul class="good"><li>The title is too small\./.test(html) && /not looked at now: The season list is empty/.test(html), (html.match(/Since the audit[^<]*/) || [String(done.stdout || done.out || '').slice(0, 200)])[0]);
}
// The owner's "that is not a problem" holds for every later audit of the same address, and only for that one.
if (want('owner-said')) {
  const { sample, check } = await import('../skills/shipright-audit/scripts/findings.mjs'), { earlierFindings } = await import('../skills/shipright-audit/scripts/earlier.mjs');
  const home = tmp('said'), make = (name, target) => { const dir = join(home, name); mkdirSync(dir, { recursive: true }); const f = sample(dir); writeFileSync(join(dir, 'findings.json'), JSON.stringify(f)); writeFileSync(join(dir, 'scan.json'), JSON.stringify({ target })); return { dir, f }; };
  const first = make('2026-11-01-green-example', 'https://green.example/'), note = (...a) => run(S + 'earlier.mjs', '--audit', first.dir, '--not-a-problem', ...a);
  ok('owner-said: it needs a finding and the reason', (await note('P01')).code === 2 && (await note('P99', '--because', 'x')).code === 2 && !existsSync(join(home, 'not-a-problem.json')));
  await note('P01', '--because', 'It works on my phone');
  const next = make('2026-11-02-green-example', 'https://green.example/'), admin = make('2026-11-02-green-example-2', 'https://green.example/admin'), said = await run(S + 'earlier.mjs', '--audit', next.dir);
  ok('owner-said: the next audit is told, and is not asked to look at it again', /the owner said these are not problems/.test(said.out) && /It works on my phone/.test(said.out) && earlierFindings(next.dir).every(p => p.problem !== first.f.findings[0].problem) && earlierFindings(next.dir).length === first.f.findings.length - 1, said.out.slice(0, 200));
  ok('owner-said: the gate stops it in the next audit, and not on another address', check(next.dir).errors.some(e => /P01: the owner said this is not a problem/.test(e)) && !check(admin.dir).errors.some(e => /the owner said/.test(e)));
}
// What is private, and what only looks like it.
if (want('private')) {
  const { masker } = await import('../skills/shipright-audit/scripts/privacy.mjs'), m = masker(tmp('private'));
  const hide = ['5125550142', 'Emergency contact 15125550142', '(512) 555-0142', 'https://app.example/i/8fk2-Q9zLm3xPw71', 'https://app.example/s?token=abc'], keep = ['https://help.example.com/en/articles/11547607-extend-a-service', 'https://help.example.com/articles/28796140617229', '1767052800', '16 24 32 48', '1767052800123'];
  ok('private: a phone number without spaces is hidden, and a public help page is not', hide.every(t => m.private(t).length) && keep.every(t => !m.private(t).length), [...hide.filter(t => !m.private(t).length), ...keep.filter(t => m.private(t).length)].join(' | '));
}
// An admin behind a sign-in: never signed out, seen to the end of its scroll box, and its Payments page opened.
if (want('admin')) {
  const { startAdminApp } = await import('./fixtures/admin-app/server.mjs'), app = await startAdminApp(), audit = tmp('admin'), sess = join(audit, 'session.json');
  writeFileSync(sess, JSON.stringify(app.session));
  try {
    const out = await run(S + 'scan.mjs', app.url, '--audit', audit, '--session', sess);
    const list = read(audit, 'screens.json') || [], c = read(audit, 'screens', 'crawl.json') || { screens: [] }, high = f => { try { return readFileSync(join(audit, 'screens', f)).readUInt32BE(20); } catch { return 0; } };
    ok('admin: no script asks for the sign-out address, and the sign-in lasts to the end', app.outs.length === 0 && app.signedIn(), app.outs.join(', ') || '0 sign-outs');
    ok('admin: Payments in the menu is a page, and so is Help', ['Payments', 'Help'].every(n => list.some(s => s.name === n || s.name.startsWith(n))) && !(c.views_held || []).length, list.map(s => s.name).join(', '));
    ok('admin: the pictures go to the end of the list that scrolls in a box', high('s01-desktop.png') > 1800 && high('s01-phone.png') > 1800, `${high('s01-desktop.png')}px and ${high('s01-phone.png')}px high, exit ${out.code}`);
  } finally { app.stop(); }
}
// The report is a page like any other: the audit's own checks find nothing on it.
if (want('own-medicine')) {
  const { sample } = await import('../skills/shipright-audit/scripts/findings.mjs'), audit = tmp('own'), own = tmp('own-scan');
  sample(audit);
  const made = await run(S + 'report.mjs', '--audit', audit), scan = await run(S + 'scan.mjs', join(audit, 'report.html'), '--audit', own), { leads } = read(own, 'leads.json') || {};
  ok('report.html passes every script check with 0 leads', made.code === 0 && scan.code === 0 && Array.isArray(leads) && !leads.length, (leads || []).map(l => l.lead).join(', ') || made.out.slice(0, 200));
}

console.log(`\n${n - bad} of ${n} checks pass`);
process.exit(bad ? 1 : 0);

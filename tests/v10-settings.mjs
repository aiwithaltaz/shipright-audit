#!/usr/bin/env node
// 0.10, step 1: settings must stick. One "Done when" from the 0.10 brief:
// "A fixture page whose font-size slider resets after reload and whose theme switch is kept gives
// exactly 1 lead naming the slider, and every setting ends where it started."
// And the follow-up to it: with the owner's yes every setting on a settings page is tried, the ones
// saved with a Save button too, each is put back and read after a reload, and a fixed list is never touched.
// Run it alone: node tests/v10-settings.mjs
import { readFileSync, mkdtempSync, writeFileSync, existsSync } from 'node:fs';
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
// Serve one fixture page over http (so the scripts treat it as a live app) and record every call to /api/.
async function serveFixture(file) {
  const hits = [];
  const server = createServer((req, res) => {
    if (req.url.startsWith('/api/')) { hits.push(decodeURIComponent(req.url.slice(5))); res.writeHead(204); return res.end(); }
    if (req.url.split('?')[0] !== '/') { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(readFileSync(join(root, file)));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/`, hits, stop: () => server.close() };
}
const say = leads => leads.map(l => `${l.kind} @${(l.widths || []).join('+')}: ${String(l.what).slice(0, 110)}`).join(' | ') || 'no lead';
const HINT = 'None is kept: check whether the leaders offer presets or saved profiles, and add that to Missing.';

export async function settingsTests(ok, { hasPw } = {}) {
  if (!hasPw) return;
  const FIX = 'tests/fixtures/settings-app/';
  // One run of explore.mjs at 1280. http: through a test server that records what the page reports.
  // limits: the owner's limits, written to an audit folder (they are only read with --use).
  const run = async (page, { http = true, extra = [], limits = null } = {}) => {
    const app = http ? await serveFixture(`${FIX}${page}.html`) : null;
    const audit = tmp('v10-settings');
    if (limits) writeFileSync(join(audit, 'use-limits.json'), JSON.stringify(limits));
    const o = join(audit, 'explore');
    const r = await runNode([S + 'explore.mjs', http ? app.url : `${FIX}${page}.html`, '--widths', '1280', ...extra, '--out', o]);
    if (app) app.stop();
    const j = readJson(join(o, 'explore.json'), { leads: [{ kind: 'did not run', what: r.err.slice(0, 200), widths: [] }], settings: [], use: {} });
    const rows = j.settings || [];
    const hits = app ? app.hits : [];
    const loads = hits.filter(h => h.startsWith('load?'));
    return { o, json: j, rows, hits, loads, changes: hits.filter(h => !h.startsWith('load?')),
      leads: j.leads.filter(l => /^setting-|did not run/.test(l.kind)), row: name => rows.find(x => x.name === name) || {},
      // The page reports its settings each time it loads: the last load must show what the first one did.
      endsAsStarted: loads.length >= 2 && loads[loads.length - 1] === loads[0] && hits.lastIndexOf(loads[loads.length - 1]) === hits.length - 1 };
  };
  const tried = r => r.rows.filter(x => x.changed);
  const allBack = r => tried(r).length > 0 && tried(r).every(x => x.restored === true && x.final === x.before);
  const brief = r => r.rows.map(x => `${x.name}: ${x.changed ? `${x.before} > ${x.changed_to} > ${x.after_reload}, ends ${x.final}` : `left alone (${String(x.skipped).slice(0, 40)})`}`).join('; ');

  // The runs do not share anything (each has its own server and browser), so they go 3 at a time.
  const sess = join(tmp('v10-sess'), 'session.json');
  writeFileSync(sess, JSON.stringify({ cookies: [{ name: 'sr_test', value: '1', domain: '127.0.0.1', path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' }], origins: [] }));
  const [local, live, kept] = await Promise.all([run('index', { http: false }), run('index'), run('kept')]);
  const [held, none, save] = await Promise.all([
    run('index', { extra: ['--use'], limits: { answer: 'yes with limits', owner_words: 'Yes, but leave the font size alone.', allowed: ['flip switches and turn them back'], held: [{ action: 'change the font size', match: ['font size'] }] } }),
    run('index', { extra: ['--use'], limits: { answer: 'yes with limits', owner_words: 'Yes, but keep the theme as it is.', held: [{ action: 'change the theme', match: ['theme'] }] } }),
    run('save')]);
  const [guest, used] = await Promise.all([run('index', { extra: ['--session', sess] }), run('index', { extra: ['--session', sess, '--use'] })]);

  // 1. The "Done when". A local file run is not signed in, so the settings are tried without --use.
  const size = local.row('Font size'), dark = local.row('Dark theme');
  ok('setting-not-kept: a font-size slider that resets after a reload and a theme switch that is kept give exactly 1 lead, and it names the slider',
    local.leads.length === 1 && local.leads[0].kind === 'setting-not-kept' && local.leads[0].what === '1 of 2 settings reset after a reload: Font size' && !/dark theme/i.test(local.leads[0].what)
    && local.leads[0].widths.join() === '1280' && !!local.leads[0].shot && existsSync(join(local.o, local.leads[0].shot)), say(local.leads));
  ok('setting-not-kept: both settings are recorded with what they were, what they were changed to and what the reload showed, and both end where they started',
    tried(local).length === 2 && size.kind === 'slider' && size.before === '16' && size.changed_to === '17' && size.after_reload === '16' && size.kept === false && size.final === '16' && size.restored === true
    && dark.kind === 'switch' && dark.before === 'off' && dark.changed_to === 'on' && dark.after_reload === 'on' && dark.kept === true && dark.final === 'off' && dark.restored === true
    && local.json.use.settings_tried === 2 && local.json.use.settings_changed === 0 && local.json.use.settings_not_put_back.length === 0, brief(local));

  // The same page over http, where the page tells the test server about every change and every load.
  ok('setting-not-kept: over http the run gives that 1 lead and no other, the slider is changed once, and the last load shows every setting as the first load did',
    live.json.leads.length === 1 && live.leads.length === 1 && /^1 of 2 settings reset after a reload: Font size$/.test(live.leads[0].what)
    && live.changes.filter(h => h.startsWith('size=')).join() === 'size=17' && live.changes.filter(h => h.startsWith('dark=')).pop() === 'dark=off' && live.loads[0] === 'load?size=16&dark=off' && live.endsAsStarted && allBack(live),
    `${say(live.json.leads)}; changes: ${live.changes.join(' ')}; first load: ${live.loads[0]}, last: ${live.loads[live.loads.length - 1]}`);
  ok('a "Sort by" dropdown above a list is not a setting: it is listed as left alone and never changed',
    /a filter, sort or search control/.test(live.row('Sort by').skipped || '') && live.row('Sort by').changed === false && !live.hits.some(h => h.startsWith('sort=')), `Sort by: ${live.row('Sort by').skipped || 'changed'}`);
  const md = existsSync(join(live.o, 'explore.md')) ? readFileSync(join(live.o, 'explore.md'), 'utf8') : '';
  ok('explore.md has a "Settings after a reload" section with one row per setting',
    /## Settings after a reload\n\nChanged because the run was not signed in/.test(md) && /\| \/ \| Display settings \| Font size \| slider \| 16 \| 17 \| 16 \| \*\*no: reset\*\* \| back as it was \|/.test(md) && /\| \/ \| Display settings \| Dark theme \| switch \| off \| on \| on \| yes \| back as it was \|/.test(md),
    (md.match(/## Settings after a reload[\s\S]*?\n## /) || ['section not found'])[0].split('\n').filter(l => /Font size|Dark theme/.test(l)).join(' ').slice(0, 200));

  // 2. Every setting is stored: a slider, a switch, a dropdown and a radio group. No lead, all put back.
  ok('setting-not-kept: a page that keeps its slider, switch, dropdown and radio group gives none, and all 4 end where they started',
    kept.leads.length === 0 && tried(kept).length === 4 && tried(kept).every(x => x.kept === true) && allBack(kept) && tried(kept).map(x => x.kind).sort().join() === 'group,select,slider,switch'
    && kept.loads[0] === 'load?size=16&dark=off&line=1.4&width=medium' && kept.endsAsStarted, `${say(kept.leads)}; ${brief(kept)}; last load: ${kept.loads[kept.loads.length - 1]}`);

  // 3. The owner's limits. With "font size" held, the slider is listed as held and never changed, and
  // the switch is still tried. Each changed setting counts as one action, because this ran on --use.
  const heldSize = held.row('Font size');
  ok('--use with a limits file holds the setting that matches a held action, and changes the rest',
    /^held by the owner's limit \("change the font size"\)/.test(heldSize.skipped || '') && heldSize.changed === false && heldSize.held_by === 'owner' && heldSize.held_action === 'change the font size' && !held.hits.some(h => h.startsWith('size='))
    && held.row('Dark theme').changed === true && held.row('Dark theme').restored === true && held.json.use.settings_changed === 1 && held.json.use.limits?.held_settings?.[0]?.setting === 'Font size' && held.leads.length === 0 && held.endsAsStarted,
    `Font size: ${heldSize.skipped || 'changed'}; ${held.json.use.settings_changed} counted; size calls: ${held.hits.filter(h => h.startsWith('size=')).length}`);
  // The other way round: only the slider is tried, it resets, so none is kept and the lead ends with the hint.
  ok('setting-not-kept: when none of the settings tried is kept, the lead ends with the hint about presets or saved profiles',
    none.leads.length === 1 && none.leads[0].what === `1 of 1 setting reset after a reload: Font size. ${HINT}` && none.leads[0].detail?.none_kept === true && /^held by the owner's limit/.test(none.row('Dark theme').skipped || '') && !none.hits.some(h => h.startsWith('dark=')) && none.endsAsStarted,
    say(none.leads));

  // 4. A panel with its own Save button: a change that is not saved is meant to reset. Nothing is
  // changed, Save is never pressed, and there is no lead.
  ok('settings in a form with a Save button are left alone: nothing is changed, Save is not pressed, no lead',
    save.leads.length === 0 && tried(save).length === 0 && /sits with a "Save" button/.test(save.row('Font size').skipped || '') && /sits with a "Save" button/.test(save.row('Dark theme').skipped || '')
    && save.changes.length === 0 && save.loads.length >= 1 && new Set(save.loads).size === 1, `${brief(save)}; calls other than loads: ${save.changes.join(' ') || 'none'}`);

  // 5. Signed in (a session file): nothing is changed without the owner's yes. With --use both are.
  ok('signed in, settings are changed only with --use, and each changed setting counts as an action',
    guest.changes.length === 0 && guest.rows.length === 0 && guest.json.use.settings_changed === 0 && guest.leads.length === 0
    && tried(used).length === 2 && used.json.use.settings_changed === 2 && used.leads.length === 1 && allBack(used) && used.endsAsStarted,
    `without --use: ${guest.changes.length} change(s); with --use: ${tried(used).length} setting(s) changed, ${used.json.use.settings_changed} counted, ${say(used.leads)}`);

  // 6. With the owner's yes every setting on a settings page is tried, the ones saved with a Save
  // button too: change, Save, reload, read, put back, Save, reload, read. account.html is a
  // "Settings" page with one "Save changes" button. Language and Weekly summary email are stored,
  // Compact rows is not. The rest is on the never list: billing and plan, roles, sharing,
  // integrations, tokens, the email address and deleting data. One setting shows a cost, and one
  // replies to other people by itself.
  const [yes, saveYes] = await Promise.all([run('account', { extra: ['--use'] }), run('save', { extra: ['--use'] })]);
  const [asked, signedNo] = await Promise.all([run('account'), run('account', { extra: ['--session', sess] })]);
  const lang = yes.row('Language'), weekly = yes.row('Weekly summary email'), compact = yes.row('Compact rows');
  const savedBack = x => x.changed === true && x.saved_with === 'Save changes' && x.restored === true && x.back_confirmed === true && x.final === x.before;
  ok('settings with the owner\'s yes: a setting saved with a Save button is changed, saved, read after a reload, put back, saved again and read after one more reload',
    lang.kind === 'select' && lang.before === 'English' && lang.changed_to === 'Deutsch' && lang.after_reload === 'Deutsch' && lang.kept === true && lang.saves === 2 && savedBack(lang)
    && weekly.before === 'off' && weekly.changed_to === 'on' && weekly.after_reload === 'on' && weekly.kept === true && weekly.saves === 2 && savedBack(weekly)
    && yes.hits.filter(h => h === 'saved').length === 5 && yes.endsAsStarted && yes.json.use.settings_changed === 3 && yes.json.use.settings_saved === 3 && yes.json.use.settings_not_put_back.length === 0,
    `${brief({ rows: [lang, weekly, compact] })}; Save pressed ${yes.hits.filter(h => h === 'saved').length} time(s); first load: ${yes.loads[0]}; last: ${yes.loads[yes.loads.length - 1]}`);
  ok('settings with the owner\'s yes: a setting that is lost even after Save is the 1 lead, and it says Save was pressed',
    yes.leads.length === 1 && yes.leads[0].kind === 'setting-not-kept' && yes.leads[0].what === '1 of 3 settings reset after a reload: Compact rows (after "Save changes")' && compact.kept === false && compact.saves === 1 && compact.final === 'off', say(yes.leads));
  const NEVER = { Plan: 'payment, billing or plan', 'Renew automatically': 'payment, billing or plan', 'Default role': 'roles or permissions', 'Public profile': 'sharing', 'Calendar sync': 'connecting or disconnecting an integration',
    'API token rotation': 'API keys, tokens, secrets or passwords', 'Show my email address': 'the email address', 'Delete my data after 30 days': 'exporting or deleting data' };
  const wrong = Object.entries(NEVER).filter(([name, why]) => yes.row(name).changed !== false || yes.row(name).skipped !== `never touched: ${why}`).map(([name]) => `${name}: ${yes.row(name).skipped || 'changed'}`);
  ok('settings with the owner\'s yes: billing and plan, roles, sharing, integrations, tokens, the email address and deleting data are never touched, by name or by the heading they sit under',
    wrong.length === 0 && !yes.hits.some(h => h.startsWith('never=')) && yes.loads.every(l => l.endsWith('&hd=off&plan=Free&renew=on&role=Viewer&public=off&calendar=off&rotate=Every 90 days&showmail=off&wipe=off&autoreply=off'))
    && (yes.json.use.settings_never_touched || []).length === 8, wrong.join('; ') || `8 left alone; calls to them: ${yes.hits.filter(h => h.startsWith('never=')).length}`);
  const asks = yes.json.use.ask_owner || [];
  ok('settings with the owner\'s yes: a setting that shows a cost is held, and the question for the owner is printed and listed, so it is asked in the chat before it is skipped',
    /^shows a cost \(5 credits\): stop and ask the owner in the chat before skipping it/.test(yes.row('HD previews (5 credits each)').skipped || '') && yes.row('HD previews (5 credits each)').changed === false
    && asks.length === 1 && asks[0].name === 'HD previews (5 credits each)' && /^Before I skip it: the setting "HD previews \(5 credits each\)" shows a cost \(5 credits\)\. May I change it, then put it back\? Reply yes or no\.$/.test(asks[0].ask || ''),
    `${yes.row('HD previews (5 credits each)').skipped || 'changed, or not found'} · asks: ${asks.map(x => x.ask).join(' | ') || 'none'}`);
  const costYes = await run('account', { extra: ['--use'], limits: { answer: 'yes', owner_words: 'Yes, try HD previews once.', cost_ok: [{ name: 'HD previews', owner_words: 'Yes, try HD previews once.' }] } });
  const hd = costYes.row('HD previews (5 credits each)');
  ok('settings with the owner\'s yes: after the owner says yes to that cost ("cost_ok" in use-limits.json) the setting is tested like the others and put back',
    hd.changed === true && hd.kept === true && hd.restored === true && hd.back_confirmed === true && hd.final === hd.before && (costYes.json.use.ask_owner || []).length === 0 && costYes.endsAsStarted,
    hd.changed ? `off > ${hd.changed_to} > ${hd.after_reload}, ends ${hd.final}` : hd.skipped || 'not found');
  ok('settings with the owner\'s yes: a switch that replies to other people by itself is left alone: the yes to settings does not cover it',
    /^acts for other people the moment it is on/.test(yes.row('Auto-reply to new comments').skipped || '') && yes.row('Auto-reply to new comments').changed === false && !yes.hits.some(h => h.startsWith('never=autoreply')), yes.row('Auto-reply to new comments').skipped || 'changed, or not found');
  ok('settings with the owner\'s yes: the Display settings form with a Save button is tried too, both are kept, and both end where they started',
    saveYes.leads.length === 0 && tried(saveYes).length === 2 && tried(saveYes).every(x => x.kept === true && x.saved_with === 'Save' && x.back_confirmed === true) && allBack(saveYes) && saveYes.endsAsStarted && saveYes.hits.filter(h => h === 'saved').length === 4,
    `${say(saveYes.leads)}; ${brief(saveYes)}; Save pressed ${saveYes.hits.filter(h => h === 'saved').length} time(s)`);
  ok('settings without a yes: the same page is left as it is today: nothing is changed and Save is never pressed, signed in or not',
    asked.changes.length === 0 && tried(asked).length === 0 && asked.leads.length === 0 && /sits with a "Save changes" button: a change that is not saved is meant to reset, and "Save changes" is never pressed/.test(asked.row('Compact rows').skipped || '') && asked.rows.every(x => x.skipped) && new Set(asked.loads).size === 1
    && signedNo.changes.length === 0 && signedNo.rows.length === 0 && signedNo.leads.length === 0,
    `not signed in: ${asked.changes.length} call(s), Compact rows: ${String(asked.row('Compact rows').skipped).slice(0, 60)}; signed in: ${signedNo.changes.length} call(s), ${signedNo.rows.length} row(s)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let hasPw = false;
  try { createRequire(join(root, 'package.json'))('playwright'); hasPw = true; } catch {}
  const results = [];
  await settingsTests((name, pass, note = '') => results.push({ name, pass, note }), { hasPw });
  for (const t of results) console.log(`${t.pass ? 'PASS' : 'FAIL'}  ${t.name}${t.note ? `  (${t.note})` : ''}`);
  const failed = results.filter(t => !t.pass).length;
  console.log(`\n${results.length - failed} of ${results.length} checks pass${hasPw ? '' : ' (Playwright not installed: browser checks skipped)'}`);
  process.exit(failed ? 1 : 0);
}

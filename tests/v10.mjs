#!/usr/bin/env node
// The checks added in 0.10: one group per "Done when" in the 0.10 brief. tests/run.mjs runs them all.
// Steps 1, 8 and 11 have their own files: v10-settings.mjs, v10-phone.mjs and v10-recheck.mjs.
// Run them alone:       node tests/v10.mjs
// Run some groups only: node tests/v10.mjs gate status
// Groups: gate status worksettings labels defaults clicks spend folder quiet
import { readFileSync, existsSync, mkdtempSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { check, samplePainMap } from '../skills/shipright-audit/scripts/check-stage.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const S = 'skills/shipright-audit/scripts/';
const tmp = name => mkdtempSync(join(tmpdir(), `${name}-`));
const readJson = (file, fallback = {}) => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; } };
const read = file => { try { return readFileSync(join(root, file), 'utf8'); } catch { return ''; } };
const runSync = (args, env = {}, cwd = root) => spawnSync(process.execPath, args, { cwd, encoding: 'utf8', env: { ...process.env, ...env } });
const runNode = (args, env = {}) => new Promise(res => {
  const p = spawn(process.execPath, args, { cwd: root, env: { ...process.env, ...env } });
  let out = '', err = '';
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
  p.on('close', code => res({ code, out, err }));
});
const visual = (target, extra = []) => { const o = tmp('v10-visual'); const r = runSync([S + 'visual.mjs', target, '--no-click', ...extra, '--out', o]); return { o, r, json: readJson(join(o, 'visual.json'), { leads: [{ kind: 'did not run', what: r.stderr.slice(0, 200), widths: [] }], pages: [] }) }; };
const say = leads => leads.map(l => `${l.kind} @${(l.widths || []).join('+')}: ${String(l.what).slice(0, 110)}`).join(' | ') || 'no lead';
const of = (run, kind) => run.json.leads.filter(l => l.kind === kind || l.kind === 'did not run');

// A live app for the safer-clicks checks. Every "Continue" button posts to /api/. "Connect calendar"
// is a link to /connect, which redirects to a sign-in page on another site. That site is a second
// server here, under a host name of its own, and it counts every request that reaches it.
async function serveLive(file = 'tests/fixtures/continue-app/index.html') {
  const posts = [], outsideHits = [];
  const outside = createServer((req, res) => { outsideHits.push(req.url); res.writeHead(200, { 'content-type': 'text/html' }); res.end('<h1>Sign in</h1><form><input type="password" aria-label="Password"><button>Allow</button></form>'); });
  await new Promise(r => outside.listen(0, '127.0.0.1', r));
  const host = `signin.fake-provider.localhost:${outside.address().port}`;
  const app = createServer((req, res) => {
    const path = req.url.split('?')[0];
    if (path.startsWith('/api/')) { posts.push(`${req.method} ${path}`); res.writeHead(204); return res.end(); }
    if (path === '/connect') { res.writeHead(302, { location: `http://${host}/oauth/authorize?client_id=demo` }); return res.end(); }
    if (path !== '/') { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(readFileSync(join(root, file)));
  });
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${app.address().port}/`, host: host.split(':')[0], posts, outsideHits, stop: () => { app.close(); outside.close(); } };
}

export async function run10(ok, { hasPw, only = [] } = {}) {
  const want = g => !only.length || only.includes(g);
  const good = samplePainMap();

  // Steps 2, 3 and 12, and the gate parts of 8, 9 and 11: the gate and the documents.
  if (want('gate')) {
    const st = runSync([S + 'check-stage.mjs', '--self-test']);
    ok('gate self-test passes, with the 0.10 cases in it', st.status === 0 && !/FAIL/.test(st.stdout) && /0\.10(?: and 0\.11)? checks: \d+ cases/.test(st.stdout), st.stdout.split('\n').filter(l => /FAIL/.test(l)).join(' | ') || `exit ${st.status}`);
    const selfTest = read(S + 'check-stage.mjs');

    // Step 2. Keeps are guesses too.
    const newKeep = good.replace('| K2 | Steps | Clear | Book | First step (Category conventions) |', '| K2 | AI cut list | One click cuts or keeps a line | Editor | no convention |');
    const noLine = check(newKeep), withLine = check(newKeep.replace('| Editor | no convention |', '| Editor | no convention. How to use: "Click a line to cut or keep it" |'));
    ok('Keeps: the gate fails a Keep marked "no convention" that quotes no how-to line, and passes one that quotes it',
      newKeep !== good && noLine.length === 1 && /Keeps K2: this Keep is marked "no convention"/.test(noLine[0]) && withLine.length === 0, [...noLine, ...withLine].join(' | ').slice(0, 200));
    ok('Keeps: both cases are in the gate self-test', /a "no convention" Keep that quotes no how-to line fails/.test(selfTest) && /a "no convention" Keep that quotes the on-screen how-to line passes/.test(selfTest));
    ok('Keeps: a two-word quote is not a how-to line', check(newKeep.replace('| Editor | no convention |', '| Editor | no convention. How to use: "Click it" |')).some(e => /Keeps K2/.test(e)));

    // Step 3. Users can change what the AI decided.
    const skill = read('skills/shipright-audit/SKILL.md'), tpl = read('skills/shipright-audit/templates/pain-map.md'), agents = read('AGENTS.md');
    const step = (skill.split('## Step 4c')[1] || '').split('\n## ')[0];
    ok('AI control: SKILL.md has the step with its 3 questions', /Can the user change each choice the AI made\?/.test(step) && /at the level they work at/.test(step) && /add a choice of their own/.test(step) && /^1\. /m.test(step) && /^3\. /m.test(step) && /"AI control"/.test(step), `${step.length} chars`);
    ok('AI control: the template has the "AI control" lens, the AI choices table and the AI features column', /"AI control"/.test(tpl) && /## AI choices\n[\s\S]*\| Feature \| What it decides \| Can the user change it \| At what level[^|]*\| Can they add their own \|/.test(tpl) && /\| Screenshots \(1280 and 390\) \| AI features \|/.test(tpl));
    const aiScreen = good.replace('screens/home-1280.png, screens/home-390.png | none |', 'screens/home-1280.png, screens/home-390.png | Auto-cut, Draft reply |');
    const table = '\n## AI choices\n| Feature | What it decides | Can the user change it | At what level | Can add their own |\n|---|---|---|---|---|\n| Auto-cut | Which lines to cut | Yes | A word or a line | Yes: select any text and cut it |\n| Draft reply | The whole reply text | No: P01 | The whole draft only | No: P01 |\n';
    const none = check(aiScreen), one = check(aiScreen + table.replace(/\| Draft reply .*\n/, '')), both = check(aiScreen + table);
    ok('AI control: the gate wants a row in AI choices for each AI feature named in Screens',
      aiScreen !== good && none.some(e => /Missing section "## AI choices"/.test(e)) && one.length === 1 && /"Draft reply", but it has no row/.test(one[0]) && both.length === 0, [...none, ...one, ...both].join(' | ').slice(0, 240));
    ok('AI control: a "No" must name its pain', check(aiScreen + table.replace(/No: P01/g, 'No')).some(e => /lens "AI control"/.test(e)));

    // Step 12. The look is handed to "improve".
    const line = "The look is basic in places (T5, T8, T9). That's a redesign job: ShipRight's improve step will handle it.";
    const reply = skill.split('## The reply')[1] || '';
    ok('taste: the reply template has the hand-off line, word for word', reply.includes(line) && agents.includes(line));
    const low = good.replace(/\| (T[589]) Area \| 3 \|/g, '| $1 Area | 2 |');
    ok('taste: the gate asks for no pains for 3 taste scores of 2', low !== good && (low.match(/Area \| 2 \|/g) || []).length === 3 && !/Taste: T/.test(low) && check(low).length === 0, check(low).join(' | ').slice(0, 200));

    // Steps 8, 9 and 11 at the gate (the scripts are tested below and in their own files).
    ok('the template has "Test on a real phone" under Not verified, the Re-check table and the not-followed line',
      /## Not verified[\s\S]*### Test on a real phone/.test(tpl) && /## Re-check\n/.test(tpl) && /leads to <host> sign-in, not followed/.test(tpl) && /Re-check of:/.test(tpl));
    ok('SKILL.md and AGENTS.md say how to run a re-check and where an audit goes inside ShipRight\'s own source',
      /## Re-check mode/.test(skill) && /recheck\.mjs/.test(skill) && /--recheck/.test(skill) && /~\/shipright-audits\//.test(skill) && /recheck\.mjs/.test(agents) && /~\/shipright-audits/.test(agents) && /--recheck/.test(read('commands/audit.md')) && /--recheck/.test(read('README.md')));
  }

  // Step 4. Lists with statuses.
  if (want('status') && hasPw) {
    const bad = visual('tests/fixtures/status-app/index.html'), fine = visual('tests/fixtures/status-app/sorted.html');
    const order = of(bad, 'status-order'), filter = of(bad, 'no-status-filter');
    ok('status lists: Paused first and no filter gives 1 status-order and 1 no-status-filter lead, at both widths',
      order.length === 1 && filter.length === 1 && order[0].widths.join() === '1280,390' && /Paused/.test(order[0].what) && /Active/.test(order[0].what) && !!order[0].shot && existsSync(join(bad.o, order[0].shot)), say([...order, ...filter]));
    ok('status lists: Active first with All, Active and Paused tabs gives none', !of(fine, 'status-order').length && !of(fine, 'no-status-filter').length, say(fine.json.leads));
  }

  // Step 5. Set-once settings on work screens.
  if (want('worksettings') && hasPw) {
    const dash = visual('tests/fixtures/work-settings-app/index.html'), settings = visual('tests/fixtures/work-settings-app/settings.html');
    const leads = of(dash, 'setting-on-work-screen');
    ok('set-once settings: a dashboard with an "Auto-draft new posts" switch and a "Connection" facts card gives 2 leads',
      leads.length === 2 && leads.some(l => /Auto-draft new posts/.test(l.what)) && leads.some(l => /Connection/.test(l.what)) && leads.every(l => /Set once\? Consider Settings, or a slim banner when it's on\./.test(l.what) && /IA3/.test(JSON.stringify(l))), say(leads));
    ok('set-once settings: the same switch and card inside a Settings page give none', !of(settings, 'setting-on-work-screen').length, say(settings.json.leads));
  }

  // Step 6. Label placement.
  if (want('labels') && hasPw) {
    const mid = visual('tests/fixtures/steps-app/index.html'), top = visual('tests/fixtures/steps-app/top.html');
    const leads = of(mid, 'label-placement');
    ok('label placement: 3 step numbers centered in tall boxes give 1 grouped lead', leads.length === 1 && /3 step numbers/.test(leads[0].what) && leads[0].widths.includes(1280), say(leads));
    ok('label placement: the numbers at the top-left give none', !of(top, 'label-placement').length, say(top.json.leads));
  }

  // Step 7. Risky checkboxes.
  if (want('defaults') && hasPw) {
    const ticked = visual('tests/fixtures/default-app/index.html'), unticked = visual('tests/fixtures/default-app/unticked.html'), preview = visual('tests/fixtures/default-app/preview.html');
    const leads = of(ticked, 'risky-default');
    ok('risky default: "Turn on right away" ticked gives 1 lead that offers the 2 fixes',
      leads.length === 1 && /"Turn on right away" is ticked by default/.test(leads[0].what) && /off by default/.test(leads[0].what) && /"Save and turn on" and "Save as paused"/.test(leads[0].what), say(leads));
    ok('risky default: unticked gives none, and ticked next to a preview panel gives none', !of(unticked, 'risky-default').length && !of(preview, 'risky-default').length, say([...unticked.json.leads, ...preview.json.leads]));
  }

  // Step 9. Safer clicks.
  if (want('clicks') && hasPw) {
    const plan = join(tmp('v10-plan'), 'continue.json');
    const steps = yes => ({ task: 'Continue a draft', steps: [{ do: 'click', text: 'Continue', ...(yes ? { owner_said_yes: true } : {}) }, { do: 'expect', text: 'moved to step 2' }] });
    // A read-only walk: the Continue button is not clicked.
    {
      const app = await serveLive(), out = tmp('v10-walk');
      writeFileSync(plan, JSON.stringify(steps(false)));
      const r = await runNode([S + 'walk.mjs', app.url, plan, '--out', out]);
      const w = readJson(join(out, 'walk.json'), { widths: {} });
      const s1 = [1280, 390].map(x => ((w.widths[x] || {}).steps || []).find(s => s.n === 1) || {});
      ok('safer clicks: a read-only walk does not click a list item\'s Continue button that posts to the server, and holds it with "could change data"',
        app.posts.length === 0 && s1.every(s => s.held === true && /could change data/.test(s.error || '')) && [1280, 390].every(x => (w.widths[x] || {}).held_at === 1 && (w.widths[x] || {}).broke_at === null) && r.code === 0,
        `posts: ${app.posts.join(', ') || 'none'} · ${s1.map(s => s.error || 'no error').join(' / ').slice(0, 160)} · exit ${r.code}`);
      app.stop();
    }
    // The same step with the owner's yes runs, once.
    {
      const app = await serveLive(), out = tmp('v10-walk-yes');
      writeFileSync(plan, JSON.stringify(steps(true)));
      await runNode([S + 'walk.mjs', app.url, plan, '--out', out]);
      const w = readJson(join(out, 'walk.json'), { used_actions: [] });
      ok('safer clicks: the same step marked owner_said_yes runs once', app.posts.length === 1 && /^POST \/api\/continue\//.test(app.posts[0]) && (w.used_actions || []).length === 1, `posts: ${app.posts.join(', ') || 'none'}`);
      app.stop();
    }
    // The explorer holds it too, and says why.
    {
      const app = await serveLive(), out = tmp('v10-explore');
      await runNode([S + 'explore.mjs', app.url, '--widths', '1280', '--out', out]);
      const ex = readJson(join(out, 'explore.json'), { controls: [] });
      const rows = (ex.controls || []).filter(c => /^Continue$/.test(c.control || ''));
      ok('safer clicks: explore.mjs leaves every Continue button alone on a live app, with the reason "could change data"',
        app.posts.length === 0 && rows.length >= 1 && rows.every(c => c.result === 'not clicked: could change data'), `posts: ${app.posts.join(', ') || 'none'} · ${rows.length} Continue button(s): ${[...new Set(rows.map(c => c.result))].join(', ')}`);
      app.stop();
    }
    // A link that redirects to a sign-in page on another site is recorded and not followed.
    {
      const app = await serveLive(), out = tmp('v10-crawl');
      const r = await runNode([S + 'crawl.mjs', app.url, '--no-emulate', '--out', out]);
      const cj = readJson(join(out, 'crawl.json'), { screens: [], not_followed: [] });
      const nf = (cj.not_followed || [])[0] || {};
      const md = existsSync(join(out, 'crawl.md')) ? readFileSync(join(out, 'crawl.md'), 'utf8') : '';
      ok('outside sign-in: a "Connect" link that redirects to a sign-in host on another site is recorded and not followed',
        app.outsideHits.length === 0 && (cj.not_followed || []).length === 1 && nf.host === app.host && nf.note === `leads to ${app.host} sign-in, not followed` && md.includes(`leads to ${app.host} sign-in, not followed`)
        && (cj.screens || []).length >= 1 && !(cj.screens || []).some(s => String(s.url).includes(app.host)) && r.code === 0,
        `outside host got ${app.outsideHits.length} request(s) · not_followed: ${JSON.stringify(cj.not_followed || []).slice(0, 160)} · ${(cj.screens || []).length} screen(s) · exit ${r.code} ${r.err.split('\n').filter(l => /Error/.test(l))[0] || ''}`);
      // The gate then wants the host named in Not verified.
      const audit = tmp('v10-gate');
      mkdirSync(join(audit, 'screens'));
      for (const f of ['home-1280.png', 'book-1280.png', 'home-390.png']) writeFileSync(join(audit, 'screens', f), '');
      writeFileSync(join(audit, 'screens', 'crawl.json'), JSON.stringify({ not_followed: cj.not_followed || [] }));
      ok('outside sign-in: the gate wants the host named in Not verified',
        check(good, audit).some(e => e.includes(`leads to ${app.host} sign-in, not followed`)) && check(good.replace('- Screen reader behavior', `- Screen reader behavior\n- Connect calendar: leads to ${app.host} sign-in, not followed`), audit).length === 0);
      app.stop();
    }
    // The walker does not follow one either, when a plain link leads there.
    {
      const app = await serveLive(), out = tmp('v10-walk-link');
      writeFileSync(plan, JSON.stringify({ task: 'Open the calendar link', steps: [{ do: 'goto', to: '/connect' }] }));
      await runNode([S + 'walk.mjs', app.url, plan, '--out', out]);
      const w = readJson(join(out, 'walk.json'), {});
      ok('outside sign-in: a walk step that leads there is stopped, and walk.json lists it under not_followed', app.outsideHits.length === 0 && (w.not_followed || []).some(n => n.host === app.host), `outside host got ${app.outsideHits.length} request(s) · ${JSON.stringify(w.not_followed || []).slice(0, 120)}`);
      app.stop();
    }
    const { outsideSignIn } = await import('../skills/shipright-audit/scripts/browser.mjs');
    const app = 'https://app.example.com/home';
    const cases = [['https://accounts.google.com/o/oauth2/v2/auth', true], ['https://www.facebook.com/v19.0/dialog/oauth', true], ['https://business.facebook.com/latest/home', true], ['https://www.instagram.com/oauth/authorize', true], ['https://github.com/login/oauth/authorize', true],
      ['https://idp.other-site.com/authorize', true], ['https://other-site.com/consent/start', true], ['https://github.com/someone/project', false], ['https://docs.other-site.com/guide', false], ['https://auth.example.com/login', false], ['https://app.example.com/login', false]];
    const wrong = cases.filter(([u, want]) => !!outsideSignIn(u, app) !== want).map(([u]) => u);
    ok('outside sign-in: known providers and sign-in words on another host count, the app\'s own site and plain outside pages do not', wrong.length === 0, wrong.join(', ') || `${cases.length} addresses`);
  }

  // Before any action that spends, the walk reads the cost the app shows. Over the owner's limit, or
  // unclear: the step is held, and nothing is sent. cost-app has 4 buttons that each post to /api/:
  // "Generate preview" (its card says 2 credits), "Generate HD (30 credits)", "Render" (no cost shown)
  // and "Buy pack" (its card says $0.60). The top bar shows a balance, which is not a cost.
  if (want('spend') && hasPw) {
    const { costCheck, costsIn } = await import('../skills/shipright-audit/scripts/browser.mjs');
    const walkIn = async (audit, name, text, more = {}) => {
      const app = await serveLive('tests/fixtures/cost-app/index.html');
      const plan = join(tmp('v10-plan'), `${name}.json`);
      writeFileSync(plan, JSON.stringify({ task: name, steps: [{ do: 'click', text, owner_said_yes: true, ...more }, { do: 'expect', text: 'Done:' }] }));
      const r = await runNode([S + 'walk.mjs', app.url, plan, '--audit', audit]);
      app.stop();
      const w = readJson(join(audit, 'walks', name, 'walk.json'), { widths: {}, spend: {} });
      const md = existsSync(join(audit, 'walks', name, 'walk.md')) ? readFileSync(join(audit, 'walks', name, 'walk.md'), 'utf8') : '';
      return { posts: app.posts, w, md, code: r.code, out: r.out, s1: ((w.widths[1280] || {}).steps || []).find(x => x.n === 1) || {}, held: (w.spend || {}).held || [], spent: (w.spend || {}).spent || [] };
    };
    const withLimit = spend => { const a = tmp('v10-spend'); if (spend) writeFileSync(join(a, 'use-limits.json'), JSON.stringify({ answer: 'yes with limits', owner_words: 'Yes, up to 10 credits.', spend })); return a; };
    const a1 = withLimit({ usd: 1, credits: 10 });
    const cheap = await walkIn(a1, 'preview', 'Generate preview');
    ok('spend: a step that costs 2 credits, under the owner\'s limit of 10, runs once and the cost is recorded',
      cheap.posts.join() === 'POST /api/preview' && cheap.spent.length === 1 && cheap.spent[0].amount === 2 && cheap.spent[0].unit === 'credits' && cheap.held.length === 0 && cheap.s1.cost === '2 credits' && /## What it cost/.test(cheap.md) && /cost 2 credits/.test(cheap.md),
      `posts: ${cheap.posts.join(', ') || 'none'} · spent: ${JSON.stringify(cheap.spent)}`);
    const dear = await walkIn(a1, 'hd', 'Generate HD');
    ok('spend: a step that costs 30 credits, over the limit, is held, nothing is sent, and the walk prints the question to ask the owner in the chat',
      dear.posts.length === 0 && dear.s1.held === true && dear.s1.held_cost === true && /costs 30 credits/.test(dear.s1.error || '') && /over the owner's limit of 10 credits/.test(dear.s1.error || '') && /Stop and ask the owner in the chat before you skip it/.test(dear.s1.error || '') && dear.held.length === 1 && /^Before I skip it: "Generate HD" spends, and it costs 30 credits.*over your limit of 10 credits\. May I run it once\? Reply yes or no\.$/.test(dear.held[0].ask || '') && /walk: STOP\. Step 1 was held for its cost\. Ask the owner in the chat now/.test(dear.out) && /Stop and ask the owner in the chat before you skip it/.test(dear.md) && dear.spent.length === 0 && (dear.w.widths[1280] || {}).held_at === 1 && dear.code === 0,
      `posts: ${dear.posts.join(', ') || 'none'} · ${dear.s1.error || 'no error'}`);
    const blind = await walkIn(a1, 'render', 'Render');
    ok('spend: a spending step with no cost on screen is unclear, so it is held',
      blind.posts.length === 0 && blind.s1.held_cost === true && /the app shows no cost for it/.test(blind.s1.error || '') && /was \*\*held\*\*/.test(blind.md), `posts: ${blind.posts.join(', ') || 'none'} · ${blind.s1.error || 'no error'}`);
    const cleared = await walkIn(a1, 'render-ok', 'Render', { cost_ok: 'Yes, render it once.' });
    ok('spend: the same step runs once the owner\'s answer is on it, and their words are kept',
      cleared.posts.join() === 'POST /api/render' && cleared.spent.length === 1 && cleared.spent[0].owner_said === 'Yes, render it once.' && cleared.held.length === 0, `posts: ${cleared.posts.join(', ') || 'none'} · spent: ${JSON.stringify(cleared.spent)}`);
    // No limit from the owner: under $1 or 10 credits, as the first question says.
    const a2 = withLimit(null);
    const dflt = await walkIn(a2, 'preview', 'Generate preview'), dfltOver = await walkIn(a2, 'hd', 'Generate HD');
    ok('spend: with no limit from the owner it is under $1 or 10 credits: 2 credits runs, 30 credits is held',
      dflt.posts.join() === 'POST /api/preview' && dflt.spent[0]?.amount === 2 && /under \$1 or 10 credits, as the first question says/.test(dflt.md) && dfltOver.posts.length === 0 && dfltOver.s1.held_cost === true && /over the owner's limit of 10 credits/.test(dfltOver.s1.error || ''),
      `2 credits: ${dflt.posts.join(', ') || 'none'} · 30 credits: ${dfltOver.posts.join(', ') || 'none'} · ${dfltOver.s1.error || 'no error'}`);
    // The owner named dollars only, and 0 credits in another audit: the unit they left out keeps the default, and 0 forbids.
    const onlyUsd = await walkIn(withLimit({ usd: 2 }), 'preview', 'Generate preview'), zero = await walkIn(withLimit({ credits: 0 }), 'preview', 'Generate preview');
    ok('spend: a unit the owner did not name keeps the default, and a limit of 0 holds every cost in that unit',
      onlyUsd.posts.join() === 'POST /api/preview' && zero.posts.length === 0 && /over the owner's limit of 0 credits/.test(zero.s1.error || ''), `usd only: ${onlyUsd.posts.join(', ') || 'none'} · credits 0: ${zero.posts.join(', ') || 'none'} · ${zero.s1.error || 'no error'}`);
    const pack1 = await walkIn(a2, 'pack', 'Buy pack'), pack2 = await walkIn(a2, 'pack-again', 'Buy pack');
    ok('spend: $0.60 is under $1 and runs, and a second $0.60 in the same audit is held, because the audit would then have spent $1.20',
      pack1.posts.join() === 'POST /api/pack' && pack1.spent[0]?.amount === 0.6 && pack1.spent[0]?.unit === 'usd' && pack2.posts.length === 0 && pack2.s1.held_cost === true && /\$1\.20 with what this audit already spent/.test(pack2.s1.error || '') && /over the owner's limit of \$1/.test(pack2.s1.error || ''),
      `first: ${pack1.posts.join(', ') || 'none'} · second: ${pack2.posts.join(', ') || 'none'} · ${pack2.s1.error || 'no error'}`);
    const note = await walkIn(a2, 'note', 'Send');
    ok('spend: a step that does not spend (Send, no cost shown) runs as before', note.posts.join() === 'POST /api/note' && note.spent.length === 0 && note.held.length === 0 && note.s1.cost === undefined, `posts: ${note.posts.join(', ') || 'none'}`);
    // The written rules say the same as the scripts: the cost rule, the limit, and the never-touch list.
    {
      // SKILL.md writes money as \$1 (0.11.1): read it as Claude Code shows it, with the escape gone.
      const skill = readFileSync(join(root, 'skills/shipright-audit/SKILL.md'), 'utf8').replace(/\\\$/g, '$'), agents = readFileSync(join(root, 'AGENTS.md'), 'utf8');
      const both = re => re.test(skill) && re.test(agents);
      const said = [
        [both(/Before any action that spends, read the cost the app shows \(credits or \$\)/), 'the cost rule'],
        [both(/stop and ask the owner in the chat before you skip it/i), 'stop and ask in the chat'],
        [both(/spending under \$1 or 10 credits/), 'the limit in $ and credits'],
        [/A held cost is a question, not a skip/.test(skill), 'a held cost is a question'],
        [both(/"spend"|`spend`/), 'the spend limit'],
        [both(/delete or close account; payment, billing or plan; API keys, tokens, secrets, passwords or two-step sign-in; the email address; connecting or disconnecting an integration; sharing; roles or permissions; exporting or deleting data/), 'the never-touch list'],
        [both(/pressing Save where a page has one/), 'the first question names Save'],
        [/"cost_ok"/.test(skill), 'cost_ok'],
      ];
      ok('spend: SKILL.md and AGENTS.md carry the cost rule, the spend limit, the never-touch list and the new first question', said.every(x => x[0]), said.filter(x => !x[0]).map(x => x[1]).join(', ') || `${said.length} lines found`);
    }
    // The explorer never clicks a spending button, even one the owner named with --allow.
    {
      const app = await serveLive('tests/fixtures/cost-app/index.html'), out = tmp('v10-spend-explore');
      await runNode([S + 'explore.mjs', app.url, '--widths', '1280', '--out', out, '--allow', 'render,buy pack,generate']);
      const ex = readJson(join(out, 'explore.json'), { controls: [] });
      const rows = (ex.controls || []).filter(x => /^(Render|Buy pack|Generate preview|Generate HD \(30 credits\))$/.test(x.control || ''));
      ok('spend: explore.mjs clicks no spending button, even one the owner named, and says a walk reads the cost first',
        app.posts.length === 0 && rows.length === 4 && rows.every(x => /^not clicked: spends money or credits/.test(x.result || '')), `posts: ${app.posts.join(', ') || 'none'} · ${rows.map(x => `${x.control}: ${String(x.result).slice(0, 40)}`).join(' | ')}`);
      app.stop();
    }
    const c = (own, boxes, name, limit, spent) => costCheck({ own, boxes }, name, limit, spent);
    const cases = [
      [c('Generate (12 credits)', [], 'Generate', { credits: 20 }).ok === true, 'a cost on the button, under the limit'],
      [c('Generate', ['You have 120 credits left'], 'Generate', { credits: 20 }).why === 'the app shows no cost for it', 'a balance is not a cost'],
      [/more than one cost/.test(c('Render', ['HD $2 · SD $1'], 'Render').why || ''), 'two costs are unclear'],
      [c('Upgrade', ['Pro: €9 a month'], 'Upgrade').ok === false && /no limit in eur/.test(c('Upgrade', ['Pro: €9 a month'], 'Upgrade').why), 'another currency is unclear'],
      [c('Open', ['A list of drafts'], 'Open').spends === false, 'a plain button does not spend'],
      [costsIn('50 cents per image')[0]?.amount === 0.5 && costsIn('1,200 tokens')[0]?.amount === 1200, 'cents and thousands are read'],
    ];
    ok('spend: the cost reader tells a cost from a balance, and calls two costs or an unknown unit unclear', cases.every(x => x[0]), cases.filter(x => !x[0]).map(x => x[1]).join(', ') || `${cases.length} cases`);
  }

  // Step 10. The audit folder never lands in ShipRight's own source.
  if (want('folder')) {
    const home = tmp('v10-home'), elsewhere = tmp('v10-project');
    const env = { SHIPRIGHT_AUDITS_HOME: home };
    const day = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
    const inside = runSync([join(root, S, 'setup.mjs'), '--check', '--site', 'https://www.app.example.com/start'], env, root);
    const want1 = join(home, 'docs', 'shipright', 'audits', `${day}-app-example-com`);
    ok('audit folder: the setup step inside the ShipRight repo makes the audit folder under ~/shipright-audits and says where in one line',
      existsSync(want1) && inside.stdout.trim().split('\n').pop() === `setup: audit folder: ${want1}` && inside.stderr.split('\n').filter(l => /ShipRight's own source/.test(l)).length === 1 && !existsSync(join(root, 'docs', 'shipright')),
      `${inside.stdout.trim().split('\n').pop()} · ${inside.stderr.trim().slice(0, 120)}`);
    const sub = runSync([join(root, S, 'setup.mjs'), '--check', '--site', 'tests/fixtures/mini-app/index.html'], env, join(root, 'tests'));
    ok('audit folder: a folder inside the repo counts too, and a local app is named after its folder', existsSync(join(home, 'docs', 'shipright', 'audits', `${day}-mini-app`)) && !existsSync(join(root, 'tests', 'docs')), sub.stdout.trim().split('\n').pop());
    const own = runSync([join(root, S, 'setup.mjs'), '--check', '--site', 'https://app.example.com'], env, elsewhere);
    ok('audit folder: in any other folder the audit stays in that folder', existsSync(join(elsewhere, 'docs', 'shipright', 'audits', `${day}-app-example-com`)) && !/ShipRight's own source/.test(own.stderr), own.stdout.trim().split('\n').pop());
    writeFileSync(join(want1, 'pain-map.md'), '# Pain map: earlier\n');
    const again = runSync([join(root, S, 'setup.mjs'), '--check', '--site', 'https://app.example.com'], env, root);
    ok('audit folder: a folder that already holds a pain map is an earlier audit and is never reused', again.stdout.trim().split('\n').pop() === `setup: audit folder: ${want1}-2` && existsSync(`${want1}-2`) && readFileSync(join(want1, 'pain-map.md'), 'utf8') === '# Pain map: earlier\n', again.stdout.trim().split('\n').pop());
    // A script told to write inside the repo writes under ~/shipright-audits instead.
    if (hasPw) {
      const r = runSync([join(root, S, 'visual.mjs'), 'tests/fixtures/steps-app/top.html', '--no-click', '--widths', '1280', '--audit', 'docs/shipright/audits/2026-01-02-steps-app'], env, root);
      ok('audit folder: a script given --audit inside the repo writes under ~/shipright-audits and says so',
        existsSync(join(home, 'docs', 'shipright', 'audits', '2026-01-02-steps-app', 'visual', 'visual.json')) && !existsSync(join(root, 'docs', 'shipright')) && /ShipRight's own source, so this audit goes to/.test(r.stderr), r.stderr.trim().split('\n')[0].slice(0, 160));
    }
  }

  // The goal of 0.10: the page checks added here add 0 false alarms to the older fixtures and the 4
  // benchmark apps. (One real lead was found and fixed while building: a standing "Send reminder
  // emails" preference is not a risky default.)
  if (want('quiet') && hasPw) {
    const NEW = ['status-order', 'no-status-filter', 'setting-on-work-screen', 'label-placement', 'risky-default'];
    const BUILT = /fixtures\/(status-app|work-settings-app|steps-app|default-app)\//;
    const files = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? files(p) : [p]; });
    // One run per fixture folder: its first page is the target, the other pages are routes.
    const byDir = new Map();
    for (const p of files(join(root, 'tests/fixtures')).filter(p => p.endsWith('.html') && !BUILT.test(p.split('\\').join('/')))) { const d = dirname(p); byDir.set(d, [...(byDir.get(d) || []), p]); }
    const pages = [...byDir.values()].map(list => { const first = list.find(p => p.endsWith('index.html')) || list[0]; const rest = list.filter(p => p !== first).map(p => '/' + p.slice(dirname(p).length + 1)); return [first.slice(root.length + 1), rest.length ? ['--routes', rest.join(',')] : [], list.length]; });
    const apps = [['benchmarks/cases/s1-pawsh-grooming/app/index.html', '#/services,#/book,#/bookings,#/bookings/past,#/contact'], ['benchmarks/cases/s2-harvest-volunteers/app/index.html', '#/dashboard,#/shifts,#/shifts/s4,#/volunteers,#/settings,#/reports'],
      ['benchmarks/cases/s3-northwind-maintenance/app/index.html', '#/requests,#/urgent,#/properties,#/vendors'], ['benchmarks/cases/c7-ivc-app/app/index.html', '']].map(([p, routes]) => [p, routes ? ['--routes', routes] : [], 1]);
    const loud = [];
    let seen = 0;
    for (const [target, extra, count] of [...apps, ...pages]) {
      const run = visual(target, [...extra, '--widths', '1280']);
      seen += run.json.pages.length;
      if (run.json.pages.length < count) loud.push(`${target}: only ${run.json.pages.length} of ${count} pages were checked`);
      for (const l of run.json.leads.filter(x => NEW.includes(x.kind) || x.kind === 'did not run')) loud.push(`${target}: ${l.kind}: ${String(l.what).slice(0, 80)}`);
    }
    ok('the page checks added in 0.10 add 0 false alarms to the older fixtures and the 4 benchmark apps', loud.length === 0, loud.join(' | ') || `${apps.length} benchmark apps and ${pages.length} fixture folders, ${seen} pages`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  let hasPw = false;
  try { createRequire(join(root, 'package.json'))('playwright'); hasPw = true; } catch {}
  const results = [];
  await run10((name, pass, note = '') => results.push({ name, pass, note }), { hasPw, only: process.argv.slice(2) });
  for (const t of results) console.log(`${t.pass ? 'PASS' : 'FAIL'}  ${t.name}${t.note ? `  (${t.note})` : ''}`);
  const failed = results.filter(t => !t.pass).length;
  console.log(`\n${results.length - failed} of ${results.length} checks pass${hasPw ? '' : ' (Playwright not installed: browser checks skipped)'}`);
  process.exit(failed ? 1 : 0);
}

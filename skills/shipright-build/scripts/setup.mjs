#!/usr/bin/env node
// Step 0 and 1 of build: find the plan and the app's code, check both, and make the branch and this run's folder.
// Usage: node <skill>/scripts/setup.mjs [<improve folder>] [--site <url|name>] [--app <code folder>] [--main <branch>]
//                                       [--same-app "<owner's words>"] [--unsaved "<owner's words>"] [--new]
//   <improve folder>  the plan to build. Left out: the latest one in ./docs/shipright/improve/, else in
//                     ~/shipright-audits/docs/shipright/improve/ (SHIPRIGHT_AUDITS_HOME replaces ~/shipright-audits)
//   --app             the folder with the app's code. Left out: the current folder, when it holds an app
//   --main            the app's main branch, when it is not main or master
//   --same-app        the owner said it is the right app, though the names do not match
//   --unsaved         the owner said to go on with the unsaved files where they are. No commit may hold them
//   --new             start a second build of the same plan. Without it, setup points to the first one
// Or, once the data source is known:
//        node <skill>/scripts/setup.mjs <build folder> --data local|test|stand-in|none --is "<what it is>"
//                                       [--env-file <file>] [--live-too <host:port>] [--owner-words "<words>"]
//   --env-file        the addresses to run with, like the stand-in's. Keep it in the build folder
//   --live-too        an address on this computer that leads to live data, like a tunnel
//   --owner-words     for --data test: the owner's yes that this is a test project and not the live one
//        node <skill>/scripts/setup.mjs <build folder> --command build="make site" (install, build, lint or test)
// Order: the plan's gate, the code, unsaved work, the right app, then the branch shipright/<date>. When it
// refuses, nothing was made. It never stashes, resets, commits, pushes or merges.
// Prints the build folder as the last line. Exit 0 made, 1 no finished plan, 2 usage, 3 unsaved work or no git,
// 4 not the right app, 5 which folder holds the code?
import { auditsHome, shipRightSource, siteSlug } from '../../shipright-audit/scripts/browser.mjs';
import { readAudit, readJson, readText, isDir, isFile, loose, wordsOf } from '../../shipright-improve/scripts/read-audit.mjs';
import { check } from '../../shipright-improve/scripts/check-improve.mjs';
import { git, listOf, unsaved, envOf, envNames, readBuild, addDecision, safeEnv, themesOf, CHECKS, DATA } from './read-build.mjs';
import { mkdirSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';

const args = process.argv.slice(2);
const TAKES = ['--site', '--app', '--main', '--same-app', '--unsaved', '--data', '--is', '--env-file', '--live-too', '--owner-words', '--command'];
const say = msg => console.log(`setup: ${msg}`);
const stop = (code, msg) => { console.error(`setup: ${msg}`); process.exit(code); };
const flag = n => { const i = args.indexOf(n); if (i < 0) return undefined; const v = args[i + 1]; if (!v || v.startsWith('--')) stop(2, `${n} needs a value. See the top of this file.`); return v; };
const unknown = args.find((a, i) => a.startsWith('--') && a !== '--new' && !TAKES.includes(a) && !TAKES.includes(args[i - 1]));
if (unknown) stop(2, `${unknown} is not an option. See the top of this file.`);
const given = args.find((a, i) => !a.startsWith('--') && !TAKES.includes(args[i - 1]));

// ---- The second form: name the data source, or a command of the project -------------------------------------
if (args.includes('--data') || args.includes('--command') || args.includes('--live-too')) {
  const build = readBuild(given, 'setup'), { info } = build;
  const command = flag('--command');
  if (command) {
    const [, name, line] = command.match(/^(\w+)=([\s\S]*)$/) || [];
    if (!CHECKS.includes(name)) stop(2, `--command takes one of ${CHECKS.join(', ')}, like --command build="make site".`);
    build.save({ commands: { ...info.commands, [name]: line.trim() || null } });
    say(`${name}: ${line.trim() || 'none in this project'}`);
  }
  const too = flag('--live-too');
  if (too) { if (!/^[^\s:]+:\d+$/.test(too)) stop(2, '--live-too takes host:port, like localhost:5433.'); build.save({ live_too: [...new Set([...(info.live_too || []), too.toLowerCase()])] }); say(`${too} counts as live from now on`); }
  const kind = flag('--data');
  if (kind) {
    const is = flag('--is'), words = flag('--owner-words');
    if (/^live$/i.test(kind)) stop(2, 'the live data is never used for building. Use a local or test database, or a stand-in (references/safe-data.md).');
    if (!DATA.includes(kind)) stop(2, `--data takes one of ${DATA.join(', ')}.`);
    if (!is) stop(2, 'name the data source with --is "<what it is>", in words the owner knows.');
    const file = flag('--env-file') ? resolve(flag('--env-file')) : null;
    if (file && !isFile(file)) stop(2, `the env file ${file} does not exist.`);
    if (kind === 'test' && (!file || !words)) stop(2, 'a test project on another computer needs --env-file with its addresses, and --owner-words with the owner\'s yes that it is not the live one. When you cannot tell, treat it as live.');
    build.save({ data: { kind, is, env_file: file } });
    const { refused } = safeEnv(build);
    if (refused.length) { build.save({ data: null }); stop(2, `${refused.join(', ')} in ${basename(file)} is an address the app's own env files hold too, so it counts as live. Ask the owner for a separate test project.`); }
    const live = file && kind !== 'test' ? envOf(info.app, info, file).filter(e => e.live) : [];
    if (live.length) { build.save({ data: null }); stop(2, `${live.map(e => e.name).join(', ')} in ${basename(file)} is not on this computer, so it counts as live. Take it out.`); }
    if (kind === 'test') addDecision(build.dir, { kind: 'test data', about: is, answer: 'yes', asked: 'Is this a test project, and not the live one?', owner_words: words });
    say(`data: ${kind}, ${is}`);
  }
  say(`build folder: ${build.dir}`);
  process.exit(0);
}

// ---- The plan --------------------------------------------------------------------------------------------
const wanted = flag('--site'), wantedSite = !wanted ? null : /^https?:/.test(wanted) ? siteSlug(wanted) : siteSlug(`https://${wanted.replace(/[^a-z0-9.-]+/gi, '-')}`);
const plansIn = place => (isDir(place) ? readdirSync(place) : []).map(n => ({ dir: join(place, n), name: n, info: readJson(join(place, n, 'improve.json')) })).filter(p => p.info && (!wantedSite || p.info.site === wantedSite));
let plan;
if (given) {
  plan = { dir: resolve(given), info: readJson(join(resolve(given), 'improve.json')) };
  if (!plan.info) stop(isDir(plan.dir) ? 1 : 2, `${plan.dir} holds no improve.json, so it is not an improve folder. Run /shipright-audit:improve first.`);
} else {
  const places = [resolve('docs/shipright/improve'), join(auditsHome(), 'docs/shipright/improve')];
  const found = [...new Set(places)].map(plansIn), all = (wantedSite ? found.flat() : found.find(f => f.length) || []).sort((a, b) => b.info.date.localeCompare(a.info.date) || b.name.localeCompare(a.name, 'en', { numeric: true }));
  if (!all.length) stop(1, `no improve folder${wantedSite ? ` for ${wantedSite}` : ''} found (looked in ${places.join(' and ')}). Build works from an approved design: offer to run /shipright-audit:improve first.`);
  plan = all[0];
  const others = [...new Set(all.map(p => p.info.site))].filter(s => s !== plan.info.site);
  if (others.length) say(`plans of other sites here: ${others.join(', ')}. For one of them, pass --site <name>.`);
}
if (!isFile(join(plan.info.audit || '', 'pain-map.md'))) stop(1, `the audit behind ${plan.dir} is gone (${plan.info.audit}). Build needs it for the re-check at the end.`);
const errors = check(plan.dir, plan.info);
if (errors.length) stop(1, `the plan ${plan.dir} is not finished: check-improve.mjs finds ${errors.length} problem(s). The first: ${errors[0]} Offer to finish it with /shipright-audit:improve.`);
const audit = readAudit(plan.info.audit), themes = themesOf(plan.dir), toBuild = themes.filter(t => t.choice === 'fix in code');
if (!toBuild.length) stop(1, `the plan ${plan.dir} has no theme with the choice "fix in code", so there is nothing to build yet. The others wait for improve.`);

// ---- The code --------------------------------------------------------------------------------------------
const MARKS = ['package.json', 'index.html', 'pyproject.toml', 'requirements.txt', 'Gemfile', 'composer.json', 'go.mod', 'Cargo.toml', 'mix.exs', 'pom.xml', 'build.gradle', 'pubspec.yaml', 'deno.json'];
const holdsApp = d => MARKS.some(m => isFile(join(d, m)));
let app = flag('--app') ? resolve(flag('--app')) : resolve('.');
if (flag('--app') && !isDir(app)) stop(2, `the code folder ${app} does not exist.`);
if (shipRightSource(app)) { if (flag('--app')) stop(4, `${app} is ShipRight's own source, not the app.`); app = null; }
else if (!holdsApp(app)) {
  if (flag('--app')) stop(5, `${app} does not look like an app: none of ${MARKS.slice(0, 5).join(', ')} is in it. Ask the owner for the folder with the code.`);
  app = null;
}
if (!app) {
  const near = [...readdirSync('.'), ...readdirSync('..').map(n => join('..', n))].map(n => resolve(n)).filter(d => isDir(d) && !/^\.|^node_modules$/.test(basename(d)) && d !== resolve('.') && !shipRightSource(d) && holdsApp(d));
  stop(5, `the app's code is not in ${resolve('.')}. Ask the owner which folder holds it, and pass it with --app.${near.length ? ` Folders with an app near here: ${near.slice(0, 8).join(', ')}. Never pick one for the owner.` : ''}`);
}

// ---- Git: nothing of the owner's may get lost ---------------------------------------------------------------
if (!git(app, 'rev-parse', '--git-dir').ok) stop(3, `${app} is not in git, so there is no way back from a change. Ask the owner whether to start git there first.`);
if (!git(app, 'rev-parse', 'HEAD').ok) stop(3, `${app} has git and no commit yet, so there is nothing to go back to. Ask the owner to save a first version.`);
const mine = unsaved(app), unsavedWords = flag('--unsaved');
if (mine.length && !unsavedWords) stop(3, `${app} has unsaved work: ${mine.slice(0, 8).join(', ')}${mine.length > 8 ? `, and ${mine.length - 8} more` : ''}. Tell the owner and wait. They save it themselves, or they say to leave it where it is (--unsaved "<their words>"). Never stash, reset or commit it for them.`);

// ---- The right app? -------------------------------------------------------------------------------------
const files = listOf(git(app, 'ls-files', '-z').out), CODE = /\.(m?[jt]sx?|cjs|vue|svelte|astro|html?|php|erb|py|rb|ex|heex|go|rs|java|kt|dart|swift|json|mdx?|ya?ml|liquid|twig|hbs|ejs|pug)$/i;
const code = files.filter(f => CODE.test(f) && !/(^|\/)(docs\/shipright|node_modules|dist|vendor)\/|lock\b|\.lock/.test(f)).map(f => { let text = ''; try { if (statSync(join(app, f)).size < 4e5) text = readText(join(app, f)); } catch {} return { f, text }; });
const COMMON = /^(home|index|settings?|login|log in|sign in|sign up|signup|register|about|help|profile|account|dashboard|search|contact|admin|not found|404|welcome)$/;
const title = (audit.md.match(/^#\s*Pain map:\s*(.+)$/m) || [])[1] || '';
const names = [...new Set([title.replace(/\([^)]*\)/g, ''), (plan.info.target || '').replace(/^https?:\/\/(www\.)?/, '').split(/[/:]/)[0].replace(/\.[a-z]+$/i, '')].map(n => wordsOf(n).replace(/ /g, '')).filter(n => n.length > 2 && !/^(localhost|1270+1?|app)$/.test(n)))];
const calls = [basename(app), readJson(join(app, 'package.json'), {}).name, ...code.filter(c => /(^|\/)(readme\.mdx?|index\.html|package\.json|manifest\.json|app\.json|layout\.[jt]sx?|_document\.[jt]sx?|pyproject\.toml)$/i.test(c.f)).map(c => c.text.slice(0, 4000))].map(t => wordsOf(t).replace(/ /g, ''));
const routes = [...new Set(audit.crawled.map(c => c.path.replace(/^\/(index\.html)?(?=#)/, '').replace(/^#/, '').replace(/[?].*$/, '').replace(/\/$/, '')).filter(p => p.split('/').some(x => x && !COMMON.test(loose(x)))))];
const inCode = route => { const parts = route.split('/').filter(p => p && !/^\d+$|^[0-9a-f-]{12,}$/i.test(p)), end = parts[parts.length - 1]; return !!end && code.some(c => c.text.includes(route) || c.f.split(/[/.]/).includes(end) || new RegExp(`['"\`/#]${end.replace(/[^\w-]/g, '.')}['"\`/?#]`).test(c.text)); };
const said = [...new Set([...audit.crawled.map(c => c.h1), ...audit.screens.map(s => s.name)].filter(h => h && !COMMON.test(loose(h))))];
const all = code.map(c => wordsOf(c.text)).join('\n');
const half = (list, test) => ({ list, hit: list.filter(test), ok: list.filter(test).length * 2 >= list.length });
const signs = [['name', half(names, n => calls.some(c => c.includes(n)))], ['routes', half(routes, inCode)], ["screens' own words", half(said, h => ` ${all} `.includes(wordsOf(h)))]].map(([what, s]) => (what === 'name' ? [what, { ...s, ok: s.hit.length > 0 }] : [what, s])).filter(([, s]) => s.list.length);
const good = signs.filter(([, s]) => s.ok).length, right = good >= Math.min(2, signs.length) && signs.length > 0, sameWords = flag('--same-app');
if (!right && !sameWords) stop(4, `${app} does not look like the app of the audit (${title || plan.info.site}). ${signs.map(([what, s]) => `${what}: ${s.hit.length} of ${s.list.length} found${s.ok ? '' : `, not found: ${s.list.filter(x => !s.hit.includes(x)).slice(0, 4).join(', ')}`}`).join('. ')}. Tell the owner what differs and ask for the right folder. When they say it is the right one, pass --same-app "<their words>".`);

// ---- What changed since the audit ------------------------------------------------------------------------
const here = git(app, 'branch', '--show-current').out;
const main = flag('--main') || [git(app, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD').out.replace(/^origin\//, ''), 'main', 'master'].find(b => b && git(app, 'rev-parse', '--verify', '--quiet', `refs/heads/${b}`).ok);
if (!main || !git(app, 'rev-parse', '--verify', '--quiet', `refs/heads/${main}`).ok) stop(2, `cannot tell which branch is the app's main one${main ? `: there is no branch ${main} here` : ''}. Ask the owner, and pass --main <branch>.`);
const since = plan.info.audit_date || plan.info.date, later = git(app, 'log', main, `--since=${since} 00:00`, '--format=', '--name-only', '-z').out;
const touched = [...new Set(listOf(later).map(f => f.trim()).filter(Boolean))].filter(f => !/(^|\/)docs\/shipright\//.test(f));
const commits = Number(git(app, 'rev-list', '--count', `--since=${since} 00:00`, main).out) || 0;
const screens = audit.screens.map(s => {
  const at = audit.crawled.find(c => s.ids.includes(c.id)), words = [s.slug, ...(at?.path || '').split(/[/#?]/)].map(loose).filter(w => w.length > 2 && !/^index/.test(w));
  const own = code.filter(c => c.f.split(/[/.]/).some(p => words.includes(loose(p))) || (at?.h1 && new RegExp(`[>"'\`]\\s*${at.h1.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[<"'\`]`).test(c.text))).map(c => c.f);
  return { name: s.name, slug: s.slug, route: at?.path || '/', designed: (plan.info.screens || []).some(x => x.name === s.name), changed: own.filter(f => touched.includes(f)) };
});

// ---- An earlier build of this plan ----------------------------------------------------------------------
const place = resolve(plan.dir, '..', '..', 'build').includes(join('docs', 'shipright')) && !shipRightSource(plan.dir) ? resolve(plan.dir, '..', '..', 'build') : join(auditsHome(), 'docs', 'shipright', 'build');
const earlier = (isDir(place) ? readdirSync(place) : []).map(n => join(place, n)).filter(d => { const b = readJson(join(d, 'build.json')); return b && b.improve === plan.dir && b.app === app; }).pop();
if (earlier && !args.includes('--new')) {
  const b = readJson(join(earlier, 'build.json'));
  say(`this plan has a build already, on the branch ${b.branch}. Go on there${here === b.branch ? '' : `: the app is on ${here || 'no branch'} now, switch it to ${b.branch} first`}. For a second build from the start, pass --new.`);
  say(`build folder: ${earlier}`);
  process.exit(0);
}

// ---- Make the branch, then the folder ----------------------------------------------------------------------
const now = new Date(), day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const free = (first, taken) => { for (let n = 1; ; n++) { const name = n === 1 ? first : `${first}-${n}`; if (!taken(name)) return name; } };
const branch = free(`shipright/${day}`, b => git(app, 'rev-parse', '--verify', '--quiet', `refs/heads/${b}`).ok || git(app, 'rev-parse', '--verify', '--quiet', `refs/remotes/origin/${b}`).ok);
const base = git(app, 'rev-parse', main).out, made = git(app, 'switch', '--no-track', '-c', branch, main);
if (!made.ok) stop(3, `git could not make the branch ${branch}: ${made.err.split('\n')[0]} Nothing was changed. Tell the owner.`);
const dir = free(join(place, `${day}-${plan.info.site}`), isDir);
for (const d of ['themes', 'before', 'mockups', 'match', 'before-after']) mkdirSync(join(dir, d), { recursive: true });

const pkg = readJson(join(app, 'package.json'), {}), scripts = pkg.scripts || {}, has = f => isFile(join(app, f));
const pm = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : has('bun.lockb') || has('bun.lock') ? 'bun' : 'npm';
const install = !has('package.json') || !(pkg.dependencies || pkg.devDependencies || pkg.workspaces) ? null : pm === 'npm' ? (has('package-lock.json') ? 'npm ci' : 'npm install --no-package-lock') : `${pm} install --frozen-lockfile`;
const script = (...n) => { const s = n.find(x => scripts[x] && !/no test specified/.test(scripts[x])); return s ? `${pm} run ${s}` : null; };
const commands = { install, build: script('build'), lint: script('lint', 'check', 'typecheck'), test: script('test:unit', 'test') };
const env = envNames(envOf(app)), otherServer = MARKS.slice(2, 10).filter(has);
const host = [['vercel.json', 'Vercel'], ['.vercel/project.json', 'Vercel'], ['netlify.toml', 'Netlify'], ['wrangler.toml', 'Cloudflare'], ['wrangler.jsonc', 'Cloudflare'], ['fly.toml', 'Fly'], ['render.yaml', 'Render'], ['railway.json', 'Railway'], ['amplify.yml', 'AWS Amplify'], ['firebase.json', 'Firebase']].filter(([f]) => has(f)).map(([, n]) => n);
const rules = ['CLAUDE.md', 'AGENTS.md', '.cursorrules', 'CONTRIBUTING.md', 'DESIGN.md', 'README.md'].filter(has);
writeFileSync(join(dir, 'build.json'), JSON.stringify({
  site: plan.info.site, target: plan.info.target, date: day, improve: plan.dir, audit: plan.info.audit, audit_date: since, app, main, branch, base, started_from: here,
  unsaved_at_start: mine, changed_since: { commits, files: touched.length, screens: screens.filter(s => s.changed.length).map(s => s.name) },
  screens, commands, data: null, live_too: [], env, host: [...new Set(host)], other_server: otherServer, rules, block: true,
}, null, 2) + '\n');
writeFileSync(join(dir, 'decisions.json'), JSON.stringify({ decisions: [] }, null, 2) + '\n');
if (mine.length) addDecision(dir, { kind: 'unsaved work', about: mine.join(', ').slice(0, 300), answer: 'yes', asked: 'You have unsaved work here. Leave it where it is and build next to it?', owner_words: unsavedWords });

say(`plan: ${plan.dir} (${toBuild.length} theme(s) to build${themes.length > toBuild.length ? `, ${themes.length - toBuild.length} waiting for improve` : ''})`);
say(`app: ${app}${right ? '' : ' (the names do not match, the owner said it is this one)'}. Read first: ${rules.join(', ') || 'it has no rules file and no README'}`);
if (here !== main) { const n = Number(git(app, 'rev-list', '--count', `${main}..${here || 'HEAD'}`).out) || 0; if (n) say(`the app was on ${here || 'no branch'}, with ${n} commit(s) that are not in ${main}. The build starts from ${main}: tell the owner.`); }
const behind = Number(git(app, 'rev-list', '--count', `${main}..refs/remotes/origin/${main}`).out) || 0;
if (behind) say(`${main} here is ${behind} commit(s) behind the one on the server. Ask the owner whether to update it first.`);
say(commits ? `the code is newer than the plan: ${commits} commit(s) since ${since}. Look again at ${screens.filter(s => s.changed.length).map(s => `${s.name} (${s.changed.slice(0, 3).join(', ')})`).join(', ') || 'the changed files, none of them is clearly one of the screens'}.` : `no commit since the audit (${since})`);
say(`checks: ${CHECKS.map(c => `${c}: ${commands[c] || 'none found'}`).join(' · ')}`);
say(`addresses in the env files, names only: ${env.filter(e => e.kind !== 'not an address').map(e => `${e.name} (${e.kind})`).join(', ') || 'none'}. Next: references/safe-data.md, then --data.`);
if (otherServer.length) say(`this server may not run on Node (${otherServer.join(', ')}). The live block covers its env addresses and the browser, not the server's own connections. Read "Other languages" in references/safe-data.md.`);
if (host.length) say(`goes live with ${[...new Set(host)].join(', ')}: a push may put a preview online. Never push without a yes.`);
say(`branch: ${branch}, from ${main}. Nothing is pushed.`);
say(`build folder: ${dir}`);

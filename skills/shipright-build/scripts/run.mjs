#!/usr/bin/env node
// Run anything of the app with the live block on: requests to a live address are refused and counted.
// Usage: node <skill>/scripts/run.mjs <build folder> -- <command...>       the app's server, a walk, a re-check
//        node <skill>/scripts/run.mjs <build folder> --check start         install, build, lint and tests before any change
//        node <skill>/scripts/run.mjs <build folder> --check "<theme>"     build, lint and tests, compared with the start
//        node <skill>/scripts/run.mjs <build folder> --check end           the same, at the end
//        node <skill>/scripts/run.mjs <build folder> --live                what was refused so far
//        node <skill>/scripts/run.mjs <build folder> --solved "<what changed>"
// Commands run in the app's folder. Live addresses from its env files are replaced by one that leads nowhere;
// the addresses of --env-file (setup.mjs --data) are used instead. block-live.cjs refuses the rest and writes
// live.jsonl. ShipRight's own browser scripts go through here too, so the browser is covered.
// --solved: after a refused write, say what you changed so it cannot happen again. The try stays in the report,
// and a new one fails the gate again.
// Results in checks.json. Exit: the command's own; for --check 0 nothing worse, 1 something is worse, 2 usage.
import { readJson } from '../../shipright-improve/scripts/read-audit.mjs';
import { git, readBuild, envOf, safeEnv, scrub, liveLog, CHECKS } from './read-build.mjs';
import { writeFileSync, appendFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { constants } from 'node:os';

const LINE = /(✖|✗|✘|×|\bnot ok\b|\bFAIL(ED|URE)?\b|\berror\b)/i;
// How many problems a tool reports: its own count when it prints one, else its lines that say fail or error.
export function problemsIn(text) {
  const plain = text.replace(/\u001b\[[\d;]*m/g, '');
  const counts = [...plain.matchAll(/(?:^|[^\w.])(\d+)\s+(?:problems?|errors?|fail(?:ed|ing|ures?)?)\b/gim), ...plain.matchAll(/^#?\s*(?:fail(?:ed|ures?)?|errors?)[:\s]+(\d+)\s*$/gim)].map(m => Number(m[1]));
  const lines = plain.split('\n').map(l => l.trim()).filter(l => LINE.test(l) && !/\b0 (errors?|fail)/i.test(l));
  // Numbers out: a line number or a time that moved is not a new problem.
  return { count: counts.length ? Math.max(...counts) : lines.length, lines: [...new Set(lines.map(l => l.replace(/\d+(\.\d+)?/g, '#').slice(0, 160)))].slice(0, 100) };
}
// What is worse now than at the start, in words.
export function worse(start, now) {
  const out = [];
  for (const c of CHECKS) {
    const a = start?.[c], b = now?.[c];
    if (!a?.command && !b?.command) continue;
    if (a?.command && !b?.command) { if (c !== 'install') out.push(`${c}: not run`); continue; }
    if (b.ok) continue;
    if (!a?.command || a.ok) out.push(`${c}: fails now${a?.command ? ', and passed at the start' : ''}`);
    else if (b.problems > a.problems) out.push(`${c}: ${b.problems} problem(s), ${a.problems} at the start`);
    else { const fresh = (b.lines || []).filter(l => !(a.lines || []).includes(l) && !/\d*#\s*(problems?|errors?|fail|pass|tests?)\b|^\W*(npm|pnpm|yarn)\b/i.test(l)); if (fresh.length) out.push(`${c}: a new problem: ${fresh[0].slice(0, 100)}`); }
  }
  return out;
}
export function blockedEnv(build) {
  const { env, allowed } = safeEnv(build), block = join(dirname(fileURLToPath(import.meta.url)), 'block-live.cjs');
  return {
    ...process.env, NEXT_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1', ASTRO_TELEMETRY_DISABLED: '1', CHECKPOINT_DISABLE: '1', STORYBOOK_DISABLE_TELEMETRY: '1', ...env,
    SHIPRIGHT_BLOCK_LIVE: join(build.dir, 'live.jsonl'), SHIPRIGHT_ALLOW_HOSTS: allowed.join(','), SHIPRIGHT_LIVE_TOO: (build.info.live_too || []).join(','),
    NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --require ${JSON.stringify(block)}`.trim(),
  };
}
export const liveLine = log => `live addresses: ${log.writes} write(s) and ${log.reads} read(s) refused${log.solved.length ? `, ${log.open_writes.length} write(s) since the last fix` : ''}${log.tools ? `. ${log.tools} call(s) of trackers and update checks refused too` : ''}`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), cut = args.indexOf('--'), own = cut < 0 ? args : args.slice(0, cut), command = cut < 0 ? [] : args.slice(cut + 1);
  const usage = () => { console.error('usage: node <skill>/scripts/run.mjs <build folder> -- <command...> | --check start|"<theme>"|end | --live | --solved "<what changed>"'); process.exit(2); };
  const [folder, mode, what] = own;
  if (!folder || folder.startsWith('--') || (!command.length && !mode)) usage();
  const build = readBuild(folder, 'run'), { info, dir } = build, file = join(dir, 'checks.json'), checks = readJson(file, { runs: [], started: [] });
  const save = () => writeFileSync(file, JSON.stringify(checks, null, 2) + '\n');
  const secrets = envOf(info.app, info), now = new Date().toISOString(), branch = git(info.app, 'branch', '--show-current').out;
  if (mode === '--live') { console.log(`run: ${liveLine(liveLog(dir))}`); for (const r of liveLog(dir).open_writes.slice(0, 20)) console.log(`  ${r.from}: ${r.method} ${r.address}${r.path}`); process.exit(0); }
  if (mode === '--solved') { if (!what) usage(); appendFileSync(join(dir, 'live.jsonl'), JSON.stringify({ solved: what, at: now }) + '\n'); console.log('run: written down. The tries stay in the report, and a new one fails the gate again.'); process.exit(0); }
  if (branch !== info.branch) { console.error(`run: the app is on ${branch || 'no branch'}, and the build is on ${info.branch}. Switch first.`); process.exit(2); }
  if (command.length) {
    if (!info.data) { console.error('run: name the data source first (setup.mjs <build folder> --data ...). Until then every address counts as live.'); process.exit(2); }
    const before = liveLog(dir).rows.length;
    checks.started.push({ at: now, command: scrub(command.join(' '), secrets).slice(0, 200) }); save();
    const child = spawn(command[0], command.slice(1), { cwd: info.app, stdio: 'inherit', env: blockedEnv(build), shell: process.platform === 'win32' });
    for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => child.kill(s));
    child.on('error', e => { console.error(`run: ${e.message}`); process.exit(2); });
    child.on('exit', (code, signal) => { const log = liveLog(dir); if (log.rows.length > before) console.error(`run: ${liveLine(log)}. See live.jsonl.`); process.exit(code ?? 128 + (constants.signals[signal] || 0)); });
  } else {
    if (mode !== '--check' || !what) usage();
    const start = checks.runs.find(r => r.name === 'start');
    if (what === 'start' && git(info.app, 'rev-parse', 'HEAD').out !== info.base) { console.error('run: the branch has commits already, so this is not the start any more. What fails at the start is written down before any change.'); process.exit(2); }
    if (what !== 'start' && !start) { console.error('run: no start to compare with. Run --check start first, before any change.'); process.exit(2); }
    const result = { name: what, at: now, commit: git(info.app, 'rev-parse', 'HEAD').out };
    for (const c of CHECKS) {
      const line = info.commands[c];
      if (!line || (c === 'install' && what !== 'start' && git(info.app, 'diff', '--quiet', info.base, '--', 'package.json').ok)) { result[c] = { command: null }; continue; }
      // The install needs the package server. It still runs with the live addresses taken out of its env.
      const env = { ...blockedEnv(build), CI: '1', ...(c === 'install' ? { NODE_OPTIONS: process.env.NODE_OPTIONS || '' } : {}) };
      const t = Date.now(), r = spawnSync(line, { cwd: info.app, env, shell: true, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 20 * 60e3 }), said = problemsIn(scrub(`${r.stdout || ''}\n${r.stderr || ''}`, secrets));
      result[c] = { command: line, ok: r.status === 0, exit: r.status, seconds: Math.round((Date.now() - t) / 1000), problems: r.status === 0 ? 0 : Math.max(1, said.count), lines: r.status === 0 ? [] : said.lines };
      console.log(`run: ${c}: ${r.status === 0 ? 'passes' : `fails, ${result[c].problems} problem(s)`} (${line}, ${result[c].seconds}s)`);
      if (r.status) said.lines.slice(0, 8).forEach(l => console.log(`  ${l}`));
    }
    result.live_writes = liveLog(dir).open_writes.length;
    checks.runs = [...checks.runs.filter(r => r.name !== what), result]; save();
    const bad = what === 'start' ? [] : worse(start, result);
    bad.forEach(b => console.log(`run: worse than at the start: ${b}`));
    console.log(`run: ${liveLine(liveLog(dir))}`);
    console.log(what === 'start' ? 'run: the start is written down in checks.json. What fails here already is not the build\'s fault: tell the owner.' : bad.length ? 'run: fix this before the commit.' : 'run: nothing is worse than at the start.');
    process.exit(bad.length ? 1 : 0);
  }
}

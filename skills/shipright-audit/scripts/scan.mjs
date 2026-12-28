#!/usr/bin/env node
// Everything the scripts measure, in one command (new in 0.15).
// Usage: node <skill>/scripts/scan.mjs <index.html|url> --audit <audit> [--use] [--widths 1280,390] [--host-alias name] [--session file] [--profile dir]
// First crawl.mjs finds every screen. Then visual, consistency, surface, samples, components and explore run
// side by side, and after them behave, which reads what explore found. Last, leads.mjs writes leads.md and the contact
// sheets: the only output you have to read. A signed-in browser profile can be open once at a time, so
// with a profile they run one after another.
// --use        the owner said yes to using the app: explore, components and behave may flip a switch and put it
//              back, submit made-up text, and send one test message. The rules of each script stay as they are.
//              In a folder that was scanned before, only these 3 run again.
// A script that fails does not stop the others: it is named at the end and in leads.md.
// Exit 0 all ran, 1 one or more failed, 2 usage, 3 the app signed us out.
import { auditFolder, readSignIn } from './browser.mjs';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2);
const audit = auditFolder(args), valueFlags = ['--audit', '--widths', '--session', '--profile', '--host-alias', '--limits'];
const target = args.find((a, i) => !a.startsWith('--') && !valueFlags.includes(args[i - 1]));
if (!target || !audit) { console.error('usage: node <skill>/scripts/scan.mjs <index.html|url> --audit <audit folder> [--use] [--widths 1280,390]'); process.exit(2); }
mkdirSync(audit, { recursive: true });
const take = names => names.flatMap(n => { const i = args.indexOf(n); return i >= 0 ? [n, args[i + 1]] : []; });
const use = args.includes('--use') ? ['--use'] : [], sign = take(['--session', '--profile']), limits = take(['--limits']), widths = take(['--widths']);
const oneAtATime = args.includes('--profile') || !!(readSignIn(audit) || {}).profile;

const done = [];
const run = (name, extra = []) => new Promise(end => {
  const t = Date.now(), c = spawn(process.execPath, [join(here, `${name}.mjs`), ...(target && name !== 'leads' ? [target] : []), '--audit', audit, ...(name === 'leads' ? [] : sign), ...extra]);
  let out = '';
  c.stdout.on('data', d => { out += d; }); c.stderr.on('data', d => { out += d; });
  c.on('close', code => { const last = out.trim().split('\n').filter(Boolean).pop() || ''; done.push({ name, code, seconds: Math.round((Date.now() - t) / 1000), says: last.slice(0, 300) }); console.log(`${code === 0 ? '' : `FAILED (exit ${code}) `}${last.slice(0, 300)}`); end(code); });
});
const readScan = () => { try { return JSON.parse(readFileSync(join(audit, 'scan.json'), 'utf8')).scripts || []; } catch { return []; } };
const steps = [['visual', widths], ['consistency', []], ['surface', []], ['samples', widths]];
const save = () => writeFileSync(join(audit, 'scan.json'), JSON.stringify({ target, use: use.length > 0, scripts: done }, null, 2) + '\n');

// After the owner's yes: what the first scan only looked at does not change, so it is not done again.
const before = use.length ? readScan() : [], again = n => !before.some(s => s.name === n && s.code === 0);
done.push(...before.filter(s => s.code === 0 && !['components', 'explore', 'behave', 'leads'].includes(s.name)));
if (again('crawl')) {
  const first = await run('crawl', [...take(['--host-alias']), ...limits]);
  if (first === 3) process.exit(3);
  if (first !== 0) { save(); process.exit(1); }
}
// With --use, components and explore change choices and put them back: they wait for the ones that only look.
const clicking = [['components', ['--max', '40', ...use, ...limits, ...widths]], ['explore', [...use, ...limits, ...widths]]];
const looking = use.length ? steps.filter(([n]) => again(n)) : [...steps, ...clicking];
if (oneAtATime) for (const [n, x] of looking) await run(n, x); else await Promise.all(looking.map(([n, x]) => run(n, x)));
if (use.length) for (const [n, x] of clicking) await run(n, x);
await run('behave', [...use, ...limits, ...widths]);
save();
await run('leads');
process.exit(done.some(d => d.code === 3) ? 3 : done.some(d => d.code !== 0) ? 1 : 0);

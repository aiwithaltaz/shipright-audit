// Shared by the build scripts: the build folder, the app's git, its env files, the plan, the notes and the
// owner's yes. No browser. It never prints a value from an env file. Not a command.
import { readJson, readText, isFile, loose, slugOf, readMd } from '../../shipright-improve/scripts/read-audit.mjs';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const { BLOCKED, isLocal } = createRequire(import.meta.url)('./block-live.cjs');
export { isLocal };
export const CHECKS = ['install', 'build', 'lint', 'test'];
export const DATA = ['local', 'test', 'stand-in', 'none'];

export function readBuild(folder, name) {
  const dir = resolve(folder || '.'), info = readJson(join(dir, 'build.json'));
  if (!info) { console.error(`${name}: ${dir} holds no build.json. Run setup.mjs first, and pass the build folder it prints.`); process.exit(2); }
  return { dir, info, save: more => { Object.assign(info, more); writeFileSync(join(dir, 'build.json'), JSON.stringify(info, null, 2) + '\n'); } };
}

// Git in the app's folder. -z lists and quotepath off keep a name with a space or an accent whole.
export function git(app, ...args) {
  const r = spawnSync('git', ['-c', 'core.quotepath=off', ...args], { cwd: app, encoding: 'utf8', maxBuffer: 1 << 28 });
  return { ok: r.status === 0, out: (r.stdout || '').replace(/\n$/, ''), err: (r.stderr || r.error?.message || '').trim() };
}
export const listOf = out => out.split('\0').filter(Boolean);
// What stands unsaved in the app's folder. ShipRight's own notes do not count.
export function unsaved(app) {
  const parts = listOf(git(app, 'status', '--porcelain', '-z', '--untracked-files=all', '--', '.').out), files = [];
  for (let i = 0; i < parts.length; i++) { files.push(parts[i].slice(3)); if (/^[RC]/.test(parts[i])) i++; }
  return files.filter(f => !/(^|\/)docs\/shipright\//.test(f));
}

// The files that differ from the branch's start, committed or not, without ShipRight's own notes.
export const changedFiles = (app, base) => [...new Set([...listOf(git(app, 'diff', '--name-only', '--relative', '-z', base).out), ...listOf(git(app, 'ls-files', '-o', '--exclude-standard', '-z').out)])].filter(f => !/(^|\/)docs\/shipright\//.test(f)).sort();
// One stamp for the app as it stands: the same before and after a commit, another one after any change.
export function stampOf(app, base) {
  const h = createHash('sha1');
  for (const f of changedFiles(app, base)) { h.update(`${f}\0`); try { h.update(readFileSync(join(app, f))); } catch { h.update('gone'); } }
  return h.digest('hex');
}

// ---- What the app talks to ---------------------------------------------------------------------------
const DB = /^(?!https?$|wss?$|ftp$)/;
export function hostIn(value) {
  const m = String(value).match(/^[a-z][\w+.:-]*:\/\/(?:[^@/\s]*@)?(\[[^\]]+\]|[^:/?#\s,]+)(?::(\d+))?/i);
  return m ? { scheme: value.split('://')[0].toLowerCase(), host: m[1].toLowerCase(), port: m[2] || '' } : null;
}
// Every address in the app's env files: { file, name, host, port, value, live }. value never leaves the scripts.
export function envOf(app, info = {}, only = null) {
  const files = only ? [only] : readdirSync(app).filter(f => /^\.env($|\.)/.test(f) && isFile(join(app, f))).map(f => join(app, f));
  return files.flatMap(file => readText(file).split('\n').map(l => l.match(/^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/)).filter(Boolean).map(([, name, raw]) => {
    const value = /^(["'`])([\s\S]*)\1/.test(raw) ? raw.match(/^(["'`])([\s\S]*?)\1/)[2] : raw.replace(/\s+#.*$/, '');
    let at = hostIn(value);
    if (!at && /(HOST|DOMAIN|ENDPOINT|SERVER|URL|URI)$/i.test(name) && /^(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?(\/\S*)?$/i.test(value)) at = { scheme: '', host: value.split(/[:/]/)[0].toLowerCase(), port: (value.match(/:(\d+)/) || [])[1] || '' };
    if (!at && /(?:server|host|data source)\s*=\s*(?:tcp:)?([^;,\s]+)/i.test(value)) at = { scheme: 'db', host: RegExp.$1.toLowerCase(), port: '' };
    const example = /\.(example|sample|template|dist)$/.test(file);
    const live = !!at && (!isLocal(at.host) || (info.live_too || []).includes(`${at.host}:${at.port}`));
    return { file: file.split('/').pop(), name, value, ...(at || {}), address: !!at, live, example };
  }));
}
// What an owner may see of them: names, never a value.
export const envNames = env => [...new Set(env.filter(e => !e.example).map(e => e.name))].map(name => {
  const all = env.filter(e => e.name === name && !e.example);
  return { name, files: [...new Set(all.map(e => e.file))], kind: all.some(e => e.live) ? 'live' : all.some(e => e.address) ? 'local' : 'not an address' };
});
// A tool's own words may quote an address or a key from the env: its name goes in the notes instead.
export const scrub = (text, env) => env.filter(e => e.value.length > 7 && !(e.address && !e.live)).sort((a, b) => b.value.length - a.value.length).reduce((t, e) => t.split(e.value).join(`[${e.name}]`), String(text));
// The env a command runs with. A live address is replaced by one that leads nowhere and says its name; a
// value from the build's own env file wins, then a local value the project already has.
export function safeEnv(build) {
  const { info } = build, env = envOf(info.app, info), own = info.data?.env_file ? envOf(info.app, info, info.data.env_file) : [], out = {};
  for (const name of new Set(env.filter(e => e.live && !e.example).map(e => e.name))) {
    const all = env.filter(e => e.name === name), local = all.find(e => e.address && !e.live && !e.example && !/production/.test(e.file)), one = all.find(e => e.live);
    const host = `${name.toLowerCase().replace(/_/g, '-').slice(0, 60)}${BLOCKED}`;
    out[name] = local ? local.value : !one.scheme ? host : DB.test(one.scheme) ? `${one.scheme === 'db' ? 'postgres' : one.scheme}://blocked:blocked@${host}/blocked` : `${one.scheme}://${host}`;
  }
  // Another process env of this shell may hold a live address too. The names are the same ones.
  for (const e of own) out[e.name] = e.live && info.data.kind !== 'test' ? out[e.name] || `http://blocked${BLOCKED}` : e.value;
  const others = new Set(env.filter(e => e.live).map(e => e.host));
  const allowed = info.data?.kind === 'test' ? [...new Set(own.filter(e => e.live && !others.has(e.host)).map(e => e.host))] : [];
  return { env: out, allowed, refused: info.data?.kind === 'test' ? own.filter(e => e.live && others.has(e.host)).map(e => e.name) : [] };
}

// The log of refused tries. Rows before a "solved" line had their cause taken away; a later one counts again.
export function liveLog(dir) {
  const all = readText(join(dir, 'live.jsonl')).split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return { kind: 'data', write: true, method: '?', address: 'a line that cannot be read', path: '' }; } });
  const at = all.findLastIndex(r => r.solved), rows = all.filter(r => !r.solved), open = all.slice(at + 1);
  const data = rows.filter(r => r.kind !== 'tool');
  return { rows, open_writes: open.filter(r => r.write), writes: data.filter(r => r.write).length, reads: data.filter(r => !r.write).length, tools: rows.length - data.length, solved: all.filter(r => r.solved).map(r => r.solved) };
}

// ---- The plan and the notes ---------------------------------------------------------------------------
const ID = /\b[POM]\d{2,}\b/g;
const unmark = t => String(t || '').replace(/[*`]/g, '').trim();
export const same = (a, b) => loose(a) === loose(b) && !!loose(a);
const table = (md, re, map) => { const k = md.find(re); if (!k) return null; const t = md.table(md.sections[k]); return t.rows.filter(r => unmark(r.join('')) && !/^none\b/i.test(unmark(r[0]))).map(r => map((name, at = -1) => unmark(md.cell(t, r, name, at)), r)); };

// The themes improve ended with, each with the owner's choice.
export function themesOf(improve) {
  const md = readMd(readText(join(improve, 'pain-points.md'))), decided = readJson(join(improve, 'decisions.json'), {}).themes || [];
  return (table(md, /^themes/i, (c, r) => ({ name: unmark(r[0]), ids: [...new Set(r.join(' | ').match(ID) || [])], screens: c('screens').split(/,\s*/).map(s => s.replace(/\..*$/, '').trim()).filter(Boolean) })) || [])
    .map(t => ({ ...t, choice: loose(decided.find(d => same(d.theme, t.name))?.choice) }));
}
export function readPlan(dir) {
  const md = readMd(readText(join(dir, 'build-plan.md')));
  return {
    themes: table(md, /^themes/i, c => ({ n: c('#'), name: c('theme', 1), see: c('see'), screens: c('screens').split(/,\s*/).filter(Boolean), pains: c('pains').match(ID) || [], size: c('size') })),
    needs: table(md, /^needs your yes/i, (c, r) => ({ what: unmark(r[0]), theme: c('theme') })),
    no_mockup: table(md, /^no mockup yet/i, (c, r) => ({ screen: unmark(r[0]), theme: c('theme') })),
    waiting: table(md, /^waiting/i, (c, r) => ({ name: unmark(r[0]) })),
  };
}
export const themeSlug = slugOf;
// "Label: text" at the start of a line, bold or in a list.
const labelled = (text, label) => unmark((text.match(new RegExp(`^\\s*[-*]?\\s*\\**${label}\\**\\s*:\\**[ \\t]*(.*)$`, 'im')) || [])[1]);
export function readTheme(dir, name) {
  const text = readText(join(dir, 'themes', `${themeSlug(name)}.md`)), md = readMd(text);
  const kept = {};
  for (const [, screen, why] of text.matchAll(/^\s*[-*]?\s*\**No mockup needed\**\s*:\**\s*([^:]+):\s*(.+)$/gim)) kept[loose(screen)] = unmark(why);
  return {
    text, found: !!text.trim(), commit: labelled(text, 'Commit').match(/\b[0-9a-f]{7,40}\b/)?.[0] || '', no_mockup_needed: kept,
    screens: labelled(text, 'Screens').split(/,\s*/).filter(Boolean),
    pains: table(md, /^pains/i, (c, r) => ({ id: (r[0].match(ID) || [])[0], result: c('result', 1), seen: c('seen', 2) })) || [],
    moved: table(md, /^moved/i, (c, r) => ({ item: unmark(r[0]), now: c('now', 1) })) || [],
    rules: table(md, /^rules/i, (c, r) => ({ rule: unmark(r[0]), test: c('test', 1) })) || [],
    access: table(md, /^access/i, (c, r) => ({ table: unmark(r[0]), where: c('where', 3), row: r.map(unmark) })) || [],
    on_purpose: table(md, /^kept on purpose/i, (c, r) => ({ file: unmark(r[0]), why: c('why', 1) })) || [],
  };
}

// ---- The owner's yes ------------------------------------------------------------------------------------
// decisions.json: { decisions: [{ kind, about, answer, asked, owner_words, at }] }. A yes counts only with
// what was asked, the owner's own words and the time.
export const KINDS = ['plan', 'skip', 'theme', 'all', 'needs yes', 'mockup', 'test data', 'unsaved work', 'push', 'merge', 'deploy'];
export function decisionsOf(dir) {
  const all = readJson(join(dir, 'decisions.json'))?.decisions;
  return Array.isArray(all) ? all : null;
}
export const whole = d => !!(String(d.asked || '').trim() && String(d.owner_words || '').trim() && !Number.isNaN(Date.parse(d.at)));
export const yes = (decisions, kind, about) => (decisions || []).find(d => d.kind === kind && whole(d) && /^(yes|skip|ok|all)\b/i.test(String(d.answer || '')) && (about === undefined || same(d.about, about)));
export function addDecision(dir, d) {
  const file = join(dir, 'decisions.json'), all = readJson(file, { decisions: [] });
  all.decisions = [...(all.decisions || []), { ...d, at: new Date().toISOString() }];
  writeFileSync(file, JSON.stringify(all, null, 2) + '\n');
}

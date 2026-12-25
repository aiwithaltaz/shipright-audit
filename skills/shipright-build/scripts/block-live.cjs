// The live block: while ShipRight builds and tests, nothing in this process reaches an address that is not on
// this computer. Every try is refused, and written to a log. run.mjs loads it into the app's own server, its
// build and its tests, and into every ShipRight script it starts (node --require). Not a command.
// Env, set by run.mjs:
//   SHIPRIGHT_BLOCK_LIVE   the log file (live.jsonl in the build folder). Not set: this file does nothing
//   SHIPRIGHT_ALLOW_HOSTS  hosts of a test database the owner said yes to
//   SHIPRIGHT_LIVE_TOO     host:port pairs on this computer that lead to live data, like a tunnel
// What counts as a write: anything but GET, HEAD and OPTIONS, and any connection whose method cannot be seen
// (a database). When it cannot tell, it says write.
// shortcut: only Node and the browser are covered, wrap the whole command in an OS sandbox when apps with
// another server language need it. safe-data.md says what to do with those until then.
'use strict';
const fs = require('node:fs');
const log = process.env.SHIPRIGHT_BLOCK_LIVE;
const listOf = v => String(v || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
const allowed = new Set(listOf(process.env.SHIPRIGHT_ALLOW_HOSTS)), liveToo = new Set(listOf(process.env.SHIPRIGHT_LIVE_TOO));
const FONTS = ['fonts.googleapis.com', 'fonts.gstatic.com']; // read only: a page without its font cannot be compared
// Services that count visits or errors, and the tools' own update checks. Refused like the rest, and listed
// apart: they hold none of the app's data.
const TOOL = /(^|\.)(telemetry\.\w+\.\w+|registry\.npmjs\.org|registry\.yarnpkg\.com|google-analytics\.com|analytics\.google\.com|googletagmanager\.com|doubleclick\.net|segment\.(io|com)|posthog\.com|sentry\.io|plausible\.io|mixpanel\.com|amplitude\.com|hotjar\.(com|io)|clarity\.ms|vercel-insights\.com|bugsnag\.com|datadoghq\.(com|eu)|fullstory\.com|intercom\.io)$/;
const BLOCKED = '.shipright-blocked.invalid'; // run.mjs puts these in place of live addresses: the name of the setting, never its value
const clean = h => String(h || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/^::ffff:(?=127\.)/, '');
const isLocal = h => !h || /^(localhost|.+\.localhost|127(\.\d+){3}|::1?|0\.0\.0\.0)$/.test(h);
function refuses(host, port, read) {
  const h = clean(host);
  if (liveToo.has(`${h}:${port}`)) return true;
  return !(isLocal(h) || allowed.has(h) || (read && FONTS.includes(h)));
}
const isRead = method => /^(GET|HEAD|OPTIONS)$/i.test(method);
function record(from, method, host, port, path) {
  const h = clean(host), name = h.endsWith(BLOCKED) ? h.slice(0, -BLOCKED.length).replace(/-/g, '_').toUpperCase() : null;
  const kind = TOOL.test(h) ? 'tool' : 'data';
  const row = { at: new Date().toISOString(), from, method: String(method).toUpperCase(), address: name ? `the address in ${name}` : `${h}${isLocal(h) ? `:${port}` : ''}`,
    path: String(path || '').split(/[?#]/)[0].replace(/[\w-]{24,}/g, '*').slice(0, 80), kind, write: kind === 'data' && !isRead(method) };
  try { fs.appendFileSync(log, JSON.stringify(row) + '\n'); } catch {}
  return Object.assign(new Error(`ShipRight refused a live address: ${row.method} ${row.address}${row.path}. Building and testing use sample data only.`), { code: 'ECONNREFUSED' });
}
const portOf = u => u.port || (/^(https|wss):/.test(u.protocol) ? '443' : '80');

function guardNode() {
  const net = require('node:net'), http = require('node:http'), https = require('node:https');
  // fetch and http know the method, so they write the log. The connection below them is what is refused.
  const counted = new Map();
  const realFetch = globalThis.fetch;
  if (realFetch) globalThis.fetch = function fetch(input, init) {
    let u, method;
    try { u = new URL(typeof input === 'object' && input && 'url' in input ? input.url : String(input)); method = (init && init.method) || (input && input.method) || 'GET'; } catch { return realFetch.call(this, input, init); }
    if (!/^https?:$/.test(u.protocol) || !refuses(u.hostname, portOf(u), isRead(method))) return realFetch.call(this, input, init);
    return Promise.reject(Object.assign(new TypeError('fetch failed'), { cause: record('server', method, u.hostname, portOf(u), u.pathname) }));
  };
  for (const [lib, port] of [[http, 80], [https, 443]]) {
    const real = lib.request;
    lib.request = function request(...args) {
      try {
        const u = typeof args[0] === 'string' ? new URL(args[0]) : args[0] instanceof URL ? args[0] : null, o = (u ? args[1] : args[0]) || {};
        const opts = typeof o === 'object' ? o : {}, host = opts.hostname || String(opts.host || '').replace(/:\d+$/, '') || (u && u.hostname) || 'localhost', at = opts.port || (u && u.port) || port, method = opts.method || 'GET';
        if (!opts.socketPath && refuses(host, at, isRead(method))) { record('server', method, host, at, opts.path || (u && u.pathname)); counted.set(clean(host), (counted.get(clean(host)) || 0) + 1); }
      } catch {}
      return real.apply(this, args);
    };
    lib.get = function get(...args) { const r = lib.request(...args); r.end(); return r; };
  }
  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...args) {
    const o = Array.isArray(args[0]) ? args[0][0] : args[0];
    let host, port, path;
    if (o && typeof o === 'object') ({ host, port, path } = o); else if (typeof o === 'string' && !/^\d+$/.test(o)) path = o; else { port = o; host = typeof args[1] === 'string' ? args[1] : undefined; }
    // A font may be read. With only the connection to go by, the font hosts pass here.
    if ((path && !host && !port) || !refuses(host, port, true)) return connect.apply(this, args);
    const h = clean(host), known = counted.get(h) || 0;
    let why;
    if (known) { counted.set(h, known - 1); why = Object.assign(new Error('ShipRight refused a live address'), { code: 'ECONNREFUSED' }); } else why = record('server', 'connection', host, port, '');
    process.nextTick(() => this.destroy(why));
    return this;
  };
  require('node:module').syncBuiltinESMExports();
}

// Playwright: every browser it starts and every context those make. audit scripts call this through
// loadPlaywright() in browser.mjs.
async function guardContext(context) {
  const live = url => { try { const u = new URL(url); return /^(https?|wss?):$/.test(u.protocol) ? u : null; } catch { return null; } };
  await context.route('**/*', async route => {
    const r = route.request(), u = live(r.url());
    if (!u || !refuses(u.hostname, portOf(u), isRead(r.method()))) return route.fallback();
    record('browser', r.method(), u.hostname, portOf(u), u.pathname);
    return route.abort('connectionrefused').catch(() => {});
  });
  // A redirect does not pass the route above. The browser cannot find the host (see RULES), and it counts here.
  context.on('request', r => { const u = r.redirectedFrom() ? live(r.url()) : null; if (u && refuses(u.hostname, portOf(u), isRead(r.method()))) record('browser', r.method(), u.hostname, portOf(u), u.pathname); });
  if (context.routeWebSocket) await context.routeWebSocket(url => { const u = live(String(url)); return !!u && refuses(u.hostname, portOf(u), false); }, ws => { const u = live(ws.url()); record('browser', 'connection', u.hostname, portOf(u), u.pathname); ws.close(); });
  return context;
}
// No proxy: it would look the live address up by itself, past RULES.
const RULES = `--host-resolver-rules=${['MAP * ~NOTFOUND', ...['localhost', '*.localhost', '127.0.0.1', '[::1]', ...FONTS, ...allowed].map(h => `EXCLUDE ${h}`)].join(', ')}`;
function wrap(pw) {
  if (pw.shiprightGuarded) return pw;
  pw.shiprightGuarded = true;
  for (const type of [pw.chromium, pw.webkit, pw.firefox].filter(Boolean)) {
    const withRules = (o = {}) => (type === pw.chromium ? { ...o, args: [...(o.args || []), RULES, '--no-proxy-server'] } : o);
    const launch = type.launch.bind(type), persistent = type.launchPersistentContext.bind(type);
    type.launch = async o => {
      const browser = await launch(withRules(o)), make = browser.newContext.bind(browser);
      browser.newContext = async (c = {}) => guardContext(await make({ ...c, serviceWorkers: 'block' }));
      return browser;
    };
    type.launchPersistentContext = async (dir, o) => guardContext(await persistent(dir, { ...withRules(o), serviceWorkers: 'block' }));
  }
  return pw;
}

if (log && !globalThis[Symbol.for('shipright.live')]) { globalThis[Symbol.for('shipright.live')] = { wrap }; guardNode(); }
module.exports = { BLOCKED, isLocal: h => isLocal(clean(h)) };

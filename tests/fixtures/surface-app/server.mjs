import { createServer } from 'node:http';

const KEY = ['sk', 'live', ['T4nQ8zR2', 'vK7mW9xB', '3dLp6HcY'].join('')].join('_');
const COOKIE = 'session_id';
const SESSION = 'u41-9c2e7f3a5b1d8e6f4a0c';
const PATHS = ['/', '/help', '/app.js', '/app.js.map', '/api/me', '/api/orders', '/api/config', '/api/report', '/api/save'];

const page = (user, body) => `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Order desk</title><link rel="icon" href="data:,"></head>
<body data-user="${user ? 'ana' : ''}">
<nav><a href="/">Home</a> <a href="/help">Help</a></nav>
<main>${body}</main>
<p id="version"></p>
<script src="/app.js"></script>
</body>
</html>`;

const HOME = `<h1>Order desk</h1>
<p id="me">Loading your account</p>
<p id="orders"></p>
<p id="report"></p>
<form method="post" action="/api/save"><label>Note <input name="note"></label> <button type="submit">Save note</button></form>`;
const SIGNED_OUT = '<h1>Order desk</h1><p>You are signed out. Ask your team for an invite.</p>';
const HELP = '<h1>Help</h1><p>Orders show up here a minute after they are placed.</p>';

const source = (key, map) => `${key ? `const API_KEY = '${key}';\n` : ''}const signedIn = document.body.dataset.user !== '';
const show = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
async function load() {
  const config = await fetch('/api/config').then(r => r.json());
  show('version', 'Version ' + config.version);
  if (!signedIn) return;
  fetch('/api/me').then(r => r.json()).then(me => show('me', me.name + ', ' + me.email));
  fetch('/api/orders').then(r => (r.ok ? r.json() : [])).then(list => show('orders', list.length + ' open orders'));
  fetch('/api/report').then(r => (r.ok ? r.json() : Promise.reject())).then(rep => show('report', rep.total + ' sold this month')).catch(() => show('report', 'The report could not load.'));
}
load();${map ? '\n//# sourceMappingURL=app.js.map' : ''}
`;

const STACK = ["TypeError: Cannot read properties of undefined (reading 'total')",
  '    at buildReport (/srv/app/routes/report.js:12:3)',
  '    at Layer.handle (/srv/app/node_modules/router/lib/layer.js:95:5)',
  '    at Object.<anonymous> (/srv/app/server.js:41:9)'].join('\n');

export function startSurfaceApp({ clean = false } = {}) {
  const log = [];
  const json = (res, status, data) => { res.writeHead(status, { 'content-type': 'application/json', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };
  const html = (res, user, body) => {
    const headers = { 'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'strict-origin-when-cross-origin', 'cache-control': 'no-store' };
    if (clean) headers['content-security-policy'] = "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'";
    if (user) headers['set-cookie'] = `${COOKIE}=${SESSION}; Path=/; SameSite=Lax${clean ? '; HttpOnly' : ''}`;
    res.writeHead(200, headers); res.end(page(user, body));
  };
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    const user = (req.headers.cookie || '').split(';').map(c => c.trim()).includes(`${COOKIE}=${SESSION}`);
    log.push({ method: req.method, path, session: user });
    if (path === '/api/save') return req.method === 'POST' ? json(res, 200, { saved: true }) : json(res, 405, { error: 'Use POST' });
    if (req.method !== 'GET') return json(res, 405, { error: 'Use GET' });
    if (path === '/') return html(res, user, user ? HOME : SIGNED_OUT);
    if (path === '/help') return html(res, user, HELP);
    if (path === '/app.js') { res.writeHead(200, { 'content-type': 'text/javascript', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' }); return res.end(source(clean ? null : KEY, !clean)); }
    if (path === '/app.js.map' && !clean) return json(res, 200, { version: 3, file: 'app.js', sources: ['src/app.js'], sourcesContent: [source(KEY, false)], names: [], mappings: 'AAAA' });
    if (path === '/api/config') return json(res, 200, { version: '2.4.1', features: { exports: true, dark_mode: false }, locale: 'en' });
    if (path === '/api/me') return user || !clean ? json(res, 200, { id: 41, email: 'ana@example.test', name: 'Ana Lima', plan: 'team' }) : json(res, 401, { error: 'Sign in first' });
    if (path === '/api/orders') return user ? json(res, 200, [{ id: 7001, item: 'Desk lamp', total: 48 }, { id: 7002, item: 'Monitor arm', total: 129 }]) : json(res, 401, { error: 'Sign in first' });
    if (path === '/api/report') return !user ? json(res, 401, { error: 'Sign in first' }) : clean ? json(res, 200, { total: 1280 }) : json(res, 500, { error: 'Report failed', stack: STACK });
    res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found');
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok({ server, log, key: clean ? null : KEY, cookie: COOKIE, session: SESSION, paths: PATHS, url: `http://127.0.0.1:${server.address().port}/`, stop: () => server.close() })));
}

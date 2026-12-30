// An admin behind a sign-in, as many are built: it signs out with a plain link (and loads that link ahead),
// it scrolls inside a box, and its menu has a page called "Payments". Signing out ends the session for good.
import { createServer } from 'node:http';

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Desk</title><link rel="icon" href="data:,">
<style>*{box-sizing:border-box}body{margin:0;font:16px/1.5 sans-serif}.app{height:100vh;display:flex}nav{width:180px;padding:16px}nav a,nav button{display:block;min-height:44px}main{flex:1;height:100vh;overflow-y:auto;padding:24px}.row{height:90px;border-top:1px solid #888}@media(max-width:600px){.app{flex-direction:column}nav{width:auto;display:flex}main{height:auto;flex:1;min-height:0}}</style></head>
<body><div class="app"><nav role="tablist"><button role="tab" aria-selected="true" id="b">Bookings</button><button role="tab" aria-selected="false" id="p">Payments</button><a href="/desk/logout">Leave</a><a href="/desk/help">Help</a></nav>
<main><h1 id="h">Bookings</h1><div id="list"></div></main></div>
<script>
const show = (name, n) => { document.getElementById('h').textContent = name; document.getElementById('list').innerHTML = Array.from({ length: n }, (_, i) => '<div class="row">' + name + ' ' + (i + 1) + '</div>').join(''); document.getElementById('b').setAttribute('aria-selected', name === 'Bookings'); document.getElementById('p').setAttribute('aria-selected', name === 'Payments'); };
document.getElementById('b').onclick = () => show('Bookings', 20); document.getElementById('p').onclick = () => show('Payments', 14); show('Bookings', 20);
fetch('/desk/logout?ahead=1').catch(() => {});
</script></body></html>`;

export function startAdminApp() {
  let live = true; const outs = [];
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    if (path === '/desk/logout') { outs.push(req.url); live = false; res.writeHead(302, { location: '/login' }); return res.end(); }
    if (path === '/login' || !live || !/sid=ok/.test(req.headers.cookie || '')) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<!doctype html><title>Sign in</title><h1>Sign in</h1><input type="password" aria-label="Password">'); }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(path === '/desk/help' ? '<!doctype html><title>Help</title><h1>Help</h1><p>Call the desk.</p>' : PAGE);
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}/desk`, outs, signedIn: () => live, session: { cookies: [{ name: 'sid', value: 'ok', domain: '127.0.0.1', path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' }], origins: [] }, stop: () => { server.close(); server.closeAllConnections(); } })));
}

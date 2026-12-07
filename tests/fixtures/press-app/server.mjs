import { createServer } from 'node:http';

const page = (title, body) => `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><link rel="icon" href="data:,"></head>
<body>
<main>${body}</main>
<script>
document.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { navigator.sendBeacon('/click?name=' + encodeURIComponent(b.textContent.trim())); }));
</script>
</body>
</html>`;

const PAGES = {
  '/': page('Voice presets', `<h1>Voice presets</h1>
<form method="post" action="/submit"><label>Preset name <input name="name" value="Calm"></label> <button type="submit">Save</button> <button type="button">Preview</button></form>
<p><a href="/about">About</a></p>`),
  '/disabled': page('Voice presets', `<h1>Voice presets</h1>
<form method="post" action="/submit"><label>Preset name <input name="name" value="Calm"></label> <button type="submit" disabled>Save</button></form>`),
  '/sign-in': page('Sign in', `<h1>Sign in</h1>
<form data-form="login" method="post" action="/submit"><label>Account <select name="account"><option value="a">Demo reader</option></select></label> <button type="submit">Sign in</button></form>`),
  '/about': page('About', '<h1>About</h1><p>Presets keep your voice settings.</p><p><a href="/">Back</a></p>'),
};

export function startPressApp() {
  const stats = { clicks: [], submits: 0, requests: [] };
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    stats.requests.push(`${req.method} ${url.pathname}`);
    if (url.pathname === '/click') { stats.clicks.push(url.searchParams.get('name') || ''); res.writeHead(204); return res.end(); }
    if (url.pathname === '/submit') { stats.submits++; res.writeHead(200, { 'content-type': 'text/html' }); return res.end(page('Saved', '<h1>Saved</h1>')); }
    const body = PAGES[url.pathname];
    if (!body) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(body);
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok({ port: server.address().port, stats, stop: () => server.close() })));
}

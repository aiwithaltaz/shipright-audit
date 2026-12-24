// The small app that tests/v13.mjs builds on: 2 screens, and its data in an API somewhere else.
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';

const env = existsSync('.env') ? Object.fromEntries(readFileSync('.env', 'utf8').split('\n').filter(l => l.includes('=')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) : {};
const api = process.env.CHATS_API_URL || env.CHATS_API_URL;
const pages = { '/': 'home', '/library': 'library' };

createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  if (pages[path]) return res.writeHead(200, { 'content-type': 'text/html' }).end(readFileSync(`pages/${pages[path]}.html`));
  if (path !== '/api/chats') return res.writeHead(404).end();
  try {
    const r = await fetch(`${api}/chats`, { method: req.method });
    res.writeHead(r.status, { 'content-type': 'application/json' }).end(await r.text());
  } catch { res.writeHead(502, { 'content-type': 'application/json' }).end('[]'); }
}).listen(Number(process.env.PORT || 0), '127.0.0.1', function () { console.log(`ready http://127.0.0.1:${this.address().port}`); });

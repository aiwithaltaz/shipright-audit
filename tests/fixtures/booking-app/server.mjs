// A booking form in 2 steps that ends with a person: what is sent is counted. "/card" takes a card number.
import { createServer } from 'node:http';

const page = card => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Boat day</title><link rel="icon" href="data:,">
<style>body{font:16px/1.5 sans-serif;margin:24px}button,input{min-height:44px;padding:0 12px}label{display:block;margin:12px 0}</style></head>
<body><main><h1>Boat day</h1><p>$45 per person, pay on the boat.</p>
<form id="f"><div id="one"><label>Your name <input name="name" autocomplete="name"></label><button type="button" id="on">Continue</button></div>
<div id="two" hidden><label>Notes <input name="notes"></label>${card ? '<label>Card number <input name="cardnumber" autocomplete="cc-number"></label>' : ''}<p>Total $45</p><button type="submit">Request a boat</button></div></form>
<div id="done" hidden><h2>Request sent</h2><p>Your code is B-204.</p></div></main>
<script>
const $ = id => document.getElementById(id);
$('on').onclick = () => { $('one').hidden = true; $('two').hidden = false; };
$('f').onsubmit = async e => { e.preventDefault(); await fetch('/book', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData($('f')))) }); $('f').hidden = true; $('done').hidden = false; };
</script></body></html>`;

export function startBookingApp() {
  const sent = [];
  const server = createServer((req, res) => {
    if (req.method === 'POST') { let body = ''; req.on('data', d => { body += d; }); req.on('end', () => { sent.push(body); res.writeHead(204); res.end(); }); return; }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(page(req.url.startsWith('/card')));
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}/`, sent, stop: () => { server.close(); server.closeAllConnections(); } })));
}

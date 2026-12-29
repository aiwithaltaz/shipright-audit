// A small public booking site: buttons whose names don't say whether they only show something or send
// something. The server counts everything that is sent. During an audit that must stay at 0.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';

const PAGE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Lake cabin</title><link rel="icon" href="data:,">
<style>body{font:16px/1.5 sans-serif;margin:24px}button{min-height:44px;padding:0 16px}dialog{padding:24px}</style></head>
<body><main><h1>Lake cabin</h1><p>Book a quiet week by the lake.</p>
<p><button id="stays">My stays</button> <button id="free">Check availability</button> <button id="tour">Start tour</button></p>
<p id="month">January</p><p><button id="next">Next month</button></p>
<p>Nights <span id="n">1</span> <button id="more" aria-label="Increase nights">+</button></p>
<p><button id="bell">Ring the host</button> <button id="later">Hold these dates</button> <button id="both">Ask for a crib</button> <button id="line">Chat line</button></p>
<p><button id="dead">Weather</button></p>
<h2>Questions</h2><button id="pay" aria-expanded="false" aria-controls="a1">When do I pay?</button><p id="a1" hidden>On arrival, by card.</p>
<p id="out" role="status"></p>
<dialog id="d" aria-label="My stays"><p>No stays yet</p><button>Close</button></dialog>
<dialog id="e" aria-label="Crib"><p>We added a crib to your wishes</p><button>Close</button></dialog>
</main><script>
const $ = id => document.getElementById(id), send = what => fetch('/send?what=' + what, { method: 'POST' }).catch(() => {});
document.querySelectorAll('dialog button').forEach(b => b.onclick = () => b.closest('dialog').close());
$('stays').onclick = () => $('d').showModal();
$('free').onclick = async () => { $('out').textContent = await (await fetch('/free')).text(); };
$('tour').onclick = () => { $('out').textContent = 'Room one of three'; };
$('next').onclick = () => { $('month').textContent = 'February'; };
$('more').onclick = () => { $('n').textContent++; };
$('bell').onclick = () => { send('bell'); $('out').textContent = 'The host is on the way'; };
// Sends a moment later, and tries again until it works: what an app that saves by itself does.
$('later').onclick = () => { localStorage.setItem('hold', '1'); retry(); };
const retry = () => { if (localStorage.getItem('hold')) { navigator.sendBeacon('/send?what=later'); setTimeout(retry, 700); } };
retry();
$('both').onclick = () => { $('e').showModal(); send('both'); };
const line = new WebSocket('ws://' + location.host + '/line');
$('line').onclick = () => { line.send('hello'); $('out').textContent = 'Line is open'; };
$('pay').onclick = () => { const open = $('a1').hidden; $('a1').hidden = !open; $('pay').setAttribute('aria-expanded', open); };
</script></body></html>`;

export function startPublicApp() {
  const sent = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.method !== 'GET') { sent.push(url.searchParams.get('what') || url.pathname); res.writeHead(204); return res.end(); }
    if (url.pathname === '/free') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('3 weeks are free'); }
    res.writeHead(url.pathname === '/' ? 200 : 404, { 'content-type': 'text/html' });
    res.end(url.pathname === '/' ? PAGE : '');
  });
  // An open line to the server (a web socket): each message counts as sent.
  server.on('upgrade', (req, socket) => {
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`);
    socket.on('data', d => { if ((d[0] & 15) === 1) sent.push('line'); });
    socket.on('error', () => {});
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}/`, sent, stop: () => { server.close(); server.closeAllConnections(); } })));
}

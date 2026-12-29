#!/usr/bin/env node
// Audit 0.14.1: the sign-in window stays open while the app is still loading. tests/run.mjs runs this through
// run141(ok, { hasPw }). Run it alone: node tests/v14-1.mjs
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// An app that says "Loading" first, then shows its form. ?auto signs in like a person, 2 seconds later.
const PAGE = `<body><p>Loading lessons…</p><script>
const q = new URLSearchParams(location.search), app = () => { document.cookie = 'surf_in=1; path=/'; document.body.innerHTML = '<h1>Today</h1><p>3 lessons, next one at 9:00</p>'; };
const pass = () => { document.body.innerHTML = '<h1>Welcome back</h1><input type=password><button>Go</button>'; if (q.has('auto')) setTimeout(() => { document.body.innerHTML = '<p>Loading lessons…</p>'; setTimeout(app, 2500); }, 2000); };
setTimeout(() => { if (q.has('in')) return app(); if (q.has('code')) { document.body.innerHTML = '<h1>Enter your code</h1><p>We sent it to your email.</p><input name=code inputmode=numeric><button>Sign in</button>'; if (q.has('auto')) setTimeout(app, 5000); return; } if (!q.has('email')) return pass(); document.body.innerHTML = '<h1>Welcome</h1><input type=email name=email><button>Continue</button>'; }, 4000);
</script>`;

export async function run141(ok, { hasPw = true } = {}) {
  if (!hasPw) return;
  const server = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(PAGE); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const login = (query, timeout) => new Promise(done => {
    const dir = mkdtempSync(join(tmpdir(), 'login141-')), out = join(dir, 's.json');
    const p = spawn(process.execPath, [join(root, 'skills/shipright-audit/scripts/login.mjs'), `http://127.0.0.1:${server.address().port}/${query}`, '--headless', '--timeout', String(timeout), '--out', out, '--profile', join(dir, 'p')]);
    p.on('close', code => done({ code, saved: existsSync(out) && JSON.parse(readFileSync(out, 'utf8')).cookies.some(c => c.name === 'surf_in'), file: existsSync(out) }));
  });
  const [nobody, email, person, already, code, coded] = await Promise.all([login('', 14), login('?email', 14), login('?auto', 40), login('?in', 40), login('?code', 18), login('?code&auto', 40)]);
  server.close();
  const say = r => `exit ${r.code}, ${r.file ? 'saved' : 'nothing saved'}`;
  ok('login: a page that is still loading does not count as signed in, so the window waits for the form', nobody.code === 1 && !nobody.file, say(nobody));
  ok('login: a first step that asks only for an email is a sign-in form', email.code === 1 && !email.file, say(email));
  ok('login: a page that asks for a code from an email is a sign-in form', code.code === 1 && !code.file, say(code));
  ok('login: it saves once the code was typed and the app is there', coded.code === 0 && coded.saved, say(coded));
  ok('login: it saves after the owner signed in and the app has loaded', person.code === 0 && person.saved, say(person));
  ok('login: a profile that is signed in already is still seen, with no form at all', already.code === 0 && already.saved, say(already));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let failed = 0, n = 0;
  await run141((name, pass, info) => { n++; if (!pass) failed++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : `  (${info})`}`); });
  console.log(`${n - failed} of ${n} checks pass`);
  process.exit(failed ? 1 : 0);
}

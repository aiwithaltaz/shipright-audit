import { readFileSync, readdirSync } from 'node:fs';
const bad = readdirSync('pages').filter(f => /\bTODO\b/.test(readFileSync(`pages/${f}`, 'utf8')));
bad.forEach(f => console.log(`pages/${f}: error: a TODO is left`));
process.exit(bad.length ? 1 : 0);

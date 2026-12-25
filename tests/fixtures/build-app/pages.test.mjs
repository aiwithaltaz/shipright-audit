import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
test('every page has one heading', () => { for (const p of ['home', 'library']) assert.equal(readFileSync(`pages/${p}.html`, 'utf8').split('<h1').length, 2); });

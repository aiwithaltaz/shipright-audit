#!/usr/bin/env node
// Deal a random starting look for the wild card direction: type, color, surface, images, light.
// Usage: node <skill>/scripts/deal-look.mjs [--seed <number>]
// The first look that comes to mind is the one everybody has. A dealt card starts somewhere else. One part
// of it may be swapped when it fights the app: write which one, and why, in directions.md.
// It prints the card and its seed. --seed deals the same card again. Exit 0 dealt, 2 usage.
import { randomInt } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const CARDS = {
  Type: [
    'a wide, heavy sans for headings, a plain sans for the rest',
    'a narrow, tall sans in capitals for headings, set tight',
    'a soft serif for headings, a clear sans for reading',
    'a high-contrast serif, very large, with small quiet labels',
    'one fixed-width face for numbers and labels, a sans for text',
    'a slab serif, sturdy, for headings and numbers',
    'a rounded sans, friendly, in two weights only',
    'one sans in one size, and weight does all the work',
    'a face like hand lettering for one line per screen, a plain sans elsewhere',
    'a serif for everything, set like a good book',
    'numbers three times the size of any word',
    'a face like a painted sign for the page title only',
  ],
  Color: [
    'one strong color floods the header, the rest is off-white',
    'three flat poster colors, each with one meaning',
    'paper, ink, and one red pencil',
    'deep green, brass and cream',
    'warm greys, and one color per person, place or thing',
    'clay, sand and a cold blue for actions',
    'black and white, and color only in the pictures',
    'two colors printed over each other, like a cheap leaflet',
    'pale mint, dark brown text, tomato for actions',
    'dark ink blue with chalk white and one yellow',
    'one color in five steps, from pale to nearly black',
    'butter yellow ground, dark text, no other color but the status ones',
  ],
  Surface: [
    'flat, parted by thick rules',
    'thin ruled lines, like a ledger',
    'paper cards with one cut corner',
    'big blocks of color with no gaps between them',
    'labels and tabs, like a filing drawer',
    'one sheet on a colored table',
    'tiles, like a wall in a station',
    'fabric or paper grain, very faint, on the ground only',
    'a ticket edge between the summary and the detail',
    'no boxes at all, only space and alignment',
  ],
  Images: [
    'one small drawing per thing, all by the same hand',
    'cut paper shapes',
    'ink line drawings with one flat color',
    'still-life photos of one object, from above',
    'block prints in two colors',
    'maps and plans, drawn simply',
    'patterns made from the shapes of the app\'s world',
    'close-up textures of its materials',
    'stamps and seals that mark a state',
    'no pictures: large numbers and letters do their job',
  ],
  Light: [
    'early morning, long soft shadows',
    'noon, hard and clear, no shadows',
    'a desk lamp in a dark room',
    'an overcast day, even and calm',
    'late sun, warm from one side',
    'shop window light, bright in the middle',
    'candle light on dark ground',
    'the white light of a workshop',
  ],
};

export function deal(seed) {
  let a = seed >>> 0; // mulberry32: small, and the same everywhere
  const next = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return Object.fromEntries(Object.entries(CARDS).map(([part, all]) => [part, all[Math.floor(next() * all.length)]]));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.length && !(args.length === 2 && args[0] === '--seed' && /^\d{1,10}$/.test(args[1]) && Number(args[1]) < 2 ** 32)) { console.error('usage: node <skill>/scripts/deal-look.mjs [--seed <number>]'); process.exit(2); }
  const seed = args.length ? Number(args[1]) : randomInt(2 ** 32);
  console.log(`Dealt look, seed ${seed}\n`);
  for (const [part, what] of Object.entries(deal(seed))) console.log(`${`${part}:`.padEnd(9)}${what}`);
  console.log('\nOne part may be swapped when it fights the app. Write the seed, and which part you swapped and why, in directions.md.');
}

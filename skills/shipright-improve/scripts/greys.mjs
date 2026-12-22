// Read the colors in a grey box layout's own HTML (its styles, style attributes, drawing attributes and the
// styles its scripts set) and name each one that is not a grey, black or white. Used by check-improve.mjs.
// Not a command.

// Two channels of a grey may differ by this much out of 255: #f6f6f7 is a grey to the eye.
const TINT = 8;
// Every CSS color name that is a color. The greys, black and white are not in it, and neither are snow and
// ghostwhite, which are white with a tint nobody sees.
const NAMES = new Set(`aliceblue antiquewhite aqua aquamarine azure beige bisque blanchedalmond blue blueviolet brown burlywood
cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgreen darkkhaki
darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey
darkturquoise darkviolet deeppink deepskyblue dodgerblue firebrick floralwhite forestgreen fuchsia gold goldenrod green
greenyellow honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral
lightcyan lightgoldenrodyellow lightgreen lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey
lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple
mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin
navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip
peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell
sienna skyblue slateblue slategray slategrey springgreen steelblue tan teal thistle tomato turquoise violet wheat yellow
yellowgreen linktext visitedtext activetext highlight selecteditem accentcolor mark`.split(/\s+/));
// What these properties hold is a name of something else: a font, an animation, a grid area.
const NO_COLOR = /^(font(-family)?|animation(-name)?|transition(-property)?|will-change|grid(-.*)?|content|counter-.*|container(-name)?|view-transition-name|list-style-type|quotes)$/;

const near = (...c) => Math.max(...c) - Math.min(...c) <= TINT;
function hexIsGrey(hex) {
  const h = hex.slice(1), short = h.length < 5, at = i => parseInt(short ? h[i] + h[i] : h.slice(i * 2, i * 2 + 2), 16);
  return near(at(0), at(1), at(2));
}
// The numbers of a color function: "50%" becomes 0.5 of `full`, "none" is 0.
const part = (t, full = 1) => (/^none$/i.test(t) ? 0 : /%$/.test(t) ? (parseFloat(t) / 100) * full : /^[-+]?[\d.]+(e[-+]?\d+)?(deg|rad|turn|grad)?$/i.test(t) ? parseFloat(t) : NaN);
// true: a grey. false: a color. null: it cannot be read.
function functionIsGrey(name, inside) {
  const p = inside.split('/')[0].trim().split(/[\s,]+/).filter(Boolean);
  if (/^from$/i.test(p[0] || '')) return null;
  if (name === 'color') p.shift(); // the color space
  const answer = (test, ...n) => (n.some(Number.isNaN) || p.length < 3 ? null : test(...n));
  if (/^rgba?$/.test(name)) return answer(near, part(p[0], 255), part(p[1], 255), part(p[2], 255));
  if (name === 'color') return answer((a, b, c) => near(a * 255, b * 255, c * 255), part(p[0]), part(p[1]), part(p[2]));
  // A saturation may be written without its %, and then it still counts to 100.
  if (/^hsla?$/.test(name)) return answer((s, l) => (1 - Math.abs(2 * l - 1)) * s * 255 <= TINT, parseFloat(p[1]) / 100, Math.min(1, parseFloat(p[2]) / 100));
  if (name === 'hwb') return answer((w, b) => (1 - w - b) * 255 <= TINT, parseFloat(p[1]) / 100, parseFloat(p[2]) / 100);
  if (name === 'lab') return answer((a, b) => Math.hypot(a, b) <= 3, part(p[1], 125), part(p[2], 125));
  if (name === 'lch') return answer(c => c <= 3, part(p[1], 150));
  if (name === 'oklab') return answer((a, b) => Math.hypot(a, b) <= 0.01, part(p[1], 0.4), part(p[2], 0.4));
  if (name === 'oklch') return answer(c => c <= 0.01, part(p[1], 0.4));
  return null;
}

// Every color in one layout that is not a grey, black or white, as it stands in the file.
export function colorsIn(html) {
  const text = String(html).replace(/<!--[\s\S]*?-->/g, '');
  const scripts = [...text.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).join('\n');
  const tags = text.replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, '');
  const css = [
    ...[...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]),
    ...[...tags.matchAll(/\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map(m => `x{${m[1] ?? m[2]}}`),
    ...[...tags.matchAll(/\s(fill|stroke|stop-color|flood-color|color|bgcolor)\s*=\s*["']?([^"'>]+)/gi)].map(m => `x{${m[1]}:${m[2]}}`),
    ...[...scripts.matchAll(/\.style\.(\w+)\s*=\s*(["'`])(.*?)\2/g)].map(m => `x{${m[1]}:${m[3]}}`),
    ...[...scripts.matchAll(/\.setProperty\(\s*(["'`])([\w-]+)\1\s*,\s*(["'`])(.*?)\3/g)].map(m => `x{${m[2]}:${m[4]}}`),
  ].join('\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)/gi, 'none').replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');

  // "name: value" that ends in ; or }. "a:hover {" ends in { and is a selector.
  const rules = [...css.matchAll(/([\w-]+)\s*:\s*([^;{}]+)(?=[;}])/g)].map(m => ({ name: m[1].toLowerCase(), value: m[2].trim() }));
  const vars = new Map();
  for (const r of rules) if (r.name.startsWith('--')) vars.set(r.name, [...(vars.get(r.name) || []), r.value]);
  // hsl(var(--accent)) with --accent: 221 83% 53% is a color too: read it with every value the file gives it.
  const filled = (value, depth = 0) => {
    const m = depth > 6 ? null : value.match(/var\(\s*(--[\w-]+)\s*(?:,([^()]*))?\)/i);
    if (!m) return [value];
    return (vars.get(m[1].toLowerCase()) || [m[2] ?? '?']).flatMap(v => filled(value.replace(m[0], v), depth + 1)).slice(0, 50);
  };

  const found = new Set();
  for (const { name, value } of rules) {
    if (NO_COLOR.test(name)) continue;
    for (const [hex] of value.matchAll(/#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi)) if (!hexIsGrey(hex)) found.add(hex);
    for (const [word] of value.matchAll(/(?<![\w#-])[a-z]+(?![\w(-])/gi)) if (NAMES.has(word.toLowerCase())) found.add(word);
    for (const [whole, fn, inside] of value.matchAll(/(?<![\w-])(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/gi)) {
      if (filled(inside).some(v => functionIsGrey(fn.toLowerCase(), v) !== true)) found.add(whole.replace(/\s+/g, ' '));
    }
  }
  return [...found];
}

// Style and script files a layout loads: nobody can read their colors, and a layout stands on its own.
export const filesLoaded = html => {
  const text = String(html).replace(/<!--[\s\S]*?-->/g, '');
  return [...text.matchAll(/<link\b[^>]*>/gi)].filter(m => /stylesheet/i.test(m[0])).length + (text.match(/@import\b/gi) || []).length + (text.match(/<script\b[^>]*\bsrc\s*=/gi) || []).length;
};

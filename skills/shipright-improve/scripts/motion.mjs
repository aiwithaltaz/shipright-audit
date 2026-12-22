// Read the motion in a mockup's own HTML (its styles, style attributes and scripts) and compare every curve
// and duration with the tokens of the motion system. Used by check-improve.mjs. Not a command.

const number = n => String(Number(n));
const curveKey = c => { const m = String(c).match(/^cubic-bezier\(([^)]*)\)$/i); return m ? `cubic-bezier(${m[1].split(',').map(x => number(x.trim())).join(',')})` : String(c).toLowerCase(); };
const msOf = t => { const m = String(t).match(/^(-?[\d.]+)(ms|s)$/i); return m ? Math.round(Number(m[1]) * (/^s$/i.test(m[2]) ? 1000 : 1) * 100) / 100 : null; };

// The tokens of a "| Token | Value | For |" table: curves, durations, the stagger and the loop.
export function motionTokens(md) {
  const curves = new Set(), durations = new Set();
  let loop = null, stagger = null;
  for (const line of String(md).split('\n')) {
    const cells = line.trim().startsWith('|') ? line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.replace(/`/g, '').trim()) : [];
    if (cells.length < 2 || !cells[0].startsWith('--')) continue;
    const ms = msOf(cells[1]);
    if (/^(cubic-bezier\(|linear$|ease(-in|-out|-in-out)?$|steps\()/i.test(cells[1])) curves.add(curveKey(cells[1]));
    else if (ms !== null && /loop/i.test(cells[0])) loop = ms;
    else if (ms !== null && /stagger|delay/i.test(cells[0])) stagger = ms;
    else if (ms !== null) durations.add(ms);
  }
  return { curves, durations, loop, stagger };
}

// Split at the top level only: commas and spaces inside brackets stay.
function split(text, at) {
  const out = [];
  let depth = 0, part = '';
  for (const c of text) {
    if (c === '(') depth++; else if (c === ')') depth--;
    if (depth === 0 && at.test(c)) { out.push(part); part = ''; } else part += c;
  }
  return [...out, part].map(s => s.trim()).filter(Boolean);
}

// Every rule with its own declarations, nested rules and @media included. Text in quotes or brackets (a data:
// image) never opens or closes a rule. reduced: it stands inside a prefers-reduced-motion block.
function rulesOf(css) {
  const out = [], stack = [{ name: '', css: '', reduced: false }];
  let part = '', depth = 0, quote = null;
  for (let i = 0; i < css.length; i++) {
    const c = css[i], top = stack[stack.length - 1];
    if (quote) { part += c; if (c === '\\') part += css[++i] ?? ''; else if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; part += c; continue; }
    if (c === '(') depth++; else if (c === ')') depth = Math.max(0, depth - 1);
    if (depth || !'{};'.includes(c)) { part += c; continue; }
    if (c === ';') top.css += `${part};`;
    else if (c === '{') { const name = part.trim().replace(/\s+/g, ' '); stack.push({ name, css: '', reduced: top.reduced || /prefers-reduced-motion\s*:\s*reduce/i.test(name) }); }
    else { top.css += part; if (stack.length > 1) out.push(stack.pop()); }
    part = '';
  }
  return [...out, ...stack];
}

const KEYWORDS = /^(linear|ease|ease-in|ease-out|ease-in-out|step-start|step-end)$/i;
const isCurve = w => KEYWORDS.test(w) || /^(cubic-bezier|steps|linear)\(/i.test(w);
const isTime = w => msOf(w) !== null || /^(calc|min|max|clamp)\(/i.test(w);

// Every problem in one mockup, in plain words. tokens: motionTokens() of the system it must follow.
export function checkMotion(html, tokens) {
  const text = String(html).replace(/<!--[\s\S]*?-->/g, '');
  const styles = [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const scripts = [...text.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).join('\n');
  const attrs = [...text.replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').matchAll(/\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map(m => m[1] ?? m[2]);
  const rules = rulesOf(styles);
  // Each token with every value the file gives it. What a reduced-motion block sets it to does not count: a
  // token that is 0 there would hide a wrong one.
  const vars = new Map();
  for (const r of rules) if (!r.reduced) for (const d of split(r.css, /;/)) { const m = d.match(/^(--[\w-]+)\s*:\s*([\s\S]+)$/); if (m) vars.set(m[1], [...(vars.get(m[1]) || []), m[2].trim()]); }
  const most = Math.max(1, ...[...vars.values()].map(v => v.length));
  let turn = 0;
  const problems = new Set();
  let moves = false;

  const resolve = (value, depth = 0) => {
    let out = '', i = 0;
    while (i < value.length) {
      const at = value.indexOf('var(', i);
      if (at < 0 || depth > 8) { out += value.slice(i); break; }
      let end = at + 4, open = 1;
      while (end < value.length && open) { if (value[end] === '(') open++; else if (value[end] === ')') open--; end++; }
      const [name, ...rest] = split(value.slice(at + 4, end - 1), /,/);
      const all = vars.get(name), found = all ? all[Math.min(turn, all.length - 1)] : rest.length ? rest.join(', ') : null;
      out += value.slice(i, at) + (found === null ? `?${name}` : resolve(found, depth + 1));
      i = end;
    }
    return out;
  };
  const list = [...tokens.durations].sort((a, b) => a - b).map(d => `${d}ms`).join(', ');
  const duration = (word, endless, where) => {
    const ms = msOf(word);
    if (word.startsWith('?')) problems.add(`${where}: ${word.slice(1)} is not defined in the file`);
    else if (ms === null) problems.add(`${where}: the duration "${word}" is worked out in place. Use a token (${list})`);
    else if (Math.abs(ms) <= 1) return; // off
    else if (ms === tokens.loop) { if (!endless) problems.add(`${where}: ${ms}ms is for endless loops only. Use ${list}`); }
    else if (ms > 700) problems.add(`${where}: ${ms}ms is over 700ms, so the user waits for it. Use ${list}`);
    else if (!tokens.durations.has(ms)) problems.add(`${where}: ${ms}ms is not a duration of the motion system. Use ${list}`);
  };
  const curve = (word, endless, where) => {
    if (word.startsWith('?')) problems.add(`${where}: ${word.slice(1)} is not defined in the file`);
    else if (tokens.curves.has(curveKey(word))) return;
    else if (/^linear$/i.test(word) && endless) return;
    else problems.add(`${where}: the curve "${word}" is not in the motion system. Use ${[...tokens.curves].join(' or ')}${/^linear$/i.test(word) ? '. Linear is for endless loops' : ''}`);
  };
  const delay = (word, where) => {
    const ms = msOf(word);
    if (ms !== null && ms > 700) problems.add(`${where}: a delay of ${ms}ms keeps the user waiting`);
  };

  // One block of declarations: a rule, a style attribute, or one value set from a script.
  const block = (css, name) => {
    const all = split(css, /;/).map(d => { const at = d.indexOf(':'); return at < 0 ? null : [d.slice(0, at).trim().toLowerCase(), resolve(d.slice(at + 1).replace(/!important/i, '').trim())]; }).filter(Boolean);
    const has = p => all.some(([k]) => k === p);
    const endlessBlock = all.some(([k, v]) => /^(-webkit-)?animation(-iteration-count)?$/.test(k) && /\binfinite\b/i.test(v));
    for (const [prop, value] of all) {
      const kind = prop.replace(/^-webkit-/, ''), where = `${name} ${kind}`;
      if (/^(none|initial|inherit|unset|revert)$/i.test(value)) continue;
      if (kind === 'transition' || kind === 'animation') for (const one of split(value, /,/)) {
        const words = split(one, /\s/), endless = /\binfinite\b/i.test(one) || (kind === 'animation' && endlessBlock && split(value, /,/).length === 1);
        if (words.length === 1 && /^(none|all|auto)$/i.test(words[0])) continue;
        const unknown = words.filter(w => w.startsWith('?')), times = words.filter(isTime), curves = words.filter(isCurve);
        if (unknown.length) { unknown.forEach(w => duration(w, endless, where)); continue; }
        if (times.length && msOf(times[0]) !== null && Math.abs(msOf(times[0])) <= 1) continue; // switched off
        if (!times.length && !has(`${kind}-duration`)) continue; // it takes no time, so nothing moves
        moves = true;
        if (times[0]) duration(times[0], endless, where);
        if (times[1]) delay(times[1], where);
        if (curves.length) curves.forEach(c => curve(c, endless, where));
        else if (!has(`${kind}-timing-function`)) problems.add(`${where}: no curve is named, so the browser uses its own. Use ${[...tokens.curves].join(' or ')}`);
      }
      else if (kind === 'transition-property' && has('transition-duration') && !has('transition-timing-function') && !has('transition')) problems.add(`${where}: no curve is named, so the browser uses its own. Use ${[...tokens.curves].join(' or ')}`);
      else if (/^(transition|animation)-duration$/.test(kind)) for (const w of split(value, /,/)) { if (msOf(w) !== 0) moves = true; duration(w, endlessBlock && kind.startsWith('a'), where); }
      else if (/^(transition|animation)-timing-function$/.test(kind)) for (const w of split(value, /,/)) curve(w, endlessBlock && kind.startsWith('a'), where);
      else if (/^(transition|animation)-delay$/.test(kind)) for (const w of split(value, /,/)) delay(w, where);
    }
  };
  // A token set twice is checked with each of its values.
  for (turn = 0; turn < most; turn++) {
    for (const r of rules) block(r.css, `"${r.name.slice(0, 60)}"`);
    for (const a of attrs) block(a, 'a style attribute');
    for (const m of scripts.matchAll(/\.style\.(transition|animation)(Duration|TimingFunction|Delay)?\s*=\s*(["'`])([\s\S]*?)\3/g)) block(`${m[1]}${m[2] ? `-${m[2] === 'TimingFunction' ? 'timing-function' : m[2].toLowerCase()}` : ''}: ${m[4]}`, 'a script sets');
    for (const m of scripts.matchAll(/\.setProperty\(\s*(["'`])((?:transition|animation)[\w-]*)\1\s*,\s*(["'`])([\s\S]*?)\3/g)) block(`${m[2]}: ${m[4]}`, 'a script sets');
  }
  turn = 0;
  // element.animate(frames, options): with no easing the browser moves it at one constant speed.
  for (const m of scripts.matchAll(/\.animate\(/g)) {
    let end = m.index + m[0].length, open = 1;
    while (end < scripts.length && open) { if (scripts[end] === '(') open++; else if (scripts[end] === ')') open--; end++; }
    const call = scripts.slice(m.index + m[0].length, end - 1), where = 'a script animate()';
    const endless = /iterations\s*:\s*Infinity/.test(call);
    moves = true;
    const ms = call.match(/\bduration\s*:\s*([\d.]+)\b/) || call.match(/,\s*([\d.]+)\s*$/);
    if (ms) duration(`${ms[1]}ms`, endless, where);
    const easings = [...call.matchAll(/\beasing\s*:\s*(["'`])([\s\S]*?)\1/g)];
    easings.forEach(e => curve(resolve(e[2].trim()), endless, where));
    if (!easings.length && !/\beasing\b/.test(call) && !endless) problems.add(`${where}: no easing is named, so it moves at one constant speed. Use ${[...tokens.curves].join(' or ')}`);
  }
  if (moves && !/prefers-reduced-motion/i.test(styles + scripts)) problems.add('it moves, but has no "@media (prefers-reduced-motion: reduce)" block');
  return [...problems];
}

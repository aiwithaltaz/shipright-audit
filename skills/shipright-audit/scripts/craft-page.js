// The in-page half of behave.mjs (new in 0.15): craft problems that can be measured on a page as it stands.
// Plain browser code, run through page.evaluate. It changes nothing on the page, except data-srh marks for the crops.
// SHIPRIGHT_CRAFT({ quick, fields }) returns { findings, frame, facts }. quick: the pass at 320 and 1920, only the
// checks that depend on the width. Each finding: { kind, what, mark, sig, group, detail }. sig says which
// component it is (tag and classes), so 14 places of one dropdown are reported as 1 component.
// The rule behind each kind, and what is not a problem, is in references/checks.md.
var SHIPRIGHT_CRAFT = (opts = {}) => {
  const vw = document.documentElement.clientWidth, vh = innerHeight, desktop = vw >= 1000, phone = vw <= 500;
  const cs = el => getComputedStyle(el);
  const box = el => el.getBoundingClientRect();
  const vis = el => { const r = box(el), s = cs(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05 && r.right > 0 && r.left < innerWidth; };
  const clean = t => String(t || '').replace(/\s+/g, ' ').trim();
  const text = el => clean(el.innerText);
  const label = el => el.tagName === 'SELECT' ? clean(el.getAttribute('aria-label') || [...((el.labels || [])[0] || { childNodes: [] }).childNodes].filter(n => n.nodeName !== 'SELECT').map(n => n.textContent).join(' ').trim() || (el.selectedOptions[0] || {}).text).slice(0, 40) : (text(el) || clean(el.getAttribute('aria-label') || el.getAttribute('title') || el.value || el.getAttribute('placeholder'))).slice(0, 40);
  const sig = el => el.tagName.toLowerCase() + '.' + (typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '')).split(/\s+/).filter(c => c && !/^(active|selected|current|open|is-|has-)/.test(c)).sort().join('.');
  const num = v => parseFloat(v) || 0;
  const say = n => Math.round(n * 10) / 10;
  const alpha = c => { if (!c || c === 'transparent') return 0; const m = c.match(/[,/]\s*([\d.]+%?)\s*\)$/); return /^rgba|\//.test(c) && m ? (m[1].endsWith('%') ? num(m[1]) / 100 : num(m[1])) : 1; };
  const lines = s => ['Top', 'Right', 'Bottom', 'Left'].map(k => num(s[`border${k}Width`]) > 0 && s[`border${k}Style`] !== 'none' && alpha(s[`border${k}Color`]) > 0.03);
  // The color a box is painted on: the first solid background behind it.
  const behind = el => { for (let p = el.parentElement; p; p = p.parentElement) { const b = cs(p).backgroundColor; if (alpha(b) > 0.5) return b; } return 'rgb(255, 255, 255)'; };
  // A box a person can see: a fill that differs from what is behind it, a border on all sides, or a shadow.
  const seen = el => { const s = cs(el); return (alpha(s.backgroundColor) > 0.05 && s.backgroundColor !== behind(el)) || s.backgroundImage.includes('gradient') || lines(s).every(Boolean) || (s.boxShadow !== 'none' && !/^rgba\(0, 0, 0, 0\)/.test(s.boxShadow)); };
  const filled = el => { const s = cs(el); return (alpha(s.backgroundColor) > 0.9 && s.backgroundColor !== behind(el)) || s.backgroundImage.includes('gradient'); };
  const rgb = c => (String(c).match(/[\d.]+/g) || []).slice(0, 3).map(Number);
  // A strong fill, the kind the main action has: colorful, or far from the surface behind it.
  const strong = el => { if (!filled(el)) return false; const a = rgb(cs(el).backgroundColor), b = rgb(behind(el)); if (a.length < 3 || !/^rgba?\(/.test(cs(el).backgroundColor)) return cs(el).backgroundImage.includes('gradient') || !/^rgba?\(/.test(cs(el).backgroundColor); const sat = Math.max(...a) - Math.min(...a), far = Math.max(...a.map((v, i) => Math.abs(v - (b[i] ?? 255)))); return far > 90 && (sat > 60 || far > 150); };
  const radius = el => { const r = box(el), v = cs(el).borderTopLeftRadius; return Math.min(v.includes('%') ? num(v) / 100 * r.width : num(v), r.height / 2, r.width / 2); };
  // Where the words really are, one rectangle per line.
  const textRects = el => { const out = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { if (!n.textContent.trim() || !n.parentElement || cs(n.parentElement).visibility === 'hidden') continue; const g = document.createRange(); g.selectNodeContents(n); for (const r of g.getClientRects()) if (r.width > 1 && r.height > 4) out.push(r); } return out; };
  const union = rs => rs.length ? { left: Math.min(...rs.map(r => r.left)), right: Math.max(...rs.map(r => r.right)), top: Math.min(...rs.map(r => r.top)), bottom: Math.max(...rs.map(r => r.bottom)) } : null;
  const inLayer = el => el.closest('[role=dialog], [role=alertdialog], [aria-modal=true], dialog, [role=menu], [role=listbox], [role=tooltip]');
  const NAV = 'nav, [role=navigation], [role=tablist], [role=menubar], [class*=breadcrumb i], [class*=pagination i]';
  const all = [...document.querySelectorAll('body *')].filter(el => !el.closest('svg') || el.tagName.toLowerCase() === 'svg').slice(0, 6000);
  const shown = all.filter(vis);
  const findings = [];
  let marks = document.querySelectorAll('[data-srh]').length;
  const add = (kind, el, what, extra = {}) => { if (!el.dataset) return; if (!el.dataset.srh) el.dataset.srh = String(++marks); findings.push({ kind, what, mark: el.dataset.srh, sig: sig(el), ...extra }); };
  // The box to crop when the problem sits between things: the smallest one that holds them.
  const around = el => el.parentElement && el.parentElement !== document.body && box(el.parentElement).height < 500 ? el.parentElement : el;

  const buttons = shown.filter(el => el.matches('button, [role=button], input[type=submit], input[type=button], a[class*=btn i], a[class*=button i]') && !el.parentElement.closest('button, [role=button]'));
  // A button in the usual sense: words, and no bigger than a button is. A card that can be pressed is not one.
  const plain = buttons.filter(el => { const r = box(el); return label(el).length <= 40 && r.height <= 80 && !el.matches('[role=tab], [role=switch], [role=radio], [aria-pressed]') && !el.querySelector('h1, h2, h3, h4, p, img'); });
  const worded = plain.filter(el => /[\p{L}]{2}/u.test(text(el) || el.value || ''));

  // ---- Buttons that wrap, at phone widths ----------------------------------------------------------
  if (phone) for (const el of worded) {
    const tops = [...new Set(textRects(el).map(r => Math.round(r.top / 6)))];
    if (tops.length > 1 && box(el).height > num(cs(el).fontSize) * 2.2 && !el.closest(NAV) && !el.querySelector('br, small')) add('button-wraps', el, `The button "${label(el)}" breaks over ${tops.length} lines at ${vw} wide`, { detail: { lines: tops.length } });
  }

  // ---- Too small to tap ----------------------------------------------------------------------------
  // Not a link inside a sentence, and not a box whose label takes the tap too.
  if (phone && !opts.quick) for (const el of shown) {
    if (!el.matches('button, [role=button], a[href], select, input:not([type=hidden]):not([type=range]), [role=tab], [role=switch], [role=checkbox]') || el.disabled || (el.labels && el.labels.length) || el.closest('label')) continue;
    if (el.tagName === 'A' && (cs(el).display === 'inline' || el.closest('p, li p, footer'))) continue;
    const r = box(el), side = Math.min(r.width, r.height);
    if (side < 4) continue; // a skip link that shows on focus
    const wide = (k, v) => Math.max(v, num(getComputedStyle(el, k).width) && getComputedStyle(el, k).content !== 'none' && cs(el).position !== 'static' ? Math.min(num(getComputedStyle(el, k).width), num(getComputedStyle(el, k).height)) || 0 : 0);
    if (wide('::before', wide('::after', side)) < 32) add('small-target', el, `"${label(el)}" is ${Math.round(r.width)} by ${Math.round(r.height)}px to tap on a phone, 44px is easy to hit`, { detail: { width: Math.round(r.width), height: Math.round(r.height) } });
  }

  // ---- Fields that do not fit what goes in them ----------------------------------------------------
  // Only when the words say one clear thing: "email or phone" takes both, "phone type" is not a number.
  const FIELD = {
    phone: { is: /\b(phone|mobile|cell|telephone|tel|whatsapp)\b/i, not: /\b(name|type|model|notes?|label|case|brand|e-?mail|username|extension|or)\b/i, ok: 'tel', modes: ['tel', 'numeric'], says: 'the number pad', name: 'phone number' },
    email: { is: /\be-?mail\b|\w@\w+\.\w/i, not: /\b(name|subject|title|notes?|template|body|label|phone|username|or|separated|commas?)\b/i, ok: 'email', modes: ['email'], says: 'the keyboard with @', name: 'email' },
    code: { is: /\b(verification|security|one[- ]time|sms|\d[- ]digit) code\b|\botp\b|\bpin( code| number)?$/i, not: /\b(name|or|promo|coupon|letters?)\b/i, ok: null, modes: ['numeric', 'tel', 'decimal'], says: 'the number pad', name: 'code' },
    card: { is: /\b(credit |debit )?card number\b/i, not: /\b(gift|loyalty|member\w*|library|or)\b/i, ok: 'tel', modes: ['numeric', 'tel'], says: 'the number pad', name: 'card number' },
    zip: { is: /\bzip( code)?\b/i, not: /\b(file|folder|postal|postcode|city|or)\b/i, ok: 'tel', modes: ['numeric', 'tel'], says: 'the number pad', name: 'ZIP code' },
    money: { is: /\b(amount|price|budget|salary)\b/i, not: /\b(name|type|notes?|currency|reason|label|range|or)\b/i, ok: 'number', modes: ['decimal', 'numeric'], says: 'the number pad', name: 'amount of money' },
  };
  if (!opts.quick || opts.fields) for (const el of shown) {
    if (!el.matches('input') || !/^(text|number|tel|email|)$/.test(el.getAttribute('type') || '') || el.disabled || el.readOnly || el.closest('[role=search]') || /^(combobox|searchbox)$/.test(el.getAttribute('role') || '')) continue;
    const by = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => id && document.getElementById(id)).filter(Boolean).map(text).join(' ');
    const named = clean(el.getAttribute('aria-label') || by || [...(el.labels || [])].map(text).join(' ')), hint = clean(el.getAttribute('placeholder'));
    const code = `${el.name || ''} ${el.id || ''}`.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ');
    // The words people see decide. The name in the code counts only when there are none.
    const words = clean(`${named} ${hint}`).replace(/[*:]+/g, ' ').trim() || clean(code);
    if (!words || words.length > 80 || /\b(search|filter|find)\b/i.test(words)) continue;
    const hit = Object.entries(FIELD).filter(([, f]) => f.is.test(named) || f.is.test(words)), one = hit.length === 1 && !hit[0][1].not.test(words) ? hit[0] : null;
    if (!one) continue;
    const [what, f] = one, type = el.type, mode = (el.getAttribute('inputmode') || '').toLowerCase(), shows = (named || hint || code).slice(0, 40);
    if (what === 'phone' && !el.value) el.dataset.srphone = '1';
    // A number that stands there as bare digits, after the field was left: nothing formats it.
    if (what === 'phone' && /^\d{10,11}$/.test(el.value) && document.activeElement !== el) add('phone-not-formatted', el, `"${shows}" shows a phone number as bare digits, not (202) 555-0142`, { detail: { digits: el.value.length } });
    if (type === 'number' && what !== 'money') { add('number-arrows', el, `"${shows}" is a counting field: it has up and down arrows and drops a zero at the front, wrong for a ${f.name}`, { detail: { field: what, type } }); continue; }
    if (type !== f.ok && !f.modes.includes(mode)) add('wrong-keyboard', el, `"${shows}" opens the full keyboard on a phone, not ${f.says}`, { detail: { field: what, type, inputmode: mode || null } });
  }

  // Passwords: hidden, with a button that shows them. Looked at only, never typed into and never read.
  if (!opts.quick || opts.fields) for (const el of shown) {
    if (!el.matches('input') || el.disabled || el.readOnly) continue;
    const by = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => id && document.getElementById(id)).filter(Boolean).map(text).join(' ');
    const said = clean(`${el.getAttribute('aria-label') || by || [...(el.labels || [])].map(text).join(' ')} ${el.getAttribute('placeholder') || ''}`), shows = said.slice(0, 40) || 'Password', r = el.getBoundingClientRect();
    // The button may lie in the field, right after it, or be a "Show password" checkbox under it.
    const near = e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.top < r.bottom + 48 && b.bottom > r.top - 32 && b.left < r.right + 64 && b.right > r.left - 8; };
    const nameOf = e => clean(`${e.getAttribute('aria-label') || ''} ${e.getAttribute('title') || ''} ${[...(e.labels || [])].map(text).join(' ')} ${text(e)}`);
    const eye = [...document.querySelectorAll('button, [role=button], [role=switch], input[type=checkbox], [onclick], svg, img, i')].some(e => {
      if (!near(e)) return false;
      if (/\b(show|hide|reveal|view|toggle|visib\w*|eye)\b/i.test(nameOf(e))) return true;
      const b = e.getBoundingClientRect();
      // An icon with no name on the right end of the field: a button there is the eye.
      return b.left > r.left + r.width / 2 && b.width <= 56 && b.top < r.bottom && b.bottom > r.top && (e.matches('button, [role=button], [onclick]') || getComputedStyle(e).cursor === 'pointer');
    });
    if (el.type === 'password') { if (!eye && !/\b(pin|code|cvc|cvv|key|token|secret)\b/i.test(said)) add('password-no-eye', el, `"${shows}" has no way to see what was typed`, {}); }
    else if (el.type === 'text' && !eye && (/^(current|new)-password$/.test(el.autocomplete) || /^(\w+ )?password\b/i.test(said) && !/\b(hint|name|rule|length|policy|search|protect\w*|expires?|reset)\b/i.test(said))) add('password-shown', el, `"${shows}" shows the password to everybody who can see the screen`, {});
  }

  // walk.mjs asks for the fields alone, on each step of a job.
  if (opts.fields) return { findings: findings.filter(f => /^(wrong-keyboard|number-arrows|phone-not-formatted|password-no-eye|password-shown)$/.test(f.kind)) };

  // ---- Too narrow, too wide ------------------------------------------------------------------------
  for (const el of worded) {
    const r = box(el), t = union(textRects(el));
    if (!t || !seen(el)) continue;
    const gap = Math.min(t.left - r.left, r.right - t.right);
    if (gap < 5 && radius(el) < r.height && r.width < 400) add('button-narrow', el, `The words of "${label(el)}" sit ${say(Math.max(0, gap))}px from the edge of the button`, { detail: { gap: say(gap) } });
    if (desktop && !opts.quick && r.width > 320 && r.height < 80 && !inLayer(el)) {
      const lone = ![...(el.parentElement.children)].some(k => k !== el && vis(k) && Math.abs(box(k).top - r.top) < 12);
      // A narrow card, as on a sign-in page, holds its button edge to edge on purpose.
      let card = el.parentElement; while (card && card !== document.body && !seen(card)) card = card.parentElement;
      const narrow = [card, el.closest('form')].some(b => b && b !== document.body && box(b).width <= 480);
      if (lone && !narrow) add('button-wide', el, `The button "${label(el)}" is ${Math.round(r.width)}px wide on a ${vw}px screen, with nothing next to it`, { detail: { width: Math.round(r.width) } });
    }
  }
  const main = document.querySelector('main, [role=main]') || document.body;
  if (vw >= 1800) {
    // A row with something at each end and nothing between, or one column of text or fields, over the whole screen.
    const rows = [...main.querySelectorAll('li, tr, [class*=row i], [class*=card i], form, article, section, div')].filter(el => vis(el) && box(el).width > 1500 && !inLayer(el));
    const wide = rows.find(el => {
      if (box(el).height > 160 || el.querySelector('canvas, video, table, [class*=grid i], [class*=board i]')) return false;
      const parts = [...textRects(el), ...[...el.querySelectorAll('button, input, select, img, svg')].filter(vis).map(box)].sort((a, b) => a.left - b.left);
      let end = parts.length ? parts[0].right : 0, hole = 0;
      for (const p of parts) { hole = Math.max(hole, p.left - end); end = Math.max(end, p.right); }
      return parts.length > 1 && hole > 900;
    }) || [...main.querySelectorAll('input:not([type=checkbox]):not([type=radio]), textarea, p')].find(el => vis(el) && !inLayer(el) && box(el).width > 1400 && (el.tagName !== 'P' || (textRects(el)[0] || { width: 0 }).width > 1200));
    if (wide) add('stretched', wide, `The content runs over the whole ${vw}px screen: this ${wide.matches('input, textarea') ? 'field' : wide.tagName === 'P' ? 'line of text' : 'row'} is ${Math.round(box(wide).width)}px wide`, { detail: { width: Math.round(box(wide).width) } });
  }

  // ---- A menu, a bar or a list that scrolls inside something that scrolls ----------------------------
  const scrolls = el => { const s = cs(el); return /auto|scroll/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 8; };
  const pageScrolls = document.documentElement.scrollHeight > vh + 8 && !/hidden|clip/.test(cs(document.documentElement).overflowY) && !(cs(document.body).overflowY === 'hidden');
  if (!opts.quick || phone) {
    for (const el of shown) {
      if (!scrolls(el) || el === document.body || el.matches('textarea, pre, code, [role=listbox], [role=menu], select, nav, aside') || el.closest('pre, [role=listbox], [role=menu], [contenteditable=true]') || box(el).height < 120) continue;
      let outer = null, loose = false;
      for (let p = el; p && p !== document.body; p = p.parentElement) { if (/fixed|sticky/.test(cs(p).position)) loose = true; if (p !== el && !outer && scrolls(p)) outer = p; }
      if (!outer && (loose || !pageScrolls)) continue;
      add('double-scroll', el, `A list that scrolls (${Math.round(box(el).height)}px high) sits inside ${outer ? 'another area that scrolls' : 'a page that scrolls'}: two scrollbars for one direction`, { detail: { inner: Math.round(box(el).height) } });
    }
  }
  if (opts.quick) return { findings, frame: null, facts: null };

  // ---- Dropdown arrows and icons on the edge ---------------------------------------------------------
  const selects = shown.filter(el => el.matches('select:not([multiple]):not([size])'));
  const styledBox = el => { const s = cs(el); return num(s.borderTopLeftRadius) > 1 || num(s.paddingLeft) > 6 || (alpha(s.backgroundColor) > 0.05 && !/^rgb\((255, 255, 255|239, 239, 239)\)$/.test(s.backgroundColor)); };
  const svgIn = el => [...el.querySelectorAll('svg, img, i[class], span[class*=icon i], [class*=chevron i], [class*=caret i], [class*=arrow i]')].filter(x => vis(x) && box(x).width <= 32 && box(x).width >= 6);
  for (const el of selects) {
    const s = cs(el), r = box(el), native = s.appearance !== 'none';
    if (native) { if (styledBox(el) && r.width > 40) add('arrow-on-edge', el, `The dropdown "${label(el)}" is styled, but its arrow is the browser's own, which sits tight on the right edge`, { detail: { arrow: 'browser' } }); continue; }
    let gap = null;
    if (/url|gradient/.test(s.backgroundImage)) {
      const x = s.backgroundPositionX.split(',')[0].trim(), size = num(s.backgroundSize) || 12;
      const m = x.match(/^calc\((?:100% - ([\d.]+)px)\)$/) || x.match(/^right ([\d.]+)px$/);
      if (m) gap = num(m[1]); else if (/^100%$|^right$/.test(x)) gap = 0; else if (/%$/.test(x)) gap = (1 - num(x) / 100) * (r.width - size); else if (/px$/.test(x)) gap = r.width - num(x) - size;
    } else { const icon = svgIn(el.parentElement).find(i => { const b = box(i); return b.left > r.left + r.width / 2 && b.right <= r.right + 2 && b.top >= r.top - 2 && b.bottom <= r.bottom + 2; }); if (icon) gap = r.right - num(s.borderRightWidth) - box(icon).right; }
    if (gap !== null && gap < 8) add('arrow-on-edge', el, `The arrow of the dropdown "${label(el)}" sits ${say(Math.max(0, gap))}px from the edge`, { detail: { arrow: say(gap) } });
  }
  const withIcon = [];
  for (const el of buttons.concat(shown.filter(e => e.matches('[role=combobox], [aria-haspopup=listbox]') && !buttons.includes(e)))) {
    const t = union(textRects(el)), r = box(el), s = cs(el);
    if (!t || r.height > 80) continue;
    const icons = svgIn(el).filter(i => { const b = box(i); return !(b.left < t.right && b.right > t.left && b.top < t.bottom && b.bottom > t.top && b.left > t.left); });
    if (!icons.length) continue;
    const lead = icons.find(i => box(i).right <= t.left + 1), trail = [...icons].reverse().find(i => box(i).left >= t.right - 1);
    if (seen(el)) for (const [i, gap] of [[lead, lead && box(lead).left - r.left - num(s.borderLeftWidth)], [trail, trail && r.right - num(s.borderRightWidth) - box(trail).right]]) if (i && gap < 8 && r.height >= 28) { add('arrow-on-edge', el, `The ${i === trail ? 'arrow' : 'icon'} in "${label(el)}" sits ${say(Math.max(0, gap))}px from the edge`, { detail: { gap: say(gap) } }); break; }
    if (lead && Math.abs((box(lead).top + box(lead).bottom) / 2 - (t.top + t.bottom) / 2) < 8) withIcon.push({ el, gap: t.left - box(lead).right, kind: `${el.closest(NAV) ? 'nav' : 'button'}|${Math.round(r.height / 6)}` });
  }
  // The gap between an icon and its words: there is one, and it is the same in the same kind of button.
  for (const w of withIcon.filter(w => w.gap < 3)) add('icon-label-gap', w.el, `No room between the icon and the words in "${label(w.el)}" (${say(Math.max(0, w.gap))}px)`, { detail: { gap: say(w.gap) } });
  for (const kind of new Set(withIcon.map(w => w.kind))) {
    const like = withIcon.filter(w => w.kind === kind && w.gap >= 3 && w.gap < 40);
    if (like.length < 3) continue;
    const usual = [...like].sort((a, b) => like.filter(x => Math.abs(x.gap - b.gap) < 1.5).length - like.filter(x => Math.abs(x.gap - a.gap) < 1.5).length)[0].gap;
    const odd = like.filter(w => Math.abs(w.gap - usual) >= 3);
    if (odd.length && odd.length * 2 < like.length) for (const w of odd) add('icon-label-gap', w.el, `The gap between icon and words in "${label(w.el)}" is ${say(w.gap)}px, and ${say(usual)}px in the others like it`, { detail: { gap: say(w.gap), usual: say(usual) } });
  }

  // ---- The browser's own list, corners ---------------------------------------------------------------
  const round = [...plain, ...shown.filter(el => el.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]):not([type=submit]):not([type=button]), textarea, select'))].filter(seen);
  const cards = shown.filter(el => { const r = box(el), s = cs(el); return el.matches('div, article, li, section, a, button, fieldset') && r.width > 100 && r.height > 60 && r.width < vw * 0.96 && seen(el) && (lines(s).every(Boolean) || s.boxShadow !== 'none') && !plain.includes(el) && el.children.length > 0; });
  if (desktop && round.filter(el => !el.matches('select') && radius(el) >= 4).length >= 2) for (const el of selects) add('native-list', el, `The dropdown "${label(el)}" opens the browser's own list on desktop, in an app that styles its other controls`);
  const corner = [...round, ...cards, ...shown.filter(el => el.matches('[role=dialog], dialog[open], [role=menu], [role=listbox], [role=checkbox]') && seen(el))];
  // Joined on one side (a split button, a segmented control, a field with a button attached), or on the screen's edge: straight on purpose.
  const joined = el => { const r = box(el), s = cs(el); return new Set([s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomLeftRadius, s.borderBottomRightRadius]).size > 1 || r.left <= 0 || r.right >= vw || [...(el.parentElement ? el.parentElement.children : [])].some(k => { if (k === el || !vis(k)) return false; const b = box(k); return (Math.abs(b.left - r.right) <= 1 || Math.abs(b.right - r.left) <= 1) && Math.abs(b.top - r.top) < 4; }) || el.closest('table') || (el.parentElement && /hidden|clip/.test(cs(el.parentElement).overflow) && radius(el.parentElement) > 3 && Math.abs(box(el.parentElement).width - r.width) < 3); };
  const soft = corner.filter(el => radius(el) >= 4).length, hard = corner.filter(el => radius(el) <= 2 && !joined(el));
  if (hard.length && soft >= 4 && soft >= hard.length * 2) for (const el of hard) add('sharp-control', el, `"${label(el)}" has square corners (${say(radius(el))}px), while ${soft} other boxes here are round`, { detail: { radius: say(radius(el)), round: soft } });
  for (const el of [...round, ...cards]) {
    const p = el.parentElement;
    if (!p || p === document.body || !seen(p)) continue;
    const r = box(el), o = box(p), R = radius(p), ri = radius(el), gapX = Math.min(r.left - o.left, o.right - r.right), gapY = Math.min(r.top - o.top, o.bottom - r.bottom);
    // Only when the inner box hugs the outer corner: further in, the two corners are not read together.
    const near = (Math.abs(r.left - o.left - (r.top - o.top)) <= 3 && r.left - o.left <= 10) || (Math.abs(o.right - r.right - (r.top - o.top)) <= 3 && o.right - r.right <= 10);
    const pad = Math.min(Math.max(0, gapX), Math.max(0, gapY));
    if (near && pad >= 1 && R >= 6 && R > pad && ri > R - pad + 2 && R < o.height / 2 - 1) add('inner-corner', p, `The inner box "${label(el)}" is rounder (${say(ri)}px) than its frame allows: ${say(R)}px outside with ${say(pad)}px between makes ${say(R - pad)}px inside`, { detail: { outer: say(R), gap: say(pad), inner: say(ri), should_be: say(R - pad) } });
  }

  // ---- Double lines ----------------------------------------------------------------------------------
  const rules = [];
  for (const el of shown) {
    const s = cs(el), r = box(el), b = lines(s), color = k => s[`border${k}Color`];
    if (r.width < 100 || inLayer(el)) continue;
    if (r.height <= 2.5 && (el.tagName === 'HR' || alpha(s.backgroundColor) > 0.05)) { rules.push({ el, y: r.top + r.height / 2, l: r.left, r: r.right, edge: false }); continue; }
    const boxy = b[1] || b[3] || el.matches('input, select, textarea, button');
    for (const [k, i, y] of [['Top', 0, r.top], ['Bottom', 2, r.bottom]]) if (b[i] && color(k) !== behind(el)) rules.push({ el, y, l: r.left, r: r.right, edge: boxy, side: k });
  }
  const content = shown.filter(el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || el.matches('img, svg, input, button, select, textarea, canvas, video')).map(box);
  const doubled = new Set();
  for (let i = 0; i < rules.length; i++) for (let j = 0; j < rules.length; j++) {
    const a = rules[i], b = rules[j], gap = b.y - a.y;
    if (a.el === b.el || gap < 2 || gap >= 24 || (a.edge && b.edge)) continue;
    // A line next to the edge of a box counts only when it is inside that box: a last row's line above the card's own.
    if ((a.edge && !a.el.contains(b.el)) || (b.edge && !b.el.contains(a.el))) continue;
    const both = Math.min(a.r, b.r) - Math.max(a.l, b.l);
    if (both < 0.8 * Math.min(a.r - a.l, b.r - b.l) || both < 0.6 * Math.max(a.r - a.l, b.r - b.l)) continue;
    if (content.some(c => c.top < b.y - 1 && c.bottom > a.y + 1 && c.left < Math.min(a.r, b.r) && c.right > Math.max(a.l, b.l))) continue;
    const key = Math.round(a.y); if (doubled.has(key)) continue; doubled.add(key);
    add('double-line', around(b.edge ? a.el : b.el), `Two lines run side by side, ${Math.round(gap)}px apart, with nothing between them`, { detail: { gap: Math.round(gap) } });
  }

  // ---- Uneven inside space ---------------------------------------------------------------------------
  for (const el of plain) {
    if (!seen(el) || !text(el)) continue;
    const c = union([...textRects(el), ...svgIn(el).map(box)]), r = box(el);
    if (!c) continue;
    const l = c.left - r.left, rr = r.right - c.right; // above and below is text-off-middle
    if (Math.abs(l - rr) > 4 && Math.max(l, rr) <= 32 && Math.min(l, rr) >= 0 && !svgIn(el).length) add('uneven-inside', el, `"${label(el)}" has ${say(l)}px on the left and ${say(rr)}px on the right`, { detail: { left: say(l), right: say(rr) } });
  }
  for (const el of cards) {
    const r = box(el), s = cs(el);
    if (r.height > vh * 0.7 || el.querySelector('table, canvas, video, iframe') || num(s.minHeight) >= r.height - 1) continue;
    const kids = [...el.querySelectorAll('*')].filter(k => vis(k) && !/absolute|fixed/.test(cs(k).position) && ([...k.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || k.matches('img, svg, input, button, select, textarea') || seen(k)));
    const c = union(kids.map(box)); if (!c) continue;
    const t = c.top - r.top, b = r.bottom - c.bottom;
    if (t < 6 || b < 6 || Math.abs(t - b) <= 4 || Math.max(t, b) > 48) continue;
    // Stretched to the height of its neighbor: the extra room at the bottom is the row's, not this box's.
    if (b > t && [...el.parentElement.children].some(k => k !== el && vis(k) && Math.abs(box(k).top - r.top) < 3 && Math.abs(box(k).height - r.height) < 2)) continue;
    add('uneven-inside', el, `A box has ${say(t)}px of space at the top and ${say(b)}px at the bottom`, { detail: { top: say(t), bottom: say(b) } });
  }

  // ---- Heights of controls ---------------------------------------------------------------------------
  const boxed = worded.filter(el => seen(el) && !el.closest(NAV) && !/chip|tag|pill|badge/i.test(sig(el)) && box(el).height >= 20);
  const heights = new Map();
  for (const el of boxed) { const h = Math.round(box(el).height); const near = [...heights.keys()].find(k => Math.abs(k - h) <= 1) ?? h; heights.set(near, (heights.get(near) || 0) + 1); if (near === h && heights.get(near) === 1) heights.first = heights.first || el; }
  if (heights.size > 3) add('button-heights', boxed.find(el => Math.round(box(el).height) === [...heights.entries()].sort((a, b) => a[1] - b[1])[0][0]) || boxed[0], `Buttons come in ${heights.size} heights on one screen: ${[...heights.keys()].sort((a, b) => a - b).join(', ')}px`, { detail: { heights: [...heights.keys()].sort((a, b) => a - b) } });
  const inRow = new Set();
  for (const el of [...boxed, ...round.filter(e => e.matches('input, select'))]) {
    const p = el.parentElement; if (!p || inRow.has(p)) continue; inRow.add(p);
    const row = [...p.children].flatMap(k => (boxed.includes(k) || round.includes(k) ? [k] : [...k.children].filter(x => round.includes(x)))).filter(k => !k.matches('textarea') && !/chip|tag|pill|badge/i.test(sig(k)) && vis(k));
    const same = row.filter(k => { const a = box(k), b = box(row[0]); return a.top < b.bottom && a.bottom > b.top && !(a.left < b.right && a.right > b.left && k !== row[0]); });
    const hs = same.map(k => Math.round(box(k).height));
    if (same.length > 1 && Math.max(...hs) - Math.min(...hs) > 2 && Math.max(...hs) <= 72) add('row-heights', p, `Controls in one row have different heights: ${same.map((k, i) => `"${label(k)}" ${hs[i]}px`).slice(0, 4).join(', ')}`, { detail: { heights: hs } });
  }

  // ---- Too many actions ------------------------------------------------------------------------------
  const like = el => [...el.parentElement.children].filter(k => k.tagName === el.tagName && sig(k) === sig(el) && vis(k));
  const look = el => { const s = cs(el); return [s.backgroundColor, s.backgroundImage, s.color, s.borderTopColor, s.borderTopWidth, s.fontWeight].join('|'); };
  const items = shown.filter(el => el.matches('li, tr, article, div, section') && el.parentElement && !el.closest(NAV) && !inLayer(el) && box(el).height > 30 && box(el).height < 700 && like(el).length >= 2 && text(el).length > 12);
  const doneItems = new Set();
  for (const el of items) {
    const key = sig(el) + sig(el.parentElement); if (doneItems.has(key)) continue;
    const acts = buttons.filter(b => el.contains(b) && !b.matches('[role=tab], [role=switch], [role=radio], [aria-pressed], [aria-expanded]:not([aria-haspopup])') && !b.closest('[role=toolbar], [role=radiogroup], [role=tablist]'));
    if (acts.length <= 3 || items.some(x => x !== el && el.contains(x) && buttons.filter(b => x.contains(b)).length > 1 && like(x).length >= 2)) continue;
    doneItems.add(key);
    add('too-many-actions', el, `Every ${el.tagName === 'TR' ? 'row' : 'item'} in this list shows ${acts.length} actions: ${acts.map(label).slice(0, 6).map(t => `"${t}"`).join(', ')}`, { detail: { actions: acts.length, items: like(el).length } });
  }
  const groupsDone = new Set();
  for (const b of worded) {
    const p = b.parentElement; if (groupsDone.has(p) || p.closest(`${NAV}, [role=toolbar], [role=radiogroup]`)) continue; groupsDone.add(p);
    const row = worded.filter(k => k.parentElement === p && Math.abs(box(k).top - box(b).top) < 10 && !k.matches('[role=tab], [aria-pressed], [aria-selected], [aria-checked]')).sort((x, y) => box(x).left - box(y).left);
    const names = new Set(row.map(label));
    const main2 = row.filter(strong);
    // Days, sizes and filters are choices, not actions: many short words with the same look.
    if (main2.length >= 2 && names.size === row.length && row.length <= 5 && look(main2[0]) === look(main2[1])) add('two-primary', p, `Two buttons side by side both look like the main one: "${label(main2[0])}" and "${label(main2[1])}"`, { detail: { buttons: main2.map(label) } });
    else if (row.length >= 3 && row.length <= 6 && names.size === row.length && row.every(k => seen(k) && look(k) === look(row[0])) && row.filter(k => /^(add|new|create|edit|save|send|share|export|import|delete|remove|cancel|print|copy|duplicate|download|view|open|invite|assign|move|archive|start|publish|preview)\b/i.test(label(k))).length >= 3) add('flat-actions', p, `${row.length} actions in a row all look the same: ${row.map(k => `"${label(k)}"`).join(', ')}. Nothing says which one matters`, { detail: { buttons: row.map(label) } });
  }
  const looseSeen = new Set();
  for (const b of plain.filter(b => /^(delete|remove|trash|discard|erase)\b/i.test(label(b)) && !inLayer(b))) {
    const near = plain.filter(k => k !== b && k.parentElement === b.parentElement && Math.abs(box(k).top - box(b).top) < 10 && !/^(delete|remove|cancel)/i.test(label(k)));
    if (!near.length || !near.some(k => look(k) === look(b)) || looseSeen.has(sig(b.parentElement))) continue;
    looseSeen.add(sig(b.parentElement));
    add('delete-loose', b.parentElement, `"${label(b)}" stands next to "${label(near[0])}" and looks the same`, { detail: { next_to: near.map(label) } });
  }

  // ---- Words that sit too low or too high in their button -----------------------------------------------
  // The middle of the capitals, from the font's own numbers: where the ink is, not where the line box is.
  const ctx = document.createElement('canvas').getContext('2d');
  for (const el of worded) {
    const r = box(el), rs = textRects(el);
    if (!seen(el) || rs.length !== 1 || r.height < 20 || r.height > 64 || !ctx) continue;
    const holder = [...el.querySelectorAll('*'), el].find(k => [...k.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) || el, s = cs(holder);
    ctx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const m = ctx.measureText('H'); if (!m.fontBoundingBoxAscent || !m.actualBoundingBoxAscent) continue;
    const scale = rs[0].height / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent); if (scale < 0.9 || scale > 1.1) continue;
    const base = rs[0].top + m.fontBoundingBoxAscent * scale, off = base - m.actualBoundingBoxAscent / 2 - (r.top + r.height / 2);
    if (Math.abs(off) > 1.5) add('text-off-middle', el, `The words in "${label(el)}" sit ${say(Math.abs(off))}px too ${off > 0 ? 'low' : 'high'}`, { detail: { off: say(off) } });
  }

  // ---- Text too faint to read ---------------------------------------------------------------------------
  // A canvas turns any CSS color into numbers. Text over a picture or a gradient cannot be measured: skipped.
  const px = document.createElement('canvas'); px.width = px.height = 1;
  const pc = px.getContext('2d', { willReadFrequently: true }), known = new Map();
  const rgbaOf = c => { if (!known.has(c)) { pc.clearRect(0, 0, 1, 1); pc.fillStyle = '#000'; pc.fillStyle = c; pc.fillRect(0, 0, 1, 1); const d = pc.getImageData(0, 0, 1, 1).data; known.set(c, [d[0], d[1], d[2], d[3] / 255]); } return known.get(c); };
  const lum = c => { const [x, y, z] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * x + 0.7152 * y + 0.0722 * z; };
  const over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3]));
  const surface = el => { const stack = []; for (let p = el; p; p = p.parentElement) { const s = cs(p); if (s.backgroundImage !== 'none' || (s.backdropFilter && s.backdropFilter !== 'none')) return null; const c = rgbaOf(s.backgroundColor); if (c[3] > 0) stack.push(c); if (c[3] > 0.99) break; } return stack.reverse().reduce((b, c) => over(c, b), [255, 255, 255]); };
  for (const el of shown) {
    if (![...el.childNodes].some(n => n.nodeType === 3 && /[\p{L}\p{N}]{2}/u.test(n.textContent)) || el.closest('[disabled], [aria-disabled=true], [aria-hidden=true], fieldset:disabled') || el.matches('option')) continue;
    const s = cs(el); let o = 1, floats = false; for (let p = el; p; p = p.parentElement) { o *= Number(cs(p).opacity); if (/absolute|fixed/.test(cs(p).position)) floats = true; }
    // Words placed on top of something else: what is behind them is not their parent.
    if (floats && !el.closest('nav, header, footer, aside, [role=dialog], dialog, [role=menu]')) continue;
    const bg = surface(el); if (!bg || (s.webkitTextFillColor && alpha(s.webkitTextFillColor) === 0)) continue;
    const c = rgbaOf(s.color), a = lum(over([c[0], c[1], c[2], c[3] * o], bg)), b = lum(bg), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const size = num(s.fontSize), need = size >= 24 || (size >= 18.66 && num(s.fontWeight) >= 700) ? 3 : 4.5;
    if (ratio < need - 0.05) add('faint-text', el, `"${text(el).slice(0, 40)}" is hard to read: contrast ${ratio.toFixed(1)} to 1, and ${need} to 1 is the least`, { detail: { ratio: say(ratio), need, color: s.color } });
  }

  // ---- Too much text, and the page named twice -----------------------------------------------------------
  const heads = shown.filter(el => el.matches('h1, h2, h3, h4, [class*=card-title i], legend') && text(el) && !inLayer(el));
  const words = t => new Set(t.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3).map(w => w.replace(/(ing|ed|es|s)$/, '')));
  const sub = h => { let n = h.nextElementSibling; if (!n && h.parentElement.children.length === 1) n = h.parentElement.nextElementSibling; return n && vis(n) && n.matches('p, small, span, div') && !n.querySelector('button, input, a, ul, img, table, div, p') && !/flex|grid/.test(cs(n).display) && text(n).length > 12 && text(n).length < 220 && num(cs(n).fontSize) <= num(cs(h).fontSize) ? n : null; };
  const pairs = heads.map(h => ({ h, s: sub(h) }));
  for (const { h, s } of pairs.filter(p => p.s)) { const a = words(text(h)), b = words(text(s)); if (a.size && !/\d/.test(text(s)) && [...a].every(w => b.has(w)) && [...b].filter(w => !a.has(w)).length <= 2) add('subtitle-repeats', around(s), `"${text(s).slice(0, 80)}" says again what the heading "${text(h).slice(0, 40)}" already says`); }
  const talk = pairs.filter(p => { const n = p.s ? text(p.s).split(' ').length : 0; return n >= 6 && n <= 16; }) // longer is the page's own text;
  if (heads.length >= 5 && talk.length >= 5 && talk.length / heads.length >= 0.8) add('too-much-text', around(talk[1].s), `${talk.length} of ${heads.length} headings on this screen carry a line of explanation`, { detail: { with_text: talk.length, headings: heads.length } });
  const h1 = heads.find(h => h.matches('h1')) || heads[0];
  if (h1 && box(h1).top < vh) {
    const same = shown.find(el => el !== h1 && !h1.contains(el) && !el.contains(h1) && box(el).bottom <= Math.min(140, box(h1).top + 4) && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) && text(el).toLowerCase() === text(h1).toLowerCase() && !el.closest(`${NAV}, aside, a, button, [role=tab]`));
    if (same) add('page-name-twice', same, `"${text(h1).slice(0, 40)}" is written in the top bar and again as the page's heading`);
  }

  // ---- Side menu and Back together ----------------------------------------------------------------------
  const menus = [...document.querySelectorAll('nav, aside, [role=navigation]')].filter(el => { const r = box(el); return vis(el) && (r.height > vh * 0.5 && r.width < vw * 0.4) && el.querySelectorAll('a, button').length >= 3; });
  const back = shown.find(el => el.matches('a, button') && /^(←|‹|<|back|go back)$|^back to\b/i.test(text(el) || clean(el.getAttribute('aria-label'))) && !menus.some(m => m.contains(el)) && !inLayer(el) && box(el).top < 260);
  if (back && menus.length && h1) {
    const here = menus.flatMap(m => [...m.querySelectorAll('a, button')]).find(el => clean(text(el)).replace(/\s*\d+$/, '').toLowerCase() === text(h1).toLowerCase());
    if (here) add('back-and-menu', back, `"${label(back)}" stands on ${text(h1).slice(0, 40)}, a page the side menu already leads to`);
  }

  // ---- Cards in one row ---------------------------------------------------------------------------------
  const rowsDone = new Set();
  for (const el of cards) {
    if (rowsDone.has(el.parentElement)) continue;
    const row = like(el).filter(k => cards.includes(k) && Math.abs(box(k).top - box(el).top) < 3);
    if (row.length < 2 || row.length > 6) continue;
    rowsDone.add(el.parentElement);
    const hs = row.map(k => Math.round(box(k).height)), masonry = /masonry|column/i.test(sig(el.parentElement)) || cs(el.parentElement).columnCount !== 'auto';
    if (Math.max(...hs) - Math.min(...hs) > 4 && !masonry) add('card-row', el.parentElement, `Cards in one row have different heights: ${hs.join(', ')}px`, { detail: { heights: hs } });
    else {
      const ends = row.map(k => plain.filter(b => k.contains(b)).pop()), ys = ends.map(b => b && Math.round(box(b).top));
      if (ends.every(Boolean) && new Set(ends.map(b => sig(b))).size === 1 && Math.max(...ys) - Math.min(...ys) > 4) add('card-row', el.parentElement, `The buttons in one row of cards sit at different heights (${Math.max(...ys) - Math.min(...ys)}px apart), which leaves a hole under the shorter ones`, { detail: { spread: Math.max(...ys) - Math.min(...ys) } });
    }
  }

  // ---- For the comparison between screens, and the states of this screen -------------------------------------
  const frameParts = [...document.querySelectorAll('nav, aside, header, [role=navigation], [role=banner]')].filter(el => vis(el) && !main.contains(el) && !inLayer(el)).map(el => { const r = box(el); return `${el.tagName}${Math.round(r.left)},${Math.round(r.width)}`; });
  const title = [...main.querySelectorAll('h1, h2')].filter(el => vis(el) && !inLayer(el) && !el.closest('nav, aside')).sort((a, b) => box(a).top - box(b).top)[0];
  let first = null, edge = null;
  if (title) {
    // The column the title sits in: the box whose left and right edges the page's blocks share.
    let col = title; while (col.parentElement && col.parentElement !== main && col.parentElement !== document.body && box(col.parentElement).width - box(col).width < 2 && num(cs(col.parentElement).paddingLeft) < 1) col = col.parentElement;
    let holder = title.parentElement; while (holder && holder !== main && holder !== document.body && ![...holder.children].some(k => vis(k) && !k.contains(title) && box(k).top >= box(title).bottom - 2)) holder = holder.parentElement;
    // A title block that shrinks around its words says nothing about the column: take the box it sits in.
    while (holder && holder !== main && holder.parentElement && holder !== document.body && /flex/.test(cs(holder.parentElement).display) && /^row/.test(cs(holder.parentElement).flexDirection)) holder = holder.parentElement;
    if (holder) { const s = cs(holder), r = box(holder); edge = { left: r.left + num(s.paddingLeft) + num(s.borderLeftWidth), right: r.right - num(s.paddingRight) - num(s.borderRightWidth) }; first = [...holder.children].find(k => vis(k) && !k.contains(title) && box(k).top >= box(title).bottom - 2); }
    if (!title.dataset.srh) title.dataset.srh = String(++marks);
  }
  const tr = title && (union(textRects(title)) || box(title));
  const frame = title ? { parts: frameParts.sort().join(' '), title: text(title).slice(0, 40), title_size: num(cs(title).fontSize), mark: title.dataset.srh, title_x: say(tr.left), title_y: say(box(title).top + scrollY), block_x: first ? say(box(first).left) : null, left: edge ? say(edge.left) : null, wide: edge ? say(edge.right - edge.left) : null, detail: !!back, scrolls: pageScrolls } : null;
  const lists = [...main.querySelectorAll('ul, ol, tbody, [role=list], [role=rowgroup], [class*=grid i], [class*=list i]')].filter(el => vis(el) && !el.closest(NAV)).map(el => [...el.children].filter(k => vis(k) && text(k).length > 3).length).filter(Boolean);
  const mainText = text(main);
  const facts = { items: lists.length ? Math.max(...lists) : null, empty: /\b(no ([\w-]+ ){0,3}(yet|found)|nothing (here|yet)|get started|create your first|you (don't|do not) have any|is empty)\b/i.test(mainText), long_text: shown.some(el => el.matches('h1, h2, h3, h4, td, li, a, button, [class*=title i], [class*=name i]') && el.children.length === 0 && text(el).length >= 60) };
  return { findings, frame, facts };
};

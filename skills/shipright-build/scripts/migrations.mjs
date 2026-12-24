// Read database migrations and say what breaks the rules of references/database.md: add, never take away; a way
// back; access rules with every new table. It only reads files, never a database. Not a command.
// shortcut: it reads SQL and the common migration tools by their words, use a real SQL parser if a project's
// style slips past it.
const DIR = /(^|\/)(migrations?|migrate|alembic\/versions|drizzle)\//i;
export const isMigration = path => (/\.sql$/i.test(path) && !/(^|\/)(seeds?|tests?|fixtures|queries)(\/|\.)/i.test(path)) || (DIR.test(path) && /\.(rb|py|[cm]?[jt]s|php|exs?)$/i.test(path) && !/(^|\/)(__init__|_?journal|index|env)\./.test(path));
const isDown = path => /(\bdown|rollback|revert|undo)[^/]*\.sql$/i.test(path);
const MARK = /^\s*(?:--|#|\/\/|\/\*)\s*(?:\+goose\s+down|migrate:down|way back|down|rollback|undo)\b.*$/im;
const SQL_NAME = '((?:["`\\[]?[\\w$]+["`\\]]?\\.)*["`\\[]?[\\w$]+["`\\]]?)';
const bare = n => String(n).replace(/["`[\]]/g, '').split('.').pop().toLowerCase();
const all = (text, source) => [...text.matchAll(new RegExp(source.replace(/NAME/g, SQL_NAME), 'gi'))];

// The part that runs forward, and the part that goes back.
function halves(path, text) {
  if (/\.sql$/i.test(path)) { const m = text.match(MARK); return m ? { up: text.slice(0, m.index), down: text.slice(m.index + m[0].length).replace(/^\s*(--|#)\s?/gm, '').trim() } : { up: text, down: '' }; }
  const start = text.search(/(?:exports\.down|function\s+down|\bdown\s*[:=(]|def\s+down(?:grade)?\b)/i);
  // Rails "change" and Django operations go back by themselves, as long as nothing in them runs plain SQL.
  if (start < 0) return { up: text, down: (/def\s+change\b/.test(text) && !/\bexecute\b/.test(text)) || (/operations\s*=\s*\[/.test(text) && (!/RunSQL|RunPython/.test(text) || /reverse_(sql|code)/.test(text))) ? 'by itself' : '' };
  const rest = text.slice(start), next = rest.search(/(?:exports\.up|function\s+up|\bup\s*[:=(]|def\s+up(?:grade)?\b)/i), end = next < 0 ? text.length : start + next, body = text.slice(start, end);
  const does = body.replace(/^[^\n]*\n?/, '').replace(/^\s*(\/\/|#).*$/gm, '').replace(/\b(pass|return|end)\b/g, '');
  return { up: text.slice(0, start) + text.slice(end), down: /\w{3,}/.test(does) || /=>\s*\S*\w+\.\w+/.test(body) ? body : '' };
}

// files: [{ path, text, status: 'added' | 'changed' | 'deleted' }]. access: rows of the notes' "Access rules"
// table ({ table, where, row }). exists: does the app have this file? rls: the database serves the browser
// itself (Supabase), so the rules must stand in the database.
export function checkMigrations(files, { access = [], exists = () => false, rls = false } = {}) {
  const errors = [], ups = files.filter(f => isMigration(f.path) && !isDown(f.path));
  for (const f of ups) {
    const say = msg => errors.push(`${f.path}: ${msg}`);
    if (f.status !== 'added') { say(`a migration that was there already is ${f.status}. It may have run on the live database. Put it back, and write a new one.`); continue; }
    const { up: raw, down } = halves(f.path, f.text), sql = /\.sql$/i.test(f.path);
    const up = (sql ? raw.replace(/--.*$/gm, '') : raw.replace(/^\s*(\/\/|#).*$/gm, '')).replace(/\/\*[\s\S]*?\*\//g, '');
    const beside = files.some(g => isDown(g.path) && g.text.trim() && g.path.split('/').slice(0, -1).join('/') === f.path.split('/').slice(0, -1).join('/') && (/\/down\.sql$/i.test(g.path) || g.path.replace(/[._-]?(down|rollback|revert|undo)/i, '') === f.path.replace(/[._-]up(?=\.sql$)/i, '')));
    if (!down && !beside) say('no way back. Add the steps that undo it, under a line "-- Way back:" or in the project\'s own down file.');
    // What a function does when the app calls it is not what the migration does.
    const text = up.replace(/create\s+(?:or\s+replace\s+)?function[\s\S]*?(\$\w*\$)[\s\S]*?\1/gi, m => m.slice(0, 60));
    const made = new Set([...all(text, 'create\\s+(?:unlogged\\s+)?table\\s+(?:if\\s+not\\s+exists\\s+)?NAME'), ...all(text, '(?:createTable(?:IfNotExists)?|create_table|Schema::create)\\s*\\(?\\s*[:\'"]\\s*NAME'), ...all(text, 'CreateModel\\(\\s*name\\s*=\\s*[\'"]NAME')].map(m => bare(m[1])));
    const old = name => !made.has(bare(name));

    const said = new Set(), once = (k, msg) => { if (!said.has(k)) { said.add(k); say(msg); } };
    for (const m of all(text, '\\bdrop\\s+(table|schema|database|view|materialized\\s+view|type|index|policy|trigger|function|sequence)\\s+(?:concurrently\\s+)?(?:if\\s+exists\\s+)?NAME')) {
      const again = /policy|trigger|function|view/i.test(m[1]) && new RegExp(`create\\s+(?:or\\s+replace\\s+)?${m[1]}\\s+["\`]?${bare(m[2])}\\b`, 'i').test(text.slice(m.index));
      if (old(m[2]) && !again) once('drop', `it drops the ${m[1].toLowerCase()} ${bare(m[2])}. Add, never take away: leave it, and stop using it.`);
    }
    for (const m of all(text, 'alter\\s+table\\s+(?:only\\s+)?(?:if\\s+exists\\s+)?NAME([^;]*)')) {
      if (!old(m[1])) continue;
      const t = bare(m[1]), does = m[2], added = new Set(all(does, 'add\\s+(?:column\\s+)?(?:if\\s+not\\s+exists\\s+)?NAME').map(x => bare(x[1])));
      if (/\bdrop\s+(?!not\s+null|default)/i.test(does)) once('drop', `it drops something from ${t}, which the live app still uses. Add, never take away.`);
      if (/\brename\b/i.test(does)) once('rename', `it renames something in ${t}. The version that is live asks for the old name: add a new one instead.`);
      if (/\balter\s+(?:column\s+)?\S+\s+(?:set\s+data\s+)?type\b|\bmodify\s+(?:column\s+)?\w|\bchange\s+(?:column\s+)?\w/i.test(does)) once('retype', `it changes the type of something in ${t}. Add a new column instead.`);
      if (/\bset\s+not\s+null\b/i.test(does)) once('not null', `it makes a column of ${t} required, and the version that is live may leave it empty.`);
      if (/\bdisable\s+row\s+level\s+security\b/i.test(does)) once('rls off', `it turns off the access rules of ${t}.`);
      for (const part of does.split(/,(?![^(]*\))/)) {
        if (/\badd\s+(?!constraint|primary|unique|check|foreign|index|key)/i.test(part) && /\bnot\s+null\b/i.test(part) && !/\bdefault\b|\bgenerated\b/i.test(part)) once('required', `it adds a required column to ${t}. New columns may be empty, or the version that is live cannot save any more.`);
        const fk = part.match(/\badd\s+constraint\b[\s\S]*?foreign\s+key\s*\(([^)]*)\)/i), own = fk && fk[1].split(',').every(c => added.has(bare(c.trim())) || new RegExp(`add\\s+(?:column\\s+)?(?:if\\s+not\\s+exists\\s+)?["\`]?${bare(c.trim())}\\b`, 'i').test(text));
        if (/\badd\s+(constraint|unique|check|primary)\b/i.test(part) && !own) once('constraint', `it puts a new rule on ${t}, and rows that are there or the version that is live may break it.`);
      }
    }
    for (const [re, what] of [['truncate\\s+(?:table\\s+)?NAME', 'it empties'], ['delete\\s+from\\s+NAME', 'it deletes rows from'], ['update\\s+(?:only\\s+)?NAME\\s+(?:as\\s+\\w+\\s+)?set\\s', 'it changes rows that exist in']]) for (const m of all(text, `\\b${re}`)) if (old(m[1])) once(re, `${what} ${bare(m[1])}. A migration adds a place for data, and never touches data that is there.`);
    // The same in the words of the migration tools.
    if (!sql) {
      const verb = text.match(/\b(drop(?:Table(?:IfExists)?|Columns?|Foreign|Unique|Index|IfExists)|remove(?:Column|_column|_columns|_reference)|drop_(?:table|column|index|constraint)|DeleteModel|RemoveField)\b/), rename = text.match(/\b(rename(?:Table|Columns?|_table|_column)|Rename(?:Field|Model))\b/), retype = text.match(/\b(alterColumn|changeColumn|change_column(?!_comment)|alter_column|AlterField)\b|(?:\.alter|->change)\(\)/);
      if (verb) once('drop', `it takes something away (${verb[0]}). Add, never take away.`);
      if (rename) once('rename', `it renames something (${rename[0]}). The version that is live asks for the old name: add a new one instead.`);
      if (retype) once('retype', `it changes something that exists (${retype[0]}). Add a new column instead.`);
      if (!made.size) for (const l of text.split('\n')) if (/\.notNullable\(\)|null:\s*false|nullable\s*=\s*False|allowNull:\s*false/.test(l) && !/default/i.test(l)) once('required', 'it adds a required column. New columns may be empty, or the version that is live cannot save any more.');
    }

    // Who can read and write it?
    const policies = all(text, 'create\\s+policy\\s+(?:"[^"]*"|\\S+)\\s+on\\s+NAME([^;]*)').map(m => ({ table: bare(m[1]), rule: m[2] }));
    for (const p of policies) if (/\((?:\s|\()*true(?:\s|\))*\)/i.test(p.rule) && !/to\s+(service_role|postgres)\b/i.test(p.rule)) {
      const reads = /for\s+select\b/i.test(p.rule), row = access.find(a => bare(a.table) === p.table);
      if (!reads) once(`open ${p.table}`, `anyone may write to ${p.table} (a rule that is always true). Say who may, by their account.`);
      else if (!/\b(everyone|anyone|public|every visitor)\b/i.test((row?.row || []).join(' '))) once(`open ${p.table}`, `anyone may read ${p.table} (a rule that is always true). Say who may, or write in the notes' Access rules that everyone may read it, and why.`);
    }
    for (const t of made) {
      const on = new RegExp(`alter\\s+table\\s+(?:only\\s+)?(?:if\\s+exists\\s+)?(?:["\`]?\\w+["\`]?\\.)?["\`]?${t}["\`]?\\s+(?:enable|force)\\s+row\\s+level\\s+security`, 'i').test(ups.map(u => u.text).join('\n')), row = access.find(a => bare(a.table) === t), file = (row?.where.match(/[\w@()[\]./-]+\.\w+/) || [])[0];
      if (rls && !on) say(`the new table ${t} has no access rules. The browser reaches this database directly, so turn on row level security and say who can read and write it.`);
      else if (!(on && policies.some(p => p.table === t)) && !(file && exists(file)) && !(on && row)) say(`the new table ${t} has no access rules. Say who can read and write it, on the server: in the migration, or in the notes' Access rules with the server file that checks it.`);
    }
  }
  return errors;
}

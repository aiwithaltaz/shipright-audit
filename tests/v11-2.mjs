// 0.11.2: the audit learns the launch stage, reads on-page intent as the owner's decision, keeps a
// Launch checklist apart from the pains, and protects signature elements. From a real run on a waitlist
// page in preview, where "Preview only · signups disabled", a noindex tag and a sailing story on phones
// were all the owner's choices and the first draft listed them as pains.
import { readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, samplePainMap } from '../skills/shipright-audit/scripts/check-stage.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = p => readFileSync(join(root, p), 'utf8');

export function run112(ok) {
  const skill = read('skills/shipright-audit/SKILL.md'), agents = read('AGENTS.md'), tpl = read('skills/shipright-audit/templates/pain-map.md');
  const first = skill.split('\n').filter(l => /^\s{3}(And if you know it:|One question while I start:)/.test(l));
  ok('launch stage: the first message asks it, without a second "One question"',
    first.length === 2 && /four paragraphs, word for word/.test(skill) && /live, in beta, or a preview that hasn't launched yet/.test(agents));
  const said = [
    [/Launch stage, on a `Launch stage:` line/.test(skill), 'SKILL.md Step 0b launch stage'],
    [/Signature elements, on a `Signature elements:` line/.test(skill), 'SKILL.md Step 0b signature elements'],
    [/Intent signals are decisions, not pains/.test(skill) && /Intent signals are decisions, not pains/.test(agents), 'intent signals rule'],
    [/Signature elements stay/.test(skill) && /Signature elements stay/.test(agents), 'signature elements rule'],
    [/From the owner \(chat, <date>\)/.test(skill), 'owner words in chat go to owner-rules.md'],
    [/- Launch stage:/.test(tpl) && /- Signature elements:/.test(tpl) && tpl.indexOf('## Launch checklist') > 0, 'template'],
  ];
  ok('launch stage: SKILL.md, AGENTS.md and the template carry the 4 new rules', said.every(x => x[0]), said.filter(x => !x[0]).map(x => x[1]).join(', ') || `${said.length} rules found`);
  // The gate: a preview needs its Launch checklist; a live app does not.
  const good = samplePainMap();
  const preview = good.replace(/- Launch stage:.*\n/, '- Launch stage: preview (the button says "Preview only")\n');
  ok('launch stage: the gate asks a preview for its Launch checklist, and a live app passes without one',
    check(good).length === 0 && check(preview).some(e => e.includes('Missing section "## Launch checklist"'))
    && check(preview + '\n## Launch checklist\n- Signups: off on purpose now ("Preview only"), on at launch\n').length === 0
    && check(preview + '\n## Launch checklist\nNone: nothing is held back for launch.\n').length === 0);
}

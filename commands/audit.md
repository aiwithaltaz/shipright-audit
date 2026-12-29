---
description: Audit an existing app like an expert Staff Product Designer (read-only) and get a fix pack to paste into your coding tool. Pass a URL, a local index.html, or nothing to audit this project.
argument-hint: "[url or path to index.html] [--deep] [--recheck <earlier audit folder>]"
---

Use the shipright-audit skill to audit this app: $ARGUMENTS

If no target is given, find the app in this project (its index.html, or its dev server command) and audit that.
Follow the skill from Step 0: ask its one question in the first message, then start at once and don't stop until the reply, except for a sign-in, a cost over the limit, a form that reaches a person, or a danger.
Change nothing in the app's code. Write only into this audit's own folder, which setup.mjs prints. The owner gets report.html and fix-pack.md, and a reply of at most 12 lines.

`--deep`: follow the skill's part "Deep" too. `--recheck <earlier audit folder>` (or `--recheck` alone, or the owner asks in plain words what got fixed): follow its part "Re-check".

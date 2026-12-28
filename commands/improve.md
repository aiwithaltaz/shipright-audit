---
description: Plan and design a better version of an app you audited (changes nothing in the app). Researches, plans, and shows 3 redesigned screens next to the current ones. Pass an audit folder, or nothing for the latest audit.
argument-hint: "[audit folder] [--site <url>]"
---

Use the shipright-improve skill to improve this app: $ARGUMENTS

If no audit folder is given, take the latest finished audit of this project (docs/shipright/audits/, or ~/shipright-audits/docs/shipright/audits/). With no audit at all, say so in one line and offer to run /shipright-audit:audit first: never improve without one. An audit from before 0.11 is old: say so and offer a fresh one, and go on only if the owner says so.
Start with the skill's Step 0: your first message says what improve will do and asks which 3 screens matter most, with the 3 that pick-screens.mjs suggests. Then start the research at once. After the UX plan comes the look hunt, and after the layouts 3 directions: calm, bold and a wild card. When the owner turns all 3 down, ask what's off and hunt again, never polish. Never spend credits on an image tool without their yes. Wait for the owner where the skill says wait: the 3 screens, the layout of each, the direction, and the choice per theme.
Change nothing in the app's code. Write everything to this run's own folder, docs/shipright/improve/<YYYY-MM-DD>-<site>/ (plus one line in ~/.shipright/look-log.md at the end), never touching an earlier one or the audit. If this folder is ShipRight's own repo (it holds skills/shipright-audit/), it goes to ~/shipright-audits/docs/shipright/improve/<YYYY-MM-DD>-<site>/ instead: say where in one line.
Improve ends with mockups, before and after pairs, and the owner's choices in decisions.json. Build none of it in the app: the last line says "Paste the plan into your coding tool", as in the skill.

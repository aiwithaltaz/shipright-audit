---
description: Build an approved ShipRight design in your app, one theme at a time. Makes changes in your code, on a new branch, with sample data only. Never pushes, merges or deploys without your yes. Pass an improve folder, or nothing for the latest one.
argument-hint: "[improve folder] [--site <url>]"
---

Use the shipright-build skill to build this design: $ARGUMENTS

If no improve folder is given, take the latest finished one of this project (docs/shipright/improve/, or ~/shipright-audits/docs/shipright/improve/). With none at all, say so in one line and offer to run /shipright-audit:improve first: never build without an approved design. When the app's code is not in the current folder, ask which folder holds it. Never guess between two.
The live app and its real data are never at risk. When a step could touch either, stop and ask. When you cannot tell, treat it as live. Everything of the app runs through the skill's run.mjs, on sample data, with the live address blocked.
Wait for the owner where the skill says wait: the plan ("Shall I start?"), each new mockup, everything under "Needs your yes", and the OK after each theme. Write each yes in decisions.json in the owner's own words. Silence is never a yes.
Build on the branch shipright/<date>, one commit per theme. Never stash, reset or commit the owner's unsaved work.
Build ends with a working local app, before and after pairs and the going-live steps. Push, merge, deploy and the database change are each a question of their own: do none of them as part of building.

# Re-check: what got fixed

1. **A new folder.** Step 0 as usual. The earlier audit's folder is never changed, moved or renamed.
2. **The same screens and widths.** Run `scan.mjs`, and the same walks: copy their plan files from the earlier audit.
3. **Compare.** Execute `node <skill>/scripts/recheck.mjs <url or index.html> --audit <audit> --recheck <earlier audit folder>`. Without `--recheck` it takes the latest earlier audit of the same site. It gives every earlier finding a verdict, **Fixed**, **Partly fixed** or **Still there**, and writes `recheck.md` and `before-after/`, with one side-by-side picture per finding.
4. **Decide what the script could not.** A row that says **Decide** has no measured lead behind it. Open its picture, judge it, and run the command again with `--verdicts "P04=Fixed,P07=Still there"`. Never call something fixed because nothing looked. "after: not reached" stays that way: do not fill it from another screen.
5. **What is new** gets the normal audit, Steps 3 to 7: `findings.json` holds what is still there and what is new, so the new fix pack is only the work that is left.
6. **The reply** starts with "<N> of <M> fixed, <K> new". Then what is still there, then what is new.

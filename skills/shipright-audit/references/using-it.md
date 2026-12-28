# Using the app like a real user

Only after the owner's yes. Stay inside what was asked: at most 3 short test messages that say they are tests ("ShipRight test: please ignore"), and 1 test item. Spend under \$1 or 10 credits, unless the owner named another limit.

## The owner's limits

Write `<audit>/use-limits.json` before you use anything. Keep the owner's own words:

```json
{ "answer": "yes with limits", "owner_words": "yes, but don't generate a video",
  "allowed": ["switches", "settings", "test messages"],
  "held": [{ "action": "generate a video", "match": ["Generate video", "Render"] }],
  "allow_controls": ["Create"],
  "spend": { "usd": 1, "credits": 20 } }
```

- `held`: what the owner ruled out, with the words on the buttons that would do it. The scripts hold every switch and step that matches. Hold the same things by hand.
- `allow_controls`: a Create, Add or New button the owner said you may press.
- `spend`: the most this audit may spend, by unit. A unit the owner did not name keeps the default, 0 forbids it, and a cost in any other unit is held.
- A hold you add yourself, under the audit's own rules, gets `"held_by": "audit", "rule": "<the rule>"`. It is never the owner's limit.
- Read the limits literally. "Don't enter the passcode more than once" allows one fake try. Picking a mode or a tab only shows more of the page: it is not entering a passcode.

## What the scripts do with `--use`

- **Switches and settings:** they flip each one, press Save where the page has it, load the page again, read it, and put it back. What is **not back** you tell the owner at once and list in `left_behind`.
- **Options:** they pick each option once and put the first one back.
- **Code fields:** they type one fake value ("shipright-test") once. Never into an account password, a sign-in code, a card field or an API key.
- **Chat:** one test message, to see whether it moves to its bubble or jumps.
- **Phone fields:** they type a made-up number into an empty one, see whether it formats itself, and empty it again. They never press Enter or Save there.
- **They never touch:** delete or close account; payment, billing or plan; API keys, tokens, secrets, passwords or two-step sign-in; the email address; connecting or disconnecting an integration; sharing; roles or permissions; exporting or deleting data. A switch that acts for other people the moment it is on (it publishes, sends or replies) is left alone too.

## Steps in a walk

- Mark a step the owner said yes to with `"owner_said_yes": true`. It runs once, at 1280, so the app gets 1 test message and not 2. Look at its `*-result.png` pictures at both widths and judge the result.
- **Cost first.** Before a click that spends, the walker reads the cost the app shows. It holds the step when that is over the limit, when no cost or more than one is shown, or when the unit has no limit. Ask the owner the question it prints, and only after their yes add `"cost_ok": "<the owner's words>"` to the step.
- **Create, Add and New** may make the item at once. Press one only when it shows that it opens something, or when the owner allowed it.

`left_behind` lists every test message and item, every switch and setting and whether it is back, every option, and what was spent.

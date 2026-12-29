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

## One test that reaches a person

A booking, an order, a sign-up or a contact form ends with a person on the other side. What comes after the last button (the confirmation, the code, the email, the waiting state) is often the weakest part of an app, so it is worth one real try. It needs its own yes, on top of the yes to use the app.

1. **Walk the form to its last button first,** without pressing it. Judge every step on the way.
2. **Has the owner said "and send one test"?** Go on. If not, ask once, as the last thing on screen, with what is really on the form: "The last step is "Request a stay". May I send one test? The sitter gets it, it says TEST, for one night on <a date far away>. I'd tick the terms. Nothing is paid. Reply yes or no." On no, or with nobody there, name it in `not_seen`.
3. **Mark it as a test** where the other person sees it first: the name ("ShipRight TEST"), and in the notes "TEST from the owner's audit. Please ignore, this is not a real request." Pick a date far away, the smallest amount, and one item, so nobody loses a place. Phone number: 555-0100 to 555-0199 with a real area code. Email: the owner's if they gave one, else `test@example.com`.
4. **Send it once.** Put `"test_send": "<the owner's words>"` on that click in the walk. The walker holds it when nothing filled in says TEST, when the form takes a payment, or when this audit already sent one. Never work around that by hand.
5. **Look at everything after it:** what the confirmation says and whether it tells what happens next, the code or link, a reload, the list of bookings, the same on a phone, changing it and cancelling it.
6. **Then ask what to do with it,** in the reply: "Your test is still there, so you can see it on the other side. Cancel it when you are done." Cancel it yourself only when the owner asked for that.

Auditing the other side too (the admin)? Look for the test there: does it stand out, does it carry everything that was typed, what can be done with it? Approve, decline or cancel only that one test, and only with the owner's yes.

## What to write down

`left_behind` lists every test message and item, every switch and setting and whether it is back, every option, and what was spent.

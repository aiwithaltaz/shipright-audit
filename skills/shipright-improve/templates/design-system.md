# Design system: <app name>

Direction: <the owner's choice, as in decisions.json>. The values live in `tokens.css`. This page says what they are for.

## Type

| Token | Size / line height / weight | For |
|---|---|---|
| `--text-title` | <28px / 1.2 / 650> | <page title> |
| `--text-heading` | <20px / 1.3 / 600> | <section> |
| `--text-body` | <16px / 1.5 / 400> | <body> |
| `--text-small` | <13px / 1.4 / 500> | <labels, dates> |

## Color roles

| Token | Value | For |
|---|---|---|
| `--background` | <value> | <page> |
| `--surface` | <value> | <cards, fields> |
| `--text` | <value> | <body text> |
| `--muted` | <value> | <second-line text> |
| `--border` | <value> | <lines, field borders> |
| `--accent` | <value> | <main action, links> |
| `--success` | <value> | <done> |
| `--warning` | <value> | <careful> |
| `--danger` | <value> | <errors, delete> |
| `--focus` | <value> | <focus ring> |

## Contrast

Worked out with the WCAG formula. Body text 4.5:1 or more, large text and control borders 3:1 or more.

| Pair | Ratio | Needs |
|---|---|---|
| text on background | <ratio> | 4.5:1 |
| muted on surface | <ratio> | 4.5:1 |
| button text on accent | <ratio> | 4.5:1 |
| field border on background | <ratio> | 3:1 |

## Spacing, corners, shadows

| Token | Value | For |
|---|---|---|
| `--space-1` to `--space-6` | <4, 8, 12, 16, 24, 40px> | <gaps and padding> |
| `--radius` | <value> | <cards, fields, buttons> |
| `--shadow` | <value> | <only what floats> |

## Images

Keep one of the two, and take the other out. No pictures: one line, `Images: none, because <reason>`.

Style line: <medium, light, palette, point of view, level of detail. Copied word for word into every prompt>

| File | Job | Where | Desktop | Phone | Text goes | Without it |
|---|---|---|---|---|---|---|
| <welcome-shelf.webp> | <what it does for the user> | <screen and place> | <640 x 400> | <390 x 260, left half> | <beside it> | <a plain cream area, the text stays> |

## Components

Every component on the 3 screens, checked against the audit's `components.md`.

| Component | Where | Parts | States |
|---|---|---|---|
| <Button> | <screens> | <label, icon> | <default, hover, focus, pressed, loading, disabled> |

## Motion

Motion system: references/motion-system.md

| Motion | Where it is used | Tokens |
|---|---|---|
| <Sliding pill> | <sidebar, tabs> | <`--motion-base`, `--ease`> |

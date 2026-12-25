# Build plan: <app name>

Branch: `<shipright/date>`, from `<main branch>`. Nothing goes online by building.
Data: <what the app runs on while it is built, in words the owner knows>
Failed before the start: <build, lint or test problems that were there already, or "nothing">

## Themes

In the order to build. Foundations first, when the themes share something. No Foundations: take the row out.

| # | Theme | What you will see | Screens | Pains | Size |
|---|---|---|---|---|---|
| 1 | Foundations | <what looks different everywhere: colors, buttons, the menu> | <Home, Chat> | none | <small, medium or large> |
| 2 | <the theme's name, as in the plan> | <one line, no code words> | <Home, Chat> | <P01, P02> | <small, medium or large> |

## Needs your yes

Database changes, new packages, new services, sign-in or permissions, anything that costs money. Nothing: write "None".

| What | Theme | Why, and what happens without it |
|---|---|---|
| <Database: a new table for ...> | <theme> | <one line> |

## No mockup yet

Screens a theme touches that the design did not draw. Each gets a quick mockup first. Nothing: write "None".

| Screen | Theme | What changes on it |
|---|---|---|
| <screen> | <theme> | <one line> |

## Waiting for improve

| Theme | Why |
|---|---|
| <a "mockup first" theme> | You wanted to see another mockup first |

## Going live

Filled at the end. Each step has its own yes.

1. <Database change: the file, what it does in one line, a backup first, and to run it before the new version goes live. No database change: take this step out>
2. <Push: what it does in this project, and whether the preview uses the real database>
3. <Merge: what goes live then>

To undo it: <the commit or branch to go back to, and what happens to new data>

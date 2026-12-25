# Database changes

Some themes need a new place for data. The app that is live now keeps running on the same database while you build and while the new version is tried. So a change must be one the old version never notices.

## The rules

1. **Add, never take away.** New tables, or new columns that may be empty. Never drop, rename, retype or empty anything that exists. Never change rows that are there.
2. **The old version keeps working** after the change: it does not know the new column, so the column may be empty or has a value by itself.
3. **A migration file in the project's own style:** its folder, its naming, its tool. No tool: a plain SQL file in a `migrations/` folder.
4. **The way back is in it,** in the project's own form, or at the end of the SQL under a line `-- Way back:`.
5. **Access rules are part of the change:** who can read the new data and who can write it, checked on the server. A new table without them is not done. On a database the browser reaches directly (Supabase), they stand in the database itself.
   **No door around them.** On such a database, a `security definer` function, a view without `security_invoker = true`, and a `grant` to `anon` or `public` let visitors past every rule. Use none of them, or say in the notes' Access rules who may use it and what it checks.
6. **Test it on the local or stand-in data only.** Run it, use the new part, run the way back, and see the old version work.
7. **Never run it on the live database.** Not with a tool, not "just to look". Give the owner the file.
8. **Until it has run, the new code must not break.** It hides the new part, or says it is not set up yet.
9. **It needs its own yes** before you write it (kind `needs yes`, with the word "database" in `about`).

`check-build.mjs` reads the migration files in the branch and fails on: something dropped, renamed, retyped or emptied, rows changed, a required column, a new rule on an old table, no way back, a new table without access rules, a rule that lets anyone write, a door around the rules, and an old migration that was edited.

## Worked example

A chat app, theme "Finding old work": the owner approved a Pin button that keeps a chat on top.

**Ask first,** in the plan, under "Needs your yes":

> Database: a new table for pinned chats. It adds one table and touches nothing that is there. Without it, pins are gone after a reload.

**The file,** `migrations/014_pinned_chats.sql`:

```sql
-- Which chats a person keeps on top of their list.
create table pinned_chats (
  user_id uuid not null references users (id),
  chat_id uuid not null references chats (id),
  pinned_at timestamptz not null default now(),
  primary key (user_id, chat_id)
);

alter table pinned_chats enable row level security;

create policy "people see and change their own pins" on pinned_chats
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Way back:
-- drop table pinned_chats;
```

Why it is safe: the version that is live never asks for this table. The required columns are fine here, because the table is new and empty. Going back loses only the pins.

A database that only the app's own server reaches has no `auth.uid()`. There the check stands in the server's code, on every way in: list, add and remove each filter by the signed-in person. Name that file in the theme's notes, under "Access rules":

| Table | Who reads | Who writes | Where it is checked |
|---|---|---|---|
| pinned_chats | the person who pinned | the person who pinned | `server/pins.js` |

And one test that a second person cannot see or remove the first one's pin.

**The code until it has run:** the list asks for pins. When the table is not there, the list shows without them and the Pin button is hidden. Nothing else changes, and no error is shown.

**What the owner gets,** under "Going live":

> 1. Make a backup of the database first (your host's dashboard, Backups).
> 2. Run `migrations/014_pinned_chats.sql`, before the new version goes live. It adds one table for pinned chats and changes nothing else.
> 3. To undo it: run the last line of the file. Only the pins are lost.

## When the change is not only adding

- **A better name for a column:** keep the old name in the database and show the better one on the screen.
- **Another type:** add a new column next to it and let the code write both. Moving the old values is a job of its own, for later, with its own yes.
- **A required field:** ask for it in the form and in the server's check. The column may still be empty.
- **Nothing fits:** stop and tell the owner what the design needs and what it would put at risk. A smaller version of the theme is often enough.

## An access rule that is open already

You may see that strangers can read or change something in the app as it is. Do not try it on the live app. Stop, and tell the owner at once: what is open, who could reach it, and the smallest fix. It comes before every theme.

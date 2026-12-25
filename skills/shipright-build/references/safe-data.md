# Safe data

The app you build on is live, with real people's data in it. This page says how to build without going near it.
When you cannot tell whether something is live, treat it as live.

## Find out what the app talks to

1. `setup.mjs` prints the names in the env files and whether each leads to this computer (local) or away from it (live). It never shows a value. Do not open an env file yourself: search the code for the names.
2. In the code, look for:
   - database clients and their setup (Supabase, Firebase, Prisma, Drizzle, Mongo, a plain Postgres or MySQL client)
   - `fetch` or `axios` with a full address in the code, and one file that all data calls go through
   - services that act on the world: payments, email, text messages, file storage, AI, webhooks, scheduled jobs
   - commands that touch the database when they run. Look at the `build`, `postinstall` and `dev` scripts for `migrate`, `push` or `seed`
3. Write one line for yourself per thing: what it is, its name in the env, local or live.

An address on this computer can still lead to live data: a tunnel, a proxy, or a copy of the real database. Ask when a port or a script hints at it. Then: `setup.mjs <build> --live-too localhost:5433`. A copy of real data is real data: do not use it.

## Choose the source

| What is there | Use | `--data` |
|---|---|---|
| A local database with sample or seed data | It, started the project's own way | `local` |
| A separate test project on another computer | It, after the owner says it is not the live one | `test`, with `--owner-words` |
| Only the live one | A stand-in on this computer | `stand-in` |
| The app keeps no data | Nothing | `none` |

`--env-file <build>/run.env` holds the addresses to use, under the names the app reads (`API_URL=http://localhost:4010`). It wins over the app's own env files, which you never change. Keys in it are made up. For a test project the owner fills the file in themselves: never ask for a key in the chat.

## Stand-ins

A stand-in is a small local server that answers the app's data calls with sample records in the app's own shape.

- **Keep it in `<build>/stand-in/`,** out of the app's code. Then it cannot ship. The app reaches it through the address in `run.env`.
- **Shape:** read the app's own types, queries and calls. Answer with the same field names, the same kinds of value, and the same errors.
- **Content:** what the mockups show, so `match.mjs` compares like with like. Invented names only.
- **It remembers:** a record that was added is there after a reload, until the stand-in is started again. A form that seems to save and does not proves nothing.
- **States:** a way to ask for an empty list, a slow answer, an error and "no access", for example by which sample account is signed in.
- **Sign-in:** one sample account per role.
- **A client that talks straight to a hosted database** (Supabase, Firebase): first try the vendor's own local version, when its tools are on this computer already. Else answer the few addresses its client calls.
- **When the app has no single address to point elsewhere:** the smallest change is one place that reads the address from the env, with today's address as the value it falls back to. That is a change in the app: put it in the plan.

A server-side SDK that has its address built in (payments, email) is refused by the block. The app must show its normal error for that, and must not crash.

**Not possible?** Stop, and tell the owner in 2 lines why. Then the choices: "A free test project, which you make in about 10 minutes and I fill with samples. Or I build only the parts that need no data."

## The block

`run.mjs` puts 3 layers between the local app and the live one:

1. Every live address in the app's env files is replaced by one that leads nowhere and carries the setting's name.
2. In every Node process it starts, a call or a connection to another computer is refused.
3. In every browser that ShipRight's scripts open, the same. Only web fonts may load.

Each try is written to `<build>/live.jsonl`: the method, the setting's name or the host, and the path. Reading is GET, HEAD and OPTIONS. Everything else counts as a write, and so does a connection whose method cannot be seen. Visit counters and update checks are refused too and counted apart.

The number of writes in the final report must be 0. One that was tried was refused, so nothing happened to the live data, and it still means that something points the wrong way: find it, fix it, then `run.mjs <build> --solved "<what you changed>"`.

What it does not cover:

- **A browser you or the owner open by hand.** The page there can call an address that stands in the page's own code. Use ShipRight's scripts to look at pages. Before the owner tries it, check that the page itself calls no live address: `--live` shows no try from the browser.
- **Other languages.** A server in Python, Ruby, PHP, Go or Java gets layer 1 and not layer 2. Search its code for addresses that do not come from the env, and for a setting that makes the env file win over the process. When there is one, or you cannot tell, do not start that server: use a stand-in for all of it, or ask.
- **Programs that are not Node inside a Node app,** like a database engine. They read the address from the env, so layer 1 covers them, unless the code has an address built in.
- **The install.** It needs the package server, so only layer 1 is on.

## Previews: what does a push do here?

Find out before you ask for a yes to push:

- `setup.mjs` names the host when the project has its file. Look also at the pipeline files (`.github/workflows` and the like): what runs on a push to any branch? A test, a preview, a migration?
- **A preview often uses the real database.** With Vercel, Netlify and the like, a branch gets its own page on the web, and its settings may be the live ones. You often cannot see that from the code. Then ask the owner to look: "In your project's settings, under environment variables: does Preview have its own database address?" No answer: treat it as the real one.
- Say it in the question: "Pushing puts a preview page online. It uses your real database, so anything you try there changes real data. Push it?"
- A preview that uses the real database needs the database change first, or the new part must say that it is not set up yet.
- A pipeline that runs migrations on a push or a merge changes the live database by itself. Say so, and let the owner choose the moment.

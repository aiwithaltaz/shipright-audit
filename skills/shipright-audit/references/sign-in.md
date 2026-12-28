# The app needs a sign-in

- Execute `node <skill>/scripts/login.mjs <url> --audit <audit>` yourself, and tell the owner in one line: "Your app needs a sign-in. A browser window just opened: sign in there (Google works too) and leave it open. It closes by itself when you're in."
- **Never ask for a password, a code or an email in chat, and never type one.** Anything typed in chat is kept in the chat history.
- When the window closed without a sign-in, say so and offer to open it again. **Never open it over and over:** after 2 times, stop, say what you see, and ask before a third try.
- **A public site with the app behind a sign-in is a login wall too.** When the crawl reached only public pages and one of them links to a sign-in page, run `login.mjs` on that page's address.
- `login.mjs` writes `<audit>/signin.json`. From then on every script gets `--audit <audit>` and finds the sign-in there. Nothing else is needed. Never run 2 scripts at once on the same profile: `scan.mjs` takes care of that.
- **Signed out is never silent.** A script that finds itself signed out stops with "The app signed us out (401). Run login.mjs again.", or exits 3 when it happened during the run. Do that, and run the script again. Never go on signed out, and never switch to working by hand without telling the owner why.
- **Sign-in pages on another site are never opened** by any script, and not by you: no link or redirect to a sign-in, consent or permission page on a host that is not the app's own. The scripts write "leads to <host> sign-in, not followed": put that in `not_seen`. Only `login.mjs` goes there, and only the owner signs in.
- In `left_behind`, name `<audit>/.session.json`, `<audit>/signin.json` and the profile folder `~/.shipright/profiles/<site>`. The first and the last hold the owner's sign-in: tell them to delete both.

# When the scripts can't reach the app

For example an app that only the owner's own browser is signed in to.

- Use a browser tool. Visit each screen at 1280 and 390, and save each screenshot in `<audit>/screens/`.
- On each main page paste `<skill>/scripts/analyze-page.js` into the tool's JavaScript runner, followed by `JSON.stringify(SHIPRIGHT_ANALYZE())`, at both widths. On a page that holds a result use `SHIPRIGHT_ANALYZE({ results: true })`. Scroll until content sits under a bar that stays, and run `JSON.stringify(SHIPRIGHT_LAYERS())`.
- Open every safe control yourself: icons, menus, tabs, dialogs. Never press Continue, Next, Submit, Save, Confirm, Create or Generate to see what it does.
- Open 3 to 5 items that already exist and look at them at both widths. Never click inside a result.
- **A dialog that covers a page:** press Escape, then its close button, and OK, Got it or Dismiss only when neither works. Never press Accept, Agree or Continue, and never answer a cookie, consent or terms dialog with its own button: that agrees to something for the owner. Name each one you closed in `left_behind`.
- Without `leads.json` the report can't be made. Give the owner the findings in the chat in the same form: what is wrong, what to do, what must stay, how to check. Say that it ran by hand, and why.
- With no browser at all, look at what you were given and say which widths and screens you did not see.

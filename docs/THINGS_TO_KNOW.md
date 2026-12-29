# Things to know

For whoever works on this app next.

## How a new version goes out
1. Change the version in `package.json` and `package-lock.json`, then push to `main`.
2. GitHub builds it, installs it on a Windows computer, opens it and checks that saved work stays. It becomes an early version that testers do not get.
3. Run the **Send to testers** workflow with that version number. Then the download link and the update pop-up give it to everyone. The same workflow can take a bad version away.

## What must never break
- Saved work lives in `%APPDATA%\Kindprep Beta`. Never move it, rename a saved setting or reset a value. New settings only add defaults.
- Nothing may stop a call in the middle.
- Numbers are sent only for the groups a person turned on. The rules are in `src/main/collect.js`, with tests in `test/collect.test.js`. If you add a number, add it to the data question and to `PRIVACY.md` in the same change.
- Bringing back old work must never bring back an old yes to sharing (`src/main/restore.js`).
- If the terms change in a way that matters, change `TERMS` in `src/renderer/guide.js`, so people are asked again.

## Kinds of calls
`mode` in the settings is `interview-practice`, `sales` or `everyday`. It changes what the AI is told (`systemBlocks`) and the report (`reportRules`), both in `src/main/claude.js`. Only interviews have an interview to pick.

## Outside services
- **PostHog** gets the numbers. Its key in `src/main/collect-config.json` is public by design and can only add numbers.
- **Email sign-up** stays hidden until `newsUrl` in that file has a web address.
- **Google sign-in** stays hidden until the repository has the `KINDPREP_GOOGLE_CLIENT_ID` variable and the `KINDPREP_GOOGLE_CLIENT_SECRET` secret.

## Tests
- `npm test` runs the quick ones.
- `test/e2e/run.sh call.js` opens the real app with pretend servers. The others are `setup`, `break`, `restore`, `news`, `cloud`, `share`, `stuck`, `data` and `calltypes`. They never send anything to the real services.

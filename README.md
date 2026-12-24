# Kindprep

Kindprep is a Windows app that helps you get ready for interviews and feel calm in them. You practice out loud, get one clear thing to fix, and keep answers in your own words. In a call where everyone agrees, it can show those answers as captions on your screen.

**This is a beta.** It is free, and it can have bugs. Thank you for testing it.

## Download

**[Download Kindprep for Windows](https://github.com/HannaJHu/kindprep-download/releases/latest/download/Kindprep-Setup.exe)**

You need Windows 10 or 11.

1. Open the file you downloaded.
2. Windows may say "Windows protected your PC". This shows because the app is new and not signed yet. Click **More info**, then **Run anyway**. Only do this if you got the file from this page.
3. Kindprep opens and walks you through setup. It takes about 10 minutes.

New versions install by themselves when you close the app.

## What you need

- **One AI key.** Groq is free to start. Claude writes the best answers and costs about 1 cent each. You pay the AI company, never Kindprep. The app stops at $2 a day unless you change that.
- **Speech-to-text.** Deepgram gives new accounts $200 of free credit. You can also use the free one that runs on your laptop.
- **Headphones**, so your mic does not pick up the other person.

The setup guide has a link for each one.

## Your privacy

Kindprep has no server and no accounts. Your calls and notes stay on your laptop, but the app sends sound and words to the AI companies you choose. Please read [the privacy page](PRIVACY.md) first.

## Use it fairly

Tell everyone on a call before you use Kindprep, and only go on if they agree. In some places, such as California, that is the law. Many employers and schools do not allow live AI help. If you are not sure, only use it to practice.

## Found a problem?

Open an [issue](https://github.com/HannaJHu/kindprep-download/issues). Say what you clicked, what you expected, and what happened. In the app, **Settings, Help, Copy diagnostics** gives you a short report you can paste. Never post your keys, call words or private things. For a security problem, please see [SECURITY.md](SECURITY.md).

## For developers

You need Node.js 22.

```
npm install
npm test
npm start
```

The app is made with Electron. `src/main` has the app logic, `src/renderer` has the screens, and `test` has the tests.

## License

[MIT](LICENSE). Other people's work inside the app is listed in [THIRD_PARTY.md](THIRD_PARTY.md).

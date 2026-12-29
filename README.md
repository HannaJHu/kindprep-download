# Kindprep

Kindprep is a Windows app that helps you get ready for interviews and feel calm in them. You practice out loud, get one clear thing to fix, and keep answers in your own words. In a call where everyone agrees, it can show those answers as captions on your screen.

**This is a beta.** It is free, and it can have bugs. Thank you for testing it.

![The Practice page, with a question and a Start answering button](docs/img/practice.png)

![The Home page, with the short setup list](docs/img/home.png)

## Download

For Windows 10 or 11 laptops. It does not work on a Mac, Chromebook or phone.

**[Download Kindprep Beta for Windows](https://github.com/HannaJHu/kindprep-download/releases/latest/download/Kindprep-Setup.exe)**

1. Click the download link. If your browser says the file is not common, click the three dots next to it, then **Keep**, then **Keep anyway**.
2. Open the file. If a blue box says Windows protected your PC, click **More info**, then **Run anyway**. This shows because Windows does not know this new app yet. Only do this if you got the file from this page.
3. Kindprep opens and walks you through setup. It takes 5 to 10 minutes. Later, type **Kindprep Beta** in Windows search to open it.

New versions install by themselves when you close the app.

## Try this first

1. Finish the setup guide. If you got a **code** with this link, type it there and you need no keys. In a hurry? You can skip the AI key and still practice, with a simpler check.
2. Open **Practice out loud** and answer one question.
3. Read the one thing to fix, and try again.

For a practice call you need another person, like a friend on Zoom.

Using it for sales or everyday calls? Pick that in setup, then write your products, prices and common questions in **My facts**. Tell everyone on the call first.

## What you need

**Got a code? You only need headphones.** The code gives you free minutes with Claude and Deepgram. When they run out, or if you have no code, use your own keys.

- **One AI key.** Groq is free to start. Claude writes the best answers and costs about 1 cent each. You pay the AI company, never Kindprep. At $2 a day the app stops using paid AIs until tomorrow, unless you change that. Groq keeps working. Gemini counts as paid, even with a free key.
- **Speech-to-text.** Deepgram gives new accounts $200 of free credit. You can also use the free one that runs on your laptop.
- **Headphones**, so your mic does not pick up the other person.

The setup guide has a link for each one. The free choices, Groq and the speech-to-text on your laptop, are enough to start. You can practice before you have a key, too.

## Your privacy

Kindprep has no accounts. If you use a free minutes code, your words and sound pass through our small server on the way to the AI, and it does not save them. Your calls and notes stay on your laptop, but the app sends sound and words to the AI companies you choose. The app also asks if we may see a few numbers about how you use it. Nothing is sent unless you say yes. Please read [the privacy page](PRIVACY.md) and [the beta terms](TERMS.md) first. You must be 18 or older.

![The data question, with Don't allow, Choose and Allow all](docs/img/data-choice.png)

## Use it fairly

Tell everyone on a call before you use Kindprep, and only go on if they agree. In some places, such as California, that is the law. Many employers and schools do not allow live AI help. If you are not sure, only use it to practice.

## Tell us how it went

Good or bad, it helps. [Fill in this short form](https://github.com/HannaJHu/kindprep-download/issues/new?template=story.yml). You need a free GitHub account, and what you write is public. If a friend sent you Kindprep, you can also just tell them. In the app, **Settings, Help, Share my stats** makes a short list of numbers you can copy to them. You see it all first.

## Found a problem?

Open an [issue](https://github.com/HannaJHu/kindprep-download/issues). Say what you clicked, what you expected, and what happened. In the app, **Settings, Help, Copy diagnostics** gives you a short report you can paste. Never post your keys, call words or private things. For a security problem, please see [SECURITY.md](SECURITY.md).

## For developers

You need Node.js 22.

```
npm install
npm test
npm start
```

The app is made with Electron. `src/main` has the app logic, `src/renderer` has the screens, and `test` has the tests. [Things to know](docs/THINGS_TO_KNOW.md) explains how versions go out.

## License

[MIT](LICENSE). Other people's work inside the app is listed in [THIRD_PARTY.md](THIRD_PARTY.md).

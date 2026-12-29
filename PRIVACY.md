# Kindprep privacy

Last updated December 29, 2026

Kindprep is a free test version for Windows. This page says what happens to your information.

## The short version

- Kindprep has no accounts. The maker of Kindprep does not get your calls, notes or keys.
- If you use a **free minutes code**, your words and sound pass through Kindprep's small server on the way to the AI. It does not save them. If you use your own keys, nothing passes through it.
- If you say yes, a few numbers about how you use the app go to its makers. This is off until you turn it on.
- Kindprep sends information to other companies so it can work. You use your own keys with them.
- If you pick the free hearing, sound stays on your laptop. If you pick Deepgram, the sound of **both sides** of a call goes to Deepgram.
- The words from a call, and facts about you, go to the AI companies you added keys for.
- What you save sits on your laptop as plain files. Only your keys and your Google sign-in are encrypted.
- If **you** choose to sign in with Google, a copy of your work also goes into your own Google Drive. This is off until you sign in.
- You can delete calls, keys, interviews or everything inside the app.

## What stays on your laptop

Kindprep keeps its files in `%APPDATA%\Kindprep Beta`.

| What | Encrypted |
|---|---|
| Your keys, and your Google sign-in if you use it | Yes, by Windows |
| Your name, facts, resume, voice samples (as text) and settings | No |
| Calls, with the words of both sides, answers and reports | No |
| Interviews, questions, answers, practice words, stories, and notes about interviewers | No |
| Files and pictures you add, and your page photos | No |
| Claude chats you bring in, and the search list for them | No |
| Calendar files you make | No |
| Money spent and speed numbers | No |

Anyone who can open your Windows account can read the files that are not encrypted.

Kindprep does not save the sound of your calls. It saves the words. It does not save the pictures from Answer about screen, but it saves the answer.

## What is sent to other companies

### Deepgram turns speech into words

It gets the sound of your mic and your speakers during a call, so it gets the other people too. It gets your voice when you practice or record a sample. It also gets a list of words to listen for, which can include your name, the company and the interviewer's name.

To stop this, open Settings, then Calls and audio, and pick **On this laptop** for speech-to-text.

### AI companies write the answers

Kindprep can use **Anthropic** (Claude), **OpenAI** (ChatGPT), **Google** (Gemini) and **Groq**. A company gets nothing unless you add its key. If one AI fails during a call, Kindprep tries the others you have keys for. To stop that for answers, set the backup AI to None in Settings. Short hints and some extras still use the free AIs first, if you added their keys.

They can get this.

- **During a call.** What both sides said, plus your facts, voice samples, notes and saved answers. If you brought in Claude chats or folders, the pieces that match the question go too. In hands-free mode this happens by itself when Kindprep hears a question.
- **After a call.** The words of the call, for the report and for Learn from my calls. Both are on when you install the app.
- **When you practice.** Your spoken answer as words, the question, and your facts, to give you feedback and follow-up questions.
- **When you ask about past calls.** Your question and the matching parts of old calls. The app may also use old call words to sort out who said what.
- **When you prepare.** Your facts, resume, stories, notes, the job post, and the interviewer's name and title.
- **When you click Draft it from my files and chats.** A large part of the Claude chats and files you added.
- **When you use Answer about screen.** One picture of the screen. It can also take one when you ask for an answer and the question is about something on the screen. Close private things first.
- **When you add a picture or file.** So the AI can read it.
- **When the app opens.** Your key only, to see which AI models it can use.

**Free Gemini keys.** Google may use what you send with a free key, and people may read it. Do not use a free Gemini key for real calls, your resume or private things.

### Free minutes, only if you type a code

Some versions let you type a code that a friend gave you. Then you need no keys. Older versions do not have this.

- **How it works.** What you say, write and show goes to Kindprep's small server. It adds our keys and passes everything straight on to **Anthropic** (Claude) and **Deepgram**. The answers come back the same way.
- **What the server keeps.** A scrambled copy of your pass, when you typed the code, how many minutes it had, how much is used, and when you were last on a call. It never saves or logs your words, sound or pictures. It does not know your name or email.
- **Wrong codes.** To stop guessing, it counts tries from each internet address for about an hour. The address is scrambled first.
- **Cloudflare** runs the server for us, so it handles your internet address and the data on its way through. Anthropic and Deepgram get the data under our accounts, and their own rules say how long they keep it.
- **To stop**, open Settings, then Keys, and hold **Remove free minutes**. That deletes what the server keeps about your pass. Delete everything does this too, if you are online.

### GitHub sends updates

Kindprep asks GitHub for new versions when it opens and every six hours. The free speech-to-text download also comes from GitHub. GitHub can see your internet address. Your calls and notes are not sent there.

### Google Calendar

If you click to add an interview to Google Calendar, your browser opens Google with the details filled in. This only happens when you click.

### Google Drive, only if you sign in

You can sign in with Google to keep a copy of your work online. This is off until you turn it on in Settings, Help.

- **What is saved.** Your interviews, answers, facts, resume, voice samples (as text), files, pictures, page photos, settings, Claude chats you brought in, and your calls and reports. Calls hold the words of **everyone** on the call.
- **What is not saved.** Your AI keys, your Google sign-in, and the speech model.
- **Where it goes.** Into a hidden folder in your own Google Drive that only Kindprep can open. It uses your Drive space. The maker of Kindprep cannot see it. Kindprep cannot see your other Drive files.
- **Is it locked?** Google encrypts it on its computers. Kindprep does not add its own lock, so Google's privacy rules apply.
- **When it saves.** About a minute after Kindprep opens, then every ten minutes if something changed. Never during a call. It keeps up to ten copies for each computer.
- **How to stop.** Click Sign out in Settings, Help. The online copy stays until you delete it.
- **How to delete it.** Hold Delete my online copy in Settings, Help. This deletes the copies from all your computers and signs you out.

Each company has its own rules for how long it keeps what it gets. Kindprep cannot delete what they have. Please read their privacy pages.

### The Right Ctrl key

So you can tap Right Ctrl in any app, Kindprep listens for that key across Windows. It ignores every other key and saves none of them. You can turn it off in Settings, Shortcuts and screen help.

### PostHog and Kit, only if you say yes

These are new. Older versions do not have them. Both are off until you turn them on.

**PostHog keeps what you let us see.** Kindprep asks you once. You can say no, or pick any of these.

| Choice | What is sent |
|---|---|
| How much I use it | How many practice answers, practice calls, real calls and days, if you finished setup, and the setup step where you stopped |
| If it helps me | If you came back within a week and after a week, and how many filler words you say in 100 words |
| What I set up | Which AI companies you added keys for, and which speech-to-text you use |
| Problems | Your Kindprep version, and how many errors it had lately |

- A short message goes out only when one of these changed, ten times a day at most. It never starts during a call. Your name, email, words, answers, calls, files and keys are never sent.
- It has a random code, so we can tell that two messages came from the same laptop.
- PostHog sees your internet address when a message arrives, like any website does. We tell it not to work out your location.
- **To stop**, open Settings, Help, and click **Stop sharing**. Nothing more goes out.
- **To delete what was sent**, click **Delete what was sent** there. It copies your random code. Send the code to the friend who gave you Kindprep. They can then see which numbers were yours, and will use the code only to delete them. Never post the code on GitHub.
- Do that before you delete everything on your laptop, because the code goes too.
- Your choice stays on this laptop. If you bring back old work, an old choice does not come back with it.
- We keep the numbers until you ask us to delete them or the test ends.

**Kit keeps your email, if you sign up.** We use it for big updates and a few short surveys, including what you would pay for Kindprep. The sign-up page opens in your browser, so the app never sees your email. Kit may record when an email is opened or a link is clicked. Every email has a link to stop.

## What we do not do

- We do not sell your information.
- We do not show ads.
- We do not track how you use the app unless you turn it on. **Share my stats** in Settings, Help makes a short list of numbers, like how many answers you practiced. It shows you the whole list first, and it goes nowhere unless you copy it and send it yourself. The Help page can copy a list of app facts for you. It goes nowhere unless you paste it.

## Things you can turn off

| Setting | What stops |
|---|---|
| Speech-to-text on this laptop | Call sound to Deepgram |
| Answer by itself when they ask a question | Answers you did not ask for |
| Live coach nudges **and** After-call report (turn off both) | Checks of your answers during a call |
| Show my next point when I pause | Short hints while you speak |
| After-call report | Sending the whole call for a report |
| Learn from my calls | The study of your call after it ends |
| Screen help | Pictures of your screen |
| Get follow-up answers ready | Extra AI requests after each answer |

## How to delete your information

- **One call.** Open Call reports, open the call, and hold Delete.
- **One key.** Open Settings, then Keys, and hold Remove key.
- **Your online copy.** Open Settings, then Help, and hold Delete my online copy.
- **Everything on this laptop.** Open Settings, then Help, and hold Delete everything. Kindprep closes, deletes its files and opens again empty. An online copy is separate, so delete that first.

Things you saved in other places, like PDFs in Documents, stay there. So do your accounts and keys on each company's website.

**Removing the app does not delete your files.** Use Delete everything first.

## Tell people before you use it

Some places, such as California, need **everyone** on a call to agree first. The other people may live somewhere with different rules than you. Tell them an AI app is listening, turning the call into words, and helping you with answers. If anyone says no, do not use it on that call.

Many employers and schools do **not** allow live AI help in interviews, tests or class work. Ask first. If you are not sure, only use Kindprep to practice.

Kindprep hides its captions from screen sharing when you first install it. That does not make it okay to use in secret. You can turn this off in Settings, Shortcuts and screen help.

## Not for emergencies or advice

Kindprep can be wrong. It does not give medical, legal or money advice. If you say or type that you may hurt yourself, it shows you a helpline. That check runs on your laptop and is not saved or sent to the maker.

## Changes and questions

If this page changes, the date at the top changes. Questions go to the [Issues page](https://github.com/HannaJHu/kindprep-download/issues). Anyone can read what you post there, so never post keys, call words or private things.

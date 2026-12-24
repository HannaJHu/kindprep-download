# Kindprep privacy

Last updated December 24, 2026

Kindprep is a free test version for Windows. This page says what happens to your information.

## The short version

- Kindprep has no server and no accounts. The maker of Kindprep does not get your calls, notes or keys.
- Kindprep sends information to other companies so it can work. You use your own keys with them.
- During a call, the sound of **both sides** goes to Deepgram, unless you pick free speech-to-text on your laptop.
- The words from a call, and facts about you, go to the AI companies you added keys for.
- What you save sits on your laptop as plain files. Only your keys are encrypted.
- You can delete calls, keys, interviews or everything inside the app.

## What stays on your laptop

Kindprep keeps its files in `%APPDATA%\Kindprep`.

| What | Encrypted |
|---|---|
| Your keys | Yes, by Windows |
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

Kindprep can use **Anthropic** (Claude), **OpenAI** (ChatGPT), **Google** (Gemini) and **Groq**. A company gets nothing unless you add its key. If one AI fails during a call, Kindprep tries the others you have keys for. To stop that, set the backup AI to None in Settings.

They can get this.

- **During a call.** What both sides said, plus your facts, voice samples, notes and saved answers. In hands-free mode this happens by itself when Kindprep hears a question.
- **After a call.** The words of the call, for the report and for Learn from my calls. Both are on when you install the app.
- **When you prepare.** Your facts, resume, stories, notes, the job post, and the interviewer's name and title.
- **When you click Draft it from my files and chats.** A large part of the Claude chats and files you added.
- **When you use Answer about screen.** One picture of the screen. It can also take one when you ask for an answer and the question is about something on the screen. Close private things first.
- **When you add a picture or file.** So the AI can read it.
- **When the app opens.** Your key only, to see which AI models it can use.

**Free Gemini keys.** Google may use what you send with a free key, and people may read it. Do not use a free Gemini key for real calls, your resume or private things.

### GitHub sends updates

Kindprep asks GitHub for new versions when it opens and every six hours. The free speech-to-text download also comes from GitHub. GitHub can see your internet address. Your calls and notes are not sent there.

### Google Calendar

If you click to add an interview to Google Calendar, your browser opens Google with the details filled in. This only happens when you click.

Each company has its own rules for how long it keeps what it gets. Kindprep cannot delete what they have. Please read their privacy pages.

## What we do not do

- We do not sell your information.
- We do not show ads.
- We do not track how you use the app. The Help page can copy a list of app facts for you. It goes nowhere unless you paste it.

## Things you can turn off

| Setting | What stops |
|---|---|
| Speech-to-text on this laptop | Call sound to Deepgram |
| Answer by itself when they ask a question | Answers you did not ask for |
| Live coach nudges | Checks of how you are speaking during a call |
| After-call report | Sending the whole call for a report |
| Learn from my calls | The study of your call after it ends |
| Screen help | Pictures of your screen |
| Get follow-up answers ready | Extra AI requests after each answer |

## How to delete your information

- **One call.** Open Call reports, open the call, and hold Delete.
- **One key.** Open Settings, then Keys, and hold Remove key.
- **Everything.** Open Settings, then Help, and hold Delete everything. Kindprep closes, deletes its files and opens again empty.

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

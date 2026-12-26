<a href="https://ar7ti.github.io/savepoint/"><img src="site/shots/cover.jpg" alt="Savepoint: pick up where you left off" width="100%"></a>

# Savepoint

An app for Windows and Mac that keeps one main step in front of you, counts your work time and starts the diary by itself. Free, and it works without an account.

<a href="https://github.com/Ar7ti/savepoint/releases/latest/download/Savepoint-Setup.exe"><img src="https://img.shields.io/badge/Download_for_Windows-ff8a45?style=for-the-badge" alt="Download for Windows"></a>
<a href="https://github.com/Ar7ti/savepoint/releases/latest/download/Savepoint.dmg"><img src="https://img.shields.io/badge/Download_for_Mac-ff8a45?style=for-the-badge" alt="Download for Mac"></a>
<a href="https://ar7ti.github.io/savepoint/"><img src="https://img.shields.io/badge/Try_it_in_the_browser-121214?style=for-the-badge" alt="Try it in the browser"></a>

## What it does

- **One main step.** Open the app and see what to do now and where you stopped last time. *Start working* opens your apps, files and links; a goal can have its own set.
- **Time without a timer.** It counts while a work app is in front and you are at the computer. After three idle minutes it stops.
- **Hours of practice.** Write down the minutes you put into your craft. The home screen shows the total, and every 100 hours is a level.
- **A diary that starts itself.** App time, finished steps and git commits are already there. You add what went well and what didn’t.
- **One line over everything.** `Ctrl+Shift+Space` from any app: type `done` to close the step, `Enter` to keep a thought for later, `Ctrl+Enter` to add a step, `Shift+Enter` to write in the diary. On a Mac it is `Cmd` instead of `Ctrl`.
- **Goals in the sidebar.** Every goal sits in the sidebar with its progress; tick off a step and the next one becomes the main step.
- **Claude, if you want it.** Connect your own Claude app and it helps you plan goals and review your week. Everything it writes can be undone.

<table>
<tr><td width="50%"><img src="site/shots/today.webp" alt="Home screen: yesterday’s note and one main step"><br><b>Today</b></td><td width="50%"><img src="site/shots/goals.webp" alt="Goals: a goal with its steps"><br><b>Goals</b></td></tr>
<tr><td width="50%"><img src="site/shots/diary.webp" alt="Diary: a notebook spread with ruled pages"><br><b>Diary</b></td><td width="50%"><img src="site/shots/path.webp" alt="My path: hours, streak and a year of activity"><br><b>Path</b></td></tr>
</table>

## How it works

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#121214","primaryTextColor":"#ededee","primaryBorderColor":"#ff8a45","lineColor":"#a0a0a8","edgeLabelBackground":"#121214","fontSize":"15px"}}}%%
flowchart LR
  apps["App in front<br/>+ activity"] --> time["Work time"]
  git["Local git log"] --> diary
  line["Ctrl+Shift+Space"] --> later["For later"]
  line --> diary["Diary"]
  line --> steps["Goals and steps"]
  time --> diary
  claude["Your Claude app"] <-->|"local pipe"| steps
  steps --> data[("On your computer")]
  later --> data
  diary --> data
  data <-.->|"only if you sign in"| drive[("Your Google Drive")]
```

Savepoint has no server. Notes stay in `%APPDATA%\Savepoint` on Windows and in `~/Library/Application Support/Savepoint` on a Mac. If you sign in with Google, a copy goes to a hidden app folder in your own Drive. Only the name of the app in front is read, never what is in its window. More in the [privacy policy](https://ar7ti.github.io/savepoint/privacy/).

## Install

**Windows 10 and 11.** Download [Savepoint-Setup.exe](https://github.com/Ar7ti/savepoint/releases/latest/download/Savepoint-Setup.exe) and run it. Windows may warn about an unknown publisher, because the app has no paid signature yet: click **More info**, then **Run anyway**.

**macOS 13 or later, Apple silicon and Intel.** Download [Savepoint.dmg](https://github.com/Ar7ti/savepoint/releases/latest/download/Savepoint.dmg), open it and drag Savepoint to Applications. The app has no paid Apple signature yet, so macOS blocks the first launch:

1. Open Savepoint and click **Done** in the warning, not **Move to Trash**.
2. Go to **System Settings**, **Privacy & Security**, scroll down to **Security** and click **Open Anyway**. The button stays there for about an hour.
3. Confirm with your Mac password. If macOS asks once more, click **Open**. From now on it opens like any other app.

On a Mac, commits are read only from repositories outside Desktop, Documents, Downloads, Pictures and Movies, so that macOS does not ask for access to them.

## Run from source

You need Windows or a Mac, and [Node.js](https://nodejs.org).

```
git clone https://github.com/Ar7ti/savepoint
cd savepoint
npm install
npm start
```

`npm run connector` followed by `npm test` runs the tests. `npm run dist` builds the Windows installer into `dist`, `npm run dist:mac` builds the Mac disk image on a Mac.

<details>
<summary>Google sign-in in your own build</summary>

Everything works without an account. The sign-in key is not in this repository, so for sync you need your own:

1. In [Google Cloud Console](https://console.cloud.google.com) create a project and enable the Google Drive API.
2. In Google Auth Platform fill in Branding and pick External in Audience.
3. In Data Access add the scope `https://www.googleapis.com/auth/drive.appdata`.
4. In Clients create a **Desktop app** client and download its JSON.
5. In Savepoint click *Set up Google sign-in* and choose that file, or save it as `google.json` in the project root before you build.

</details>

## Inside

Electron with plain HTML, CSS and JavaScript, no framework.

| Path | What is there |
| --- | --- |
| `main.js` | windows, the island, files, sync |
| `work.js`, `native/fg.c` | time tracking, the quick line, which app is in front |
| `google.js`, `news.js`, `git.js` | sign-in and Drive, news, commits |
| `claude.js`, `connector/` | the Claude connection (MCP extension) |
| `ui/app.js`, `ui/merge.js` | screens, data and rules |
| `ui/art/`, `ui/fonts/` | the icon and the bundled fonts |
| `art/` | Blender scripts for the icon and the earlier scenes |
| `test/`, `.github/workflows/mac.yml` | tests, and the Mac build with a check that opens the built app |
| `site/` | the website; its demo runs the same `ui/` with made-up data |

<p align="center">
  <a href="https://ar7ti.github.io/savepoint/"><img src="site/shots/cover.jpg" alt="Savepoint: open and continue" width="100%"></a>
</p>

<h1 align="center">Savepoint</h1>

<p align="center">
  A Windows app that remembers where you left off, why it matters and what comes next.<br>
  It tracks your time and fills in the diary by itself.
</p>

<p align="center">
  <a href="https://github.com/Ar7ti/savepoint/releases/latest/download/Savepoint-Setup.exe"><img src="https://img.shields.io/badge/Download_for_Windows-ff7a2f?style=for-the-badge" alt="Download for Windows"></a>
  <a href="https://ar7ti.github.io/savepoint/"><img src="https://img.shields.io/badge/Website-1b2430?style=for-the-badge" alt="Website"></a>
</p>

<img src="site/shots/today.webp" alt="Home screen: a campfire by the lake, yesterday’s note and one main step" width="100%">

## What it does

- **One main step.** Open the app and see what to do now. *Start working* opens your work apps.
- **Time without a timer.** It counts while a work app is in front and you are at the computer. After three idle minutes it stops.
- **A diary that starts itself.** App time, finished steps and git commits are already there. You add what went well and what didn’t.
- **One line over everything.** `Ctrl+Shift+Space` from any app: type `done` to close the step, `Enter` to write to the diary, `Ctrl+Enter` to add a step.
- **Goals as routes.** Steps climb a mountain, and you see how far you have come.
- **Claude, if you want it.** Connect your own Claude app and it helps you plan goals and review your week. Everything it writes can be undone.

| Goals | Diary |
| --- | --- |
| <img src="site/shots/goals.webp" alt="Goals: steps on a route up a mountain"> | <img src="site/shots/diary.webp" alt="Diary: an open notebook on a desk"> |

<img src="site/shots/path.webp" alt="My path: hours, streak and a year of activity" width="100%">

## How it works

```mermaid
flowchart LR
  apps["App in front<br/>+ activity"] --> time["Work time"]
  git["Local git log"] --> diary
  line["Ctrl+Shift+Space"] --> diary["Diary"]
  line --> steps["Goals and steps"]
  time --> diary
  claude["Your Claude app"] <-->|"local pipe"| steps
  steps --> data[("On your computer")]
  diary --> data
  data <-.->|"only if you sign in"| drive[("Your Google Drive")]
```

Savepoint has no server. Notes stay in `%APPDATA%\Savepoint`. If you sign in with Google, a copy goes to a hidden app folder in your own Drive. Only the name of the app in front is read, never what is in its window. More in the [privacy policy](https://ar7ti.github.io/savepoint/privacy/).

## Install

Download [Savepoint-Setup.exe](https://github.com/Ar7ti/savepoint/releases/latest/download/Savepoint-Setup.exe) and run it. Windows may warn about an unknown publisher, because the app has no paid signature yet: click **More info**, then **Run anyway**.

## Run from source

You need Windows and [Node.js](https://nodejs.org).

```
git clone https://github.com/Ar7ti/savepoint
cd savepoint
npm install
npm start
```

`npm run connector` followed by `npm test` runs the tests. `npm run dist` builds the installer into `dist`.

<details>
<summary>Google sign-in in your own build</summary>

Everything works without an account. The sign-in key is not in this repository, so for sync you need your own:

1. In [Google Cloud Console](https://console.cloud.google.com) create a project and enable the Google Drive API.
2. In Google Auth Platform fill in Branding and pick External in Audience.
3. In Data Access add the scope `https://www.googleapis.com/auth/drive.appdata`.
4. In Clients create a **Desktop app** client and download its JSON.
5. In Savepoint click *Set up Google sign-in* and choose that file, or save it as `google.json` in the project root before `npm run dist`.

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
| `ui/scene.js`, `ui/art/` | the live WebGL scene and its renders |
| `art/` | Blender scripts for the lake, the mountain and the desk |
| `site/` | the website |

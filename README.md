# CompTIA Cert Prep

A study site for Mr. Flauto's CompTIA classes: build-your-own **flashcard decks** and **practice tests** filtered by textbook unit/lesson or by exam objective, with instant feedback that points to the exact CertMaster reading section. A+ Core 2 and Network+ also have **Command line**, a typed command drill: the student types the command a task asks for, and a right one prints its output.

Live now: **A+ Core 1 (220-1201)**, **A+ Core 2 (220-1202)**, **Network+ (N10-009)**, and **Security+ (SY0-701)**. Planned: Security+ SY0-801.

It works on phones and computers, in light or dark mode (the sun/moon button in the header).

Content so far: all of A+ Core 1, Units 2.0 to 10.0 (679 questions, 429 flashcards); Unit 1.0 is not on the exam. Network+: all of it, Units 1.0 to 14.0 (2109 questions, 714 flashcards, and 75 Command line commands, 25 of them extra, with a command bank, 18 of them with help off). Security+: all of it, Units 1.0 to 16.0 (1170 questions, 767 flashcards), flagged for Mr. Flauto's revision. A+ Core 2: all of it, Units 11.0 to 22.0 (1440 questions, 678 flashcards, and 77 Command line commands with a command bank, 19 of them with help off).

## Test it on this computer

1. Double-click **`serve.cmd`** in this folder. A window opens and your browser goes to **http://localhost:8080/**.
2. Keep that window open while testing. Edit any file, then refresh the browser to see the change.
3. Press **Ctrl+C** in the window to stop.

Other port: `serve.cmd -Port 5500`. Nothing needs to be installed: the server is a small PowerShell script (`tools/serve.ps1`) that only this computer can reach.

Teacher pages while the server runs:

- **Content check:** http://localhost:8080/tools/validate.html (errors, warnings, and coverage by objective and lesson)
- **Quote helper:** http://localhost:8080/tools/quotes.html (optional: adds a line from the reading to a question; Chrome or Edge saves straight into the file)
- **Draft preview:** add `?drafts=1` to any page URL to see questions and commands marked `"status": "draft"`
- **Command line preview:** http://localhost:8080/commands.html?exam=network-plus&drafts=1 (with `?drafts=1` the tool also opens for an exam whose `commandUnits` in `data/exams.json` is not set yet)
- **Test data:** the preview server `study-site-fixture` (`.claude/launch.json`) serves ports 8091 to 8095, each with the fake Command line data of one folder of `tools/test-data` (its README lists the ports)

> Opening `index.html` by double-clicking it will not work: browsers block the site's scripts on `file://` pages. Always use `serve.cmd`.

## Folder map

| Path | What it is |
|---|---|
| `index.html`, `flashcards.html`, `practice.html`, `commands.html` | The four student pages (`commands.html` is Command line, only for an exam with `commandUnits` in `data/exams.json`) |
| `assets/css/site.css` | All styles (course colors, light and dark mode, phone layout) |
| `assets/js/pages/` | Page logic: home, flashcards, practice test, command line |
| `assets/js/lib/` | Shared code: content loading, taxonomy trees, saved progress, light/dark toggle, validator rules, the command matcher |
| `assets/js/theme-init.js` | Tiny script that sets light or dark before the page draws |
| `data/exams.json` | Every exam and its status |
| `data/a-plus-core-1/`, `data/a-plus-core-2/`, `data/network-plus/`, `data/security-plus/` | Each exam's objectives, units, and question and flashcard packs (A+ Core 2 and Network+ also have `commands/`: the Command line packs and the command bank) |
| `schemas/` | Format definitions (VS Code uses them to flag mistakes as you type) |
| `tools/` | Local server, content check (browser + command line) |
| `docs/PLAN.md` | The plan: site layout, how it is built, sign-in and scoreboard design, roadmap, tools on this PC |
| `docs/CONTENT-GUIDE.md` | The contract for whoever writes content: file format and rules |
| `docs/CONTENT-HANDOFF.md` | The rules and steps of a content chat. The coordinator's briefs start those chats; pasting it into a new Claude Code chat still works |
| `docs/CONTENT-NOTES.md` | Notes passed from one unit's chat to the next: source items another unit answers, reading problems, open questions |
| `docs/content-kit/` | Scripts and agent briefs the content chats use (they write only to the chat's scratchpad) |
| `docs/archive/` | Finished history: the Command line build's checklists and push notes, the site plan's old content log, and older content notes |
| `CLAUDE.md` | Short notes Claude reads at the start of every chat in this folder |
| `.github/workflows/pages.yml` | Checks content, then publishes to GitHub Pages |

## Published on GitHub Pages

The site is live at **https://l-e-f-t.github.io/Mr-Flautos-Study-Material-Site/** (repository `L-E-F-T/Mr-Flautos-Study-Material-Site`; the address is case-sensitive).

- Every push to `main` runs the content check and, if it passes, publishes the site. Pushes to other branches do not change the live site.
- If the publish step fails because it finds no uploaded site (a GitHub glitch), the workflow starts one fresh run of itself, once per push; that run checks the content again before it publishes.
- Pages is set to **Settings → Pages → Build and deployment → Source: GitHub Actions**.

The site is plain HTML, CSS, and JavaScript with JSON data, so the same files can later be served from any web server on the lab equipment.

Not affiliated with or endorsed by CompTIA.

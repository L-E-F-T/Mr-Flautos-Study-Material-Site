# CompTIA Cert Prep (study site)

Static study site for Mr. Flauto's CompTIA classes: flashcards and practice tests for A+ Core 1, A+ Core 2, Network+, and Security+, and Command line, a typed command drill, for A+ Core 2 and Network+. Plain HTML, CSS, and JavaScript modules with JSON content. No build step, no dependencies.

**The repository is public.** Anyone can read every tracked file and every old commit. Nothing private goes into a tracked file.

Read `docs/PLAN.md` (plan, site layout, sign-in and scoreboard design) and `docs/CONTENT-GUIDE.md` (content format and rules) before changing anything substantial.

## Three kinds of chat work in this folder

- **The coordinator** decides who writes in this folder and when. It starts every content chat with a brief, settles what a job's report leaves open, and keeps the state in `private/coordination/STATE.md`. Mr. Flauto starts one by typing `/coordinator` in a new chat here.
- **Content chats** write questions, flashcards, and the Command line tool's commands and command bank under `data/`, by `docs/CONTENT-HANDOFF.md` and their brief. The coordinator starts them; one that Mr. Flauto starts by pasting that prompt works too. The handoff has a section for each kind of job besides a unit: a top-off, a class-material check, a Command line pass, a Command bank pass, and a help-off pass. They do not change the site (`assets/`, the HTML pages, `tools/`, `schemas/`); if content needs a site change, they report stuck.
- **Website chats** build and fix the site. They never write, extend, or "improve" questions, flashcards, commands, tasks, outputs, or the command bank's words.

A chat that is not the coordinator, and has not been asked for content, is a website chat.

A job chat may use helpers and set each one's model and effort, and it runs in auto mode, since nobody sits at it (his word, 2026-12-31). A job chat and the coordinator show him no question card, button, or start card. A chat he is working in may ask him: one question, alone, as the last line of a short message.

If the app's own check (auto mode) blocks a step, do not get that step done another way. Finish what does not need it, then tell the coordinator the exact command and the reason given. Only if the step is needed, ask him once, in the chat that was blocked: the app counts no one else's yes.

**Usage.** Content jobs start and run until the weekly usage meter reads 90% (above 85% of the 5-hour limit, no round of helpers). A lift of that line holds only for the week he gives it, and ends at 100%. No job runs on paid usage credits unless he says so with a dollar amount.

**Model.** Every Opus step runs on Opus 5.6 (`claude-opus-5-6`), never Fable. A content chat's own thread runs at max effort, and its helpers by the table in the handoff ("Models and effort").

## Before any write

1. Read `private/coordination/STATE.md` and `private/coordination/FOLDER-RULES.md`. They are on this PC only, not in Git.
2. While a content chat holds the folder, a website chat leaves tracked files alone.

## Hard limits

These are his. Every chat and every helper keeps them, and every brief passes them on. If a job seems to need one broken, stop and say so: only he can lift one.

1. **Never open graded work.** The never-open list in `docs/CONTENT-HANDOFF.md` decides: folders named Tests, Assignments, Assignments (Reading), or Projects, anything with Take Home or Test Topics in its name, any `_Old Versions` folder, any folder with Ciphers in its name, and the graded files in a course's `claude` folder. Some exams add folders of their own (its "Each exam"): for Security+, Reading Assignments, Guided Notes, and the whole `claude` folder; for A+ Core 2, Guided Notes and the whole `claude` folder.
2. **In his XLS files, read the Questions sheet only.**
3. **Never print, paste, or commit anything from `private/exact-wording/`.** It holds the password, the link, and the plain questions.
4. **Never clear or seed saved data on port 8080.** His own decks, tests, and history are there.
5. **Never push half-finished work.** Finished content may go to `main` once it passes every check.
6. **Content runs use no Fable, no polling, no timers, and no scheduled tasks.**
7. **Creating or entering an API key, a GitHub token, or payment details is his to do.** A chat lists the steps and never handles the secret.

## Pushing

Every push to `main` runs the content check and redeploys the site students use. Other branches do not deploy.

**In Git,** stage and commit by path, only your own files, never `git add -A` or `git add .`. Never force-push or amend a pushed commit. Never stash, reset, restore, clean, or switch branches in this folder: a changed file you did not make is another chat's, or his.

- **Finished content** goes to `main` once it passes every check, on his standing word, with the notes and counts its job writes (the handoff's step 11). Nobody is asked again.
- **Site code and everything else that is not content** (`tools/`, `schemas/`, the kit, the rule files, and the docs) goes to `main` only on his word in that chat.
- **A change to the Command line matcher** (`assets/js/lib/command-match.js`) or its test lines (`tools/command-cases.json`) is run through the content check on port 8081 (the real packs) and port 8091 (the example pack), pushed alone, and its GitHub run is watched.
- **A day apart.** New exports are pushed at least a day before the code that imports them. GitHub Pages lets a browser keep a script for 10 minutes, and a new script that imports a name an old cached script does not export leaves the page on Loading. A switch that turns something on for students goes out at least a day after the last code push it needs.

## Content

- Every unit that is on its exam is written and live, for all four exams (the content plan was finished on 2026-12-31). The units and their counts are in `docs/PLAN.md` section 6.
- **Flashcards cover only what is testable** (Mr. Flauto, 2026-11-14: "The flashcards should really only focus what is testable. I dont want to confuse students."). The rule is rule 6 of `docs/CONTENT-HANDOFF.md`, with the guide's flashcard section. Any chat that edits the handoff, the guide, or the kit's briefs keeps it whole.
- The first-pass placeholder packs were deleted on 2026-11-10. Never reuse a `ph-` id: decks and tests saved on students' devices may still point at one.

## Sign-in

- **No sign-in and no scoreboard.** Mr. Flauto dropped both for now (2026-11-10). Do not build or propose them unless he raises it. The site is shared by link, and every page has a `noindex` tag to stay out of search results.
- Notes for if it comes back are in `docs/PLAN.md` section 5: school Google accounts in `thsnet.net` only, remember the device, **no Firebase**.
- **The class link** (2026-12-18, Mr. Flauto's choice) opens the exact-wording questions, CertMaster's own wording, on one device for 30 days (7 in Safari on an iPhone). They are committed only encrypted (`data/<exam>/locked.json`, written by `tools/encrypt-exact.mjs`), and without the link the site is exactly as before. The link is the only way in: there is no Unlock button. `locked/` shows one tab as a student without the link sees it, and `locked/?off` ends it. How it all works is in `docs/PLAN.md` section 5.

## Command line tool

A third tool, for Network+ (since 2026-11-20) and A+ Core 2 (since 2026-12-30): a typed command drill with an exam-style terminal, help at the prompt, and no limit on tries. One line for each exam switches it on, `commandUnits` in `data/exams.json`, on Mr. Flauto's word. Taking an exam's line out hides it there again.

- The plan is `docs/COMMAND-LINE-PLAN.md`. The build is over. **Read its section 14 before you change the tool:** where it stands, the rules for a change, and what waits on Mr. Flauto. Section 15 is the exam-style terminal, and section 16 is A+ Core 2. How it was built, push by push, is in `docs/archive/COMMAND-LINE-PLAN-HISTORY.md`, and the proofs are in `docs/archive/COMMAND-LINE-CHECKLISTS.md`.
- A chat that changes the tool uses ports 8081 to 8085 and 8091 to 8095 only. It never starts, stops, or opens port 8080, and its content check is http://localhost:8081/tools/validate.html.
- One push to a chat, working alone, and commit when its proofs pass. The Pushing rules above cover it. A command pack or bank entry a content chat pushes reaches students at once.

## Run and test

- Double-click `serve.cmd`, or start the preview server named `study-site` (`.claude/launch.json`). The site is at http://localhost:8080/, and the content check at http://localhost:8080/tools/validate.html (same rules as `tools/validate-cli.mjs`, which GitHub Actions runs before deploying).
- **Automated browser tests use ports 8081 to 8085** (the preview server named `study-site-test`). Each port is a different site to the browser, with saved data of its own, so parallel reviewers take one each and no test touches what Mr. Flauto has saved on port 8080.
- **Test data uses ports 8091 to 8095** (the preview server named `study-site-fixture`). There a request under `data/` is answered first from one folder of `tools/test-data` (the port list is in its `README.md`). Everything in it is fake, with plainly fake wording. It never goes under `data/` or into a pack, and ports 8080 to 8085 never serve it.
- **Use a server that is already running, and never stop one you did not start.** While content jobs run, `study-site-test` belongs to the coordinator's chats, and stopping it breaks their checks.
- This PC has Git, the GitHub CLI (`gh`, signed in to the account that owns the repository), Node 26, and Python 3.15. If a tool is missing from `PATH`, look in `C:\Program Files\Git\cmd` and `C:\Program Files\GitHub CLI`.
- **Published** at https://l-e-f-t.github.io/Mr-Flautos-Study-Material-Site/ (repository `L-E-F-T/Mr-Flautos-Study-Material-Site`).

## Conventions

- **The UI is labels, not instructions.** No how-to paragraphs, tips, welcome text, or "check back soon" filler. If a control needs explaining, rename the control. Keep every label as short as it can be. Replies to Mr. Flauto are short and direct too.
- **No emoji or symbol characters in the UI** (no party poppers, books, flames, check marks, or arrow glyphs). Use `icon()` from `assets/js/lib/dom.js` or a CSS shape, and pair every icon with text. A command prompt (`C:\>`, `$`, `Router#`, `Switch#`) is not a symbol: it is the system's own text, set in code.
- **Anything without content is labeled "Coming soon", and the site works that out from the data.** An exam that is not `live`, a study mode with no packs (home card), any unit, lesson, domain, or objective with no items (both pickers), and any bullet with no questions (the practice-test list by objective, the only list that shows bullets). A tool an exam does not have is not shown at all (Command line without `commandUnits` in `data/exams.json`), and inside Command line a unit with no commands, the Extra commands control, and help on a system with no bank entry read Coming soon until they have content. Never type "coming soon" into a data file, and never leave an empty state that says anything else. The one exception: a unit marked `"notOnExam": true` in `units.json` (A+ Core 1 Unit 1.0, by Mr. Flauto's choice) reads "Not on the exam" instead, and its lessons inherit it.
- **No scores on the home page.** The home card only links to the study modes and offers Resume deck / Resume test. A+ Core 2 and Network+ have a third button, Command line, on a row of its own, and still no score. A minus at the right end of each Resume button discards it: the first click turns the minus red, a second click on the red minus discards. The same two-click minus (`assets/js/components/discard-button.js`) dismisses the practice page's Last test banner and discards its Test in progress banner, and discards one test in Recent history; reuse it for any other discard. That minus is the one icon without text and the one red outside right and wrong, by Mr. Flauto's choice. Scores and trends live in the Recent history panel on the practice page (`assets/js/components/history-panel.js`, log written by `assets/js/lib/progress.js`). It is called "Recent" because the browser can clear it; never label it as if it were kept for good.
- Every page must work on a phone (320px wide, touch) and in both light and dark mode.
- Colors are tokens in `assets/css/site.css`. Light/dark is `<html data-theme>`; course color is `<html data-exam-theme>`.
- **The class color is the highlight color.** Main buttons, checked controls, selection, hover, and focus all use the `--accent*` tokens (A+ graphite, Network+ green, Security+ teal-navy). Never hard-code another emphasis color. Green and red mean right and wrong only.
- Hover styles live in one `@media (hover: hover)` block so they never stick after a tap on a phone.
- Text from data files is inserted as text nodes (`h()` in `assets/js/lib/dom.js`), never as HTML.
- House style for student-facing text: plain 10th-grade wording, no em dashes, citations read "Reading 3.2.6".
- All URLs are relative: the site runs from a sub-path on GitHub Pages and later from a lab server.

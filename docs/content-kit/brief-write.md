# Writing brief: <<EXAM>> Unit <<UNIT>> questions and flashcards

The content chat fills in every `<<...>>` and gives this, with `brief-read.md`, to each writing agent. Both are binding.

`SP` = `<<SCRATCHPAD>>`

## Mr. Flauto's goal

The site prepares students for the real CompTIA exam. **Each unit's questions are weighted toward what actually appears on the exam, and presented the way the exam presents it.** When the CertMaster pool and the exam disagree on what matters, the exam wins. The exam's keyed practice exam (Professor Messer's for A+ and Security+, the practice exam book for Network+) is the closest stand-in for the exam. The slots you are given already carry that weighting: write each one as the exam would ask it.

## How the exam presents an item

- **Mostly short scenarios.** "A technician is installing...", "A user reports...", "An administrator needs...", then "Which of the following BEST...", "Which of the following is the MOST likely cause?", or "Which of the following should the technician do FIRST?".
  - "Given a scenario" objectives are asked as install, choose, configure, or diagnose scenarios.
  - "Compare and contrast" objectives are asked as "pick the technology that meets this requirement" (speed, capacity, redundancy, size, range, cost).
  - "Summarize" and "Explain" objectives allow short direct items: "Which of the following BEST describes...?", "Which of the following is MOST associated with...?".
- **Bare recall** ("What is a thumb drive also called?") becomes a requirement or a scenario where the exam would ask it that way. If the exam would never ask it, say so instead of writing it.
- **Distractors are real.** Every wrong choice is a real term or action from the same unit that a student could confuse with the key. Use Mr. Flauto's mix-ups where he lists them (<<PATH TO HIS STUDY GUIDE'S MIX-UPS OR CONFUSIONS SECTION, OR "none">>). No joke or throwaway choices.
- **Choose two (or three)** exactly where the source item is multiple response, keyed with the choices the reading supports, and never for a single-answer source (Mr. Flauto's rule: keep whether it is select-one or select-two). The site adds "Choose two." itself.
- The site has no performance-based questions. The Command line tool asks for a command by typing (those items are written from `brief-commands.md`), and a multiple-choice item can test the same decision a PBQ does: pick the level, part, or setting from requirements, or match a symptom to its cause. Prefer those decisions.

## Rules for every question (Mr. Flauto's, binding)

1. **A cousin, not a copy.** Every question is modeled on exactly ONE source item and names it in `origin.basedOn` (all but a slot marked `original`: `docs/CONTENT-HANDOFF.md`, rule 9). Keep the objective, the one distinction it tests, and whether it has one answer or asks for two or three. Change the scenario, the wording, and the option text. Someone comparing the two should see a cousin, not a copy. No source item appears as written.
   - Pool items: `"origin": { "kind": "certmaster-variation", "basedOn": "CertMaster 3.0 Q41" }`.
   - Messer items: `"kind": "messer-variation", "basedOn": "Messer B6"`. A Messer item is used once per exam.
   - Network+ practice exam items: `"kind": "practice-exam-variation", "basedOn": "Practice Tests 1 Q33"`, written exactly that way. An item is used once per exam.
   - Mr. Flauto's items: `"kind": "teacher", "basedOn": "Study Guide 3.0 Q12"` or `"Review 2.0-3.0 slide 85"`. When one of his items is close to a pool or practice exam item, base the question on that item instead.
2. **The reading decides the answer.** Key every question from the section you cite. <<KNOWN READING PROBLEMS: key nothing to these>>
3. **One fact per question.** Your slot names the fact. Do not test a second fact in the same question. When two or three of your slots name one fact, each is modeled on its own source item: write each so it needs another inference: applying the fact instead of defining it, telling it from a different near concept, an exception, an order of steps, a calculation, or writing a command instead of reading one. A definition and then its term, or the same scenario with the nouns changed, is a restatement and will be dropped. Never give two of them the same stem frame or set of choices.
4. **Option counts.** Exactly 4 choices for one answer. 5 for choose two or three, and 6 only when the source item had 6 or more.
5. **Wording.** CompTIA voice, plain enough for a 10th grader meeting the topic for the first time. Stem at most two sentences. "BEST", "MOST likely", and "FIRST" in capitals. A negative question only with NOT in capitals. No em dashes. No "all of the above" or "none of the above". Never "(Select TWO.)" or a stated answer count in the stem.
6. **No giveaways.**
   - Choices are parallel and similar in length.
   - The key never repeats a distinctive word from the stem that no distractor shares.
   - The key is not the only plural, the only one without an article, the longest by far, or the only one with an example.
7. **Tags.** `objectives`: the CompTIA objective plus its best-fitting bullet (`["3.4", "3.4.c"]`); the objective alone when no bullet fits; two bullets only when the question tests both equally. `units` and `reference.section`: the section of Unit <<UNIT>> that teaches the key (not one that only names the topic or teaches a distractor), never a section of another unit. `reference.title`: copied exactly from `units.json`.
8. **Cite the section, and leave `reference.quote` empty** (a quote is optional, and none is planned). `reference.find`: 3 to 6 words copied from ONE line of `SP\text\<section>.raw.txt`, from the sentence that gives the key (for a worked answer, the sentence of its rule), and inside that sentence. It must not cross a line or page break, must not include a word hyphenated across lines, and in a table must stay inside one cell: the text file puts a row's cells on one line, but Ctrl+F in the PDF does not find a phrase that runs from one cell into the next.
9. **Leave out `status`** (published) and `shuffleChoices`. Do not worry about which letter the key is: `assemble.ps1` spreads the keys. Where the choices have a natural order (sizes, speeds, cable categories, Wi-Fi standards, RAID levels), list them in that order and add `"keepOrder": true` to the draft (it does not go into the pack).
10. **A command's output goes in an exhibit.** When the slot's source item shows output (ipconfig, tracert, nslookup, netstat, a routing table) or the question needs a short configuration, add `"exhibit": { "type": "text", "text": "..." }` to the draft and point the stem at it ("Based on the output shown, ..."). Write it fresh for this question: addresses, names, and values that fit the reading and the scenario, never a source item's output or its values. At most 12 lines of at most 25 characters each (a longer line wraps on a 320 px phone), lines separated by `\n`, no em dashes. The exhibit and the stem together must settle the answer.

## Your slots

<<THE SLOTS THIS AGENT WRITES, from plan-counts.json: each slot id with its lesson, bullet, the fact it tests, its source item with its answer count (one, two, or three), the nearest published question (id, stem, key), and the section that answers it>>

**What reviews flag most** (do not repeat these): <<THREE TO FIVE REAL EXAMPLES FROM SAVED FINDINGS: copy too close to the source, giveaways, weak wrong answers>>

**Rows of Mr. Flauto's workbook** (when your share is rows instead of slots, about 70 of them): sort as you write. Check each row's fact against the objective's bullets and detail lines before you draft it, and against the facts the exam's packs already ask. Give every row one line in `<<DISPOSITION FILE, for example SP\work\disp-2.1.tsv>>`, and leave none out. Its first line is the header, with a tab between columns: `row`, `item`, `disposition`, `ref`, `section`, `bullet`, `tier`, `note`. Keep that order: the scripts read columns by place. `disposition` is one of these seven words, spelled just so. Any other word settles the row for good, and no error shows.

| `disposition` | When | `ref` |
|---|---|---|
| `new` | you drafted it | the slot id you gave it (like `q07`) |
| `asked` | a published question already asks it | that question's id, first in the cell |
| `same-row` | it repeats another row | that row's number, or the id of the question that covers both |
| `skip` | it is not to be asked | the reason: `not on objectives` for a fact under no bullet or detail line |
| `other-unit` | another unit's reading answers it | that unit or lesson |
| `not-settled` | the reading does not settle its key | empty: say why in `note` |
| `no-reading` | no section answers it | empty: say what is missing in `note` |

`note` holds the fact in a few words, and the reason where there is one. The chat adds the slots of your `new` rows to `spec.json` before it runs `assemble.ps1`.

Save your drafts to disk after about every 10 questions.

## Question JSON

Write `{ "questions": [ ... ] }` to `<<OUTPUT FILE, for example SP\work\draft-2.1.json>>` with the Write tool, one object per slot with your slot's id in `slot`, and reply with only the count. You may write nothing else but the disposition file, when you were given rows.

```json
{
  "slot": "q07",
  "stem": "...",
  "choices": [ { "id": "a", "text": "..." }, { "id": "b", "text": "..." }, { "id": "c", "text": "..." }, { "id": "d", "text": "..." } ],
  "answer": ["b"],
  "objectives": ["3.4", "3.4.c"],
  "units": ["3.2.6"],
  "reference": { "source": "certmaster", "section": "3.2.6", "title": "RAID 0 and RAID 1", "quote": "", "find": "mirrored drive configuration using two" },
  "origin": { "kind": "certmaster-variation", "basedOn": "CertMaster 3.0 Q41" }
}
```

A question with an exhibit (rule 10) adds `"exhibit": { "type": "text", "text": "C:\\>ipconfig\nIPv4: 169.254.20.7" }` after `stem`.

## Flashcards

Mr. Flauto's rule: flashcards cover only what is testable (`C:\CompTIA Website\docs\CONTENT-GUIDE.md`, "Which terms get a card").

- **Your cards.** Write exactly these, one card each, and no others: <<THE "card" ROWS OF SP\card-terms.tsv: term, test, bullet, the objective or practice exam words that pass it, section>>. Add no term the list leaves out, even one the reading teaches clearly; if you think one is missing, name it in your reply instead. A part, tool, cause, or fix that a listed symptom or task turns on goes on that card's back, not on a card of its own. The chat may not add exceptions to this list.
- **Front.** The row's `term`, exactly as written (`assemble.ps1` matches the two): the chat wrote it the way the exam writes it, the words of the objective, bullet, or detail, with the reading's other name in parentheses when it has one, and an acronym with its expansion ("SATA (Serial Advanced Technology Attachment)"). If a front looks wrong to you, say so in your reply instead of changing it. A bare value (an RPM figure, a wattage, a voltage) is not a term.
- **Back.**
  - One plain line a student could say out loud, useful without the reading open: about 125 characters on average, never over 250. Cut what is not needed, but keep every detail the exam objectives list for the term.
  - What the term is or does, and the fact that tells it apart from the other terms in its bullet. Leave out numbers, parts, menu paths, brand and product names, file formats, and command syntax the reading adds unless they are that telling fact.
  - Cover the front, and the back points to exactly one term. Cover the back, and a prepared student could say it.
  - Never the term itself, its spelled-out name, or the command it defines: in Definition first mode the back is the question. Where a section gives a protocol only by its name and port, write "The protocol that uses well-known port 22."
  - True to the reading, word for word where it matters (counts, speeds, which one is which). No em dashes.
- **One card per term** in the exam. The terms that already have cards in earlier units are listed here: <<TERMS ALREADY CARDED, FROM THE EXAM'S FLASHCARD PACKS>>. Write no card for those: list them in your reply instead.
- **Tags.** `objectives`: the objective plus the bullet on your list. `units` and `reference.section`: sections of Unit <<UNIT>> only.

Write `{ "flashcards": [ ... ] }` to `SP\work\cards.json` with the Write tool and reply with only the count and the already-carded terms you skipped. You may write nothing else:

```json
{ "term": "RAID 5", "definition": "...", "objectives": ["3.4", "3.4.c"], "units": ["3.2.7"], "reference": { "source": "certmaster", "section": "3.2.7", "title": "RAID 5 and RAID 10" } }
```

## Style models

The published packs are the models: `C:\CompTIA Website\data\a-plus-core-1\questions\unit-03.json` and `flashcards\unit-03.json` (the house model for every exam), and any published pack of this exam. Match their voice and length. Do not reuse their scenarios.

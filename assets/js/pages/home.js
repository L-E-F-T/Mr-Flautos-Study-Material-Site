/**
 * Home page: one card per exam from data/exams.json. Live exams link to their study modes
 * (Flashcards and Practice test, and Command line on a row of its own for an exam that has
 * that tool), and offer to resume a deck or test the student left unfinished on this device.
 * Each Resume button has a minus at its right end that discards that deck or test: the first
 * click turns the minus red, and a second click on the red minus discards it.
 * An exam that is not built yet, or a study mode with no content yet, is labeled "Coming soon".
 * A tool an exam does not have is not shown at all.
 */
import { fetchJSON, applySiteChrome, showFatal, pageUrl, includePrivatePacks, queryFlag } from '../lib/boot.js';
import { loadRegistry, contentAvailable, commandState, assumedAvailable } from '../lib/content.js';
import { h, mount, announce } from '../lib/dom.js';
import * as store from '../lib/storage.js';
import { initThemeToggle } from '../lib/theme.js';
import { discardButton } from '../components/discard-button.js';

initThemeToggle();

// The unlock link opens on this page (lib/unlock.js). A dynamic import with a check, so a cached
// older unlock.js without takeUnlockLinkOnly can never stop the home page from loading.
// It also says which exams this device has unlocked, so an exam with only locked questions
// (A+ Core 2) gets its Practice test button here; a locked device gets [] and sees no change.
const unlockedExams = import('../lib/unlock.js')
  .then(async (m) => {
    if (typeof m.takeUnlockLinkOnly === 'function') await m.takeUnlockLinkOnly(fetchJSON);
    return typeof m.unlockedExamIds === 'function' ? m.unlockedExamIds(fetchJSON) : [];
  })
  .catch(() => []);

// Where the flashcards and practice pages save an exam's deck and its unfinished test.
const deckKey = (examId) => `flashcards:${examId}`;
const testKey = (examId) => `practice-run:${examId}`;

/** What is unfinished for an exam on this device (saved by the flashcards and practice pages). */
function unfinished(examId) {
  const cards = store.load(deckKey(examId), null);
  const run = store.load(testKey(examId), null);
  return {
    deck: Boolean(cards && cards.deck && Array.isArray(cards.deck.queue) && cards.deck.queue.length),
    test: Boolean(run && !run.finished && Array.isArray(run.questionIds) && run.questionIds.length),
  };
}

/**
 * Throw away one exam's unfinished deck or test, and nothing else. The deck's term picks and
 * settings stay, so the flashcards page opens on the term list; the practice page keeps its
 * topic picks, the same as its own Discard button. The test history, other exams, and light
 * or dark mode are never touched.
 */
function discard(examId, kind) {
  // Finished, or already discarded in another tab, since the card was drawn: leave it.
  if (!unfinished(examId)[kind]) return;
  if (kind === 'test') store.remove(testKey(examId));
  else store.save(deckKey(examId), { ...store.load(deckKey(examId), {}), deck: null });
}

/**
 * `has` says which study modes have content: { flashcards, questions }. `commands` says where
 * the exam's Command line tool stands: 'none' (no button), 'soon' (Coming soon), or 'ready'.
 */
function examCard(exam, has, commands) {
  // A live exam with no packs at all looks the same as one that is not built yet.
  const live = exam.status === 'live' && (has.flashcards || has.questions);
  const saved = live ? unfinished(exam.id) : { deck: false, test: false };
  const open = { deck: saved.deck && has.flashcards, test: saved.test && has.questions };

  // After a discard the card is drawn again from what is saved, so it looks exactly as it
  // does with nothing saved, and focus moves to the mode button that starts a new one.
  const afterDiscard = (kind, what) => {
    discard(exam.id, kind);
    const fresh = examCard(exam, has, commands);
    card.replaceWith(fresh);
    const next = fresh.querySelector(`[data-mode="${kind}"]`);
    if (next) next.focus();
    announce(`${what} discarded.`);
  };
  // Resume is the main action when there is something to resume: one white button per
  // unfinished deck or test, deck first like the mode buttons under them, with the minus that
  // discards it at its right end.
  const resumeRow = (kind, what, href) => h('div', { class: 'exam-resume' },
    h('a', { class: 'exam-resume-link', href }, `Resume ${what.toLowerCase()}`),
    discardButton({ what: what.toLowerCase(), className: 'exam-discard' }, () => afterDiscard(kind, what)),
  );
  const resume = [
    open.deck ? resumeRow('deck', 'Deck', pageUrl('flashcards.html', exam.id)) : null,
    open.test ? resumeRow('test', 'Test', pageUrl('practice.html', exam.id, { resume: '1' })) : null,
  ];
  const modeClass = open.deck || open.test ? 'btn' : 'btn btn-primary';
  // A mode with no content yet is shown, but it is not a link.
  const mode = (label, kind, ready, href) => (ready
    ? h('a', { class: modeClass, href, 'data-mode': kind }, label)
    : h('span', { class: 'btn is-soon' }, label, h('small', null, 'Coming soon')));
  // Command line, on a row of its own in the outline style, only on an exam that has the tool.
  const drill = commands === 'ready' || commands === 'soon'
    ? h('div', { class: 'exam-buttons' },
        commands === 'ready'
          ? h('a', { class: 'btn', href: pageUrl('commands.html', exam.id), 'data-mode': 'drill' }, 'Command line')
          : h('span', { class: 'btn is-soon' }, 'Command line', h('small', null, 'Coming soon')))
    : null;

  const card = h('article', { class: `exam-card${live ? '' : ' is-planned'}`, 'data-theme-key': exam.theme || '' },
    h('div', { class: 'row spread' },
      h('span', { class: 'exam-code' }, exam.code),
      live ? null : h('span', { class: 'chip' }, 'Coming soon'),
    ),
    h('h2', null, exam.name),
    exam.blurb ? h('p', null, exam.blurb) : null,
    live
      ? h('div', { class: 'exam-actions' },
          resume,
          h('div', { class: 'exam-buttons' },
            // With a deck in progress, Flashcards opens the list of terms; Resume deck opens the deck.
            mode('Flashcards', 'deck', has.flashcards, pageUrl('flashcards.html', exam.id, open.deck ? { choose: '1' } : {})),
            mode('Practice test', 'test', has.questions, pageUrl('practice.html', exam.id)),
          ),
          drill,
        )
      : null,
  );
  return card;
}

try {
  const registry = await loadRegistry(fetchJSON);
  applySiteChrome(registry);

  const exams = registry.exams.filter((exam) => exam.status !== 'hidden');
  // Which study modes of each live exam have content (from the manifests, a small download).
  const everything = { flashcards: true, questions: true };
  // Where each live exam's Command line tool stands, asked on its own: a commands manifest that
  // cannot be read never changes the two buttons above, and the third button then follows the
  // field in data/exams.json. Only an exam with that field is asked, or, with ?drafts=1, every
  // live exam (the teacher's look before launch).
  const preview = queryFlag('drafts');
  const [available, commands] = await Promise.all([
    Promise.all(exams.map(async (exam) => {
      if (exam.status !== 'live') return [exam.id, everything];
      try {
        return [exam.id, await contentAvailable(fetchJSON, exam, { includePrivate: includePrivatePacks() })];
      } catch {
        return [exam.id, everything]; // the exam's own pages will say what is wrong
      }
    })),
    Promise.all(exams.map(async (exam) => {
      if (exam.status !== 'live') return [exam.id, 'none'];
      try {
        return [exam.id, await commandState(fetchJSON, exam, { includePrivate: includePrivatePacks(), preview })];
      } catch {
        return [exam.id, assumedAvailable(exam).commands];
      }
    })),
  ]).then((lists) => lists.map((entries) => new Map(entries)));

  // Unlocked: an exam's locked questions count for its Practice test button.
  for (const id of await unlockedExams) {
    const has = available.get(id);
    if (has && !has.questions) available.set(id, { ...has, questions: true });
  }

  const list = document.getElementById('exam-list');
  const render = () => mount(list, exams.map((exam) => examCard(exam, available.get(exam.id), commands.get(exam.id))));
  render();
  list.removeAttribute('aria-busy');

  // Coming back with the browser's Back button can show this page as it was left. Draw the
  // cards again so the Resume buttons match what is saved now.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) render();
  });
} catch (error) {
  showFatal(error);
}

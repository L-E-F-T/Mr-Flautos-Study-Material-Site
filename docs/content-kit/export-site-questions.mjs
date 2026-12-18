// Export the study site's regular, custom-written questions to one CSV per class
// in Mr. Flauto's OneDrive class folders, so his class-material skills can draw on them.
//
// Run from the repository root after every content push:
//   node docs/content-kit/export-site-questions.mjs
// Options:
//   --docs <folder>   the Documents folder that holds the class folders
//                     (default: %USERPROFILE%\OneDrive - Trinity High School\Documents)
//   --dry             count rows only, write nothing
//
// Reads only data/<exam>/questions/manifest.json and the packs it lists.
// Never reads locked.json or private/ (his CertMaster exact wording).
// Writes only "<Class> Study Site Questions.csv" in each class's "Certmaster Questions" folder.
// Output: UTF-8 with BOM, CRLF, one row per question. ASCII-only source on purpose.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const di = args.indexOf('--docs');
const DOCS = di >= 0 ? args[di + 1]
  : path.join(process.env.USERPROFILE || '', 'OneDrive - Trinity High School', 'Documents');

const CLASSES = [
  { exam: 'a-plus-core-1', name: 'A+ Core 1', folder: ['CompTIAA+', 'Core 1'] },
  { exam: 'a-plus-core-2', name: 'A+ Core 2', folder: ['CompTIAA+', 'Core 2'] },
  { exam: 'network-plus', name: 'Network+', folder: ['CompTIANet+'] },
  { exam: 'security-plus', name: 'Security+', folder: ['CompTIASec+'] },
];

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const HEADER = ['Objective', 'Question', ...LETTERS.map(l => 'Choice ' + l), 'Correct',
  'Correct answer', 'Explanation', 'Unit', 'Lesson', 'Site ID', 'Source'];
const SOURCE = 'Study site (reworded)';

const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));

function cell(v) {
  let s = String(v == null ? '' : v).replace(/\r\n?/g, '\n');
  // A leading space keeps Excel from reading "-n" or "+5 V" as a formula; readers trim it.
  if (/^[=+\-@]/.test(s)) s = ' ' + s;
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function titles(exam) {
  const u = readJson(path.join(ROOT, 'data', exam, 'units.json'));
  const unit = {}, lesson = {}, section = {};
  for (const un of u.units || []) {
    unit[un.id] = un.title;
    for (const sub of un.subunits || []) {
      lesson[sub.id] = sub.title;
      for (const s of sub.sections || []) section[s.id] = s.title;
    }
  }
  return { unit, lesson, section };
}

function row(q, t) {
  const letterOf = {};
  q.choices.forEach((c, i) => { letterOf[c.id] = LETTERS[i]; });
  if (q.choices.length > LETTERS.length) throw new Error(q.id + ': more than 8 choices');
  const choices = LETTERS.map((_, i) => (q.choices[i] ? q.choices[i].text : ''));
  const correct = q.answer.map(a => letterOf[a]).join(', ');
  const correctText = q.answer.map(a => q.choices.find(c => c.id === a).text).join('; ');

  let stem = q.stem;
  if (q.exhibit) {
    stem += '\n\nExhibit:\n' + (q.exhibit.type === 'text' ? q.exhibit.text : '(see the study site)');
  }

  const r = q.reference || {};
  const sec = r.section || (q.units && q.units[0]) || '';
  let expl = 'Reading ' + sec + (r.title ? ' ' + r.title : '') + '.';
  if (r.quote) expl += ' "' + r.quote + '"';
  else if (r.find) expl += ' Find: "' + r.find + '"';

  const parts = String(sec).split('.');
  const unitId = parts[0] ? parts[0] + '.0' : '';
  const lessonId = parts.length > 1 ? parts[0] + '.' + parts[1] : '';
  const unitTxt = unitId ? (unitId + ' ' + (t.unit[unitId] || '')).trim() : '';
  const lessonTxt = lessonId ? (lessonId + ' ' + (t.lesson[lessonId] || '')).trim() : '';

  return [(q.objectives || []).join('; '), stem, ...choices, correct, correctText, expl,
    unitTxt, lessonTxt, q.id, SOURCE];
}

const report = [];
for (const c of CLASSES) {
  const qdir = path.join(ROOT, 'data', c.exam, 'questions');
  const manifest = readJson(path.join(qdir, 'manifest.json'));
  const t = titles(c.exam);
  const lines = [HEADER.map(cell).join(',')];
  let n = 0;
  for (const p of manifest.packs || []) {
    if (/locked/i.test(p)) continue;
    for (const q of readJson(path.join(qdir, p)).questions || []) {
      lines.push(row(q, t).map(cell).join(','));
      n++;
    }
  }
  const dir = path.join(DOCS, ...c.folder, 'Certmaster Questions');
  const file = path.join(dir, c.name + ' Study Site Questions.csv');
  if (!dry) {
    if (!fs.existsSync(dir)) throw new Error('Missing folder: ' + dir);
    fs.writeFileSync(file, '\uFEFF' + lines.join('\r\n') + '\r\n', 'utf8');
  }
  report.push(c.name + ': ' + n + ' rows' + (dry ? ' (dry run)' : ' -> ' + file));
}
console.log(report.join('\n'));

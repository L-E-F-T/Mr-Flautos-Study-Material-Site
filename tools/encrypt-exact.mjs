#!/usr/bin/env node
/**
 * Encrypt the exact-wording packs with the class password (assets/js/lib/locked-format.js).
 *
 *   node tools/encrypt-exact.mjs            check the plain packs, then encrypt them
 *   node tools/encrypt-exact.mjs --check    check only, write nothing
 *   (or double-click tools/encrypt-exact.cmd)
 *
 * Reads, all in the git-ignored private/ folder:
 *   private/exact-wording/password.txt        the class password, on its first line
 *   private/exact-wording/<exam id>/...json   the plain packs of that exam (a folder named like
 *                                             "network-plus" in data/exams.json), in the usual
 *                                             format: a pack with "questions" is a question pack,
 *                                             one with "flashcards" a flashcard pack. Subfolders
 *                                             are read too; manifest files are not. Any other
 *                                             folder or file there is left alone.
 * Writes, for the site (committed, served, unreadable without the password):
 *   data/unlock.json                                      which exams have locked packs, and the salt
 *   data/<exam>/locked.json                               that exam's packs, encrypted
 *
 * The plain packs get the whole content check with the published packs first (the same rules
 * as tools/validate.html, as if they were lab-only packs), and nothing is written if it finds
 * an error. The password is never printed. The salt is kept while the password stays the same,
 * so devices that are already unlocked stay unlocked; a new password makes a new salt, and
 * every device has to unlock again.
 *
 * For tests only: --source <folder>, --password-file <file>, --data <folder> point it at the
 * fake pack in tools/test-data (see its README). Keep this file ASCII.
 */
import { readFile, writeFile, readdir, unlink, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import crypto from 'node:crypto';
import { validateAll } from '../assets/js/lib/validate-core.js';
import { loadRegistry } from '../assets/js/lib/content.js';
import {
  FORMAT, KDF_NAME, KDF_HASH, ITERATIONS, CHECK_TEXT, checkAad, examAad, unlockProblems,
} from '../assets/js/lib/locked-format.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(name);
  return at >= 0 && args[at + 1] ? path.resolve(root, args[at + 1]) : fallback;
};
const checkOnly = args.includes('--check');
const sourceDir = option('--source', path.join(root, 'private', 'exact-wording'));
const passwordFile = option('--password-file', path.join(sourceDir, 'password.txt'));
const dataDir = option('--data', path.join(root, 'data'));
const KINDS = ['questions', 'flashcards'];
const PUBLISHED_URL = 'https://l-e-f-t.github.io/Mr-Flautos-Study-Material-Site/';
const STAND_IN = 'private/exact';

function fail(message) {
  console.error(`STOPPED: ${message}`);
  process.exit(1);
}

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

async function readJSONFile(file) {
  const text = await readFile(file, 'utf8');
  return JSON.parse(text.replace(/^\uFEFF/, ''));
}

const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true });

async function jsonFiles(folder) {
  const found = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) found.push(...(await jsonFiles(full)));
    else if (entry.name.toLowerCase().endsWith('.json')) found.push(full);
  }
  return found;
}

/* ---------- 1. The plain packs ---------- */

if (!(await exists(sourceDir))) fail(`No folder ${path.relative(root, sourceDir)}. Put the plain packs there (see the top of this file).`);

// readJSON for the content check and the registry: a path under data/ is read from --data
// first, then from the project's data/ (as the test server does), and everything else from the project.
async function readSite(relativePath, { optional = false } = {}) {
  const tries = [];
  if (relativePath.startsWith('data/') && dataDir !== path.join(root, 'data')) {
    tries.push(path.join(dataDir, ...relativePath.slice(5).split('/')));
  }
  tries.push(path.join(root, ...relativePath.split('/')));
  for (const file of tries) {
    if (await exists(file)) {
      try {
        return await readJSONFile(file);
      } catch (error) {
        throw new Error(`${relativePath} is not valid JSON: ${error.message}`);
      }
    }
  }
  if (optional) return null;
  throw new Error(`Could not read ${relativePath}.`);
}

const registry = await loadRegistry(readSite);
const liveExams = registry.exams.filter((exam) => exam.status === 'live' && exam.dataPath);

// plain[examId][kind] = [{ name, file, data }]
const plain = {};
for (const entry of await readdir(sourceDir, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const exam = liveExams.find((e) => e.id === entry.name);
  if (!exam) {
    console.log(`Skipped ${path.relative(root, path.join(sourceDir, entry.name))}: not a live exam id in data/exams.json.`);
    continue;
  }
  const names = new Set();
  for (const file of (await jsonFiles(path.join(sourceDir, entry.name))).sort(natural)) {
    const name = path.basename(file);
    if (/^manifest/i.test(name)) continue;
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*\.json$/.test(name)) fail(`${path.relative(root, file)}: use letters, numbers, dots, dashes and underscores in pack names.`);
    if (names.has(name)) fail(`${path.relative(root, file)}: two packs of ${exam.id} are named ${name}.`);
    names.add(name);
    let data;
    try {
      data = await readJSONFile(file);
    } catch (error) {
      fail(`${path.relative(root, file)} is not valid JSON: ${error.message}`);
    }
    const kind = KINDS.find((k) => data && Array.isArray(data[k]));
    if (!kind) fail(`${path.relative(root, file)} has no "questions" or "flashcards" list.`);
    ((plain[exam.id] ||= {})[kind] ||= []).push({ name, file, data });
  }
}

/* ---------- 2. The content check, with the plain packs as lab-only packs ---------- */

// Each exam's <kind>/manifest.private.json gains the plain packs at data/<exam>/<kind>/private/exact/<name>.
const standIns = new Map();
async function readWithPlain(relativePath, options = {}) {
  if (standIns.has(relativePath)) return standIns.get(relativePath).data;
  const manifest = relativePath.match(/^(.*)\/(questions|flashcards)\/manifest\.private\.json$/);
  if (manifest) {
    const exam = liveExams.find((e) => e.dataPath.replace(/\/+$/, '') === manifest[1]);
    const packs = exam && plain[exam.id] && plain[exam.id][manifest[2]];
    const real = await readSite(relativePath, { optional: true });
    if (!packs) return real === null && options.optional ? null : real;
    const listed = real && Array.isArray(real.packs) ? [...real.packs] : [];
    for (const pack of packs) {
      const standIn = `${STAND_IN}/${pack.name}`;
      standIns.set(`${manifest[1]}/${manifest[2]}/${standIn}`, pack);
      listed.push(standIn);
    }
    return { packs: listed };
  }
  return readSite(relativePath, options);
}

const report = await validateAll(readWithPlain, { includePrivate: true });
const shown = (where) => {
  for (const [standIn, pack] of standIns) if (where.startsWith(standIn)) return path.relative(root, pack.file) + where.slice(standIn.length);
  return where;
};
const ours = (item) => [...standIns.keys()].some((standIn) => item.where.startsWith(standIn));
const ourWarnings = report.warnings.filter(ours);
for (const w of ourWarnings) console.log(`WARNING  ${shown(w.where)}: ${w.message}`);
for (const e of report.errors) console.log(`ERROR    ${shown(e.where)}: ${e.message}`);

const counts = Object.entries(plain).map(([examId, kinds]) => {
  const n = (kind, key) => (kinds[kind] || []).reduce((sum, pack) => sum + (Array.isArray(pack.data[key]) ? pack.data[key].length : 0), 0);
  return `${examId}: ${n('questions', 'questions')} questions, ${n('flashcards', 'flashcards')} flashcards`;
});
console.log(counts.length ? counts.join('\n') : 'No plain packs: every exam will be locked-pack free.');
console.log(`Content check: ${report.errors.length} error(s), ${ourWarnings.length} warning(s) in these packs.`);
if (report.errors.length) fail('Fix the errors above first. Nothing was written.');
if (checkOnly) {
  console.log('Check only: nothing was written.');
  process.exit(0);
}

/* ---------- 3. The password and the key ---------- */

if (!(await exists(passwordFile))) fail(`No password file. Make ${path.relative(root, passwordFile)} with the class password on its first line.`);
const password = (await readFile(passwordFile, 'utf8')).replace(/^\uFEFF/, '').split(/\r?\n/)[0].trim().normalize('NFC');
if (password.length < 4) fail(`The first line of ${path.relative(root, passwordFile)} must hold the class password (at least 4 characters).`);

function encrypt(key, text, aad) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const data = Buffer.concat([cipher.update(Buffer.from(text, 'utf8')), cipher.final(), cipher.getAuthTag()]);
  return { iv: iv.toString('base64'), data: data.toString('base64') };
}

function decrypt(key, box, aad) {
  const data = Buffer.from(box.data, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'));
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(data.subarray(data.length - 16));
  return Buffer.concat([decipher.update(data.subarray(0, data.length - 16)), decipher.final()]).toString('utf8');
}

const unlockFile = path.join(dataDir, 'unlock.json');
const old = (await exists(unlockFile)) ? await readJSONFile(unlockFile) : null;
let kdf = null;
let key = null;
if (old && unlockProblems(old).length === 0 && old.kdf) {
  const oldKey = crypto.pbkdf2Sync(password, Buffer.from(old.kdf.salt, 'base64'), old.kdf.iterations, 32, 'sha256');
  try {
    if (decrypt(oldKey, old.check, checkAad(old.kdf.salt)) === CHECK_TEXT) {
      kdf = old.kdf;
      key = oldKey;
    }
  } catch {
    /* another password: a new salt below */
  }
}
const samePassword = Boolean(key);
if (!key) {
  kdf = { name: KDF_NAME, hash: KDF_HASH, iterations: ITERATIONS, salt: crypto.randomBytes(16).toString('base64') };
  key = crypto.pbkdf2Sync(password, Buffer.from(kdf.salt, 'base64'), kdf.iterations, 32, 'sha256');
}

/* ---------- 4. Write the encrypted files ---------- */

const folderOf = (exam) => path.join(dataDir, ...exam.dataPath.replace(/\/+$/, '').split('/').slice(1));
const lockedExams = liveExams.filter((exam) => plain[exam.id]);
for (const exam of lockedExams) {
  const kinds = plain[exam.id];
  const payload = {
    format: FORMAT,
    questionPacks: (kinds.questions || []).map(({ name, data }) => ({ name, data })),
    flashcardPacks: (kinds.flashcards || []).map(({ name, data }) => ({ name, data })),
  };
  const text = JSON.stringify(payload);
  const aad = examAad(exam.id, kdf.salt);
  const box = encrypt(key, text, aad);
  if (decrypt(key, box, aad) !== text) fail(`${exam.id}: the encrypted file did not read back. Nothing more was written.`);
  const file = path.join(folderOf(exam), 'locked.json');
  const schema = path.relative(path.dirname(file), path.join(root, 'schemas', 'locked.schema.json')).split(path.sep).join('/');
  await writeFile(file, `${JSON.stringify({ $schema: schema, format: FORMAT, exam: exam.id, iv: box.iv, data: box.data }, null, 2)}\n`, 'utf8');
  console.log(`Wrote ${path.relative(root, file)}`);
}

// An exam that had locked packs and has none now loses its file.
for (const id of (old && Array.isArray(old.exams) ? old.exams : [])) {
  const exam = liveExams.find((e) => e.id === id);
  if (!exam || plain[id]) continue;
  const file = path.join(folderOf(exam), 'locked.json');
  if (await exists(file)) {
    await unlink(file);
    console.log(`Removed ${path.relative(root, file)} (no plain packs for ${id} now)`);
  }
}

const unlockSchema = path.relative(dataDir, path.join(root, 'schemas', 'unlock.schema.json')).split(path.sep).join('/');
const unlock = lockedExams.length
  ? { $schema: unlockSchema, format: FORMAT, exams: lockedExams.map((exam) => exam.id), kdf, check: encrypt(key, CHECK_TEXT, checkAad(kdf.salt)) }
  : { $schema: unlockSchema, format: FORMAT, exams: [] };
await writeFile(unlockFile, `${JSON.stringify(unlock, null, 2)}\n`, 'utf8');
console.log(`Wrote ${path.relative(root, unlockFile)}`);
console.log(samePassword
  ? 'Same password as before: devices that are unlocked stay unlocked.'
  : 'New password (or the first one): every device has to unlock again.');

// The unlock link: the key after "#ths-student=", which the browser never sends to a server. Opening
// it once unlocks the device with no typing (lib/unlock.js). It opens what the password opens,
// so it is written only beside the password file, never printed.
if (lockedExams.length) {
  const linkKey = key.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const page = `index.html#ths-student=${linkKey}`; // the home page (his word, 2026-12-18)
  const linkFile = path.join(path.dirname(passwordFile), 'unlock-link.txt');
  await writeFile(linkFile, [
    'Unlock link: opening it once unlocks that device for about 30 days. Share it only with the class.',
    `${PUBLISHED_URL}${page}`,
    '',
    'The same link on a test server (put the server address in front):',
    page,
    '',
  ].join('\n'), 'utf8');
  console.log(`Wrote the unlock link to ${path.relative(root, linkFile)} (${samePassword ? 'the same link as before' : 'a new link: the old one stops working'}).`);
}
console.log(`Next: commit ${path.relative(root, unlockFile).split(path.sep).join('/')} and each locked.json above. Never commit private/.`);

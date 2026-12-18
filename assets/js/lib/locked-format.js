/**
 * The encrypted exact-wording packs: file names, format, and shape rules, shared by the
 * site (lib/unlock.js), the content check (lib/validate-core.js), and the encrypt script
 * (tools/encrypt-exact.mjs). No DOM here, so Node can load it too.
 *
 * The questions in the exact CertMaster wording are only ever committed and served encrypted.
 * A class password unlocks them on one device (lib/unlock.js). Two kinds of file:
 *
 *   data/unlock.json            always present. Which exams have locked packs, and, once there
 *                               are any, how the key is made from the password:
 *     { "format": 1, "exams": [] }                                  nothing locked
 *     { "format": 1, "exams": ["network-plus"],
 *       "kdf": { "name": "PBKDF2", "hash": "SHA-256", "iterations": 600000, "salt": "<base64>" },
 *       "check": { "iv": "<base64>", "data": "<base64>" } }         CHECK_TEXT, encrypted
 *   <dataPath>/locked.json      one per listed exam: every locked pack of that exam, encrypted
 *     { "format": 1, "exam": "network-plus", "iv": "<base64>", "data": "<base64>" }
 *
 * The key: PBKDF2 (SHA-256) of the password with the salt, 256 bits, used for AES-GCM with a
 * 12-byte iv and a 16-byte tag at the end of "data". The additional data (checkAad, examAad)
 * ties each file to its exam and its salt, so a file from another exam or an older password
 * never opens. Decrypted, a locked.json holds
 *     { "format": 1, "questionPacks": [{ "name": "unit-03.json", "data": <question pack> }],
 *       "flashcardPacks": [{ "name": "...", "data": <flashcard pack> }] }
 * with the packs in the same format as the public ones (docs/CONTENT-GUIDE.md).
 */

export const UNLOCK_PATH = 'data/unlock.json';
export const FORMAT = 1;
export const KDF_NAME = 'PBKDF2';
export const KDF_HASH = 'SHA-256';
/** The encrypt script's count. The content check refuses fewer than MIN_ITERATIONS. */
export const ITERATIONS = 600000;
export const MIN_ITERATIONS = 100000;
export const CHECK_TEXT = 'certprep-unlock-check';

const UNLOCK_KEYS = ['$schema', 'format', 'exams', 'kdf', 'check'];
const KDF_KEYS = ['name', 'hash', 'iterations', 'salt'];
const BOX_KEYS = ['iv', 'data'];
const LOCKED_KEYS = ['$schema', 'format', 'exam', 'iv', 'data'];
// One flat character class, not a repeated group: a repeated group overflows the stack on a
// multi-megabyte locked file in Chrome and Node. Padding only at the end, length a multiple of 4.
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** Where an exam's locked packs are, e.g. "data/network-plus/locked.json". */
export function lockedPath(exam) {
  return `${String(exam.dataPath).replace(/\/+$/, '')}/locked.json`;
}

export function checkAad(salt) {
  return `certprep-locked:${FORMAT}:check:${salt}`;
}

export function examAad(examId, salt) {
  return `certprep-locked:${FORMAT}:exam:${examId}:${salt}`;
}

/** Strict base64 to bytes, or null when the text is not base64. */
export function base64Bytes(text) {
  if (typeof text !== 'string' || text.length === 0 || text.length % 4 !== 0 || !BASE64.test(text)) return null;
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function bytesBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function extraKeys(value, allowed) {
  return Object.keys(value).filter((key) => !allowed.includes(key));
}

function boxProblems(label, box) {
  if (!isObject(box)) return [`${label} must be an object with "iv" and "data".`];
  const problems = [];
  const extra = extraKeys(box, BOX_KEYS);
  if (extra.length) problems.push(`${label} has fields it should not: ${extra.join(', ')}.`);
  const iv = base64Bytes(box.iv);
  if (!iv || iv.length !== 12) problems.push(`${label}.iv must be 12 bytes in base64.`);
  const data = base64Bytes(box.data);
  if (!data || data.length < 17) problems.push(`${label}.data must be base64 (the encrypted text and its 16-byte tag).`);
  return problems;
}

/** What is wrong with data/unlock.json, as a list of sentences (empty when it is fine). */
export function unlockProblems(config) {
  if (!isObject(config)) return ['Must be an object.'];
  const problems = [];
  const extra = extraKeys(config, UNLOCK_KEYS);
  if (extra.length) problems.push(`Has fields it should not: ${extra.join(', ')}. Only the encrypt script writes this file.`);
  if (config.format !== FORMAT) problems.push(`format must be ${FORMAT}.`);
  if (!Array.isArray(config.exams) || config.exams.some((id) => typeof id !== 'string' || !id)) {
    problems.push('exams must be a list of exam ids.');
    return problems;
  }
  if (new Set(config.exams).size !== config.exams.length) problems.push('exams lists an exam twice.');
  if (config.exams.length === 0) {
    if (config.kdf !== undefined || config.check !== undefined) problems.push('With no exams, leave out kdf and check.');
    return problems;
  }
  const kdf = config.kdf;
  if (!isObject(kdf)) problems.push('kdf is required once exams lists an exam.');
  else {
    const kdfExtra = extraKeys(kdf, KDF_KEYS);
    if (kdfExtra.length) problems.push(`kdf has fields it should not: ${kdfExtra.join(', ')}.`);
    if (kdf.name !== KDF_NAME) problems.push(`kdf.name must be "${KDF_NAME}".`);
    if (kdf.hash !== KDF_HASH) problems.push(`kdf.hash must be "${KDF_HASH}".`);
    if (!Number.isInteger(kdf.iterations) || kdf.iterations < MIN_ITERATIONS) problems.push(`kdf.iterations must be a whole number of at least ${MIN_ITERATIONS}.`);
    const salt = base64Bytes(kdf.salt);
    if (!salt || salt.length < 16) problems.push('kdf.salt must be at least 16 bytes in base64.');
  }
  problems.push(...boxProblems('check', config.check));
  return problems;
}

/** What is wrong with one exam's locked.json (empty when it is fine). */
export function lockedFileProblems(file, examId) {
  if (!isObject(file)) return ['Must be an object.'];
  const problems = [];
  const extra = extraKeys(file, LOCKED_KEYS);
  if (extra.length) problems.push(`Has fields it should not: ${extra.join(', ')}. Only the encrypt script writes this file, and nothing in it is readable.`);
  if (file.format !== FORMAT) problems.push(`format must be ${FORMAT}.`);
  if (file.exam !== examId) problems.push(`exam must be "${examId}".`);
  problems.push(...boxProblems('The file', { iv: file.iv, data: file.data }));
  return problems;
}

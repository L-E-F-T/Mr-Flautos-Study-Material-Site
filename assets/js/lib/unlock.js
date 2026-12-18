/**
 * Unlock: the class password opens the exact-wording packs on this device.
 *
 * His first rule: a student without the password sees the site exactly as before. So nothing
 * here can stop a page from loading: loadLockedContent never throws, asks only for the small
 * data/unlock.json until the device is unlocked, and gives back no packs on any problem. The
 * control is drawn only on an exam that data/unlock.json lists (a feature an exam does not have
 * is not shown at all).
 *
 * Unlocked, the key made from the password (never the password) is kept in a cookie for about
 * 30 days. The cookie's name carries the port, so the test ports (8081 to 8095) never share an
 * unlock with port 8080: browsers keep cookies by host, not by port. Lock deletes it.
 * The unlock link the encrypt script writes ("#ths-student=<key>"; the older "#unlock=<key>" still works) does the same with no typing.
 * Web Crypto works only on https and localhost, so elsewhere the control is not shown.
 * The file formats are in lib/locked-format.js; the encrypt script is tools/encrypt-exact.mjs.
 */
import { h, mount, icon } from './dom.js';
import {
  UNLOCK_PATH, CHECK_TEXT, base64Bytes, bytesBase64, checkAad, examAad, lockedFileProblems, lockedPath, unlockProblems,
} from './locked-format.js';

const COOKIE_SECONDS = 30 * 24 * 60 * 60;

function cookieName() {
  const port = window.location.port;
  return port ? `certprep-unlock-${port}` : 'certprep-unlock';
}

/** The site's own folder (the repository's sub-path on GitHub Pages), so no other site gets it. */
function cookieAttributes(maxAge) {
  const path = new URL('.', document.baseURI).pathname || '/';
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  return `; Max-Age=${maxAge}; Path=${path}; SameSite=Strict${secure}`;
}

function toUrlSafe(base64) {
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromUrlSafe(text) {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  return base64 + '='.repeat((4 - (base64.length % 4)) % 4);
}

/**
 * The locked view for this tab (his ask, 2026-12-18: see the site as a student without the link
 * does, to check the regular content). locked/ sets it and locked/?off clears it; it lives in
 * sessionStorage, so it ends with the tab and never touches the saved key.
 */
const FORCE_LOCKED = 'certprep-force-locked';
function forcedLocked() {
  try {
    return window.sessionStorage.getItem(FORCE_LOCKED) === '1';
  } catch {
    return false;
  }
}

function savedKey() {
  if (forcedLocked()) return null;
  try {
    const name = `${cookieName()}=`;
    const entry = document.cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(name));
    if (!entry) return null;
    const bytes = base64Bytes(fromUrlSafe(entry.slice(name.length)));
    return bytes && bytes.length === 32 ? bytes : null;
  } catch {
    return null;
  }
}

function saveKey(bytes) {
  document.cookie = `${cookieName()}=${toUrlSafe(bytesBase64(bytes))}${cookieAttributes(COOKIE_SECONDS)}`;
}

function forgetKey() {
  try {
    document.cookie = `${cookieName()}=${cookieAttributes(0)}`;
  } catch {
    /* cookies blocked: nothing was saved */
  }
}

function hasWebCrypto() {
  return Boolean(window.isSecureContext && window.crypto && window.crypto.subtle && typeof TextEncoder === 'function');
}

async function deriveKey(password, kdf) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: kdf.hash, salt: base64Bytes(kdf.salt), iterations: kdf.iterations }, base, 256,
  );
  return new Uint8Array(bits);
}

async function decryptText(keyBytes, box, aad) {
  const key = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: base64Bytes(box.iv), additionalData: new TextEncoder().encode(aad), tagLength: 128 },
    key, base64Bytes(box.data),
  );
  return new TextDecoder().decode(plain);
}

/**
 * The unlock link (tools/encrypt-exact.mjs writes it): "#ths-student=<key>" at the end of the address (his name for it, 2026-12-18; "#unlock=<key>" links already shared still work).
 * The part after "#" never goes to a server. A key that opens the check is saved like a typed
 * password; the "#ths-student=" part is then taken out of the address bar either way, so it is not
 * left on screen or in the history.
 */
async function takeUnlockLink(config) {
  const match = window.location.hash.match(/^#(?:ths-student|unlock)=([A-Za-z0-9_-]{43})$/);
  if (!match) return;
  try {
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  } catch {
    /* the address stays as it is */
  }
  const keyBytes = base64Bytes(fromUrlSafe(match[1]));
  if (!keyBytes || keyBytes.length !== 32) return;
  try {
    if (await decryptText(keyBytes, config.check, checkAad(config.kdf.salt)) === CHECK_TEXT) saveKey(keyBytes);
  } catch {
    /* an old or broken link: nothing is saved */
  }
}

// The link opened on the page it points to only changes the "#" part, which does not load the
// page again: load it, so the link is read.
window.addEventListener('hashchange', () => {
  if (/^#(?:ths-student|unlock)=/.test(window.location.hash)) window.location.reload();
});

/**
 * The home page takes the unlock link too (his word, 2026-12-18: the link opens on the home page).
 * It saves the key for the whole site and takes "#ths-student=" out of the address bar; the
 * course pages then load the locked packs. Never throws.
 */
export async function takeUnlockLinkOnly(readJSON) {
  try {
    if (!/^#(?:ths-student|unlock)=/.test(window.location.hash) || !hasWebCrypto()) return;
    const config = await readJSON(UNLOCK_PATH, { optional: true });
    if (!config || unlockProblems(config).length > 0) return;
    await takeUnlockLink(config);
  } catch {
    /* the link is extra: the page goes on without it */
  }
}

/**
 * The exams whose locked packs this device can open (its saved key passes the check), for the
 * home page: an exam with only locked questions (A+ Core 2) still gets its Practice test button
 * on an unlocked device. Resolves to [] when locked. Never throws.
 */
export async function unlockedExamIds(readJSON) {
  try {
    const keyBytes = savedKey();
    if (!keyBytes || !hasWebCrypto()) return [];
    const config = await readJSON(UNLOCK_PATH, { optional: true });
    if (!config || unlockProblems(config).length > 0) return [];
    if (await decryptText(keyBytes, config.check, checkAad(config.kdf.salt)) !== CHECK_TEXT) return [];
    return config.exams.slice();
  } catch {
    return [];
  }
}

/**
 * The locked packs of one exam, for bootExamPage. Resolves to
 *   { offered, unlocked, questionPacks, flashcardPacks, config }
 * offered: the exam has locked packs (the control is drawn). unlocked: this device's key
 * opened them, and the packs are { path, visibility: 'locked', data } like the public ones.
 * Never throws.
 */
export async function loadLockedContent(readJSON, exam) {
  const result = { offered: false, unlocked: false, questionPacks: [], flashcardPacks: [], config: null };
  try {
    if (!exam || !exam.dataPath || !hasWebCrypto()) return result;
    const config = await readJSON(UNLOCK_PATH, { optional: true });
    if (!config || unlockProblems(config).length > 0 || !config.exams.includes(exam.id)) return result;
    result.offered = true;
    result.config = config;

    await takeUnlockLink(config);
    const keyBytes = savedKey();
    if (!keyBytes) return result;
    const path = lockedPath(exam);
    const file = await readJSON(path);
    if (lockedFileProblems(file, exam.id).length > 0) return result;
    let payload;
    try {
      payload = JSON.parse(await decryptText(keyBytes, file, examAad(exam.id, config.kdf.salt)));
    } catch {
      // A key from an older password: forget it, so the control offers Unlock again.
      forgetKey();
      return result;
    }
    const folder = path.replace(/\.json$/, '');
    const packs = (list) => (Array.isArray(list) ? list : [])
      .filter((pack) => pack && typeof pack.name === 'string' && pack.data && typeof pack.data === 'object')
      .map((pack) => ({ path: `${folder}/${pack.name}`, visibility: 'locked', data: pack.data }));
    result.questionPacks = packs(payload && payload.questionPacks);
    result.flashcardPacks = packs(payload && payload.flashcardPacks);
    result.unlocked = true;
  } catch {
    /* the file could not be read: the page goes on without the locked packs */
  }
  return result;
}

/** Unlock or Lock, in the page footer, for an exam that has locked packs. */
// Mr. Flauto, 2026-12-18: "hide the lock on the site too it shouldnt even be behind a password only a
// special link". No Unlock or Lock control shows: the "#ths-student=" link is the only way in. Set this
// to true to bring the control back.
const SHOW_CONTROL = false;

export function mountUnlockControl(locked) {
  if (!SHOW_CONTROL || !locked || !locked.offered) return;
  const footer = document.querySelector('.site-footer .wrap');
  if (!footer) return;
  const box = h('div', { class: 'unlock-box' });
  footer.prepend(box);

  if (locked.unlocked) {
    mount(box, h('button', {
      type: 'button',
      class: 'btn btn-sm',
      onClick: () => {
        forgetKey();
        window.location.reload();
      },
    }, icon('unlock'), 'Lock'));
    return;
  }

  const showButton = (focus) => {
    const button = h('button', { type: 'button', class: 'btn btn-sm', onClick: showForm }, icon('lock'), 'Unlock');
    mount(box, button);
    if (focus) button.focus();
  };

  function showForm() {
    const input = h('input', {
      type: 'password', class: 'unlock-input', 'aria-label': 'Class password', placeholder: 'Class password',
      autocomplete: 'current-password', autocapitalize: 'off', spellcheck: 'false',
    });
    const submit = h('button', { type: 'submit', class: 'btn btn-sm btn-primary' }, 'Unlock');
    const cancel = h('button', { type: 'button', class: 'btn btn-sm btn-ghost', onClick: () => showButton(true) }, 'Cancel');
    input.addEventListener('input', () => input.removeAttribute('aria-invalid'));
    const form = h('form', { class: 'unlock-form' }, input, submit, cancel);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      // Trimmed like the first line of the password file the encrypt script reads.
      const password = input.value.trim().normalize('NFC');
      if (!password) {
        input.focus();
        return;
      }
      for (const control of [input, submit, cancel]) control.disabled = true;
      const config = locked.config;
      let keyBytes = null;
      try {
        keyBytes = await deriveKey(password, config.kdf);
        if (await decryptText(keyBytes, config.check, checkAad(config.kdf.salt)) !== CHECK_TEXT) keyBytes = null;
      } catch {
        keyBytes = null;
      }
      if (keyBytes) {
        saveKey(keyBytes);
        window.location.reload();
        return;
      }
      // A wrong password: the field again, nothing else.
      for (const control of [input, submit, cancel]) control.disabled = false;
      input.value = '';
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    });
    mount(box, form);
    input.focus();
  }

  showButton(false);
}

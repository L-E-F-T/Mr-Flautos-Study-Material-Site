/**
 * Unbiased randomness for shuffling decks and drawing practice questions.
 * Uses crypto.getRandomValues when available (all modern browsers and Node 19+).
 */

/** Random integer in [0, n). */
export function randomInt(n) {
  if (!(n > 1)) return 0;
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const limit = Math.floor(0x100000000 / n) * n; // rejection sampling avoids modulo bias
    const buffer = new Uint32Array(1);
    let value;
    do {
      cryptoApi.getRandomValues(buffer);
      value = buffer[0];
    } while (value >= limit);
    return value % n;
  }
  return Math.floor(Math.random() * n);
}

/**
 * True when the labels are the same words around one number each, and the numbers only rise or only
 * fall: PC 1 to PC 4, Cat 5e to Cat 7, /24 to /27. A letter right after a number sorts after the
 * bare number.
 */
function inOrder(labels) {
  const parts = labels.map((label) => {
    const m = String(label).replace(/(\d),(?=\d{3})/g, '$1').match(/^(\D*?)(-?\d+(?:\.\d+)?)([a-zA-Z]?)(\D*)$/);
    if (!m) return null;
    const suffix = m[3] && !/^[a-z]/i.test(m[4]) ? m[3].toLowerCase() : ''; // the e of 5e, not the m of 5ms
    return { words: `${m[1].trim()}#${suffix ? '' : m[3]}${m[4].trim()}`, number: Number(m[2]), suffix };
  });
  if (parts.length < 2 || !parts.every((part) => part && part.words === parts[0].words)) return false;
  const steps = parts.slice(1).map((b, i) => {
    const a = parts[i];
    if (a.number !== b.number) return a.number < b.number ? 1 : -1;
    if (a.suffix !== b.suffix) return a.suffix < b.suffix ? 1 : -1;
    return 0;
  });
  return steps[0] !== 0 && steps.every((step) => step === steps[0]);
}

/**
 * Fisher–Yates shuffle, in place. Returns the same array. `labels` (optional) is the text of each
 * item: when the texts stand in number order, the items keep the order they have.
 */
export function shuffle(array, labels = null) {
  if (labels && inOrder(labels)) return array;
  for (let i = array.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

/** n distinct random items from an array (fewer if the array is shorter). */
export function sample(array, n) {
  const count = Math.max(0, Math.min(n, array.length));
  return shuffle([...array]).slice(0, count);
}

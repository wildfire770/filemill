// Create a password (FM-121, mock "FileMill Create"). Everything happens in this browser: words and characters are
// picked with crypto.getRandomValues, and nothing is sent, saved or logged.

const SETS = { upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', lower: 'abcdefghijklmnopqrstuvwxyz', digits: '0123456789', symbols: '!@#$%^&*-_=+?' };
export const LOOK_ALIKES = '0Ol1I';
const SYMS = '!?#$%&*+';
const GUESSES = 1e6; // a stolen password file attacked at a million guesses a second (bcrypt-style slow hashing is far slower)

// A fair pick from 0..n-1: no modulo bias.
export function rnd(n) {
  const a = new Uint32Array(1), lim = Math.floor(0x100000000 / n) * n;
  let x;
  do { crypto.getRandomValues(a); x = a[0]; } while (x >= lim);
  return x % n;
}
const pick = list => list[rnd(list.length)];

// The EFF long word list (7,776 words, CC BY 3.0), loaded once, the first time it's needed.
let words = null;
export async function loadWords(base = '') {
  if (words) return words;
  const r = await fetch(`${base}words/eff-large.txt`);
  if (!r.ok) throw new Error("Couldn't load the word list. Reload the page and try again.");
  words = (await r.text()).split('\n').map(w => w.trim()).filter(Boolean);
  return words;
}

// What the options become once the company's rules are applied: rules switch things on, never off.
export function effective(o, rules) {
  const r = rules || null;
  return {
    mode: r && !r.phrase ? 'password' : o.mode,
    words: o.words, sep: o.sep,
    caps: r && r.upper && o.caps === 'none' ? 'first' : o.caps,
    num: o.num || !!(r && r.number), sym: o.sym || !!(r && r.symbol),
    len: Math.max(o.len, r ? r.min : 8),
    upper: o.upper || !!(r && r.upper), lower: o.lower || !!(r && r.lower), digits: o.digits || !!(r && r.number), symbols: o.symbols || !!(r && r.symbol),
    look: o.look, excl: o.excl || '', min: r ? r.min : 0,
  };
}

// The characters a password can use, after look-alikes and excluded characters are left out.
export function pools(e) {
  const drop = (e.look ? LOOK_ALIKES : '') + e.excl;
  return ['upper', 'lower', 'digits', 'symbols'].filter(k => e[k]).map(k => [...SETS[k]].filter(c => !drop.includes(c)).join('')).filter(Boolean);
}

// One passphrase: words from the list, then capitals, a number and a symbol as asked. Strength counts only the
// random choices: log2(7776) per word, plus where the number and symbol went.
export function makePhrase(e, list = words) {
  for (let tries = 0; tries < 60; tries++) {
    let w = Array.from({ length: e.words }, () => pick(list));
    if (e.caps === 'first') w = w.map(x => x[0].toUpperCase() + x.slice(1));
    if (e.caps === 'one') { const i = rnd(w.length); w[i] = w[i].toUpperCase(); }
    if (e.num) { const i = rnd(w.length); w[i] += String(rnd(10)); }
    if (e.sym) { const i = rnd(w.length); w[i] += pick(SYMS); }
    const value = w.join(e.sep);
    if (value.length >= e.min) {
      const bits = w.length * Math.log2(list.length) + (e.num ? Math.log2(10 * w.length) : 0) + (e.sym ? Math.log2(SYMS.length * w.length) : 0) + (e.caps === 'one' ? Math.log2(w.length) : 0);
      return { value, parts: w, bits };
    }
  }
  return null; // too short for the company minimum: the page adds a word
}

// One password: every kind that's on appears at least once, the rest are random, then shuffled.
export function makePassword(e) {
  const ps = pools(e);
  if (!ps.length) return null;
  const all = ps.join('');
  const out = ps.map(p => pick(p));
  while (out.length < e.len) out.push(pick(all));
  for (let i = out.length - 1; i > 0; i--) { const j = rnd(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return { value: out.join(''), parts: out, bits: e.len * Math.log2(all.length), pool: all.length };
}

export function make(e, list = words) {
  if (e.mode === 'password') return makePassword(e);
  let r = makePhrase(e, list), extra = 0;
  while (!r && extra < 4) r = makePhrase({ ...e, words: e.words + ++extra }, list);
  return r;
}

export function timeText(bits) {
  const sec = Math.pow(2, bits - 1) / GUESSES, yr = sec / 31557600;
  if (sec < 60) return 'a few seconds';
  if (sec < 3600) return `about ${Math.round(sec / 60)} minutes`;
  if (sec < 86400) return `about ${Math.round(sec / 3600)} hours`;
  if (sec < 86400 * 60) return `about ${Math.round(sec / 86400)} days`;
  if (yr < 1) return `about ${Math.round(sec / 2629800)} months`;
  if (yr < 100) return `about ${Math.round(yr)} years`;
  return yr < 1e6 ? 'thousands of years' : 'millions of years';
}

// Strength in plain words (never just "77 bits"): 1 weak, 2 OK, 3 strong, 4 very strong.
export function band(bits) {
  const yr = Math.pow(2, bits - 1) / GUESSES / 31557600;
  if (yr >= 100) return { n: 4, label: 'Very strong:', sub: 'would take centuries to guess.', tone: 'ok' };
  if (yr >= 1) return { n: 3, label: 'Strong:', sub: 'would take years to guess.', tone: 'ok' };
  if (yr >= 1 / 365) return { n: 2, label: 'OK,', sub: 'but longer is safer.', tone: 'warn' };
  return { n: 1, label: 'Weak:', sub: 'could be guessed in less than a day.', tone: 'bad' };
}

// The note staff see when their company has rules, e.g. "at least 14 characters with a number".
export function rulesNote(r, company) {
  const need = [r.upper && 'a capital letter', r.lower && 'a small letter', r.number && 'a number', r.symbol && 'a symbol'].filter(Boolean);
  const list = need.length > 1 ? `${need.slice(0, -1).join(', ')} and ${need[need.length - 1]}` : need[0];
  return `${company || 'Your company'} asks for at least ${r.min} characters${list ? ` with ${list}` : ''}${r.phrase ? '' : ', and passwords rather than passphrases'}. Everything made here follows that.`;
}

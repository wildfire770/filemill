// "Is this password safe to use?" (FM-143 F, mock "FileMill Check and Fix v2"). Everything happens in this browser:
// nothing is sent, saved or logged. FileMill never goes online, so it can't ask a breach service; it judges length and
// patterns and compares with a list of the 100,000 most common passwords that ships with FileMill (the NCSC's list, from
// Have I Been Pwned). The best answer is "Strong", never "hasn't been leaked".

let common = null, words = null;
export async function load(base = '') {
  if (common) return;
  const get = async f => { const r = await fetch(`${base}words/${f}`); if (!r.ok) throw new Error('Couldn’t load the password list. Reload the page and try again.'); return (await r.text()).split('\n').map(w => w.trim()).filter(Boolean); };
  const [list, eff] = await Promise.all([get('common-passwords.txt'), get('eff-large.txt')]);
  common = new Set(list);
  // Words and names to look for inside a password: common passwords that are just letters (monkey, jessica, dragon),
  // and the EFF word list. Five letters or more, so "and" or "the" inside a passphrase don't count.
  words = [...new Set([...list.filter(w => /^[a-z]{5,12}$/.test(w)), ...eff.filter(w => w.length >= 6)])].sort((a, b) => b.length - a.length);
}
export const ready = () => !!common;

const LEET = { '@': 'a', 4: 'a', 3: 'e', 1: 'i', '!': 'i', 0: 'o', $: 's', 5: 's', 7: 't' };
const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1qaz2wsx', 'qazwsx', '1234567890', '0987654321', 'abcdefghij'];
const NAMES = new Set(['james', 'john', 'robert', 'michael', 'william', 'david', 'richard', 'joseph', 'thomas', 'charles', 'daniel', 'matthew', 'anthony',
  'mark', 'paul', 'steven', 'andrew', 'joshua', 'kevin', 'brian', 'george', 'edward', 'ryan', 'jacob', 'mary', 'patricia', 'jennifer', 'linda', 'elizabeth',
  'barbara', 'susan', 'jessica', 'sarah', 'karen', 'nancy', 'lisa', 'betty', 'margaret', 'sandra', 'ashley', 'emily', 'michelle', 'amanda', 'melissa',
  'stephanie', 'rebecca', 'laura', 'emma', 'olivia', 'sophia', 'charlotte', 'amelia', 'oliver', 'harry', 'jack', 'charlie', 'thomas', 'samantha', 'nicole']);

const plainOf = p => p.replace(/[@4310!$57]/g, c => LEET[c] || c);
// The longest run that follows the keyboard or counts up or down, in either direction.
function keyRun(p) {
  let best = '';
  for (const row of KEYS) for (const r of [row, [...row].reverse().join('')]) {
    for (let n = Math.min(r.length, p.length); n >= 4 && n > best.length; n--) {
      for (let i = 0; i + n <= r.length; i++) if (p.includes(r.slice(i, i + n))) { best = r.slice(i, i + n); break; }
      if (best.length === n) break;
    }
  }
  return best;
}
const repeated = p => (p.match(/(.)\1{3,}/) || p.match(/(.{2,4})\1{2,}/) || [])[0] || '';

export function judge(pw) {
  if (!pw) return null;
  const p = pw.toLowerCase(), ev = [], n = [...pw].length;
  const strip = p.replace(/[^a-z0-9]+$/, '').replace(/\d+$/, '').replace(/[^a-z0-9]+$/, '');
  // 1. On the list (as typed, or with the usual tweaks undone: capitals, a number or symbol on the end, letters swapped for look-alikes).
  const hit = common.has(p) ? 'as' : common.has(plainOf(p)) ? 'leet' : strip.length >= 4 && strip !== p && common.has(strip) ? 'base' : null;
  if (hit === 'as') return { tone: 'dont', label: 'Don’t use it', reason: 'It’s one of the most common passwords. It would be guessed in seconds.', ev: ['It’s on the list of the 100,000 most common passwords that comes with FileMill', 'Guessing programs try this list first', `${n} characters`] };
  if (hit === 'leet') return { tone: 'dont', label: 'Don’t use it', reason: 'It’s a common password with letters swapped for numbers or symbols. Guessing programs try those swaps too.', ev: [`It’s “${plainOf(p)}”, which is on FileMill’s list of common passwords`, 'Swapping a for @ or o for 0 doesn’t slow a guessing program down', `${n} characters`] };
  // 2. How many guesses it would take, less what the patterns give away.
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26; if (/[A-Z]/.test(pw)) pool += 26; if (/\d/.test(pw)) pool += 10; if (/[^a-zA-Z0-9]/.test(pw)) pool += 32;
  let bits = n * Math.log2(pool || 1);
  const parts = [];
  if (hit === 'base') { bits = Math.min(bits, 17 + Math.log2(Math.max(1, n - strip.length)) * 4); parts.push('a common password with something added'); ev.push(`It starts with “${strip}”, one of the most common passwords`); }
  const plain = plainOf(p);
  // A word or pattern only counts when it's a big part of the password: a passphrase is made of words on purpose.
  const big = x => x && (n < 12 || x.length >= n * 0.4);
  const word = hit ? null : words.find(w => plain.includes(w) && big(w));
  if (word) { bits -= word.length * 3.2; const nm = NAMES.has(word); parts.push(nm ? 'a name' : 'a common word'); ev.push(`“${word}” is ${nm ? 'a common name' : 'a common word'}`); }
  const key = big(keyRun(p)) ? keyRun(p) : '';
  if (key) { bits -= key.length * 3.3; parts.push('a keyboard pattern'); ev.push(`“${key}” is ${/^\d+$/.test(key) ? 'counting' : 'a pattern on the keyboard'}`); }
  const rep = !key && repeated(p);
  if (rep) { bits -= rep.length * 3; parts.push('repeated characters'); ev.push(`“${rep}” repeats`); }
  const year = (pw.match(/(?:19[5-9]\d|20[0-4]\d)/) || [])[0];
  if (year) { bits -= 10; parts.push('a year'); ev.push(`“${year}” looks like a year`); }
  const short = n < 12;
  ev.unshift(short ? `Only ${n} characters. 12 or more is much harder to guess.` : `${n} characters, which helps`);
  const when = bits < 28 ? 'seconds' : bits < 40 ? 'hours' : bits < 50 ? 'days' : bits < 60 ? 'months' : bits < 70 ? 'years' : 'centuries';
  if (bits < 28) return { tone: 'dont', label: 'Don’t use it', reason: `It would be guessed in ${when}.`, ev: ev.slice(0, 3) };
  if (short || parts.length || bits < 60) {
    const uses = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
    const sentence = short ? (uses ? `It’s short, and uses ${uses}` : 'It’s short') : uses ? `It uses ${uses}` : 'It could be longer';
    const fast = ['seconds', 'hours', 'days', 'months'].includes(when);
    return { tone: 'careful', label: 'Be careful', reason: fast ? `${sentence}. It could be guessed in ${when}.` : `${sentence}. Guessing programs try ${short ? 'short passwords' : parts.length ? 'those' : 'these'} first; 12 characters or more, with no names or years, is safer.`, ev: ev.slice(0, 3) };
  }
  return { tone: 'strong', label: 'Strong', reason: `It would take ${when} to guess.`, ev: [ev[0], 'No common words, names, years or keyboard patterns found', 'It isn’t on FileMill’s list of common passwords. No list has every leak, so use it for one account only.'] };
}

export const SAMPLES = ['Summer2024!', 'P@ssw0rd', 'jessica1985', 'qwerty123', 'Harbour-Lantern-Maple-7'];

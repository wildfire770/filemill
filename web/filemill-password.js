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

// ---- Themed passphrases (IK-151, the maintainer's idea; mock "FileMill Create") --------------------------------------
// People remember words from a world they love. FileMill's own word lists for a few everyday themes (nothing copied
// from a film or franchise; "Your own words" is how a fan gets theirs), and every phrase is scored as if an attacker
// knows the theme. When that isn't strong, random words from the full list are added, and the page says so.
export const THEMES = [
  { id: 'space', t: 'Space', d: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM2.5 15.5c1 2 8.5 0 13-3s7-6 6-7.5c-.6-.9-2.6-.8-5.1.1', w: 'astronaut asteroid comet galaxy nebula rocket orbit lunar crater meteor saturn jupiter mars venus pluto mercury neptune satellite capsule launch gravity eclipse quasar pulsar cosmos starship telescope module shuttle airlock helmet visor beacon probe rover lander booster thruster nova cluster solar sunspot aurora vacuum zenith horizon station antenna signal radar stardust wormhole moonbase spacesuit countdown liftoff payload cockpit hatch orbiter planet meteorite alien' },
  { id: 'fantasy', t: 'Fantasy', d: 'M4 21V9l2 1V6h2v4l2-1V5l2-2 2 2v4l2 1V6h2v4l2-1v12ZM10 21v-4a2 2 0 0 1 4 0v4', w: 'dragon wizard castle goblin elf dwarf knight sword shield potion spell wand scroll crown throne tower dungeon griffin unicorn phoenix troll ogre fairy pixie wyvern quest tavern bard ranger rogue cloak amulet rune relic chalice dagger lance armor banner forest cavern hydra kraken sorcerer witch cauldron oracle prophecy realm kingdom citadel moat drawbridge squire herald lute torch lantern map compass treasure goblet gem riddle' },
  { id: 'football', t: 'Football', d: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7l4 3-1.5 5h-5L8 10ZM12 3v4M16 10l4.5-1.5M14.5 15l2.5 4M9.5 15 7 19M8 10 3.5 8.5', w: 'goal striker keeper defender midfield winger captain referee whistle penalty corner header volley tackle dribble pass cross freekick offside kickoff stadium terrace pitch turf boots shinpad jersey scarf derby league cup trophy final season fixture transfer manager coach bench substitute halftime injury replay chant anthem flag ball net post crossbar foul card save clearance assist hattrick nutmeg touchline dugout scout academy sponsor mascot fans away home volleyed' },
  { id: 'cooking', t: 'Cooking', d: 'M4 11h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4ZM2 11h20M9 7c0-1 1-1 1-2s-1-1-1-2M14 7c0-1 1-1 1-2s-1-1-1-2', w: 'pan pot whisk ladle spatula oven grill kettle skillet wok bake roast simmer braise knead dough flour butter sugar salt pepper garlic onion basil thyme rosemary ginger lemon honey vanilla cinnamon nutmeg saffron risotto pasta noodle dumpling pancake waffle muffin crumble custard pudding soup stew curry chutney pickle sauce gravy toast bagel crouton apron colander grater peeler rollingpin tongs timer recipe pantry larder spoon fork' },
  { id: 'music', t: 'Music', d: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z', w: 'guitar piano violin cello drum trumpet saxophone flute clarinet banjo ukulele harp bass tuba trombone oboe melody harmony rhythm tempo chord riff solo chorus verse bridge lyric ballad anthem encore concert festival stage amplifier speaker vinyl record cassette tape playlist album single studio microphone headphones metronome tuner string drumstick cymbal snare tambourine maraca organ synth beat groove jazz blues rock reggae opera choir' },
  { id: 'sea', t: 'The sea', d: 'M2 12c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2M2 18c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2M2 6c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2', w: 'ocean wave tide harbor lighthouse anchor sailor ship yacht dinghy canoe kayak oar sail mast rudder compass buoy pier jetty dock coral reef shell pebble sand dune seagull pelican puffin albatross dolphin whale seal otter octopus squid jellyfish starfish crab lobster shrimp oyster mussel kelp seaweed driftwood current lagoon cove bay island atoll iceberg storm breeze spray foam surf snorkel rockpool' },
  { id: 'gardens', t: 'Gardens', d: 'M12 21v-9M12 12C12 7 8 5 4 5c0 4 3 7 8 7ZM12 14c0-4 3-7 8-7 0 4-3 7-8 7ZM7 21h10', w: 'rose tulip daisy lily orchid fern ivy moss hedge lawn shed trowel spade rake hoe hose seed bulb sprout blossom petal stem root leaf compost mulch soil greenhouse trellis pergola arbor bench fountain pond path gate fence wheelbarrow gnome bee butterfly ladybird worm snail robin sparrow apple pear plum cherry strawberry raspberry tomato bean pea lettuce carrot pumpkin herb lavender sunflower bluebell poppy' },
  { id: 'film', t: 'Film night', d: 'M3 10h18v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1ZM3 10l1.5-5.5 16 4.3L21 10M8 5.5l2.5 4M13 6.8l2.5 4', w: 'popcorn ticket cinema screen projector reel trailer premiere director actor script scene camera clapper studio sequel prequel blockbuster matinee usher curtain seat balcony soundtrack credits stunt hero villain sidekick plot twist cliffhanger montage closeup zoom fade dolly crane costume makeup prop spotlight carpet award festival critic review rating noir western musical comedy thriller horror romance cartoon documentary nachos soda sofa blanket remote' }
].map(t => ({ ...t, words: [...new Set(t.w.split(' '))] }));
export const OWN_THEME = { id: 'own', t: 'Your own words', d: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z' };
const an = w => (/^[aeiou]/.test(w) ? 'an ' : 'a ') + w;

// A small picture to remember it by: "a comet on the orbit with a rocket, carrying a probe".
export function picture(w, ri) {
  const starts = [x => `${an(x[0])} on the ${x[1]} with ${an(x[2])}`, x => `${an(x[0])} hiding in ${an(x[1])} by the ${x[2]}`, x => `${an(x[0])} and ${an(x[1])} racing to the ${x[2]}`];
  const more = [x => `, carrying ${an(x)}`, x => `, past ${an(x)}`, x => `, while ${an(x)} watches`, x => `, under ${an(x)}`, x => `, then ${an(x)}`, x => `, beside ${an(x)}`];
  return starts[ri % 3](w) + w.slice(3).map((x, i) => more[(i + ri * 2) % more.length](x)).join('');
}

// Your own words: lower case letters only, 2 to 20 of them; 8 to 30 words make a list.
export const cleanWord = w => w.trim().toLowerCase().replace(/[^\p{L}]/gu, '').slice(0, 20);
export const OWN_MIN = 8, OWN_MAX = 30;

// Three themed passphrases. `n` words from the theme (no repeats), plus `k` random words from the full list, the
// smallest k that makes it Strong (years to guess) and long enough for the company's minimum. Capitals and the mark
// between words are picked at random too, and one number is always added (a symbol when asked).
export function makeThemed(list, n, e, full = words, extra = 0) {
  const L = list.length;
  if (L < 3) return { ready: false, rows: [], bits: 0, k: 0, L, n: 0 };
  n = Math.min(n, L);
  let base = 2 + Math.log2(3);
  for (let i = 0; i < n; i++) base += Math.log2(L - i);
  const bitsFor = k => base + k * Math.log2(full.length) + Math.log2(10 * (n + k)) + (e.sym ? Math.log2(SYMS.length * (n + k)) : 0);
  let k = 0;
  while (k < 3 && band(bitsFor(k)).n < 3) k++;
  k += extra;   // more words when the company's minimum length needs them
  const cap = w => w[0].toUpperCase() + w.slice(1);
  const one = ri => {
    const pool = [...list], ws = [];
    for (let i = 0; i < n; i++) ws.push({ w: pool.splice(rnd(pool.length), 1)[0], added: false });
    for (let j = 0; j < k; j++) ws.splice(rnd(ws.length + 1), 0, { w: pick(full), added: true });
    const pat = rnd(4), sep = pick(['.', '-', '_']), N = ws.length;
    ws.forEach((x, i) => { x.out = pat === 0 && i === 0 ? cap(x.w) : pat === 1 && (i === 0 || i === N - 1) ? x.w.toUpperCase() : pat === 2 ? cap(x.w) : pat === 3 && i === Math.floor(N / 2) ? x.w.toUpperCase() : x.w; });
    ws[rnd(N)].out += String(rnd(10));
    if (e.sym) ws[rnd(N)].out += pick(SYMS);
    return { value: ws.map(x => x.out).join(sep), ws, sep, picture: picture(ws.filter(x => !x.added).map(x => x.w).concat(ws.filter(x => x.added).map(x => x.w)), ri) };
  };
  const rows = [0, 1, 2].map(ri => { let r = one(ri), t = 0; while (r.value.length < e.min && t++ < 40) r = one(ri); return r; });
  if (rows.some(r => r.value.length < e.min) && extra < 6) return makeThemed(list, n, e, full, extra + 1);
  return { ready: true, rows, bits: bitsFor(k), k, L, n };
}

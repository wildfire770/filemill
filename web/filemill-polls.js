// Polls and forms (FM-141, docs/plans/polls.md). Its own little app inside Create:
//   #create-poll            your polls and the starters
//   #create-poll/new        the builder (a starter or a blank poll)
//   #create-poll/<id>       answer it; for the person who made it, results and sharing too
//   #create-poll/<id>/edit  change it
// The short link /p/<id> (for sharing and QR codes) lands on #create-poll/<id>.
import { html, Component } from './vendor/htm-preact-standalone.js';
import * as V from './filemill-pollviz.js';
import * as QR from './filemill-qr.js';
import * as PIC from './filemill-picture.js';
import { icsFile } from './filemill-create.js';

const KEYS = 'filemill-polls';
const keys = () => { try { return JSON.parse(localStorage.getItem(KEYS) || '{}') || {}; } catch (e) { return {}; } };
const keep = (id, key) => { try { localStorage.setItem(KEYS, JSON.stringify({ ...keys(), [id]: key })); } catch (e) {} };
const forget = id => { try { const k = keys(); delete k[id]; localStorage.setItem(KEYS, JSON.stringify(k)); } catch (e) {} };
const rid = p => p + Math.random().toString(36).slice(2, 8);

async function call(path, { method = 'GET', body, id } = {}) {
  const headers = { Accept: 'application/json' }, k = id && keys()[id];
  if (k) headers['X-Poll-Key'] = k;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(path, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) });
  let d = null;
  try { d = await r.json(); } catch (e) {}
  if (!r.ok) { const e = new Error((d && d.detail) || `Something went wrong (${r.status}). Try again.`); e.status = r.status; throw e; }
  return d;
}

// ---- What people can ask ---------------------------------------------------------------------------------------------
export const TYPES = [
  { id: 'single', t: 'One choice', sub: 'Pick one of a list', icon: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z' },
  { id: 'multi', t: 'Several choices', sub: 'Tick all that apply', icon: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11' },
  { id: 'yesno', t: 'Yes, no or maybe', sub: 'One quick answer', icon: 'M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z' },
  { id: 'dates', t: 'Find a date', sub: 'Which days and times work', icon: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01' },
  { id: 'rating', t: 'Rating', sub: 'Stars, or 1 to 10', icon: 'm12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2Z' },
  { id: 'nps', t: 'Would you recommend it?', sub: 'Net Promoter Score, 0 to 10', icon: 'M3 3v18h18M7 14l4-4 4 4 5-5' },
  { id: 'ranking', t: 'Put in order', sub: 'Rank the choices, with ranked-choice results', icon: 'M11 5h10M11 12h10M11 19h10M4 4h1v4M4 8h2M6 19H4c0-1 2-2 2-3s-1-1.5-2-1' },
  { id: 'likert', t: 'Agree or disagree', sub: 'Statements on a scale', icon: 'M3 6h18M3 12h18M3 18h18M8 3v18M16 3v18' },
  { id: 'number', t: 'A number', sub: 'A guess, an estimate or a count', icon: 'M4 9h16M4 15h16M10 3 8 21M16 3l-2 18' },
  { id: 'words', t: 'Word cloud', sub: 'A word or two each', icon: 'M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z' },
  { id: 'text', t: 'Written answer', sub: 'Short or long text', icon: 'M17 6.1H3M21 12.1H3M15.1 18H3' },
];
const TYPE = Object.fromEntries(TYPES.map(t => [t.id, t]));
const LIKERT = { 5: ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'],
  7: ['Strongly disagree', 'Disagree', 'Somewhat disagree', 'Neutral', 'Somewhat agree', 'Agree', 'Strongly agree'] };
const opts = labels => labels.map(label => ({ id: rid('o'), label }));
const sts = labels => labels.map(label => ({ id: rid('t'), label }));
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const weekdays = (n, from = new Date()) => { const out = [], d = new Date(from); while (out.length < n) { d.setDate(d.getDate() + 1); if (d.getDay() % 6) out.push(ymd(d)); } return out; };

export function newQuestion(type) {
  const q = { id: rid('q'), type, title: '', help: '', required: !['text', 'words'].includes(type) };
  if (['single', 'multi', 'ranking'].includes(type)) Object.assign(q, { options: opts(['', '']), shuffle: false });
  if (type === 'single' || type === 'multi') Object.assign(q, { other: false, cap: '' });
  if (type === 'multi') Object.assign(q, { min: '', max: '' });
  if (type === 'yesno') q.maybe = true;
  if (type === 'dates') Object.assign(q, { slots: weekdays(3).map(date => ({ id: rid('s'), date, start: '', end: '' })), maybe: true, cap: '' });
  if (type === 'rating') Object.assign(q, { scale: 5, style: 'stars', low: '', high: '' });
  if (type === 'likert') Object.assign(q, { statements: sts(['', '']), points: 5 });
  if (type === 'number') Object.assign(q, { min: '', max: '', unit: '' });
  if (type === 'words') q.per = 3;
  if (type === 'text') Object.assign(q, { long: false, max: '' });
  return q;
}
const withQ = (type, o) => ({ ...newQuestion(type), ...o });
const SETTINGS = { names: 'private', results: 'after_vote', change: true, closes: null, max_answers: '', threshold: '', keep_days: 30, guests: false };

// Starters: the jobs people make polls for. Each fills the builder; nothing is made until "Publish".
export const STARTERS = [
  { id: 'quick', t: 'Quick poll', sub: 'One question, a few choices', make: () => ({ title: '', questions: [withQ('single', {})], settings: {} }) },
  { id: 'date', t: 'Find a date', sub: 'Which days work for everyone', make: () => ({ title: '', questions: [withQ('dates', { title: 'Which days can you make?' })], settings: { names: 'public', results: 'always' } }) },
  { id: 'lunch', t: 'Team lunch vote', sub: 'Everyone sees the votes', make: () => ({ title: 'Team lunch', questions: [withQ('single', { title: 'Where shall we go for lunch?', options: opts(['Pizza', 'Sushi', 'Burgers', 'Salad bar']), other: true })], settings: { names: 'public', results: 'always' } }) },
  { id: 'signup', t: 'Sign up for a slot', sub: 'A limit on each slot', make: () => ({ title: 'Training sign-up', questions: [withQ('single', { title: 'Which session will you come to?', options: opts(['Monday 9:00', 'Monday 14:00', 'Tuesday 9:00']), cap: 8 })], settings: { names: 'public', results: 'always' } }) },
  { id: 'feedback', t: 'Meeting feedback', sub: 'Anonymous, two questions', make: () => ({ title: 'Meeting feedback', questions: [withQ('rating', { title: 'How useful was this meeting?', low: 'Not useful', high: 'Very useful' }), withQ('text', { title: 'What would make it better?', long: true })], settings: { names: 'anonymous' } }) },
  { id: 'pulse', t: 'Team pulse', sub: 'Anonymous eNPS and how people feel', make: () => ({ title: 'Team pulse', intro: 'Three minutes, and no one can see who said what.', questions: [withQ('nps', { title: 'How likely are you to recommend working here to a friend?' }), withQ('likert', { title: 'How much do you agree?', statements: sts(['I know what is expected of me', 'I have what I need to do my job well', 'I feel my work is valued']) }), withQ('text', { title: 'One thing we should change', long: true })], settings: { names: 'anonymous', results: 'after_close', threshold: 5 } }) },
  { id: 'retro', t: 'Team retro', sub: 'A word cloud, then what went well', make: () => ({ title: 'Retro', questions: [withQ('words', { title: 'One word for the last few weeks', per: 1, required: true }), withQ('text', { title: 'What went well?', long: true }), withQ('text', { title: 'What should we change?', long: true })], settings: { names: 'anonymous', results: 'always', threshold: 3 } }) },
  { id: 'training', t: 'Training feedback', sub: 'Rating, statements and comments', make: () => ({ title: 'Training feedback', questions: [withQ('rating', { title: 'Overall, how was the training?' }), withQ('likert', { title: 'How much do you agree?', statements: sts(['The content was relevant to my job', 'The trainer explained things clearly', 'I can use this at work straight away']) }), withQ('text', { title: 'Anything else?', long: true })], settings: { names: 'private' } }) },
  { id: 'rank', t: 'Rank the ideas', sub: 'Ranked choice picks a fair winner', make: () => ({ title: 'Which idea first?', questions: [withQ('ranking', { title: 'Put these in the order you would do them', options: opts(['', '', '']) })], settings: { names: 'private', results: 'after_vote' } }) },
  { id: 'guess', t: 'Icebreaker guess', sub: 'Guess a number, reveal at the end', make: () => ({ title: 'Guess!', questions: [withQ('number', { title: 'How many cups of coffee does the office drink in a week?', min: 0, unit: 'cups' })], settings: { names: 'public', results: 'after_close' } }) },
];

// ---- Words for people ------------------------------------------------------------------------------------------------
export const slotLabel = s => {
  const d = new Date(`${s.date}T12:00:00`);
  const day = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const t = x => { const [h, m] = x.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace(' ', '').toLowerCase(); };
  return s.start && s.end ? `${day}, ${t(s.start)}–${t(s.end)}` : s.start ? `${day}, ${t(s.start)}` : day;
};
const when = iso => iso ? new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const shortDay = iso => iso ? new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export function privacyLine(p) {
  const s = p.settings, who = p.owner || 'the person who made it';
  if (s.names === 'public') return 'Everyone who sees the results sees who answered what.';
  if (s.names === 'anonymous') return `Anonymous: no one, not even ${who}, can see who answered what.${s.threshold > 1 ? ` Results show once ${s.threshold} people have answered.` : ''}`;
  return `Only ${who} sees who answered what. Everyone else sees totals.`;
}
export const resultsLine = r => ({ always: 'Everyone can see the results as they come in.', after_vote: 'You see the results after you answer.', after_close: 'Results are shown when the poll closes.', owner: 'Only the person who made it sees the results.' }[r]);
const NAMES = [['public', 'Everyone sees', 'Names are shown next to the answers, like a sign-up sheet.'], ['private', 'Only you see', 'You see who said what; everyone else sees totals.'], ['anonymous', 'Anonymous', 'No one sees who said what, you and IT included.']];
const RESULTS = [['always', 'Any time'], ['after_vote', 'After they answer'], ['after_close', 'When it closes'], ['owner', 'Only me']];

// Shuffled the same way every time for this person and poll, so choices don't jump about when the page refreshes.
function shuffled(list, seed) {
  let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const a = list.slice(), rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// What the builder sends: blanks dropped, numbers as numbers. The server checks it all again.
export function toBody(d) {
  const num = v => (v === '' || v == null ? null : Number(v));
  const qs = d.questions.map(q => {
    const o = { ...q };
    if (o.options) o.options = o.options.filter(x => x.label.trim());
    if (o.statements) o.statements = o.statements.filter(x => x.label.trim());
    if (o.slots) o.slots = o.slots.filter(x => x.date);
    for (const k of ['cap', 'min', 'max']) if (k in o) o[k] = num(o[k]);
    return o;
  });
  const s = { ...SETTINGS, ...d.settings };
  return { title: d.title, intro: d.intro || '', thanks: d.thanks || '', questions: qs,
    settings: { ...s, max_answers: num(s.max_answers), threshold: num(s.threshold), keep_days: num(s.keep_days) } };
}

function multiHint(q) {
  const all = q.options.filter(o => o.label.trim()).length + (q.other ? 1 : 0), lo = Number(q.min) || 0, hi = Number(q.max) || all;
  if (lo && lo === hi) return `Pick ${lo}.`;
  const parts = [lo ? `at least ${lo}` : '', hi < all ? `up to ${hi}` : ''].filter(Boolean);
  return parts.length ? `Pick ${parts.join(' and ')}.` : '';
}

// ---- One question, as people answer it --------------------------------------------------------------------------------
function Ask({ q, v, set, seed, off, idp, Icon }) {
  const name = `${idp}-${q.id}`;
  const ordered = l => (q.shuffle ? shuffled(l, seed + q.id) : l);
  if (q.type === 'single' || q.type === 'multi') {
    const multi = q.type === 'multi', cur = multi ? (v || []) : v, isOther = x => x && typeof x === 'object';
    const other = multi ? (cur.find(isOther) || null) : isOther(cur) ? cur : null;
    const has = id => (multi ? cur.includes(id) : cur === id);
    const pick = id => set(multi ? (has(id) ? cur.filter(x => x !== id) : [...cur, id]) : id);
    const choices = ordered(q.options.filter(o => o.label.trim()));
    return html`<div class="pl-choices" role=${multi ? 'group' : 'radiogroup'} aria-labelledby=${`${name}-h`}>
      ${choices.map(o => html`<label key=${o.id} class=${`pl-choice${has(o.id) ? ' is-on' : ''}`}>
        <input type=${multi ? 'checkbox' : 'radio'} name=${name} checked=${has(o.id)} disabled=${off} onChange=${() => pick(o.id)} /><span>${o.label}</span></label>`)}
      ${q.other && html`<label class=${`pl-choice pl-other${other ? ' is-on' : ''}`}>
        <input type=${multi ? 'checkbox' : 'radio'} name=${name} checked=${!!other} disabled=${off} onChange=${() => set(multi ? (other ? cur.filter(x => !isOther(x)) : [...cur, { other: '' }]) : (other ? null : { other: '' }))} />
        <span>Other</span>${other && html`<input class="text-in" type="text" maxlength="200" aria-label="Your other answer" placeholder="Type your answer" disabled=${off} value=${other.other}
          onInput=${e => set(multi ? cur.map(x => (isOther(x) ? { other: e.target.value } : x)) : { other: e.target.value })} />`}</label>`}
      ${multi && multiHint(q) && html`<span class="muted pl-hint">${multiHint(q)}</span>`}
    </div>`;
  }
  if (q.type === 'yesno') {
    const list = q.maybe ? [['yes', 'Yes'], ['maybe', 'Maybe'], ['no', 'No']] : [['yes', 'Yes'], ['no', 'No']];
    return html`<div class="pl-yn" role="radiogroup" aria-labelledby=${`${name}-h`}>${list.map(([k, t]) => html`<button key=${k} type="button" role="radio" aria-checked=${v === k} class=${`pl-yn-b is-${k}${v === k ? ' is-on' : ''}`} disabled=${off} onClick=${() => set(v === k ? null : k)}>${t}</button>`)}</div>`;
  }
  if (q.type === 'dates') {
    const cur = v || {}, list = q.maybe ? [['yes', 'Yes'], ['maybe', 'If need be'], ['no', 'No']] : [['yes', 'Yes'], ['no', 'No']];
    return html`<div class="pl-dates" role="group" aria-labelledby=${`${name}-h`}>${q.slots.filter(s => s.date).map(s => html`<div key=${s.id} class="pl-date">
      <span class="pl-date-l">${slotLabel(s)}</span>
      <span class="pl-date-b" role="radiogroup" aria-label=${slotLabel(s)}>${list.map(([k, t]) => html`<button key=${k} type="button" role="radio" aria-checked=${(cur[s.id] || '') === k} class=${`pl-yn-b small is-${k}${cur[s.id] === k ? ' is-on' : ''}`} disabled=${off} onClick=${() => set({ ...cur, [s.id]: k })}>${t}</button>`)}</span></div>`)}
      ${Object.keys(cur).length > 0 && html`<span class="muted pl-hint">Days you leave blank count as no.</span>`}</div>`;
  }
  if (q.type === 'rating' || q.type === 'nps') {
    const nps = q.type === 'nps', lo = nps ? 0 : 1, hi = nps ? 10 : Number(q.scale) || 5, stars = !nps && q.style === 'stars' && hi === 5;
    const nums = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
    return html`<div class="pl-scale-w"><div class=${`pl-scale${stars ? ' is-stars' : ''}`} role="radiogroup" aria-labelledby=${`${name}-h`}>
      ${nums.map(n => html`<button key=${n} type="button" role="radio" aria-checked=${v === n} aria-label=${stars ? `${n} out of ${hi}` : String(n)} class=${`pl-num${v === n ? ' is-on' : ''}${stars && v != null && n <= v ? ' is-lit' : ''}`} disabled=${off} onClick=${() => set(v === n ? null : n)}>${stars ? html`<${Icon} d=${TYPE.rating.icon} size=${30} sw=${1.75} />` : n}</button>`)}</div>
      <div class="pl-ends muted"><span>${nps ? 'Not at all likely' : q.low}</span><span>${nps ? 'Extremely likely' : q.high}</span></div></div>`;
  }
  if (q.type === 'ranking') {
    const base = ordered(q.options.filter(o => o.label.trim())), order = v && v.length === base.length ? v : base.map(o => o.id);
    const label = Object.fromEntries(q.options.map(o => [o.id, o.label]));
    const move = (i, d) => { const a = order.slice(); [a[i], a[i + d]] = [a[i + d], a[i]]; set(a); };
    return html`<ol class="pl-rank" aria-labelledby=${`${name}-h`}>${order.map((id, i) => html`<li key=${id} class="pl-rank-i" draggable=${!off} onDragStart=${e => { e.dataTransfer.setData('text/plain', String(i)); }} onDragOver=${e => e.preventDefault()}
      onDrop=${e => { e.preventDefault(); const from = Number(e.dataTransfer.getData('text/plain')); if (Number.isInteger(from) && from !== i) { const a = order.slice(); a.splice(i, 0, ...a.splice(from, 1)); set(a); } }}>
      <span class="pl-rank-n">${i + 1}</span><span class="pl-rank-l">${label[id]}</span>
      <span class="pl-rank-btns"><button type="button" class="link-btn" aria-label=${`Move ${label[id]} up`} disabled=${off || i === 0} onClick=${() => move(i, -1)}>↑</button><button type="button" class="link-btn" aria-label=${`Move ${label[id]} down`} disabled=${off || i === order.length - 1} onClick=${() => move(i, 1)}>↓</button></span></li>`)}</ol>
      ${!v && html`<span class="muted pl-hint">Drag them, or use the arrows. Your first choice goes at the top.</span>`}`;
  }
  if (q.type === 'likert') {
    const cur = v || {}, pts = Number(q.points) || 5, heads = LIKERT[pts];
    return html`<div class="pl-likert" role="table" aria-labelledby=${`${name}-h`}>
      <div class="pl-lk-row pl-lk-head" role="row" style=${`--pts:${pts}`}><span role="columnheader"></span>${heads.map(h => html`<span key=${h} role="columnheader">${h}</span>`)}</div>
      ${q.statements.filter(s => s.label.trim()).map(s => html`<div key=${s.id} class="pl-lk-row" role="row" style=${`--pts:${pts}`}><span role="rowheader">${s.label}</span>
        ${heads.map((h, i) => html`<span key=${h} role="cell"><input type="radio" name=${`${name}-${s.id}`} aria-label=${`${s.label}: ${h}`} checked=${cur[s.id] === i + 1} disabled=${off} onChange=${() => set({ ...cur, [s.id]: i + 1 })} /></span>`)}</div>`)}</div>`;
  }
  if (q.type === 'number') {
    return html`<label class="pl-number"><input class="text-in" type="number" inputmode="decimal" aria-labelledby=${`${name}-h`} min=${q.min ?? undefined} max=${q.max ?? undefined} step="any" disabled=${off} value=${v ?? ''}
      onInput=${e => set(e.target.value === '' ? null : Number(e.target.value))} />${q.unit && html`<span class="muted">${q.unit}</span>`}</label>`;
  }
  if (q.type === 'words') {
    const per = Number(q.per) || 3, cur = v || [];
    return html`<div class="pl-words">${Array.from({ length: per }, (_, i) => html`<input key=${i} class="text-in" type="text" maxlength="40" aria-label=${per > 1 ? `Word ${i + 1}` : 'Your word'} placeholder=${per > 1 ? `Word ${i + 1}` : 'One word or short phrase'} disabled=${off} value=${cur[i] || ''}
      onInput=${e => { const a = Array.from({ length: per }, (_, j) => (j === i ? e.target.value : cur[j] || '')); set(a.some(x => x.trim()) ? a.map(x => x.trim()).filter(Boolean) : null); }} />`)}</div>`;
  }
  const max = Number(q.max) || (q.long ? 2000 : 500), len = (v || '').length;
  return html`<div class="pl-text">${q.long
    ? html`<textarea class="text-in" rows="4" maxlength=${max} aria-labelledby=${`${name}-h`} disabled=${off} value=${v || ''} onInput=${e => set(e.target.value || null)}></textarea>`
    : html`<input class="text-in" type="text" maxlength=${max} aria-labelledby=${`${name}-h`} disabled=${off} value=${v || ''} onInput=${e => set(e.target.value || null)} />`}
    ${len > max * 0.8 && html`<span class="muted pl-hint">${max - len} characters left</span>`}</div>`;
}

// ---- Results: the picture for one question in one view ------------------------------------------------------------------
export const VIEWS = { single: [['bars', 'Bars'], ['columns', 'Columns'], ['donut', 'Donut']], multi: [['bars', 'Bars'], ['columns', 'Columns']],
  yesno: [['split', 'One bar'], ['donut', 'Donut'], ['bars', 'Bars']], dates: [['dates', 'Who can come'], ['bars', 'Bars']], rating: [['columns', 'Columns'], ['bars', 'Bars']],
  nps: [['nps', 'Score'], ['columns', 'All answers']], ranking: [['bars', 'Points'], ['rounds', 'Ranked choice']], likert: [['likert', 'Agree / disagree']],
  number: [['histogram', 'Spread']], words: [['cloud', 'Word cloud'], ['bars', 'Top words']], text: [['wall', 'Answers']] };

export function picture(q, r, view, color, { bare = false } = {}) {
  const n = r.n, sub = `${plural(n, 'answer')}`, o = { color, title: bare ? '' : q.title, sub, total: n };
  const label = Object.fromEntries((q.options || []).map(x => [x.id, x.label]));
  const C = V.colours(color);
  if (q.type === 'single' || q.type === 'multi') {
    const items = q.options.map(x => ({ label: x.label, value: r.counts[x.id] || 0 }));
    if (q.other && r.other.length) items.push({ label: 'Other', value: r.other.length });
    if (q.type === 'multi') o.sub = `${plural(n, 'person', 'people')} · they could pick more than one`;
    return view === 'columns' ? V.columns(items, o) : view === 'donut' ? V.donut(items, o) : V.bars(items, o);
  }
  if (q.type === 'yesno') {
    const items = [['yes', 'Yes', C.yes], ['maybe', 'Maybe', C.maybe], ['no', 'No', '#A12622']].filter(([k]) => k in r.counts).map(([k, l, fill]) => ({ label: l, value: r.counts[k], fill, ink: k === 'maybe' ? C.ink : '#FFFFFF' }));
    return view === 'donut' ? V.donut(items, o) : view === 'bars' ? V.bars(items, { ...o, lead: false }) : V.split(items, o);
  }
  if (q.type === 'dates') {
    const slots = q.slots.map(s => ({ label: slotLabel(s), yes: r.slots[s.id].yes, maybe: r.slots[s.id].maybe, no: r.slots[s.id].no, best: r.best === s.id }));
    return view === 'bars' ? V.bars(slots.map(s => ({ label: s.label, value: s.yes + s.maybe })), { ...o, sub: `${sub} · yes and if need be` }) : V.dates(slots, { ...o, sub: r.best ? `${sub} · best: ${slotLabel(q.slots.find(s => s.id === r.best))}` : sub });
  }
  if (q.type === 'rating' || (q.type === 'nps' && view === 'columns')) {
    const lo = q.type === 'nps' ? 0 : 1, items = r.dist.map((v, i) => ({ label: q.type === 'rating' && q.style === 'stars' ? `${lo + i}★` : String(lo + i), value: v }));
    return view === 'bars' ? V.bars(items, { ...o, sub: `${sub} · average ${r.avg ?? '–'}`, lead: false }) : V.columns(items, { ...o, sub: `${sub} · average ${r.avg ?? '–'}` });
  }
  if (q.type === 'nps') return V.nps(r, o);
  if (q.type === 'ranking') {
    if (view === 'rounds' && r.rounds.length) return V.rounds(r.rounds, label, { ...o, sub: `${sub} · ranked choice winner: ${label[r.rounds[r.rounds.length - 1].winner]}` });
    const items = q.options.map(x => ({ label: x.label, value: r.points[x.id] || 0 })).sort((a, b) => b.value - a.value);
    return V.bars(items, { ...o, sub: `${sub} · points: ${q.options.length - 1} for a first place, down to 0 for last`, total: items.reduce((a, b) => a + b.value, 0) });
  }
  if (q.type === 'likert') return V.likert(q.statements.map(s => ({ label: s.label, dist: r.statements[s.id].dist })), { ...o, points: q.points, labels: LIKERT[q.points] });
  if (q.type === 'number') return V.histogram(r.values, { ...o, median: r.median, avg: r.avg, unit: q.unit });
  if (q.type === 'words') return view === 'bars' ? V.bars(r.words.slice(0, 10).map(w => ({ label: w.w, value: w.n })), o) : V.cloud(r.words, o);
  return null;
}

// What a question's result says, in words, for screen readers and the alt text of a saved picture.
export function summary(q, r) {
  if (!r.n) return 'No answers yet.';
  const top = list => list.slice().sort((a, b) => b[1] - a[1])[0];
  const label = Object.fromEntries((q.options || []).map(x => [x.id, x.label]));
  if (q.type === 'single' || q.type === 'multi') { const [id, n] = top(Object.entries(r.counts)); return `Most picked: ${label[id]} (${n} of ${r.n}).`; }
  if (q.type === 'yesno') return Object.entries(r.counts).map(([k, n]) => `${{ yes: 'Yes', maybe: 'Maybe', no: 'No' }[k]} ${n}`).join(', ') + '.';
  if (q.type === 'dates') { const b = q.slots.find(s => s.id === r.best); return b ? `Best: ${slotLabel(b)}, ${r.slots[b.id].yes + r.slots[b.id].maybe} of ${r.n} can make it.` : 'No day works for anyone yet.'; }
  if (q.type === 'rating') return `Average ${r.avg} out of ${q.scale}.`;
  if (q.type === 'nps') return `Net Promoter Score ${r.score > 0 ? '+' : ''}${r.score}: ${r.promoters} promoters, ${r.passives} passives, ${r.detractors} detractors.`;
  if (q.type === 'ranking') { const w = r.rounds.length && r.rounds[r.rounds.length - 1].winner; return w ? `Ranked choice winner: ${label[w]}${r.rounds.length > 1 ? ` after ${r.rounds.length} rounds` : ''}.` : ''; }
  if (q.type === 'likert') return q.statements.map(s => { const d = r.statements[s.id].dist, c = (q.points - 1) / 2, n = d.reduce((a, b) => a + b, 0) || 1; return `${s.label}: ${Math.round(100 * d.slice(c + 1).reduce((a, b) => a + b, 0) / n)}% agree`; }).join('. ') + '.';
  if (q.type === 'number') return `Middle answer ${r.median}, average ${r.avg}, from ${r.min} to ${r.max}.`;
  if (q.type === 'words') return `Top words: ${r.words.slice(0, 5).map(w => w.w).join(', ')}.`;
  return `${plural(r.answers.length, 'written answer')}.`;
}

function download(blob, name) {
  const u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
const fileName = t => (String(t || 'Poll').replace(/[\\/:*?"<>|]+/g, '').trim().slice(0, 60) || 'Poll');

// ---- The page ------------------------------------------------------------------------------------------------------
export class Polls extends Component {
  state = { route: this.parse(), mine: null, data: null, err: '', busy: false, draft: this.parse().view === 'build' ? this.fill(STARTERS[0].make()) : null,
    ans: {}, name: '', tab: 'results', confirm: null, copied: '', views: {}, adding: false, editing: false };

  parse() {
    const m = /^#create-poll(?:\/([a-z0-9]{1,16}))?(?:\/(edit))?/.exec(location.hash || '');
    const id = m && m[1];
    return id === 'new' ? { view: 'build' } : id ? { view: m[2] ? 'edit' : 'poll', id } : { view: 'home' };
  }
  go(path) { const h = `#create-poll${path ? `/${path}` : ''}`; if (location.hash !== h) location.hash = h; else this.route(); }
  componentDidMount() { window.addEventListener('hashchange', this.route); this.route(); }
  componentWillUnmount() { window.removeEventListener('hashchange', this.route); clearInterval(this.timer); this.endPresent(); }

  // ---- Present mode: full screen for a meeting, a question at a time, results growing live.
  startPresent() {
    this.setState({ present: { i: 0, hide: false } });
    window.addEventListener('keydown', this.presentKey);
    document.documentElement.classList.add('pl-presenting');
    const el = document.documentElement;
    if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
    this.load(this.state.data.poll.id);
  }
  endPresent = () => {
    window.removeEventListener('keydown', this.presentKey);
    document.documentElement.classList.remove('pl-presenting');
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    if (this.state.present) this.setState({ present: null });
  };
  presentGo(by) { this.setState(s => { const n = s.data.poll.questions.length; return { present: { ...s.present, i: Math.max(0, Math.min(n - 1, s.present.i + by)) } }; }); }
  presentKey = e => {
    if (!this.state.present || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (k === 'Escape') { e.preventDefault(); this.endPresent(); }
    else if (k === 'ArrowRight' || k === 'PageDown' || k === ' ') { e.preventDefault(); this.presentGo(1); }
    else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); this.presentGo(-1); }
    else if (k === 'h' || k === 'H') this.setState(s => ({ present: { ...s.present, hide: !s.present.hide } }));
    else if (k === 'f' || k === 'F') { const el = document.documentElement; if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else if (el.requestFullscreen) el.requestFullscreen().catch(() => {}); }
  };
  saveIcs(p, q, slot) {
    const title = p.title === q.title ? p.title : `${p.title}`;
    const note = `Picked with a FileMill poll: ${q.title}`;
    const text = slot.start
      ? icsFile({ title, note, startMs: new Date(`${slot.date}T${slot.start}`).getTime(), endMs: new Date(`${slot.date}T${slot.end || slot.start}`).getTime() + (slot.end ? 0 : 3600000) })
      : icsFile({ title, note, allDay: slot.date });
    download(new Blob([text], { type: 'text/calendar' }), `${fileName(p.title)}.ics`);
  }
  route = () => {
    const r = this.parse();
    if (!location.hash.startsWith('#create-poll')) return;
    clearInterval(this.timer);
    this.setState({ route: r, err: '', confirm: null, copied: '' });
    if (r.view === 'home') this.loadMine();
    if (r.view === 'build' && !this.state.draft) this.setState({ draft: this.fill(STARTERS[0].make()), editing: false });
    if (r.view === 'edit') this.setState({ draft: null });
    if (r.view === 'poll' || r.view === 'edit') this.load(r.id, true);
    window.scrollTo(0, 0);
  };
  fill(d) { return { title: d.title || '', intro: d.intro || '', thanks: d.thanks || '', questions: d.questions, settings: { ...SETTINGS, ...d.settings } }; }

  async loadMine() {
    try { const d = await call('/api/polls/mine', { method: 'POST', body: { keys: keys() } }); this.setState({ mine: d.polls }); }
    catch (e) { this.setState({ mine: [], err: e.message }); }
  }
  async load(id, first = false) {
    try {
      const d = await call(`/api/polls/${id}${!first && this.state.data && this.state.data.etag ? `?v=${encodeURIComponent(this.state.data.etag)}` : ''}`, { id });
      if (d.same) return;
      const st = { data: d };
      if (first) {
        Object.assign(st, { ans: d.mine || {}, tab: d.manage ? (d.poll.count ? 'results' : 'share') : 'answer', answering: !d.mine });
        if (this.state.route.view === 'edit') st.draft = this.fill(d.poll), st.editing = true;
        clearInterval(this.timer);
        this.tick = 0;
        this.timer = setInterval(() => { this.tick++; if (document.visibilityState !== 'hidden' && this.state.route.view === 'poll' && (this.state.present || this.tick % 2 === 0)) this.load(id); }, 2000);
      }
      this.setState(st);
    } catch (e) {
      if (e.status === 401 && this.props.onSignIn) return this.props.onSignIn();
      this.setState({ err: e.message, data: first ? null : this.state.data });
    }
  }

  // -- builder
  setDraft = fn => this.setState(s => ({ draft: fn(s.draft) }));
  setQ = (i, o) => this.setDraft(d => ({ ...d, questions: d.questions.map((q, j) => (j === i ? { ...q, ...o } : q)) }));
  moveQ = (i, by) => this.setDraft(d => { const a = d.questions.slice(); [a[i], a[i + by]] = [a[i + by], a[i]]; return { ...d, questions: a }; });
  setS = o => this.setDraft(d => ({ ...d, settings: { ...d.settings, ...o } }));
  async publish() {
    const { draft, route } = this.state, body = toBody(draft);
    this.setState({ busy: true, err: '' });
    try {
      const d = route.view === 'edit' ? await call(`/api/polls/${route.id}/edit`, { method: 'POST', body, id: route.id }) : await call('/api/polls', { method: 'POST', body });
      if (d.key) keep(d.poll.id, d.key);
      this.setState({ busy: false, draft: null, data: null });
      this.props.note && this.props.note(route.view === 'edit' ? 'Saved.' : 'Your poll is ready. Share the link.');
      this.go(d.poll.id);
    } catch (e) { this.setState({ busy: false, err: e.message }); }
  }

  // -- answering
  async send() {
    const { data, ans, name } = this.state, id = data.poll.id;
    this.setState({ busy: true, err: '' });
    try {
      const d = await call(`/api/polls/${id}/answer`, { method: 'POST', body: { answers: ans, name }, id });
      this.setState({ busy: false, data: d, ans: d.mine || {}, answering: false });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) { this.setState({ busy: false, err: e.message }); }
  }
  async act(path, body = {}, after) {
    const id = this.state.data.poll.id;
    this.setState({ busy: true, err: '', confirm: null });
    try { const d = await call(`/api/polls/${id}/${path}`, { method: 'POST', body, id }); this.setState({ busy: false }); after ? after(d) : this.setState({ data: d, ans: d.mine || {} }); }
    catch (e) { this.setState({ busy: false, err: e.message }); }
  }
  async csv() {
    const p = this.state.data.poll, k = keys()[p.id];
    try {
      const r = await fetch(`/api/polls/${p.id}/answers.csv`, { headers: k ? { 'X-Poll-Key': k } : {}, credentials: 'same-origin' });
      if (!r.ok) { let m = 'Couldn’t save the answers. Try again.'; try { m = (await r.json()).detail || m; } catch (e) {} throw new Error(m); }
      download(await r.blob(), `${fileName(p.title)} answers.csv`);
    } catch (e) { this.setState({ err: e.message }); }
  }
  async copy(text, key) {
    try { await navigator.clipboard.writeText(text); this.setState({ copied: key }); setTimeout(() => this.state.copied === key && this.setState({ copied: '' }), 2000); }
    catch (e) { this.setState({ err: 'Couldn’t copy. Select the text and copy it yourself.' }); }
  }
  async savePic(pic, base, kind) {
    try {
      if (kind === 'svg') download(new Blob([await PIC.svgFile(pic.svg)], { type: 'image/svg+xml' }), `${fileName(base)}.svg`);
      else download(await PIC.pngOf(pic.svg, pic.W, pic.H), `${fileName(base)}.png`);
    } catch (e) { this.setState({ err: 'Couldn’t make the picture. Try again.' }); }
  }
  async saveQr(link, title) { const q = QR.make(link); if (q) download(await QR.png(q, 1200), `${fileName(title)} QR code.png`); }

  render(props, st) {
    const { Icon } = props, r = st.route;
    const err = st.err && html`<p class="pl-err" role="alert">${st.err}</p>`;
    if (r.view === 'home') return this.home(props, st, err);
    if ((r.view === 'build' || r.view === 'edit') && st.draft) return this.builder(props, st, err);
    if (r.view === 'build') return null;
    if (!st.data) return html`<div class="pl-wrap">${err || html`<p class="muted pl-loading">Loading the poll…</p>`}${err && html`<button type="button" class="btn-sec small" onClick=${() => this.go('')}>Your polls</button>`}</div>`;
    return this.poll(props, st, err, Icon);
  }

  // ---- Your polls, and starters
  home(props, st, err) {
    const { Icon } = props;
    return html`<div class="pl-wrap">
      ${err}
      <section class="adm-panel pl-start" aria-labelledby="pl-start-h">
        <div class="pl-sec-head"><h2 id="pl-start-h">Start a poll or form</h2>
          <button type="button" class="btn-go small" id="pl-new" onClick=${() => { this.setState({ draft: this.fill(STARTERS[0].make()), editing: false }); this.go('new'); }}><${Icon} d="M5 12h14M12 5v14" size=${18} sw=${2.5} />New poll</button></div>
        <div class="pl-starters">${STARTERS.map(s => html`<button key=${s.id} type="button" class="pl-starter" onClick=${() => { this.setState({ draft: this.fill(s.make()), editing: false }); this.go('new'); }}>
          <strong>${s.t}</strong><span class="muted">${s.sub}</span></button>`)}</div>
      </section>
      <section class="adm-panel pl-mine" aria-labelledby="pl-mine-h">
        <h2 id="pl-mine-h">Your polls</h2>
        ${st.mine == null ? html`<p class="muted">Loading…</p>` : !st.mine.length ? html`<p class="muted">Polls you make appear here, with their answers. Anyone with the link can answer${props.auth !== 'off' ? ' once they’ve signed in' : ''}.</p>`
          : html`<ul class="pl-list">${st.mine.map(p => html`<li key=${p.id}><a class="pl-item" href=${`#create-poll/${p.id}`}>
            <span class="pl-item-t"><strong>${p.title}</strong><span class="muted">${plural(p.questions, 'question')} · made ${shortDay(p.created)}${p.names === 'anonymous' ? ' · anonymous' : ''}</span></span>
            <span class="pl-item-n"><strong>${p.count}</strong><span class="muted">${p.count === 1 ? 'answer' : 'answers'}</span></span>
            <span class=${`adm-tag${p.closed ? '' : ' is-ok'}`}>${p.closed ? 'Closed' : 'Open'}</span></a></li>`)}</ul>`}
        <p class="muted pl-small">Polls and their answers are deleted ${st.mine && st.mine.length ? 'a set time' : '30 days'} after they close (you choose, in Settings). Nothing else is kept.</p>
      </section>
    </div>`;
  }

  // ---- The builder
  builder(props, st, err) {
    const { Icon } = props, d = st.draft, s = d.settings, editing = st.route.view === 'edit', answered = editing && st.data && st.data.poll.count > 0;
    const cfg = props.cfg || { keepMax: 365, guests: false }, keepMax = cfg.keepMax || 365;
    const locked = answered;  // questions can't change shape once people have answered
    const sw = (label, sub, on, go, dis) => html`<div class="pw-sw"><span><span class="pw-sw-t">${label}</span>${sub && html`<span class="muted">${sub}</span>`}</span><button type="button" role="switch" class="adm-sw" aria-checked=${!!on} aria-label=${label} disabled=${dis} onClick=${go}><span aria-hidden="true"></span></button></div>`;
    const seg = (label, list, cur, go) => html`<div role="radiogroup" aria-label=${label} class="cv-seg">${list.map(([v, t]) => html`<button key=${v} type="button" role="radio" aria-checked=${cur === v} class=${cur === v ? 'is-on' : ''} onClick=${() => go(v)}>${t}</button>`)}</div>`;
    const numIn = (q, i, k, label, attrs = {}) => html`<label class="ctl pl-ctl-s"><span class="cv-seg-label">${label}</span><input class="text-in" type="number" disabled=${locked} value=${q[k] ?? ''} onInput=${e => this.setQ(i, { [k]: e.target.value })} ...${attrs} /></label>`;
    const list = (q, i, key, what) => html`<div class="pl-opts">${q[key].map((o, j) => html`<div key=${o.id} class="pl-opt">
        <input class="text-in" type="text" maxlength="200" aria-label=${`${what} ${j + 1}`} placeholder=${`${what} ${j + 1}`} value=${o.label}
          onInput=${e => this.setQ(i, { [key]: q[key].map((x, m) => (m === j ? { ...x, label: e.target.value } : x)) })}
          onPaste=${e => { const t = (e.clipboardData || window.clipboardData).getData('text'); if (locked || !/\n/.test(t)) return; e.preventDefault(); const lines = t.split(/\r?\n/).map(x => x.trim()).filter(Boolean); this.setQ(i, { [key]: [...q[key].slice(0, j), ...lines.map(label => ({ id: rid('o'), label })), ...q[key].slice(j + 1).filter(x => x.label)] }); }}
          onKeyDown=${e => { if (e.key === 'Enter' && !locked) { e.preventDefault(); this.setQ(i, { [key]: [...q[key].slice(0, j + 1), { id: rid('o'), label: '' }, ...q[key].slice(j + 1)] }); setTimeout(() => { const el = document.querySelectorAll(`#pl-q-${q.id} .pl-opt input`)[j + 1]; el && el.focus(); }, 0); } }} />
        <button type="button" class="link-btn pl-x" aria-label=${`Remove ${what.toLowerCase()} ${j + 1}`} disabled=${locked || q[key].length <= (key === 'statements' ? 1 : 2)} onClick=${() => this.setQ(i, { [key]: q[key].filter((_, m) => m !== j) })}><${Icon} d="M18 6 6 18M6 6l12 12" size=${16} sw=${2.25} /></button></div>`)}
      <button type="button" class="link-btn pl-add-opt" disabled=${locked} onClick=${() => this.setQ(i, { [key]: [...q[key], { id: rid('o'), label: '' }] })}>+ Add ${what === 'Choice' ? 'a choice' : 'a statement'}</button>
      <span class="muted pl-hint">Tip: paste a list to add one per line.</span></div>`;
    const editor = (q, i) => html`<section key=${q.id} id=${`pl-q-${q.id}`} class="adm-panel pl-qed" aria-label=${`Question ${i + 1}`}>
      <div class="pl-qed-top"><span class="pl-qed-type"><${Icon} d=${TYPE[q.type].icon} size=${16} sw=${2.25} />${TYPE[q.type].t}</span>
        <span class="pl-qed-tools">
          <button type="button" class="link-btn" aria-label=${`Move question ${i + 1} up`} disabled=${locked || i === 0} onClick=${() => this.moveQ(i, -1)}>↑</button>
          <button type="button" class="link-btn" aria-label=${`Move question ${i + 1} down`} disabled=${locked || i === d.questions.length - 1} onClick=${() => this.moveQ(i, 1)}>↓</button>
          <button type="button" class="link-btn" disabled=${locked || d.questions.length >= 30} onClick=${() => this.setDraft(x => ({ ...x, questions: [...x.questions.slice(0, i + 1), { ...JSON.parse(JSON.stringify(q)), id: rid('q') }, ...x.questions.slice(i + 1)] }))}>Copy</button>
          <button type="button" class="link-btn is-danger" disabled=${locked || d.questions.length === 1} onClick=${() => this.setDraft(x => ({ ...x, questions: x.questions.filter((_, j) => j !== i) }))}>Remove</button></span></div>
      <label class="ctl"><span class="cv-seg-label">Question</span><input class="text-in pl-q-title" type="text" maxlength="200" placeholder=${{ dates: 'e.g. Which days can you make?', nps: 'e.g. How likely are you to recommend us?', words: 'e.g. One word for this year', number: 'e.g. How many people will come?' }[q.type] || 'Type your question'} value=${q.title} onInput=${e => this.setQ(i, { title: e.target.value })} /></label>
      <label class="ctl"><span class="cv-seg-label">Note under it (optional)</span><input class="text-in" type="text" maxlength="500" placeholder="e.g. We’ll book the most popular" value=${q.help} onInput=${e => this.setQ(i, { help: e.target.value })} /></label>
      ${(q.type === 'single' || q.type === 'multi' || q.type === 'ranking') && list(q, i, 'options', 'Choice')}
      ${q.type === 'likert' && html`${list(q, i, 'statements', 'Statement')}<div class="ctl"><span class="cv-seg-label">Scale</span>${seg('Scale', [[5, '5 points'], [7, '7 points']], Number(q.points), v => !locked && this.setQ(i, { points: v }))}</div>`}
      ${q.type === 'dates' && html`<div class="pl-slots">${q.slots.map((sl, j) => html`<div key=${sl.id} class="pl-slot">
          <input class="text-in" type="date" aria-label=${`Day ${j + 1}`} disabled=${locked} value=${sl.date} onInput=${e => this.setQ(i, { slots: q.slots.map((x, m) => (m === j ? { ...x, date: e.target.value } : x)) })} />
          <input class="text-in" type="time" aria-label=${`Day ${j + 1} starts (optional)`} disabled=${locked} value=${sl.start} onInput=${e => this.setQ(i, { slots: q.slots.map((x, m) => (m === j ? { ...x, start: e.target.value } : x)) })} />
          <span class="muted">to</span>
          <input class="text-in" type="time" aria-label=${`Day ${j + 1} ends (optional)`} disabled=${locked} value=${sl.end} onInput=${e => this.setQ(i, { slots: q.slots.map((x, m) => (m === j ? { ...x, end: e.target.value } : x)) })} />
          <button type="button" class="link-btn pl-x" aria-label=${`Remove day ${j + 1}`} disabled=${locked || q.slots.length <= 1} onClick=${() => this.setQ(i, { slots: q.slots.filter((_, m) => m !== j) })}><${Icon} d="M18 6 6 18M6 6l12 12" size=${16} sw=${2.25} /></button></div>`)}
        <div class="pl-slot-add"><button type="button" class="link-btn" disabled=${locked} onClick=${() => { const last = q.slots[q.slots.length - 1]; const next = last && last.date ? weekdays(1, new Date(`${last.date}T12:00:00`))[0] : weekdays(1)[0]; this.setQ(i, { slots: [...q.slots, { id: rid('s'), date: next, start: last ? last.start : '', end: last ? last.end : '' }] }); }}>+ Add the next weekday</button>
          <button type="button" class="link-btn" disabled=${locked} onClick=${() => { const last = q.slots[q.slots.length - 1] || { date: weekdays(1)[0] }; this.setQ(i, { slots: [...q.slots, { id: rid('s'), date: last.date, start: '', end: '' }] }); }}>+ Another time on the same day</button></div>
        <span class="muted pl-hint">Times are optional: leave them empty for whole days.</span></div>`}
      ${q.type === 'rating' && html`<div class="cr-row"><div class="ctl"><span class="cv-seg-label">Scale</span>${seg('Scale', [[5, '1 to 5'], [10, '1 to 10']], Number(q.scale), v => !locked && this.setQ(i, { scale: v, style: v === 10 ? 'numbers' : q.style }))}</div>
        ${Number(q.scale) === 5 && html`<div class="ctl"><span class="cv-seg-label">Show as</span>${seg('Show as', [['stars', 'Stars'], ['numbers', 'Numbers']], q.style, v => this.setQ(i, { style: v }))}</div>`}</div>
        <div class="cr-row"><label class="ctl"><span class="cv-seg-label">Low end (optional)</span><input class="text-in" type="text" maxlength="40" placeholder="e.g. Poor" value=${q.low} onInput=${e => this.setQ(i, { low: e.target.value })} /></label>
          <label class="ctl"><span class="cv-seg-label">High end (optional)</span><input class="text-in" type="text" maxlength="40" placeholder="e.g. Excellent" value=${q.high} onInput=${e => this.setQ(i, { high: e.target.value })} /></label></div>`}
      ${q.type === 'nps' && html`<p class="muted pl-hint">People answer 0 to 10. 9 and 10 are promoters, 0 to 6 detractors; the score is promoters minus detractors, from −100 to +100.</p>`}
      ${q.type === 'number' && html`<div class="cr-row">${numIn(q, i, 'min', 'Smallest (optional)')}${numIn(q, i, 'max', 'Largest (optional)')}<label class="ctl pl-ctl-s"><span class="cv-seg-label">Unit (optional)</span><input class="text-in" type="text" maxlength="20" placeholder="e.g. cups" value=${q.unit} onInput=${e => this.setQ(i, { unit: e.target.value })} /></label></div>`}
      ${q.type === 'words' && html`<div class="ctl"><span class="cv-seg-label">Words each person can give</span>${seg('Words each', [[1, '1'], [2, '2'], [3, '3']], Number(q.per), v => this.setQ(i, { per: v }))}</div>`}
      ${q.type === 'text' && html`<div class="ctl"><span class="cv-seg-label">Answer box</span>${seg('Answer box', [[false, 'One line'], [true, 'Several lines']], !!q.long, v => this.setQ(i, { long: v }))}</div>`}
      <details class="pl-more"><summary>More options</summary><div class="pl-more-in">
        ${sw('Answer needed', 'People can’t send the form without it.', q.required, () => this.setQ(i, { required: !q.required }))}
        ${(q.type === 'single' || q.type === 'multi') && sw('Let people type their own', 'Adds “Other” with a text box.', q.other, () => this.setQ(i, { other: !q.other }), locked)}
        ${(q.type === 'single' || q.type === 'multi' || q.type === 'ranking') && sw('Shuffle the choices', 'Each person sees them in a different order, so the first one isn’t favoured.', q.shuffle, () => this.setQ(i, { shuffle: !q.shuffle }), locked)}
        ${(q.type === 'yesno' || q.type === 'dates') && sw(q.type === 'dates' ? 'Allow “If need be”' : 'Allow “Maybe”', q.type === 'dates' ? 'For days people could make if they had to.' : '', q.maybe, () => this.setQ(i, { maybe: !q.maybe }), locked)}
        ${(q.type === 'single' || q.type === 'multi' || q.type === 'dates') && html`<div class="cr-row">${numIn(q, i, 'cap', q.type === 'dates' ? 'Most people per day (optional)' : 'Most people per choice (optional)', { min: 1, placeholder: 'No limit' })}</div>`}
        ${q.type === 'multi' && html`<div class="cr-row">${numIn(q, i, 'min', 'Fewest picks', { min: 0, placeholder: '0' })}${numIn(q, i, 'max', 'Most picks', { min: 1, placeholder: 'Any' })}</div>`}
        ${q.type === 'text' && html`<div class="cr-row">${numIn(q, i, 'max', 'Longest answer (characters)', { min: 10, max: 2000, placeholder: q.long ? '2000' : '500' })}</div>`}
      </div></details>
    </section>`;
    const closesLocal = s.closes ? (() => { const t = new Date(s.closes); return new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 16); })() : '';
    const preview = { id: 'preview', title: d.title || (d.questions[0] && d.questions[0].title) || 'Your poll', intro: d.intro, questions: d.questions, settings: { ...s, threshold: Number(s.threshold) || (s.names === 'anonymous' ? 3 : 1) }, owner: props.user && (props.user.display || props.user.name) };
    const ok = d.questions.every(q => q.title.trim()) && d.questions.every(q => !q.options || q.options.filter(o => o.label.trim()).length >= 2);
    return html`<div class="pl-build">
      <div class="pl-build-l">
        ${editing && html`<button type="button" class="area-back pl-back" onClick=${() => { this.setState({ draft: null }); this.go(st.route.id); }}><${Icon} d="m12 19-7-7 7-7M19 12H5" size=${16} sw=${2.25} />Back to the poll</button>`}
        ${answered && html`<p class="pl-note" role="note">People have answered already, so you can change the wording and settings, but not the questions themselves. To ask something different, use Run it again.</p>`}
        <section class="adm-panel pl-head-ed" aria-label="Title">
          <label class="ctl"><span class="cv-seg-label">Title</span><input id="pl-title" class="text-in pl-title-in" type="text" maxlength="200" placeholder=${(d.questions[0] && d.questions[0].title) || 'e.g. Team lunch'} value=${d.title} onInput=${e => this.setDraft(x => ({ ...x, title: e.target.value }))} /></label>
          <label class="ctl"><span class="cv-seg-label">Introduction (optional)</span><textarea class="text-in" rows="2" maxlength="2000" placeholder="Why you’re asking, and by when" value=${d.intro} onInput=${e => this.setDraft(x => ({ ...x, intro: e.target.value }))}></textarea></label>
        </section>
        ${d.questions.map(editor)}
        ${!locked && html`<div class="pl-addq">${st.adding ? html`<section class="adm-panel" aria-labelledby="pl-types-h"><div class="pl-sec-head"><h2 id="pl-types-h" class="cr-h3">Add a question</h2><button type="button" class="link-btn" onClick=${() => this.setState({ adding: false })}>Cancel</button></div>
            <div class="pl-types">${TYPES.map(t => html`<button key=${t.id} type="button" class="pl-type" onClick=${() => { this.setDraft(x => ({ ...x, questions: [...x.questions, newQuestion(t.id)] })); this.setState({ adding: false }); setTimeout(() => { const all = document.querySelectorAll('.pl-q-title'); all.length && all[all.length - 1].focus(); }, 50); }}>
              <span class="cr-icon"><${Icon} d=${t.icon} size=${20} /></span><span><strong>${t.t}</strong><span class="muted">${t.sub}</span></span></button>`)}</div></section>`
          : html`<button type="button" class="btn-sec pl-addq-b" disabled=${d.questions.length >= 30} onClick=${() => this.setState({ adding: true })}><${Icon} d="M5 12h14M12 5v14" size=${18} sw=${2.5} />Add a question${d.questions.length === 1 ? ' (makes it a form)' : ''}</button>`}</div>`}
        <section class="adm-panel pl-settings" aria-labelledby="pl-set-h">
          <h2 id="pl-set-h" class="cr-h3">Settings</h2>
          <div class="ctl"><span class="cv-seg-label">Who sees who answered what</span>${seg('Who sees who answered what', NAMES.map(([v, t]) => [v, t]), s.names, v => this.setS({ names: v, threshold: v === 'anonymous' && !s.threshold ? 3 : s.threshold }))}
            <span class="muted pl-hint">${NAMES.find(x => x[0] === s.names)[2]}</span></div>
          ${s.names === 'anonymous' && html`<div class="cr-row"><label class="ctl pl-ctl-s"><span class="cv-seg-label">Show results once this many have answered</span><input class="text-in" type="number" min="1" max="50" value=${s.threshold === '' ? 3 : s.threshold} onInput=${e => this.setS({ threshold: e.target.value })} /></label></div>
            <span class="muted pl-hint">So a small team’s answers can’t be worked out. 3 is the least most survey tools allow; 5 is safer.</span>`}
          <div class="ctl"><span class="cv-seg-label">Who sees the results</span>${seg('Who sees the results', RESULTS, s.results, v => this.setS({ results: v }))}<span class="muted pl-hint">You always see them.</span></div>
          ${sw('People can change their answer', 'Until the poll closes.', s.change, () => this.setS({ change: !s.change }))}
          ${cfg.guests && sw('Guests can answer without signing in', 'For visitors in a meeting room. Each browser answers once, and guests type their name if the poll shows names.', s.guests, () => this.setS({ guests: !s.guests }))}
          <div class="ctl"><span class="cv-seg-label">Closes</span>${seg('Closes', [['never', 'When I close it'], ['at', 'At a time'], ['count', 'After a number of answers']], s.closes ? 'at' : s.max_answers ? 'count' : st.closeMode || 'never',
              v => { this.setState({ closeMode: v }); this.setS(v === 'never' ? { closes: null, max_answers: '' } : v === 'at' ? { max_answers: '', closes: s.closes || new Date(Date.now() + 7 * 864e5).toISOString() } : { closes: null, max_answers: s.max_answers || 20 }); })}</div>
          ${s.closes && html`<label class="ctl pl-ctl-s"><span class="cv-seg-label">Closes at</span><input class="text-in" type="datetime-local" value=${closesLocal} onInput=${e => e.target.value && this.setS({ closes: new Date(e.target.value).toISOString() })} /></label>`}
          ${!s.closes && (s.max_answers || st.closeMode === 'count') && html`<label class="ctl pl-ctl-s"><span class="cv-seg-label">Close after this many answers</span><input class="text-in" type="number" min="1" value=${s.max_answers} onInput=${e => this.setS({ max_answers: e.target.value })} /></label>`}
          <label class="ctl pl-ctl-s"><span class="cv-seg-label">Delete it and its answers</span><select class="text-in" value=${String(s.keep_days)} onChange=${e => this.setS({ keep_days: Number(e.target.value) })}>
            ${[[7, '7 days after it closes'], [30, '30 days after it closes'], [90, '90 days after it closes'], [365, 'A year after it closes'], [keepMax, `${keepMax} days after it closes (the longest allowed here)`]]
              .filter(([v], i, a) => v <= keepMax && a.findIndex(x => x[0] === v) === i).map(([v, t]) => html`<option key=${v} value=${String(v)}>${t}</option>`)}</select></label>
          <span class="muted pl-hint">A poll that never closes is deleted that long after its last answer.</span>
          <label class="ctl"><span class="cv-seg-label">Thank-you message (optional)</span><input class="text-in" type="text" maxlength="500" placeholder="Thanks, your answer is in." value=${d.thanks} onInput=${e => this.setDraft(x => ({ ...x, thanks: e.target.value }))} /></label>
        </section>
        ${err}
        <div class="pl-publish"><button type="button" id="pl-publish" class="btn-go" disabled=${st.busy || !ok} onClick=${() => this.publish()}>${editing ? 'Save changes' : 'Publish and get the link'}</button>
          ${!ok && html`<span class="muted">${d.questions.some(q => !q.title.trim()) ? 'Every question needs its question typed.' : 'Choice questions need at least two choices.'}</span>`}</div>
      </div>
      <aside class="pl-build-r" aria-label="Preview">
        <div class="adm-panel pl-paper"><span class="pl-prev-h">Preview: what people see</span>${this.form(preview, st.prevAns || {}, (k, v) => this.setState(x => ({ prevAns: { ...(x.prevAns || {}), [k]: v } })), { preview: true, Icon })}</div>
      </aside>
    </div>`;
  }

  // The questions, as people answer them (the preview uses it too).
  form(p, ans, set, { preview = false, off = false, Icon, needName = false } = {}) {
    const s = p.settings;
    return html`<div class="pl-form">
      <h2 class="pl-form-t">${p.title}</h2>
      ${p.intro && html`<p class="pl-intro">${p.intro}</p>`}
      <p class="pl-privacy"><${Icon} d=${s.names === 'anonymous' ? 'M9.88 9.88a3 3 0 1 0 4.24 4.24M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61M2 2l20 20' : 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'} size=${16} sw=${2.25} />
        <span>${privacyLine(p)} ${resultsLine(s.results)}${s.closes ? ` Closes ${when(s.closes)}.` : ''}</span></p>
      ${p.questions.map((q, i) => html`<div key=${q.id} class="pl-ask">
        <h3 class="pl-ask-t" id=${`${preview ? 'pv' : 'pa'}-${q.id}-h`}>${p.questions.length > 1 && html`<span class="pl-ask-n">${i + 1}</span>`}${q.title || html`<span class="muted">Your question</span>`}${!q.required && html`<span class="muted pl-opt-t"> (optional)</span>`}</h3>
        ${q.help && html`<p class="muted pl-ask-help">${q.help}</p>`}
        <${Ask} q=${q} v=${ans[q.id]} set=${v => set(q.id, v)} seed=${p.id} off=${off} idp=${preview ? 'pv' : 'pa'} Icon=${Icon} /></div>`)}
      ${needName && html`<label class="ctl pl-name"><span class="cv-seg-label">Your name${s.names === 'public' ? '' : ' (optional)'}</span><input class="text-in" type="text" maxlength="80" autocomplete="name" value=${this.state.name} onInput=${e => this.setState({ name: e.target.value })} /></label>`}
    </div>`;
  }

  // ---- One poll: answer it, and (for its maker) results and sharing
  poll(props, st, err, Icon) {
    const d = st.data, p = d.poll, s = p.settings, link = `${location.origin}${d.link}`, closed = p.closed;
    const tabs = d.manage ? [['results', 'Results'], ['share', 'Share'], ['answer', d.mine ? 'Your answer' : 'Answer it']] : null;
    const tab = d.manage ? st.tab : 'answer';
    const head = html`<div class="pl-top">
      <div class="pl-top-l"><a class="area-back pl-back" href="#create-poll"><${Icon} d="m12 19-7-7 7-7M19 12H5" size=${16} sw=${2.25} />Your polls</a>
        <h2 class="pl-top-t">${p.title}</h2>
        <p class="muted pl-top-s"><span class=${`adm-tag${closed ? '' : ' is-ok'}`}>${closed ? 'Closed' : 'Open'}</span> ${plural(p.count, 'answer')}${p.owner ? ` · made by ${p.owner}` : ''}${!closed && s.closes ? ` · closes ${when(s.closes)}` : ''}${closed && p.closed_at ? ` · closed ${shortDay(p.closed_at)}` : ''}${d.manage ? ` · deleted after ${shortDay(p.delete_after)}` : ''}</p></div>
      ${!props.user && props.auth !== 'off' && html`<span class="adm-tag">Answering as a guest</span>`}
      ${d.manage && html`<div class="pl-top-r">
        <button type="button" class="btn-go small" id="pl-present" onClick=${() => this.startPresent()}><${Icon} d="M2 3h20M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3M7 21l5-5 5 5" size=${18} sw=${2.25} />Present</button>
        <button type="button" class="btn-sec small" onClick=${() => this.go(`${p.id}/edit`)}>Edit</button>
        <button type="button" class="btn-sec small" disabled=${st.busy} onClick=${() => this.act('close', { closed: !closed })}>${closed ? 'Reopen' : 'Close it now'}</button>
        <button type="button" class="btn-sec small" disabled=${st.busy} onClick=${() => this.act('copy', {}, n => { keep(n.poll.id, n.key); props.note && props.note('A fresh copy, with no answers yet.'); this.go(n.poll.id); })}>Run it again</button>
        <button type="button" class="btn-sec small" disabled=${p.count === 0} onClick=${() => this.csv()}>Save answers (CSV)</button>
        <button type="button" class="btn-sec small is-danger" onClick=${() => this.setState({ confirm: 'menu' })}>Delete…</button></div>`}
    </div>`;
    const confirm = st.confirm && html`<div class="pl-confirm" role="alert">
      <span>${st.confirm === 'menu' ? 'Delete the answers only, or the whole poll? This can’t be undone.' : ''}</span>
      <button type="button" class="chip" disabled=${!p.count} onClick=${() => this.act('clear')}>Delete ${plural(p.count, 'answer')}</button>
      <button type="button" class="chip is-danger-fill" onClick=${() => this.act('delete', {}, () => { forget(p.id); props.note && props.note('Deleted.'); this.go(''); })}>Delete the poll</button>
      <button type="button" class="chip" onClick=${() => this.setState({ confirm: null })}>Cancel</button></div>`;
    return html`<div class="pl-wrap">
      ${head}${confirm}${tab !== 'answer' && err}
      ${tabs && html`<div class="cv-seg pl-tabs" role="tablist" aria-label="Poll">${tabs.map(([k, t]) => html`<button key=${k} type="button" role="tab" aria-selected=${tab === k} class=${tab === k ? 'is-on' : ''} onClick=${() => this.setState({ tab: k })}>${t}</button>`)}</div>`}
      ${tab === 'share' ? this.share(p, link, st, Icon) : tab === 'results' ? this.results(d, st, Icon, props) : this.answer(d, st, Icon, props)}
      ${st.present && this.presenting(d, st, link, Icon, props)}
    </div>`;
  }

  presenting(d, st, link, Icon, props) {
    const p = d.poll, r = d.results, i = st.present.i, q = p.questions[i], qr = r && !r.held ? r.questions[i] : null, hide = st.present.hide;
    const code = QR.make(link), short = link.replace(/^https?:\/\//, '');
    const pic = qr && qr.n && !hide && q.type !== 'text' ? picture(q, qr, st.views[q.id] || VIEWS[q.type][0][0], props.brand && props.brand.color, { bare: true }) : null;
    const body = !r ? html`<p class="pl-pr-msg">Results aren’t shown for this poll.</p>`
      : r.held ? html`<p class="pl-pr-msg">Anonymous: results appear once ${r.need} people have answered.</p>`
      : hide ? html`<p class="pl-pr-msg">Results are hidden. Press H to show them.</p>`
      : !qr.n ? html`<p class="pl-pr-msg">Scan the code to answer. Results appear here as they come in.</p>`
      : q.type === 'text' ? html`<ul class="pl-wall pl-pr-wall">${qr.answers.slice(-12).map((a, k) => html`<li key=${k}><p>${a.text}</p>${a.name && html`<span class="muted">${a.name}</span>`}</li>`)}</ul>`
      : html`<div class="pl-pr-pic" dangerouslySetInnerHTML=${{ __html: pic.svg }}></div>`;
    return html`<div class="pl-present" role="dialog" aria-modal="true" aria-label=${`Presenting ${p.title}`}>
      <div class="pl-pr-bar">
        <span class="pl-pr-t">${p.title}${p.questions.length > 1 ? html`<span> · question ${i + 1} of ${p.questions.length}</span>` : ''}</span>
        <span class="pl-pr-ctl">
          ${p.questions.length > 1 && html`<button type="button" class="pl-pr-b" aria-label="Previous question" disabled=${i === 0} onClick=${() => this.presentGo(-1)}><${Icon} d="m15 18-6-6 6-6" size=${20} sw=${2.5} /></button>
            <button type="button" class="pl-pr-b" aria-label="Next question" disabled=${i === p.questions.length - 1} onClick=${() => this.presentGo(1)}><${Icon} d="m9 18 6-6-6-6" size=${20} sw=${2.5} /></button>`}
          <button type="button" class="pl-pr-b wide" aria-pressed=${hide} onClick=${() => this.setState(s => ({ present: { ...s.present, hide: !s.present.hide } }))}>${hide ? 'Show results' : 'Hide results'}<kbd>H</kbd></button>
          <button type="button" class="pl-pr-b wide" onClick=${this.endPresent}>Close<kbd>Esc</kbd></button></span></div>
      <div class="pl-pr-main">
        <div class="pl-pr-q"><h2>${q.title}</h2>${q.help && html`<p class="pl-pr-help">${q.help}</p>`}${body}</div>
        <aside class="pl-pr-side" aria-label="How to answer">
          ${code && html`<img class="pl-pr-qr" src=${'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(QR.svg(code))} alt="QR code to answer" />`}
          <span class="pl-pr-link">${short}</span>
          <span class="pl-pr-count" aria-live="polite"><strong key=${p.count}>${p.count}</strong>${p.count === 1 ? 'answer' : 'answers'}</span>
          ${p.closed && html`<span class="adm-tag">Closed</span>`}
        </aside>
      </div>
    </div>`;
  }

  share(p, link, st, Icon) {
    const q = QR.make(link), invite = `${p.title}\nAnswer here: ${link}${p.settings.closes ? `\nCloses ${when(p.settings.closes)}.` : ''}${p.settings.names === 'anonymous' ? '\nIt’s anonymous.' : ''}`;
    return html`<div class="ck-two pl-share">
      <section class="adm-panel" aria-labelledby="pl-share-h">
        <h3 id="pl-share-h" class="cr-h3">Share the link</h3>
        <div class="pl-link"><input class="text-in mono" type="text" readonly aria-label="Link to the poll" value=${link} onFocus=${e => e.target.select()} />
          <button type="button" class=${`btn-go small${st.copied === 'link' ? ' is-done' : ''}`} onClick=${() => this.copy(link, 'link')}>${st.copied === 'link' ? 'Copied' : 'Copy link'}</button></div>
        <h3 class="cr-h3">A message for Teams or email</h3>
        <pre class="pl-invite">${invite}</pre>
        <button type="button" class=${`btn-sec small${st.copied === 'invite' ? ' is-done' : ''}`} onClick=${() => this.copy(invite, 'invite')}>${st.copied === 'invite' ? 'Copied' : 'Copy the message'}</button>
        <p class="muted pl-small">${this.props.auth !== 'off' ? 'People sign in with their work account to answer, so each person answers once.' : 'Sign-in is off on this FileMill, so it’s one answer per browser.'} Only people who can reach FileMill can open it.</p>
      </section>
      <section class="adm-panel pl-qr" aria-labelledby="pl-qr-h">
        <h3 id="pl-qr-h" class="cr-h3">Or scan it in a meeting</h3>
        ${q && html`<img class="qr-img" src=${'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(QR.svg(q))} alt=${`QR code for the poll ${p.title}`} />`}
        <button type="button" class="btn-sec small" onClick=${() => this.saveQr(link, p.title)}>Save the QR code (PNG)</button>
        <p class="muted pl-small">Put it on a slide: phones on the company network can scan it and answer.</p>
      </section>
    </div>`;
  }

  results(d, st, Icon, props) {
    const p = d.poll, r = d.results, color = props.brand && props.brand.color;
    if (!r) return html`<div class="adm-panel pl-wait"><p>${{ after_close: 'Results are shown when the poll closes.', owner: 'Only the person who made this poll sees the results.', after_vote: 'Answer it to see the results.' }[d.results_when] || 'Results aren’t shown yet.'}</p></div>`;
    if (r.held) return html`<div class="adm-panel pl-wait" role="status"><strong>${plural(r.n, 'answer')} so far</strong><p class="muted">This poll is anonymous, so results show once ${r.need} people have answered. That way no one’s answers can be worked out. ${r.need - r.n} to go.</p></div>`;
    if (!r.n) return html`<div class="adm-panel pl-wait" role="status"><strong>No answers yet</strong><p class="muted">Results appear here as people answer, without reloading.${d.manage ? ' Share the link to get started.' : ''}</p>${d.manage && html`<button type="button" class="btn-sec small" onClick=${() => this.setState({ tab: 'share' })}>Share it</button>`}</div>`;
    return html`<div class="pl-results">
      <div class="pl-res-bar"><span class="muted">${plural(r.n, 'answer')}${p.closed ? ' · closed' : ' · updating live'}</span>
        <button type="button" class="btn-sec small" onClick=${() => window.print()}><${Icon} d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z" size=${16} sw=${2.25} />Print or save as PDF</button></div>
      <div class="pl-print-head"><h1>${p.title}</h1><p>${plural(r.n, 'answer')} · ${p.closed ? `closed ${shortDay(p.closed_at || p.created)}` : `as of ${when(new Date().toISOString())}`}${p.owner ? ` · made by ${p.owner}` : ''} · ${privacyLine(p)}</p></div>
      ${r.people && html`<details class="adm-panel pl-people"><summary><strong>${plural(r.people.length, 'person', 'people')} answered</strong><span class="muted"> · show names</span></summary><p>${r.people.join(', ')}</p></details>`}
      ${p.questions.map((q, i) => {
        const qr = r.questions[i], views = VIEWS[q.type], view = st.views[q.id] || views[0][0];
        const pic = view === 'wall' ? null : picture(q, qr, view, color);
        return html`<section key=${q.id} class="adm-panel pl-res" aria-labelledby=${`pr-${q.id}`}>
          <div class="pl-res-top"><h3 id=${`pr-${q.id}`} class="cr-h3">${p.questions.length > 1 ? `${i + 1}. ` : ''}${q.title}</h3>
            ${views.length > 1 && html`<div role="radiogroup" aria-label="View" class="cv-seg pl-views">${views.map(([v, t]) => html`<button key=${v} type="button" role="radio" aria-checked=${view === v} class=${view === v ? 'is-on' : ''} onClick=${() => this.setState(x => ({ views: { ...x.views, [q.id]: v } }))}>${t}</button>`)}</div>`}</div>
          <p class="pl-sum">${summary(q, qr)}</p>
          ${pic ? html`<div class="pl-pic" dangerouslySetInnerHTML=${{ __html: pic.svg }}></div>
              <div class="pl-pic-btns"><button type="button" class="link-btn" onClick=${() => this.savePic(pic, `${p.title} - ${q.title}`, 'png')}>Save picture (PNG)</button><button type="button" class="link-btn" onClick=${() => this.savePic(pic, `${p.title} - ${q.title}`, 'svg')}>SVG</button></div>`
            : html`<ul class="pl-wall">${qr.answers.map((a, k) => html`<li key=${k}><p>${a.text}</p>${a.name && html`<span class="muted">${a.name}</span>`}</li>`)}</ul>`}
          ${(q.type === 'single' || q.type === 'multi') && qr.other && qr.other.length > 0 && html`<details class="pl-names"><summary>${plural(qr.other.length, '“Other” answer')}</summary><ul>${qr.other.map((o, k) => html`<li key=${k}>${o}</li>`)}</ul></details>`}
          ${q.type === 'dates' && qr.best && d.manage && (() => { const b = q.slots.find(s => s.id === qr.best); return html`<div class="pl-best"><span><b>Best:</b> ${slotLabel(b)} · ${qr.slots[b.id].yes + qr.slots[b.id].maybe} of ${qr.n} can make it</span>
            <button type="button" class="btn-go small" onClick=${() => this.saveIcs(p, q, b)}><${Icon} d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM12 14v4M10 16h4" size=${16} sw=${2.25} />Make a calendar invite</button></div>`; })()}
          ${this.names(q, qr)}
        </section>`;
      })}
    </div>`;
  }

  // Who picked what, when the poll's privacy lets this person see it.
  names(q, qr) {
    if (!qr.names && !qr.slots) return null;
    const rows = [];
    if (q.type === 'single' || q.type === 'multi') q.options.forEach(o => qr.names[o.id] && qr.names[o.id].length && rows.push([o.label, qr.names[o.id]]));
    if (q.type === 'yesno') Object.entries(qr.names || {}).forEach(([k, n]) => n.length && rows.push([{ yes: 'Yes', maybe: 'Maybe', no: 'No' }[k], n]));
    if (q.type === 'dates') q.slots.forEach(s => { const n = qr.slots[s.id].names; if (n) rows.push([slotLabel(s), [...n.yes, ...n.maybe.map(x => `${x} (if need be)`)]]); });
    if (!rows.length) return null;
    return html`<details class="pl-names"><summary>Who answered what</summary><dl>${rows.map(([k, n]) => html`<div key=${k}><dt>${k}</dt><dd>${n.length ? n.join(', ') : '–'}</dd></div>`)}</dl></details>`;
  }

  answer(d, st, Icon, props) {
    const p = d.poll, s = p.settings, closed = p.closed;
    const done = d.mine && !st.answering;
    const needName = (props.auth === 'off' || !props.user) && s.names !== 'anonymous';
    if (done || closed) {
      return html`<div class="pl-done">
        <div class="adm-panel pl-thanks" role="status">${done ? html`<span class="pl-tick" aria-hidden="true"><${Icon} d="M20 6 9 17l-5-5" size=${26} sw=${3} /></span><div><strong>${p.thanks || 'Thanks, your answer is in.'}</strong>
            <p class="muted">${closed ? 'The poll has closed.' : s.change ? 'You can change it until the poll closes.' : 'Answers to this poll can’t be changed.'}</p></div>`
          : html`<div><strong>This poll has closed.</strong><p class="muted">It isn’t taking answers any more.</p></div>`}
          ${done && !closed && s.change && html`<div class="pl-thanks-btns"><button type="button" class="btn-sec small" onClick=${() => this.setState({ answering: true })}>Change my answer</button>
            <button type="button" class="link-btn" onClick=${() => this.act('withdraw', {}, x => this.setState({ data: x, ans: {}, answering: true }))}>Take my answer back</button></div>`}</div>
        ${!d.manage && this.results(d, st, Icon, props)}
      </div>`;
    }
    return html`<div class="pl-answer"><div class="adm-panel pl-paper">
      ${this.form(p, st.ans, (k, v) => this.setState(x => ({ ans: { ...x.ans, [k]: v } })), { Icon, needName })}
      ${err(st)}
      <div class="pl-send"><button type="button" id="pl-send" class="btn-go" disabled=${st.busy} onClick=${() => this.send()}>${d.mine ? 'Save my changes' : p.questions.length > 1 ? 'Send my answers' : 'Send my answer'}</button>
        ${d.mine && html`<button type="button" class="link-btn" onClick=${() => this.setState({ answering: false, ans: d.mine })}>Cancel</button>`}</div>
    </div></div>`;
  }
}
const err = st => st.err && html`<p class="pl-err" role="alert">${st.err}</p>`;

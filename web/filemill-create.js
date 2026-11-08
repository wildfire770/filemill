// The Create tools made in the browser (docs/plans/create-ideas.md): text and files built here, nothing sent.
// Out-of-office (IK-158), calendar invite (IK-161), fix copied text (IK-154).

// ---- Dates -------------------------------------------------------------------------------------------------------
const day = iso => { const [y, m, d] = String(iso || '').split('-').map(Number); return y && m && d ? new Date(y, m - 1, d) : null; };
const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const longDate = d => d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

// The first working day after the last day away: weekends and the company's holidays (Admin) are skipped.
export function backOn(lastIso, holidays = []) {
  const d = day(lastIso);
  if (!d) return null;
  const off = new Set(holidays);
  do d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6 || off.has(isoOf(d)));
  return d;
}

// ---- Write an out-of-office (IK-158) --------------------------------------------------------------------------------
export const WHY = [['none', 'Don’t say', 'out of the office'], ['holiday', 'On holiday', 'on holiday'], ['training', 'On a training course', 'on a training course'],
  ['conf', 'At a conference', 'at a conference'], ['leave', 'On leave', 'on leave']];

// Two versions, as the mock: inside the company says why and when you're back; outside says less.
export function outOfOffice(o, holidays = []) {
  const from = day(o.from), to = day(o.to);
  if (!from || !to) return { error: 'Pick your first and last days away.' };
  if (to < from) return { error: 'The last day away is before the first one.' };
  const back = backOn(o.to, holidays), why = (WHY.find(w => w[0] === o.why) || WHY[0])[2];
  const cover = (o.cover || '').trim(), mail = (o.mail || '').trim();
  const who = cover && mail ? `${cover} (${mail})` : cover || mail;
  const inside = `Hi,\n\nI’m ${why} from ${longDate(from)} and back on ${longDate(back)}.${o.noEmail ? ' I won’t be reading email.' : ' I’ll check email now and then.'}`
    + (who ? `\n\nFor anything that can’t wait, ${who} is covering.` : '') + '\n\nThanks!';
  const outside = `Thank you for your email. I’m out of the office until ${longDate(to)}${o.noEmail ? ' and won’t be reading email.' : ' with limited access to email.'}`
    + (who ? `\n\nFor urgent matters, please contact ${cover || mail}${cover && mail ? ` at ${mail}` : ''}.` : '');
  return { back, inside, outside };
}

// ---- Make a calendar invite (IK-161) ---------------------------------------------------------------------------------
// The moment a wall-clock time in a time zone happens (two passes settle the daylight-saving offset).
export function zonedToUtc(dateIso, time, tz) {
  const [y, m, d] = dateIso.split('-').map(Number), [h, mi] = time.split(':').map(Number);
  const want = Date.UTC(y, m - 1, d, h, mi);
  let t = want;
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
      .formatToParts(new Date(t)).map(x => [x.type, x.value]));
    t += want - Date.UTC(+p.year, p.month - 1, +p.day, +p.hour % 24, +p.minute);
  }
  return t;
}

// How a moment reads in an office: "Thu, Nov 19 · 3 PM to 4 PM", and whether it's working hours there.
export function inOffice(startMs, endMs, tz) {
  const t = ms => new Date(ms).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).replace(':00', '');
  const d = new Date(startMs).toLocaleDateString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' });
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(new Date(startMs))) % 24;
  return { when: `${d} · ${t(startMs)} to ${t(endMs)}`, tag: h >= 8 && h < 18 ? 'Working hours' : h >= 18 || h < 6 ? 'Evening' : 'Early' };
}

const icsText = s => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsTime = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
// Lines longer than 75 characters are folded, as the calendar format asks.
const fold = line => line.length <= 75 ? line : line.match(/.{1,74}/g).join('\r\n ');

const icsDay = ymd => ymd.replace(/-/g, '');
const nextDay = ymd => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };

// allDay: 'YYYY-MM-DD' for an event that lasts the whole day (no times), instead of startMs and endMs.
export function icsFile({ title, where, note, startMs, endMs, allDay }) {
  const uid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}@filemill`;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FileMill//Create a calendar invite//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${icsTime(Date.now())}`, ...(allDay ? [`DTSTART;VALUE=DATE:${icsDay(allDay)}`, `DTEND;VALUE=DATE:${icsDay(nextDay(allDay))}`] : [`DTSTART:${icsTime(startMs)}`, `DTEND:${icsTime(endMs)}`]),
    `SUMMARY:${icsText(title)}`, where && `LOCATION:${icsText(where)}`, note && `DESCRIPTION:${icsText(note)}`, 'END:VEVENT', 'END:VCALENDAR']
    .filter(Boolean).map(fold).join('\r\n') + '\r\n';
}

// ---- Fix copied text (IK-154) ----------------------------------------------------------------------------------------
// Text copied out of a PDF: a line break every few words, words split with a hyphen, double spaces, curly quotes.
export function fixText(raw, fx = {}) {
  let t = String(raw || '').replace(/\r\n?/g, '\n');
  if (fx.join) t = t.replace(/(\w)-\n(\w)/g, '$1$2').replace(/([^\n])[ \t]*\n(?!\n)[ \t]*(?=\S)/g, '$1 ');
  if (fx.spaces) t = t.replace(/[ \t]{2,}/g, ' ').split('\n').map(l => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n');
  if (fx.quotes) t = t.replace(/[\u201c\u201d\u201e\u00ab\u00bb]/g, '"').replace(/[\u2018\u2019\u201a]/g, "'").replace(/\u2026/g, '...').replace(/[\u2013\u2014]/g, '-');
  if (fx.case === 'upper') t = t.toUpperCase();
  else if (fx.case === 'lower') t = t.toLowerCase();
  else if (fx.case === 'sentence') t = t.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase());
  return t;
}
export const counts = t => ({ words: (t.match(/\S+/g) || []).length, chars: [...t].length });

// ---- Business card to a contact (IK-155) -----------------------------------------------------------------------------
// The server reads the photo; these make the files from the fields the person has checked.
export const CARD_FIELDS = [['name', 'Name'], ['role', 'Role'], ['company', 'Company'], ['email', 'Email'], ['phone', 'Phone'], ['mobile', 'Mobile'], ['web', 'Website'], ['address', 'Address']];
const vEsc = s => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// One .vcf can hold many contacts; Outlook and phones import them all.
export function vcards(cards) {
  return cards.map(c => {
    const name = (c.name || '').trim(), parts = name.split(/\s+/), last = parts.length > 1 ? parts.pop() : '', first = parts.join(' ');
    return ['BEGIN:VCARD', 'VERSION:3.0', `N:${vEsc(last)};${vEsc(first)};;;`, `FN:${vEsc(name || c.company || c.email)}`, c.company && `ORG:${vEsc(c.company)}`, c.role && `TITLE:${vEsc(c.role)}`,
      c.phone && `TEL;TYPE=WORK,VOICE:${vEsc(c.phone)}`, c.mobile && `TEL;TYPE=CELL,VOICE:${vEsc(c.mobile)}`, c.email && `EMAIL;TYPE=INTERNET,WORK:${vEsc(c.email)}`,
      c.web && `URL:${vEsc(/^https?:/i.test(c.web) ? c.web : `https://${c.web}`)}`, c.address && `ADR;TYPE=WORK:;;${vEsc(c.address)};;;;`, 'END:VCARD'].filter(Boolean).join('\r\n');
  }).join('\r\n') + '\r\n';
}

// A spreadsheet of the cards, quoted so commas and line breaks stay in their cells. A leading = + - @ is made safe.
export function cardsCsv(cards) {
  const cell = v => { let t = String(v || ''); if (/^[=+\-@]/.test(t)) t = `'${t}`; return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  return [CARD_FIELDS.map(f => f[1]), ...cards.map(c => CARD_FIELDS.map(([k]) => c[k]))].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

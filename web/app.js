// FileMill page. A port of renderVals() in design/FileMill B5.dc.html: one state object, and every
// derived value (step labels, button labels, totals) is computed in render().
import { html, render, Component } from './vendor/htm-preact-standalone.js';
import * as E from './filemill-engine.js';
import * as T from './filemill-tools.js';
import { saveAll } from './filemill-save.js';
import * as Q from './filemill-search.js';
import * as Recent from './filemill-recent.js';
import * as M from './filemill-motion.js';
import * as PW from './filemill-password.js';
import * as PC from './filemill-pwcheck.js';
import * as CK from './filemill-check.js';
import * as QR from './filemill-qr.js';
import * as CR from './filemill-create.js';
import * as PIC from './filemill-picture.js';
import { Polls } from './filemill-polls.js';
import { SecretLinks } from './filemill-secret.js';

const API = '';
const FORCE_BROWSER = new URLSearchParams(location.search).get('mode') === 'browser';
const prefersDark = () => !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
const reducedMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const toTop = () => window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
const pct = d => d < -0.5 ? `${Math.abs(d).toFixed(0)}% smaller` : d > 0.5 ? `${d.toFixed(0)}% bigger` : 'same size';

// Lucide icons, inlined (only the ones B5 uses).
const P = {
  upload: 'M12 3v12m5-7-5-5-5 5M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
  file: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7ZM14 2v4a2 2 0 0 0 2 2h4',
  x: 'M18 6 6 18M6 6l12 12',
  arrow: 'M5 12h14m-7-7 7 7-7 7',
  moon: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z',
  sun: 'M12 2v2M12 20v2m-7.07-17.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41',
  rotL: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5',
  rotR: 'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5',
  chevL: 'm15 18-6-6 6-6',
  chevR: 'm9 18 6-6-6-6',
  check: 'M20 6 9 17l-5-5',
  download: 'M12 15V3M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4m4-5 5 5 5-5',
  clock: 'M12 6v6l4 2',
  external: 'M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
  up: 'm18 15-6-6-6 6',
  down: 'm6 9 6 6 6-6',
  search: 'm21 21-4.3-4.3M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z',
  help: 'M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z',
  key: 'M15.5 7.5l3 3L22 7l-3-3M21 2l-9.6 9.6M7.5 21a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11Z',
  wifiOff: 'M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8A15 15 0 0 0 11 5M5 12.9a10 10 0 0 1 3.6-2.2M19 12.9a10 10 0 0 0-1.4-1.1M8.5 16.4a5 5 0 0 1 7 0M12 20h.01M2 2l20 20',
};
const PIN = 'M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0ZM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z';
const Icon = ({ d, size = 18, sw = 2, children }) => html`
  <svg class="i" width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=${sw} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${children}${d && html`<path d=${d} />`}</svg>`;

// 2e wordmark: dotless i's with lime square dots (design/FileMill Logo.dc.html, variant "word").
const Wordmark = ({ size = 30 }) => html`
  <span class="wordmark" style=${`font-size:${Math.round(size * 0.82)}px`} role="img" aria-label="FileMill">
    <span aria-hidden="true">F</span><span class="dot-i" aria-hidden="true">ı</span><span aria-hidden="true">leM</span><span class="dot-i" aria-hidden="true">ı</span><span aria-hidden="true">ll</span>
  </span>`;

const PLANNED = [];
// The header's areas (mock "FileMill App Moments").
const AREAS = [['convert', 'Convert'], ['edit', 'Edit'], ['check', 'Check'], ['create', 'Create']];
const SHORTCUTS = mac => [['Search tools, jobs and help', mac ? '⌘K' : 'Ctrl+K'], ['Show these shortcuts', '?'], ['Open a file', mac ? '⌘O' : 'Ctrl+O'],
  ['Save the results', mac ? '⌘S' : 'Ctrl+S'], ['Undo', mac ? '⌘Z' : 'Ctrl+Z'], [`Go to ${AREAS.map(a => a[1]).join(' · ')}`, `Alt+1–${AREAS.length}`],
  ['Switch light or dark', 'Alt+T'], ['Zoom in a full-screen tool: in, out, fit, 100%', '+ − 0 1'], ['Close a window', 'Esc']];
// Short answers for Ctrl+K (mock "FileMill App Moments" §4).
const HELP = [
  { t: 'What is a HEIC file?', sub: 'Photos from iPhones. Many Windows apps can’t open them, so turn them into JPG.', kw: ['heic', 'iphone', 'photo', 'won’t open', 'cant open'] },
  { t: 'How small can a file get?', sub: 'Text shrinks a lot, photos and scans less. Pick a size and FileMill says if it can’t get that small.', kw: ['small', 'smaller', 'shrink', 'size', 'mb', 'email', 'under'] },
  { t: 'Which page is page 3?', sub: 'Page 1 is the first page in the file, even if the printed number is different.', kw: ['page', 'pages', 'number'] },
  { t: 'Why did my result disappear?', sub: 'Results are deleted from the server after a while. Save what you need, or do it again.', kw: ['gone', 'expired', 'deleted', 'disappeared', 'lost', 'save again'] },
  { t: 'Is my file kept or shared?', sub: 'No. Files are deleted after the job and never leave the company’s server.', kw: ['private', 'safe', 'kept', 'shared', 'privacy', 'secure'] },
];
// "Try a sample" (mock "FileMill App Moments" §6): made-up files in web/samples (tests/fixtures/make_samples.py).
const SAMPLES = [
  { id: 'photo', t: 'A photo', f: 'Garden fence.heic', meta: 'Garden fence.heic · 480 KB', ext: 'HEIC', type: 'image/heic' },
  { id: 'letter', t: 'A scanned letter', f: 'Letter from council.pdf', meta: 'Letter from council.pdf · 1 page', ext: 'PDF', type: 'application/pdf' },
  { id: 'contract', t: 'A contract', f: 'Tenancy agreement.pdf', meta: 'Tenancy agreement.pdf · 6 pages', ext: 'PDF', type: 'application/pdf' },
];
// Convert (mock "FileMill Convert"): the five big choices, then the rest under More options.
const CV = ['jpg', 'png', 'webp', 'pdf', 'svg'], CV_MORE = ['tiff', 'gif', 'bmp', 'ico'];
const CV_WHY = { jpg: 'JPG: smallest for photos, opens everywhere.', png: 'PNG: keeps edges and text sharp. Bigger files.',
  webp: 'WEBP: very small, but some older programs can’t open it.', pdf: 'PDF: everything in one file to email or print.',
  svg: 'SVG: traces a logo so it stays sharp at any size.', tiff: 'TIFF: for printers and archives. Big files.',
  gif: 'GIF: simple graphics, 256 colours.', bmp: 'BMP: for old programs that need it.', ico: 'ICO: icons for Windows and websites.' };
const CV_SUB = { jpg: 'Photos', png: 'Sharp edges', webp: 'Smallest', pdf: 'One document', svg: 'Logos' };
const CV_QUALITY = [['Smaller file', 70], ['Balanced', 85], ['Best quality', 95]];
const plainList = parts => parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] || 'some files';
// "3 photos and a PDF": what's in a batch, in words.
const describeFiles = n => plainList([[n.photo, 'a photo', 'photos'], [n.pic, 'a picture', 'pictures'], [n.pdf, 'a PDF', 'PDFs'], [n.doc, 'a document', 'documents'], [n.other, 'a file', 'files']]
  .filter(([c]) => c).map(([c, one, many]) => c === 1 ? one : `${c} ${many}`));
// Edit (mock "FileMill Edit"): tools grouped by what people have, each with the job it does in plain words.
const ED_GROUPS = [
  ['Pictures', 'Photos, screenshots and images', ['compress', 'resize', 'crop', 'cutout', 'blur', 'adjust', 'clean', 'trim', 'trace']],
  ['PDFs', 'Letters, forms and contracts', ['pdfcompress', 'split', 'protect', 'sign', 'redact', 'pages']],
  ['Scans', 'Paper you photographed or scanned', ['ocr', 'text']],
  ['Lots of files', 'Do the same thing to many at once', ['combine', 'rename']],
];
const ED_JOB = { compress: 'Get under 2 MB for email.', resize: 'Make them a set size, like 1920 px.', crop: 'Trim the edges or straighten a photo.',
  cutout: 'Keep a person or product, lose the rest.', blur: 'Hide faces, names or number plates.', adjust: 'Brighter, warmer, or black and white.',
  clean: 'Strip GPS and camera details before sending.', trim: 'Cut away empty, see-through edges.', trace: 'Redraw a logo so it stays sharp at any size.',
  pdfcompress: 'Small enough to email.', split: 'Take pages out into new files.', protect: 'Add a password, a watermark or page numbers.',
  sign: 'Add your signature and the date.', redact: 'Remove names and numbers for good.', pages: 'Turn, move or delete pages.',
  ocr: 'So you can find and copy its words.', text: 'Get the words out of a photo or scan.', combine: 'Join pictures and PDFs into one file.',
  rename: 'Give a batch tidy names, like “Invoice 001”.' };
const ED_OPTS = { compress: 'How small?', pdfcompress: 'How small?', resize: 'How big?', split: 'Which pages?', protect: 'What to add', adjust: 'Light and colour',
  ocr: 'Text recognition', text: 'Text recognition', rename: 'New names', trace: 'How to trace' };
// Admin (mock "FileMill Admin"): one page, a section list on the left.
const ADM = [['overview', 'Overview', 'Is FileMill healthy, and is it worth it?'], ['tools', 'Tools & formats', 'What staff can use.'],
  ['files', 'Files & privacy', 'How big files can be, and how long anything is kept.'], ['people', 'People & limits', 'Sign-in, fair use and notices.'],
  ['pw', 'Passwords', 'Rules for “Create a password”. Staff see them as a note above the options.'], ['ai', 'AI assistants', 'Off unless you turn it on.'], ['brand', 'Branding', 'How FileMill looks to your staff.'],
  ['usage', 'Usage & savings', 'Who uses what, and what it saves.'], ['polls', 'Polls & secret links', 'Limits, guests, and every poll on this FileMill.'], ['audit', 'Audit log', 'Every job, in plain sentences. Files themselves aren’t kept.']];
// Every setting Ctrl+K can find for an admin: [what it's called, section, other words, the element to show].
const ADM_FIND = [['Largest file', 'files', 'size upload limit mb megabytes', 'f-max_mb'], ['Keep nothing on the server', 'files', 'no retention privacy delete', ''],
  ['Keep results for', 'files', 'minutes delete retention ttl', 'f-ttl_min'], ['Recent results in this browser', 'files', 'history browser', ''],
  ['Keep job history for', 'files', 'audit days history', 'f-history_days'], ['Stay signed in for', 'people', 'session login hours sign-in', 'f-session_hours'],
  ['Jobs at the same time', 'people', 'fair use limit', 'f-user_jobs_at_once'], ['New jobs a minute', 'people', 'fair use rate limit', 'f-user_jobs_per_min'],
  ['Your company’s email domains', 'people', 'email domain phishing', 'f-domains'], ['Your offices', 'people', 'time zone city calendar', 'f-offices'],
  ['Company holidays', 'people', 'holiday out of office', 'f-holidays'], ['Notice for everyone', 'people', 'banner message upgrade update', 'f-notice'], ['Planned update', 'people', 'maintenance upgrade downtime window', 'f-update'],
  ['Tools on or off', 'tools', 'enable disable switch', ''], ['Formats on or off', 'tools', 'svg heic types convert', ''], ['Advanced editor link', 'tools', 'acrobat photoshop url editor', ''],
  ['Password rules', 'pw', 'length capitals symbols passphrase', ''], ['AI assistants', 'ai', 'claude copilot mcp keys', ''],
  ['Company name', 'brand', 'title branding', ''], ['Main colour', 'brand', 'color colour contrast branding', 'br-hex'], ['Logo', 'brand', 'image picture upload branding', ''],
  ['Welcome line', 'brand', 'start screen greeting text strip branding', 'find-welcome'], ['Licence prices', 'usage', 'seat cost money savings dollars month year', 'find-licence'],
  ['Open polls per person', 'polls', 'poll limit', 'f-polls_open_max'], ['Keep polls for at most', 'polls', 'poll delete days', 'f-polls_keep_max'],
  ['Secret links last at most', 'polls', 'secret password link days', 'f-secret_days_max'], ['Audit log', 'audit', 'who did what log', ''],
  ['Virus scanning', 'overview', 'clamav antivirus malware', ''], ['FileMill version', 'overview', 'release notes update installed version', 'find-version']];
const LOCALDT = (v => { if (!v) return ''; const d = new Date(v); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); });
const ADM_SETTINGS = ['tools', 'files', 'people', 'pw', 'ai', 'usage', 'polls'];
const ago = ts => { const m = Math.max(0, (Date.now() - new Date(ts).getTime()) / 60000);
  return m < 2 ? 'just now' : m < 60 ? `${Math.round(m)} minutes ago` : m < 1440 ? `${Math.round(m / 60)} hour${Math.round(m / 60) === 1 ? '' : 's'} ago` : m < 2 * 1440 ? 'yesterday' : m < 60 * 1440 ? `${Math.round(m / 1440)} days ago` : `${Math.round(m / 43200)} months ago`; };
// The settings form compared with what's saved, so the save bar knows what changed. Empty and null both mean "the default".
// A list setting (company domains) is a list from the server but text while it's being typed: compare them as lists.
const asList = v => (Array.isArray(v) ? v : String(v ?? '').split(/[\n,;]+/).flatMap(x => x.includes('=') ? [x] : x.split(/\s+/))).map(x => String(x).trim().toLowerCase().replace(/^@/, '').replace(/\s*=\s*/, '=')).filter(Boolean).sort().join('\n');
const sameSetting = (a, b) => Array.isArray(a) || Array.isArray(b) ? asList(a) === asList(b) : String(a ?? '') === String(b ?? '');
const EXCL_HINT = "e.g. \" ' \\ |"; // characters some websites refuse in passwords
// Check (mock "FileMill Check and Fix"): questions staff otherwise send to IT. Each ends in the same verdict card.
// "Try a sample" for the checks you type into: labelled, and the person still presses Check.
const CK_SAMPLES = {
  scam: 'Royal Mail: your parcel could not be delivered due to an unpaid fee of $1.99. Pay within 24 hours at https://royalmail-redelivery.top/track or it will be returned to the sender.',
  link: 'https://microsoft-login.secure-verify.top/office365',
  email: 'Authentication-Results: spf=pass smtp.mailfrom=secure-o365.net; dkim=none; dmarc=none\nReceived: from mail.secure-o365.net by mx.example.org\nFrom: Microsoft 365 <alert@secure-o365.net>\nReply-To: it-support@secure-o365.net\nSubject: Your password expires today',
};
// The Create tools (docs/plans/create-ideas.md) beyond the password and QR code: made in the browser, nothing sent.
const CR_TOOLS = [
  { id: 'ooo', t: 'Write an out-of-office', job: 'Inside and outside versions, dates worked out.', icon: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM9 16l2 2 4-4' },
  { id: 'invite', t: 'Make a calendar invite', job: 'An .ics file for events, shown in every office\u2019s time.', icon: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM12 14v4M10 16h4' },
  { id: 'chart', t: 'Make a chart', job: 'Paste numbers, get a clean chart for a slide.', icon: 'M3 3v18h18M7 16v-4M12 16V8M17 16v-7' },
  { id: 'timeline', t: 'Make a timeline', job: 'Milestones or phases, as a picture for a slide.', icon: 'M2 12h20M6 12V7M12 12v6M18 12V8' },
  { id: 'background', t: 'Meeting background', job: 'Your name on a Teams or Zoom background, and a matching profile photo.', icon: 'M2 6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM6 16h6M6 13h9' },
  { id: 'notice', t: 'Make a notice', job: 'Out of order, wet floor, meeting in progress.', icon: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM12 9v4M12 17h.01', server: true },
  { id: 'sheet', t: 'Sign-in and sign-up sheets', job: 'For training, visitors and booking slots.', icon: 'M9 2h6v4H9zM16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M8 12h8M8 16h8', server: true },
  { id: 'cert', t: 'Certificates', job: 'For a course or an award, one per person.', icon: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8.2 13.9 7 22l5-3 5 3-1.2-8.1', server: true },
  { id: 'cards', t: 'Name cards and badges', job: 'Folded desk cards or lanyard badges from a list.', icon: 'M16 10h2M16 14h2M6.17 15a3 3 0 0 1 5.66 0M9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z', server: true },
  { id: 'labels', t: 'Asset and stock labels', job: 'Numbered barcode labels on Avery sheets.', icon: 'M3 5v14M7 5v14M10 5v14M14 5v14M17 5v14M21 5v14', server: true },
  { id: 'card', t: 'Business card to a contact', job: 'A photo of a card becomes a contact for Outlook or your phone.', icon: 'M2 6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM8 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5 16a3 3 0 0 1 6 0M14 9h5M14 13h5', server: true, engine: 'ocr' },
  { id: 'receipts', t: 'Receipts to an expense pack', job: 'Photos of receipts become one PDF and a spreadsheet for your claim.', icon: 'M4 2v20l3-2 3 2 3-2 3 2 3-2 1 1V2l-1 1-3-2-3 2-3-2-3 2-3-2zM8 8h8M8 12h8M8 16h5', server: true, engine: 'ocr' },
  { id: 'poll', t: 'Polls and forms', job: 'Ask the team: a quick poll, a date that works, or a short form, with live results.', icon: 'M3 3v18h18M7 16h3M7 11h7M7 6h11', server: true },
  { id: 'secret', t: 'Share a secret link', job: 'A password or note behind a link that deletes itself once it’s read.', icon: 'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM7 11V7a5 5 0 0 1 10 0v4M12 15v3', server: true },
  { id: 'fixtext', t: 'Fix copied text', job: 'Text from a PDF with broken lines, made tidy for a form or email.', icon: 'M4 7V4h16v3M9 20h6M12 4v16' },
];
const CR_SAMPLES = {
  chart: 'Month\tBristol\tLeeds\nMay\t412\t280\nJun\t388\t301\nJul\t301\t254\nAug\t276\t240\nSep\t455\t322\nOct\t498\t361',
  milestones: '2026-09-01, Kick-off\n2026-10-06, Supplier chosen\n2026-11-17, Pilot in Bristol\n2027-01-12, All offices live\n2027-02-23, Old system off',
  phases: 'Plan, 2026-09-01, 2026-10-06\nBuild, 2026-10-06, 2026-11-17\nPilot, 2026-11-17, 2027-01-12\nRoll out, 2027-01-12, 2027-02-23',
};
// Make a notice: where to start (mock "FileMill Create Ideas").
const NOTICES = [['Out of order', 'Out of order', 'We know, and an engineer is booked for Thursday. Please use the printer on the second floor.', 'warn'],
  ['Wet floor', 'Wet floor', 'Cleaning in progress. Please use the other stairs.', 'warn'],
  ['Meeting in progress', 'Meeting in progress', 'Please knock if it can’t wait. Room free from 2 pm.', 'brand'],
  ['Keep door closed', 'Please keep this door closed', 'It’s a fire door, and the heating thanks you.', 'plain'],
  ['Kitchen', 'Fridge clear-out Friday', 'Anything without a name and date goes at 4 pm.', 'brand']];
const SHEET_COLS = ['Name', 'Team', 'Signature', 'Time in', 'Time out', 'Email', 'Dietary needs'];
const CR_IDS = ['password', 'qr', ...CR_TOOLS.map(t => t.id)];
const CR_PDF = ['notice', 'sheet', 'cert', 'cards', 'labels'];
// The Create page in groups, so 16 tools stay easy to scan.
const CR_GROUPS = [['For people', ['ooo', 'invite', 'card', 'receipts', 'cards', 'cert', 'background']], ['For the office', ['poll', 'notice', 'sheet', 'labels', 'qr']],
  ['For slides and documents', ['chart', 'timeline', 'fixtext']], ['Accounts', ['password', 'secret']], ['Coming later', ['diagram', 'signature']]];
const CR_SOON = {
  diagram: { t: 'Diagram or org chart', job: 'Boxes and lines from a simple list.', icon: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4' },
  signature: { t: 'Email signature', job: 'Your name, role and logo, the company way.', icon: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM6 15c2-3 3-3 4 0s2 3 4 0M16 15h2' },
};
const crFromHash = h => { const id = (h || '').startsWith('#create-') ? h.slice(8).split('/')[0] : ''; return CR_IDS.includes(id) ? id : null; };
const CHECKS = [
  { id: 'scam', t: 'Is this message a scam?', rep: 'a suspicious message', job: 'Paste a text, WhatsApp or Teams message.', icon: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM12 7v3M12 13.5h.01' },
  { id: 'email', t: 'Is this email real?', rep: 'a suspicious email', job: 'Drag the email in from Outlook.', icon: 'M22 13V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12c0 1.1.9 2 2 2h8m10-13-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7m14 12 2 2 4-4', server: true },
  { id: 'link', t: 'Check a link or file', rep: 'a suspicious link or file', job: 'Before you click it or open it.', icon: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71' },
  { id: 'open', t: 'Why won’t this file open?', rep: 'a file that won’t open', job: 'Drop it here. We’ll find out and fix it if we can.', icon: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7ZM10 10.3c.2-.4.5-.8.9-1a2.1 2.1 0 0 1 2.6.4c.3.4.5.8.5 1.3 0 1.3-2 2-2 2M12 17h.01', server: true },
  { id: 'inspect', t: 'Check a document before sending', rep: 'a document check', job: 'Comments, hidden sheets and personal details.', icon: 'M14 2v4a2 2 0 0 0 2 2h4M4 22h14a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v3M5 11a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM9 18l-1.5-1.5', server: true },
  { id: 'qr', t: 'Check a QR code', rep: 'a QR code', job: 'Before you scan it with your phone.', icon: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3' },
  { id: 'pwcheck', t: 'Is this password safe to use?', job: 'Before you use it. Checked on this computer, never sent.', icon: 'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM7 11V7a5 5 0 0 1 10 0v4M9 16l2 2 4-4' },
  { id: 'computer', t: 'About my computer', job: 'Updates, free space and backups.', icon: 'M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 21h8M12 17v4', soon: true },
];
const typingIn = t => !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
// Tools you work on the page or picture with open full screen in the workspace (FM-118, mock "FileMill Workspace").
const CANVAS = ['sign', 'redact', 'pages', 'cutout', 'crop', 'blur'];
const WS_LEAD = { sign: 'Make your signature, then place it on the page.', redact: 'Mark what to hide. It is removed from the new copy.',
  pages: 'Select pages to turn, move or delete them. Drag to reorder.', cutout: 'Draw around what you want to keep.',
  crop: 'Drag the frame or its handles. Pick a shape to lock the proportions.', blur: 'Drag over faces, number plates or details to hide them.' };
const BUSY_VERB = { trace: 'Tracing', cutout: 'Cutting out', rename: 'Renaming', adjust: 'Adjusting', crop: 'Cropping', resize: 'Resizing', compress: 'Compressing', clean: 'Cleaning', trim: 'Trimming', pages: 'Saving', split: 'Splitting', pdfcompress: 'Compressing', protect: 'Protecting', redact: 'Redacting', sign: 'Signing', blur: 'Blurring', ocr: 'Reading', text: 'Reading' };
const COMMON = ['png', 'jpg', 'webp', 'pdf'], MORE = ['tiff', 'gif', 'bmp', 'ico'];
// "More options" on Convert (mock 6e, FM-065). Quality defaults match imaging.save() on the server.
const Q_DEFAULT = { jpg: 90, webp: 85 }, DPIS = [[72, '72 · screen'], [200, '200 · standard'], [300, '300 · print']], ICO_SIZES = [16, 32, 48, 64, 128, 256];

class App extends Component {
  state = {
    mode: 'checking', deployed: false, files: [], fmt: null, step: 1, busy: false, theme: null, drag: false, dragN: 0, active: location.hash === '#edit' ? 'edit' : location.hash.startsWith('#create') ? 'create' : location.hash.startsWith('#check') ? 'check' : 'convert',
    act: location.hash === '#edit' ? 'edit' : 'convert', tool: null, crop: { ...T.DEFAULTS.crop }, max: T.DEFAULTS.resize.max, quality: T.DEFAULTS.compress.quality, prev: 0, cDrag: null,
    combine: false, merged: null, cropEach: false, cropFrames: {},
    moreOpen: false, cvQ: null, cvDpi: null, cvIco: [16, 32, 48, 256],
    rename: { ...T.DEFAULTS.rename },
    adjust: { ...T.DEFAULTS.adjust }, adjPreset: 'none', adjSplit: 50, tlPrev: null, tlSplit: 50, ws: null, wsZoom: 1, engines: {}, ocrLangsAll: [], ocrLangs: ['eng'],
    protect: { ...T.DEFAULTS.protect }, split: { ...T.DEFAULTS.split }, level: T.DEFAULTS.pdfcompress.level, bySize: false, targetKb: T.DEFAULTS.shrink.kb, org: {},
    red: {}, redKinds: { ...T.DEFAULTS.redact }, redTerms: '', redDraw: null,
    sg: { tab: 'draw', name: '', font: 0, drawFull: null, drawUrl: null, drawEmpty: true, upOrig: null, upUrl: null, upName: '', upErr: '', upHover: false, remember: false, sig: null, stage: 'make' },
    sgDoc: {}, sgSel: null, sgLive: '',
    cut: {}, cutOpts: { ...T.DEFAULTS.cutout }, cutView: false, cutOp: 'new', blurBoxes: {}, blurDraw: null, blurStyle: T.DEFAULTS.blur.style, trace: { ...T.DEFAULTS.trace },
    // Sign-in (FM-073) and the activity views (FM-099). `auth` is the server's mode; `user` is null until signed in.
    auth: 'off', user: null, hasHistory: false, signIn: { u: '', p: '', err: '', busy: false }, menu: false,
    view: null, adTab: 'usage', adDays: 7, adProblems: false, adData: null, adErr: '',
    // Branding tab (FM-094 follow-up): the form, the server's readability check for the colour, and save status.
    brEdit: null, brCheck: null, brBusy: false, brMsg: '',
    // What IT switched off (FM-104) and how results are kept (FM-113, FM-107), from /api/health; the Settings tab form.
    off: { tools: [], formats: [] }, retention: { none: false, recent: true }, recent: [], stEdit: null, stBusy: false, stMsg: '',
    // App moments: the pop-up note (one at a time), the shortcuts overlay, the first-visit welcome.
    note: null, noteVis: false, srNote: '', help: null, welcome: false, retrying: false,
    // Create a password (FM-121): options, the result, and "Make several".
    crTool: crFromHash(location.hash), offices: [], holidays: [],
    oo: { from: '', to: '', why: 'holiday', cover: '', mail: '', noEmail: true }, inv: { title: '', date: '', time: '10:00', len: 60, tz: '', where: '', note: '' }, fxt: { raw: '', join: true, spaces: true, quotes: true, case: 'keep', limit: '' }, crCopied: null,
    ch: { data: '', type: 'column', title: '', sub: '', src: '', fmt: 'num', sort: 'none', hi: 'none', target: '', nums: true, size: 'slide' },
    tl: { title: '', mode: 'milestones', data: '', phases: '', today: true },
    pdf: {
      notice: { head: NOTICES[0][1], body: NOTICES[0][2], foot: '', style: NOTICES[0][3], paper: 'letter' },
      sheet: { type: 'signin', title: '', date: '', cols: ['Name', 'Team', 'Signature'], rows: 15, start: '09:00', every: 15, slots: 16, privacy_on: false, privacy: '', paper: 'letter' },
      cert: { names: '', course: '', date: '', length: '', by: '', role: '', style: 'classic', each: false, paper: 'letter' },
      cards: { type: 'tent', people: '', event: '', paper: 'letter' },
      labels: { prefix: 'IT-', start: 1, count: 30, line: '', sheet: '5160', qr: false },
    }, pdfPrev: null, cardList: [], rcList: [], rcTitle: '', bg: { name: '', role: '', side: 'left' }, bgUrl: '', pfUrl: '', qr: { kind: 'link', url: '', text: '', ssid: '', pass: '', sec: 'WPA', hidden: false, name: '', org: '', title: '', phone: '', email: '', web: '' }, pwRules: null, pw: { mode: 'phrase', words: 5, sep: '-', caps: 'first', num: true, sym: false, len: 20, upper: true, lower: true, digits: true, symbols: true, look: false, excl: '', theme: 'space', tWords: 5, own: [] },
    pwTh: null, ownText: '', ownFocus: false,
    // Check: the open check, what was pasted, and the verdict.
    ckTool: /^#check-(scam|open|inspect|email|link|qr|pwcheck)$/.test(location.hash) ? location.hash.slice(7) : null, ckText: '', ckV: null, ckWhy: false, ckReported: false, ckFile: null, ckBusy: false,
    pwOut: null, pwWhy: false, pwSev: false, pwCount: 10, pwList: [], pwCopied: null, pwErr: '',
    notice: null, noticeHidden: null, lost: false, lostIn: 0,
  };
  uid = 0; dc = 0; input = null; stage = null;
  // Files added before detection finishes wait for it, so PDFs and the preview fallback get the right mode.
  detecting = (async () => {
    await null; // never setState from the constructor, before the component has mounted
    const s = FORCE_BROWSER ? { mode: 'browser', reason: 'demo', engines: {}, deployed: false, editor: null, auth: 'off', brand: null, limits: null } : await E.detectServer(API);
    if (s.brand && s.brand.name) document.title = `FileMill · ${s.brand.name}`;
    E.applyEngines(s.engines);
    this.setState({ engines: s.engines || {}, ocrLangsAll: s.ocrLangs || [], ocrLangs: (s.ocrLangs || []).includes('eng') ? ['eng'] : (s.ocrLangs || []).slice(0, 1) });
    let me = { user: null, history: false };
    if (s.auth !== 'off') { try { me = await E.getJSON(`${API}/api/auth/me`); } catch (e) {} }
    this.setState({ off: s.disabled || { tools: [], formats: [] }, retention: s.retention || { none: false, recent: true }, aiOn: !!s.assistants, notice: s.notice || null, scan: s.scan || null, pwRules: s.passwordRules || null, offices: s.offices || [], holidays: s.holidays || [], currency: s.currency || '$', pollCfg: s.polls || { keepMax: 365, guests: false }, secretDaysMax: s.secretDaysMax || 90, update: s.update || null });
    if (this.state.crTool === 'password') this.pwMake();
    if (this.state.ckTool === 'pwcheck') this.pcLoad();
    if (this.state.crTool === 'background') this.bgDraw();
    if (CR_PDF.includes(this.state.crTool) && this.state.mode === 'server') this.pdfPreview(this.state.crTool);
    try { this.setState({ noticeHidden: localStorage.getItem('filemill-notice-hidden') }); } catch (e) {}
    if (s.mode === 'server') this.watchServer();
    if (s.retention && !s.retention.recent) Recent.clear(); // IT switched it off: forget what this browser kept
    setTimeout(() => this.loadRecent(), 0);
    this.setState({ mode: s.mode, modeReason: s.reason, limits: s.limits, deployed: s.deployed, editor: s.editor, auth: s.auth, user: me.user, hasHistory: !!me.history, brand: s.brand });
  })();

  // Files from the computer, or (FM-068) a picture dragged from another web page, which often arrives as its address only.
  // Drags that start on this page (the hero picture, PDF page cards) are ignored.
  types = e => [...((e.dataTransfer && e.dataTransfer.types) || [])];
  hasFiles = e => !this.innerDrag && (this.types(e).includes('Files') || this.types(e).includes('text/uri-list'));
  onEnter = e => {
    if (!this.hasFiles(e)) return; e.preventDefault(); this.dc++;
    if (!this.state.drag) {
      const items = [...((e.dataTransfer && e.dataTransfer.items) || [])].filter(i => i.kind === 'file'), dragKinds = {};
      items.forEach(i => { const k = /pdf/.test(i.type) ? 'pdf' : /^image\//.test(i.type) ? 'photo' : 'other'; dragKinds[k] = (dragKinds[k] || 0) + 1; });
      this.setState({ drag: true, dragKinds: items.length ? dragKinds : { other: 1 }, dragN: this.types(e).includes('Files') ? (e.dataTransfer.items || []).length : 1 });
    }
  };
  onOver = e => { if (this.hasFiles(e)) e.preventDefault(); };
  onLeave = () => { if (--this.dc <= 0) { this.dc = 0; this.setState({ drag: false }); } };
  onDrop = e => {
    if (!this.hasFiles(e)) return; e.preventDefault(); this.dc = 0; this.setState({ drag: false });
    if (this.state.busy) return;
    if (this.state.active === 'check' && this.state.ckTool === 'qr' && !this.state.view) { const f = (e.dataTransfer.files || [])[0]; if (f) this.runQr(f); return; }
    if (this.state.active === 'create' && this.state.crTool === 'card' && !this.state.view) { this.cardAdd([...(e.dataTransfer.files || [])]); return; }
    if (this.state.active === 'create' && this.state.crTool === 'receipts' && !this.state.view) { this.rcAdd([...(e.dataTransfer.files || [])]); return; }
    if (this.state.active === 'check' && ['open', 'inspect', 'email', 'link'].includes(this.state.ckTool) && !this.state.view) { const f = (e.dataTransfer.files || [])[0]; if (f) this.runOpen(f); return; }
    if (this.state.active === 'create' || this.state.active === 'check') this.goArea('convert', false);   // files dropped there are for converting
    const files = [...(e.dataTransfer.files || [])];
    if (files.length) return this.addFiles(files);
    const url = E.droppedImageUrl(e.dataTransfer.getData('text/html'), e.dataTransfer.getData('text/uri-list'));
    if (url) this.addFromWeb(url);
  };
  onDragStart = () => { this.innerDrag = true; };
  onDragEnd = () => { this.innerDrag = false; };

  // Copy a picture from another site in the browser. FileMill's server never fetches web addresses
  // (no outbound calls), so when the site doesn't allow copying, people are told to save it first.
  async addFromWeb(url) {
    const runs = this.runs;
    try {
      const file = await E.fileFromUrl(url);
      if (this.runs !== runs || this.state.busy) return this.setState({ lateWeb: file.name });
      this.addFiles([file]);
    } catch (e) {
      if (this.runs !== runs || this.state.busy) return;
      await this.detecting;
      if (this.state.step !== 1) this.setState({ step: 1 });
      this.setState(s => ({ files: [...s.files, { id: ++this.uid, name: E.nameFromUrl(url), status: 'rejected', err: e.message, thumb: '' }] }));
    }
  }
  onSignedOut = () => { if (this.state.user) this.setState({ user: null, view: null, menu: false, signIn: { u: this.state.user.name, p: '', err: '', ended: true, busy: false } }); };
  async signInNow(e) {
    e.preventDefault();
    const { u, p } = this.state.signIn;
    this.setState(s => ({ signIn: { ...s.signIn, busy: true, err: '', ended: false } }));
    try {
      const me = await E.postJSON(`${API}/api/auth/login`, { username: u, password: p });
      this.setState({ user: me.user, hasHistory: !!me.history, signIn: { u: '', p: '', err: '', busy: false } });
      this.loadRecent();
    } catch (err) { this.setState(s => ({ signIn: { ...s.signIn, p: '', busy: false, err: err.message } })); }
  }
  // Recent results in this browser (FM-107).
  recentOn() { return this.state.retention.recent && !(this.state.auth !== 'off' && !this.state.user); }
  async loadRecent() { this.setState({ recent: this.recentOn() ? await Recent.list(this.state.user && this.state.user.name) : [] }); }
  // Renamed copies are the person's own files under new names, so they aren't kept.
  async keepRecent(blob, name) { if (this.recentOn() && !(this.state.act === 'edit' && this.state.tool === 'rename')) await Recent.keep(blob, name, this.state.user && this.state.user.name); }
  async signOutNow() {
    await Promise.all([Recent.clear(), E.postJSON(`${API}/api/auth/logout`).catch(() => {})]);
    try { Object.keys(localStorage).filter(k => k.startsWith('filemill-signature')).forEach(k => localStorage.removeItem(k)); } catch (e) {}
    this.setState({ ai: null, aiAll: null, aiDlg: null });
    this.sgRecalled = false;
    this.gen++; this.revoke(this.state.files); this.dropMerged();
    this.setState({ user: null, view: null, menu: false, files: [], step: 1, merged: null, busy: false });
  }
  // Activity (mock 6a): everyone sees their own recent jobs; admins see Usage and the Audit log instead.
  async openActivity(tab) {
    if (tab !== 'mine') return this.openAdmin({ usage: 'usage', audit: 'audit', branding: 'brand', settings: 'tools' }[tab] || 'overview');
    this.setState({ view: 'activity', menu: false, adTab: tab, adData: null, adErr: '' });
    window.scrollTo({ top: 0 });
    await this.loadActivity(tab);
  }
  async loadActivity(tab, o = {}) {
    const s = { ...this.state, ...o };
    const url = tab === 'mine' ? '/api/me/jobs' : tab === 'usage' ? `/api/admin/usage?days=${s.adDays}` : tab === 'branding' ? '/api/admin/branding' : tab === 'settings' ? '/api/admin/settings' : `/api/admin/audit?problems=${s.adProblems}`;
    const req = ++this.adReq;
    this.setState({ adTab: tab, adData: null, adErr: '', brMsg: '', ...o });
    try {
      const d = await E.getJSON(API + url);
      if (req !== this.adReq) return;
      this.setState({ adData: d });
      if (tab === 'branding') this.brandLoaded(d);
      if (tab === 'settings') this.settingsLoaded(d);
      if (tab === 'settings' && this.state.auth !== 'off') this.setState({ aiAll: (await E.getJSON(`${API}/api/admin/assistants`)).keys, aiAllConfirm: false });
    } catch (e) { if (req === this.adReq) this.setState({ adErr: e.message }); }
  }
  adReq = 0;
  // Branding: keep the form in step with what the server saved, and repaint the page with it straight away.
  brandLoaded(d, msg = '', keepEdits = false) {
    // Logo changes save on their own; they mustn't throw away name or colour edits that aren't saved yet.
    if (keepEdits && this.state.brEdit) this.setState({ adData: d, brMsg: msg, brand: d.brand });
    else {
      this.setState({ adData: d, brEdit: { name: d.name, color: d.color, strip: d.strip }, brCheck: d.color ? { checks: d.checks, notes: d.notes, tokens: d.tokens } : null, brMsg: msg, brand: d.brand });
      if (d.color) this.checkColor(d.color);
    }
    const link = document.querySelector('link[href^="api/brand.css"]');
    if (link) link.href = `api/brand.css?v=${Date.now()}`;
    document.title = d.brand && d.brand.name ? `FileMill · ${d.brand.name}` : 'FileMill';
  }
  // Settings tab: the form starts from what's saved (empty fields mean "the default").

  // AI assistants (FM-101).
  async openAssistants() {
    this.setState({ view: 'assistants', menu: false, ai: null, aiErr: '', aiConfirm: null, aiNew: null });
    window.scrollTo({ top: 0 });
    try { this.setState({ ai: await E.getJSON(`${API}/api/assistants`) }); } catch (e) { this.setState({ aiErr: e.message }); }
  }
  async aiCreate() {
    const d = this.state.aiDlg; if (!d || !d.name.trim() || this.state.aiBusy) return;
    this.setState({ aiBusy: true, aiErr: '' });
    try {
      const k = await E.postJSON(`${API}/api/assistants/keys`, { name: d.name.trim() });
      this.setState(s => ({ aiDlg: { ...d, name: k.name, key: k.key, stage: 'key', tab: /copilot/i.test(k.name) ? 'copilot' : 'claude' }, aiNew: k.id,
        ai: { ...(s.ai || { enabled: true }), keys: [{ id: k.id, name: k.name, tail: k.tail, created: k.created, last_used: null }, ...((s.ai && s.ai.keys) || [])] } }));
    } catch (e) { this.setState({ aiErr: e.message }); }
    this.setState({ aiBusy: false });
  }
  // Removing a key (mock "FileMill App Moments" §3) takes effect when its note goes, so Undo can keep it.
  aiRevoke(k) {
    this.setState({ aiGone: k.id });
    this.note('Key removed', () => this.setState({ aiGone: null }));
    this.undoGone = () => this.aiRemove(`/api/assistants/keys/${k.id}/remove`).then(() => this.setState(s => s.aiGone === k.id ? { aiGone: null } : null));
  }
  closeKeyDialog() { this.aiFocused = false; this.setState({ aiDlg: null, aiCopied: null, aiErr: '' }); }
  async aiRemove(url, admin = false) {
    try {
      await E.postJSON(API + url);
      if (admin) { this.setState({ aiAll: (await E.getJSON(`${API}/api/admin/assistants`)).keys, aiAllConfirm: false }); this.note('Key removed'); }
      else this.setState({ ai: await E.getJSON(`${API}/api/assistants`), aiConfirm: null });
    } catch (e) { this.setState(admin ? { stMsg: e.message } : { aiErr: e.message }); }
  }
  // Admin (FM-125, mock "FileMill Admin"): settings sections share one form and one save bar.
  async openAdmin(sec = 'overview') {
    this.setState({ view: 'admin', menu: false });
    window.scrollTo({ top: 0 });
    await this.loadAdmin(sec);
  }
  async loadAdmin(sec, o = {}) {
    const req = ++this.adReq, st = { ...this.state, ...o };
    this.setState({ adSec: sec, adErr: '', ...o });
    if (st.view === 'admin' && sec !== this.state.adSec) { const h = document.getElementById('adm-h'); if (h) h.focus({ preventScroll: true }); }
    const get = url => E.getJSON(API + url);
    try {
      const jobs = [];
      // Fresh settings, unless someone is part-way through changing them (a reply must never overwrite their edits).
      if (!st.admSet || !this.adminDirty()) jobs.push(get('/api/admin/settings').then(d => { if (!this.adminDirty()) this.settingsLoaded(d, this.state.stMsg); else this.setState({ admSet: { ...d, values: this.state.admSet.values } }); }));
      if (['overview', 'tools', 'usage'].includes(sec) && st.hasHistory) jobs.push(get(`/api/admin/usage?days=${sec === 'usage' ? st.adDays : 30}`).then(d => req === this.adReq && this.setState({ admUse: d })));
      if (sec === 'audit') jobs.push(get('/api/admin/audit').then(d => req === this.adReq && this.setState({ admAudit: d.rows })), get('/api/admin/reports').then(d => req === this.adReq && this.setState({ admReports: d.reports })));
      if (sec === 'polls') jobs.push(get('/api/admin/polls').then(d => req === this.adReq && this.setState({ admPolls: d, admPollDel: null })));
      if (sec === 'brand') jobs.push(get('/api/admin/branding').then(d => { if (req === this.adReq) { this.setState({ adTab: 'branding' }); this.brandLoaded(d); } }));
      if (sec === 'pw') jobs.push(PW.loadWords(API ? `${API}/` : '').then(() => this.forceUpdate()));
      if (sec === 'ai' && st.auth !== 'off') jobs.push(get('/api/admin/assistants').then(d => req === this.adReq && this.setState({ aiAll: d.keys, aiAllConfirm: false })));
      await Promise.all(jobs);
    } catch (e) { if (req === this.adReq) this.setState({ adErr: e.message }); }
  }
  async adminPollDelete(id) {
    try { await E.postJSON(`${API}/api/admin/polls/${id}/delete`, {}); this.note('Deleted the poll and its answers.'); this.loadAdmin('polls'); }
    catch (e) { this.setState({ adErr: e.message, admPollDel: null }); }
  }
  adminDirty() { const s = this.state; return !!(s.admSet && s.stEdit) && Object.keys(s.stEdit).filter(k => !sameSetting(s.stEdit[k], s.admSet.values[k])).length; }
  settingsLoaded(d, msg = '') { this.setState({ admSet: d, stEdit: { ...d.values }, stMsg: msg, aiOn: !!d.values.assistants && this.state.auth !== 'off' }); }
  async saveSettings(reset = false) {
    this.setState({ stBusy: true, stMsg: '' });
    const before = this.state.admSet && this.state.admSet.values;
    try {
      const d = reset ? await E.postJSON(`${API}/api/admin/settings/reset`) : await E.postJSON(`${API}/api/admin/settings`, this.state.stEdit);
      this.settingsLoaded(d, reset ? 'Back to the defaults IT set.' : 'Saved. The changes apply for everyone now.');
      if (this.state.view === 'admin' && ['usage', 'overview', 'tools'].includes(this.state.adSec)) this.loadAdmin(this.state.adSec);
      // Undo puts back what was saved before (mock "FileMill App Moments" §7).
      if (before && !reset) this.note('Settings saved', () => { this.setState({ stEdit: { ...before } }); this.saveSettings(); });
      const h = await E.detectServer(API);   // pick up what changed for this page too
      if (h.mode === 'server') { this.setState({ off: h.disabled, retention: h.retention, limits: h.limits, editor: h.editor, notice: h.notice || null }); if (!h.retention.recent) { await Recent.clear(); this.loadRecent(); } }
    } catch (e) { this.setState({ stMsg: e.message }); }
    finally { this.setState({ stBusy: false }); }
  }
  checkColor(color) {
    clearTimeout(this.brTimer);
    if (!/^#[0-9a-f]{6}$/i.test(color)) return this.setState({ brCheck: null });
    this.brTimer = setTimeout(async () => {
      try { const c = await E.getJSON(`${API}/api/admin/branding/check?color=${encodeURIComponent(color)}`); if (this.state.brEdit && this.state.brEdit.color === color) this.setState({ brCheck: c }); } catch (e) {}
    }, 200);
  }
  async brandAction(url, body, msg, keepEdits = false) {
    this.setState({ brBusy: true, brMsg: '' });
    try {
      let d;
      if (body instanceof FormData) {
        let r; try { r = await fetch(API + url, { method: 'POST', body }); } catch (e) { throw new Error("Couldn't reach the FileMill server."); }
        d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.detail || `The server couldn't do this (error ${r.status}).`);
      } else d = await E.postJSON(API + url, body);
      this.brandLoaded(d, msg, keepEdits);
    } catch (e) { this.setState({ brMsg: e.message }); }
    finally { this.setState({ brBusy: false }); }
  }
  // Copy a picture result to the clipboard (FM-105), to paste straight into email, Teams or Word. Browsers only take
  // PNG on the clipboard, so other formats are copied as PNG.
  async copyResult(f) {
    try {
      let blob = await (await fetch(f.outUrl)).blob();
      if (blob.type !== 'image/png') {
        const bmp = await createImageBitmap(blob), c = document.createElement('canvas');
        c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0); bmp.close();
        blob = await new Promise(r => c.toBlob(r, 'image/png'));
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      this.setState({ copied: f.id });
    } catch (e) { this.setState({ copied: `x${f.id}` }); }
    clearTimeout(this.copiedT); this.copiedT = setTimeout(() => this.setState({ copied: null }), 1800);
  }
  // Fair use (FM-115): while the page waits out a "too many at once" answer, the busy line says so.
  onWaiting = e => { clearTimeout(this.waitT); this.setState({ waiting: e.detail.seconds }); this.waitT = setTimeout(() => this.setState({ waiting: 0 }), e.detail.seconds * 1000 + 200); };
  // The user menu closes on a click anywhere else, and on Escape wherever focus is.
  onOutside = e => { if (this.state.menu && !(e.target.closest && e.target.closest('.who-wrap'))) this.setState({ menu: false }); };
  onKey = e => {
    const st = this.state, mod = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey, k = (e.key || '').toLowerCase(), typing = typingIn(e.target);
    if (e.key === 'Escape' && st.menu) { this.setState({ menu: false }); if (this.whoBtn) this.whoBtn.focus(); }
    if (e.key === 'Escape' && st.help) this.setState({ help: null });
    if (mod && k === 'k') { e.preventDefault(); this.openSearch(); }
    if (st.searchOpen || st.help) return;
    if (mod && k === 'z' && !typing && this.undoFn) { e.preventDefault(); this.undoNote(); }
    else if (k === 'r' && !mod && !e.altKey && !typing && st.active === 'create' && st.crTool === 'password' && !st.view) { e.preventDefault(); this.pwMake(); }
    else if (mod && k === 'o' && !st.busy && !st.view) { e.preventDefault(); this.goArea(st.active === 'create' || st.active === 'check' ? 'convert' : st.active, false); this.setState({ step: 1 }); setTimeout(() => this.input && this.input.click(), 0); }
    else if (mod && k === 's' && this.saveAllNow) { e.preventDefault(); this.saveAllNow(); }
    else if (e.key === '?' && !typing && !mod) { e.preventDefault(); this.setState({ help: 'keys', menu: false }); }
    else if (e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[1-9]$/.test(e.code) && AREAS[+e.code.slice(5) - 1]) { e.preventDefault(); this.goArea(AREAS[+e.code.slice(5) - 1][0]); }
    else if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyT') { e.preventDefault(); this.toggleTheme(); }
    else if (this.wsKeys && !typing && !mod && !e.altKey && ['+', '=', '-', '_', '0', '1'].includes(e.key)) {
      e.preventDefault(); ({ '+': this.wsKeys.in, '=': this.wsKeys.in, '-': this.wsKeys.out, '_': this.wsKeys.out, '0': this.wsKeys.fit, 1: this.wsKeys.actual })[e.key]();
    }
  };
  // Pop-up notes (mock "FileMill App Moments" §7): bottom centre, one at a time, 4 s (6 s with Undo), paused while the
  // pointer is over it. Read out once from one polite status region; Undo is also Ctrl+Z.
  note(text, undo = null) {
    const was = this.undoGone; this.undoGone = null; if (was) was();   // a new note settles the last one's held-back action
    this.clearNote(); this.undoFn = undo;
    const n = { text, undo: !!undo, id: ++this.noteN };
    this.setState({ note: n, noteVis: false, srNote: '' });
    requestAnimationFrame(() => requestAnimationFrame(() => this.state.note === n && this.setState({ noteVis: true, srNote: text + (undo ? '. Press Ctrl Z to undo.' : '') })));
    this.resumeNote();
  }
  noteN = 0; noteTimers = [];
  clearNote() { this.noteTimers.forEach(clearTimeout); this.noteTimers = []; }
  pauseNote() { this.clearNote(); }
  resumeNote() { const n = this.state.note; this.clearNote(); this.noteTimers.push(setTimeout(() => this.hideNote(), ((n ? n.undo : !!this.undoFn) ? 6000 : 4000))); }
  hideNote() {
    this.clearNote(); const done = this.undoGone; this.undoFn = null; this.undoGone = null;
    this.setState({ noteVis: false }); this.noteTimers.push(setTimeout(() => this.setState({ note: null }), 140));
    if (done) done();   // an action held back for Undo (e.g. removing a key) happens now
  }
  undoNote() { const u = this.undoFn; this.undoFn = null; this.undoGone = null; if (u) { u(); this.note('Undone'); } }
  // Header areas: Convert is the three-step card, Edit the tool grid.
  // The areas are pages of their own: Convert (mock "FileMill Convert") and Edit (the three-step card, until the Edit
  // mock is built). The address keeps the area, so a reload or a link lands in the same place.
  goArea(id, scroll = true) {
    if (this.state.busy && id !== this.state.active) return;
    const was = this.state.active;
    this.setState({ view: null, menu: false, active: id, edAll: false, ...(id !== was ? { act: id === 'convert' ? 'convert' : 'edit', tool: null, ws: null, step: 1 } : {}) });
    if (!((id === 'create' || id === 'check') && location.hash.startsWith(`#${id}`))) { try { history.replaceState(null, '', id === 'edit' || id === 'create' || id === 'check' ? `#${id}` : location.pathname + location.search); } catch (e) {} }
    if (scroll) toTop();
  }
  toggleTheme() {
    const t = (this.state.theme || (prefersDark() ? 'dark' : 'light')) === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('filemill-theme', t); } catch (e) {}
    M.swap(() => new Promise(r => this.setState({ theme: t }, r)), 'theme');
  }
  // What each sample opens, given what this server has: the letter goes to Copy text when there's text recognition.
  samples() {
    const s = this.state, off = id => s.off.tools.includes(id);
    if (s.mode !== 'server') return [];
    return SAMPLES.map(x => ({ ...x, go: x.id === 'photo' ? (s.off.formats.includes('jpg') ? null : { act: 'convert', fmt: 'jpg', combine: false, tool: null, label: 'Try HEIC → JPG' })
      : x.id === 'letter' ? (s.engines.ocr && !off('text') ? { act: 'edit', tool: 'text', label: 'Try Copy text' } : !off('pdfcompress') ? { act: 'edit', tool: 'pdfcompress', label: 'Try Compress PDF' } : null)
      : !off('sign') ? { act: 'edit', tool: 'sign', label: 'Try Sign a PDF' } : null })).filter(x => x.go);
  }
  async trySample(x) {
    this.setState({ help: null }); this.dismissWelcome();
    try {
      const r = await fetch(`samples/${encodeURIComponent(x.f)}`);
      if (!r.ok) throw new Error();
      const file = new File([await r.blob()], x.f, { type: x.type, lastModified: Date.now() });
      this.startOver();
      const { label, ...go } = x.go;
      this.goArea(go.act === 'edit' ? 'edit' : 'convert');
      this.setState({ ...go, view: null });
      await this.addFiles([file]);
      this.setState({ step: 2 });
    } catch (e) { this.note('Couldn’t load the sample. Try again.'); }
  }
  dismissWelcome() { try { localStorage.setItem('filemill-welcomed', '1'); } catch (e) {} this.setState({ welcome: false }); }
  async retryServer() {
    this.setState({ retrying: true });
    const s = await E.detectServer(API);
    if (s.mode !== 'server') { this.setState({ retrying: false, lostIn: 20 }); return this.state.modeReason === 'update' ? null : this.note("Still can’t reach FileMill"); }
    // Back after losing it: carry on where you were. A page that never had the server starts again with it.
    if (this.state.modeReason === 'lost' || this.state.modeReason === 'update' || this.state.lost) { const was = this.state.modeReason; this.setState({ mode: 'server', modeReason: null, lost: false, retrying: false, notice: s.notice || null, update: s.update || null }); this.note(was === 'update' ? 'FileMill is back' : 'Connected to FileMill again'); }
    else location.reload();
  }
  // Server unreachable (mock "FileMill App Moments" §5): checked every 30 s; when it goes, a card says what's safe and
  // tries again by itself every 20 s. The admin's notice is picked up on the same check.
  watchServer() {
    clearInterval(this.watchT);
    this.watchT = setInterval(async () => {
      const st = this.state;
      if (st.lost) { if (st.lostIn > 1) this.setState({ lostIn: st.lostIn - 1 }); else { this.setState({ lostIn: 20 }); this.retryServer(); } return; }
      if (document.hidden || st.mode !== 'server' || ++this.watchN % 30) return;
      const s = await E.detectServer(API);
      if (s.mode === 'server') { if (s.notice !== undefined && (s.notice || null) !== st.notice) this.setState({ notice: s.notice || null }); if (JSON.stringify(s.update || null) !== JSON.stringify(st.update || null)) this.setState({ update: s.update || null }); }
      else if (this.state.mode === 'server') this.goneAway();
    }, 1000);
  }
  watchN = 0;
  // The server went away. Inside an admin's planned update window (mock "FileMill App Moments v2"), it's an update, not an
  // outage: browser tools carry on and server tools say they're back after it; the page checks every 20 s.
  inUpdate() { const u = this.state.update; if (!u) return false; const t = Date.now(); return t >= new Date(u.from).getTime() - 15 * 60000 && t <= new Date(u.until).getTime() + 60 * 60000; }
  goneAway() { if (this.inUpdate()) this.setState({ lost: true, lostIn: 20, mode: 'browser', modeReason: 'update' }); else this.setState({ lost: true, lostIn: 20 }); }
  stayInBrowser() { this.setState({ lost: false, mode: 'browser', modeReason: 'lost' }); }
  hideNotice() { try { localStorage.setItem('filemill-notice-hidden', this.state.notice); } catch (e) {} this.setState({ noticeHidden: this.state.notice }); }
  // Ctrl+K search (FM-100): everything you can jump to, built from the same TOOLS and FMTS lists as the page.
  searchItems() {
    const s = this.state, server = s.mode === 'server', admin = !!(s.user && s.user.admin), signedOut = s.auth !== 'off' && !s.user;
    const items = [
      ...T.TOOLS.filter(t => !s.off.tools.includes(t.id) && (!t.engine || s.engines[t.engine])).map(t => ({ key: t.id, kind: 'tool', icon: t.icon, label: t.label, sub: t.sub, off: (!!t.pdf || !!t.server) && !server })),
      ...['png', 'jpg', 'webp', 'pdf', 'tiff', 'gif', 'bmp', 'ico'].filter(id => !s.off.formats.includes(id)).map(id => { const f = E.FMTS.find(x => x.id === id);
        return { key: id, kind: 'fmt', icon: P.file, label: `Convert to ${f.label}`, sub: f.hint, off: !server && !E.BROWSER_OK.includes(id) }; }),
      ...(s.off.tools.includes('combine') || s.off.formats.includes('pdf') ? [] : [{ key: 'combine', kind: 'combine', icon: P.file, label: 'Images → one PDF', sub: 'Photos and PDFs as one document', off: !server }]),
      { key: 'add', kind: 'add', icon: P.upload, label: 'Add files', sub: 'Choose files from this computer' },
      ...(s.off.tools.includes('scam') ? [] : [{ key: 'scam', kind: 'check', icon: P.help, label: 'Is this message a scam?', sub: 'Check a text, WhatsApp or Teams message', kw: ['scam', 'phishing', 'fraud', 'suspicious', 'text message', 'whatsapp', 'teams', 'fake', 'is this real'] }]),
      ...(s.off.tools.includes('open') || !server ? [] : [{ key: 'open', kind: 'check', icon: P.file, label: 'Why won’t this file open?', sub: 'Find out what’s wrong with a file, and fix it', kw: ['won’t open', 'wont open', 'cannot open', 'can’t open', 'broken', 'damaged', 'corrupt', 'corrupted', 'repair', 'fix a file'] }]),
      ...(s.off.tools.includes('inspect') || !server ? [] : [{ key: 'inspect', kind: 'check', icon: P.file, label: 'Check a document before sending', sub: 'Comments, tracked changes, hidden sheets and personal details', kw: ['document inspector', 'before sending', 'tracked changes', 'comments', 'hidden sheet', 'metadata', 'author', 'personal details', 'gps', 'clean copy', 'remove comments'] }]),
      ...(s.off.tools.includes('email') || !server ? [] : [{ key: 'email', kind: 'check', icon: P.help, label: 'Is this email real?', sub: 'Check who really sent an email', kw: ['phishing', 'email', 'fake email', 'sender', 'spoof', 'headers', 'is this real', 'outlook'] }]),
      ...(s.off.tools.includes('link') ? [] : [{ key: 'link', kind: 'check', icon: P.help, label: 'Check a link or file', sub: 'Before you click it or open it', kw: ['link', 'url', 'suspicious', 'attachment', 'virus', 'malware', 'is it safe', 'safe to open', 'safe to click', 'macro', 'download'] }]),
      ...(s.off.tools.includes('qr') ? [] : [{ key: 'qr', kind: 'check', icon: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3', label: 'Check a QR code', sub: 'See where a QR code really goes', kw: ['qr', 'qr code', 'quishing', 'scan', 'poster', 'parking'] }]),
      ...(s.off.tools.includes('qrcode') ? [] : [{ key: 'qrcode', kind: 'create', icon: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3', label: 'Create a QR code', sub: 'For a link, guest Wi-Fi or a contact card', kw: ['qr', 'qr code', 'make a qr', 'wifi', 'wi-fi', 'guest wifi', 'poster', 'vcard', 'contact card'] }]),
      ...CR_TOOLS.filter(t => !s.off.tools.includes(t.id) && (!t.server || server) && (!t.engine || s.engines[t.engine])).map(t => ({ key: t.id, kind: 'create', icon: t.icon, label: t.t, sub: t.job, kw: { notice: ['notice', 'sign', 'out of order', 'wet floor', 'poster', 'meeting in progress'], sheet: ['sign in sheet', 'sign-in', 'attendance', 'register', 'sign up', 'booking slots', 'visitors'], cert: ['certificate', 'award', 'course', 'training certificate'], receipts: ['receipt', 'receipts', 'expenses', 'expense claim', 'expense report', 'mileage'], card: ['business card', 'contact', 'vcard', 'vcf', 'scan a card', 'outlook contact'], cards: ['name card', 'badge', 'lanyard', 'desk card', 'place card', 'name tag'], labels: ['label', 'barcode', 'asset tag', 'avery', 'stock', 'inventory'], chart: ['chart', 'graph', 'bar chart', 'pie', 'donut', 'excel chart', 'slide'], timeline: ['timeline', 'roadmap', 'gantt', 'milestones', 'phases', 'project plan'], background: ['teams background', 'zoom background', 'virtual background', 'profile photo', 'profile picture', 'avatar'], ooo: ['out of office', 'away', 'holiday', 'automatic reply', 'auto reply', 'vacation'], invite: ['invite', 'calendar', 'ics', 'meeting', 'event', 'time zone', 'town hall'], fixtext: ['fix text', 'line breaks', 'copied text', 'pdf text', 'word count', 'character count', 'curly quotes'] }[t.id] })),
      ...(s.off.tools.includes('password') ? [] : [{ key: 'password', kind: 'create', icon: P.key, label: 'Create a password', sub: 'A strong passphrase or password, made on this computer', kw: ['password', 'passphrase', 'new password', 'generate', 'random', 'login'] }]),
      ...(s.aiOn && s.user ? [{ key: 'assistants', kind: 'assistants', icon: P.external, label: 'AI assistants', sub: 'Connect Claude or Copilot with an access key' }] : []),
      ...(s.hasHistory && s.user ? [{ key: 'jobs', kind: 'jobs', icon: P.clock, label: 'Your recent jobs', sub: 'What you converted and edited' }] : []),
      ...(admin ? ADM_FIND.map(([label, sec, kw, at]) => ({ key: `adm-${label}`, kind: 'adminset', icon: P.external, label, sub: `Admin · ${(ADM.find(a => a[0] === sec) || [, ''])[1]}`, kw: kw.split(' '), sec, at })) : []),
      ...(admin ? [{ key: 'usage', kind: 'usage', icon: P.clock, label: 'Usage and savings', sub: 'Admin' }, { key: 'branding', kind: 'branding', icon: P.external, label: 'Branding', sub: 'Admin: name, colour and logo' },
        { key: 'settings', kind: 'settings', icon: P.external, label: 'Tools and settings', sub: 'Admin: tools on or off, limits, what’s kept' }] : []),
      { key: 'theme', kind: 'theme', icon: P.moon, label: 'Switch light or dark theme', sub: '' },
      { key: 'about', kind: 'about', icon: P.external, label: 'About FileMill', sub: 'What it is, for IT' },
    ];
    // Until someone signs in, only what works without signing in.
    return signedOut ? items.filter(i => ['theme', 'about'].includes(i.kind)) : items;
  }
  // Ctrl+K groups: tools with a typed setting filled in first, then everything that matches, your recent jobs and help.
  searchGroups(q) {
    const s = this.state, items = this.searchItems(), on = id => items.find(i => i.kind === 'tool' && i.key === id), it = Q.intent(q), tools = [];
    if (it.size) {
      if (on('compress')) tools.push({ ...on('compress'), key: 'compress-to', chip: `${it.size.label} each`, set: { bySize: true, targetKb: it.size.kb } });
      if (on('pdfcompress')) tools.push({ ...on('pdfcompress'), key: 'pdfcompress-to', chip: it.size.label, set: { bySize: true, targetKb: it.size.kb } });
    }
    if (it.pages && on('split')) tools.push({ ...on('split'), key: 'split-to', label: 'Pull out pages', chip: `Keep ${it.pages.label}`, set: { split: { mode: 'extract', ranges: it.pages.ranges } } });
    const words = q.replace(/(?:under|below|less than|smaller than|max(?:imum)?|<)\s*\d+(?:[.,]\d+)?\s*(?:mb|kb)\b|pages?\s*\d+(?:\s*(?:to|-|–|through|and)\s*\d+)?/gi, ' ');
    const rest = tools.length && !words.trim() ? [] : Q.search(items, words.trim() ? words : q, tools.length ? 4 : 8).filter(i => !tools.some(t => t.key.startsWith(i.key + '-')));
    const jobs = (s.searchJobs || []).filter(j => !q.trim() || Q.score(j, words.trim() ? words : q) > 0).slice(0, q.trim() ? 2 : 2);
    const hq = `${words} ${it.size ? 'size' : ''} ${it.pages ? 'page' : ''}`.trim();   // the setting itself points at its answer
    const help = q.trim() ? HELP.map((h, i) => ({ key: `help${i}`, kind: 'help', icon: P.help, label: h.t, sub: h.sub, kw: h.kw })).filter(h => hq.split(/\s+/).some(w => Q.score(h, w) > 0)).slice(0, 2) : [];
    const main = [...tools, ...rest];
    return [{ h: 'Tools', items: main.filter(i => ['tool', 'fmt', 'combine'].includes(i.kind)) }, { h: 'Your recent jobs', items: jobs },
      { h: 'Help', items: help }, { h: 'Go to', items: main.filter(i => !['tool', 'fmt', 'combine'].includes(i.kind)) }].filter(g => g.items.length);
  }
  async loadSearchJobs() {
    const s = this.state;
    if (!s.user || !s.hasHistory || (this.jobsAt && Date.now() - this.jobsAt < 30000)) return;
    this.jobsAt = Date.now();
    try {
      const d = await E.getJSON(`${API}/api/me/jobs`);
      const name = r => r.action === 'convert' ? `Convert to ${(r.target || '').toUpperCase()}` : r.action === 'tool' ? ((T.TOOLS.find(t => t.id === r.target) || {}).label || r.target) : r.action === 'combine' ? 'Images → one PDF' : null;
      const seen = new Set();
      this.setState({ searchJobs: (d.jobs || []).filter(r => r.result === 'ok' && name(r) && !seen.has(name(r)) && seen.add(name(r))).slice(0, 6).map((r, i) => {
        const d2 = new Date(r.ts), when = d2.toDateString() === new Date().toDateString() ? `Today, ${d2.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : d2.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
        return { key: `job${i}`, kind: 'job', icon: P.clock, label: name(r), sub: `You did this ${when} · do it again`, kw: [r.target || ''], job: r };
      }) });
    } catch (e) {}
  }
  openSearch() {
    if (this.state.searchOpen) return;
    this.searchFrom = document.activeElement;
    this.loadSearchJobs();
    this.setState({ searchOpen: true, searchQ: '', searchAt: 0, menu: false }, () => {
      const box = document.querySelector('.search-field input'); if (box) box.focus();
    });
  }
  closeSearch() { this.setState({ searchOpen: false }); if (this.searchFrom && this.searchFrom.focus) this.searchFrom.focus(); }
  runSearch(item) {
    if (!item || item.off || item.kind === 'help') return;   // help answers are read where they are
    const n = this.state.files.filter(f => f.status !== 'rejected').length, go = n ? 2 : 1;
    this.setState({ searchOpen: false });
    if (item.kind === 'job') { const r = item.job; item = r.action === 'tool' ? { kind: 'tool', key: r.target } : r.action === 'combine' ? { kind: 'combine' } : { kind: 'fmt', key: r.target }; }
    const area = ['tool', 'fmt', 'combine'].includes(item.kind) ? (item.kind === 'tool' ? 'edit' : 'convert') : null;
    if (area) { this.goArea(area, false); if (area === 'convert') this.setState({ step: 1 }); }
    if (item.kind === 'tool') { this.setState({ act: 'edit', tool: item.key.replace(/-to$/, ''), step: go, view: null, ...(item.set || {}) }); if (item.chip) this.note(`${item.label} · ${item.chip}`); }
    else if (item.kind === 'fmt') this.setState({ act: 'convert', fmt: item.key, combine: false, step: go, view: null });
    else if (item.kind === 'combine') this.setState({ act: 'convert', fmt: 'pdf', combine: true, step: go, view: null });
    else if (item.kind === 'add') { this.setState({ step: 1, view: null }); setTimeout(() => this.input && this.input.click(), 0); }
    else if (item.kind === 'create') return this.openCreate(item.key === 'qrcode' ? 'qr' : item.key);
    else if (item.kind === 'check') return this.openCheck(item.key);
    else if (item.kind === 'jobs') return this.openActivity('mine');
    else if (item.kind === 'assistants') return this.openAssistants();
    else if (item.kind === 'adminset') return this.findSetting(item.sec, item.at);
    else if (item.kind === 'usage') return this.openAdmin('usage');
    else if (item.kind === 'branding') return this.openAdmin('brand');
    else if (item.kind === 'settings') return this.openAdmin('tools');
    else if (item.kind === 'about') { location.href = 'about/'; return; }
    else if (item.kind === 'theme') { const t = (this.state.theme || (prefersDark() ? 'dark' : 'light')) === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('filemill-theme', t); } catch (e) {} this.setState({ theme: t }); }
    toTop();
  }
  // Find a setting (mock "FileMill Admin v2"): open its section, then show the setting itself, briefly marked.
  async findSetting(sec, at) {
    await this.openAdmin(sec);
    if (!at) return;
    for (let i = 0; i < 30; i++) {
      const el = document.getElementById(at);
      if (el) {
        const row = el.closest('.adm-row, .ctl, .adm-panel') || el;
        row.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
        row.classList.add('is-found'); setTimeout(() => row.classList.remove('is-found'), 2400);
        const f = el.matches('input, textarea, select, button') ? el : el.querySelector('input, textarea, select, button');
        if (f) f.focus({ preventScroll: true });
        return;
      }
      await new Promise(r => setTimeout(r, 100));
    }
  }
  onScheme = () => { if (!this.state.theme) this.forceUpdate(); };
  // Ctrl+V / Cmd+V adds copied files and screenshots (FM-076). Typing fields keep their normal paste.
  onPaste = e => {
    const t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    const files = [...((e.clipboardData && e.clipboardData.files) || [])];
    if (typing || !files.length || this.state.busy) return;
    e.preventDefault();
    if (this.state.active === 'check' && this.state.ckTool === 'qr') return this.runQr(files[0]);
    if (this.state.active === 'create' && this.state.crTool === 'card') return this.cardAdd(files);
    if (this.state.active === 'create' && this.state.crTool === 'receipts') return this.rcAdd(files);
    const d = new Date(), pad = n => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    // Screenshots arrive as "image.png"; give them a name people can find later.
    this.addFiles(files.map((f, i) => /^image\.\w+$/i.test(f.name) ? new File([f], `Pasted image ${stamp}${files.length > 1 ? ` (${i + 1})` : ''}.${f.name.split('.').pop()}`, { type: f.type, lastModified: f.lastModified }) : f));
  };

  async componentDidMount() {
    window.addEventListener('dragenter', this.onEnter); window.addEventListener('dragover', this.onOver);
    window.addEventListener('dragleave', this.onLeave); window.addEventListener('drop', this.onDrop);
    window.addEventListener('dragstart', this.onDragStart); window.addEventListener('dragend', this.onDragEnd);
    window.addEventListener('paste', this.onPaste);
    window.addEventListener('filemill-signed-out', this.onSignedOut);
    window.addEventListener('filemill-waiting', this.onWaiting);
    window.addEventListener('hashchange', this.onHash);
    document.addEventListener('pointerdown', this.onOutside);
    document.addEventListener('keydown', this.onKey);
    this.mq = window.matchMedia && matchMedia('(prefers-color-scheme: dark)');
    if (this.mq) this.mq.addEventListener('change', this.onScheme);
    try { const t = localStorage.getItem('filemill-theme'); if (t === 'light' || t === 'dark') this.setState({ theme: t }); } catch (e) {}
    try { if (!localStorage.getItem('filemill-welcomed')) this.setState({ welcome: true }); } catch (e) {}
    await this.detecting;
  }
  componentWillUnmount() {
    window.removeEventListener('dragenter', this.onEnter); window.removeEventListener('dragover', this.onOver);
    window.removeEventListener('dragleave', this.onLeave); window.removeEventListener('drop', this.onDrop);
    window.removeEventListener('dragstart', this.onDragStart); window.removeEventListener('dragend', this.onDragEnd);
    window.removeEventListener('paste', this.onPaste);
    window.removeEventListener('filemill-signed-out', this.onSignedOut);
    window.removeEventListener('filemill-waiting', this.onWaiting);
    window.removeEventListener('hashchange', this.onHash);
    this.clearNote(); clearInterval(this.watchT);
    document.removeEventListener('pointerdown', this.onOutside);
    document.removeEventListener('keydown', this.onKey);
    if (this.mq) this.mq.removeEventListener('change', this.onScheme);
  }

  patch(id, p) { this.setState(s => ({ files: s.files.map(f => f.id === id ? { ...f, ...p } : f) })); }
  revoke(files, { thumbs = true } = {}) {
    const drop = u => u && u.startsWith('blob:') && URL.revokeObjectURL(u); // server previews are data: URLs
    for (const f of files) { if (thumbs) drop(f.thumb); drop(f.outUrl); }
  }

  // Convert: what one file becomes in a format, or why it's left out (mock "FileMill Convert").
  cvOut(f, id, many) {
    const s = this.state, server = s.mode === 'server', up = id.toUpperCase();
    if (f.status === 'rejected') return { na: true, why: '' };
    if (f.cat === 'office') {   // Word, Excel, PowerPoint (FM-058): to PDF, or through PDF to pictures (FM-066)
      if (!server) return { na: true, why: ' · needs the server' };
      if (id === 'pdf') return { t: ' → PDF' };
      if (['jpg', 'png', 'tiff'].includes(id)) return { t: ` → ${up}s, one per page` };
      return { na: true, why: ` · can’t make ${up} from a document` };
    }
    if (id === 'svg') {
      if (s.off.tools.includes('trace')) return { na: true, why: ' · switched off on this server' };
      if (T.isPdf(f)) return { na: true, why: ' · can’t make SVG from a PDF' };
      return { t: f.kind === 'photo' ? ' → SVG (best on logos)' : ' → SVG (traced)' };
    }
    if (T.isPdf(f)) {
      if (id === 'pdf') return many && s.combine ? { t: ' → goes into the PDF' } : { na: true, soft: true, why: ' · already a PDF' };
      if (!['jpg', 'png', 'tiff'].includes(id)) return { na: true, why: ` · can’t make ${up} from a PDF` };
      if (!server) return { na: true, why: ' · needs the server' };
      return { t: f.pages > 1 ? ` → ${f.pages} ${up}s, one per page` : ` → ${up}` };
    }
    if (!server && !E.BROWSER_OK.includes(id)) return { na: true, why: ' · needs the server' };
    if (id === 'pdf') return { t: many && s.combine ? ' → goes into the PDF' : ' → PDF' };
    return { t: ` → ${up}` };
  }
  cvBest(files) {
    const ok = files.filter(f => f.status !== 'rejected');
    if (!ok.length) return 'jpg';
    if (ok.every(f => f.cat === 'office')) return 'pdf';
    if (ok.some(f => f.alpha)) return 'png';
    if (ok.every(T.isPdf)) return 'jpg';
    return ok.every(f => T.isPdf(f) || f.kind === 'photo' || /^hei[cf]$/i.test(f.ext || '')) ? 'jpg' : 'png';
  }
  cancelRun() { this.gen++; this.setState(s => ({ busy: false, step: 1, merged: null, files: s.files.map(f => ({ ...f, job: null, outUrl: null })) })); }
  // "Do something else with these": the results become the files for the next job.
  async handOff(go) {
    const done = this.state.files.filter(f => f.job === 'done' && f.outUrl), merged = this.state.merged;
    const src = merged && merged.outUrl ? [merged] : done;
    const files = await Promise.all(src.map(async f => new File([await (await fetch(f.outUrl)).blob()], f.outName, { lastModified: Date.now() })));
    this.startOver();
    const { active, ...rest } = go;
    this.goArea(active);
    this.setState({ ...rest, view: null, step: 1 });
    await this.addFiles(files);
    if (go.act === 'edit') this.setState({ step: 2 });
  }
  // Common jobs: set the format, then ask for files.
  cvJob(j) { this.setState({ act: 'convert', fmt: j.fmt, combine: !!j.combine }); setTimeout(() => this.input && this.input.click(), 0); }
  // The address names the area (#edit, #create, #create-password), so links and Back land in the right place.
  onHash = () => {
    const h = location.hash, area = h === '#edit' ? 'edit' : h.startsWith('#create') ? 'create' : h.startsWith('#check') ? 'check' : 'convert';
    if (area !== this.state.active && !this.state.busy) this.goArea(area);
    if (area === 'check') { const tool = /^#check-(scam|open|inspect|email|link|qr|pwcheck)$/.test(h) ? h.slice(7) : null; if (tool !== this.state.ckTool) { this.setState({ ckTool: tool, ckV: null, ckFile: null, ckText: '', ckSample: false, pcText: '', pcV: null, pcShow: false }); if (tool === 'pwcheck') this.pcLoad(); } }
    if (area === 'create') { const tool = crFromHash(h); if (tool !== this.state.crTool) { this.setState({ crTool: tool, pdfPrev: null }, () => { if (tool === 'background') this.bgDraw(); if (CR_PDF.includes(tool)) this.pdfPreview(tool); }); if (tool === 'password') this.pwMake(); } }
  };
  // Check (mock "FileMill Check and Fix").
  openCheck(tool = null) {
    this.goArea('check');
    this.setState({ pcText: '', pcV: null, pcShow: false });
    if (tool === 'pwcheck') this.pcLoad();
    this.setState({ ckTool: tool, ckV: null, ckWhy: false, ckReported: false, ckFile: null, ckText: '', ckSample: false });
    try { history.replaceState(null, '', tool ? `#check-${tool}` : '#check'); } catch (e) {}
    toTop();
  }
  // Is this password safe to use? (FM-143 F): judged in the browser, 250 ms after the last key. Nothing leaves the page.
  async pcLoad() { if (PC.ready()) return this.forceUpdate(); try { await PC.load(API ? `${API}/` : ''); this.pcRun(); } catch (e) { this.setState({ pcErr: e.message }); } }
  pcType(v) { this.setState({ pcText: v }); clearTimeout(this.pcT); this.pcT = setTimeout(() => this.pcRun(), 250); }
  pcRun() { this.setState({ pcV: PC.ready() && this.state.pcText ? PC.judge(this.state.pcText) : null, pcWhy: false }); }
  ckTry() {
    this.setState({ ckText: CK_SAMPLES[this.state.ckTool] || '', ckSample: true, ckV: null });
    setTimeout(() => { const b = document.getElementById('ck-go'); if (b) b.focus(); }, 0);
  }
  runScam() {
    const v = CK.scamCheck(this.state.ckText);
    this.setState({ ckV: v ? { ...v, check: 'scam' } : { tone: 'careful', label: 'Paste a bit more', reason: 'There isn’t enough here to check. Paste the whole message.', ev: [], next: '', check: 'scam' }, ckWhy: false, ckReported: false });
  }
  // Why won't this file open? (IK-135): the server reads it in a worker, after the virus scan.
  async runOpen(file) {
    if (!file) return;
    if (this.state.mode !== 'server') return this.setState({ ckFile: file, ckV: { tone: 'careful', label: 'Files need the server', reason: 'Checking a file needs the FileMill server. Links are checked right here.', ev: [], next: '', check: this.state.ckTool } });
    this.setState({ ckFile: file, ckBusy: true, ckV: null, ckWhy: false, ckReported: false });
    try {
      const fd = new FormData(); fd.append('file', file);
      const check = ['inspect', 'email', 'link'].includes(this.state.ckTool) ? this.state.ckTool : 'open';
      const r = await fetch(`${API}/api/check/${check}`, { method: 'POST', body: fd });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) E.signedOut();
      if (!r.ok) throw new Error(d.detail || `The server couldn't check this file (error ${r.status}).`);
      this.setState({ ckV: { ...d, check, subject: d.subject || `${file.name} · ${E.kb(file.size)}` } });
    } catch (e) { this.setState({ ckV: { tone: 'careful', label: 'Couldn’t check it', reason: e.message, ev: [], next: '', check: this.state.ckTool } }); }
    finally { this.setState({ ckBusy: false }); }
  }
  // Check a link (IK-012): read in the browser; the page is never opened.
  runLink() {
    const v = CK.linkCheck(this.state.ckText);
    this.setState({ ckFile: null, ckWhy: false, ckReported: false, ckV: v ? { ...v, check: 'link' } : { tone: 'careful', label: 'That isn’t a link', reason: 'Paste the whole address, like www.example.com/page. To copy a link, right-click it and choose Copy link.', ev: [], next: '', check: 'link' } });
  }
  // Check a QR code (IK-133): read in the browser, then say what scanning it would do.
  async runQr(file) {
    if (!file) return;
    this.setState({ ckFile: file, ckBusy: true, ckV: null, ckWhy: false, ckReported: false });
    let v;
    try {
      const text = await QR.readFile(file);
      v = text === null ? { tone: 'careful', label: 'No QR code found', reason: 'FileMill couldn’t find a QR code in this picture. Try a closer, straighter photo, or a screenshot.', ev: [], next: '' } : QR.qrVerdict(text);
    } catch (e) { v = { tone: 'careful', label: 'Couldn’t read the picture', reason: 'This browser couldn’t open that picture. Try a screenshot (PNG or JPG).', ev: [], next: '' }; }
    this.setState({ ckBusy: false, ckV: { ...v, check: 'qr' } });
  }
  crCopy(text, key) {
    const done = () => { this.setState({ crCopied: key }); clearTimeout(this.crT); this.crT = setTimeout(() => this.setState({ crCopied: null }), 2000); };
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(done, () => this.note('Couldn’t copy. Select the text and press Ctrl+C.'));
  }
  // Pictures (batch 2): save as SVG or PNG, or copy the PNG.
  async picSave(pic, name, kind) {
    try {
      const blob = kind === 'svg' ? new Blob([await PIC.svgFile(pic.svg)], { type: 'image/svg+xml' }) : await PIC.pngOf(pic.svg, pic.W, pic.H);
      const u = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = u; a.download = `${name}.${kind}`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    } catch (e) { this.note('Couldn’t make the picture. Try again, or use another browser.'); }
  }
  async picCopy(pic, key) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': PIC.pngOf(pic.svg, pic.W, pic.H) })]);
      this.setState({ crCopied: key }); clearTimeout(this.crT); this.crT = setTimeout(() => this.setState({ crCopied: null }), 2000);
    } catch (e) { this.note('This browser can’t copy pictures. Save it as a PNG instead.'); }
  }
  // Business card to a contact (IK-155): each photo is read on the server, one at a time; the person checks the fields.
  // Updates go through setState's function form: several land before Preact applies the first.
  cardSet(id, x) { this.setState(s => ({ cardList: s.cardList.map(c => (c.id === id ? { ...c, ...x } : c)) })); }
  async cardAdd(files) {
    const pics = files.filter(f => /^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp|tiff?)$/i.test(f.name)).slice(0, 25);
    if (!pics.length) return this.note('Add a photo of the card (JPG, PNG or an iPhone photo).');
    const added = pics.map(f => ({ id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: f.name, file: f, url: /heic|heif/i.test(f.type + f.name) ? '' : URL.createObjectURL(f), status: 'waiting', f: {}, unsure: [], other: [] }));
    this.setState(s => ({ cardList: [...s.cardList, ...added] }));
    for (const c of added) {
      this.cardSet(c.id, { status: 'reading' });
      try {
        const fd = new FormData(); fd.append('file', c.file);
        const r = await fetch(`${API}/api/create/card`, { method: 'POST', body: fd });
        const d = await r.json().catch(() => ({}));
        if (r.status === 401) E.signedOut();
        if (!r.ok) throw new Error(d.detail || `The server couldn't read it (error ${r.status}).`);
        this.cardSet(c.id, { status: 'done', f: d.fields, unsure: d.unsure, other: d.other, file: null });
      } catch (e) { this.cardSet(c.id, { status: 'error', err: e.message, file: null }); }
    }
  }
  cardRemove(id) { const c = this.state.cardList.find(x => x.id === id); if (c && c.url) URL.revokeObjectURL(c.url); this.setState(s => ({ cardList: s.cardList.filter(x => x.id !== id) })); }
  cardSave(kind) {
    const done = this.state.cardList.filter(c => c.status === 'done');
    const left = done.find(c => c.unsure.length);
    if (left) {
      const label = (CR.CARD_FIELDS.find(f => f[0] === left.unsure[0]) || [])[1] || 'field';
      this.note(`Check the ${label.toLowerCase()}${done.length > 1 ? ` on ${left.f.name || 'a card'}` : ''} first: it’s marked because the reader wasn’t sure.`);
      const el = document.getElementById(`cd-${left.id}-${left.unsure[0]}`); if (el) el.focus();
      return;
    }
    const cards = done.map(c => c.f), one = cards.length === 1;
    const name = one ? `${(cards[0].name || cards[0].company || 'Contact').replace(/[\\/:*?"<>|]+/g, '').slice(0, 60)}` : `Contacts (${cards.length})`;
    this.crSave(kind === 'csv' ? CR.cardsCsv(cards) : CR.vcards(cards), `${name}.${kind}`, kind === 'csv' ? 'text/csv' : 'text/vcard');
  }
  // Receipts to an expense pack (IK-153): read one at a time on the server; the photos stay here for the PDF pack.
  rcSet(id, x) { this.setState(s => ({ rcList: s.rcList.map(c => (c.id === id ? { ...c, ...x } : c)) })); }
  async rcAdd(files) {
    const pics = files.filter(f => /^image\//.test(f.type) || /\.(heic|heif|jpe?g|png|webp|tiff?)$/i.test(f.name)).slice(0, 50 - this.state.rcList.length);
    if (!pics.length) return this.note(this.state.rcList.length >= 50 ? 'A pack holds up to 50 receipts.' : 'Add photos of the receipts (JPG, PNG or iPhone photos).');
    const added = pics.map(f => ({ id: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: f.name, file: f, url: /heic|heif/i.test(f.type + f.name) ? '' : URL.createObjectURL(f), status: 'waiting', f: { shop: '', date: '', total: '' }, unsure: [] }));
    this.setState(s => ({ rcList: [...s.rcList, ...added] }));
    for (const c of added) {
      this.rcSet(c.id, { status: 'reading' });
      try {
        const fd = new FormData(); fd.append('file', c.file);
        const r = await fetch(`${API}/api/create/receipt`, { method: 'POST', body: fd });
        const d = await r.json().catch(() => ({}));
        if (r.status === 401) E.signedOut();
        if (!r.ok) throw new Error(d.detail || `The server couldn't read it (error ${r.status}).`);
        this.rcSet(c.id, { status: 'done', f: { shop: d.fields.shop, date: d.fields.date, total: d.fields.total, currency: d.fields.currency || '' }, unsure: d.unsure });
      } catch (e) { this.rcSet(c.id, { status: 'error', err: e.message, unsure: ['shop', 'date', 'total'] }); }
    }
  }
  rcRemove(id) { const c = this.state.rcList.find(x => x.id === id); if (c && c.url) URL.revokeObjectURL(c.url); this.setState(s => ({ rcList: s.rcList.filter(x => x.id !== id) })); }
  rcReady() {
    const list = this.state.rcList.filter(c => c.status === 'done' || c.status === 'error'), left = list.find(c => c.unsure.length);
    if (left) {
      this.note(`Check the ${left.unsure[0]} on receipt ${list.indexOf(left) + 1} first: it’s marked because the reader wasn’t sure.`);
      const el = document.getElementById(`rc-${left.id}-${left.unsure[0]}`); if (el) el.focus();
      return null;
    }
    return list;
  }
  rcCsv() {
    const list = this.rcReady(); if (!list) return;
    const cell = v => { let t = String(v || ''); if (/^[=+\-@]/.test(t)) t = `'${t}`; return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const rows = [['Shop', 'Date', 'Total', 'Currency'], ...list.map(c => [c.f.shop, c.f.date, c.f.total, c.f.currency || this.state.currency || '$'])];
    this.crSave(rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n', `${(this.state.rcTitle.trim() || 'Expense receipts').replace(/[\\/:*?"<>|]+/g, '')}.csv`, 'text/csv');
  }
  async rcShrink(file) {
    try {
      const bmp = await createImageBitmap(file), k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
      if (k === 1 && file.size < 1.5e6) { bmp.close(); return file; }
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
      return (await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85))) || file;
    } catch (e) { return file; } // HEIC and other formats this browser can't open go as they are; the server reads them
  }
  async rcPdf() {
    const list = this.rcReady(); if (!list) return;
    this.setState({ rcBusy: true });
    try {
      const fd = new FormData();
      // Each photo is shrunk to 2000 px first: plenty for a printed receipt, and the pack stays well under the upload limit.
      for (const c of list) fd.append('files', await this.rcShrink(c.file), c.name.replace(/\.(heic|heif|png|webp|tiff?)$/i, m => (/heic|heif/i.test(m) ? m : '.jpg')));
      fd.append('rows', JSON.stringify(list.map(c => c.f))); fd.append('title', this.state.rcTitle);
      const r = await fetch(`${API}/api/create/receipts`, { method: 'POST', body: fd });
      if (r.status === 401) E.signedOut();
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.detail || `error ${r.status}`); }
      const name = decodeURIComponent(((r.headers.get('Content-Disposition') || '').match(/filename\*=UTF-8''([^;]+)/) || [])[1] || 'Expense receipts.pdf');
      const u = URL.createObjectURL(await r.blob()), a = document.createElement('a');
      a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    } catch (e) { this.note(`Couldn’t make the pack: ${e.message}`); }
    finally { this.setState({ rcBusy: false }); }
  }
  // The Create PDFs (batch 3) are drawn on the server; the preview is a picture of page 1, a moment after typing stops.
  pdfBody(kind) {
    const o = { kind, ...this.state.pdf[kind] };
    if (kind === 'labels' && o.qr) {
      const n = Math.max(0, Math.min(Number(o.count) || 0, 1000)), start = Number(o.start) || 0;
      o.qr = Array.from({ length: n }, (_, i) => { const q = QR.make(`${o.prefix}${String(start + i).padStart(5, '0')}`); return q ? Array.from({ length: q.n }, (_, r) => Array.from({ length: q.n }, (_, c) => (q.dark(r, c) ? '1' : '0')).join('')).join('|') : ''; });
    } else delete o.qr;
    return JSON.stringify(o);
  }
  pdfSet(kind, x) {
    this.setState({ pdf: { ...this.state.pdf, [kind]: { ...this.state.pdf[kind], ...x } } });
    clearTimeout(this.pdfT); this.pdfT = setTimeout(() => this.pdfPreview(kind), 500);
  }
  async pdfPreview(kind) {
    const ask = (this.pdfAsk = (this.pdfAsk || 0) + 1);
    try {
      const r = await fetch(`${API}/api/create/pdf?preview=1`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: this.pdfBody(kind) });
      if (ask !== this.pdfAsk) return;
      if (r.status === 401) E.signedOut();
      if (!r.ok) { const d = await r.json().catch(() => ({})); this.setState({ pdfPrev: { kind, err: d.detail || `The server couldn't make it (error ${r.status}).` } }); return; }
      const old = this.state.pdfPrev && this.state.pdfPrev.url;
      this.setState({ pdfPrev: { kind, url: URL.createObjectURL(await r.blob()), pages: Number(r.headers.get('X-FileMill-Pages')) || 1 } });
      if (old) setTimeout(() => URL.revokeObjectURL(old), 1000);
    } catch (e) { if (ask === this.pdfAsk) this.setState({ pdfPrev: { kind, err: 'The FileMill server didn’t answer. Try again in a moment.' } }); }
  }
  async pdfSave(kind) {
    this.setState({ pdfBusy: true });
    try {
      const r = await fetch(`${API}/api/create/pdf`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: this.pdfBody(kind) });
      if (r.status === 401) E.signedOut();
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.detail || `error ${r.status}`); }
      const name = decodeURIComponent(((r.headers.get('Content-Disposition') || '').match(/filename\*=UTF-8''([^;]+)/) || [])[1] || 'FileMill.pdf');
      const u = URL.createObjectURL(await r.blob()), a = document.createElement('a');
      a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    } catch (e) { this.note(`Couldn’t make it: ${e.message}`); }
    finally { this.setState({ pdfBusy: false }); }
  }
  // Meeting background and profile photo, drawn on canvases; the previews are small JPEGs of the same drawing.
  async bgDraw(save) {
    const b = this.state.bg, brand = this.state.brand || {}, band = getComputedStyle(document.documentElement).getPropertyValue('--band').trim();
    if (brand.logo && !this.bgLogo) { const im = new Image(); im.src = `${API}/api/brand/logo?v=${brand.rev || 0}`; try { await im.decode(); this.bgLogo = im; } catch (e) { this.bgLogo = null; } }
    const o = { ...b, band, color: brand.color, company: brand.name || 'FileMill', logo: this.bgLogo, photo: this.bgPhoto };
    const c1 = document.createElement('canvas'), c2 = document.createElement('canvas');
    await PIC.background(c1, o); await PIC.profile(c2, o);
    if (save) {
      const blob = await new Promise(r => (save === 'bg' ? c1 : c2).toBlob(r, 'image/png')), u = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = u; a.download = save === 'bg' ? `${b.name.trim() || 'My'} meeting background.png` : `${b.name.trim() || 'My'} profile photo.png`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
      return;
    }
    this.setState({ bgUrl: c1.toDataURL('image/jpeg', 0.82), pfUrl: c2.toDataURL('image/png') });
  }
  async bgPhotoPick(file) {
    if (!file) return;
    try { this.bgPhoto = await createImageBitmap(file); } catch (e) { this.note('That picture couldn’t be opened. Try a JPG or PNG.'); return; }
    this.bgDraw();
  }
  crSave(text, name, type) {
    const u = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a');
    a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  }
  async qrSave(kind) {
    const q = QR.make(QR.payload(this.state.qr.kind, this.state.qr)); if (!q) return;
    const name = { link: 'Link', wifi: 'Wi-Fi', contact: 'Contact', text: 'Text' }[this.state.qr.kind] + ' QR code';
    const blob = kind === 'svg' ? new Blob([QR.svg(q)], { type: 'image/svg+xml' }) : await QR.png(q);
    const u = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = u; a.download = `${name}.${kind}`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  }
  // Is this email real? from pasted headers.
  async runHeaders() {
    this.setState({ ckBusy: true, ckV: null, ckWhy: false, ckReported: false, ckFile: null });
    try {
      const fd = new FormData(); fd.append('headers', this.state.ckText);
      const r = await fetch(`${API}/api/check/email`, { method: 'POST', body: fd });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) E.signedOut();
      if (!r.ok) throw new Error(d.detail || `The server couldn't check it (error ${r.status}).`);
      this.setState({ ckV: { ...d, check: 'email' } });
    } catch (e) { this.setState({ ckV: { tone: 'careful', label: 'Couldn’t check it', reason: e.message, ev: [], next: '', check: 'email' } }); }
    finally { this.setState({ ckBusy: false }); }
  }
  async openFix(fix) {
    const file = this.state.ckFile;
    if (fix.startsWith('convert:')) {   // an iPhone photo: Convert does the rest
      this.goArea('convert'); this.startOver(); this.setState({ act: 'convert', fmt: fix.slice(8), combine: false }); await this.addFiles([file]); return;
    }
    this.setState({ ckBusy: true });
    try {
      const fd = new FormData(); fd.append('file', file); fd.append('fix', fix);
      const r = await fetch(`${API}/api/check/${this.state.ckTool === 'inspect' ? 'inspect/clean' : 'open/fix'}`, { method: 'POST', body: fd });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.detail || `The server couldn't fix it (error ${r.status}).`); }
      const name = (/filename\*=UTF-8''([^;]+)/.exec(r.headers.get('content-disposition') || '') || [])[1];
      const blob = await r.blob(), u = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = u; a.download = name ? decodeURIComponent(name) : file.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
      this.note(`Saved ${a.download}`);
    } catch (e) { this.note(e.message); }
    finally { this.setState({ ckBusy: false }); }
  }
  async reportToIT(v) {
    try {
      await E.postJSON(`${API}/api/check/report`, { check: v.check, label: v.label, reason: v.reason, evidence: v.ev });
      this.setState({ ckReported: true }); this.note('Reported to IT. Thank you.');
    } catch (e) { this.note(e.message); }
  }
  // Create a password (FM-121): a new one on every change; the company's rules switch options on, never off.
  async pwMake(o = {}) {
    const pw = { ...this.state.pw, ...o };
    this.setState({ pw, pwCopied: null });
    try {
      await PW.loadWords(API ? `${API}/` : '');
      const e = PW.effective(pw, this.state.pwRules);
      if (e.mode === 'theme') {
        const list = pw.theme === 'own' ? pw.own : (PW.THEMES.find(t => t.id === pw.theme) || PW.THEMES[0]).words;
        const th = pw.theme === 'own' && list.length < PW.OWN_MIN ? { ready: false, need: PW.OWN_MIN - list.length, rows: [], L: list.length } : PW.makeThemed(list, pw.tWords, e);
        return this.setState({ pwTh: { ...th, own: pw.theme === 'own', name: pw.theme === 'own' ? 'your words' : (PW.THEMES.find(t => t.id === pw.theme) || {}).t }, pwErr: '' });
      }
      const out = PW.make(e);
      const list = this.state.pwSev ? Array.from({ length: this.state.pwCount }, () => (PW.make(e) || {}).value).filter(Boolean) : [];
      this.setState({ pwOut: out, pwList: list, pwErr: out ? '' : 'Switch on at least one kind of character.' });
    } catch (err) { this.setState({ pwErr: err.message }); }
  }
  // Your own words for a themed passphrase: typed, then Enter or a comma makes each one a chip.
  ownAdd(text, rest = '') {
    const own = [...this.state.pw.own];
    text.split(/[,;\n]+/).map(PW.cleanWord).filter(w => w.length >= 2).forEach(w => { if (!own.includes(w) && own.length < PW.OWN_MAX) own.push(w); });
    this.setState({ ownText: rest });
    if (own.length !== this.state.pw.own.length) this.pwMake({ own });
  }
  pwCopy(text, which, what = 'Copied') {
    try { navigator.clipboard.writeText(text); } catch (e) {}
    this.setState({ pwCopied: which }); this.note(what);
    clearTimeout(this.pwCt); this.pwCt = setTimeout(() => this.setState({ pwCopied: null }), 2000);
  }
  pwSave() {
    const u = URL.createObjectURL(new Blob([this.state.pwList.join('\r\n') + '\r\n'], { type: 'text/plain' })), a = document.createElement('a');
    a.href = u; a.download = this.state.pw.mode === 'password' ? 'passwords.txt' : 'passphrases.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    this.note('Saved. Delete the file once you’ve handed them out.');
  }
  openCreate(tool = null) {
    this.goArea('create');
    this.setState({ crTool: tool, pdfPrev: null }, () => { if (tool === 'background') this.bgDraw(); if (CR_PDF.includes(tool)) this.pdfPreview(tool); });
    try { history.replaceState(null, '', tool ? `#create-${tool}` : '#create'); } catch (e) {}
    if (tool === 'password') this.pwMake();
  }
  // Removing a file can be undone (IK-145) until its note goes; only then are its previews let go.
  removeFile(f, done) {
    const at = this.state.files.findIndex(x => x.id === f.id), gen = this.gen;
    this.setState(s => ({ files: s.files.filter(x => x.id !== f.id), prev: 0 }), done);
    this.note(`Removed ${f.name}`, () => this.gen === gen && this.setState(s => ({ files: [...s.files.slice(0, at), f, ...s.files.slice(at)] })));
    this.undoGone = () => { if (!this.state.files.some(x => x.id === f.id)) this.revoke([f]); };
  }
  dropMerged() { if (this.state.merged) this.revoke([this.state.merged], { thumbs: false }); }
  startOver() { this.gen++; this.revoke(this.state.files); this.dropMerged(); this.setState({ step: 1, files: [], fmt: null, prev: 0, merged: null, lateWeb: null, cvKeep: null }); }

  runs = 0;   // counts batches started, so work begun before a batch can tell it's out of date
  gen = 0;    // changes when the file list is thrown away (start over, sign out), so a running batch stops
  async addFiles(list) {
    if (!list.length || this.state.busy) return;
    await this.detecting;
    if (this.state.step === 3) this.startOver(); else if (this.state.step !== 1) this.setState({ step: 1 });
    // List the whole batch at once, in order, before reading any of it: a second drop while this one is still
    // being read then lands after it, never in the middle (the list order is also the combine order).
    const batch = list.map(file => ({ file, k: E.kindOfFile(file), id: ++this.uid }));
    this.setState(s => ({ files: [...s.files, ...batch.map(({ file, k, id }) => ({ id, file, name: file.name, ext: k.ext, cat: k.cat, bytes: file.size, status: k.ok ? 'ready' : 'rejected', err: k.reason, thumb: k.ok ? URL.createObjectURL(file) : '' }))] }));
    // A hands-on tool picked first opens full screen as soon as its files arrive (mock "FileMill Edit": "Opens full screen").
    const s0 = this.state;
    if (s0.active === 'edit' && s0.act === 'edit' && CANVAS.includes(s0.tool) && !s0.ws && batch.some(b => b.k.ok)) this.setState({ ws: s0.tool, step: 2, wsZoom: 1 });
    for (const { file, k, id } of batch) {
      if (!k.ok) continue;
      // Word, Excel, PowerPoint (FM-058): nothing to measure or preview; the server turns them into PDFs.
      if (k.cat === 'office') { const f = this.state.files.find(x => x.id === id); this.revoke(f ? [f] : []); this.patch(id, { thumb: '', doc: true }); continue; }
      E.photoDetails(file).then(d => (d.exif || d.gps) && this.patch(id, d));
      try { this.patch(id, await E.analyze(file)); }
      catch (e) {
        // The browser can't decode it (HEIC, PDF, TIFF in most browsers). Ask the server to measure it instead.
        const f = this.state.files.find(x => x.id === id); this.revoke(f ? [f] : []);
        if (this.state.mode !== 'server') { this.patch(id, { status: 'rejected', thumb: '', err: `This browser can't open ${k.ext.toUpperCase()} files. The FileMill server can.` }); continue; }
        this.patch(id, { thumb: '', reading: true });
        try { this.patch(id, { ...(await E.preview(file, API)), reading: false }); }
        catch (err) { this.patch(id, { status: 'rejected', reading: false, err: err.message }); }
      }
    }
  }

  // Keep photo details (mock "FileMill Convert v2"): on unless a photo records where it was taken, or the person chose.
  keepDetails() { const s = this.state; return s.cvKeep != null ? s.cvKeep : !s.files.some(f => f.gps && f.status !== 'rejected'); }
  combining() { const s = this.state; return s.act === 'convert' && s.fmt === 'pdf' && s.combine && s.files.filter(f => f.status !== 'rejected').length > 1; }
  move(id, by) {
    this.setState(s => {
      const ok = s.files.filter(f => f.status !== 'rejected'), i = ok.findIndex(f => f.id === id), j = i + by;
      if (i < 0 || j < 0 || j >= ok.length) return null;
      [ok[i], ok[j]] = [ok[j], ok[i]];
      return { files: [...ok, ...s.files.filter(f => f.status === 'rejected')] };
    });
  }
  // Only settings that apply to this format and file, and only once someone changed them.
  convertOptions(fmt, f) {
    const s = this.state, o = {};
    if (Q_DEFAULT[fmt.id] && s.cvQ) o.quality = s.cvQ;
    if (fmt.id !== 'pdf' && T.isPdf(f) && s.cvDpi) o.dpi = s.cvDpi;
    if (fmt.id === 'ico') o.ico_sizes = s.cvIco;
    if (s.act === 'convert' && f.exif && !this.keepDetails()) o.strip = true;
    return o;
  }
  toolParams(f) {
    const s = this.state, o = s.org[f.id];
    if (s.tool === 'rename') { const all = s.files.filter(x => x.status !== 'rejected'); return { name: T.renameAll(all.map(x => x.file), s.rename)[all.findIndex(x => x.id === f.id)].name }; }
    if (s.tool === 'pages') return { pages: o && o.pages ? o.pages.map(p => ({ n: p.n, rot: p.rot })) : [] };
    if (s.tool === 'ocr' || s.tool === 'text') { const l = s.ocrLangs.filter(x => s.ocrLangsAll.includes(x)).join('+') || s.ocrLangsAll[0] || 'eng'; return { lang: l }; }
    if (s.tool === 'blur') return { boxes: s.blurBoxes[f.id] || [], style: s.blurStyle };
    if (s.tool === 'cutout') {
      const o = s.cutOpts, c = s.cut[f.id] || {};
      if (o.mode === 'plain') return { points: [], wand: c.seeds || [], extra: [], tolerance: o.tolerance, keep: 'out', feather: o.feather, background: o.background, everywhere: true };
      return { points: c.closed ? c.pts : [], wand: c.seeds || [], extra: c.closed || (c.seeds || []).length ? c.extra || [] : [], tolerance: o.tolerance, keep: o.keep, feather: o.feather, background: o.background };
    }
    if (s.tool === 'sign') return T.signParams(this.sgItems(f.id), s.sg.sig && s.sg.sig.url);
    if (s.tool === 'redact') return { boxes: this.redactBoxes(f.id).map(b => ({ page: b.page, x0: b.rect[0], y0: b.rect[1], x1: b.rect[2], y1: b.rect[3] })) };
    const fitSize = c => c.ratio === 'size' ? { ...c, ow: Math.min(10000, Math.max(16, Math.round(+c.ow) || 16)), oh: Math.min(10000, Math.max(16, Math.round(+c.oh) || 16)) } : c;
    return s.tool === 'crop' ? fitSize((s.cropEach && s.cropFrames[f.id]) || s.crop) : s.tool === 'resize' ? { max: s.max } : s.tool === 'compress' ? (s.bySize ? { target_kb: s.targetKb } : { quality: s.quality })
      : s.tool === 'adjust' ? s.adjust : s.tool === 'trace' ? s.trace : s.tool === 'split' ? s.split : s.tool === 'pdfcompress' ? (s.bySize ? { target_kb: s.targetKb } : { level: s.level })
      : s.tool === 'protect' ? { watermark: s.protect.wm ? s.protect.text : '', numbers: s.protect.num ? s.protect.pos : 'off', password: s.protect.pw ? s.protect.pass : '' } : {};
  }

  // PDF page organizer (mock 4b): one arrangement per PDF, with an undo history behind every change.
  componentDidUpdate() {
    const s = this.state;
    if (s.step === 2 && s.act === 'edit' && (s.tool === 'compress' || s.tool === 'resize')) this.schedulePreview();
    if (s.step !== 2 || s.act !== 'edit' || s.mode !== 'server') return;
    const pdfs = s.files.filter(f => f.status !== 'rejected' && T.isPdf(f)), f = pdfs[s.prev % Math.max(pdfs.length, 1)];
    if (s.tool === 'pages' && f && !s.org[f.id]) this.loadPages(f);
    if (s.tool === 'sign' && f && !s.sgDoc[f.id]) this.loadSign(f);
    if (s.tool === 'sign' && !this.sgRecalled) this.recallSignature();
    if (this.sgFocus != null) { const el = document.querySelector(`[data-pl="${this.sgFocus}"]`); if (el) { el.focus({ preventScroll: true }); this.sgFocus = null; } }
    // Redaction reads every PDF (one at a time), so "Find and mark" covers all of them, not just the one on screen.
    if (s.tool === 'redact' && !pdfs.some(x => s.red[x.id] && s.red[x.id].loading)) {
      const next = (f && !s.red[f.id] && f) || pdfs.find(x => !s.red[x.id]);
      if (next) this.loadRedact(next);
    }
  }
  async loadPages(f) {
    this.setOrg(f.id, { loading: true });
    try {
      const { pages } = await E.pdfThumbs(f.file, API);
      this.setOrg(f.id, { loading: false, thumbs: pages, pages: pages.map((_, i) => ({ n: i + 1, rot: 0 })), hist: [], sel: [] });
    } catch (e) { this.setOrg(f.id, { loading: false, err: e.message }); }
  }
  // Redact a PDF (mock 3d): suggested marks (switched on by kind, each one can be skipped) plus boxes drawn by hand.
  terms() { return this.state.redTerms.split(',').map(t => t.trim()).filter(t => t.length >= 2).slice(0, 20); }
  async loadRedact(f) {
    this.setRed(f.id, { loading: true });
    try {
      const { pages, marks } = await E.pdfFind(f.file, { terms: this.terms() }, API);
      this.setRed(f.id, { loading: false, pages, marks, skip: {}, boxes: [], page: 0 });
    } catch (e) { this.setRed(f.id, { loading: false, err: e.message }); }
  }
  // A new word search: only the marks change, and skipped marks stay skipped.
  async findTerms() {
    const terms = this.terms();
    this.setState({ redSearching: true });
    for (const f of this.state.files.filter(x => this.state.red[x.id] && this.state.red[x.id].pages)) {
      try { const { marks } = await E.pdfFind(f.file, { terms, images: false }, API); this.setRed(f.id, { marks }); }
      catch (e) { this.setRed(f.id, { err: e.message }); }
    }
    this.setState({ redSearching: false, redFound: terms.join(', ') });
  }

  // Before/after preview for Compress and Resize (FM-111): remade a moment after the settings or the file change.
  previewKey() {
    const s = this.state, f = this.previewFile();
    return f ? [f.id, s.tool, s.tool === 'resize' ? s.max : s.bySize ? `t${s.targetKb}` : s.quality].join('|') : '';
  }
  previewFile() {
    const s = this.state, t = T.TOOLS.find(x => x.id === s.tool), list = t ? s.files.filter(f => f.status !== 'rejected' && T.fitsTool(t, f)) : [];
    return list[Math.min(s.prev, Math.max(list.length - 1, 0))];
  }
  schedulePreview() {
    const key = this.previewKey(); if (!key || key === this.previewWanted) return;
    this.previewWanted = key; clearTimeout(this.previewTimer);
    this.previewTimer = setTimeout(async () => {
      const s = this.state, f = this.previewFile(); if (!f || this.previewKey() !== key) return;
      const params = s.tool === 'resize' ? { max: s.max } : s.bySize ? { target_kb: s.targetKb } : { quality: s.quality };
      const r = await T.previewTool(f.file, s.tool, params);
      if (this.previewWanted === key) this.setState({ tlPrev: { key, ...(r || { none: true }) } });
    }, 350);
  }
  sgUid = 0;
  // Sign a PDF (FM-117). Items are { id, type, page, x, y, w, h, text, url } in % of the page as shown.
  setSg(p) { this.setState(s => ({ sg: { ...s.sg, ...p } })); }
  setSgDoc(id, p) { this.setState(s => ({ sgDoc: { ...s.sgDoc, [id]: { ...(s.sgDoc[id] || {}), ...p } } })); }
  sgItems(id) { const d = this.state.sgDoc[id]; return (d && d.items) || []; }
  // Changes to one PDF's items, made against the latest state (several can be queued before a render).
  sgEdit(id, fn) { this.setState(s => { const d = s.sgDoc[id] || {}; return { sgDoc: { ...s.sgDoc, [id]: { ...d, items: fn(d.items || []) } } }; }); }
  sgKey() { return `filemill-signature:${(this.state.user && this.state.user.name) || ''}`; }
  async loadSign(f) {
    this.setSgDoc(f.id, { loading: true });
    try { const { pages } = await E.pdfSignPages(f.file, API); this.setSgDoc(f.id, { loading: false, pages, page: 0, items: [] }); }
    catch (e) { this.setSgDoc(f.id, { loading: false, err: e.message }); }
  }
  // "Remember on this computer": only in this browser, per person, and cleared on sign-out. Never sent anywhere else.
  recallSignature() {
    this.sgRecalled = true;
    let saved = null; try { saved = JSON.parse(localStorage.getItem(this.sgKey()) || 'null'); } catch (e) {}
    if (saved && saved.url) this.setSg({ sig: { url: saved.url }, name: saved.name || '', font: saved.font || 0, remember: true, stage: 'place' });
  }
  signReady() { const g = this.state.sg; return g.tab === 'draw' ? !!g.drawUrl : g.tab === 'type' ? !!g.name.trim() : !!g.upUrl; }
  async useSignature(f) {
    const g = this.state.sg, url = g.tab === 'draw' ? g.drawUrl : g.tab === 'upload' ? g.upUrl : await T.textSignature(g.name.trim(), g.font);
    if (!url) return;
    try { if (g.remember) localStorage.setItem(this.sgKey(), JSON.stringify({ url, name: g.name, font: g.font })); else localStorage.removeItem(this.sgKey()); } catch (e) {}
    this.setSg({ sig: { url }, stage: 'place' });
    if (!this.sgItems(f.id).length) this.signAdd(f, 'signature');
  }
  signAdd(f, type) {
    const d = this.state.sgDoc[f.id] || {}, page = (d.page || 0) + 1, items = d.items || [], [w, h] = T.SIGN_SIZES[type];
    const same = items.filter(i => i.page === page && i.type === type).length, id = ++this.sgUid;
    const text = type === 'date' ? T.today() : type === 'text' ? 'Approved' : type === 'initials' ? (T.initialsOf(this.state.sg.name) || 'AB') : '';
    const it = { id, type, page, w, h, x: (100 - w) / 2, y: Math.max(4, (type === 'signature' ? 70 : 44) - same * 9), text };
    this.sgEdit(f.id, list => [...list, it]); this.sgFocus = id; this.sgFresh = id;
    this.setState({ sgSel: id, sgLive: `${T.SIGN_LABEL[type]} added to page ${page}` });
    if (type === 'initials') this.signText(f, it, text);
  }
  async signText(f, it, text) {
    const patch = p => this.sgEdit(f.id, list => list.map(i => i.id === it.id ? { ...i, ...p } : i));
    patch({ text });
    if (it.type === 'initials') { const url = text.trim() ? await T.textSignature(text.trim(), this.state.sg.font) : null; if (this.sgItems(f.id).some(i => i.id === it.id && i.text === text)) patch({ url }); }
  }
  signRemove(f, it) {
    this.sgEdit(f.id, list => list.filter(i => i.id !== it.id));
    this.setState(s => ({ sgSel: s.sgSel === it.id ? null : s.sgSel, sgLive: `${T.SIGN_LABEL[it.type]} removed from page ${it.page}` }));
  }
  signPatch(f, id, p) { this.sgEdit(f.id, list => list.map(i => i.id === id ? { ...i, ...p } : i)); }
  // Dragging lives on `this` as well as in state: pointer events can arrive faster than renders.
  signGrab(e, f, it, mode) {
    if (this.state.sg.stage !== 'place' || e.button) return;
    e.stopPropagation(); e.preventDefault();
    (mode === 'move' ? e.currentTarget : e.currentTarget.parentElement).focus({ preventScroll: true });
    const r = this.sgPage.getBoundingClientRect();
    this.sgPage.setPointerCapture(e.pointerId);
    this.sgDrag = { f, id: it.id, mode, sx: e.clientX, sy: e.clientY, o: { ...it }, rw: r.width, rh: r.height };
    this.setState({ sgSel: it.id });
  }
  signMove = e => {
    const d = this.sgDrag; if (!d) return;
    const dx = (e.clientX - d.sx) / d.rw * 100, dy = (e.clientY - d.sy) / d.rh * 100, o = d.o, cl = (v, a, b) => Math.min(b, Math.max(a, v));
    this.signPatch(d.f, d.id, d.mode === 'move' ? { x: cl(o.x + dx, 0, 100 - o.w), y: cl(o.y + dy, 0, 100 - o.h) } : { w: cl(o.w + dx, 5, 100 - o.x), h: cl(o.h + dy, 2.5, 100 - o.y) });
  };
  signDrop = () => { this.sgDrag = null; };
  signKey(e, f, it) {
    if (this.state.sg.stage !== 'place') return;
    const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }, step = e.shiftKey ? 5 : 1, cl = (v, a, b) => Math.min(b, Math.max(a, v));
    if (dirs[e.key]) {
      e.preventDefault(); const [dx, dy] = dirs[e.key];
      const p = e.altKey ? { w: cl(it.w + dx * step, 5, 100 - it.x), h: cl(it.h + dy * step, 2.5, 100 - it.y) } : { x: cl(it.x + dx * step, 0, 100 - it.w), y: cl(it.y + dy * step, 0, 100 - it.h) }, n = { ...it, ...p };
      this.signPatch(f, it.id, p);
      this.setState({ sgLive: e.altKey ? `${T.SIGN_LABEL[it.type]} resized` : `${T.SIGN_LABEL[it.type]} moved, ${Math.round(n.x)}% across, ${Math.round(n.y)}% down` });
    } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.signRemove(f, it); }
    else if (e.key === 'Escape') { e.preventDefault(); e.currentTarget.blur(); this.setState({ sgSel: null }); }
  }
  // The signature pad keeps its pixels across renders: the ref is stable, and a re-mounted pad redraws the last drawing.
  // It's sized once it's on the page (a new panel is built before it's attached, when it has no size yet).
  padRef = el => {
    if (!el) { this.padEl = null; this.padCtx = null; return; }
    if (el === this.padEl) return;
    this.padEl = el; this.padCtx = null;
    requestAnimationFrame(() => this.padSetup());
  };
  padSetup() {
    const el = this.padEl; if (!el || this.padCtx) return;
    const r = el.getBoundingClientRect(); if (!r.width) return;
    el.width = Math.round(r.width * 2); el.height = Math.round(r.height * 2);
    const c = el.getContext('2d'); c.scale(2, 2); c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = T.SIGN_INK; c.fillStyle = T.SIGN_INK; c.lineWidth = 2.6;
    this.padCtx = c;
    if (this.state.sg.drawFull) { const im = new Image(); im.onload = () => c.drawImage(im, 0, 0, r.width, r.height); im.src = this.state.sg.drawFull; }
  }
  padPt(e) { const r = this.padEl.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  padDown = e => {
    if (!this.padEl || e.button) return; this.padSetup(); if (!this.padCtx) return; this.padEl.setPointerCapture(e.pointerId);
    this.padAt = this.padPt(e); const c = this.padCtx; c.beginPath(); c.arc(this.padAt.x, this.padAt.y, 1.3, 0, 7); c.fill();
    if (this.state.sg.drawEmpty) this.setSg({ drawEmpty: false });
  };
  padMove = e => {
    if (!this.padAt) return; const c = this.padCtx, evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) { const p = this.padPt(ev); c.beginPath(); c.moveTo(this.padAt.x, this.padAt.y); c.lineTo(p.x, p.y); c.stroke(); this.padAt = p; }
  };
  padUp = () => { if (!this.padAt) return; this.padAt = null; this.setSg({ drawFull: this.padEl.toDataURL(), drawUrl: T.trimCanvas(this.padEl), drawEmpty: false }); };
  clearPad = () => {
    const el = this.padEl; if (el) { const c = this.padCtx; c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, el.width, el.height); c.restore(); }
    this.setSg({ drawFull: null, drawUrl: null, drawEmpty: true });
  };
  signUpload(file) {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return this.setSg({ upErr: "That file isn't a picture. Choose a PNG or JPG." });
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const out = T.cleanSignature(img);
      if (!out) { URL.revokeObjectURL(url); this.setSg({ upErr: "FileMill couldn't find a signature in that picture. Try a darker pen on plain white paper." }); }
      else { if (this.state.sg.upOrig) URL.revokeObjectURL(this.state.sg.upOrig); this.setSg({ upOrig: url, upUrl: out, upName: file.name, upErr: '' }); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); this.setSg({ upErr: "That picture couldn't be opened. Try a PNG or JPG." }); };
    img.src = url;
  }
  setRed(id, p) { this.setState(s => ({ red: { ...s.red, [id]: { ...(s.red[id] || {}), ...p } } })); }
  // Find and mark (FM-143 G): names, addresses and dates are suggestions, so their marks start skipped.
  redKind(k) {
    const on = !this.state.redKinds[k];
    this.setState(s => {
      const red = { ...s.red };
      if (on && T.REDACT_SUGGEST.includes(k)) for (const id of Object.keys(red)) { const r = red[id]; if (!r || !r.marks) continue;
        const skip = { ...r.skip }; for (const m of r.marks) if (m.kind === k && !(T.markKey(m) in skip)) skip[T.markKey(m)] = true; red[id] = { ...r, skip }; }
      return { redKinds: { ...s.redKinds, [k]: on }, red };
    });
  }
  redMarkAll(id, k, mark) {
    const r = this.state.red[id]; if (!r || !r.marks) return;
    const skip = { ...r.skip }; for (const m of r.marks) if (m.kind === k) skip[T.markKey(m)] = !mark;
    this.setRed(id, { skip });
  }
  redactMarks(id) { const r = this.state.red[id], k = this.state.redKinds; return r && r.marks ? r.marks.filter(m => m.kind === 'term' || k[m.kind]) : []; }
  redactBoxes(id) { const r = this.state.red[id]; return r && r.marks ? [...this.redactMarks(id).filter(m => !r.skip[T.markKey(m)]), ...r.boxes] : []; }
  // Magic wand preview (FM-080): the selected area as see-through images for the SVG overlay and mask.
  wandPreview(f, seeds, tol, everywhere = false) {
    const key = `${f.id}|${tol}|${everywhere}|${seeds.join(';')}`;
    if (!seeds.length || !f.thumb) return null;
    if (this.wandKey === key) return this.wandImgs;
    if (this.wandBusy !== key) {
      this.wandBusy = key;
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, T.WAND_PX / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
        const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height);
        const sel = T.wandMask(x.getImageData(0, 0, c.width, c.height), seeds, tol, everywhere);
        const paint = rgba => { const d = x.createImageData(c.width, c.height); for (let i = 0; i < sel.length; i++) if (sel[i]) d.data.set(rgba, i * 4); x.putImageData(d, 0, 0); return c.toDataURL(); };
        if (this.wandBusy !== key) return;
        this.wandImgs = { white: paint([255, 255, 255, 255]), black: paint([0, 0, 0, 255]), tint: paint([...this.primaryRgb(), 110]) };
        this.wandKey = key; this.wandBusy = null; this.forceUpdate();
      };
      img.src = f.thumb;
    }
    return this.wandKey && this.wandKey.startsWith(`${f.id}|`) ? this.wandImgs : null; // keep the last one on screen meanwhile
  }
  // The brand's main colour as [r, g, b], for things drawn on a canvas (the magic wand's tint).
  primaryRgb() {
    const m = /^#?([0-9a-f]{6})$/i.exec(getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim());
    return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : [75, 63, 214];
  }
  setOrg(id, p) { this.setState(s => ({ org: { ...s.org, [id]: { ...(s.org[id] || {}), ...p } } })); }
  orgPush(id, pages, extra = {}, done) { this.setState(s => { const o = s.org[id]; return { org: { ...s.org, [id]: { ...o, hist: [...o.hist, o.pages], pages, ...extra } } }; }, done); }

  // Combining makes one result from every file, so step 3 shows a single job (`merged`) instead of one per file.
  async runCombine(todo) {
    const t0 = performance.now(), bytes = todo.reduce((a, f) => a + f.bytes, 0), gen = this.gen;
    const merged = { id: 'merged', job: 'busy', count: todo.length, name: `${todo.length} files into one PDF`, bytes, thumb: (todo.find(f => f.thumb) || {}).thumb };
    this.setState(s => ({ busy: true, step: 3, saved: null, merged, files: s.files.map(f => ({ ...f, job: null })) }));
    let p;
    try {
      const { blob, name, note } = await E.combine(todo.map(f => f.file), this.state.mode, API);
      if (gen !== this.gen) return; // thrown away (signed out or started over) while it ran
      p = { job: 'done', outBytes: blob.size, outUrl: URL.createObjectURL(blob), outName: name, note: note || '' };
      this.keepRecent(blob, name);
    } catch (e) { if (gen !== this.gen) return; p = { job: 'err', err2: e.message }; }
    if (gen !== this.gen) { this.revoke([p], { thumbs: false }); return; }
    this.setState(s => ({ busy: false, merged: { ...s.merged, ...p } }));
  }

  // A locked PDF (mock "FileMill App Moments v2"): its password is sent with this one job, then forgotten here too.
  async retryLocked(f) {
    const pw = (this.state.lockPw || {})[f.id] || '';
    if (!pw || this.state.busy) return;
    E.usePdfPassword(f.file, pw);
    this.setState(s => ({ busy: true, lockPw: { ...s.lockPw, [f.id]: '' } }));
    this.patch(f.id, { job: 'busy' });
    const { act, tool } = this.state, fmt = E.FMTS.find(x => x.id === this.state.fmt), gen = this.gen;
    try {
      const { blob, name, note, meta } = act === 'convert' ? await E.convert(f.file, fmt, this.state.mode, API, this.convertOptions(fmt, f))
        : await T.runTool(f.file, tool, act === 'edit' ? this.toolParams(f) : null, this.state.mode, API);
      if (gen !== this.gen) return;
      const outText = /^text\/plain/.test(blob.type) && blob.size < 2e6 ? await blob.text() : null;
      this.patch(f.id, { job: 'done', locked: '', err2: null, outBytes: blob.size, outUrl: URL.createObjectURL(blob), outName: name, note: note || '', outText, meta: meta || null });
      this.keepRecent(blob, name);
      this.note('Unlocked and done');
    } catch (e) { if (gen === this.gen) this.patch(f.id, { job: 'err', err2: e.message, locked: e.locked || '' }); }
    finally { if (gen === this.gen) this.setState({ busy: false }); this.loadRecent(); }
  }

  // Shrink couldn't reach the size (mock "FileMill Edit v2"): split the PDF into parts, each as small as it gets.
  async splitSmall(f) {
    const m = f.meta && f.meta.missed;
    if (!m || !m.parts || this.state.busy) return;
    this.setState({ busy: true });
    this.patch(f.id, { splitting: true });
    try {
      const r = await T.runTool(f.file, 'pdfcompress', { target_kb: m.target_kb, split: m.parts }, this.state.mode, API);
      this.patch(f.id, { splitting: false, split: { url: URL.createObjectURL(r.blob), name: r.name, parts: (r.meta && r.meta.parts) || [], note: r.note } });
      this.keepRecent(r.blob, r.name);
    } catch (e) { this.patch(f.id, { splitting: false }); this.note(e.message); }
    finally { this.setState({ busy: false }); }
  }

  async runAll() {
    const { act, tool } = this.state, fmt = E.FMTS.find(x => x.id === this.state.fmt), svg = act === 'convert' && this.state.fmt === 'svg';
    if (this.state.busy || (act === 'convert' ? !fmt && !svg : !tool)) return;
    const t = T.TOOLS.find(x => x.id === tool);
    let todo = this.state.files.filter(f => f.status !== 'rejected' && (act !== 'edit' || T.fitsTool(t, f)) && (tool !== 'sign' || act !== 'edit' || this.sgItems(f.id).length > 0) && (tool !== 'blur' || act !== 'edit' || (this.state.blurBoxes[f.id] || []).length > 0));
    if (act === 'convert') { const many = this.state.files.filter(f => f.status !== 'rejected').length > 1; todo = todo.filter(f => !this.cvOut(f, this.state.fmt, many).na); if (!todo.length) return; }
    this.revoke(this.state.files, { thumbs: false }); this.dropMerged();
    this.runs++; this.setState({ lateWeb: null });
    if (this.combining()) return this.runCombine(todo);
    const gen = this.gen;
    this.setState(s => ({ busy: true, step: 3, saved: null, merged: null, files: s.files.map(f => todo.includes(f) ? { ...f, job: 'wait', err2: null, outUrl: null, note: '' } : { ...f, job: null, outUrl: null }) }));
    for (const f of todo) {
      if (gen !== this.gen) return; // thrown away (signed out or started over): stop
      this.patch(f.id, { job: 'busy' });
      const t0 = performance.now();
      try {
        const params = act === 'edit' ? this.toolParams(f) : null;
        const { blob, name, note, meta } = svg ? await T.runTool(f.file, 'trace', this.state.trace, this.state.mode, API)
          : act === 'convert' ? await E.convert(f.file, fmt, this.state.mode, API, this.convertOptions(fmt, f))
          : await T.runTool(f.file, tool, params, this.state.mode, API);
        if (gen !== this.gen) return;
        const outText = /^text\/plain/.test(blob.type) && blob.size < 2e6 ? await blob.text() : null;
        this.patch(f.id, { job: 'done', outBytes: blob.size, outUrl: URL.createObjectURL(blob), outName: name, note: note || '', outText, meta: meta || null, split: null });
        this.keepRecent(blob, name);
      } catch (e) {
        this.patch(f.id, { job: 'err', err2: e.message, locked: e.locked || '' });
      }
    }
    if (gen === this.gen) this.setState({ busy: false });
    this.loadRecent();
  }

  render(_, st) {
    const FM = E.FMTS, TL = T.TOOLS;
    const serverWord = st.modeReason === 'update' ? 'Back after the update' : 'Needs the server'; // during a planned update (FM-143 C)
    const theme = st.theme || (prefersDark() ? 'dark' : 'light'), isDark = theme === 'dark', deployed = st.deployed, brand = st.brand || {};
    if (document.documentElement.getAttribute('data-theme') !== theme) document.documentElement.setAttribute('data-theme', theme);
    const ok = st.files.filter(f => f.status !== 'rejected'), analyzed = ok.filter(f => f.kind);
    // Edit shows the tools that fit the added files: picture tools, PDF tools, or both for a mix.
    const offT = st.off.tools, offF = st.off.formats;
    const shown = TL.filter(t => !offT.includes(t.id) && (!t.server || st.mode === 'server') && (!t.engine || st.engines[t.engine]) && (!ok.length || ok.some(f => T.fitsTool(t, f))));
    const fmt = FM.find(x => x.id === st.fmt), tool = shown.find(x => x.id === st.tool), isEdit = st.act === 'edit';
    const tileGroups = [{ name: 'Pictures', tools: shown.filter(t => !t.pdf && !t.any && !t.both) }, { name: 'PDF', tools: shown.filter(t => t.pdf) }, { name: 'Text from scans', tools: shown.filter(t => t.both) }, { name: 'File names', tools: shown.filter(t => t.any) }].filter(g => g.tools.length);
    const rn = st.rename, renamed = tool && tool.id === 'rename' ? T.renameAll(ok.map(f => f.file), rn) : [];
    const renameProblem = (renamed.find(r => r.problem) || {}).problem || '';
    const targets = isEdit && tool ? ok.filter(f => T.fitsTool(tool, f)) : ok;
    const rec0 = E.recommend(ok), rec = rec0 && !st.off.formats.includes(rec0.fmt) ? rec0 : null, recF = rec && FM.find(x => x.id === rec.fmt);
    const warn = E.warning(analyzed, fmt, st.mode);
    const showQ = !!fmt && !!Q_DEFAULT[fmt.id], showDpi = !!fmt && fmt.id !== 'pdf' && ok.some(T.isPdf), showIco = !!fmt && fmt.id === 'ico';
    const moreOpts = showQ || showDpi || showIco, qVal = st.cvQ || (fmt && Q_DEFAULT[fmt.id]) || 85;
    const merging = this.combining();
    const jobsList = st.merged ? [st.merged] : st.files.filter(f => f.job), done = jobsList.filter(f => f.job === 'done');
    const settled = jobsList.filter(f => f.job === 'done' || f.job === 'err').length;
    const finished = jobsList.length > 0 && settled === jobsList.length;
    const n = ok.length, kb = E.kb, plural = `${n} file${n > 1 ? 's' : ''}`;
    const m = targets.length, mPlural = tool && tool.pdf ? `${m} PDF${m > 1 ? 's' : ''}` : `${m} file${m > 1 ? 's' : ''}`;
    const splitNeedsPages = tool && tool.id === 'split' && st.split.mode !== 'each' && !st.split.ranges.trim();
    const pr = st.protect, pwShort = pr.pw && pr.pass.length < 8;
    const protectBad = tool && tool.id === 'protect' && (pwShort || (pr.wm && !pr.text.trim()) || (!pr.wm && !pr.num && !pr.pw));
    const cutDone = tool && tool.id === 'cutout' ? targets.filter(f => st.cut[f.id] && (st.cut[f.id].closed || (st.cut[f.id].seeds || []).length)).length : 0;
    const sgFiles = tool && tool.id === 'sign' && st.sg.sig ? targets.filter(f => this.sgItems(f.id).length).length : 0;
    const blurFiles = tool && tool.id === 'blur' ? targets.filter(f => (st.blurBoxes[f.id] || []).length).length : 0;
    const redTotal = tool && tool.id === 'redact' ? targets.reduce((a, f) => a + this.redactBoxes(f.id).length, 0) : 0;
    const chosen = isEdit ? !!tool && m > 0 && !splitNeedsPages && !protectBad && !renameProblem && !(tool.id === 'redact' && !redTotal) && !(tool.id === 'sign' && !sgFiles) && !(tool.id === 'blur' && !blurFiles) && !(tool.id === 'cutout' && cutDone < m) : !!fmt;
    const doneFlags = [n > 0, chosen, finished && done.length > 0];
    const s2 = isEdit ? (tool ? tool.label : 'Choose an edit') : (fmt ? `Format: ${fmt.label}` : 'Choose format');
    const defs = [n ? `${plural} added` : 'Add files', s2, 'Download'];
    const reachable = [true, n > 0, jobsList.length > 0];
    const steps = defs.map((title, i) => {
      const num = i + 1, cur = st.step === num, past = num < st.step && doneFlags[i], locked = !reachable[i] || st.busy;
      return { title, num, cur, past, locked, label: past ? 'Done' : `Step ${num}`, aria: `Step ${num}: ${title}${past ? ', done' : cur ? ', current' : ''}` };
    });
    const go = s => () => this.setState({ step: s });
    const common = COMMON.filter(id => !offF.includes(id)), more = MORE.filter(id => !offF.includes(id)), ci = common.indexOf(st.fmt);
    const tipF = fmt || recF, isRecSel = recF && fmt && fmt.id === recF.id, recTip = isRecSel || (!fmt && recF);
    const totIn = done.reduce((a, f) => a + f.bytes, 0), totOut = done.reduce((a, f) => a + f.outBytes, 0);
    const dTot = totIn ? (totOut - totIn) / totIn * 100 : 0;

    // Crop preview: same frame for every file, previewed on one at a time.
    const pIdx = Math.min(st.prev, Math.max(targets.length - 1, 0)), pf = targets[pIdx];
    // One frame for every file, or ("Frame each file separately", mock 3c) one per file, starting from the shared frame.
    const cp = (st.cropEach && pf && st.cropFrames[pf.id]) || st.crop;
    const W = (pf && pf.w) || 4, H = (pf && pf.h) || 3;
    const R = T.cropRect(W, H, cp);
    const stageW = `min(100%, ${Math.round(340 * R.Wr / R.Hr)}px)`;
    const frac = e => { const r = this.stage.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
    const setCrop = p => this.setState(s => s.cropEach && pf
      ? { cropFrames: { ...s.cropFrames, [pf.id]: { ...(s.cropFrames[pf.id] || s.crop), ...p } } }
      : { crop: { ...s.crop, ...p } });
    const fitCenter = (cx, cy) => { const r = T.cropRect(W, H, { ...cp, cx, cy }); return { cx: (r.x + r.w / 2) / r.Wr, cy: (r.y + r.h / 2) / r.Hr }; };
    const frameC = { x: (R.x + R.w / 2) / R.Wr, y: (R.y + R.h / 2) / R.Hr };
    const cDown = e => { const p = frac(e); e.currentTarget.setPointerCapture(e.pointerId); this.setState({ cDrag: { dx: p.x - frameC.x, dy: p.y - frameC.y } }); };
    // Handles (FM-074): the opposite side stays put. Free frames take any shape; the others keep theirs.
    const hDown = (e, h) => { if (e.button) return; e.stopPropagation(); this.stage.setPointerCapture(e.pointerId); this.setState({ cDrag: { handle: h, x0: R.x, y0: R.y, x1: R.x + R.w, y1: R.y + R.h } }); };
    const frameTo = (d, q) => {
      const cl = (v, a, b) => Math.min(b, Math.max(a, v)), h = d.handle, minW = R.Wr * 0.02, minH = R.Hr * 0.02;
      let { x0, y0, x1, y1 } = d;
      const px = cl(q.x, 0, 1) * R.Wr, py = cl(q.y, 0, 1) * R.Hr;
      if (h.includes('w')) x0 = Math.min(px, x1 - minW); if (h.includes('e')) x1 = Math.max(px, x0 + minW);
      if (h.includes('n')) y0 = Math.min(py, y1 - minH); if (h.includes('s')) y1 = Math.max(py, y0 + minH);
      if (cp.ratio === 'free') return { fw: (x1 - x0) / R.Wr, fh: (y1 - y0) / R.Hr, cx: (x0 + x1) / 2 / R.Wr, cy: (y0 + y1) / 2 / R.Hr };
      const a = T.RATIOS[cp.ratio] || R.Wr / R.Hr, w = Math.max(x1 - x0, (y1 - y0) * a), scale = cl(Math.max(w / R.Wr, w / a / R.Hr), 0.05, 1), r = T.cropRect(W, H, { ...cp, scale });
      const nx = h.includes('w') ? d.x1 - r.w : d.x0, ny = h.includes('n') ? d.y1 - r.h : d.y0;
      return { scale, cx: (nx + r.w / 2) / R.Wr, cy: (ny + r.h / 2) / R.Hr };
    };
    const cMove = e => {
      if (!st.cDrag) return; const p = frac(e);
      if (st.cDrag.handle) return setCrop(frameTo(st.cDrag, p));
      let cx = p.x - st.cDrag.dx; if (Math.abs(cx - 0.5) < 0.02) cx = 0.5; setCrop(fitCenter(cx, p.y - st.cDrag.dy));
    };
    const cUp = () => st.cDrag && this.setState({ cDrag: null });
    const cKey = e => {
      const m = e.shiftKey ? 0.1 : 0.02, d = { ArrowLeft: [-m, 0], ArrowRight: [m, 0], ArrowUp: [0, -m], ArrowDown: [0, m] }[e.key];
      if (!d) return; e.preventDefault();
      if (!e.altKey) return setCrop(fitCenter(frameC.x + d[0], frameC.y + d[1]));
      // Alt + arrows resize from the bottom-right corner (FM-074).
      const cl = (v, a, b) => Math.min(b, Math.max(a, v));
      if (cp.ratio === 'free') setCrop({ fw: cl(R.w / R.Wr + d[0], 0.02, 1), fh: cl(R.h / R.Hr + d[1], 0.02, 1), cx: cl((R.x + (R.w + d[0] * R.Wr) / 2) / R.Wr, 0, 1), cy: cl((R.y + (R.h + d[1] * R.Hr) / 2) / R.Hr, 0, 1) });
      else setCrop({ scale: cl(cp.scale + d[0] + d[1], 0.05, 1) });
    };
    const snapped = !!st.cDrag && Math.abs(cp.cx - 0.5) < 0.001;
    const resizeFirst = pf ? T.resizeDims(W, H, st.max) : null;
    // Shrink to a target size (FM-116), shared by Compress and Compress PDF.
    const howSmall = html`<div role="group" aria-label="How to make it smaller" class="chips">
      ${[[false, 'Choose the quality'], [true, 'Under a size']].map(([v, label]) => html`<button key=${label} type="button" class="chip" aria-pressed=${st.bySize === v} onClick=${() => this.setState({ bySize: v })}>${label}</button>`)}
    </div>`;
    const targetPicker = how => html`<div class="ctl"><span class="field-label" id="tgt-l">Get each file under</span>
        <div role="group" aria-labelledby="tgt-l" class="chips">
          ${T.SIZE_PRESETS.map(n => html`<button key=${n} type="button" class="chip" aria-pressed=${st.targetKb === n} onClick=${() => this.setState({ targetKb: n })}>${T.sizeLabel(n)}</button>`)}
        </div></div>
      <label class="ctl set-num"><span class="field-label">Or type a size in MB</span>
        <input class="text-in" type="number" min="0.02" max="500" step="0.1" value=${st.targetKb / 1000}
          onChange=${e => { const v = Math.round(+e.target.value * 1000); if (v >= 20 && v <= 500000) this.setState({ targetKb: v }); else e.target.value = st.targetKb / 1000; }} /></label>
      <div class="info muted">${how} If it can't get that small, FileMill says so. Common limits: forms and job sites 2 MB, email 10 MB.</div>`;
    const trimCount = targets.filter(f => f.alpha).length;
    const toolGo = id => () => { this.setState({ act: 'edit', tool: id, step: n ? 2 : 1, view: null }); toTop(); };

    const setRename = p => this.setState(s => ({ rename: { ...s.rename, ...p } }));
    const setProtect = p => this.setState(s => ({ protect: { ...s.protect, ...p } }));
    const protectFile = targets.find(f => T.isPdf(f) && f.thumb), protectThumb = protectFile && protectFile.thumb;
    const pdfs = targets.filter(T.isPdf), oIdx = pdfs.length ? st.prev % pdfs.length : 0, of = pdfs[oIdx], o = of && st.org[of.id];
    let organizer = null;
    if (tool && tool.id === 'pages' && of) {
      const pages = (o && o.pages) || [], sel = (o && o.sel) || [], hist = (o && o.hist) || [], none = !sel.length;
      const setSel = next => this.setOrg(of.id, { sel: next });
      const toggle = num => setSel(sel.includes(num) ? sel.filter(x => x !== num) : [...sel, num]);
      // Moves play with FLIP (FM-120): every page slides from where it was to where it is now.
      const push = (next, extra) => M.flip(this.orgGrid, '.pg', () => new Promise(r => this.orgPush(of.id, next, extra, r)));
      const rotate = () => this.orgPush(of.id, pages.map(p => sel.includes(p.n) ? { ...p, rot: (p.rot + 90) % 360 } : p));
      const remove = () => { if (none || sel.length >= pages.length) return; push(pages.filter(p => !sel.includes(p.n)), { sel: [] }); };
      const undo = () => hist.length && M.flip(this.orgGrid, '.pg', () => new Promise(r => this.setState(s => ({ org: { ...s.org, [of.id]: { ...s.org[of.id], pages: hist[hist.length - 1], hist: hist.slice(0, -1), sel: [] } } }), r)));
      // Move the selected pages one place earlier or later, keeping their order (for keyboard users and anyone who finds dragging hard).
      const shift = by => {
        const next = [...pages], idx = next.map((p, i) => sel.includes(p.n) ? i : -1).filter(i => i >= 0);
        if (!idx.length || (by < 0 ? idx[0] === 0 : idx[idx.length - 1] === next.length - 1)) return;
        for (const i of by < 0 ? idx : [...idx].reverse()) [next[i], next[i + by]] = [next[i + by], next[i]];
        push(next);
      };
      const drop = to => e => {
        e.preventDefault(); const from = this.pgDrag; this.pgDrag = null;
        if (from == null || from === to) return;
        const next = [...pages], [moved] = next.splice(from, 1); next.splice(to, 0, moved); push(next);
      };
      const status = o && o.loading ? 'Reading pages…' : sel.length ? `${sel.length} selected` : `${pages.length} pages · click to select, drag to reorder`;
      const all = sel.length >= pages.length;
      organizer = html`<div class="tool-panel">
        ${o && o.err ? html`<div role="alert" class="warn">${of.name}: ${o.err}</div>` : html`
        <div class="org-bar">
          <span class="org-status" aria-live="polite">${status}</span>
          <span class="chips">
            <button type="button" class="chip" disabled=${none} onClick=${rotate}>Rotate</button>
            <button type="button" class="chip" disabled=${none} onClick=${() => shift(-1)} aria-label="Move earlier">Earlier</button>
            <button type="button" class="chip" disabled=${none} onClick=${() => shift(1)} aria-label="Move later">Later</button>
            <button type="button" class="chip is-danger" disabled=${none || all} onClick=${remove} title=${all ? 'A PDF needs at least one page' : undefined}>Delete</button>
            <button type="button" class="chip" disabled=${!hist.length} onClick=${undo}>Undo</button>
          </span>
        </div>
        <div ref=${el => (this.orgGrid = el)} class="org-grid" role="group" aria-label=${`Pages of ${of.name}`}>
          ${pages.map((p, i) => { const t = o.thumbs[p.n - 1], on = sel.includes(p.n);
            return html`<button key=${p.n} data-k=${p.n} type="button" class="pg" aria-pressed=${on} aria-label=${`Page ${p.n}${p.rot ? `, turned ${p.rot}°` : ''}${on ? ', selected' : ''}`}
              draggable="true" onDragStart=${() => { this.pgDrag = i; }} onDragOver=${e => e.preventDefault()} onDrop=${drop(i)} onClick=${() => toggle(p.n)}>
              <span class="pg-paper"><img src=${t.thumb} alt="" draggable="false" style=${`aspect-ratio:${t.w} / ${t.h};${t.w >= t.h ? 'width' : 'height'}:100%;transform:rotate(${p.rot}deg)`} /></span>
              <span class="pg-label">${p.n}</span>
            </button>`; })}
        </div>`}
        ${pdfs.length > 1 && html`<div class="crop-foot"><span class="tnum">${of.name}</span><span class="pager">
          <button type="button" class="sq small" aria-label="Previous PDF" onClick=${() => this.setState({ prev: (oIdx - 1 + pdfs.length) % pdfs.length })}><${Icon} d=${P.chevL} size=${16} sw=${2.25} /></button>
          <span class="pager-label">${oIdx + 1} of ${pdfs.length}</span>
          <button type="button" class="sq small" aria-label="Next PDF" onClick=${() => this.setState({ prev: (oIdx + 1) % pdfs.length })}><${Icon} d=${P.chevR} size=${16} sw=${2.25} /></button>
        </span></div>`}
      </div>`;
    }

    // Lasso cut-out (mock 5a): one outline per picture, drawn freehand or point by point, in fractions of the picture.
    let cutter = null;
    if (tool && tool.id === 'cutout' && pf) {
      const co = st.cutOpts, c = { pts: [], closed: false, seeds: [], extra: [], draft: null, ...st.cut[pf.id] }, lv = st.cutLive && st.cutLive.id === pf.id ? st.cutLive : null;
      const has = c.closed || c.seeds.length > 0, preview = st.cutView && has;
      // Combining selections (FM-084): New, Add, Subtract or Intersect, or Shift / Alt / Shift+Alt while starting an outline.
      const opOf = e => !has || co.mode === 'wand' ? 'new' : e.shiftKey && e.altKey ? 'intersect' : e.shiftKey ? 'add' : e.altKey ? 'subtract' : st.cutOp;
      const live = lv && lv.op === 'new' ? lv.pts : null, liveExtra = lv && lv.op !== 'new' ? lv : null;
      const pts = live || c.pts;
      const wnd = this.wandPreview(pf, c.seeds, co.tolerance, co.mode === 'plain');
      // The outline and the wand's clicks are kept separately; setCut changes the outline only.
      const setCut = next => { this.cutLive = null; this.setState(s => ({ cutLive: null, cut: { ...s.cut, [pf.id]: { seeds: [], ...s.cut[pf.id], ...next } } })); };
      const setSeeds = seeds => this.setState(s => ({ cut: { ...s.cut, [pf.id]: { pts: [], closed: false, ...s.cut[pf.id], seeds } } }));
      const setOpts = o => this.setState(s => ({ cutOpts: { ...s.cutOpts, ...o } }));
      const at = e => { const r = this.cutStage.getBoundingClientRect(); return [Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1), Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1)]; };
      const px = (a, b) => { const r = this.cutStage.getBoundingClientRect(); return Math.hypot((a[0] - b[0]) * r.width, (a[1] - b[1]) * r.height); };
      // Like the redaction boxes, the outline being drawn lives on `this` too: pointer events outrun renders.
      const down = e => {
        if (e.button || preview) return;
        const p = at(e);
        if (co.mode === 'plain') { setSeeds([p.map(v => +v.toFixed(5))]); return; }   // one background colour; a new click replaces it
        if (co.mode === 'wand') { if (c.seeds.length < 20) setSeeds([...c.seeds, p.map(v => +v.toFixed(5))]); return; }
        const op = opOf(e);
        if (co.mode === 'free') { e.currentTarget.setPointerCapture(e.pointerId); this.cutLive = { id: pf.id, pts: [p], op }; this.setState({ cutLive: this.cutLive }); return; }
        if (op !== 'new' || c.draft) {
          const dr = c.draft || { op, pts: [] };
          if (dr.pts.length > 2 && px(p, dr.pts[0]) < 12) return setCut({ draft: null, extra: [...c.extra, { op: dr.op, points: dr.pts }] });
          if (dr.pts.length && px(p, dr.pts[dr.pts.length - 1]) < 4) return;
          return setCut({ draft: { op: dr.op, pts: [...dr.pts, p.map(v => +v.toFixed(5))] } });
        }
        if (c.closed) return;
        if (c.pts.length > 2 && px(p, c.pts[0]) < 12) return setCut({ pts: c.pts, closed: true });
        if (c.pts.length && px(p, c.pts[c.pts.length - 1]) < 4) return; // the second click of a double-click
        setCut({ pts: [...c.pts, p.map(v => +v.toFixed(5))], closed: false });
      };
      const move = e => {
        const l = this.cutLive; if (!l) return;
        const p = at(e); if (px(p, l.pts[l.pts.length - 1]) < 3) return;
        this.cutLive = { ...l, pts: [...l.pts, p] }; this.setState({ cutLive: this.cutLive });
      };
      const up = () => {
        const l = this.cutLive; if (!l) return;
        if (l.op !== 'new') return setCut(l.pts.length > 4 ? { extra: [...c.extra, { op: l.op, points: T.smoothOutline(l.pts) }] } : {});
        setCut(l.pts.length > 4 ? { pts: T.smoothOutline(l.pts), closed: true, extra: [] } : { pts: [], closed: false, extra: [] });
      };
      const key = e => {
        if (e.key === 'Escape' && c.draft) { e.preventDefault(); setCut({ draft: null }); }
        else if (e.key === 'Escape') { e.preventDefault(); setCut({ pts: [], closed: false, seeds: [], extra: [], draft: null }); }
        else if (e.key === 'Backspace' && c.draft) { e.preventDefault(); setCut({ draft: c.draft.pts.length > 1 ? { ...c.draft, pts: c.draft.pts.slice(0, -1) } : null }); }
        else if (e.key === 'Enter' && c.draft && c.draft.pts.length > 2) { e.preventDefault(); setCut({ draft: null, extra: [...c.extra, { op: c.draft.op, points: c.draft.pts }] }); }
        else if (e.key === 'Backspace' && co.mode === 'wand' && c.seeds.length) { e.preventDefault(); setSeeds(c.seeds.slice(0, -1)); }
        else if (e.key === 'Backspace' && co.mode === 'poly' && c.pts.length) { e.preventDefault(); setCut({ pts: c.pts.slice(0, -1), closed: false }); }
        else if (e.key === 'Enter' && co.mode === 'poly' && c.pts.length > 2) { e.preventDefault(); setCut({ pts: c.pts, closed: true }); }
      };
      const d = pts.length ? `M${pts.map(q => `${(q[0] * W).toFixed(1)} ${(q[1] * H).toFixed(1)}`).join('L')}${c.closed && !live ? 'Z' : ''}` : '';
      const hint = preview ? 'Preview · transparent areas show as a checkerboard' : co.mode === 'plain' ? (c.seeds.length ? 'Click again to pick a different background colour' : 'Click the background colour') : co.mode === 'wand' ? (c.seeds.length ? 'Click another area to add it' : 'Click a plain area, like the sky or a wall')
        : c.closed && !live ? 'Selection closed · preview or cut out' : co.mode === 'free' ? 'Drag around the part to keep'
        : c.pts.length ? 'Click the first point or double-click to close' : 'Click to place the first point';
      const softPx = co.feather; // full-resolution pixels; the SVG below works in those units too
      const dOf = (q, close = true) => q.length ? `M${q.map(v => `${(v[0] * W).toFixed(1)} ${(v[1] * H).toFixed(1)}`).join('L')}${close ? 'Z' : ''}` : '';
      // The selection as mask shapes: `on` where it's selected, `off` elsewhere (colours, or the wand's matching images).
      const sel = (on, off, wImg) => html`
        ${c.closed && html`<path d=${d} fill=${on} />`}
        ${wImg && html`<image href=${wImg} width=${W} height=${H} preserveAspectRatio="none" />`}
        ${c.extra.map((s, i) => s.op === 'intersect' ? html`<path key=${i} d=${`M0 0H${W}V${H}H0Z ${dOf(s.points)}`} fill-rule="evenodd" fill=${off} />` : html`<path key=${i} d=${dOf(s.points)} fill=${s.op === 'add' ? on : off} />`)}`;
      const opNames = { new: 'New', add: 'Add', subtract: 'Subtract', intersect: 'Intersect' };
      cutter = html`<div class="tool-panel">
        <div class="cut">
          <div class="ws-canvas"><div ref=${el => (this.cutStage = el)} class=${`cut-stage${preview && co.background === 'white' ? ' is-white' : ''}`} style=${`width:min(100%, ${Math.round(340 * W / H)}px);aspect-ratio:${W} / ${H};--ar:${(W / H).toFixed(4)}`}
            onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${() => { this.cutLive = null; this.setState({ cutLive: null }); }}
            onDblClick=${() => co.mode === 'poly' && c.pts.length > 2 && !c.closed && setCut({ pts: c.pts, closed: true })} onKeyDown=${key}
            tabindex="0" role="group" aria-label=${`Picture to cut out: ${pf.name}. ${co.mode === 'free' ? 'Drag around the part to keep.' : 'Click corner by corner; Enter or a click on the first point closes the outline, Backspace removes the last point.'} Escape clears.`}>
            ${pf.thumb && !preview && html`<img src=${pf.thumb} alt="" draggable="false" />`}
            <svg viewBox=${`0 0 ${W} ${H}`} aria-hidden="true">
              <defs>
                <filter id="fm-cut-soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation=${softPx} /></filter>
                <mask id="fm-cut-mask" maskUnits="userSpaceOnUse" x="0" y="0" width=${W} height=${H}>
                  <rect width=${W} height=${H} fill=${co.keep === 'out' ? '#fff' : '#000'} />
                  <g filter=${softPx ? 'url(#fm-cut-soft)' : undefined}>
                    ${co.keep === 'out' ? sel('#000', '#fff', wnd && wnd.black) : sel('#fff', '#000', wnd && wnd.white)}
                  </g>
                </mask>
                <mask id="fm-cut-dim" maskUnits="userSpaceOnUse" x="0" y="0" width=${W} height=${H}>
                  <rect width=${W} height=${H} fill=${co.keep === 'out' ? '#000' : '#fff'} />
                  ${co.keep === 'out' ? sel('#fff', '#000', null) : sel('#000', '#fff', null)}
                </mask>
              </defs>
              ${preview ? html`<image href=${pf.thumb} width=${W} height=${H} preserveAspectRatio="none" mask="url(#fm-cut-mask)" />` : html`
                ${c.closed && !live && !c.seeds.length && html`<rect width=${W} height=${H} class="cut-dim" mask="url(#fm-cut-dim)" />`}
                ${c.extra.map((s, i) => html`<path key=${`x${i}`} d=${dOf(s.points)} class=${`cut-line is-${s.op}`} />`)}
                ${(liveExtra || c.draft) && html`<path d=${dOf((liveExtra || c.draft).pts, false)} class=${`cut-line is-${(liveExtra || c.draft).op}`} /><path d=${dOf((liveExtra || c.draft).pts, false)} class="cut-ants" />`}
                ${wnd && c.seeds.length > 0 && html`<image href=${wnd.tint} width=${W} height=${H} preserveAspectRatio="none" />`}
                <path d=${d} class="cut-line" />
                <path d=${d} class="cut-ants" />`}
            </svg>
            ${!preview && c.seeds.map((q, i) => html`<span key=${`w${i}`} class="cut-seed" style=${`left:${q[0] * 100}%;top:${q[1] * 100}%`}></span>`)}
            ${co.mode === 'poly' && !preview && c.pts.map((q, i) => html`<span key=${i} class=${`cut-dot${i === 0 && c.pts.length > 2 && !c.closed ? ' is-first' : ''}`} style=${`left:${q[0] * 100}%;top:${q[1] * 100}%`}></span>`)}
            ${co.mode === 'poly' && !preview && c.draft && c.draft.pts.map((q, i) => html`<span key=${`d${i}`} class=${`cut-dot${i === 0 && c.draft.pts.length > 2 ? ' is-first' : ''}`} style=${`left:${q[0] * 100}%;top:${q[1] * 100}%`}></span>`)}
            <span class="cut-hint">${hint}</span>
          </div></div>
          <div class="cut-side">
            <div class="ctl"><span class="field-label">Tool</span>
              <div role="group" aria-label="Selection tool" class="seg-grid">
                ${[['free', 'Freehand'], ['poly', 'Points'], ['wand', 'Magic wand'], ['plain', 'Plain background']].map(([id, label]) => html`<button key=${id} type="button" class="chip" aria-pressed=${co.mode === id}
                  onClick=${() => { if (co.mode !== id) { setOpts({ mode: id }); if (!c.closed || id === 'plain' || co.mode === 'plain') setCut({ pts: [], closed: false, seeds: [], extra: [] }); } }}>${label}</button>`)}
              </div></div>
            ${has && co.mode !== 'wand' && html`<div class="ctl"><span class="field-label">Next outline</span>
              <div role="group" aria-label="Next outline" class="seg-grid">
                ${Object.entries(opNames).map(([id, label]) => html`<button key=${id} type="button" class="chip" aria-pressed=${st.cutOp === id} onClick=${() => this.setState({ cutOp: id })}>${label}</button>`)}
              </div>
              <span class="rd-hint">Or hold Shift to add, Alt to subtract, Shift+Alt to intersect.${c.extra.length ? ` ${c.extra.length} more outline${c.extra.length === 1 ? '' : 's'} combined.` : ''}</span></div>`}
            ${co.mode === 'plain' && html`<p class="rd-hint">For logos and product photos on white, black or one colour: click the background. Everything that colour goes, including inside letters.</p>`}
            ${(co.mode === 'wand' || co.mode === 'plain') && html`<label class="ctl">
              <span class="q-head"><span>Tolerance · ${co.tolerance}</span><span>${co.tolerance < 20 ? 'Exact colour' : co.tolerance < 50 ? 'Similar colours' : 'Broad'}</span></span>
              <input class="range" type="range" min="0" max="100" value=${co.tolerance} onInput=${e => setOpts({ tolerance: +e.target.value })} />
            </label>`}
            ${co.mode !== 'plain' && html`<div class="ctl"><span class="field-label">Keep</span>
              <div role="group" aria-label="Keep" class="seg-grid">
                ${[['in', 'Inside'], ['out', 'Outside']].map(([id, label]) => html`<button key=${id} type="button" class="chip" aria-pressed=${co.keep === id} onClick=${() => setOpts({ keep: id })}>${label}</button>`)}
              </div></div>`}
            <label class="ctl">
              <span class="q-head"><span>Soft edge · ${co.feather} px</span><span>${co.feather ? 'Feathered' : 'Sharp'}</span></span>
              <input class="range" type="range" min="0" max="10" value=${co.feather} onInput=${e => setOpts({ feather: +e.target.value })} />
            </label>
            <div class="ctl"><span class="field-label">Background</span>
              <div role="group" aria-label="Background" class="seg-grid">
                ${[['transparent', 'See-through'], ['white', 'White']].map(([id, label]) => html`<button key=${id} type="button" class="chip" aria-pressed=${co.background === id} onClick=${() => setOpts({ background: id })}>${label}</button>`)}
              </div></div>
            <button type="button" class="btn-sec" disabled=${!has} onClick=${() => this.setState({ cutView: !st.cutView })}>${preview ? 'Back to selection' : 'Preview cut-out'}</button>
            <button type="button" class="link-btn" disabled=${!c.pts.length && !c.seeds.length} onClick=${() => { setCut({ pts: [], closed: false, seeds: [], extra: [], draft: null }); this.setState({ cutView: false }); }}>Clear selection</button>
          </div>
        </div>
        <div class="crop-foot">
          <span class="tnum">${m > 1 ? `${cutDone} of ${m} pictures have an outline` : has ? `Saves a full-resolution ${co.background === 'white' ? 'JPG' : 'PNG'} ${co.keep === 'in' ? 'trimmed to what you keep' : 'of the whole picture'}` : 'Draw an outline to continue'}</span>
          ${targets.length > 1 && html`<span class="pager">
            <button type="button" class="sq small" aria-label="Previous file" onClick=${() => this.setState({ prev: (pIdx - 1 + targets.length) % targets.length })}><${Icon} d=${P.chevL} size=${16} sw=${2.25} /></button>
            <span class="pager-label">${pIdx + 1} of ${targets.length}</span>
            <button type="button" class="sq small" aria-label="Next file" onClick=${() => this.setState({ prev: (pIdx + 1) % targets.length })}><${Icon} d=${P.chevR} size=${16} sw=${2.25} /></button>
          </span>`}
        </div>
      </div>`;
    }

    // Sign a PDF (FM-117, mock "FileMill Sign a PDF"): make a signature, then place it (and initials, a date or a note).
    // Blur or pixelate part of a picture (FM-106): boxes drawn on the picture, per file, like Redact's.
    let blurrer = null;
    if (tool && tool.id === 'blur' && pf) {
      const boxes = st.blurBoxes[pf.id] || [], done = targets.filter(f => (st.blurBoxes[f.id] || []).length).length;
      const at = e => { const r = this.blurStage.getBoundingClientRect(); return [Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1), Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1)]; };
      const setBoxes = list => this.setState(s => ({ blurBoxes: { ...s.blurBoxes, [pf.id]: list } }));
      const bDown = e => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); this.blurDraw = [p[0], p[1], p[0], p[1]]; this.setState({ blurDraw: this.blurDraw }); };
      const bMove = e => { if (this.blurDraw) { const p = at(e); this.blurDraw = [this.blurDraw[0], this.blurDraw[1], p[0], p[1]]; this.setState({ blurDraw: this.blurDraw }); } };
      const bUp = e => {
        const d = this.blurDraw; if (!d) return;
        const p = at(e), b = { x0: Math.min(d[0], p[0]), y0: Math.min(d[1], p[1]), x1: Math.max(d[0], p[0]), y1: Math.max(d[1], p[1]) };
        this.blurDraw = null; this.setState({ blurDraw: null });
        if (b.x1 - b.x0 > 0.01 && b.y1 - b.y0 > 0.01 && boxes.length < 50) setBoxes([...(st.blurBoxes[pf.id] || []), Object.fromEntries(Object.entries(b).map(([k, v]) => [k, +v.toFixed(5)]))]);
      };
      const pos = b => `left:${b.x0 * 100}%;top:${b.y0 * 100}%;width:${(b.x1 - b.x0) * 100}%;height:${(b.y1 - b.y0) * 100}%`;
      const dr = st.blurDraw && { x0: Math.min(st.blurDraw[0], st.blurDraw[2]), y0: Math.min(st.blurDraw[1], st.blurDraw[3]), x1: Math.max(st.blurDraw[0], st.blurDraw[2]), y1: Math.max(st.blurDraw[1], st.blurDraw[3]) };
      blurrer = html`<div class="tool-panel">
        <div class="ws-opts"><div role="group" aria-label="How to hide it" class="seg-grid three">${T.BLUR_STYLES.map(([id, label]) => html`<button key=${id} type="button" class="chip" aria-pressed=${st.blurStyle === id} onClick=${() => this.setState({ blurStyle: id })}>${label}</button>`)}</div>
        <div class="info muted">The pixels are changed for good in the new copy, and the photo's camera and location details are removed. Only pictures with something marked are changed.</div></div>
        <div class="ws-canvas"><div ref=${el => (this.blurStage = el)} class=${`bl-stage is-${st.blurStyle}`} style=${`width:min(100%, ${Math.round(380 * W / H)}px);aspect-ratio:${W} / ${H};--ar:${(W / H).toFixed(4)}`}
          onPointerDown=${bDown} onPointerMove=${bMove} onPointerUp=${bUp} onPointerCancel=${() => { this.blurDraw = null; this.setState({ blurDraw: null }); }}
          role="group" aria-label=${`${pf.name}. Drag over a face, number plate or detail to hide it; select a box to remove it.`}>
          ${pf.thumb && html`<img src=${pf.thumb} alt="" draggable="false" />`}
          ${boxes.map((b, i) => html`<button key=${`${i}:${b.x0}:${b.y0}`} type="button" class="bl-box" style=${pos(b)} aria-label=${`Hidden area ${i + 1}. Select to remove it.`} title="Select to remove"
            onPointerDown=${e => e.stopPropagation()} onClick=${() => setBoxes(boxes.filter(x => x !== b))}></button>`)}
          ${dr && html`<span class="bl-box is-drawing" aria-hidden="true" style=${pos(dr)}></span>`}
        </div></div>
        <div class="crop-foot">
          <span class="tnum">${boxes.length ? `${boxes.length} area${boxes.length === 1 ? '' : 's'} to ${st.blurStyle === 'box' ? 'cover' : st.blurStyle}${m > 1 ? ` · ${done} of ${m} pictures marked` : ''}` : 'Drag over what to hide'}</span>
          ${targets.length > 1 && html`<span class="pager">
            <button type="button" class="sq small" aria-label="Previous file" onClick=${() => this.setState({ prev: (pIdx - 1 + targets.length) % targets.length })}><${Icon} d=${P.chevL} size=${16} sw=${2.25} /></button>
            <span class="pager-label">${pIdx + 1} of ${targets.length}</span>
            <button type="button" class="sq small" aria-label="Next file" onClick=${() => this.setState({ prev: (pIdx + 1) % targets.length })}><${Icon} d=${P.chevR} size=${16} sw=${2.25} /></button>
          </span>`}
        </div>
      </div>`;
    }

    // Before/after preview for Compress and Resize (FM-111), kept in step with the settings by componentDidUpdate.
    const pvw = st.tlPrev, pvwOn = tool && (tool.id === 'compress' || tool.id === 'resize') && pf;
    const previewBox = pvwOn && html`<div class="tl-prev" aria-live="polite">
      ${!pvw || pvw.key !== this.previewKey() ? html`<div class="cmp is-loading"><span class="muted">Making a preview…</span></div>`
      : pvw.none ? html`<div class="info muted">No preview for ${pf.name}: this browser can't open it. The server will still ${tool.id === 'resize' ? 'resize' : 'compress'} it.</div>`
      : pvw.err ? html`<div class="info muted">No preview: ${pvw.err}</div>`
      : html`<div class="cmp tl-cmp" style=${`aspect-ratio:${pvw.w} / ${pvw.h}`}>
          <img src=${pvw.after} alt=${`${pf.name}, detail after ${tool.id === 'resize' ? 'resizing' : 'compressing'}`} draggable="false" />
          <span class="cmp-before" style=${`clip-path:inset(0 ${100 - st.tlSplit}% 0 0)`}><img src=${pvw.before} alt="" draggable="false" /></span>
          <span class="cmp-line" aria-hidden="true" style=${`left:${st.tlSplit}%`}></span>
          <span class="cmp-tag is-left" aria-hidden="true">Original</span><span class="cmp-tag is-right" aria-hidden="true">${tool.id === 'resize' ? 'Resized' : 'Compressed'}</span>
        </div>
        <input class="range" type="range" min="0" max="100" value=${st.tlSplit} aria-label="Before and after divider" onInput=${e => this.setState({ tlSplit: +e.target.value })} />
        <div class="tl-sizes"><strong class="tnum">${pvw.same ? `${kb(pvw.inBytes)} · stays as it is` : `${kb(pvw.inBytes)} → ${kb(pvw.outBytes)}`}</strong>
          <span class="muted">Detail from the middle of ${pf.name}, at full size. Made in this browser, so the saved file can differ a little.</span></div>`}
    </div>`;

    // Text recognition (FM-059, FM-112): the languages the server has, picked here; the result note says to check names and numbers.
    const LANG_NAMES = { eng: 'English', deu: 'German', fra: 'French', spa: 'Spanish', ita: 'Italian', por: 'Portuguese', nld: 'Dutch', pol: 'Polish', swe: 'Swedish', dan: 'Danish', nor: 'Norwegian', fin: 'Finnish', ces: 'Czech', ron: 'Romanian', tur: 'Turkish', ukr: 'Ukrainian', rus: 'Russian', ara: 'Arabic', chi_sim: 'Chinese (simplified)', jpn: 'Japanese', kor: 'Korean', hin: 'Hindi', vie: 'Vietnamese' };
    const ocrPanel = tool && (tool.id === 'ocr' || tool.id === 'text') && html`<div class="tool-panel tight">
      ${st.ocrLangsAll.length > 1 && html`<div class="ctl"><span class="field-label">Language of the text</span>
        <div role="group" aria-label="Language of the text" class="chips">${st.ocrLangsAll.map(l => html`<button key=${l} type="button" class="chip" aria-pressed=${st.ocrLangs.includes(l)}
          onClick=${() => this.setState(s => ({ ocrLangs: s.ocrLangs.includes(l) ? (s.ocrLangs.length > 1 ? s.ocrLangs.filter(x => x !== l) : s.ocrLangs) : [...s.ocrLangs, l] }))}>${LANG_NAMES[l] || l}</button>`)}</div>
        <span class="rd-hint">Pick every language in the document. Fewer is faster and more accurate.</span></div>`}
      <div class="info muted">${tool.id === 'ocr'
        ? 'Adds an invisible layer of text over scanned pages, so you can search, select and copy it. The pages look the same; pages that already have text are left as they are. Pictures become a one-page PDF.'
        : 'Reads the text in pictures and scanned pages. It appears on the next step to copy, and as a .txt file. Text recognition can misread names and numbers, so check them.'}</div>
    </div>`;

    let signer = null;
    const sf = tool && tool.id === 'sign' ? of : null, sd = sf && st.sgDoc[sf.id], sg = st.sg;
    if (sf) {
      const pages = (sd && sd.pages) || [], pi = sd ? Math.min(sd.page || 0, Math.max(pages.length - 1, 0)) : 0, pg = pages[pi];
      const items = (sd && sd.items) || [], onPage = items.filter(it => it.page === pi + 1), selIt = items.find(it => it.id === st.sgSel);
      const placing = sg.stage === 'place' && !!sg.sig, ready = this.signReady();
      const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, used = new Set(items.map(it => it.page)).size;
      const toPage = i => { this.setSgDoc(sf.id, { page: Math.min(Math.max(i, 0), pages.length - 1) }); this.setState({ sgSel: null }); };
      const fit = (txt, a, h) => `min(${h}cqh, ${Math.round(92 / Math.max(txt.length, 2) / a)}cqw)`;
      const box = it => {
        const sel = placing && st.sgSel === it.id, url = it.type === 'signature' ? sg.sig && sg.sig.url : it.type === 'initials' ? it.url : null;
        return html`<div key=${it.id} data-pl=${it.id} class=${`sg-item${sel ? ' is-sel' : ''}${placing ? ' is-live' : ''}${it.id === this.sgFresh ? ' is-new' : ''}`} tabIndex=${placing ? 0 : -1} role="button" aria-pressed=${sel}
          aria-label=${`${T.SIGN_LABEL[it.type]} on page ${it.page}. Arrow keys move it, Alt and arrow keys resize it, Delete removes it.`}
          style=${`left:${it.x}%;top:${it.y}%;width:${it.w}%;height:${it.h}%`}
          onPointerDown=${e => this.signGrab(e, sf, it, 'move')} onKeyDown=${e => this.signKey(e, sf, it)} onFocus=${() => placing && st.sgSel !== it.id && this.setState({ sgSel: it.id })}>
          ${url ? html`<img src=${url} alt="" draggable="false" />` : html`<span class="sg-text" style=${`font-size:${fit(it.text || ' ', .6, 60)}`}>${it.text}</span>`}
          ${sel && html`<span class="sg-tag" aria-hidden="true">${T.SIGN_LABEL[it.type]}</span><span class="sg-handle" aria-hidden="true" onPointerDown=${e => this.signGrab(e, sf, it, 'resize')}></span>`}
        </div>`;
      };
      const sigName = sg.name.trim(), font = T.SIGN_FONTS[sg.font];
      const make = html`<div class="sg-stage">
        <div class="sg-intro"><h3>Make your signature</h3><p>Draw it, type it, or upload a picture of it.</p></div>
        <div role="tablist" aria-label="How to make it" class="seg three">
          <span class="seg-thumb" aria-hidden="true" style=${`transform:translateX(${['draw', 'type', 'upload'].indexOf(sg.tab) * 100}%)`}></span>
          ${[['draw', 'Draw'], ['type', 'Type'], ['upload', 'Upload']].map(([id, label]) => html`<button key=${id} type="button" role="tab" class="seg-btn" aria-selected=${sg.tab === id} onClick=${() => this.setSg({ tab: id })}>${label}</button>`)}
        </div>
        ${sg.tab === 'draw' && html`<div role="tabpanel" aria-label="Draw" class="sg-panel">
          <div class="sg-pad-wrap"><div class="sg-pad">
            <span class="sg-line" aria-hidden="true"></span><span class="sg-x" aria-hidden="true">×</span>
            ${sg.drawEmpty && html`<span class="sg-pad-hint" aria-hidden="true">Sign here with your mouse or trackpad</span>`}
            <canvas ref=${this.padRef} aria-label="Signature pad" onPointerDown=${this.padDown} onPointerMove=${this.padMove} onPointerUp=${this.padUp} onPointerCancel=${this.padUp}></canvas>
          </div></div>
          <div class="sg-row-end"><button type="button" class="chip" disabled=${sg.drawEmpty} onClick=${this.clearPad}>Clear</button></div>
        </div>`}
        ${sg.tab === 'type' && html`<div role="tabpanel" aria-label="Type" class="sg-panel">
          <label class="ctl"><span class="field-label">Your name</span>
            <input class="text-in" type="text" autocomplete="name" value=${sg.name} onInput=${e => this.setSg({ name: e.target.value })} /></label>
          <div role="radiogroup" aria-label="Handwriting style" class="sg-fonts">
            <span class="field-label">Pick a style</span>
            ${T.SIGN_FONTS.map((f, i) => html`<button key=${i} type="button" role="radio" class="sg-font" aria-checked=${sg.font === i} aria-label=${`Style ${i + 1}`} onClick=${() => this.setSg({ font: i })}>
              <span style=${`font-family:${f.ff};font-weight:${f.weight};font-size:${f.panel}px`}>${sigName || 'Your name'}</span></button>`)}
          </div>
        </div>`}
        ${sg.tab === 'upload' && html`<div role="tabpanel" aria-label="Upload" class="sg-panel">
          <input type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" tabIndex="-1" aria-hidden="true" ref=${el => (this.sgUpInput = el)} onChange=${e => { this.signUpload(e.target.files[0]); e.target.value = ''; }} />
          ${!sg.upUrl ? html`<button type="button" class=${`sg-drop${sg.upHover ? ' is-over' : ''}`} onClick=${() => this.sgUpInput && this.sgUpInput.click()}
              onDragOver=${e => { e.preventDefault(); e.stopPropagation(); if (!sg.upHover) this.setSg({ upHover: true }); }} onDragLeave=${() => this.setSg({ upHover: false })}
              onDrop=${e => { e.preventDefault(); e.stopPropagation(); this.setSg({ upHover: false }); this.signUpload(e.dataTransfer.files[0]); }}>
              <span class="sg-drop-icon"><${Icon} d=${P.upload} size=${22} /></span>
              <strong>Choose a picture of your signature</strong>
              <span>Or drop it here. Sign on plain white paper for the cleanest result.</span>
            </button>`
          : html`<div class="sg-up">
              <figure><div class="sg-up-box"><img src=${sg.upOrig} alt="Your picture" /></div><figcaption>Your picture</figcaption></figure>
              <figure><div class="sg-up-box is-clear"><img src=${sg.upUrl} alt="Your signature with the background removed" /></div><figcaption class="is-ok">✓ Background removed</figcaption></figure>
            </div>
            <div class="sg-row-between"><span class="muted">${sg.upName}</span><button type="button" class="chip" onClick=${() => this.sgUpInput && this.sgUpInput.click()}>Choose another</button></div>`}
          ${sg.upErr && html`<div role="alert" class="warn is-error">${sg.upErr}</div>`}
        </div>`}
        <label class="sg-remember">
          <input type="checkbox" checked=${sg.remember} onChange=${e => this.setSg({ remember: e.target.checked })} />
          <span><strong>Remember on this computer</strong><span>Anyone who uses this computer could use it too.</span></span>
        </label>
        <button type="button" class="btn-go sg-use" disabled=${!ready} onClick=${() => this.useSignature(sf)}>Use this signature</button>
        <span class="sg-sub">${ready ? 'Next you’ll place it on the page.' : { draw: 'Draw your signature on the pad first.', type: 'Type your name first.', upload: 'Choose a picture first.' }[sg.tab]}</span>
      </div>`;
      const place = sg.sig && html`<div class="sg-stage">
        <div class="sg-intro"><h3>Place it on the page</h3><p>Drag a box to move it. Drag its corner to resize it.</p></div>
        <div class="ctl"><span class="field-label">Your signature</span>
          <div class="sg-mine"><div class="sg-mine-box"><img src=${sg.sig.url} alt="Your signature" /></div>
            <button type="button" class="chip" onClick=${() => this.setSg({ stage: 'make' })}>Change</button></div></div>
        <div class="ctl"><span class="field-label">Add to page ${pi + 1}</span>
          <button type="button" class="sg-add" onClick=${() => this.signAdd(sf, 'signature')}><${Icon} d=${T.TOOLS.find(t => t.id === 'sign').icon} size=${18} />Add signature</button>
          <div class="sg-extras">${[['date', 'Date'], ['initials', 'Initials'], ['text', 'Text']].map(([k, label]) => html`<button key=${k} type="button" class="chip" onClick=${() => this.signAdd(sf, k)}>+ ${label}</button>`)}</div>
        </div>
        ${selIt && selIt.type !== 'signature' && html`<label class="ctl"><span class="field-label">${selIt.type === 'initials' ? 'Initials' : 'Text in the box'}</span>
          <input class="text-in" type="text" maxlength=${selIt.type === 'initials' ? 4 : 120} value=${selIt.text} onInput=${e => this.signText(sf, selIt, e.target.value)} /></label>`}
        <div class="ctl"><span class="field-label">Placed so far <span class="muted">· ${items.length}</span></span>
          ${!items.length && html`<p class="muted sg-none">Nothing placed yet.</p>`}
          <ul class="sg-rows">${[...items].sort((a, b) => a.page - b.page || a.id - b.id).map(it => html`<li key=${it.id} class=${st.sgSel === it.id ? 'is-sel' : ''}>
            <button type="button" class="sg-row" onClick=${() => { this.sgFocus = it.id; this.setSgDoc(sf.id, { page: it.page - 1 }); this.setState({ sgSel: it.id }); }}>
              <strong>${T.SIGN_LABEL[it.type]}</strong><span class="muted">Page ${it.page}</span></button>
            <button type="button" class="sq small" aria-label=${`Remove ${T.SIGN_LABEL[it.type].toLowerCase()} on page ${it.page}`} onClick=${() => this.signRemove(sf, it)}><${Icon} d=${P.x} size=${16} /></button>
          </li>`)}</ul>
        </div>
        <p class="sg-keys">Keyboard: select a box, then <kbd>← ↑ → ↓</kbd> moves it. Hold <kbd>Shift</kbd> to move further, <kbd>Alt</kbd> to resize. <kbd>Delete</kbd> removes it.</p>
      </div>`;
      signer = html`<div class="tool-panel">
        ${sd && sd.err ? html`<div role="alert" class="warn">${sf.name}: ${sd.err}</div>` : html`
        <div class="rd sg">
          <div class="rd-view">
            <div class="sg-head"><strong>${sf.name}</strong><span class="muted tnum">${!sd || sd.loading ? 'Reading the PDF…' : placing ? `${pl(items.length, 'item')} placed on ${pl(used, 'page')}` : `${pl(pages.length, 'page')} · preview`}</span></div>
            <div ref=${el => (this.sgPage = el)} class=${`rd-page sg-page${placing ? ' is-placing' : ''}`} style=${pg ? `aspect-ratio:${pg.w} / ${pg.h};width:min(100%, 460px, ${(70 * pg.w / pg.h).toFixed(2)}vh);--ar:${(pg.w / pg.h).toFixed(4)}` : ''}
              onPointerDown=${e => { if (placing && !e.target.closest('[data-pl]')) this.setState({ sgSel: null }); }} onPointerMove=${this.signMove} onPointerUp=${this.signDrop} onPointerCancel=${this.signDrop}
              role="group" aria-label=${pg ? `Page ${pi + 1} of ${sf.name}` : 'Reading the PDF'}>
              ${pg && html`<img src=${pg.image} alt="" draggable="false" />`}
              ${sg.sig && onPage.map(box)}
            </div>
            ${pages.length > 1 && html`<div class="crop-foot"><span class="pager">
              <button type="button" class="sq small" aria-label="Previous page" disabled=${pi === 0} onClick=${() => toPage(pi - 1)}><${Icon} d=${P.chevL} size=${16} sw=${2.25} /></button>
              <span class="pager-label" aria-live="polite">Page ${pi + 1} of ${pages.length}</span>
              <button type="button" class="sq small" aria-label="Next page" disabled=${pi === pages.length - 1} onClick=${() => toPage(pi + 1)}><${Icon} d=${P.chevR} size=${16} sw=${2.25} /></button>
            </span></div>
            <div role="group" aria-label="Pages" class="sg-thumbs">${pages.map((p, i) => { const its = sg.sig ? items.filter(it => it.page === i + 1) : [];
              return html`<button key=${i} type="button" class="sg-thumb" aria-current=${i === pi ? 'page' : undefined} aria-label=${`Page ${i + 1}${its.length ? `, ${pl(its.length, 'item')} placed` : ''}`} onClick=${() => toPage(i)}>
                <img src=${p.image} alt="" style=${`aspect-ratio:${p.w} / ${p.h}`} />${its.map(it => html`<span key=${it.id} aria-hidden="true" class="sg-mark" style=${`left:${it.x}%;top:${it.y}%;width:${it.w}%;height:${it.h}%`}></span>`)}
                <span class="sg-thumb-n" aria-hidden="true">${i + 1}</span></button>`; })}</div>`}
            <div class="sr-only" aria-live="polite">${st.sgLive}</div>
          </div>
          <div class="rd-side sg-side">
            <ol aria-label="Signing steps" class="sg-steps">
              ${[['make', 'Make'], ['place', 'Place']].map(([id, label], i) => html`<li key=${id}><button type="button" aria-current=${sg.stage === id ? 'step' : undefined} disabled=${id === 'place' && !sg.sig}
                onClick=${() => this.setSg({ stage: id })}><span class="sg-step-n">${i + 1}</span>${label}</button></li>`)}
            </ol>
            ${placing ? place : make}
          </div>
        </div>`}
        ${pdfs.length > 1 && html`<div class="crop-foot"><span class="tnum">${sf.name}</span><span class="pager">
          <button type="button" class="sq small" aria-label="Previous PDF" onClick=${() => this.setState({ prev: (oIdx - 1 + pdfs.length) % pdfs.length, sgSel: null })}><${Icon} d=${P.chevL} size=${16} sw=${2.25} /></button>
          <span class="pager-label">${oIdx + 1} of ${pdfs.length}</span>
          <button type="button" class="sq small" aria-label="Next PDF" onClick=${() => this.setState({ prev: (oIdx + 1) % pdfs.length, sgSel: null })}><${Icon} d=${P.chevR} size=${16} sw=${2.25} /></button>
        </span></div>
        <div class="info muted">Sign one PDF at a time; the arrows switch between them. Only PDFs with something placed are signed.</div>`}
      </div>`;
    }

    let redactor = null;
    const rf = tool && tool.id === 'redact' ? of : null, rd = rf && st.red[rf.id];
    if (rf) {
      const pages = (rd && rd.pages) || [], pi = rd ? Math.min(rd.page || 0, Math.max(pages.length - 1, 0)) : 0, pg = pages[pi];
      const shown = this.redactMarks(rf.id), onPage = shown.filter(mk => mk.page === pi + 1), drawn = rd && rd.boxes ? rd.boxes.filter(b => b.page === pi + 1) : [];
      const count = kind => rd && rd.marks ? rd.marks.filter(mk => mk.kind === kind).length : 0;
      const marked = this.redactBoxes(rf.id).length, scans = pages.map((p, i) => p.text ? 0 : i + 1).filter(Boolean);
      const at = e => { const r = this.redPage.getBoundingClientRect(); return [Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1), Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1)]; };
      // The box being drawn lives on `this` as well as in state: pointer events can arrive faster than renders.
      const dDown = e => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); this.redDraw = [p[0], p[1], p[0], p[1]]; this.setState({ redDraw: this.redDraw }); };
      const dMove = e => { if (this.redDraw) { const p = at(e); this.redDraw = [this.redDraw[0], this.redDraw[1], p[0], p[1]]; this.setState({ redDraw: this.redDraw }); } };
      const dUp = e => {
        const d = this.redDraw; if (!d) return;
        const p = at(e), rect = [Math.min(d[0], p[0]), Math.min(d[1], p[1]), Math.max(d[0], p[0]), Math.max(d[1], p[1])].map(v => +v.toFixed(5));
        this.redDraw = null; this.setState({ redDraw: null });
        if (rect[2] - rect[0] > 0.006 && rect[3] - rect[1] > 0.004) this.setState(s => ({ red: { ...s.red, [rf.id]: { ...s.red[rf.id], boxes: [...s.red[rf.id].boxes, { page: pi + 1, kind: 'box', rect }] } } }));
      };
      const pos = r => `left:${r[0] * 100}%;top:${r[1] * 100}%;width:${(r[2] - r[0]) * 100}%;height:${(r[3] - r[1]) * 100}%`;
      const what = { phone: 'Phone number', email: 'Email address', account: 'Account or ID number', name: 'Name', address: 'Postal address', date: 'Date', term: 'Word', box: 'Area you drew' };
      const toPage = i => this.setRed(rf.id, { page: (i + pages.length) % pages.length });
      const note = !rd || rd.loading ? 'Reading the PDF…' : marked ? `${marked} area${marked === 1 ? '' : 's'} marked${pdfs.length > 1 ? ' in this PDF' : ''}. Nothing is removed until you redact.` : 'Pick what to find, or drag over the page.';
      redactor = html`<div class="tool-panel">
        ${rd && rd.err ? html`<div role="alert" class="warn">${rf.name}: ${rd.err}</div>` : html`
        <div class="rd">
          <div class="rd-view">
            <div ref=${el => (this.redPage = el)} class="rd-page" style=${pg ? `aspect-ratio:${pg.w} / ${pg.h};width:min(100%, 460px, ${(70 * pg.w / pg.h).toFixed(2)}vh);--ar:${(pg.w / pg.h).toFixed(4)}` : ''}
              onPointerDown=${pg && dDown} onPointerMove=${dMove} onPointerUp=${dUp} onPointerCancel=${() => { this.redDraw = null; this.setState({ redDraw: null }); }}
              role="group" aria-label=${pg ? `Page ${pi + 1} of ${rf.name}. Drag to mark an area; select a mark to skip or remove it.` : 'Reading the PDF'}>
              ${pg && html`<img src=${pg.image} alt="" draggable="false" />`}
              ${onPage.map((mk, mi) => { const k = T.markKey(mk), off = !!rd.skip[k]; return html`<button key=${k} type="button" class=${`rd-mark${off ? ' is-off' : ''}`} style=${`${pos(mk.rect)};--i:${mi}`}
                aria-pressed=${!off} aria-label=${`${what[mk.kind]} “${mk.text}”: ${off ? 'skipped' : 'marked'}`} title=${off ? 'Skipped. Select to mark again.' : 'Marked. Select to skip.'}
                onPointerDown=${e => e.stopPropagation()} onClick=${() => this.setRed(rf.id, { skip: { ...rd.skip, [k]: !off } })}></button>`; })}
              ${drawn.map((b, i) => html`<button key=${`b${i}:${b.rect.join()}`} type="button" class="rd-mark is-drawn" style=${pos(b.rect)} aria-label="Area you drew. Select to remove it." title="Select to remove"
                onPointerDown=${e => e.stopPropagation()} onClick=${() => this.setRed(rf.id, { boxes: rd.boxes.filter(x => x !== b) })}></button>`)}
              ${st.redDraw && html`<span class="rd-mark is-drawing" aria-hidden="true" style=${pos([Math.min(st.redDraw[0], st.redDraw[2]), Math.min(st.redDraw[1], st.redDraw[3]), Math.max(st.redDraw[0], st.redDraw[2]), Math.max(st.redDraw[1], st.redDraw[3])])}></span>`}
            </div>
            ${pages.length > 1 && html`<div class="crop-foot"><span class="tnum">${pg && !pg.text ? 'Scanned page: drag over anything to hide' : `${onPage.length + drawn.length} on this page`}</span><span class="pager">
              <button type="button" class="sq small" aria-label="Previous page" onClick=${() => toPage(pi - 1)}><${Icon} d=${P.chevL} size=${16} sw=${2.25} /></button>
              <span class="pager-label">Page ${pi + 1} of ${pages.length}</span>
              <button type="button" class="sq small" aria-label="Next page" onClick=${() => toPage(pi + 1)}><${Icon} d=${P.chevR} size=${16} sw=${2.25} /></button>
            </span></div>`}
          </div>
          <div class="rd-side">
            <div class="ctl">
              <span class="field-label">Find and mark</span>
              ${T.REDACT_KINDS.map(([k, label]) => { const sug = T.REDACT_SUGGEST.includes(k), mine = rd && rd.marks ? rd.marks.filter(mk => mk.kind === k) : [], on = mine.filter(mk => !rd.skip[T.markKey(mk)]).length;
                return html`<button key=${k} type="button" class="rd-find" aria-pressed=${!!st.redKinds[k]} onClick=${() => this.redKind(k)}>
                <span class="rd-tick" aria-hidden="true">${st.redKinds[k] ? '✓' : ''}</span><span class="rd-find-label">${label}${sug && html`<span class="rd-sug">suggestions</span>`}</span><span class="rd-count tnum">${rd && rd.marks ? (sug && st.redKinds[k] ? `${on} of ${count(k)}` : `${count(k)} found`) : ''}</span></button>
                ${sug && st.redKinds[k] && mine.length > 0 && html`<span key=${`${k}-all`} class="rd-sug-row"><span class="rd-hint">Select each one on the page to mark it, or</span><button type="button" class="link-btn" onClick=${() => this.redMarkAll(rf.id, k, on < mine.length)}>${on < mine.length ? 'Mark all of this kind' : 'Skip all of this kind'}</button></span>`}`; })}
            </div>
            <form class="ctl" onSubmit=${e => { e.preventDefault(); this.findTerms(); }}>
              <label class="field-label" for="rd-terms">Names or words</label>
              <span class="rd-terms">
                <input id="rd-terms" class="text-in" type="text" autocomplete="off" spellcheck="false" placeholder="e.g. Jordan Mitchell, Acme" value=${st.redTerms} onInput=${e => this.setState({ redTerms: e.target.value })} />
                <button type="submit" class="chip" disabled=${st.redSearching}>${st.redSearching ? 'Finding…' : 'Find'}</button>
              </span>
              <span class="rd-hint">${st.redFound && rd && rd.marks ? `${count('term')} found for “${st.redFound}”` : 'Separate with commas. Any capitals.'}</span>
            </form>
            <span class="info muted">Or drag a box over anything on the page. Select a mark to skip it.</span>
            ${scans.length > 0 && html`<div class="warn">${scans.length === pages.length ? "This PDF is a scan, so finding can't read it"
              : scans.length === 1 ? `Page ${scans[0]} is a scan, so finding can't read it` : `Pages ${scans.slice(0, 6).join(', ')}${scans.length > 6 ? '…' : ''} are scans, so finding can't read them`}. Drag boxes over what to hide.</div>`}
            <div class=${`rd-note${marked ? ' is-marked' : ''}`} aria-live="polite">${note}</div>
          </div>
        </div>`}
        ${pdfs.length > 1 && html`<div class="crop-foot"><span class="tnum">${rf.name}</span><span class="pager">
          <button type="button" class="sq small" aria-label="Previous PDF" onClick=${() => this.setState({ prev: (oIdx - 1 + pdfs.length) % pdfs.length })}><${Icon} d=${P.chevL} size=${16} sw=${2.25} /></button>
          <span class="pager-label">${oIdx + 1} of ${pdfs.length}</span>
          <button type="button" class="sq small" aria-label="Next PDF" onClick=${() => this.setState({ prev: (oIdx + 1) % pdfs.length })}><${Icon} d=${P.chevR} size=${16} sw=${2.25} /></button>
        </span></div>`}
        <div class="info muted">Redacting really deletes the text, pictures and drawings under each mark, and clears the document's details, comments and attachments. Finding can miss things: check every page.</div>
      </div>`;
    }

    const needSignIn = st.mode === 'server' && st.auth !== 'off' && !st.user;
    const si = st.signIn, trialMode = st.auth === 'trial';
    const setSI = o => this.setState(s => ({ signIn: { ...s.signIn, ...o } }));
    const capsCheck = e => { const c = !!(e.getModifierState && e.getModifierState('CapsLock')); if (c !== !!si.caps) setSI({ caps: c }); };
    const hrs = st.limits && st.limits.session_hours;
    // Sign-in (mock "FileMill App Moments" §2): errors and the signed-out notice say what to do next.
    const signInCard = needSignIn && html`<form class="signin" id="signin" aria-labelledby="si-h" onSubmit=${e => this.signInNow(e)}>
      <div class="signin-head">
        ${brand.logo ? html`<img class="brand-logo" src=${`${API}/api/brand/logo?v=${brand.rev || 0}`} alt="" />` : html`<span class="brand-sq big" aria-hidden="true">${(brand.name || 'FileMill').trim()[0].toUpperCase()}</span>`}
        <span><h2 id="si-h">Sign in</h2><span class="muted">${brand.name ? `${brand.name} · FileMill` : 'FileMill'}</span></span></div>
      ${si.ended && html`<div role="status" class="si-ended"><b>${hrs ? `You were signed out after ${hrs} hour${hrs === 1 ? '' : 's'}.` : 'You were signed out.'}</b> This keeps your files safe on shared computers. Sign in to carry on.</div>`}
      ${!si.ended && html`<p class="muted si-lead">${trialMode ? 'This is a trial. Type your name and the trial password IT gave you.' : 'Use your usual work username and password.'}</p>`}
      ${si.err && html`<div role="alert" class="si-err"><${Icon} size=${20} sw=${2.25}><circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" /></${Icon}><span>${si.err}</span></div>`}
      <label class="ctl"><span class="field-label">${trialMode ? 'Your name' : 'Username'}</span>
        <input class="text-in" type="text" name="username" autocomplete=${trialMode ? 'name' : 'username'} spellcheck="false" required value=${si.u} onInput=${e => setSI({ u: e.target.value })} aria-describedby="si-u-hint" />
        <span class="rd-hint" id="si-u-hint">${trialMode ? 'Your own name, so your jobs are yours.' : 'The name you use to log on to your computer.'}</span></label>
      <label class="ctl"><span class="field-label">${trialMode ? 'Trial password' : 'Password'}</span>
        <span class="si-pw"><input class="text-in" type=${si.show ? 'text' : 'password'} name="password" autocomplete="current-password" required value=${si.p} aria-invalid=${si.err ? 'true' : undefined}
          aria-describedby=${si.caps ? 'si-caps' : undefined} onInput=${e => setSI({ p: e.target.value })} onKeyUp=${capsCheck} onKeyDown=${capsCheck} />
          <button type="button" class="btn-sec si-show" aria-pressed=${!!si.show} onClick=${() => setSI({ show: !si.show })}>${si.show ? 'Hide' : 'Show'}</button></span>
        ${si.caps && html`<span class="si-caps" id="si-caps"><${Icon} d="m12 4-8 8h4v4h8v-4h4zM8 20h8" size=${16} sw=${2.25} />Caps Lock is on.</span>`}</label>
      <button type="submit" class="btn-go si-go" disabled=${si.busy || !si.u.trim() || !si.p}>${si.busy ? 'Signing in…' : 'Sign in'}</button>
      <p class="signin-note">${trialMode ? 'Trial sign-in: FileMill takes your name on trust, so use it only for the pilot.' : 'Forgotten your password? Change it the way you would for your computer, then come back. FileMill checks it with the company directory and never stores it.'}</p>
    </form>`;
    const initials = st.user ? st.user.display.split(/[\s.@_-]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') : '';
    const jobLabel = r => r.action === 'convert' ? `Convert to ${(r.target || '').toUpperCase()}` : r.action === 'tool' ? ((T.TOOLS.find(t => t.id === r.target) || {}).label || r.target)
      : { combine: 'Images → one PDF', 'sign-in': 'Sign-in', preview: 'Preview', thumbs: 'PDF page pictures', find: 'Redact: find', 'sign-pages': 'Sign: page pictures', 'assistant-key': 'AI assistant key' }[r.action] || r.action;
    const when = ts => { const d = new Date(ts), now = new Date(), hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return d.toDateString() === now.toDateString() ? hm : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${hm}`; };
    const result = r => r.result === 'ok' ? 'OK' : r.status === 401 && r.action === 'sign-in' ? 'Wrong password' : r.status === 422 && /malware/.test(r.error || '') ? 'Blocked · virus scan' : `Failed${r.error ? ` · ${r.error}` : ''}`;
    const sizes = r => [r.bytes_in ? kb(r.bytes_in) : '—', r.bytes_out != null ? kb(r.bytes_out) : '—'];
    const ad = st.adData, isAdmin = !!(st.user && st.user.admin), tabs = [];
    // "What FileMill replaces" (FM-109): real counts from the job history, and money only from prices an admin entered.
    const money = (n, cur) => `${cur || ''}${n.toLocaleString(undefined, { maximumFractionDigits: n < 100 ? 2 : 0 })}`;
    const replaces = d => { if (!d.replaces) return null; const r = d.replaces, pr = d.prices || {}, cur = pr.currency || '$';
      const est = [[r.pdf.people, pr.pdf, 'PDF editor'], [r.picture.people, pr.picture, 'picture editor']].filter(([n, p]) => n && p);
      const total = est.reduce((a, [n, p]) => a + n * p, 0);
      return html`<div class="replaces" aria-labelledby="rep-h">
        <h2 id="rep-h">What FileMill replaces</h2>
        <div class="stats">
          ${[['PDF jobs', r.pdf, 'Combine, pages, split, protect, redact, compress'], ['Picture editing', r.picture, 'Crop, resize, cut out, adjust and more'], ['Conversions', r.convert, 'Into PNG, JPG, PDF and more']].map(([label, g, sub]) => html`<div key=${label} class="stat"><span>${label}</span><strong class="tnum">${g.jobs.toLocaleString()}</strong><span>${g.people} ${g.people === 1 ? 'person' : 'people'} · ${sub}</span></div>`)}
        </div>
        ${est.length ? html`<p class="rep-est"><strong class="tnum">≈ ${money(total, cur)} a month</strong> in seats not needed: ${est.map(([n, p, what]) => `${n} ${n === 1 ? 'person' : 'people'} × ${money(p, cur)} ${what} seat`).join(' and ')}. <span class="muted">An estimate from the seat prices set in Settings; it assumes each person here would otherwise need their own seat.</span></p>`
          : html`<p class="muted">Jobs people would otherwise need a paid PDF or picture editor, or an outside website, for. Set seat prices to see an estimate in money.</p>`}
      </div>`; };

    // AI assistants (FM-101, mock "FileMill AI Assistants"): each person's access keys, and the setup steps for each kind of assistant.
    const aiUrl = new URL(`${API}/mcp`, location.href).href, dlg = st.aiDlg;
    const SETUP = {
      claude: { label: 'Claude Code', steps: ['Open a terminal on the computer where you use Claude Code.', 'Paste the command below and press Enter.', 'In Claude Code, ask, for example, "Use FileMill to turn photo.heic into a JPG."'],
        snippet: k => `claude mcp add --transport http filemill ${aiUrl} --header "Authorization: Bearer ${k}"`, note: 'Claude apps that only offer "sign in" connectors can’t use a key yet. Ask IT if you need one of those.' },
      copilot: { label: 'Copilot', steps: ['In VS Code, open the command palette and run "MCP: Open User Configuration".', 'Add the settings below inside "servers", then save.', 'In Copilot Chat (agent mode), ask Copilot to use FileMill on a file.'],
        snippet: k => `"filemill": {\n  "type": "http",\n  "url": "${aiUrl}",\n  "headers": { "Authorization": "Bearer ${k}" }\n}`, note: 'Some Copilot apps are managed by IT. If you don’t see the setting, ask them to add FileMill.' },
      other: { label: 'Other', steps: ['In your assistant’s settings, look for MCP "servers", "tools" or "connectors".', 'Add one with this address, and the key as an Authorization header.', 'Save, then ask the assistant to use FileMill.'],
        snippet: k => `Address:  ${aiUrl}\nHeader:   Authorization: Bearer ${k}`, note: 'FileMill uses MCP over HTTP. Most assistants that can add a server by address and header can use it.' },
    };
    const setup = dlg ? SETUP[dlg.tab || 'claude'] : null, snippet = dlg && dlg.key ? setup.snippet(dlg.key) : '';
    const copy = (text, which) => { try { navigator.clipboard.writeText(text); } catch (e) {} this.setState({ aiCopied: which }); clearTimeout(this.aiCt); this.aiCt = setTimeout(() => this.setState({ aiCopied: null }), 1800); };
    const keyIcon = 'M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4ZM16.5 7.5h.01';
    const day = ts => ts ? new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : null;
    const ai = st.ai, aiOff = ai && !ai.enabled;
    const assistantsPage = st.view === 'assistants' && st.user && html`<section class="wrap section activity ai" aria-labelledby="ai-h">
      <div class="act-top">
        <div><h1 id="ai-h">AI assistants</h1>
          <p class="muted ai-lead">Connect an AI assistant like Claude or Copilot so it can convert and edit files for you. It does the work on the company's own server, so your files never leave the company.</p></div>
        <span class="ai-top-btns">
          <button type="button" class="btn-go" disabled=${!ai || aiOff} onClick=${() => this.setState({ aiDlg: { stage: 'name', name: '', tab: 'claude' }, aiErr: '' })}><${Icon} d="M5 12h14M12 5v14" size=${18} sw=${2.25} />Create a key</button>
          <button type="button" class="btn-sec" onClick=${() => this.setState({ view: null })}>Back to FileMill</button>
        </span>
      </div>
      ${aiOff && html`<div role="status" class="warn">Your admin has turned AI assistants off for now. Your keys are kept and will work again when it's turned back on.</div>`}
      ${st.aiErr && !dlg && html`<div role="alert" class="warn is-error">${st.aiErr}</div>`}
      <section class="set-block" aria-labelledby="keys-h">
        <div class="ai-head"><h2 id="keys-h">Your access keys</h2><span class="muted">${ai && ai.keys.length ? `${ai.keys.length} key${ai.keys.length === 1 ? '' : 's'}` : ''}</span></div>
        ${!ai ? html`<p class="muted">Loading…</p>` : !ai.keys.length ? html`<div class="ai-empty">
            <span class="ai-icon"><${Icon} d=${keyIcon} size=${24} /></span>
            <strong>No keys yet</strong>
            <p class="muted">Create a key, then paste it into your assistant's settings. FileMill walks you through it.</p>
            <button type="button" class="chip" disabled=${aiOff} onClick=${() => this.setState({ aiDlg: { stage: 'name', name: '', tab: 'claude' }, aiErr: '' })}>Create your first key</button>
          </div>`
        : html`<ul class="ai-keys">${ai.keys.filter(k => k.id !== st.aiGone).map(k => html`<li key=${k.id}>
            <div class="ai-key">
              <span class="ai-icon small"><${Icon} d=${keyIcon} size=${19} /></span>
              <span class="ai-key-text"><span><strong>${k.name}</strong>${k.id === st.aiNew && html`<span class="ai-new">New</span>`}</span>
                <span class="muted tnum">Created ${day(k.created)} · ${k.last_used ? `Last used ${day(k.last_used)}` : 'Not used yet'} · Ends in ${k.tail}</span></span>
              <button type="button" class="chip is-danger" aria-label=${`Remove ${k.name}`} onClick=${() => this.aiRevoke(k)}>Remove</button>
            </div>
          </li>`)}</ul>`}
      </section>
      <p class="muted ai-foot">Your assistant can only do what you can do in FileMill, and only with the tools your admin allows. Each job shows up in your recent jobs.</p>
    </section>`;
    const keyDialog = dlg && html`<div class="ai-backdrop" onClick=${e => { if (e.target === e.currentTarget && dlg.stage === 'name') this.setState({ aiDlg: null }); }}
        onKeyDown=${e => { if (e.key === 'Escape') this.closeKeyDialog(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="dlg-h" class="ai-dialog">
        <div class="ai-dlg-top">
          <div><h2 id="dlg-h">${dlg.stage === 'key' ? 'Your new access key' : 'Create a key'}</h2>
            <p class="muted">${dlg.stage === 'key' ? `For “${dlg.name}”. Copy it, then follow the steps for your assistant.` : 'Give it a name you’ll recognise.'}</p></div>
          <button type="button" class="sq small" aria-label="Close" onClick=${() => this.closeKeyDialog()}><${Icon} d=${P.x} size=${18} /></button>
        </div>
        ${dlg.stage === 'name' ? html`<form class="ai-dlg-body" onSubmit=${e => { e.preventDefault(); this.aiCreate(); }}>
          <label class="ctl"><span class="field-label">Key name</span>
            <input class="text-in" type="text" maxlength="60" autocomplete="off" placeholder="For example, Claude on my laptop" value=${dlg.name} ref=${el => el && !this.aiFocused && (this.aiFocused = true, el.focus())}
              onInput=${e => this.setState({ aiDlg: { ...dlg, name: e.target.value } })} />
            <span class="rd-hint">Pick something that tells you where it's used, so you know which one to remove later.</span></label>
          <div class="chips">${['Claude on my laptop', 'Copilot at work', 'Office PC'].map(n => html`<button key=${n} type="button" class="chip" aria-pressed=${dlg.name === n} onClick=${() => this.setState({ aiDlg: { ...dlg, name: n } })}>${n}</button>`)}</div>
          ${st.aiErr && html`<div role="alert" class="warn is-error">${st.aiErr}</div>`}
          <div class="ai-dlg-actions"><button type="button" class="btn-sec" onClick=${() => this.closeKeyDialog()}>Cancel</button>
            <button type="submit" class="btn-go" disabled=${!dlg.name.trim() || st.aiBusy}>Create key</button></div>
        </form>`
        : html`<div class="ai-dlg-body">
          <div class="ai-keybox"><code>${dlg.key}</code>
            <button type="button" class=${`btn-go small${st.aiCopied === 'key' ? ' is-done' : ''}`} onClick=${() => copy(dlg.key, 'key')}>${st.aiCopied === 'key' ? 'Copied' : 'Copy'}</button></div>
          <div role="alert" class="warn"><strong>You won't see this again.</strong> Copy it now and paste it into your assistant. Treat it like a password: anyone with it can use FileMill as you.</div>
          <h3>Set up your assistant</h3>
          <div role="tablist" aria-label="Assistant" class="seg three">
            <span class="seg-thumb" aria-hidden="true" style=${`transform:translateX(${['claude', 'copilot', 'other'].indexOf(dlg.tab) * 100}%)`}></span>
            ${Object.entries(SETUP).map(([id, v]) => html`<button key=${id} type="button" role="tab" class="seg-btn" aria-selected=${dlg.tab === id} onClick=${() => this.setState({ aiDlg: { ...dlg, tab: id } })}>${v.label}</button>`)}
          </div>
          <ol class="ai-steps">${setup.steps.map((t, i) => html`<li key=${i}><span class="ai-step-n">${i + 1}</span><span>${t}</span></li>`)}</ol>
          <div class="ai-snippet"><pre>${snippet}</pre><button type="button" class="chip" aria-label="Copy settings" onClick=${() => copy(snippet, 'snip')}>${st.aiCopied === 'snip' ? 'Copied' : 'Copy'}</button></div>
          <p class="muted ai-note">${setup.note}</p>
          <div class="ai-dlg-actions"><button type="button" class="btn-go" onClick=${() => this.closeKeyDialog()}>Done</button></div>
        </div>`}
      </div>
    </div>`;
    const se = st.stEdit, setSE = o => this.setState(s => ({ stEdit: { ...s.stEdit, ...o }, stMsg: '' }));
    const flip = (k, id) => setSE({ [k]: se[k].includes(id) ? se[k].filter(x => x !== id) : [...se[k], id] });
    const groups = [['Pictures', ['crop', 'resize', 'compress', 'clean', 'trim', 'cutout', 'trace', 'adjust', 'blur']], ['PDF', ['combine', 'pages', 'split', 'protect', 'redact', 'pdfcompress', 'sign']], ['Text from scans', ['ocr', 'text']], ['File names', ['rename']]];
    const be = st.brEdit, bc = st.brCheck, setBE = o => { this.setState(s => ({ brEdit: { ...s.brEdit, ...o }, brMsg: '' })); if (o.color !== undefined) this.checkColor(o.color.trim().toUpperCase()); };
    const hexOk = be && (!be.color || /^#[0-9a-f]{6}$/i.test(be.color.trim()));
    const pv = bc && bc.tokens ? bc.tokens.light : null; // the preview uses the colours the server will actually use
    const brandForm = isAdmin && (st.view === 'admin' ? st.adSec === 'brand' : st.adTab === 'branding') && ad && be && html`<div class="brand-edit">
      <div class="brand-fields">
        <label class="ctl"><span class="field-label">Company name</span>
          <input class="text-in" type="text" maxlength="40" placeholder="e.g. Acme Equipment" value=${be.name} onInput=${e => setBE({ name: e.target.value })} /></label>
        <div class="ctl"><label class="field-label" for="br-hex">Main colour</label>
          <span class="brand-color">
            <input type="color" aria-label="Pick the main colour" value=${hexOk && be.color ? be.color : '#4B3FD6'} onInput=${e => setBE({ color: e.target.value.toUpperCase() })} />
            <input id="br-hex" class="text-in mono" type="text" maxlength="7" placeholder="#0E6E6B" aria-invalid=${!hexOk} value=${be.color} onInput=${e => setBE({ color: e.target.value.trim().toUpperCase() })} />
          </span>
          <span role="group" aria-label="Suggested colours" class="swatches">${['#4B3FD6', '#0E6E6B', '#C2410C', '#2F6B47', '#E8B931'].map(h => html`<button key=${h} type="button" class="swatch" style=${`background:${h}`} aria-label=${h} aria-pressed=${be.color === h} onClick=${() => setBE({ color: h })}></button>`)}</span>
          ${!hexOk && html`<span class="rd-hint c-err">Type a colour like #0E6E6B.</span>`}
        </div>
        <label class="ctl" id="find-welcome"><span class="field-label">Welcome line</span><span class="rd-hint">The sentence shown under the name, at the top of every page.</span>
          <input class="text-in" type="text" maxlength="90" placeholder="Files, with FileMill" value=${be.strip} onInput=${e => setBE({ strip: e.target.value })} />
          <span class="rd-hint">${(be.strip || '').length}/90 · Default: “Files, with FileMill”</span></label>
        <div class="ctl"><span class="field-label">Logo</span>
          <span class="brand-logo-row">
            ${ad.logo ? html`<img class="brand-logo big" src=${`${API}/api/brand/logo?v=${(ad.brand && ad.brand.rev) || 0}`} alt="Current logo" />` : html`<span class="muted">No logo</span>`}
            <label class="chip file-chip">Upload logo<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange=${e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; const fd = new FormData(); fd.append('file', f, f.name); this.brandAction('/api/admin/branding/logo', fd, 'Logo saved.', true); }} /></label>
            ${ad.logo && html`<button type="button" class="chip" onClick=${() => this.brandAction('/api/admin/branding/logo/remove', {}, 'Logo removed.', true)}>Remove</button>`}
          </span>
          <span class="rd-hint">PNG, JPG or WEBP, up to 2 MB. Saved straight away, at most 400 px.</span>
        </div>
      </div>
      <div class="brand-side">
        <span class="field-label">Start screen preview</span>
        <div class="bp-pair">${[['light', pv], ['dark', bc && bc.tokens ? bc.tokens.dark : null]].map(([mode, t]) => html`<div key=${mode} class=${`brand-preview is-${mode}`} aria-label=${`Preview, ${mode} theme`}>
          <div class="bp-band" style=${t ? `background:${t['--band']}` : ''}>${ad.logo ? html`<img class="bp-logo" src=${`${API}/api/brand/logo?v=${(ad.brand && ad.brand.rev) || 0}`} alt="" />` : html`<span class="bp-sq">${(be.name || 'FileMill').trim()[0].toUpperCase()}</span>`}<span class="bp-text"><strong>${be.name || 'FileMill'}</strong><span>${be.strip || 'Files, with FileMill'}</span></span></div>
          <div class="bp-body">
            <span class="bp-btn" style=${t ? `background:${t['--color-primary']};color:${t['--color-primary-content']}` : ''}>Convert files</span>
            <span class="bp-link" style=${t ? `color:${t['--brand']}` : ''}>See all formats</span>
          </div>
        </div>`)}</div>
        ${bc && bc.checks && html`<div class="br-checks">${bc.checks.map(c => html`<div key=${c.label} class=${`br-check${c.ok ? ' is-ok' : ''}`}><span>${c.label}</span><strong class="tnum">${c.ratio}:1</strong><strong>${c.verdict}</strong></div>`)}</div>`}
        ${!be.color && html`<p class="muted">No main colour: FileMill's own purple is used.</p>`}
      </div>
      <div class="brand-actions">
        <button type="button" class="btn-go" disabled=${st.brBusy || !hexOk} onClick=${() => this.brandAction('/api/admin/branding', { name: be.name, color: be.color.trim(), strip: be.strip }, 'Saved. Everyone sees the new branding now.')}>Save branding</button>
        ${ad.customised && html`<button type="button" class="btn-sec" disabled=${st.brBusy} onClick=${() => this.brandAction('/api/admin/branding/reset', {}, 'Back to the defaults IT set.')}>Reset to defaults</button>`}
        <span class="saved-note" role="status">${st.brMsg}</span>
      </div>
    </div>`;
    const rowsOf = (rows, who) => html`<div class="act-table" role="table" aria-label=${who ? 'Audit log' : 'Your recent jobs'}>
      <div class=${`act-row act-head${who ? ' who' : ' mine'}`} role="row"><span role="columnheader">Time</span>${who && html`<span role="columnheader">User</span>`}<span role="columnheader">Tool</span><span role="columnheader">In</span><span role="columnheader">Out</span><span role="columnheader">Result</span>${!who && html`<span role="columnheader"><span class="sr-only">Again</span></span>`}</div>
      ${rows.length ? rows.map((r, i) => { const [a, b] = sizes(r), go = !who && again(r); return html`<div key=${i} class=${`act-row${who ? ' who' : ' mine'}`} role="row">
        <span class="muted" role="cell">${when(r.ts)}</span>${who && html`<span role="cell">${r.user || '—'}</span>`}<span role="cell" class="act-tool">${jobLabel(r)}${r.via && html`<span class="via" title=${`Started by ${r.user || 'someone'}'s ${r.via} assistant`}>via ${r.via}</span>`}</span><span role="cell">${a}</span><span role="cell">${b}</span>
        <strong role="cell" class=${r.result === 'ok' ? 'c-ok' : 'c-err'}>${result(r)}</strong>${!who && html`<span role="cell">${go && html`<button type="button" class="link-btn" aria-label=${`Do it again: ${jobLabel(r)}`} onClick=${go}>Do it again</button>`}</span>`}</div>`; })
        : html`<div class="act-empty">${who ? 'Nothing here yet.' : jfOn ? html`No jobs match these filters. <button type="button" class="link-btn" onClick=${() => this.setState({ jobF: null })}>Clear filters</button>` : 'No jobs yet. Converted and edited files show up here.'}</div>`}
    </div>`;
    // Your recent jobs (mock "FileMill App Moments" §3): filter by tool and when; "Do it again" opens the same tool.
    const mineTab = !isAdmin || st.adTab === 'mine', mineAll = mineTab && ad && ad.jobs ? ad.jobs.filter(r => r.action !== 'sign-in') : [];
    const dayStart = new Date(new Date().toDateString()).getTime(), weekStart = dayStart - 6 * 864e5;
    const jf = st.jobF || { tool: 'All tools', when: 'Any time' }, jfOn = jf.tool !== 'All tools' || jf.when !== 'Any time';
    const mineRows = mineAll.filter(r => (jf.tool === 'All tools' || jobLabel(r) === jf.tool) && (jf.when === 'Any time' || new Date(r.ts).getTime() >= (jf.when === 'Today' ? dayStart : weekStart)));
    const again = r => r.action === 'convert' ? () => { this.goArea('convert'); this.setState({ fmt: r.target, combine: false, step: 1 }); }
      : r.action === 'tool' && T.TOOLS.some(t => t.id === r.target) && !st.off.tools.includes(r.target) ? () => { this.goArea('edit'); this.setState({ act: 'edit', tool: r.target, step: 1 }); }
      : r.action === 'combine' ? () => { this.goArea('convert'); this.setState({ fmt: 'pdf', combine: true, step: 1 }); } : null;
    const jobFilters = mineTab && ad && html`<div class="job-filters">
      <label class="jf">Tool <select class="text-in" value=${jf.tool} onChange=${e => this.setState({ jobF: { ...jf, tool: e.target.value } })}>
        ${['All tools', ...new Set(mineAll.map(jobLabel))].map(o => html`<option key=${o} value=${o}>${o}</option>`)}</select></label>
      <label class="jf">When <select class="text-in" value=${jf.when} onChange=${e => this.setState({ jobF: { ...jf, when: e.target.value } })}>
        ${['Any time', 'Today', 'This week'].map(o => html`<option key=${o} value=${o}>${o}</option>`)}</select></label>
      ${jfOn && html`<button type="button" class="link-btn" onClick=${() => this.setState({ jobF: null })}>Clear filters</button>`}
      <span class="muted jf-count">${mineRows.length} of ${mineAll.length} job${mineAll.length === 1 ? '' : 's'}</span>
    </div>`;
    const activity = st.view === 'activity' && st.user && html`<section class="wrap section activity" aria-labelledby="act-h">
      <div class="act-top">
        <div><h1 id="act-h">Your recent jobs</h1>
          <p class="muted">Only you can see these. FileMill keeps the tool and sizes, never file names.</p></div>
        <button type="button" class="btn-sec" onClick=${() => this.setState({ view: null })}>Back to FileMill</button>
      </div>
      ${st.adErr ? html`<div role="alert" class="warn">${st.adErr}</div>` : !ad ? html`<p class="muted" aria-live="polite">Loading…</p>` : html`${jobFilters}${rowsOf(mineRows, false)}`}
    </section>`;

    const isMac = /Mac|iPhone|iPad/.test(navigator.platform || '');
    let searchBox = null;
    if (st.searchOpen) {
      const groups = this.searchGroups(st.searchQ || ''), results = groups.flatMap(g => g.items), at = Math.min(st.searchAt || 0, Math.max(results.length - 1, 0));
      const move = by => { if (!results.length) return; let i = at; for (let k = 0; k < results.length; k++) { i = (i + by + results.length) % results.length; if (!results[i].off) break; } this.setState({ searchAt: i }); };
      const key = e => {
        if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
        else if (e.key === 'Enter') { e.preventDefault(); this.runSearch(results[at]); }
        else if (e.key === 'Escape') { e.preventDefault(); this.closeSearch(); }
        else if (e.key === 'Tab') e.preventDefault(); // focus stays in the search box; arrows move through the results
      };
      searchBox = html`<div class="search-backdrop" onPointerDown=${e => { if (e.target === e.currentTarget) this.closeSearch(); }}>
        <div class="search" role="dialog" aria-modal="true" aria-label="Search tools, jobs and help">
          <div class="search-field"><${Icon} d=${P.search} size=${20} />
            <input ref=${el => { if (el && document.activeElement !== el) el.focus(); }} type="text" role="combobox" aria-expanded="true" aria-controls="search-list"
              aria-activedescendant=${results.length ? `sr-${results[at].key}` : undefined} aria-autocomplete="list" autocomplete="off" spellcheck="false"
              placeholder="What do you need to do? e.g. shrink under 2 MB, pages 3 to 5" value=${st.searchQ || ''}
              onInput=${e => this.setState({ searchQ: e.target.value, searchAt: 0 })} onKeyDown=${key} /></div>
          <div id="search-list" role="listbox" aria-label="Results" class="search-list">
            ${groups.map(g => html`<div key=${g.h} role="group" aria-label=${g.h} class="search-group"><span class="search-h" aria-hidden="true">${g.h}</span>
              ${g.items.map(r => { const i = results.indexOf(r); return html`<div key=${r.key} id=${`sr-${r.key}`} role="option" aria-selected=${i === at} aria-disabled=${r.off ? 'true' : undefined}
              class=${`search-item${i === at ? ' is-on' : ''}${r.off ? ' is-off' : ''}${r.kind === 'help' ? ' is-help' : ''}`} onPointerMove=${() => i !== at && this.setState({ searchAt: i })} onClick=${() => this.runSearch(r)}>
              <span class="tool-card-icon"><${Icon} d=${r.icon} size=${18} /></span>
              <span class="search-text"><strong>${r.label}</strong>${r.sub && html`<span>${r.sub}</span>`}</span>
              ${r.chip && html`<span class="search-chip">${r.chip}</span>`}
              ${r.off && html`<span class="search-tag">${serverWord}</span>`}
              ${i === at && !r.off && r.kind !== 'help' && html`<kbd class="search-enter" aria-hidden="true">Enter</kbd>`}
            </div>`; })}</div>`)}
          </div>
          ${!results.length && html`<p class="search-empty">Nothing matched “${st.searchQ}”. Try the file type, like “pdf”, or what you want, like “smaller”.</p>`}
          <p class="search-help" aria-hidden="true"><kbd>↑ ↓</kbd> Move · <kbd>Enter</kbd> Open with the setting filled in · <kbd>Esc</kbd> Close</p>
        </div>
      </div>`;
    }

    const toggleTheme = () => this.toggleTheme();
    const sampleList = this.samples();
    const next1Label = !n ? 'Add a file to continue' : isEdit && tool ? `Next: ${tool.pdf ? `${tool.want} the PDF` : (tool.lower || tool.label.toLowerCase())}` : 'Next: choose what to do';
    const runLabel = isEdit ? (!tool ? 'Pick a tool first' : tool.id === 'pages' ? (m > 1 ? `Save ${m} new PDFs` : 'Save as new PDF') : tool.id === 'blur' ? (blurFiles ? `${({ blur: 'Blur', pixelate: 'Pixelate', box: 'Cover' })[st.blurStyle]} ${blurFiles} picture${blurFiles === 1 ? '' : 's'}` : 'Mark something to hide') : tool.id === 'sign' ? (!st.sg.sig ? 'Make your signature first' : !sgFiles ? 'Place your signature first' : sgFiles === 1 ? 'Sign and save as new PDF' : `Sign ${sgFiles} PDFs`) : tool.id === 'redact' ? (redTotal ? `Redact ${redTotal} area${redTotal === 1 ? '' : 's'}` : 'Mark something to redact') : `${tool.verb} ${mPlural}`) : merging ? `Combine ${plural} into one PDF` : (fmt ? `Convert ${plural} to ${fmt.label}` : 'Pick a format first');
    const busyTitle = st.merged ? `Combining ${st.merged.count} files…` : `${isEdit && tool ? BUSY_VERB[tool.id] : 'Converting'} ${Math.min(settled + 1, jobsList.length)} of ${jobsList.length}…`;
    const doneTitle = st.merged ? 'One PDF ready' : done.length === jobsList.length ? `${done.length} file${done.length > 1 ? 's' : ''} ready` : `${done.length} of ${jobsList.length} ready`;
    const downloadAll = async () => {
      this.setState({ saving: true, saved: null });
      clearTimeout(this.slowSave); this.slowSave = setTimeout(() => this.setState({ savingSlow: true }), 400);
      try {
        const r = await saveAll(done.map(f => ({ name: f.outName, url: f.outUrl })));
        this.setState({ saved: r.how === 'folder' ? `Saved ${r.count} files to “${r.folder}”.` : r.how === 'zip' ? `Saved as one ZIP with ${r.count} files.` : null });
      } catch (e) { this.setState({ saved: `Couldn't save: ${e.message}` }); }
      finally { clearTimeout(this.slowSave); this.setState({ saving: false, savingSlow: false }); }
    };
    this.saveAllNow = st.step === 3 && done.length && !st.saving ? (done.length > 1 ? downloadAll : () => { const a = document.createElement('a'); a.href = done[0].outUrl; a.download = done[0].outName; a.click(); }) : null;
    const ttl = st.limits ? st.limits.ttl_min : 60;
    const ttlText = ttl % 60 === 0 ? `${ttl / 60} hour${ttl === 60 ? '' : 's'}` : `${ttl} minutes`;
    const canCopy = !!(window.ClipboardItem && navigator.clipboard && navigator.clipboard.write);
    const noKeep = st.mode === 'server' && st.retention.none;
    const keepNote = noKeep ? "Nothing is kept on the server: your files are deleted as soon as the result comes back. Save what you need."
      : st.mode === 'server' ? `Results are deleted from the server about ${ttlText} after they're made. Save what you need.`
      : 'Done in this browser: nothing was uploaded. Results you haven\'t saved are gone when you close the tab.';
    const modeText = st.mode === 'checking' ? 'Checking for server…' : st.mode === 'server' ? 'Working on the FileMill server'
      : { demo: 'Browser demo · working in this browser', invalid: 'Server answered unexpectedly · working in this browser', timeout: 'Server too slow to answer · working in this browser' }[st.modeReason] || 'Server not connected · working in this browser';
    const pdfGo = () => { this.setState({ act: 'convert', fmt: 'pdf', combine: true, step: n ? 2 : 1, view: null }); toTop(); };
    // Built tools that need the server are labelled so in browser mode, instead of looking unfinished (review item 9).
    const needsServer = st.mode !== 'server';
    const pdfCard = { label: 'Images → one PDF', sub: needsServer ? `${serverWord} · Photos and PDFs as one document` : 'Photos and PDFs as one document', icon: P.file, planned: needsServer, go: pdfGo };
    const card = t => { const off = (!!t.pdf || !!t.server) && needsServer, unset = !off && t.engine && !st.engines[t.engine];
      return { label: t.label, sub: off ? `${serverWord} · ${t.sub}` : unset ? `Not set up on this server · ${t.sub}` : t.sub, icon: t.icon, planned: off || unset, go: toolGo(t.id) }; };
    const editor = st.mode === 'server' && st.editor;
    let editorHost = ''; try { editorHost = editor ? new URL(editor.url).host : ''; } catch (e) {}
    const toolCards = [...TL.filter(t => !t.pdf && !offT.includes(t.id)).map(card), ...(offT.includes('combine') || offF.includes('pdf') ? [] : [pdfCard]), ...TL.filter(t => t.pdf && !offT.includes(t.id)).map(card), ...PLANNED.map(p => ({ label: p[0], sub: `Planned · ${p[1]}`, icon: p[2], planned: true }))];


    const cropper = tool && tool.id === 'crop' && html`<div class="tool-panel">
              <div class="ws-canvas"><div ref=${el => (this.stage = el)} class="stage" style=${`width:${stageW};aspect-ratio:${R.Wr} / ${R.Hr};--ar:${(R.Wr / R.Hr).toFixed(4)}`}
                onPointerDown=${cDown} onPointerMove=${cMove} onPointerUp=${cUp} onPointerCancel=${cUp} onKeyDown=${cKey}
                tabindex="0" role="group" aria-roledescription="crop frame" aria-label="Crop frame. Drag it or its corners, or use the arrow keys to move it. Hold Shift to move further, Alt to resize.">
                ${pf && pf.thumb && html`<img src=${pf.thumb} alt=${`Preview of ${pf.name}`} draggable="false"
                  style=${`width:${R.side ? `${W / H * 100}%` : '100%'};height:${R.side ? `${H / W * 100}%` : '100%'};transform:translate(-50%,-50%) scale(${cp.flipH ? -1 : 1}, ${cp.flipV ? -1 : 1}) rotate(${cp.rot}deg);filter:grayscale(${cp.gray ? 1 : 0})`} />`}
                ${snapped && html`<span class="snap" aria-hidden="true"></span>`}
                <span class=${`frame${st.cDrag ? ' is-drag' : ''}`} style=${`left:${R.x / R.Wr * 100}%;top:${R.y / R.Hr * 100}%;width:${R.w / R.Wr * 100}%;height:${R.h / R.Hr * 100}%`}>
                  <span class="v1" aria-hidden="true"></span><span class="v2" aria-hidden="true"></span><span class="h1" aria-hidden="true"></span><span class="h2" aria-hidden="true"></span>
                  ${(cp.ratio === 'free' ? ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] : ['nw', 'ne', 'se', 'sw']).map(h => html`<span key=${h} class=${`handle is-${h}`} aria-hidden="true" data-handle=${h} onPointerDown=${e => hDown(e, h)}></span>`)}
                </span>
              </div></div>
              <div class="ws-opts"><div class="controls">
                <div class="ctl">
                  <span class="field-label">Shape</span>
                  <div role="group" aria-label="Shape" class="chips">
                    ${[['orig', 'Original'], ['free', 'Free'], ['sq', 'Square'], ['32', '3:2'], ['43', '4:3'], ['169', '16:9']].map(([id, label]) => html`<button key=${id} type="button" class="chip" aria-pressed=${cp.ratio === id}
                      onClick=${() => setCrop(id === 'free' ? { ratio: id, fw: R.w / R.Wr, fh: R.h / R.Hr } : { ratio: id, scale: cp.ratio === 'free' ? Math.max(R.w / R.Wr, R.h / R.Hr) : cp.scale })}>${label}</button>`)}
                  </div>
                </div>
                <div class="ctl crop-size" role="group" aria-labelledby="crop-size-l">
                  <span class="field-label" id="crop-size-l">Exact size</span>
                  <span class="crop-size-row">
                    <label><span class="sr-only">Width in pixels</span><input class="text-in tnum" type="number" min="16" max="10000" placeholder="Width" value=${cp.ratio === 'size' ? cp.ow : ''}
                      onInput=${e => { const w = +e.target.value; if (!w) return; const h = cp.ratio === 'size' && st.cropLock && cp.ow && cp.oh ? Math.round(w * cp.oh / cp.ow) : (cp.ratio === 'size' && cp.oh) || Math.round(w * R.h / R.w); setCrop({ ratio: 'size', ow: w, oh: Math.max(16, h), scale: cp.ratio === 'free' ? Math.max(R.w / R.Wr, R.h / R.Hr) : cp.scale }); }} /></label>
                    <span aria-hidden="true">×</span>
                    <label><span class="sr-only">Height in pixels</span><input class="text-in tnum" type="number" min="16" max="10000" placeholder="Height" value=${cp.ratio === 'size' ? cp.oh : ''}
                      onInput=${e => { const h = +e.target.value; if (!h) return; const w = cp.ratio === 'size' && st.cropLock && cp.ow && cp.oh ? Math.round(h * cp.ow / cp.oh) : (cp.ratio === 'size' && cp.ow) || Math.round(h * R.w / R.h); setCrop({ ratio: 'size', ow: Math.max(16, w), oh: h, scale: cp.ratio === 'free' ? Math.max(R.w / R.Wr, R.h / R.Hr) : cp.scale }); }} /></label>
                    <span class="muted">px</span>
                    <label class="crop-lock"><input type="checkbox" checked=${!!st.cropLock} onChange=${e => this.setState({ cropLock: e.target.checked })} /> Lock ratio</label></span>
                  <span class="chips crop-presets">${T.CROP_SIZES.map(([t, w, h]) => html`<button key=${t} type="button" class="chip" aria-pressed=${cp.ratio === 'size' && cp.ow === w && cp.oh === h} onClick=${() => setCrop({ ratio: 'size', ow: w, oh: h, scale: cp.ratio === 'free' ? Math.max(R.w / R.Wr, R.h / R.Hr) : cp.scale })}>${t}<span class="muted"> ${w} × ${h}</span></button>`)}</span>
                  ${cp.ratio === 'size' && html`<span class="rd-hint">The frame keeps this shape; the picture is saved at exactly ${cp.ow} × ${cp.oh} px.${R.w < cp.ow || R.h < cp.oh ? ' The frame is smaller than that, so the picture is enlarged and may look soft.' : ''}</span>`}
                </div>
                ${cp.ratio === 'free' ? html`<span class="ctl grow rd-hint">Drag the frame's corners and edges to any shape. Alt and the arrow keys resize it.</span>`
                : html`<label class="ctl grow">
                  <span class="field-label">Frame size · ${Math.round(cp.scale * 100)}%</span>
                  <input class="range" type="range" min="5" max="100" value=${Math.round(cp.scale * 100)} onInput=${e => setCrop({ scale: +e.target.value / 100 })} />
                </label>`}
                <div class="chips">
                  <button type="button" class="sq" aria-label="Rotate left" onClick=${() => setCrop({ rot: cp.rot - 90 })}><${Icon} d=${P.rotL} /></button>
                  <button type="button" class="sq" aria-label="Rotate right" onClick=${() => setCrop({ rot: cp.rot + 90 })}><${Icon} d=${P.rotR} /></button>
                </div>
                <div class="ctl">
                  <span class="field-label">Flip & colour</span>
                  <div role="group" aria-label="Flip and colour" class="chips">
                    ${[['flipH', 'Flip ↔', 'Flip left to right'], ['flipV', 'Flip ↕', 'Flip upside down'], ['gray', 'Grayscale']].map(([k, label, aria]) => html`<button key=${k} type="button" class="chip" aria-label=${aria} aria-pressed=${!!cp[k]} onClick=${() => setCrop({ [k]: !cp[k] })}>${label}</button>`)}
                  </div>
                </div>
              </div>
              ${m > 1 && html`<button type="button" role="switch" class="switch" aria-checked=${!!st.cropEach} onClick=${() => this.setState(s => ({ cropEach: !s.cropEach }))}>
                Frame each file separately<span class="switch-track" aria-hidden="true"><span></span></span>
              </button>`}</div>
              <div class="crop-foot">
                <span class="tnum"><strong>${Math.round(R.w)} × ${Math.round(R.h)} px</strong> · ${m > 1 ? (st.cropEach ? `frame for ${pf ? pf.name : 'this file'}` : `same frame for all ${m} files`) : 'drag the frame to move it, its handles to resize it'}</span>
                ${targets.length > 1 && html`<span class="pager">
                  <button type="button" class="sq small" aria-label="Previous file" onClick=${() => this.setState({ prev: (pIdx - 1 + targets.length) % targets.length })}><${Icon} d=${P.chevL} size=${16} sw=${2.25} /></button>
                  <span class="pager-label">${pIdx + 1} of ${targets.length}</span>
                  <button type="button" class="sq small" aria-label="Next file" onClick=${() => this.setState({ prev: (pIdx + 1) % targets.length })}><${Icon} d=${P.chevR} size=${16} sw=${2.25} /></button>
                </span>`}
              </div>
            </div>`;
    // Copy text, in the page (mock "FileMill Edit v2"): the words, with the ones the reader wasn't sure of marked.
    const copyTo = (text, key) => { try { navigator.clipboard.writeText(text); this.setState({ copied: key }); } catch (e) {} };
    const marked = (text, unsure) => text.split(/(\s+)/).map((tok, i) => { const bare = tok.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
      return tok.trim() && unsure.has(tok.trim()) ? html`<mark key=${i} class="tx-u" title="Hard to read: check this word">${tok}<span class="tx-q" aria-hidden="true">?</span></mark>` : bare && unsure.has(bare) ? html`<mark key=${i} class="tx-u" title="Hard to read: check this word">${tok}<span class="tx-q" aria-hidden="true">?</span></mark>` : tok; });
    const textPanel = f => {
      const unsure = new Set((f.meta && f.meta.unsure) || []), pages = f.outText.split(/^--- Page (\d+) ---$/m);
      const list = pages.length > 1 ? pages.slice(1).reduce((a, x, i) => (i % 2 ? (a[a.length - 1].text = x.trim(), a) : [...a, { n: x }]), []) : [{ n: null, text: f.outText.trim() }];
      return html`<section class="tx" aria-label=${`The words in ${f.name}`}>
        <div class="tx-head"><strong>The words in your scan</strong><span class="tx-btns">
          <button type="button" class="btn-go small" onClick=${() => copyTo(f.outText, `t${f.id}`)}>${st.copied === `t${f.id}` ? 'Copied' : 'Copy all'}</button>
          <a class="btn-sec small" href=${f.outUrl} download=${f.outName}>Save as text file</a></span></div>
        <p class="tx-check">Check names and numbers before you use them.${unsure.size ? html` <span class="tx-why">Reading a scan can mix up 0 and O, or 1 and l. ${unsure.size === 1 ? 'One word was' : `${unsure.size} words were`} hard to read and ${unsure.size === 1 ? 'is' : 'are'} marked.</span>` : ''}</p>
        ${list.map(pg => html`<div key=${pg.n || 0} class="tx-page">${pg.n && html`<div class="tx-pg-head"><strong>Page ${pg.n}</strong><button type="button" class="link-btn" onClick=${() => copyTo(pg.text, `t${f.id}p${pg.n}`)}>${st.copied === `t${f.id}p${pg.n}` ? 'Copied' : `Copy page ${pg.n}`}</button></div>`}
          <div class="tx-text" tabindex="0">${marked(pg.text || '', unsure)}</div></div>`)}
      </section>`; };
    // Shrink couldn't get there: the best it made, the honest reason, and splitting as a way out.
    const missedCard = f => { const m = f.meta.missed, sz = n => kb(n), lbl = m.target_kb >= 1000 ? `${+(m.target_kb / 1000).toFixed(1)} MB` : `${m.target_kb} KB`;
      if (f.split) return html`<section class="miss is-split" role="status"><strong>Split into ${f.split.parts.length} PDFs</strong>
        <span>${sz(m.before)} → ${f.split.parts.map(p => sz(p.bytes)).join(' and ')}. Same pages, same order.</span>
        <ul class="miss-parts">${f.split.parts.map(p => html`<li key=${p.name}><strong>${p.name}</strong><span class="muted">pages ${p.pages} · ${sz(p.bytes)}</span></li>`)}</ul>
        <a class="btn-go small" href=${f.split.url} download=${f.split.name}>Save all (${f.split.parts.length} files, zip)</a></section>`;
      return html`<section class="miss" role="status"><strong class="miss-h">It can’t get under ${lbl}</strong>
        <span>${(f.note || '').replace(/^It can't get under [^.]+\.\s*/, '')}</span>
        <span class="miss-did"><b>What FileMill did:</b> ${sz(m.before)} → ${sz(m.after)}, ${Math.round(100 * (1 - m.after / m.before))}% smaller. Pictures were shrunk as far as they can go and still be readable.</span>
        <span class="miss-btns"><a class="btn-sec small" href=${f.outUrl} download=${f.outName}>Save the ${sz(m.after)} copy</a>
          ${m.parts > 1 && html`<button type="button" class="btn-go small" disabled=${st.busy} onClick=${() => this.splitSmall(f)}>${f.splitting ? `Splitting into ${m.parts} PDFs…` : `Split it into ${m.parts} PDFs`}</button>`}</span>
        ${m.parts > 1 && html`<span class="muted miss-est">${m.parts} files of about ${Math.ceil(m.pages / m.parts)} pages each would be about ${sz(m.part_bytes)} each.</span>`}</section>`; };
    // A locked PDF's password form (mock "FileMill App Moments v2"): Enter tries again; focus lands in the field.
    const lockForm = f => { const pw = (st.lockPw || {})[f.id] || '';
      return html`<form class="lock" onSubmit=${e => { e.preventDefault(); this.retryLocked(f); }}>
        <p class=${`lock-what${f.locked === 'wrong' ? ' is-wrong' : ''}`} role=${f.locked === 'wrong' ? 'alert' : undefined}>${f.locked === 'wrong' ? 'That password didn’t open it. Check with whoever sent it.' : 'The PDF has a password, so FileMill can’t open it. Your original file hasn’t changed.'}</p>
        <span class="lock-row"><input class="text-in" type=${st.lockShow ? 'text' : 'password'} autocomplete="off" spellcheck="false" aria-label=${`Password for ${f.name}`} value=${pw}
            ref=${el => { if (el && this.lockFocus !== `${f.id}-${f.locked}`) { this.lockFocus = `${f.id}-${f.locked}`; setTimeout(() => el.focus(), 0); } }}
            onInput=${e => { const v = e.target.value; this.setState(s => ({ lockPw: { ...(s.lockPw || {}), [f.id]: v } })); }} />
          <button type="button" class="btn-sec small" aria-pressed=${!!st.lockShow} onClick=${() => this.setState({ lockShow: !st.lockShow })}>${st.lockShow ? 'Hide' : 'Show'}</button>
          <button type="submit" class="btn-go small" disabled=${!pw || st.busy}>Try again</button></span>
        <span class="muted lock-note">The password is used once for this job and not kept.</span></form>`; };
    // A job that didn't work (mock "FileMill App Moments" §5): what happened, what's safe, and the next step.
    const failed = jobsList.filter(f => f.job === 'err');
    const failCard = finished && failed.length > 0 && html`<article role="alert" class="fail-card">
      <div class="fail-top"><${Icon} size=${26} sw=${2.25}><circle cx="12" cy="12" r="10" /><path d="m15 9-6 6M9 9l6 6" /></${Icon}>
        <span><span class="fail-what">${isEdit && tool ? tool.label : merging ? 'Images → one PDF' : fmt ? `Convert to ${fmt.label}` : 'Convert'} · ${failed.length === 1 ? failed[0].name : `${failed.length} of ${jobsList.length} files`}</span>
          <strong>Didn’t work</strong><span>${failed.length === 1 ? failed[0].err2 : 'Each file above says why.'}</span></span></div>
      ${failed.filter(f => f.locked).map(f => html`<div key=${f.id} class="lock-in-card"><strong>${f.name}</strong>${lockForm(f)}</div>`)}
      <ul class="fail-safe"><li>Your original${failed.length === 1 ? ' file hasn’t' : 's haven’t'} changed.</li><li>${done.length ? 'The other results are ready above.' : 'Nothing was saved or kept.'}</li></ul>
      <div class="fail-btns"><button type="button" class="btn-go" onClick=${() => this.runAll()}>Try again</button>
        <button type="button" class="btn-sec" onClick=${() => this.setState({ step: 2 })}>Change the settings</button>
        <button type="button" class="link-btn" onClick=${() => this.startOver()}>Choose another file</button></div>
    </article>`;
    // The workspace (FM-118, mock "FileMill Workspace"): files, a big canvas with zoom, and the tool's options with the main button.
    const results = html`          <div role="status" aria-live="polite" class="status">
            ${st.busy && html`<span class="busy"><strong>${busyTitle}</strong>${st.waiting > 0 && html`<span class="muted wait-note">FileMill is busy with your other files; carrying on in ${st.waiting} s…</span>`}<span class="progress"><span style=${`--p:${jobsList.length ? (settled / jobsList.length).toFixed(3) : 0}`}></span></span></span>`}
            ${finished && done.length > 0 && html`
              <span class="check"><${Icon} d=${P.check} size=${30} sw=${3} /></span>
              <span class="done-text"><strong>${doneTitle}</strong>${!done.every(f => f.outText != null) && html`<span class="done-story">${kb(totIn)} → ${kb(totOut)} · <strong class=${dTot > 0.5 ? 'is-bigger' : ''}>${pct(dTot)}</strong></span>`}</span>
              ${done.length === 1 && html`<a class="btn-dl" href=${done[0].outUrl} download=${done[0].outName}><${Icon} d=${P.download} sw=${2.25} />Download</a>`}
              ${done.length > 1 && html`<button type="button" class="btn-dl" onClick=${downloadAll} disabled=${st.saving}><${Icon} d=${P.download} sw=${2.25} />${st.savingSlow ? 'Saving…' : `Download all (${done.length})`}</button>`}
              ${done.length > 1 && st.saved && html`<span class="saved-note">${st.saved}</span>`}`}
            ${finished && done.length === 0 && html`
              <span class="check is-err"><${Icon} d=${P.x} size=${28} sw=${2.5} /></span>
              <strong class="fail-title">Nothing was saved</strong>`}
          </div>
          <ul class="jobs">
            ${jobsList.map((f, i) => { const isDone = f.job === 'done', d = isDone ? (f.outBytes - f.bytes) / f.bytes * 100 : 0;
              const sub = isDone ? (f.outText != null ? `Text, ${kb(f.outBytes)}` : `${kb(f.bytes)} → ${kb(f.outBytes)} · ${pct(d)}`) : f.job === 'busy' ? 'Working…' : f.job === 'wait' ? 'Waiting' : `Didn't work. ${f.err2 || ''}`;
              return html`<li key=${f.id} class="job" style=${`animation-delay:${i * 0.06}s`}>
                <span class="job-thumb">${f.thumb && html`<span aria-hidden="true" style=${`background-image:url(${f.thumb})`}></span>`}</span>
                <span class="job-text">
                  <span class="job-title">${isDone ? f.outName : f.name}</span>
                  <span class=${`job-sub${f.job === 'err' ? ' is-err' : ''}`}>${sub}</span>
                  ${isDone && f.note && !(f.meta && f.meta.missed) && html`<span class="job-note">${f.note}</span>`}
                </span>
                ${isDone && canCopy && /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.outName) && html`<button type="button" class="save" aria-label=${`Copy ${f.outName}`} onClick=${() => this.copyResult(f)}>${st.copied === f.id ? 'Copied' : st.copied === `x${f.id}` ? "Couldn't copy" : 'Copy'}</button>`}
                ${isDone && html`<a class="save" href=${f.outUrl} download=${f.outName} aria-label=${`Save ${f.outName}`}>Save</a>`}
                ${isDone && f.outText != null && textPanel(f)}
                ${isDone && f.meta && f.meta.missed && missedCard(f)}
              </li>`; })}
          </ul>
          ${failCard}`;
    const wsTool = isEdit && tool && CANVAS.includes(tool.id) ? tool : null;
    const openWs = () => M.swap(() => new Promise(r => this.setState({ ws: wsTool.id, wsZoom: 1 }, () => {
      window.scrollTo({ top: 0 }); const h = document.querySelector('.ws-head h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } r();
    })), 'open');
    const closeWs = () => M.swap(() => new Promise(r => this.setState({ ws: null }, r)), 'close');
    const handoff = wsTool && html`<div class="ws-hand">
      <span class="ws-hand-icon"><${Icon} d=${wsTool.icon} size=${26} /></span>
      <div><strong>${wsTool.label} opens in the editor</strong>
        <span class="muted">It opens full screen so you can ${({ sign: 'place your signature on the pages', redact: 'check every page before anything is removed', pages: 'see every page while you rearrange them', cutout: 'draw around what to keep', crop: 'drag a frame on each picture', blur: 'mark exactly what to hide' })[wsTool.id]}. ${m === n ? `Your ${m === 1 ? 'file goes' : `${m} files go`} with you.` : `Your ${m} ${wsTool.pdf ? `PDF${m === 1 ? '' : 's'}` : `picture${m === 1 ? '' : 's'}`} go with you; the other ${n - m} stay${n - m === 1 ? 's' : ''} here.`} Back to FileMill returns you to this step.</span></div>
      <span class="ws-hand-btns"><button type="button" class="btn-go" disabled=${!m} onClick=${openWs}>Open the editor<${Icon} d=${P.arrow} sw=${2.25} /></button>
        <button type="button" class="link-btn" onClick=${() => this.setState({ tool: null })}>Choose another tool</button></span>
    </div>`;
    const wsChunk = wsTool && { sign: signer, redact: redactor, pages: organizer, cutout: cutter, crop: cropper, blur: blurrer }[wsTool.id];
    const wsCur = wsTool && targets[Math.min(st.prev, Math.max(targets.length - 1, 0))];
    const wsZoomable = wsTool && wsTool.id !== 'pages', canvas = () => document.querySelector('.ws-tool .rd-page, .ws-tool .cut-stage, .ws-tool .bl-stage, .ws-tool .stage'), zoomTo = z => {
      const el = canvas(), w = el && el.getBoundingClientRect().width;
      this.setState({ wsZoom: Math.min(Math.max(+z.toFixed(3), 0.1), 8) }, () => M.grow(canvas(), w));
    };
    // A true 100% (mock "FileMill Edit v2"): one picture pixel per screen pixel, worked out from the size it shows at now.
    // 100% (real pixels) is worked out from the picture's width at Fit, measured once per file, so the readout
    // doesn't depend on whether the canvas has finished growing after a zoom.
    const actualZoom = () => {
      if (!wsCur || !wsCur.w) return null;
      if (st.wsZoom === 1) { const el = canvas(), w = el && el.getBoundingClientRect().width; if (w) this.wsFit = { id: wsCur.id, w }; }   // fresh at Fit (the window may have changed)
      const f = this.wsFit && this.wsFit.id === wsCur.id ? this.wsFit : null;
      if (f) return wsCur.w / (f.w * (window.devicePixelRatio || 1));
      const el = canvas(), w = el && el.getBoundingClientRect().width;
      if (!w) return null;
      return st.wsZoom * wsCur.w / (w * (window.devicePixelRatio || 1));
    };
    const az = wsZoomable && wsCur && wsCur.w ? (st.wsActual && st.wsActual.id === wsCur.id ? st.wsActual.z : actualZoom()) : null;
    this.wsKeys = wsZoomable && st.ws === (wsTool && wsTool.id) ? { in: () => zoomTo(st.wsZoom * 1.25), out: () => zoomTo(st.wsZoom / 1.25), fit: () => zoomTo(1), actual: () => { const z = st.wsActual && st.wsActual.id === (wsCur && wsCur.id) ? st.wsActual.z : actualZoom(); if (z) { this.setState({ wsActual: { id: wsCur.id, z: +z.toFixed(3) } }); zoomTo(z); } } } : null;
    const wsView = wsTool && st.ws === wsTool.id && st.step >= 2 && html`<section class="ws" aria-label=${`${wsTool.label} editor`}>
      <div class="ws-bar">
        <nav aria-label="Breadcrumb" class="ws-crumb"><button type="button" class="link-btn" onClick=${closeWs}>Tools</button><span aria-hidden="true">/</span><span aria-current="page">${wsTool.label}</span></nav>
        <button type="button" class="btn-sec ws-back" onClick=${closeWs}><${Icon} d="m12 19-7-7 7-7M19 12H5" size=${16} sw=${2.25} />Back to FileMill</button>
      </div>
      <div class=${`ws-grid${st.step === 3 ? ' is-done' : ''}`} style=${`--zoom:${st.wsZoom}`}>
        <aside class="ws-files" aria-label="Files">
          <h2>Files</h2>
          <ul>${targets.map((f, i) => html`<li key=${f.id}><button type="button" class="ws-file" aria-current=${f === wsCur ? 'true' : undefined} onClick=${() => this.setState({ prev: i })}>
            <span class="ws-file-thumb">${f.thumb ? html`<img src=${f.thumb} alt="" />` : html`<${Icon} d=${P.file} size=${20} />`}</span>
            ${f.job === 'done' && html`<span class="ws-tick" aria-label="Done">✓</span>`}<span class="ws-file-text"><strong>${f.name}</strong><span class="muted">${f.pages ? `${f.pages} page${f.pages === 1 ? '' : 's'} · ` : f.w ? `${f.w} × ${f.h} · ` : ''}${kb(f.bytes || (f.file && f.file.size) || 0)}</span></span></button></li>`)}</ul>
          <button type="button" class="chip ws-add" onClick=${() => this.input && this.input.click()}><${Icon} d="M5 12h14M12 5v14" size=${15} sw=${2.25} />Add files</button>
          <p class="muted ws-files-note">${targets.length > 1 ? `Click a file to work on it. ${wsTool.id === 'crop' && !st.cropEach ? 'The same frame applies to every picture.' : 'Each one keeps its own settings.'}` : 'Your original stays as it is.'}</p>
        </aside>
        <div class="ws-top">
          <span class="ws-name"><strong>${wsCur ? wsCur.name : ''}</strong></span>
          ${wsZoomable && html`<div role="group" aria-label="Zoom" class="ws-zoom">
            <button type="button" aria-pressed=${st.wsZoom === 1} title="Fit (0)" onClick=${() => zoomTo(1)}>Fit</button>
            ${az && html`<button type="button" aria-pressed=${Math.abs(az - st.wsZoom) < 0.01} title="Actual pixels (1)" onClick=${() => this.wsKeys && this.wsKeys.actual()}>100%</button>`}
            <span class="ws-zoom-sep" aria-hidden="true"></span>
            <button type="button" aria-label="Zoom out" title="Zoom out (−)" disabled=${st.wsZoom <= 0.1} onClick=${() => zoomTo(st.wsZoom / 1.25)}><${Icon} d="M5 12h14" size=${16} sw=${2.25} /></button>
            <span class="tnum" aria-live="polite">${az ? `${Math.round(100 * st.wsZoom / az)}%` : `${Math.round(st.wsZoom * 100)}%`}</span>
            <button type="button" aria-label="Zoom in" title="Zoom in (+)" disabled=${st.wsZoom >= 8} onClick=${() => zoomTo(st.wsZoom * 1.25)}><${Icon} d="M5 12h14M12 5v14" size=${16} sw=${2.25} /></button>
          </div>`}
        </div>
        <div class="ws-tool">${wsChunk}</div>
        <div class="ws-head"><h1>${wsTool.label}</h1><p class="muted">${WS_LEAD[wsTool.id]}</p></div>
        ${st.step === 3 && html`<div class="ws-done">${results}
          <div class="ws-done-btns"><button type="button" class="chip" disabled=${st.busy} onClick=${go(2)}>Make changes</button>
            <button type="button" class="link-btn" disabled=${st.busy} onClick=${closeWs}>Back to FileMill</button></div></div>`}
        <div class="ws-foot">${st.step === 2 && html`<button type="button" class="btn-go" disabled=${!chosen} onClick=${() => this.runAll()}>${runLabel}</button>
          <span class="muted">${m > 1 ? `Saves new copies. Your ${m} originals stay as they are.` : `Saves a new file. ${wsCur ? wsCur.name : 'The original'} stays as it is.`}</span>`}</div>
      </div>
    </section>`;
    const welcomeCard = st.welcome && !st.files.length && !needSignIn && html`<article class="welcome" aria-labelledby="wel-h">
      <button type="button" class="welcome-x" aria-label="Close welcome" onClick=${() => this.dismissWelcome()}><${Icon} d=${P.x} size=${18} sw=${2.5} /></button>
      <div><h2 id="wel-h">Welcome to FileMill</h2><span class="muted">Hello. What do you need to do today?</span></div>
      <ol class="welcome-steps">
        <li><span class="welcome-n">1</span><strong>Pick a tool</strong><span class="muted">Or press ${isMac ? '⌘K' : 'Ctrl K'} and say what you need.</span></li>
        <li><span class="welcome-n">2</span><strong>Add your file</strong><span class="muted">Drop it in, or choose it from your computer.</span></li>
        <li><span class="welcome-n">3</span><strong>Save the result</strong><span class="muted">${noKeep ? 'Nothing is kept on the server.' : st.mode === 'server' ? `It’s deleted from FileMill after ${ttlText}.` : 'Nothing leaves this computer.'}</span></li>
      </ol>
      <div class="welcome-btns">${sampleList.length > 0 && html`<button type="button" class="btn-go" onClick=${() => this.setState({ help: 'samples' })}>Try a sample</button>`}
        <button type="button" class=${sampleList.length ? 'btn-sec' : 'btn-go'} onClick=${() => this.dismissWelcome()}>Got it</button>
        <span class="muted welcome-keys">Press <kbd>?</kbd> for keyboard shortcuts.</span></div>
    </article>`;

    // ---- Convert (mock "FileMill Convert") --------------------------------------------------------------------------
    const cvMany = ok.length > 1, cvId = CV.includes(st.fmt) || CV_MORE.includes(st.fmt) ? st.fmt : this.cvBest(ok);
    const cvOuts = st.files.map(f => ({ f, o: this.cvOut(f, cvId, cvMany) })), cvLive = cvOuts.filter(x => !x.o.na).map(x => x.f);
    const exifN = st.files.filter(f => f.exif && f.status !== 'rejected').length, gpsN = st.files.filter(f => f.gps && f.status !== 'rejected').length;
    const keepMeta = this.keepDetails(), metaShow = st.mode === 'server' && exifN > 0 && cvId !== 'svg';
    const kinds = list => { const c = {}; list.forEach(f => { const k = f.cat === 'office' && f.status !== 'rejected' ? 'doc' : T.isPdf(f) ? 'pdf' : f.kind === 'photo' || /^hei[cf]$/i.test(f.ext || '') ? 'photo' : f.status === 'rejected' ? 'other' : 'pic'; c[k] = (c[k] || 0) + 1; }); return c; };
    const cvDesc = describeFiles(kinds(cvLive)), cvBest = this.cvBest(ok);
    const cvView = st.merged || jobsList.length ? (finished ? 'done' : 'working') : st.files.length ? 'files' : 'start';
    const naNames = cvOuts.filter(x => x.o.na && !x.o.soft && x.f.status !== 'rejected').map(x => x.f.name), softNames = cvOuts.filter(x => x.o.soft).map(x => x.f.name);
    const cvApplies = (cvLive.length ? `Applies to ${cvDesc}.` : `None of these files can become ${cvId.toUpperCase()}.`)
      + (softNames.length ? ` ${plainList(softNames)} stay${softNames.length === 1 ? 's' : ''} as ${softNames.length === 1 ? 'it is' : 'they are'}.` : '')
      + (naNames.length ? ` ${naNames.length === 1 ? `${naNames[0]} is` : `${naNames.length} files are`} left out.` : '');
    const cvFmts = [...CV, ...(CV_MORE.includes(cvId) ? [cvId] : [])].filter(id => !(id === 'svg' ? offT.includes('trace') || st.mode !== 'server' : offF.includes(id))).map(id => {
      const c = ok.filter(f => !this.cvOut(f, id, cvMany).na).length;
      return { id, label: id.toUpperCase(), on: id === cvId, dis: !c, best: id === cvBest && !!c, sub: !c ? (id === 'svg' ? 'Logos only' : 'Not for these') : c === ok.length ? (c === 1 ? CV_SUB[id] || '1 file' : `All ${c} files`) : `${c} of ${ok.length} files` };
    });
    const pickCv = id => this.setState({ fmt: id, combine: id === 'pdf' ? (st.combine || !st.fmt) : st.combine, cvQ: null });
    const cvGo = () => { if (st.fmt !== cvId) this.setState({ fmt: cvId }, () => this.runAll()); else this.runAll(); };
    const drop = st.drag && cvView === 'start';
    const dragDesc = describeFiles(st.dragKinds || {});
    const dragSugg = (() => { const c = st.dragKinds || {}, pics = (c.photo || 0) + (c.pic || 0), out = [];
      if (pics) out.push(['Turn into JPG', 'Convert']); if (pics + (c.pdf || 0) > 1) out.push(['Put them in one PDF', 'Convert']);
      if (pics) out.push(['Shrink for email', 'Edit']); if (c.pdf && !pics) out.push(['PDF pages to pictures', 'Convert']); return out.slice(0, 3); })();
    const cvJobs = [
      { from: 'HEIC', to: 'JPG', t: 'iPhone photos to JPG', sub: 'So they open on any computer.', fmt: 'jpg', server: true },
      { from: 'Pictures', to: 'PDF', t: 'Pictures into a PDF', sub: 'One file to email or print.', fmt: 'pdf', combine: true, server: true },
      { from: 'PDF', to: 'Pictures', t: 'PDF pages to pictures', sub: 'One JPG or PNG per page.', fmt: 'jpg', server: true },
      { from: 'WEBP · PNG', to: 'JPG', t: 'Web images to JPG', sub: 'For forms that only take JPG.', fmt: 'jpg' },
      { from: 'Word · Excel', to: 'PDF', t: 'Office files to PDF', sub: (st.engines || {}).office ? 'Word, Excel and PowerPoint, as they print.' : 'Not set up on this server. Ask IT if you need it.', fmt: 'pdf', server: true, off: !(st.engines || {}).office },
      { from: 'Logo', to: 'SVG', t: 'Logo to SVG (Trace)', sub: 'Redraws a logo so it stays sharp at any size.', fmt: 'svg', server: true, tool: 'trace' },
    ].map(j => ({ ...j, off: j.off || (j.server && st.mode !== 'server') || (j.tool ? offT.includes(j.tool) : offF.includes(j.fmt)), sub: !j.off && j.server && st.mode !== 'server' ? `${serverWord} · ${j.sub}` : j.sub }));
    const cvQs = Q_DEFAULT[cvId] ? CV_QUALITY : null, cvQv = st.cvQ || Q_DEFAULT[cvId];
    const isImg = name => /\.(png|jpe?g|webp|gif|bmp)$/i.test(name || '');
    const failedN = jobsList.filter(f => f.job === 'err').length;
    const doneDesc = describeFiles(kinds(done.flatMap(f => f.id === 'merged' ? [] : [f])));
    const hEdit = (t, id) => [t, { act: 'edit', tool: id, active: 'edit' }], hPdf = ['Put them in one PDF', { act: 'convert', fmt: 'pdf', combine: true, active: 'convert' }];
    const outs = done.filter(f => f.outName && !/\.(txt|zip|svg)$/i.test(f.outName)), outPdf = outs.length && outs.every(f => /\.pdf$/i.test(f.outName));
    const handoffs = !outs.length ? [] : (outPdf ? [hEdit('Make a PDF smaller', 'pdfcompress'), hEdit('Sign a PDF', 'sign'), hEdit('Protect a PDF', 'protect')]
      : [hEdit('Shrink for email', 'compress'), hEdit('Blur faces', 'blur'), ...(outs.length > 1 ? [hPdf] : [])])
      .filter(([, g]) => !g.tool || (g.tool !== st.tool || st.act !== 'edit') && !offT.includes(g.tool) && (st.mode === 'server' || !(TL.find(t => t.id === g.tool) || {}).server)).slice(0, 3);
    const mx = [['HEIC', 'iPhone photos', 'heic'], ['JPG', 'Photos', 'jpg'], ['PNG', 'Screenshots, logos', 'png'], ['WEBP', 'Images from websites', 'webp'], ['PDF', 'One picture per page', 'pdf'], ['Word, Excel', 'Office files', 'office']];
    const mxCell = (from, to) => {
      if (from === 'office') return !(st.engines || {}).office || st.mode !== 'server' ? (to === 'pdf' ? ['Off', 'off'] : ['—', 'no']) : ['pdf', 'jpg', 'png'].includes(to) ? ['Yes', 'yes'] : ['—', 'no'];
      if (from === to) return ['Same', 'no'];
      const f = from === 'pdf' ? { name: 'x.pdf', ext: 'pdf', kind: null } : { name: `x.${from}`, ext: from, kind: from === 'png' ? 'graphic' : 'photo' };
      if (to === 'svg' && from === 'heic') return ['—', 'no'];
      const o = this.cvOut(f, to, false);
      return o.na ? [o.why.includes('server') || o.why.includes('switched off') ? 'Off' : '—', o.why.includes('server') || o.why.includes('switched off') ? 'off' : 'no'] : to === 'svg' ? ['Trace', 'trace'] : ['Yes', 'yes'];
    };
    // Recent results in this browser (FM-107), under the drop zone on both pages.
    const recentBox = st.recent.length > 0 && html`<details class="recent">
            <summary>Recent results in this browser <span class="muted">(${st.recent.length}, last hour)</span></summary>
            <ul class="recent-list">
              ${st.recent.map(r => html`<li key=${r.id}>
                <span class="recent-name">${r.name}</span><span class="muted tnum">${kb(r.size)} · ${new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                <button type="button" class="save" aria-label=${`Save ${r.name} again`} onClick=${() => { const u = URL.createObjectURL(r.blob), a = document.createElement('a'); a.href = u; a.download = r.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }}>Save</button>
              </li>`)}
            </ul>
            <button type="button" class="link-btn" onClick=${async () => { await Recent.clear(); this.loadRecent(); }}>Clear this list</button>
            <p class="muted recent-note">Kept only in this browser, for an hour. Cleared when you sign out.</p>
          </details>`;
    const doneBox = html`<div class="cv-done">
          <div class=${`cv-done-box${done.length ? '' : ' is-fail'}`}>${done.length ? html`<${Icon} d="m8.5 12 2.5 2.5 4.5-5" size=${28} sw=${2.25}><circle cx="12" cy="12" r="10" /></${Icon}>` : html`<${Icon} d=${P.x} size=${28} sw=${2.25} />`}
            <span><strong id="cvp-h">${!done.length ? 'Nothing was saved' : failedN ? `${done.length} ready, ${failedN} need${failedN === 1 ? 's' : ''} you` : done.some(f => f.meta && f.meta.missed && !f.split) ? 'Smaller, but not under the size' : 'All done'}</strong>
              ${done.length > 0 && html`<span class="tnum">${st.merged ? `${st.merged.count} files in one PDF` : doneDesc[0].toUpperCase() + doneDesc.slice(1)}: ${kb(totIn)} → ${kb(totOut)}${dTot < -0.5 ? `, ${pct(dTot)}` : ''}</span>`}
              ${done.length > 0 && done.some(f => f.exif) && (!keepMeta || st.mode !== 'server') && html`<span class="cv-meta-gone"><${Icon} d=${`${PIN}M3 3l18 18`} size=${16} sw=${2.5} />Location and camera details removed</span>`}</span></div>
          ${done.length === 1 && html`<a class="btn-go cv-save" href=${done[0].outUrl} download=${done[0].outName}><${Icon} d=${P.download} sw=${2.25} />Save</a>`}
          ${done.length > 1 && html`<button type="button" class="btn-go cv-save" onClick=${downloadAll} disabled=${st.saving}><${Icon} d=${P.download} sw=${2.25} />${st.savingSlow ? 'Saving…' : `Save all (${done.length} files)`}</button>`}
          ${st.saved && html`<span class="saved-note">${st.saved}</span>`}
          <span class="muted cv-keep">${keepNote}</span>
          ${handoffs.length > 0 && html`<div class="cv-hand"><span class="cv-seg-label">Do something else with these</span>
            <div class="chips">${handoffs.map(([t, g]) => html`<button key=${t} type="button" class="chip cv-hand-chip" onClick=${() => this.handOff(g)}>${t}<${Icon} d=${P.arrow} size=${14} sw=${2.5} /></button>`)}</div></div>`}
          <button type="button" class="link-btn" onClick=${() => this.startOver()}>Start again</button>
        </div>`;
    const convertPage = html`<div class="area-page">
  <div class="area-head"><div class="wrap area-head-in">
    <div><h1 id="cv-h">Convert</h1><p>Turn a file into another type. Drop one file or a whole folder’s worth.</p></div>
    <button type="button" class="area-link" onClick=${() => this.setState({ help: 'matrix' })}>What can I convert?</button>
  </div></div>
  <div class="wrap area-main">
    ${signInCard ? html`<div class="card cv-signin">${signInCard}</div>` : cvView === 'start' ? html`
    <section class="cv-drop-card" aria-label="Add files">
      <div class=${`cv-drop${drop ? ' is-over' : ''}`}>
        ${drop ? html`<div class="cv-drop-label"><strong class="cv-drop-title">${dragDesc[0].toUpperCase() + dragDesc.slice(1)}</strong><span>Let go to add ${(st.dragN || 0) === 1 ? 'it' : 'them'}. Then you can:</span></div>
          <div class="cv-sugg">${dragSugg.map(([t, w]) => html`<span key=${t} class="cv-chip">${t}<span class="muted">${w}</span></span>`)}</div>`
        : html`<div class="cv-drop-label"><span class="cv-drop-icon"><${Icon} d=${P.upload} size=${28} /></span><strong class="cv-drop-title">Drop files here</strong><span class="muted">Photos, PDFs, scans and logos. As many as you like.</span></div>
          <div class="cv-drop-btns"><button type="button" class="btn-go" onClick=${() => this.input && this.input.click()}>Choose files</button>
            ${sampleList.length > 0 && html`<button type="button" class="link-btn" onClick=${() => this.setState({ help: 'samples' })}>Try a sample</button>`}</div>
          <span class="muted cv-drop-hint">Or press ${isMac ? '⌘O' : 'Ctrl+O'}, or paste with ${isMac ? '⌘V' : 'Ctrl+V'}.</span>`}
      </div>
    </section>
    ${recentBox && html`<div class="cv-recent">${recentBox}</div>`}
    ${welcomeCard}
    <section class="cv-jobs" aria-labelledby="cvj-h"><h2 id="cvj-h">Common jobs</h2>
      <div class="cv-job-grid">${cvJobs.map(j => html`<button key=${j.t} type="button" class=${`cv-job${j.off ? ' is-off' : ''}`} aria-disabled=${j.off ? 'true' : undefined} onClick=${() => !j.off && this.cvJob(j)}>
        <span class="cv-job-io"><span>${j.from}</span><${Icon} d=${P.arrow} size=${16} sw=${2.5} /><span class="to">${j.to}</span></span>
        <strong>${j.t}</strong><span class="muted">${j.sub}</span></button>`)}</div>
    </section>` : html`
    <div class="cv-two">
      <section class="cv-panel" aria-labelledby="cvf-h">
        <div class="cv-panel-top"><h2 id="cvf-h">${cvView === 'done' ? 'Ready' : cvView === 'working' ? 'Converting' : 'Your files'}</h2>
          <span class="muted">${cvView === 'done' ? `${done.length} file${done.length === 1 ? '' : 's'}${failedN ? `, ${failedN} need${failedN === 1 ? 's' : ''} you` : ''}` : `${plural} · ${kb(ok.reduce((a, f) => a + f.bytes, 0))}`}</span>
          ${cvView === 'files' && html`<span class="cv-list-btns"><button type="button" class="btn-sec small" onClick=${() => this.input && this.input.click()}>Add more</button>
            <button type="button" class="link-btn" onClick=${() => this.startOver()}>Clear all</button></span>`}</div>
        ${cvView !== 'done' ? html`<ul class="files cv-files" aria-live="polite">
          ${cvOuts.map(({ f, o }) => { const grey = (o.na && !o.soft) || f.status === 'rejected', busyF = cvView === 'working' && f.job;
            return html`<li key=${f.id} data-k=${f.id} class=${`file cv-row${grey ? ' is-out' : ''}${f.status === 'rejected' ? ' is-rejected' : ''}`}>
            <span class="thumb">${f.thumb ? html`<span aria-hidden="true" style=${`background-image:url(${f.thumb})`}></span>` : html`<${Icon} d=${P.file} size=${20} />`}<span class="cv-ext" aria-hidden="true">${(f.ext || '').toUpperCase()}</span></span>
            <span class="file-text">
              <span class="cv-name"><span class="file-name">${f.name}</span>${f.status !== 'rejected' && html`<span class="cv-type">${T.isPdf(f) ? `PDF${f.pages > 1 ? ` · ${f.pages} pages` : ''}` : (f.ext || '').toUpperCase()}</span>`}${f.gps && f.status !== 'rejected' && html`<span class="cv-gps"><${Icon} d=${PIN} size=${12} sw=${2.5} />Has location</span>`}${f.protected && f.status !== 'rejected' && html`<span class="cv-gps is-lock">Has a password</span>`}</span>
              ${f.status === 'rejected' ? html`<span class="file-err">${f.err}</span>`
                : html`<span class="file-meta">${f.w ? `${f.w}×${f.h} · ` : ''}${kb(f.bytes)}${f.reading ? ' · reading…' : ''}<span class=${o.na ? '' : 'cv-out'}>${cvView === 'working' && !f.job ? ' · stays as it is' : o.na ? o.why : o.t}</span></span>`}
              ${busyF && html`<span class="cv-prog"><span class="progress"><span style=${`--p:${f.job === 'done' || f.job === 'err' ? 1 : f.job === 'busy' ? .5 : 0}`}></span></span><span class="muted">${f.job === 'done' ? 'Done' : f.job === 'err' ? 'Didn’t work' : f.job === 'busy' ? 'Working…' : 'Waiting'}</span></span>`}
            </span>
            ${cvView === 'files' && cvId === 'pdf' && cvMany && st.combine && f.status !== 'rejected' && html`<span class="cv-order">
              <button type="button" class="sq small" aria-label=${`Move ${f.name} up`} disabled=${ok[0] === f} onClick=${() => this.move(f.id, -1)}><${Icon} d=${P.up} size=${16} sw=${2.25} /></button>
              <button type="button" class="sq small" aria-label=${`Move ${f.name} down`} disabled=${ok[ok.length - 1] === f} onClick=${() => this.move(f.id, 1)}><${Icon} d=${P.down} size=${16} sw=${2.25} /></button></span>`}
            ${cvView === 'files' && html`<button type="button" class="rm" aria-label=${`Remove ${f.name}`} onClick=${e => { const row = e.currentTarget.closest('.file'); M.leave(row, row && row.parentElement, '.file', () => new Promise(r => this.removeFile(f, r))); }}><${Icon} d=${P.x} /></button>`}
          </li>`; })}
        </ul>` : html`<div class="cv-results">
          ${(st.merged ? [st.merged] : jobsList).map(f => f.job === 'done' ? html`<article key=${f.id} class="cv-res">
              <span class="cv-res-pic">${isImg(f.outName) ? html`<img src=${f.outUrl} alt="" />` : f.thumb ? html`<span aria-hidden="true" style=${`background-image:url(${f.thumb})`}></span>` : html`<${Icon} d=${P.file} size=${28} />`}<span class="cv-res-ext">${(f.outName.split('.').pop() || '').toUpperCase()}</span></span>
              <strong class="job-title">${f.outName}</strong>
              <span class="cv-story tnum">${kb(f.bytes)} → ${kb(f.outBytes)}${f.outBytes < f.bytes ? `, ${pct((f.outBytes - f.bytes) / f.bytes * 100)}` : ''}</span>
              ${f.note && html`<span class="muted cv-res-note">${f.note}</span>`}
              <span class="cv-res-btns"><a class="btn-sec small" href=${f.outUrl} download=${f.outName} aria-label=${`Save ${f.outName}`}>Save</a>
                ${canCopy && isImg(f.outName) && html`<button type="button" class="btn-sec small" aria-label=${`Copy ${f.outName}`} onClick=${() => this.copyResult(f)}>${st.copied === f.id ? 'Copied' : st.copied === `x${f.id}` ? "Couldn't copy" : 'Copy'}</button>`}</span>
            </article>` : f.job === 'err' ? html`<article key=${f.id} class="cv-res-fail" role="alert">
              <div class="cv-fail-box"><${Icon} d=${f.locked ? 'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM7 11V7a5 5 0 0 1 10 0v4' : 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01'} size=${26} sw=${2.25} />
                <span><strong>${f.locked ? 'This PDF has a password' : 'Didn’t work'}</strong>${!f.locked && html`<span>${f.err2}</span>`}<span class="muted">${f.name} · your original hasn’t changed</span></span></div>
              ${f.locked ? lockForm(f) : html`<button type="button" class="btn-go" onClick=${() => this.runAll()}>Try again</button>`}
            </article>` : f.job === 'busy' ? html`<article key=${f.id} class="cv-res-fail is-busy" aria-busy="true"><span class="muted">Unlocking ${f.name}…</span></article>` : null)}
        </div>`}
        ${st.lateWeb && html`<p class="keep-note" role="status">“${st.lateWeb}” arrived after these files started, so it wasn't added. Drop it in again.</p>`}
      </section>
      <section class="cv-panel" aria-labelledby="cvp-h">
        ${cvView !== 'done' ? html`
          <h2 id="cvp-h">Turn into</h2>
          <div role="radiogroup" aria-label="Turn into" class="cv-fmts">${cvFmts.map(f => html`<button key=${f.id} type="button" role="radio" aria-checked=${f.on} disabled=${f.dis || cvView === 'working'} class=${`cv-fmt${f.on ? ' is-on' : ''}`} onClick=${() => pickCv(f.id)}>
            <strong>${f.label}</strong><span class="muted">${f.sub}</span>${f.best && html`<span class="cv-best">Best for these</span>`}</button>`)}</div>
          <div class="cv-why"><strong>${CV_WHY[cvId]}</strong><span>${cvApplies}</span>${warn && cvId !== 'svg' && html`<span class="cv-warn" role="status">${warn}</span>`}</div>
          ${metaShow && html`<div class="cv-meta">
            <button type="button" role="switch" class="adm-sw" aria-checked=${keepMeta} aria-labelledby="cv-meta-l" aria-describedby="cv-meta-d" disabled=${cvView === 'working'} onClick=${() => this.setState({ cvKeep: !keepMeta })}><span aria-hidden="true"></span></button>
            <span><span class="cv-meta-t"><strong id="cv-meta-l">Keep photo details (date, camera, place)</strong>${gpsN > 0 && html`<span class="cv-meta-rec">Off recommended</span>`}</span>
              <span id="cv-meta-d" class="muted" aria-live="polite">${gpsN ? (keepMeta ? `${gpsN === 1 ? 'This photo records' : `${gpsN} of these photos record`} where ${gpsN === 1 ? 'it was' : 'they were'} taken. Anyone you send ${gpsN === 1 ? 'it' : 'them'} to can see the place.` : `${gpsN === 1 ? 'This photo records' : 'These photos record'} where ${gpsN === 1 ? 'it was' : 'they were'} taken, so this is off for this batch. It’s usually on.`) : (keepMeta ? 'On by default. These photos don’t record a place.' : 'The date and camera details will be removed.')}</span></span>
          </div>`}
          <button type="button" class="cv-more-btn" aria-expanded=${!!st.moreOpen} onClick=${() => this.setState({ moreOpen: !st.moreOpen })}><${Icon} d=${P.down} size=${16} sw=${2.5} />More options</button>
          ${st.moreOpen && html`<div class="cv-more">
            ${cvQs && html`<div role="radiogroup" aria-label="Quality" class="cv-seg-wrap"><span class="cv-seg-label">Quality</span><div class="cv-seg">${cvQs.map(([t, q]) => html`<button key=${t} type="button" role="radio" aria-checked=${cvQv === q} class=${cvQv === q ? 'is-on' : ''} onClick=${() => this.setState({ cvQ: q })}>${t}</button>`)}</div></div>`}
            ${cvId === 'pdf' && cvMany && html`<div role="radiogroup" aria-label="PDF files" class="cv-seg-wrap"><span class="cv-seg-label">PDF files</span><div class="cv-seg">${[[true, 'One PDF'], [false, 'One PDF per file']].map(([v, t]) => html`<button key=${t} type="button" role="radio" aria-checked=${!!st.combine === v} class=${!!st.combine === v ? 'is-on' : ''} onClick=${() => this.setState({ combine: v })}>${t}</button>`)}</div></div>`}
            ${showDpi && cvId !== 'pdf' && cvId !== 'svg' && html`<div role="radiogroup" aria-label="PDF pages as pictures" class="cv-seg-wrap"><span class="cv-seg-label">PDF pages as pictures</span><div class="cv-seg">${DPIS.map(([d, t]) => html`<button key=${d} type="button" role="radio" aria-checked=${(st.cvDpi || 200) === d} class=${(st.cvDpi || 200) === d ? 'is-on' : ''} onClick=${() => this.setState({ cvDpi: d })}>${t}</button>`)}</div></div>`}
            ${cvId === 'ico' && html`<div class="cv-seg-wrap"><span class="cv-seg-label">Icon sizes</span><div class="chips" role="group" aria-label="Icon sizes in the file">${ICO_SIZES.map(z => html`<button key=${z} type="button" class="chip" aria-pressed=${st.cvIco.includes(z)} onClick=${() => this.setState(s => ({ cvIco: s.cvIco.includes(z) ? (s.cvIco.length > 1 ? s.cvIco.filter(x => x !== z) : s.cvIco) : [...s.cvIco, z].sort((a, b) => a - b) }))}>${z}</button>`)}</div></div>`}
            ${CV_MORE.some(id => !offF.includes(id)) && html`<div class="cv-seg-wrap"><span class="cv-seg-label">Other formats</span><div class="chips" role="group" aria-label="Other formats">${CV_MORE.filter(id => !offF.includes(id)).map(id => { const c = ok.filter(f => !this.cvOut(f, id, cvMany).na).length;
              return html`<button key=${id} type="button" class="chip" aria-pressed=${cvId === id} disabled=${!c} onClick=${() => pickCv(id)}>${id.toUpperCase()}</button>`; })}</div></div>`}
          </div>`}
          <div class="cv-go-row">${cvView === 'working'
            ? html`<span class="cv-working tnum" aria-live="polite">${busyTitle}</span><button type="button" class="link-btn" onClick=${() => this.cancelRun()}>Cancel</button>`
            : html`<button type="button" class="btn-go cv-go" disabled=${!cvLive.length || st.busy} onClick=${cvGo}>${cvLive.length ? `Turn ${cvDesc} into ${cvId.toUpperCase()}` : 'Nothing to convert'}</button>`}</div>`
        : doneBox}
      </section>
    </div>`}
  </div>
</div>`;
    const matrixDlg = st.help === 'matrix' && html`<div class="search-backdrop" onPointerDown=${e => { if (e.target === e.currentTarget) this.setState({ help: null }); }}>
  <div class="keys-dlg mx-dlg" role="dialog" aria-modal="true" aria-labelledby="mx-h" tabindex="-1" ref=${el => { if (el && !el.contains(document.activeElement)) el.focus(); }}
    onKeyDown=${e => { if (e.key === 'Escape') { e.stopPropagation(); this.setState({ help: null }); } }}>
    <div class="keys-top"><h2 id="mx-h">What can I convert?</h2><button type="button" class="keys-x" aria-label="Close" onClick=${() => this.setState({ help: null })}><kbd>Esc</kbd></button></div>
    <table class="mx"><thead><tr><th scope="col" class="mx-corner">From ↓ To →</th>${CV.map(c => html`<th key=${c} scope="col">${c.toUpperCase()}</th>`)}</tr></thead>
      <tbody>${mx.map(([from, hint, id]) => html`<tr key=${id}><th scope="row">${from}<span class="muted">${hint}</span></th>${CV.map(to => { const [t, k] = mxCell(id, to); return html`<td key=${to}><span class=${`mx-${k}`}>${t}</span></td>`; })}</tr>`)}</tbody></table>
    <p class="muted smp-lead">“Off” means it isn’t set up here${st.mode !== 'server' ? ' (this page is working without the FileMill server)' : ''}. “Trace” redraws a logo as shapes, so it works best on simple logos. TIFF, GIF, BMP and ICO are under More options.</p>
  </div>
</div>`;

    const toolOptions = html`            ${tool && CANVAS.includes(tool.id) && handoff}

            ${tool && tool.id === 'resize' && html`<div class="tool-panel tight">
              <span class="field-label">Longest side</span>
              <div role="group" aria-label="Longest side" class="chips">
                ${[[3840, '4K'], [1920, 'HD'], [1280, 'Web'], [800, 'Email']].map(([v, sub]) => html`<button key=${v} type="button" class="chip size" aria-pressed=${st.max === v} onClick=${() => this.setState({ max: v })}>${v}<small>${sub}</small></button>`)}
                <label class="custom">Custom<input type="number" min="16" max="10000" value=${st.max} aria-label="Custom longest side in pixels"
                  onChange=${e => { const v = Math.round(+e.target.value); if (v >= 16) this.setState({ max: Math.min(v, 10000) }); else e.target.value = st.max; }} />px</label>
              </div>
              ${resizeFirst && html`<div class="info tnum">${resizeFirst.s >= 1
                ? `${pf.name} is already ${Math.max(W, H)} px or smaller and stays as it is.`
                : `${pf.name}: ${W} × ${H} → ${resizeFirst.w} × ${resizeFirst.h} px${m > 1 ? `, and the same limit for the other ${m - 1}` : ''}`}</div>`}
              ${previewBox}
            </div>`}

            ${tool && tool.id === 'compress' && html`<div class="tool-panel tight">
              ${howSmall}
              ${st.bySize ? targetPicker('FileMill lowers the quality first, and only then the picture\'s size, until it fits.') : html`<label class="ctl">
                <span class="q-head"><span>Quality · ${st.quality}</span><span>${st.quality >= 85 ? 'Barely smaller' : st.quality >= 70 ? 'Balanced' : 'Much smaller'}</span></span>
                <input class="range" type="range" min="40" max="95" step="5" value=${st.quality} onInput=${e => this.setState({ quality: +e.target.value })} />
                <span class="q-foot"><span>Smaller file</span><span>Sharper picture</span></span>
              </label>
              <div class="info muted">JPG and WEBP use this quality. PNG stays lossless. If a result isn't smaller, you get the original back.</div>`}
              ${previewBox}
            </div>`}

            ${ocrPanel}
            ${tool && tool.id === 'clean' && html`<div class="note-box"><strong>Removes location, camera and date data.</strong> <span>The picture looks the same. Use before sending photos outside the company.</span></div>`}

            ${tool && m < n && html`<div class="info muted">${tool.label} works on ${tool.pdf ? 'PDFs' : 'pictures'} only, so it skips the ${n - m} ${tool.pdf ? 'picture' : 'PDF'}${n - m > 1 ? 's' : ''}.</div>`}

            ${tool && tool.id === 'split' && html`<div class="tool-panel tight">
              <div role="group" aria-label="How to split" class="chips">
                ${[['each', 'Every page'], ['extract', 'Pull out pages'], ['ranges', 'Split into parts']].map(([id, label]) => html`<button key=${id} type="button" class="chip" aria-pressed=${st.split.mode === id} onClick=${() => this.setState(s => ({ split: { ...s.split, mode: id } }))}>${label}</button>`)}
              </div>
              ${st.split.mode !== 'each' && html`<label class="ctl">
                <span class="field-label">Pages</span>
                <input class="text-in" type="text" inputmode="numeric" autocomplete="off" placeholder="e.g. 1-3, 5, 8-" value=${st.split.ranges}
                  onInput=${e => { const v = e.target.value; this.setState(s => ({ split: { ...s.split, ranges: v } })); }} />
              </label>`}
              <div class="info muted">${{
                each: 'Every page becomes its own PDF. You get them all in one ZIP.',
                extract: 'The pages you list go into one new PDF, in that order. "8-" means page 8 to the end.',
                ranges: 'Each group between commas becomes its own PDF, e.g. "1-3, 4-6" gives two. You get them in one ZIP.',
              }[st.split.mode]}</div>
            </div>`}

            ${tool && tool.id === 'pdfcompress' && html`<div class="tool-panel tight">
              ${howSmall}
              ${st.bySize ? targetPicker('FileMill uses the lightest compression that fits. Text stays sharp.') : html`<div role="group" aria-label="How small" class="chips">
                ${[['small', 'Smallest'], ['balanced', 'Balanced'], ['light', 'Best quality']].map(([id, label]) => html`<button key=${id} type="button" class="chip" aria-pressed=${st.level === id} onClick=${() => this.setState({ level: id })}>${label}</button>`)}
              </div>
              <div class="info muted">Shrinks the photos and scans inside the PDF. Text stays sharp. If a result isn't smaller, you get the original back.</div>`}
            </div>`}

            ${tool && tool.id === 'trace' && html`<div class="tool-panel tight">
              <div class="ctl"><span class="field-label">Colours</span>
                <div role="group" aria-label="Colours" class="chips">
                  ${[['color', 'Full colour'], ['bw', 'Black & white']].map(([id, label]) => html`<button key=${id} type="button" class="chip" aria-pressed=${st.trace.colors === id} onClick=${() => this.setState(s => ({ trace: { ...s.trace, colors: id } }))}>${label}</button>`)}
                </div></div>
              <div class="ctl"><span class="field-label">Detail</span>
                <div role="group" aria-label="Detail" class="chips">
                  ${[['simple', 'Simple'], ['balanced', 'Balanced'], ['detailed', 'Detailed']].map(([id, label]) => html`<button key=${id} type="button" class="chip" aria-pressed=${st.trace.detail === id} onClick=${() => this.setState(s => ({ trace: { ...s.trace, detail: id } }))}>${label}</button>`)}
                </div></div>
              <div class="info muted">${st.trace.colors === 'bw' ? 'Black & white suits signatures, stamps and line drawings.' : 'Full colour suits logos and icons with a few flat colours.'} You get an SVG that stays sharp at any size. Photos don't trace well.</div>
            </div>`}

            ${tool && tool.id === 'rename' && html`<div class="tool-panel tight">
              <label class="ctl"><span class="field-label">Name pattern</span>
                <input class="text-in mono" type="text" spellcheck="false" autocomplete="off" value=${rn.pat} onInput=${e => setRename({ pat: e.target.value })} /></label>
              <div class="chips"><span class="chips-label">Insert</span>
                ${T.RENAME_TOKENS.map(([t, what]) => html`<button key=${t} type="button" class="token" title=${what} onClick=${() => setRename({ pat: rn.pat + t })}>${t}</button>`)}
                <span class="chips-label">${T.RENAME_TOKENS.map(x => x[1]).join(' · ')}</span>
              </div>
              <div class="switch-row">
                ${[['lower', 'Lower case'], ['dash', 'Spaces → dashes']].map(([k, label]) => html`<button key=${k} type="button" role="switch" class="switch" aria-checked=${!!rn[k]} onClick=${() => setRename({ [k]: !rn[k] })}>
                  ${label}<span class="switch-track" aria-hidden="true"><span></span></span></button>`)}
              </div>
              <div class="rn-list" role="table" aria-label="New names">
                ${ok.map((f, i) => html`<div key=${f.id} class="rn-row" role="row">
                  <span class="rn-from" role="cell">${f.name}</span><span aria-hidden="true" class="rn-arrow">→</span>
                  <strong class=${`rn-to${renamed[i] && renamed[i].problem ? ' is-bad' : ''}`} role="cell">${renamed[i] && renamed[i].name}</strong>
                </div>`)}
              </div>
              ${renameProblem && html`<div role="alert" class="rn-warn">${T.RENAME_PROBLEMS[renameProblem]}</div>`}
              <div class="info muted">Renamed copies are saved to one folder, or one ZIP. Nothing is uploaded, and your originals keep their names.</div>
            </div>`}

            ${tool && tool.id === 'adjust' && html`<div class="tool-panel">
              <svg class="svg-defs" aria-hidden="true" focusable="false"><filter id="fm-adjust" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=${T.adjustSvgValues(st.adjust)} /></filter></svg>
              <div class="cmp">
                ${pf && pf.thumb && html`<img src=${pf.thumb} alt=${`${pf.name}, after adjusting`} draggable="false" style="filter:url(#fm-adjust)" />
                <span class="cmp-before" style=${`clip-path:inset(0 ${100 - st.adjSplit}% 0 0)`}><img src=${pf.thumb} alt="" draggable="false" /></span>`}
                <span class="cmp-line" aria-hidden="true" style=${`left:${st.adjSplit}%`}></span>
                <span class="cmp-tag is-left" aria-hidden="true">Before</span><span class="cmp-tag is-right" aria-hidden="true">After</span>
              </div>
              <input class="range" type="range" min="0" max="100" value=${st.adjSplit} aria-label="Before and after divider" onInput=${e => this.setState({ adjSplit: +e.target.value })} />
              <div role="group" aria-label="Presets" class="chips">
                ${[['none', 'Original'], ['bright', 'Brighter'], ['vivid', 'Vivid'], ['warm', 'Warm'], ['bw', 'Black & white']].map(([id, label]) => html`<button key=${id} type="button" class="pill" aria-pressed=${st.adjPreset === id}
                  onClick=${() => { const [b, c, s, w] = T.ADJUST_PRESETS[id]; this.setState({ adjPreset: id, adjust: { b, c, s, w } }); }}>${label}</button>`)}
              </div>
              <div class="adj-grid">
                ${[['b', 'Brightness'], ['c', 'Contrast'], ['s', 'Saturation'], ['w', 'Warmth']].map(([k, label]) => { const v = st.adjust[k]; return html`<label key=${k} class="ctl">
                  <span class="q-head"><span>${label}</span><span class="tnum">${v > 0 ? `+${v}` : v}</span></span>
                  <input class="range" type="range" min="-50" max="50" value=${v} onInput=${e => { const n = +e.target.value; this.setState(s => ({ adjPreset: 'custom', adjust: { ...s.adjust, [k]: n } })); }} />
                </label>`; })}
              </div>
              <div class="crop-foot">
                <span class="tnum">${m > 1 ? `Same settings for all ${m} photos` : 'Saves a new copy; the original stays as it is'}</span>
                ${targets.length > 1 && html`<span class="pager">
                  <button type="button" class="sq small" aria-label="Previous file" onClick=${() => this.setState({ prev: (pIdx - 1 + targets.length) % targets.length })}><${Icon} d=${P.chevL} size=${16} sw=${2.25} /></button>
                  <span class="pager-label">${pIdx + 1} of ${targets.length}</span>
                  <button type="button" class="sq small" aria-label="Next file" onClick=${() => this.setState({ prev: (pIdx + 1) % targets.length })}><${Icon} d=${P.chevR} size=${16} sw=${2.25} /></button>
                </span>`}
              </div>
            </div>`}

            ${tool && tool.id === 'protect' && html`<div class="tool-panel prot">
              <div class="prot-page" aria-hidden="true" style=${protectThumb ? `background-image:url(${protectThumb})` : ''}>
                ${pr.wm && html`<span class="prot-wm" style=${`font-size:${Math.min(40, 250 / (Math.max(pr.text.trim().length, 1) * .74)).toFixed(1)}px`}>${pr.text}</span>`}
                ${pr.num && html`<span class="prot-num" style=${`text-align:${pr.pos}`}>1 / ${(protectFile && protectFile.pages) || 1}</span>`}
                ${pr.pw && !pwShort && html`<span class="prot-lock">Password</span>`}
              </div>
              <div class="prot-ctl">
                ${[['wm', 'Watermark'], ['num', 'Page numbers'], ['pw', 'Password to open']].map(([k, label]) => html`<button key=${k} type="button" role="switch" class="switch" aria-checked=${!!pr[k]} onClick=${() => setProtect({ [k]: !pr[k] })}>
                  ${label}<span class="switch-track" aria-hidden="true"><span></span></span></button>`)}
                ${pr.wm && html`<label class="ctl"><span class="field-label">Watermark text</span>
                  <input class="text-in" type="text" maxlength="24" value=${pr.text} onInput=${e => setProtect({ text: e.target.value })} /></label>`}
                ${pr.num && html`<div class="ctl"><span class="field-label">Page number position</span>
                  <div role="group" aria-label="Page number position" class="chips">
                    ${[['left', 'Left'], ['center', 'Centre'], ['right', 'Right']].map(([id, label]) => html`<button key=${id} type="button" class="chip" aria-pressed=${pr.pos === id} onClick=${() => setProtect({ pos: id })}>${label}</button>`)}
                  </div></div>`}
                ${pr.pw && html`<label class="ctl"><span class="field-label">Open password</span>
                  <input class="text-in" type="password" autocomplete="new-password" maxlength="128" value=${pr.pass} onInput=${e => setProtect({ pass: e.target.value })} />
                  <span class=${`pw-hint${pwShort ? ' is-warn' : ''}`}>${pwShort ? 'At least 8 characters' : 'Long enough'}</span></label>`}
                ${!pr.wm && !pr.num && !pr.pw && html`<div class="info muted">Turn on at least one.</div>`}
              </div>
              <div class="info muted prot-note">FileMill never stores the password, so a lost password means the PDF can't be opened.</div>
            </div>`}

            ${tool && tool.id === 'trim' && html`<div class=${`note-box${trimCount ? '' : ' is-warn'}`}><strong>${trimCount ? `${trimCount} of ${m} file${m > 1 ? 's have' : ' has'} transparency.` : 'No transparency found in these files.'}</strong> <span>Cuts away fully transparent edges, e.g. around logos. Files without transparency come back unchanged.</span></div>`}`;
    // ---- Edit (mock "FileMill Edit") --------------------------------------------------------------------------------
    const avail = t => !offT.includes(t.id) && (!t.server || st.mode === 'server') && (!t.engine || st.engines[t.engine]);
    const edTool = st.tool ? TL.find(t => t.id === st.tool && avail(t)) : null, isCanvas = !!edTool && CANVAS.includes(edTool.id);
    const combineOk = st.mode === 'server' && !offF.includes('pdf') && !offT.includes('combine');
    const edFiltered0 = ok.length > 0 && !st.edAll;
    const edTile = (id, best) => {
      if (id === 'combine') return combineOk || (st.mode !== 'server' && !edFiltered0) ? !combineOk ? { id, label: 'Images → one PDF', icon: P.file, job: `${serverWord} · ${ED_JOB.combine}`, off: true } : { id, label: 'Images → one PDF', icon: P.file, job: ED_JOB.combine, best, go: () => { this.goArea('convert'); this.setState({ fmt: 'pdf', combine: true }); } } : null;
      const t = TL.find(x => x.id === id), needs = t && (t.pdf || t.server) && st.mode !== 'server' && !offT.includes(id) && (!t.engine || st.engines[t.engine]);
      if (needs && !edFiltered0) return { id, label: t.label, icon: t.icon, job: `${serverWord} · ${ED_JOB[id] || t.sub}`, off: true };
      if (t && t.engine && !st.engines[t.engine] && st.mode === 'server' && !offT.includes(id) && !edFiltered0) return { id, label: t.label, icon: t.icon, job: `Not set up on this server · ${ED_JOB[id] || t.sub}`, off: true };
      return t && avail(t) ? { id, label: t.label, icon: t.icon, job: ED_JOB[id] || t.sub, best, full: CANVAS.includes(id), go: () => { const open = CANVAS.includes(id) && ok.some(f => T.fitsTool(t, f)); this.setState({ tool: id, ws: open ? id : null, wsZoom: 1, step: ok.length ? 2 : 1 }); toTop(); } } : null;
    };
    const fits = ok.length ? ED_GROUPS.flatMap(g => g[2]).filter(id => id !== 'combine' ? TL.some(t => t.id === id && avail(t) && ok.some(f => T.fitsTool(t, f))) : combineOk && ok.length > 1) : [];
    const bestId = ok.length ? (ok.every(T.isPdf) ? 'pdfcompress' : ok.some(T.isPdf) ? (combineOk ? 'combine' : fits[0]) : 'compress') : null;
    const edFiltered = ok.length > 0 && !st.edAll;
    const edGroups = edFiltered
      ? [{ t: `Fits your ${ok.every(T.isPdf) ? (ok.length === 1 ? 'PDF' : 'PDFs') : ok.some(T.isPdf) ? 'files' : ok.length === 1 ? 'picture' : 'pictures'}`, sub: `${fits.length} tool${fits.length === 1 ? '' : 's'}`,
          tiles: [...fits.filter(id => id === bestId), ...fits.filter(id => id !== bestId)].map(id => edTile(id, id === bestId)).filter(Boolean) }]
      : ED_GROUPS.map(([t, sub, ids]) => ({ t, sub, tiles: ids.map(id => edTile(id, false)).filter(Boolean) })).filter(g => g.tiles.length);
    const edEmpty = edTool && (edTool.both ? 'Drop a scan here' : edTool.pdf ? 'Drop a PDF here' : edTool.any ? 'Drop the files here' : 'Drop pictures here');
    const edView = !edTool ? 'grid' : !st.files.length ? 'empty' : st.merged || jobsList.length ? (finished ? 'done' : 'working') : 'files';
    const fitWhy = f => edTool.pdf ? ' · not a PDF' : edTool.any || edTool.both ? '' : ' · not a picture';
    const editPage = html`<div class="area-page">
  <div class="area-head"><div class="wrap area-head-in"><div>
    ${edTool && html`<button type="button" class="area-back" disabled=${st.busy} onClick=${() => { this.setState({ tool: null, ws: null }); if (finished) this.startOver(); toTop(); }}><${Icon} d="m12 19-7-7 7-7M19 12H5" size=${16} sw=${2.25} />All Edit tools</button>`}
    <h1 id="ed-h">${edTool ? edTool.label : 'Edit'}</h1>
    <p>${edTool ? ED_JOB[edTool.id] || edTool.sub : 'Change a file without changing its type. Pick what you have, or drop files to see what fits.'}</p></div></div></div>
  <div class="wrap area-main">
    ${signInCard ? html`<div class="card cv-signin">${signInCard}</div>` : edView === 'grid' ? html`
      ${edFiltered && html`<div class="ed-filter">
        <span class="ed-thumbs" aria-hidden="true">${ok.slice(0, 3).map(f => html`<span key=${f.id} style=${f.thumb ? `background-image:url(${f.thumb})` : ''}></span>`)}</span>
        <span class="ed-filter-text"><strong>Tools for your ${describeFiles(kinds(ok))}</strong><span class="muted">${kb(ok.reduce((a, f) => a + f.bytes, 0))} together. Best match first.</span></span>
        <button type="button" class="btn-sec small" onClick=${() => this.setState({ edAll: true })}>Show all tools</button>
        <button type="button" class="link-btn" onClick=${() => this.startOver()}>Clear files</button></div>`}
      ${!edFiltered && recentBox && html`<div class="cv-recent">${recentBox}</div>`}
      <div role="group" aria-label="Edit tools" class="ed-groups">${edGroups.map(g => html`<section key=${g.t} class="ed-group" aria-label=${g.t}>
        <div class="ed-group-top"><h2>${g.t}</h2><span class="muted">${g.sub}</span></div>
        <div class="ed-tiles">${g.tiles.map(t => html`<button key=${t.id} type="button" class=${`ed-tile${t.best ? ' is-best' : ''}${t.off ? ' is-off' : ''}`} disabled=${t.off} onClick=${t.go}>
          <span class="ed-tile-icon"><${Icon} d=${t.icon} size=${22} /></span>
          <span class="ed-tile-text"><strong>${t.label}</strong>${t.best && html`<span class="ed-best">Best match</span>`}<span class="muted">${t.job}</span>
            ${t.full && html`<span class="ed-full"><${Icon} d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" size=${12} sw=${2.5} />Opens full screen</span>`}</span></button>`)}</div>
      </section>`)}</div>
      ${editor && !edFiltered && html`<a class="ed-editor" href=${editor.url} target="_blank" rel="noopener"><${Icon} d=${P.external} size=${18} /><span><strong>${editor.label}</strong> <span class="muted">For power users · opens ${editorHost} in a new tab</span></span></a>`}`
    : edView === 'empty' ? html`<section class="cv-drop-card" aria-label="Add files"><div class=${`cv-drop${st.drag ? ' is-over' : ''}`}>
        <div class="cv-drop-label"><span class="cv-drop-icon"><${Icon} d=${P.upload} size=${28} /></span><strong class="cv-drop-title">${edEmpty}</strong><span class="muted">${edTool.pdf ? 'PDFs only.' : edTool.both ? 'Photos of paper, scans or PDFs.' : edTool.any ? 'Pictures and PDFs, as many as you like.' : 'Photos, screenshots and images.'}</span></div>
        <div class="cv-drop-btns"><button type="button" class="btn-go" onClick=${() => this.input && this.input.click()}>Choose files</button>
          ${sampleList.some(x => x.go.tool === edTool.id) && html`<button type="button" class="link-btn" onClick=${() => this.trySample(sampleList.find(x => x.go.tool === edTool.id))}>Try a sample</button>`}</div></div></section>`
    : html`<div class="cv-two">
      <section class="cv-panel" aria-labelledby="edf-h">
        <div class="cv-panel-top"><h2 id="edf-h">${edView === 'done' ? 'Ready' : edView === 'working' ? 'Working' : 'Your files'}</h2>
          <span class="muted">${edView === 'files' ? `${plural} · ${kb(ok.reduce((a, f) => a + f.bytes, 0))}` : ''}</span>
          ${edView === 'files' && !isCanvas && html`<span class="cv-list-btns"><button type="button" class="btn-sec small" onClick=${() => this.input && this.input.click()}>Add more</button>
            <button type="button" class="link-btn" onClick=${() => this.startOver()}>Clear all</button></span>`}</div>
        ${edView === 'files' ? html`<ul class="files cv-files" aria-live="polite">
          ${st.files.map(f => { const out = f.status !== 'rejected' && !T.fitsTool(edTool, f);
            return html`<li key=${f.id} data-k=${f.id} class=${`file cv-row${out ? ' is-out' : ''}${f.status === 'rejected' ? ' is-rejected' : ''}`}>
            <span class="thumb">${f.thumb ? html`<span aria-hidden="true" style=${`background-image:url(${f.thumb})`}></span>` : html`<${Icon} d=${P.file} size=${20} />`}</span>
            <span class="file-text"><span class="cv-name"><span class="file-name">${f.name}</span>${f.status !== 'rejected' && html`<span class="cv-type">${T.isPdf(f) ? `PDF${f.pages > 1 ? ` · ${f.pages} pages` : ''}` : (f.ext || '').toUpperCase()}</span>`}${f.gps && f.status !== 'rejected' && html`<span class="cv-gps"><${Icon} d=${PIN} size=${12} sw=${2.5} />Has location</span>`}${f.protected && f.status !== 'rejected' && html`<span class="cv-gps is-lock">Has a password</span>`}</span>
              ${f.status === 'rejected' ? html`<span class="file-err">${f.err}</span>` : html`<span class="file-meta">${f.w ? `${f.w}×${f.h} · ` : ''}${kb(f.bytes)}${f.reading ? ' · reading…' : ''}${out ? `${fitWhy(f)}, so it’s left out` : ''}</span>`}</span>
            <button type="button" class="rm" aria-label=${`Remove ${f.name}`} onClick=${e => { const row = e.currentTarget.closest('.file'); M.leave(row, row && row.parentElement, '.file', () => new Promise(r => this.removeFile(f, r))); }}><${Icon} d=${P.x} /></button>
          </li>`; })}</ul>` : results}
        ${edView === 'done' && failCard}
        ${st.lateWeb && html`<p class="keep-note" role="status">“${st.lateWeb}” arrived after these files started, so it wasn't added. Drop it in again.</p>`}
      </section>
      <section class="cv-panel" aria-label=${edView === 'done' ? 'Done' : 'Options'}>
        ${edView === 'done' ? doneBox
          : !tool ? html`<h2 id="edp-h">${edTool.label}</h2><div class="cv-why"><strong>${edTool.label} works on ${edTool.pdf ? 'PDFs' : 'pictures'}.</strong><span>None of these files fits. Add ${edTool.pdf ? 'a PDF' : 'a picture'}, or pick another tool.</span></div>`
          : isCanvas ? handoff
          : html`<h2 id="edp-h">${ED_OPTS[tool.id] || 'Options'}</h2>
            <div class="ed-opts">${toolOptions}</div>
            <div class="cv-go-row">${edView === 'working'
              ? html`<span class="cv-working tnum" aria-live="polite">${busyTitle}</span><button type="button" class="link-btn" onClick=${() => this.cancelRun()}>Cancel</button>`
              : html`<button type="button" class="btn-go cv-go" disabled=${!chosen || st.busy} onClick=${() => this.runAll()}>${runLabel}</button>`}</div>`}
      </section>
    </div>`}
  </div>
</div>`;



    // ---- Check (mock "FileMill Check and Fix") -----------------------------------------------------------------------
    // The verdict card: colour, icon shape and words agree (circle, triangle, octagon); one line of reason; up to
    // three reasons under "Why?"; one next step. "Don't" is calm: it never flashes.
    const canReport = !!(st.user && st.hasHistory);
    const verdictCard = v => { const icon = v.tone === 'none' ? html`<${Icon} d="M12 16v-4M12 8h.01" size=${30} sw=${2.25}><circle cx="12" cy="12" r="10" /></${Icon}>` : v.tone === 'safe' ? html`<${Icon} d="m8.5 12 2.5 2.5 4.5-5" size=${30} sw=${2.25}><circle cx="12" cy="12" r="10" /></${Icon}>`
        : v.tone === 'careful' ? html`<${Icon} d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01" size=${30} sw=${2.25} />`
        : html`<${Icon} d="M2.6 16.7A2 2 0 0 1 2 15.3V8.7a2 2 0 0 1 .6-1.4l4.7-4.7A2 2 0 0 1 8.7 2h6.6a2 2 0 0 1 1.4.6l4.7 4.7a2 2 0 0 1 .6 1.4v6.6a2 2 0 0 1-.6 1.4l-4.7 4.7a2 2 0 0 1-1.4.6H8.7a2 2 0 0 1-1.4-.6zM15 9l-6 6M9 9l6 6" size=${30} sw=${2.25} />`;
      const isFile = v.check === 'open' || v.check === 'inspect', fix = v.fix && isFile ? v.fix : null, again = isFile ? 'Check another file' : v.check === 'email' ? 'Check another email' : v.check === 'link' ? 'Check something else' : v.check === 'qr' ? 'Check another code' : 'Check another message';
      const advice = !fix && v.next && !['Report to IT', 'Check another message', 'Check another file', 'Check another email'].includes(v.next) ? v.next : '';
      const report = !fix && !['safe', 'none'].includes(v.tone) && canReport && !st.ckReported && !isFile || (isFile && v.next === 'Report to IT' && canReport && !st.ckReported);
      return html`<article class=${`vd is-${v.tone}`} role="status" aria-label=${`${v.label}. ${v.reason}`}>
        <div class="vd-top">${icon}<div><strong>${v.label}</strong><p>${v.reason}</p></div></div>
        <div class="vd-body">
          ${v.subject && html`<span class="muted vd-subject">${v.subject}</span>`}
          ${advice && html`<p class="vd-advice"><b>What to do:</b> ${advice}.</p>`}
          ${v.ev.length > 0 && html`<button type="button" class="cv-more-btn" aria-expanded=${st.ckWhy} onClick=${() => this.setState({ ckWhy: !st.ckWhy })}><${Icon} d=${P.down} size=${16} sw=${2.5} />Why?</button>`}
          ${st.ckWhy && html`<ul class="vd-why">${v.ev.map(t => html`<li key=${t}>${t}</li>`)}</ul>`}
        </div>
        <div class="vd-btns">${fix ? html`<button type="button" class="btn-go" disabled=${st.ckBusy} onClick=${() => this.openFix(fix)}>${v.next}</button>`
          : report ? html`<button type="button" class="btn-go" onClick=${() => this.reportToIT(v)}>Report to IT</button>`
          : html`<button type="button" class=${v.tone === 'safe' || st.ckReported ? 'btn-go' : 'btn-sec'} onClick=${() => { this.setState({ ckText: '', ckV: null, ckReported: false, ckFile: null }); setTimeout(() => { const t = document.getElementById(isFile || v.check === 'qr' ? 'ck-file-btn' : 'ck-text'); if (t) t.focus(); }, 0); }}>${again}</button>`}
          ${fix && html`<button type="button" class="link-btn" onClick=${() => this.setState({ ckV: null, ckFile: null })}>Check another file</button>`}
          ${st.ckReported && html`<span class="muted vd-done"><${Icon} d=${P.check} size=${16} sw=${2.5} />Reported. IT can see what you saw.</span>`}
          ${v.tone !== 'safe' && !canReport && !fix && html`<span class="muted vd-done">If you’re unsure, show this to IT.</span>`}</div>
      </article>`; };
    const ckOn = CHECKS.filter(c => !offT.includes(c.id)), ckTool = st.ckTool && CHECKS.find(c => c.id === st.ckTool && !c.soon && !offT.includes(c.id) && (!c.server || st.mode === 'server'));
    const checkPage = html`<div class="area-page">
  <div class="area-head"><div class="wrap area-head-in"><div>
    ${ckTool && html`<button type="button" class="area-back" onClick=${() => this.openCheck(null)}><${Icon} d="m12 19-7-7 7-7M19 12H5" size=${16} sw=${2.25} />All checks</button>`}
    <h1 id="ck-h">${ckTool ? ckTool.t : 'Check'}</h1>
    <p>${ckTool ? (ckTool.id === 'pwcheck' ? 'Type it below to see how easy it would be to guess. It stays on this computer: nothing is sent or saved.' : ckTool.id === 'qr' ? 'A photo or screenshot of the code. FileMill reads it on this computer and says what scanning it would do.' : ckTool.id === 'link' ? 'Paste the link, or drop the file. FileMill looks for the tricks scammers use; it never opens the link.' : ckTool.id === 'email' ? 'Drop the email file, or paste its headers. FileMill reads what the mail servers recorded about who sent it.' : ckTool.id === 'scam' ? 'Paste it below. It stays on this computer: nothing is sent or saved.' : ckTool.id === 'inspect' ? 'Drop a Word, Excel, PowerPoint or PDF file, or a photo. FileMill shows what the reader would find, and makes a clean copy.' : 'Drop the file below. FileMill finds out what’s wrong, and fixes it if it can.') : 'Not sure about a message, a link or a file? Pick a check. You’ll get a plain answer and one thing to do next.'}</p></div></div></div>
  <div class="wrap area-main">
    ${signInCard ? html`<div class="card cv-signin">${signInCard}</div>` : !ckTool ? html`<section class="ck-grid" aria-label="Checks">
      ${ckOn.map(c => c.soon ? html`<div key=${c.id} class="ck-tile is-soon" aria-disabled="true"><span class="ck-icon"><${Icon} d=${c.icon} size=${22} /></span>
          <span><span class="ck-tile-top"><strong>${c.t}</strong><span class="adm-tag">Coming soon</span></span><span class="muted">${c.job}</span></span></div>`
        : c.server && st.mode !== 'server' ? html`<div key=${c.id} class="ck-tile is-soon" aria-disabled="true"><span class="ck-icon"><${Icon} d=${c.icon} size=${22} /></span>
          <span><span class="ck-tile-top"><strong>${c.t}</strong><span class="adm-tag">${serverWord}</span></span><span class="muted">${c.job}</span></span></div>`
        : html`<button key=${c.id} type="button" class="ck-tile" onClick=${() => this.openCheck(c.id)}><span class="ck-icon"><${Icon} d=${c.icon} size=${22} /></span>
          <span><strong>${c.t}</strong><span class="muted">${c.job}</span></span></button>`)}
    </section>`
    : ckTool.id === 'pwcheck' ? (() => { const v = st.pcV, tone = v && (v.tone === 'strong' ? 'safe' : v.tone);
      return html`<div class="ck-two">
      <section class="adm-panel ck-input" aria-labelledby="ck-in-h">
        <h2 id="ck-in-h">The password</h2>
        <label class="ctl"><span class="cv-seg-label">Type or paste the password</span>
          <span class="pc-field"><input id="pc-in" class="text-in pc-in" type=${st.pcShow ? 'text' : 'password'} autocomplete="off" spellcheck="false" autocapitalize="off" value=${st.pcText || ''} onInput=${ev => this.pcType(ev.target.value)} />
            <button type="button" class="btn-sec small" aria-pressed=${!!st.pcShow} onClick=${() => this.setState({ pcShow: !st.pcShow })}>${st.pcShow ? 'Hide' : 'Show'}</button></span></label>
        <span class="muted pw-private"><${Icon} d="M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM7 11V7a5 5 0 0 1 10 0v4" size=${16} sw=${2.25} />Checked on this computer. Never sent or saved.</span>
        <div class="pc-try"><span class="muted">Try:</span>${PC.SAMPLES.map(t => html`<button key=${t} type="button" class="chip" onClick=${() => { this.setState({ pcText: t, pcShow: true }, () => this.pcRun()); }}>${t}</button>`)}</div>
        <p class="muted pw-small">The answer appears as you type. Nothing is logged, not even that you checked.</p>
        <details class="pc-about"><summary>What it can and can’t tell you</summary>
          <p>FileMill never goes online, so it can’t ask a breach service. It judges length and patterns, and compares the password with a list of the 100,000 most common passwords that comes inside FileMill. So the best answer is “Strong”, never “hasn’t been leaked”.</p>
          <p>There’s no “Report to IT” here: the password belongs to you, and nothing about it leaves the page.</p></details>
      </section>
      <section class="ck-result" aria-label="Verdict">${st.pcErr ? html`<div class="ck-wait"><span class="muted">${st.pcErr}</span></div>`
        : v ? html`<article class=${`vd is-${tone}`} role="status" aria-label=${`${v.label}. ${v.reason}`}>
          <div class="vd-top">${v.tone === 'strong' ? html`<${Icon} d="m8.5 12 2.5 2.5 4.5-5" size=${30} sw=${2.25}><circle cx="12" cy="12" r="10" /></${Icon}>` : v.tone === 'careful' ? html`<${Icon} d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01" size=${30} sw=${2.25} />` : html`<${Icon} d="M2.6 16.7A2 2 0 0 1 2 15.3V8.7a2 2 0 0 1 .6-1.4l4.7-4.7A2 2 0 0 1 8.7 2h6.6a2 2 0 0 1 1.4.6l4.7 4.7a2 2 0 0 1 .6 1.4v6.6a2 2 0 0 1-.6 1.4l-4.7 4.7a2 2 0 0 1-1.4.6H8.7a2 2 0 0 1-1.4-.6zM15 9l-6 6M9 9l6 6" size=${30} sw=${2.25} />`}
            <div><strong>${v.label}</strong><p>${v.reason}</p></div></div>
          <div class="vd-body">
            <button type="button" class="cv-more-btn" aria-expanded=${!!st.pcWhy} onClick=${() => this.setState({ pcWhy: !st.pcWhy })}><${Icon} d=${P.down} size=${16} sw=${2.5} />Why?</button>
            ${st.pcWhy && html`<ul class="vd-why">${v.ev.map(t => html`<li key=${t}>${t}</li>`)}</ul>`}</div>
          <div class="vd-btns">${v.tone !== 'strong' ? html`<button type="button" class="btn-go small" onClick=${() => { this.setState({ pcText: '', pcV: null }); this.openCreate('password'); }}>Make a stronger one</button>` : html`<span class="muted">Use it for one account only.</span>`}</div>
        </article>`
        : html`<div class="ck-wait"><span class="ck-icon"><${Icon} d=${ckTool.icon} size=${22} /></span><span class="muted">${PC.ready() ? 'Your answer appears here.' : 'Loading the list of common passwords…'}</span></div>`}</section>
    </div>`; })()
    : ckTool.id === 'qr' ? html`<div class="ck-two">
      <section class="adm-panel ck-input" aria-labelledby="ck-in-h">
        <h2 id="ck-in-h">The QR code</h2>
        <div class=${`cv-drop ck-drop${st.drag ? ' is-over' : ''}`}>
          <div class="cv-drop-label"><span class="cv-drop-icon"><${Icon} d=${ckTool.icon} size=${28} /></span>
            <strong class="cv-drop-title">${st.ckFile ? st.ckFile.name : 'Drop a photo or screenshot'}</strong>
            <span class="muted">${st.ckFile ? (st.ckBusy ? 'reading\u2026' : E.kb(st.ckFile.size)) : 'Or paste a screenshot with Ctrl+V. On a poster? Take a photo with your phone and email it to yourself.'}</span></div>
          <div class="cv-drop-btns"><button type="button" id="ck-file-btn" class=${st.ckFile ? 'btn-sec' : 'btn-go'} disabled=${st.ckBusy} onClick=${() => this.ckInput && this.ckInput.click()}>${st.ckFile ? 'Choose another picture' : 'Choose a picture'}</button></div>
          <input id="ck-file" ref=${el => (this.ckInput = el)} type="file" accept="image/*" hidden onChange=${ev => { const f = ev.target.files[0]; ev.target.value = ''; this.runQr(f); }} />
        </div>
        <p class="muted pw-small">The picture stays on this computer. FileMill never opens what the code points to.</p>
      </section>
      <section class="ck-result" aria-label="Verdict" aria-busy=${st.ckBusy}>${st.ckV ? verdictCard(st.ckV) : html`<div class="ck-wait"><span class="ck-icon"><${Icon} d=${ckTool.icon} size=${22} /></span><span class="muted">${st.ckBusy ? 'Reading\u2026' : 'Your answer appears here.'}</span></div>`}</section>
    </div>`
    : ckTool.id === 'link' ? html`<div class="ck-two">
      <section class="adm-panel ck-input" aria-labelledby="ck-in-h">
        <h2 id="ck-in-h">The link or file</h2>
        <label class="ctl"><span class="cv-seg-label">A link</span>
          <input id="ck-text" class="text-in" type="text" spellcheck="false" autocomplete="off" placeholder="Paste it here: right-click the link, Copy link" value=${st.ckText}
            onInput=${ev => this.setState({ ckText: ev.target.value, ckSample: false })} onKeyDown=${ev => { if (ev.key === 'Enter') { ev.preventDefault(); this.runLink(); } }} /></label>
        <div class="ck-in-foot"><button type="button" id="ck-go" class="btn-go" disabled=${st.ckText.trim().length < 4} onClick=${() => this.runLink()}>Check the link</button>${!st.ckText.trim() ? html`<span class="muted ck-try">${{ scam: 'No message to hand?', link: 'No link to hand?', email: 'No email to hand?' }[ckTool.id]}<button type="button" class="link-btn" onClick=${() => this.ckTry()}>Try a sample</button></span>` : st.ckSample && html`<span class="adm-tag">Sample</span>`}</div>
        ${st.mode !== 'server' ? html`<p class="muted">Checking files needs the FileMill server; this browser demo checks links only.</p>` : html`<div class="ctl ck-or"><span class="cv-seg-label">Or a file</span><div class=${`cv-drop ck-drop small${st.drag ? ' is-over' : ''}`}>
          <div class="cv-drop-label"><span class="cv-drop-icon"><${Icon} d=${P.upload} size=${22} /></span><strong class="cv-drop-title">${st.ckFile ? st.ckFile.name : 'Drop the file here'}</strong>
            <span class="muted">${st.ckFile ? `${E.kb(st.ckFile.size)}${st.ckBusy ? ' · checking…' : ''}` : 'An attachment, a download, anything you’re not sure about.'}</span></div>
          <div class="cv-drop-btns"><button type="button" id="ck-file-btn" class="btn-sec" disabled=${st.ckBusy} onClick=${() => this.ckInput && this.ckInput.click()}>${st.ckFile ? 'Choose another file' : 'Choose a file'}</button></div>
          <input id="ck-file" ref=${el => (this.ckInput = el)} type="file" hidden onChange=${ev => { const f = ev.target.files[0]; ev.target.value = ''; this.runOpen(f); }} />
        </div></div>`}
        <p class="muted pw-small">Links are checked on this computer and never opened. Files are virus-scanned, then read in a locked-down worker and deleted.</p>
      </section>
      <section class="ck-result" aria-label="Verdict" aria-busy=${st.ckBusy}>${st.ckV ? verdictCard(st.ckV) : html`<div class="ck-wait"><span class="ck-icon"><${Icon} d=${ckTool.icon} size=${22} /></span><span class="muted">${st.ckBusy ? html`<span class="ck-slow">Checking…</span>` : 'Your answer appears here.'}</span></div>`}</section>
    </div>`
    : ckTool.id === 'email' ? html`<div class="ck-two">
      <section class="adm-panel ck-input" aria-labelledby="ck-in-h">
        <h2 id="ck-in-h">The email</h2>
        <div class=${`cv-drop ck-drop small${st.drag ? ' is-over' : ''}`}>
          <div class="cv-drop-label"><span class="cv-drop-icon"><${Icon} d=${ckTool.icon} size=${22} /></span><strong class="cv-drop-title">${st.ckFile ? st.ckFile.name : 'Drop the email here'}</strong>
            <span class="muted">${st.ckFile ? (st.ckBusy ? 'checking…' : E.kb(st.ckFile.size)) : 'Drag it from Outlook (.msg), or a saved .eml file.'}</span></div>
          <div class="cv-drop-btns"><button type="button" id="ck-file-btn" class="btn-sec" disabled=${st.ckBusy} onClick=${() => this.ckInput && this.ckInput.click()}>${st.ckFile ? 'Choose another email' : 'Choose an email file'}</button></div>
          <input id="ck-file" ref=${el => (this.ckInput = el)} type="file" accept=".eml,.msg,message/rfc822" hidden onChange=${ev => { const f = ev.target.files[0]; ev.target.value = ''; this.runOpen(f); }} />
        </div>
        <label class="ctl"><span class="cv-seg-label">Or paste the headers</span>
          <textarea id="ck-text" class="text-in ck-text ck-headers" rows="6" placeholder="In Outlook: open the email, File → Properties, copy “Internet headers” and paste them here" value=${st.ckText} onInput=${ev => this.setState({ ckText: ev.target.value, ckSample: false })}></textarea></label>
        <div class="ck-in-foot"><button type="button" id="ck-go" class="btn-go" disabled=${st.ckBusy || st.ckText.trim().length < 10} onClick=${() => this.runHeaders()}>Check the headers</button>${!st.ckText.trim() ? html`<span class="muted ck-try">${{ scam: 'No message to hand?', link: 'No link to hand?', email: 'No email to hand?' }[ckTool.id]}<button type="button" class="link-btn" onClick=${() => this.ckTry()}>Try a sample</button></span>` : st.ckSample && html`<span class="adm-tag">Sample</span>`}</div>
        <p class="muted pw-small">FileMill doesn’t contact anyone: it reads the sender checks your mail server already did, and looks for look-alike addresses and links.</p>
      </section>
      <section class="ck-result" aria-label="Verdict" aria-busy=${st.ckBusy}>${st.ckV ? verdictCard(st.ckV) : html`<div class="ck-wait"><span class="ck-icon"><${Icon} d=${ckTool.icon} size=${22} /></span><span class="muted">${st.ckBusy ? html`<span class="ck-slow">Checking…</span>` : 'Your answer appears here.'}</span></div>`}</section>
    </div>`
    : ckTool.id === 'open' || ckTool.id === 'inspect' ? html`<div class="ck-two">
      <section class="adm-panel ck-input" aria-labelledby="ck-in-h">
        <h2 id="ck-in-h">${ckTool.id === 'inspect' ? 'The document' : 'The file'}</h2>
        <div class=${`cv-drop ck-drop${st.drag ? ' is-over' : ''}`}>
          <div class="cv-drop-label"><span class="cv-drop-icon"><${Icon} d=${P.upload} size=${28} /></span>
            <strong class="cv-drop-title">${st.ckFile ? st.ckFile.name : 'Drop the file here'}</strong>
            <span class="muted">${st.ckFile ? `${E.kb(st.ckFile.size)}${st.ckBusy ? ' · checking…' : ''}` : ckTool.id === 'inspect' ? 'Word, Excel, PowerPoint, PDF or a photo.' : 'Any file: a document, a picture, a PDF or something odd.'}</span></div>
          <div class="cv-drop-btns"><button type="button" id="ck-file-btn" class=${st.ckFile ? 'btn-sec' : 'btn-go'} disabled=${st.ckBusy} onClick=${() => this.ckInput && this.ckInput.click()}>${st.ckFile ? 'Choose another file' : 'Choose a file'}</button></div>
          <input id="ck-file" ref=${el => (this.ckInput = el)} type="file" hidden onChange=${ev => { const f = ev.target.files[0]; ev.target.value = ''; this.runOpen(f); }} />
        </div>
        <p class="muted pw-small">FileMill scans it for viruses first, then reads it in a locked-down worker. Nothing is kept after the check.</p>
      </section>
      <section class="ck-result" aria-label="Verdict" aria-busy=${st.ckBusy}>${st.ckV ? verdictCard(st.ckV) : html`<div class="ck-wait"><span class="ck-icon"><${Icon} d=${ckTool.icon} size=${22} /></span><span class="muted">${st.ckBusy ? html`<span class="ck-slow">Checking…</span>` : 'Your answer appears here.'}</span></div>`}</section>
    </div>`
    : html`<div class="ck-two">
      <section class="adm-panel ck-input" aria-labelledby="ck-in-h">
        <h2 id="ck-in-h">The message</h2>
        <label class="ctl"><span class="sr-only">Paste the message</span>
          <textarea id="ck-text" class="text-in ck-text" rows="9" placeholder="Paste the text, WhatsApp, Teams or email message here" value=${st.ckText} onInput=${ev => this.setState({ ckText: ev.target.value, ckV: null, ckSample: false })}
            onKeyDown=${ev => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); this.runScam(); } }}></textarea></label>
        <div class="ck-in-foot"><button type="button" id="ck-go" class="btn-go" disabled=${st.ckText.trim().length < 8} onClick=${() => this.runScam()}>Check it</button>${!st.ckText.trim() ? html`<span class="muted ck-try">${{ scam: 'No message to hand?', link: 'No link to hand?', email: 'No email to hand?' }[ckTool.id]}<button type="button" class="link-btn" onClick=${() => this.ckTry()}>Try a sample</button></span>` : st.ckSample && html`<span class="adm-tag">Sample</span>`}
          <span class="muted pw-private"><${Icon} d="M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM7 11V7a5 5 0 0 1 10 0v4" size=${16} sw=${2.25} />Checked on this computer. Never sent or saved.</span></div>
        <p class="muted pw-small">FileMill looks for the tricks behind most scams: changed bank details, gift cards, codes, fake fees and look-alike links. It can’t know everything, so if something feels wrong, ask.</p>
      </section>
      <section class="ck-result" aria-label="Verdict">${st.ckV ? verdictCard(st.ckV) : html`<div class="ck-wait"><span class="ck-icon"><${Icon} d=${ckTool.icon} size=${22} /></span><span class="muted">Your answer appears here.</span></div>`}</section>
    </div>`}
  </div>
</div>`;
    // ---- Create (mock "FileMill Create") ------------------------------------------------------------------------------
    const createPage = (() => {
    const crT = CR_TOOLS.find(t => t.id === st.crTool && !offT.includes(t.id) && (!t.server || st.mode === 'server') && (!t.engine || (st.engines || {})[t.engine])), qrOff = offT.includes('qrcode'), pwOff = offT.includes('password'), pw = st.pw, R = st.pwRules, e = PW.effective(pw, R), out = st.pwOut, phrase = e.mode === 'phrase';
    // One tile per tool, in groups (docs/plans/create-ideas.md): switched off, needs the server, or ready.
    const crTile = id => {
      const t = id === 'password' ? { id, t: 'Create a password', job: 'A strong passphrase or password, made on this computer.', icon: P.key, off: pwOff }
        : id === 'qr' ? { id, t: 'Create a QR code', job: 'For a poster, a form or the guest Wi-Fi.', icon: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3', off: offT.includes('qrcode') }
        : CR_SOON[id] ? { id, ...CR_SOON[id], soon: true } : (() => { const x = CR_TOOLS.find(y => y.id === id); return x && !offT.includes(x.id) ? x : null; })();
      if (!t) return null;
      if (t.soon) return html`<div key=${id} class="cr-tile is-soon" aria-disabled="true"><span class="cr-tile-top"><span class="cr-icon"><${Icon} d=${t.icon} size=${26} /></span><span class="adm-tag">Coming later</span></span><span><strong>${t.t}</strong><span class="muted">${t.job}</span></span></div>`;
      if (t.off) return html`<div key=${id} class="cr-tile is-soon" aria-disabled="true"><span class="cr-icon"><${Icon} d=${t.icon} size=${26} /></span><span><strong>${t.t}</strong><span class="muted">Switched off by your IT team.</span></span></div>`;
      if (t.server && st.mode !== 'server') return html`<div key=${id} class="cr-tile is-soon" aria-disabled="true"><span class="cr-icon"><${Icon} d=${t.icon} size=${26} /></span><span><strong>${t.t}</strong><span class="muted">${serverWord} · ${t.job}</span></span></div>`;
      if (t.engine && !(st.engines || {})[t.engine]) return html`<div key=${id} class="cr-tile is-soon" aria-disabled="true"><span class="cr-icon"><${Icon} d=${t.icon} size=${26} /></span><span><strong>${t.t}</strong><span class="muted">Not set up on this server · ${t.job}</span></span></div>`;
      return html`<button key=${id} type="button" class="cr-tile" onClick=${() => this.openCreate(id)}><span class="cr-icon"><${Icon} d=${t.icon} size=${26} /></span><span><strong>${t.t}</strong><span class="muted">${t.job}</span></span></button>`;
    };
    const bnd = out ? PW.band(out.bits) : null, isTheme = e.mode === 'theme', th = st.pwTh || { ready: false, need: PW.OWN_MIN, rows: [], L: 0 }, thB = th.ready ? PW.band(th.bits) : null;
    const pwSeg = (label, opts, cur, go, disabled = () => false, why = () => '') => html`<div role="radiogroup" aria-label=${label} class="cv-seg">${opts.map(([v, t]) => html`<button key=${v} type="button" role="radio" aria-checked=${cur === v} class=${cur === v ? 'is-on' : ''} disabled=${disabled(v)} title=${why(v) || undefined} onClick=${() => go(v)}>${t}</button>`)}</div>`;
    const pwSw = (label, sub, on, go, dis) => html`<div key=${label} class="pw-sw"><span><span class="pw-sw-t">${label}</span><span class="muted">${sub}</span></span><button type="button" role="switch" class="adm-sw" aria-checked=${!!on} aria-label=${label} disabled=${dis} onClick=${go}><span aria-hidden="true"></span></button></div>`;
    const need = 'Your company asks for this, so it stays on.';
    const tokens = !out ? [] : phrase ? out.parts.flatMap((w, i) => [i ? html`<span key=${`s${i}`} class="tok-sep">${pw.sep === ' ' ? ' ' : pw.sep}</span><wbr key=${`b${i}`} />` : null, html`<span key=${`w${i}`} class=${i % 2 ? 'tok-b' : 'tok-a'}>${w}</span>`])
      : out.parts.map((c, i) => html`<span key=${i} class=${/[0-9]/.test(c) ? 'tok-d' : /[A-Za-z]/.test(c) ? '' : 'tok-s'}>${c}</span>`);
    const kinds = [['upper', 'Capital letters', 'A to Z', R && R.upper], ['lower', 'Small letters', 'a to z', R && R.lower], ['digits', 'Numbers', '0 to 9', R && R.number], ['symbols', 'Symbols', '! @ # $ % & * and more', R && R.symbol]];
    const onKinds = kinds.filter(([k]) => e[k]).length;
    // Create a QR code (IK-131): the code redraws as you type; the link check warns about a link that looks wrong.
    const qf = st.qr, qText = QR.payload(qf.kind, qf), qCode = QR.make(qText), qLink = qf.kind === 'link' && qText ? CK.linkCheck(qText) : null;
    const setQ = o => this.setState({ qr: { ...this.state.qr, ...o } });
    const qIn = (key, label, ph, type = 'text') => html`<label key=${key} class="ctl"><span class="cv-seg-label">${label}</span><input id=${`qr-${key}`} class="text-in" type=${type} autocomplete="off" spellcheck="false" placeholder=${ph} value=${qf[key]} onInput=${ev => setQ({ [key]: ev.target.value })} /></label>`;
    const qrPage = html`<div class="ck-two">
      <section class="adm-panel ck-input" aria-labelledby="qr-in-h">
        <h2 id="qr-in-h">When someone scans it</h2>
        ${pwSeg('What the code does', [['link', 'Opens a link'], ['wifi', 'Joins Wi-Fi'], ['contact', 'Adds a contact'], ['text', 'Shows text']], qf.kind, v => setQ({ kind: v }))}
        ${qf.kind === 'link' ? qIn('url', 'The link', 'www.example.com/page')
          : qf.kind === 'wifi' ? html`${qIn('ssid', 'Network name', 'e.g. Northfield-Guest')}
            ${qf.sec !== 'none' && qIn('pass', 'Password', 'The Wi-Fi password')}
            <div class="ctl"><span class="cv-seg-label">Security</span>${pwSeg('Security', [['WPA', 'WPA / WPA2 / WPA3'], ['WEP', 'WEP (old)'], ['none', 'No password']], qf.sec, v => setQ({ sec: v }))}</div>
            <label class="qr-check"><input type="checkbox" checked=${qf.hidden} onChange=${ev => setQ({ hidden: ev.target.checked })} /> The network is hidden</label>`
          : qf.kind === 'contact' ? html`${qIn('name', 'Name', 'e.g. Sam Patel')}${qIn('title', 'Job title', 'Optional')}${qIn('org', 'Company', 'Optional')}${qIn('phone', 'Phone', 'Optional', 'tel')}${qIn('email', 'Email', 'Optional', 'email')}${qIn('web', 'Website', 'Optional')}`
          : html`<label class="ctl"><span class="cv-seg-label">The text</span><textarea id="qr-text" class="text-in ck-text" rows="4" placeholder="Anything people should see when they scan it" value=${qf.text} onInput=${ev => setQ({ text: ev.target.value })}></textarea></label>`}
        <p class="muted pw-small">${qf.kind === 'wifi' ? 'Anyone who sees the code can join, so put it where you’d put the password.' : 'A plain code: it works for good and doesn’t go through any website, so it can’t stop working or show ads.'}</p>
      </section>
      <section class="adm-panel qr-out" aria-labelledby="qr-out-h">
        <h2 id="qr-out-h" class="pw-res-label">Your QR code</h2>
        ${qCode ? html`<img class="qr-img" src=${'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(QR.svg(qCode))} alt=${`QR code: ${qf.kind === 'wifi' ? `joins ${qf.ssid}` : qf.kind === 'contact' ? `contact card for ${qf.name}` : qText}`} />
          ${qLink && qLink.tone !== 'none' && html`<p class="qr-warn" role="status"><${Icon} d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01" size=${18} sw=${2.25} />${qLink.reason} People who scan it may be warned too.</p>`}
          <div class="pw-btns"><button type="button" class="btn-go" onClick=${() => this.qrSave('png')}>Save as PNG</button><button type="button" class="btn-sec" onClick=${() => this.qrSave('svg')}>Save as SVG</button></div>
          <p class="muted pw-small">PNG for documents and emails; SVG stays sharp at any size, for posters and print. Test it with your phone before you print lots.</p>`
        : html`<div class="ck-wait"><span class="ck-icon"><${Icon} d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3" size=${22} /></span><span class="muted">${qText ? 'That’s too long for a QR code. Shorten it, or link to a page instead.' : qf.kind === 'link' ? 'Type the link and your code appears here.' : qf.kind === 'wifi' ? 'Type the network name and your code appears here.' : qf.kind === 'contact' ? 'Type a name and your code appears here.' : 'Type the text and your code appears here.'}</span></div>`}
      </section>
    </div>`;
    // The Create tools made in the browser (IK-158, IK-161, IK-154): options on the left, the result on the right.
    const crIn = (obj, set, key, label, attrs = {}) => html`<label key=${key} class="ctl"><span class="cv-seg-label">${label}</span><input id=${`cr-${key}`} class="text-in" autocomplete="off" value=${obj[key]} onInput=${ev => set({ [key]: ev.target.value })} ...${attrs} /></label>`;
    const crBtn = (text, key, label = 'Copy') => html`<button type="button" class=${`btn-go${st.crCopied === key ? ' is-done' : ''}`} onClick=${() => this.crCopy(text, key)}>${st.crCopied === key && html`<${Icon} d=${P.check} size=${16} sw=${2.5} />`}${st.crCopied === key ? 'Copied' : label}</button>`;
    let crPage = null;
    if (crT && crT.id === 'poll') {
      // Polls and forms (FM-141): its own small app, web/filemill-polls.js.
      crPage = html`<${Polls} Icon=${Icon} auth=${st.auth} user=${st.user} brand=${st.brand} cfg=${st.pollCfg} note=${t => this.note(t)} onSignIn=${() => this.setState({ pollSignIn: true })} />`;
    } else if (crT && crT.id === 'secret') {
      // Share a secret link (FM-142): encrypted here, web/filemill-secret.js.
      crPage = html`<${SecretLinks} Icon=${Icon} daysMax=${st.secretDaysMax || 90} note=${t => this.note(t)} />`;
    } else if (crT && crT.id === 'ooo') {
      const o = st.oo, set = x => this.setState({ oo: { ...this.state.oo, ...x } }), r = CR.outOfOffice(o, st.holidays);
      crPage = html`<div class="ck-two">
      <section class="adm-panel ck-input" aria-labelledby="cr-in-h">
        <h2 id="cr-in-h">You’re away</h2>
        <div class="cr-row">${crIn(o, set, 'from', 'First day away', { type: 'date' })}${crIn(o, set, 'to', 'Last day away', { type: 'date', min: o.from || undefined })}</div>
        <div class="ctl"><span class="cv-seg-label">Why (optional)</span>${pwSeg('Why you’re away', CR.WHY.map(([v, t]) => [v, t]), o.why, v => set({ why: v }))}</div>
        <div class="cr-row">${crIn(o, set, 'cover', 'Who covers for you', { placeholder: 'e.g. Sam Lee' })}${crIn(o, set, 'mail', 'Their email', { type: 'email', placeholder: 'sam.lee@company.com' })}</div>
        <label class="qr-check"><input type="checkbox" checked=${o.noEmail} onChange=${ev => set({ noEmail: ev.target.checked })} /> I won’t be reading email</label>
        ${r.back && html`<p class="cr-back" role="status">You come back on <strong>${CR.longDate(r.back)}</strong>. Weekends are skipped${st.holidays.length ? ', and so are the company’s holidays' : ''}.</p>`}
      </section>
      <section class="cr-out" aria-label="Your automatic replies">
        ${r.error ? html`<div class="ck-wait"><span class="ck-icon"><${Icon} d=${crT.icon} size=${22} /></span><span class="muted">${o.from || o.to ? r.error : 'Pick your days away and your replies appear here.'}</span></div>`
          : html`${[['Inside the company', 'Says why, and the day you’re back', r.inside, 'in'], ['Outside the company', 'Says less: no reason, no return day', r.outside, 'out']].map(([label, note, text, key]) => html`<article key=${key} class="adm-panel cr-msg">
            <div class="cr-msg-top"><span><strong>${label}</strong><span class="muted">${note}</span></span>${crBtn(text, key)}</div>
            <p class="cr-msg-text">${text}</p></article>`)}
          <p class="muted pw-small">Then in Outlook: File → Automatic Replies. Paste the first into “Inside My Organization” and the second into “Outside My Organization”.</p>`}
      </section></div>`;
    } else if (crT && crT.id === 'invite') {
      const v = st.inv, set = x => this.setState({ inv: { ...this.state.inv, ...x } });
      const local = Intl.DateTimeFormat().resolvedOptions().timeZone, offices = st.offices.length ? st.offices : [{ city: 'Your time zone', tz: local }];
      const tz = v.tz && offices.some(o => o.tz === v.tz) ? v.tz : offices[0].tz;
      const ok = /^\d{4}-\d{2}-\d{2}$/.test(v.date) && /^\d{1,2}:\d{2}$/.test(v.time) && v.title.trim();
      const startMs = ok ? CR.zonedToUtc(v.date, v.time, tz) : 0, endMs = startMs + v.len * 60000;
      crPage = html`<div class="ck-two">
      <section class="adm-panel ck-input" aria-labelledby="cr-in-h">
        <h2 id="cr-in-h">The event</h2>
        ${crIn(v, set, 'title', 'What', { placeholder: 'e.g. Autumn town hall' })}
        <div class="cr-row">${crIn(v, set, 'date', 'Day', { type: 'date' })}${crIn(v, set, 'time', 'Starts', { type: 'time' })}</div>
        <div class="ctl"><span class="cv-seg-label">How long</span>${pwSeg('How long', [[30, '30 minutes'], [60, '1 hour'], [90, '1½ hours'], [120, '2 hours']], v.len, n => set({ len: n }))}</div>
        ${offices.length > 1 && html`<div class="ctl"><span class="cv-seg-label">Time is in</span>${pwSeg('Time is in', offices.map(o => [o.tz, o.city]), tz, z => set({ tz: z }))}</div>`}
        ${crIn(v, set, 'where', 'Where', { placeholder: 'e.g. Teams, and the Bristol atrium' })}
        <label class="ctl"><span class="cv-seg-label">Details (optional)</span><textarea id="cr-note" class="text-in" rows="3" value=${v.note} onInput=${ev => set({ note: ev.target.value })}></textarea></label>
        <p class="muted pw-small">An .ics file opens in Outlook, Google Calendar and on phones. Good for all-staff events, training and town halls, where nobody wants 400 people on one meeting request.</p>
      </section>
      <section class="adm-panel cr-out" aria-labelledby="cr-out-h">
        <h2 id="cr-out-h" class="pw-res-label">The same moment in each office</h2>
        ${ok ? html`<ul class="cr-zones">${offices.map(o => { const z = CR.inOffice(startMs, endMs, o.tz); return html`<li key=${o.tz + o.city} class=${o.tz === tz ? 'is-on' : ''}><strong>${o.city}</strong><span>${z.when}</span><span class=${`adm-tag cr-tag is-${z.tag === 'Working hours' ? 'ok' : 'warn'}`}>${z.tag}</span></li>`; })}</ul>
          <div class="pw-btns"><button type="button" class="btn-go" onClick=${() => this.crSave(CR.icsFile({ title: v.title.trim(), where: v.where.trim(), note: v.note.trim(), startMs, endMs }), `${v.title.trim().replace(/[\\/:*?"<>|]+/g, '').slice(0, 60) || 'Invite'}.ics`, 'text/calendar')}>Save invite (.ics)</button>
            ${!offT.includes('qrcode') && html`<button type="button" class="btn-sec" onClick=${() => { this.setState({ qr: { ...this.state.qr, kind: 'text', text: `${v.title.trim()}\n${CR.inOffice(startMs, endMs, tz).when}${v.where.trim() ? `\n${v.where.trim()}` : ''}` } }); this.openCreate('qr'); }}>Make a QR for a poster</button>`}</div>`
          : html`<div class="ck-wait"><span class="ck-icon"><${Icon} d=${crT.icon} size=${22} /></span><span class="muted">Give it a name, a day and a time, and each office’s time appears here.</span></div>`}
        ${!st.offices.length && html`<p class="muted pw-small">${st.user && st.user.admin ? 'Add your offices on the Admin page (People & limits) to see each one’s time here.' : 'Your IT team can add the company’s offices so each one’s time shows here.'}</p>`}
      </section></div>`;
    } else if (crT && crT.id === 'chart') {
      const v = st.ch, set = x => this.setState({ ch: { ...this.state.ch, ...x } }), brand = st.brand || {};
      const pic = PIC.chart({ ...v, color: brand.color, company: brand.name || '', currency: st.currency || '$' });
      const name = (v.title.trim() || 'Chart').replace(/[\\/:*?"<>|]+/g, '').slice(0, 60);
      crPage = html`<div class="cr-pic">
      <section class="adm-panel ck-input" aria-labelledby="cr-in-h">
        <h2 id="cr-in-h">Your numbers</h2>
        <div class="ctl"><span class="cv-seg-label">Kind of chart</span>${pwSeg('Kind of chart', [['column', 'Columns'], ['bar', 'Bars'], ['line', 'Line'], ['donut', 'Donut']], v.type, t => set({ type: t }))}</div>
        ${crIn(v, set, 'title', 'Title', { placeholder: 'e.g. Helpdesk calls by month' })}
        ${crIn(v, set, 'sub', 'Subtitle', { placeholder: 'Optional' })}
        <label class="ctl"><span class="cv-seg-label">Paste from Excel</span><textarea id="cr-data" class="text-in ck-text cr-data" rows="7" placeholder=${'Month\tBristol\tLeeds\nMay\t412\t280'} value=${v.data} onInput=${ev => set({ data: ev.target.value })}></textarea>
          <span class="muted pw-small">First row is the column names. Up to 4 columns of numbers.${!v.data.trim() ? html` <button type="button" class="link-btn" onClick=${() => set({ data: CR_SAMPLES.chart, title: v.title || 'Helpdesk calls by month', sub: v.sub || 'Calls logged, May to October' })}>Try a sample</button>` : ''}</span></label>
        <div class="ctl"><span class="cv-seg-label">Numbers are</span>${pwSeg('Numbers are', [['num', 'Plain'], ['pct', 'Percent'], ['money', `Money (${st.currency || '$'})`]], v.fmt, t => set({ fmt: t }))}</div>
        <div class="ctl"><span class="cv-seg-label">Order</span>${pwSeg('Order', [['none', 'As pasted'], ['desc', 'Biggest first'], ['asc', 'Smallest first']], v.sort, t => set({ sort: t }))}</div>
        <div class="ctl"><span class="cv-seg-label">Highlight</span>${pwSeg('Highlight', [['none', 'Nothing'], ['last', 'The last one'], ['biggest', 'The biggest']], v.hi, t => set({ hi: t }))}</div>
        <div class="cr-row">${crIn(v, set, 'target', 'Target line', { type: 'number', placeholder: 'Optional' })}${crIn(v, set, 'src', 'Source line', { placeholder: 'e.g. Source: helpdesk system' })}</div>
        <label class="qr-check"><input type="checkbox" checked=${v.nums} onChange=${ev => set({ nums: ev.target.checked })} /> Show the numbers</label>
        <div class="ctl"><span class="cv-seg-label">Size</span>${pwSeg('Size', [['slide', 'Slide 16:9'], ['email', 'Email'], ['square', 'Square']], v.size, t => set({ size: t }))}</div>
      </section>
      <section class="adm-panel cr-out" aria-labelledby="cr-out-h">
        <h2 id="cr-out-h" class="pw-res-label">Your chart</h2>
        <div class="cr-svg" style=${`max-width:${pic.W}px`} dangerouslySetInnerHTML=${{ __html: pic.svg }}></div>
        <div class="pw-btns">${window.ClipboardItem && html`<button type="button" class=${`btn-go${st.crCopied === 'chart' ? ' is-done' : ''}`} disabled=${!pic.rows.length} onClick=${() => this.picCopy(pic, 'chart')}>${st.crCopied === 'chart' ? 'Copied' : 'Copy picture'}</button>`}
          <button type="button" class="btn-sec" disabled=${!pic.rows.length} onClick=${() => this.picSave(pic, name, 'png')}>Save PNG</button><button type="button" class="btn-sec" disabled=${!pic.rows.length} onClick=${() => this.picSave(pic, name, 'svg')}>Save SVG</button></div>
        <h3 class="cr-h3">Chart check</h3>
        <ul class="cr-checks">${pic.checks.map(c => html`<li key=${c.t} class=${c.ok ? 'is-ok' : 'is-warn'}><span aria-hidden="true">${c.ok ? '✓' : '!'}</span>${c.t}</li>`)}</ul>
        ${pic.rows.length > 0 && html`<h3 class="cr-h3">Description for screen readers</h3><p class="cr-msg-text">${pic.alt}</p>
          <div class="cr-msg-top"><span class="muted pw-small">Paste it as the picture’s alt text in Outlook or PowerPoint (right-click → View Alt Text).</span>${crBtn(pic.alt, 'alt', 'Copy description')}</div>`}
      </section></div>`;
    } else if (crT && crT.id === 'timeline') {
      const v = st.tl, set = x => this.setState({ tl: { ...this.state.tl, ...x } }), brand = st.brand || {}, isPh = v.mode === 'phases';
      const pic = PIC.timeline({ ...v, color: brand.color, company: brand.name || '' }), name = (v.title.trim() || 'Timeline').replace(/[\\/:*?"<>|]+/g, '').slice(0, 60);
      crPage = html`<div class="cr-pic">
      <section class="adm-panel ck-input" aria-labelledby="cr-in-h">
        <h2 id="cr-in-h">Your plan</h2>
        ${crIn(v, set, 'title', 'Title', { placeholder: 'e.g. New phone system' })}
        <div class="ctl"><span class="cv-seg-label">Show</span>${pwSeg('Show', [['milestones', 'Milestones'], ['phases', 'Phases']], v.mode, t => set({ mode: t }))}</div>
        <label class="ctl"><span class="cv-seg-label">${isPh ? 'Phase, start, end (one per line)' : 'Date, milestone (one per line)'}</span>
          <textarea id="cr-tl" class="text-in ck-text cr-data" rows="7" placeholder=${isPh ? 'Plan, 2026-09-01, 2026-10-06' : '2026-09-01, Kick-off'} value=${isPh ? v.phases : v.data} onInput=${ev => set(isPh ? { phases: ev.target.value } : { data: ev.target.value })}></textarea>
          <span class="muted pw-small">Dates as year-month-day, like 2026-11-17.${!(isPh ? v.phases : v.data).trim() ? html` <button type="button" class="link-btn" onClick=${() => set(isPh ? { phases: CR_SAMPLES.phases, title: v.title || 'New phone system' } : { data: CR_SAMPLES.milestones, title: v.title || 'New phone system' })}>Try a sample</button>` : ''}</span></label>
        <label class="qr-check"><input type="checkbox" checked=${v.today} onChange=${ev => set({ today: ev.target.checked })} /> Mark today, and show what’s done</label>
      </section>
      <section class="adm-panel cr-out" aria-labelledby="cr-out-h">
        <h2 id="cr-out-h" class="pw-res-label">Your timeline${pic.count && v.today ? html` <span class="muted">· ${pic.done} of ${pic.count} done</span>` : ''}</h2>
        <div class="cr-svg" dangerouslySetInnerHTML=${{ __html: pic.svg }}></div>
        <div class="pw-btns">${window.ClipboardItem && html`<button type="button" class=${`btn-go${st.crCopied === 'tl' ? ' is-done' : ''}`} disabled=${!pic.count} onClick=${() => this.picCopy(pic, 'tl')}>${st.crCopied === 'tl' ? 'Copied' : 'Copy picture'}</button>`}
          <button type="button" class="btn-sec" disabled=${!pic.count} onClick=${() => this.picSave(pic, name, 'png')}>Save PNG</button><button type="button" class="btn-sec" disabled=${!pic.count} onClick=${() => this.picSave(pic, name, 'svg')}>Save SVG</button></div>
      </section></div>`;
    } else if (crT && crT.id === 'background') {
      const v = st.bg, set = x => this.setState({ bg: { ...this.state.bg, ...x } }, () => { clearTimeout(this.bgT); this.bgT = setTimeout(() => this.bgDraw(), 120); });
      crPage = html`<div class="cr-pic">
      <section class="adm-panel ck-input" aria-labelledby="cr-in-h">
        <h2 id="cr-in-h">You</h2>
        ${crIn(v, set, 'name', 'Name', { placeholder: 'e.g. Priya Raman' })}
        ${crIn(v, set, 'role', 'Role', { placeholder: 'e.g. Customer Success · Bristol' })}
        <div class="ctl"><span class="cv-seg-label">Name goes</span>${pwSeg('Name goes', [['left', 'Left'], ['right', 'Right']], v.side, t => set({ side: t }))}
          <span class="muted pw-small">Teams mirrors your video for you, not for others. The preview shows what others see.</span></div>
        <div class="ctl"><span class="cv-seg-label">Photo for the profile picture</span>
          <div class="pw-btns"><button type="button" id="cr-photo-btn" class="btn-sec" onClick=${() => this.bgInput && this.bgInput.click()}>${this.bgPhoto ? 'Choose another photo' : 'Choose a photo'}</button>
            ${this.bgPhoto && html`<button type="button" class="link-btn" onClick=${() => { this.bgPhoto = null; this.bgDraw(); }}>Use initials instead</button>`}</div>
          <input id="cr-photo" ref=${el => (this.bgInput = el)} type="file" accept="image/*" hidden onChange=${ev => { const f = ev.target.files[0]; ev.target.value = ''; this.bgPhotoPick(f); }} />
          <span class="muted pw-small">Your photo stays on this computer.</span></div>
      </section>
      <section class="adm-panel cr-out" aria-labelledby="cr-out-h">
        <h2 id="cr-out-h" class="pw-res-label">What others see</h2>
        <div class="cr-bg-row">${st.bgUrl ? html`<img class="cr-bg" src=${st.bgUrl} alt=${`Meeting background with ${v.name || 'your name'}${v.role ? `, ${v.role}` : ''}`} />` : html`<div class="cr-bg is-empty"></div>`}
          ${st.pfUrl && html`<img class="cr-pf" src=${st.pfUrl} alt="Profile picture" />`}</div>
        <div class="pw-btns"><button type="button" class="btn-go" disabled=${!v.name.trim()} onClick=${() => this.bgDraw('bg')}>Save background</button><button type="button" class="btn-sec" onClick=${() => this.bgDraw('pf')}>Save profile photo</button></div>
        <p class="muted pw-small">In Teams: More → Video effects → Add new, then choose the saved picture. 1920 × 1080, the size Teams and Zoom expect.</p>
      </section></div>`;
    } else if (crT && CR_PDF.includes(crT.id)) {
      const k = crT.id, v = st.pdf[k], set = x => this.pdfSet(k, x), pv = st.pdfPrev && st.pdfPrev.kind === k ? st.pdfPrev : null;
      const paper = html`<div class="ctl"><span class="cv-seg-label">Paper</span>${pwSeg('Paper', [['letter', 'Letter'], ['a4', 'A4']], v.paper, t => set({ paper: t }))}</div>`;
      const area = (key, label, ph, rows = 5) => html`<label class="ctl"><span class="cv-seg-label">${label}</span><textarea id=${`cr-${key}`} class="text-in ck-text cr-data" rows=${rows} placeholder=${ph} value=${v[key]} onInput=${ev => set({ [key]: ev.target.value })}></textarea></label>`;
      const n = s2 => s2.split('\n').filter(x => x.trim()).length;
      const opts = k === 'notice' ? html`
          <div class="ctl"><span class="cv-seg-label">Start from</span><div class="cr-chips">${NOTICES.map(([label, head, body, style]) => html`<button key=${label} type="button" class=${`chip${v.head === head ? ' is-on' : ''}`} onClick=${() => set({ head, body, style })}>${label}</button>`)}</div></div>
          ${crIn(v, set, 'head', 'Big words', { maxLength: 80 })}
          ${area('body', 'Smaller line', 'Optional', 3)}
          ${crIn(v, set, 'foot', 'Who to contact', { placeholder: 'e.g. Facilities · ext 4400' })}
          <div class="ctl"><span class="cv-seg-label">Style</span>${pwSeg('Style', [['brand', 'Company'], ['warn', 'Warning'], ['plain', 'Plain']], v.style, t => set({ style: t }))}</div>${paper}`
        : k === 'sheet' ? html`
          <div class="ctl"><span class="cv-seg-label">Kind of sheet</span>${pwSeg('Kind of sheet', [['signin', 'Sign in'], ['signup', 'Sign up for a slot']], v.type, t => set({ type: t }))}</div>
          ${crIn(v, set, 'title', 'Title', { placeholder: 'e.g. Fire warden training' })}${crIn(v, set, 'date', 'Date', { type: 'date' })}
          ${v.type === 'signin' ? html`<div class="ctl"><span class="cv-seg-label">Columns</span><div class="cr-chips">${SHEET_COLS.map(c => html`<label key=${c} class="qr-check"><input type="checkbox" checked=${v.cols.includes(c)} onChange=${ev => set({ cols: ev.target.checked ? SHEET_COLS.filter(x => x === c || v.cols.includes(x)) : v.cols.filter(x => x !== c) })} /> ${c}</label>`)}</div></div>
              ${crIn(v, set, 'rows', 'Rows', { type: 'number', min: 1, max: 60 })}`
            : html`<div class="cr-row">${crIn(v, set, 'start', 'First slot', { type: 'time' })}${crIn(v, set, 'slots', 'Slots', { type: 'number', min: 1, max: 60 })}</div>
              <div class="ctl"><span class="cv-seg-label">Each</span>${pwSeg('Each slot', [[10, '10 min'], [15, '15 min'], [20, '20 min'], [30, '30 min']], v.every, t => set({ every: t }))}</div>`}
          <label class="qr-check"><input type="checkbox" checked=${v.privacy_on} onChange=${ev => set({ privacy_on: ev.target.checked, privacy: v.privacy || 'We keep this sheet for 30 days as a record of who attended, then shred it.' })} /> Add a privacy line</label>
          ${v.privacy_on && area('privacy', 'Privacy line', '', 2)}${paper}`
        : k === 'cert' ? html`
          ${area('names', 'Names, one per line', 'Priya Raman\nTom Haddad', 5)}
          ${crIn(v, set, 'course', 'Course or award', { placeholder: 'e.g. First aid at work' })}
          <div class="cr-row">${crIn(v, set, 'date', 'Date', { type: 'date' })}${crIn(v, set, 'length', 'Length (optional)', { placeholder: 'e.g. 6 hours' })}</div>
          <div class="cr-row">${crIn(v, set, 'by', 'Signed by', { placeholder: 'e.g. Helen Marsh' })}${crIn(v, set, 'role', 'Their role', { placeholder: 'e.g. Head of Health and Safety' })}</div>
          <div class="ctl"><span class="cv-seg-label">Style</span>${pwSeg('Style', [['classic', 'Classic'], ['modern', 'Modern']], v.style, t => set({ style: t }))}</div>
          <label class="qr-check"><input type="checkbox" checked=${v.each} onChange=${ev => set({ each: ev.target.checked })} /> One file each (a ZIP, to email people their own)</label>${paper}`
        : k === 'cards' ? html`
          <div class="ctl"><span class="cv-seg-label">Make</span>${pwSeg('Make', [['tent', 'Folded desk cards'], ['badge', 'Lanyard badges']], v.type, t => set({ type: t }))}</div>
          ${area('people', 'Names, one per line (name, role)', 'Priya Raman, Customer Success\nTom Haddad, Finance', 6)}
          ${crIn(v, set, 'event', 'Event', { placeholder: 'e.g. Supplier day 2026' })}${paper}
          <p class="muted pw-small">${v.type === 'badge' ? 'Eight to a page, 3½ × 2¼ in, the usual lanyard insert. Long names get smaller to fit.' : 'Two to a page. Fold along the dotted line: the name reads from both sides of the desk.'}</p>`
        : html`
          <div class="cr-row">${crIn(v, set, 'prefix', 'Prefix', { maxLength: 12 })}${crIn(v, set, 'start', 'From', { type: 'number', min: 0 })}${crIn(v, set, 'count', 'How many', { type: 'number', min: 1, max: 1000 })}</div>
          ${crIn(v, set, 'line', 'Line under the code', { placeholder: 'e.g. Property of Northwind IT · ext 4400' })}
          <div class="ctl"><span class="cv-seg-label">Label sheet</span>${pwSeg('Label sheet', [['5160', 'Avery 5160 · 30 per Letter sheet'], ['L7160', 'Avery L7160 · 21 per A4 sheet'], ['L7651', 'Avery L7651 · 65 per A4 sheet']], v.sheet, t => set({ sheet: t }))}</div>
          <label class="qr-check"><input type="checkbox" checked=${v.qr} onChange=${ev => set({ qr: ev.target.checked })} /> Add a QR code (scans with a phone camera)</label>
          <p class="muted pw-small">Code 128 barcodes, which every USB scanner reads. Print at 100% (“Actual size”), not “Fit to page”.</p>`;
      const count = k === 'cert' ? n(v.names) : k === 'cards' ? n(v.people) : 0;
      crPage = html`<div class="cr-pic">
      <section class="adm-panel ck-input" aria-labelledby="cr-in-h"><h2 id="cr-in-h">${{ notice: 'The notice', sheet: 'The sheet', cert: 'The certificates', cards: 'The cards', labels: 'The labels' }[k]}</h2>${opts}</section>
      <section class="adm-panel cr-out" aria-labelledby="cr-out-h">
        <h2 id="cr-out-h" class="pw-res-label">Preview${pv && pv.pages > 1 ? html` <span class="muted">· page 1 of ${pv.pages}${k === 'cert' && v.each ? ' files' : ''}</span>` : ''}</h2>
        ${pv && pv.url ? html`<img class="cr-pdf" src=${pv.url} alt=${`Preview of the first page of the ${crT.t.toLowerCase()}`} />` : pv && pv.err ? html`<div class="ck-wait"><span class="muted">${pv.err}</span></div>` : html`<div class="ck-wait"><span class="muted">Making the preview…</span></div>`}
        <div class="pw-btns"><button type="button" class="btn-go" disabled=${st.pdfBusy || (pv && pv.err) || ((k === 'cert' || k === 'cards') && !count)} onClick=${() => this.pdfSave(k)}>${st.pdfBusy ? 'Making it…' : k === 'cert' && v.each ? 'Save ZIP of PDFs' : k === 'labels' ? 'Save labels PDF' : 'Save PDF'}</button></div>
        <p class="muted pw-small">Made on your FileMill server in the company’s colours. Nothing is kept: the file comes straight back.</p>
      </section></div>`;
    } else if (crT && crT.id === 'card') {
      const list = st.cardList, done = list.filter(c => c.status === 'done'), busy = list.some(c => c.status === 'reading' || c.status === 'waiting');
      const nUnsure = done.reduce((a, c) => a + c.unsure.length, 0);
      crPage = html`<div class="cr-cards">
      <section class="adm-panel ck-input" aria-labelledby="cr-in-h">
        <h2 id="cr-in-h">The cards</h2>
        <div class=${`cv-drop ck-drop small${st.drag ? ' is-over' : ''}`}>
          <div class="cv-drop-label"><strong class="cv-drop-title">${list.length ? 'Add more cards' : 'Drop photos of business cards'}</strong>
            <span class="muted">One card per photo, straight on, in good light. Or paste a photo with Ctrl+V.</span></div>
          <div class="cv-drop-btns"><button type="button" id="cr-card-btn" class="btn-go" onClick=${() => this.cardInput && this.cardInput.click()}>Choose photos</button></div>
          <input id="cr-card-file" ref=${el => (this.cardInput = el)} type="file" accept="image/*,.heic,.heif" multiple hidden onChange=${ev => { const fs = [...ev.target.files]; ev.target.value = ''; this.cardAdd(fs); }} />
        </div>
        <p class="muted pw-small">Read on your FileMill server and deleted straight away. Card-scanner apps upload cards to someone else’s cloud; this doesn’t.</p>
      </section>
      ${list.length > 0 && html`<section class="cr-out" aria-label="Contacts">
        ${list.map(c => html`<article key=${c.id} class="adm-panel cd-card">
          <div class="cd-photo">${c.url ? html`<img src=${c.url} alt=${`Photo of the card ${c.name}`} />` : html`<span class="muted">${c.name}</span>`}
            <button type="button" class="link-btn" onClick=${() => this.cardRemove(c.id)}>Remove</button></div>
          ${c.status === 'done' ? html`<div class="cd-fields">${CR.CARD_FIELDS.map(([k, label]) => { const unsure = c.unsure.includes(k); return html`<label key=${k} class="cd-field">
              <span class="cv-seg-label">${label}</span>
              <input id=${`cd-${c.id}-${k}`} class=${`text-in${unsure ? ' is-unsure' : ''}`} value=${c.f[k] || ''} aria-describedby=${unsure ? `cd-${c.id}-${k}-q` : undefined}
                onInput=${ev => this.cardSet(c.id, { f: { ...c.f, [k]: ev.target.value }, unsure: c.unsure.filter(x => x !== k) })} />
              ${unsure ? html`<button type="button" id=${`cd-${c.id}-${k}-q`} class="cd-q" title="Not sure: check this against the card, then press to say it’s right" aria-label=${`${label} may be wrong. Press if it’s right.`} onClick=${() => this.cardSet(c.id, { unsure: c.unsure.filter(x => x !== k) })}>?</button>` : html`<span></span>`}</label>`; })}
            ${c.other.length > 0 && html`<p class="muted pw-small cd-other">Also on the card: ${c.other.join(' · ')}</p>`}</div>`
          : c.status === 'error' ? html`<div class="ck-wait"><span class="muted">${c.err}</span></div>`
          : html`<div class="ck-wait"><span class="muted">${c.status === 'reading' ? 'Reading the card…' : 'Waiting…'}</span></div>`}
        </article>`)}
        ${done.length > 0 && html`<div class="adm-panel cd-save">
          <span>${nUnsure ? html`<strong>${nUnsure} thing${nUnsure === 1 ? '' : 's'} to check</strong> <span class="muted">(marked ?). Fix them, or press ? if they’re right.</span>` : html`<strong>All checked.</strong>`}</span>
          <div class="pw-btns"><button type="button" class="btn-go" disabled=${busy} onClick=${() => this.cardSave('vcf')}>${done.length === 1 ? 'Save contact (.vcf)' : `Save ${done.length} contacts (.vcf)`}</button>
            ${done.length > 1 && html`<button type="button" class="btn-sec" disabled=${busy} onClick=${() => this.cardSave('csv')}>Save spreadsheet (.csv)</button>`}</div>
          <p class="muted pw-small">A .vcf opens straight into Outlook (it adds the contact) or a phone.</p></div>`}
      </section>`}
      </div>`;
    } else if (crT && crT.id === 'receipts') {
      const list = st.rcList, busy = list.some(c => c.status === 'reading' || c.status === 'waiting'), cur = st.currency || '$';
      const sum = list.reduce((a, c) => a + (parseFloat(c.f.total) || 0), 0), nUnsure = list.reduce((a, c) => a + c.unsure.length, 0);
      // A receipt in another currency (a £ receipt in a $ company) is shown and warned about, never silently added in.
      const other = list.filter(c => c.f.currency && c.f.currency !== cur);
      const field = (c, k, label, attrs = {}) => { const unsure = c.unsure.includes(k); return html`<span class="rc-cell">
        <input id=${`rc-${c.id}-${k}`} class=${`text-in${unsure ? ' is-unsure' : ''}`} aria-label=${`${label}, receipt ${list.indexOf(c) + 1}`} value=${c.f[k] || ''} ...${attrs}
          onInput=${ev => this.rcSet(c.id, { f: { ...c.f, [k]: ev.target.value }, unsure: c.unsure.filter(x => x !== k) })} />
        ${unsure && html`<button type="button" class="cd-q" title="Not sure: check this against the photo, then press to say it’s right" aria-label=${`${label} on receipt ${list.indexOf(c) + 1} may be wrong. Press if it’s right.`} onClick=${() => this.rcSet(c.id, { unsure: c.unsure.filter(x => x !== k) })}>?</button>`}</span>`; };
      crPage = html`<div class="cr-cards">
      <section class="adm-panel ck-input" aria-labelledby="cr-in-h">
        <h2 id="cr-in-h">The receipts</h2>
        <label class="ctl"><span class="cv-seg-label">Name of the claim (optional)</span><input id="rc-title" class="text-in" placeholder="e.g. Bristol trip, October" value=${st.rcTitle} onInput=${ev => this.setState({ rcTitle: ev.target.value })} /></label>
        <div class=${`cv-drop ck-drop small${st.drag ? ' is-over' : ''}`}>
          <div class="cv-drop-label"><strong class="cv-drop-title">${list.length ? 'Add more receipts' : 'Drop photos of receipts'}</strong>
            <span class="muted">One receipt per photo, flat, in good light. A slight tilt is straightened.</span></div>
          <div class="cv-drop-btns"><button type="button" class="btn-go" onClick=${() => this.rcInput && this.rcInput.click()}>Choose photos</button></div>
          <input id="rc-file" ref=${el => (this.rcInput = el)} type="file" accept="image/*,.heic,.heif" multiple hidden onChange=${ev => { const fs = [...ev.target.files]; ev.target.value = ''; this.rcAdd(fs); }} />
        </div>
        <p class="muted pw-small">Read on your FileMill server and deleted straight away. The photos stay on this computer until you make the pack.</p>
      </section>
      ${list.length > 0 && html`<section class="adm-panel cr-out" aria-labelledby="rc-h">
        <div class="cr-msg-top"><h2 id="rc-h" class="pw-res-label">${list.length} receipt${list.length === 1 ? '' : 's'} · check the details</h2>
          <span class="muted">${busy ? 'Reading…' : nUnsure ? `${nUnsure} to check (marked ?)` : 'All checked'}</span></div>
        <div role="table" aria-label="Receipts" class="rc-table">
          <div role="row" class="rc-row rc-head"><span role="columnheader">Photo</span><span role="columnheader">Shop</span><span role="columnheader">Date</span><span role="columnheader">Total</span><span></span></div>
          ${list.map(c => html`<div key=${c.id} role="row" class="rc-row">
            <span role="cell" class="rc-photo">${c.url ? html`<img src=${c.url} alt="" />` : html`<span class="muted">HEIC</span>`}</span>
            ${c.status === 'reading' || c.status === 'waiting' ? html`<span role="cell" class="muted rc-wait">${c.status === 'reading' ? 'Reading the receipt…' : 'Waiting…'}</span>`
              : html`<span role="cell">${field(c, 'shop', 'Shop')}</span><span role="cell">${field(c, 'date', 'Date', { type: 'date' })}</span><span role="cell" class="rc-total">${c.f.currency && c.f.currency !== cur ? html`<span class="adm-tag" title="This receipt is in another currency">${c.f.currency}</span>` : html`<span class="muted">${cur}</span>`}${field(c, 'total', 'Total', { inputmode: 'decimal' })}</span>`}
            <span role="cell"><button type="button" class="link-btn" aria-label=${`Remove receipt ${list.indexOf(c) + 1}`} onClick=${() => this.rcRemove(c.id)}>Remove</button></span>
            ${c.status === 'error' && html`<span class="rc-err muted">${c.err} Type the details in, or remove it.</span>`}</div>`)}
        </div>
        <div class="cr-msg-top rc-foot"><strong class="rc-sum">Total ${cur}${sum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
          <div class="pw-btns"><button type="button" class="btn-sec" disabled=${busy} onClick=${() => this.rcCsv()}>Save CSV</button><button type="button" class="btn-go" disabled=${busy || st.rcBusy} onClick=${() => this.rcPdf()}>${st.rcBusy ? 'Making it…' : 'Make expense PDF'}</button></div></div>
        ${other.length > 0 && html`<p class="qr-warn" role="status"><${Icon} d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01" size=${18} sw=${2.25} />${other.length === 1 ? 'One receipt is' : `${other.length} receipts are`} in another currency (${[...new Set(other.map(c => c.f.currency))].join(', ')}). The total adds the amounts as they are: convert them first, or claim them separately.</p>`}
        <p class="muted pw-small">The PDF has a summary page, then each receipt on its own page. The CSV opens in Excel or your expenses system.</p>
      </section>`}
      </div>`;
    } else if (crT && crT.id === 'fixtext') {
      const f = st.fxt, set = x => this.setState({ fxt: { ...this.state.fxt, ...x } }), out = CR.fixText(f.raw, f), n = CR.counts(out), lim = Number(f.limit) || 0;
      const joined = (f.raw.match(/\n/g) || []).length - (out.match(/\n/g) || []).length;
      crPage = html`<div class="ck-two">
      <section class="adm-panel ck-input" aria-labelledby="cr-in-h">
        <h2 id="cr-in-h">Pasted text</h2>
        <textarea id="cr-raw" class="text-in ck-text" rows="9" placeholder="Paste text copied out of a PDF, a web page or an email" value=${f.raw} onInput=${ev => set({ raw: ev.target.value })}></textarea>
        <div role="group" aria-label="What to fix" class="cr-fixes">
          ${[['join', 'Join broken lines (keep paragraphs)'], ['spaces', 'Remove extra spaces'], ['quotes', 'Straight quotes and dashes, for web forms']].map(([k, label]) => html`<label key=${k} class="qr-check"><input type="checkbox" checked=${f[k]} onChange=${ev => set({ [k]: ev.target.checked })} /> ${label}</label>`)}
          <div class="ctl"><span class="cv-seg-label">Letters</span>${pwSeg('Letters', [['keep', 'Leave as they are'], ['sentence', 'Sentence case'], ['upper', 'ALL CAPITALS'], ['lower', 'all lower case']], f.case, v => set({ case: v }))}</div>
        </div>
      </section>
      <section class="adm-panel cr-out" aria-labelledby="cr-out-h">
        <div class="cr-msg-top"><h2 id="cr-out-h" class="pw-res-label">Fixed</h2><span class="muted">${f.raw && f.join ? (joined > 0 ? `${joined} line break${joined === 1 ? '' : 's'} removed` : 'Nothing to join') : ''}</span></div>
        <p class="cr-msg-text cr-fixed" aria-live="polite">${out || html`<span class="muted">The tidy text appears here.</span>`}</p>
        <div class="cr-counts"><span><strong>${n.words}</strong> words</span><span><strong>${n.chars}</strong> characters</span>
          <label class="cr-limit">Limit <input class="text-in" type="number" min="0" value=${f.limit} onInput=${ev => set({ limit: ev.target.value })} aria-label="Character limit" /></label>
          ${lim > 0 && html`<strong class=${n.chars > lim ? 'cr-over' : 'cr-left'}>${n.chars > lim ? `${n.chars - lim} over the limit` : `${lim - n.chars} left`}</strong>`}</div>
        <div class="pw-btns">${crBtn(out, 'fixed', 'Copy fixed text')}</div>
      </section></div>`;
    }
    return html`<div class="area-page">
  <div class="area-head"><div class="wrap area-head-in"><div>
    ${st.crTool && html`<button type="button" class="area-back" onClick=${() => this.openCreate(null)}><${Icon} d="m12 19-7-7 7-7M19 12H5" size=${16} sw=${2.25} />All Create tools</button>`}
    <h1 id="cr-h">${st.crTool === 'password' ? 'Create a password' : st.crTool === 'qr' ? 'Create a QR code' : crT ? crT.t : 'Create'}</h1>
    <p>${st.crTool === 'password' ? 'Every change makes a new one. Nothing leaves this computer.' : st.crTool === 'qr' ? 'Made on this computer. A plain code that works for good, with no website in between.' : crT ? `${crT.job} ${crT.id === 'poll' ? 'Answers stay on your company’s FileMill and are deleted after the poll closes.' : crT.id === 'secret' ? 'Scrambled on this computer first: FileMill only ever holds a copy it can’t read.' : crT.server ? 'Made on your FileMill server; nothing is kept.' : 'Made on this computer; nothing is sent.'}` : 'Make something new from scratch.'}</p></div>${st.crTool === 'password' && !offT.includes('pwcheck') && html`<button type="button" class="area-link" onClick=${() => this.openCheck('pwcheck')}>Already have one? Check a password</button>`}</div></div>
  <div class="wrap area-main">
    ${signInCard && !(st.crTool === 'poll' && /^#create-poll\/[a-z0-9]{8}$/.test(location.hash) && !st.pollSignIn) ? html`<div class="card cv-signin">${signInCard}</div>` : !st.crTool || (st.crTool === 'password' && pwOff) || (st.crTool === 'qr' && qrOff) || (CR_TOOLS.some(t => t.id === st.crTool) && !crT) ? html`<div class="cr-groups">
      ${CR_GROUPS.map(([label, ids]) => {
        const tiles = ids.map(id => crTile(id)).filter(Boolean);
        return tiles.length ? html`<section key=${label} class="cr-group" aria-label=${label}><h2 class="cr-group-h">${label}</h2><div class="cr-grid">${tiles}</div></section>` : null;
      })}
    </div>` : st.crTool === 'qr' ? qrPage : crT ? crPage : html`
    ${pwSeg('What to make', [['phrase', 'Passphrase'], ['password', 'Password'], ['theme', 'Themed passphrase']], e.mode, v => this.pwMake({ mode: v }), v => v !== 'password' && R && !R.phrase, v => v !== 'password' && R && !R.phrase ? 'Your company has turned passphrases off' : '')}
    <div class="pw-two">
      <div class="pw-col">
        ${isTheme ? html`<section class="adm-panel pw-result" aria-labelledby="th-h">
          <div><h2 id="th-h" class="pw-res-label">Your new themed passphrases</h2>
            <span class="pw-th-lede">${th.own ? (th.ready ? `Three from your ${th.L} words. Pick the one you can picture best.` : 'Three passphrases from words you choose.') : `Three from ${th.name}. Pick the one you can picture best.`}</span></div>
          ${th.ready ? html`
            <ol class="pw-th-rows">${th.rows.map((r, i) => { const added = r.ws.filter(x => x.added).map(x => x.w);
              return html`<li key=${i}><div class="pw-th-top">
                <output class="pw-th-out" tabindex="0" aria-label=${`Passphrase ${i + 1}: ${r.value}${added.length ? `. Added word: ${added.join(', ')}` : ''}`}>${r.ws.flatMap((x, j) => [j ? html`<span key=${`s${j}`} class="tok-sep">${r.sep}</span><wbr key=${`b${j}`} />` : null, html`<span key=${`w${j}`} class=${x.added ? 'tok-added' : j % 2 ? 'tok-b' : 'tok-a'}>${x.out}</span>`])}</output>
                <button type="button" class=${`btn-go pw-th-copy${st.pwCopied === `t${i}` ? ' is-done' : ''}`} aria-label=${`Copy passphrase ${i + 1}`} onClick=${() => this.pwCopy(r.value, `t${i}`)}>${st.pwCopied === `t${i}` && html`<${Icon} d=${P.check} size=${16} sw=${2.5} />`}${st.pwCopied === `t${i}` ? 'Copied' : 'Copy'}</button></div>
                <span class="pw-pic"><${Icon} d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM3 16l5-5 4 4 3-3 6 6M15.5 9.5h.01" size=${16} sw=${2.25} /><span><b>Picture it:</b> ${r.picture}</span></span>
              </li>`; })}</ol>
            ${th.k > 0 && html`<div class="pw-th-note"><${Icon} d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 8v8M8 12h8" size=${18} sw=${2.25} />
              <span>${th.own ? 'Your words are a small list' : 'A few words from one theme are easy to guess'}, so we added ${['', 'one', 'two', 'three', 'four', 'five', 'six'][th.k] || th.k} random word${th.k > 1 ? 's' : ''} to keep it strong. <span class="pw-th-u">${th.k > 1 ? 'They’re the underlined ones.' : 'It’s the underlined one.'}</span></span></div>`}
            <div class="pw-btns"><button type="button" class="btn-sec pw-again" aria-keyshortcuts="R" onClick=${() => this.pwMake()}><${Icon} d=${P.rotR} size=${18} sw=${2.25} />Make three more<kbd>R</kbd></button></div>
            ${thB && html`<div class="pw-strength">
              <div class="pw-str-row"><span class=${`pw-bars is-${thB.tone}`} aria-hidden="true">${[1, 2, 3, 4].map(i => html`<span key=${i} class=${i <= thB.n ? 'on' : ''}></span>`)}</span>
                <strong class=${`pw-str is-${thB.tone}`}>${thB.label}</strong><span>${thB.sub}</span></div>
              <button type="button" class="cv-more-btn" aria-expanded=${st.pwWhy} onClick=${() => this.setState({ pwWhy: !st.pwWhy })}><${Icon} d=${P.down} size=${16} sw=${2.5} />Why?</button>
              ${st.pwWhy && html`<ul class="pw-why">${[`${th.n} words picked at random from ${th.own ? 'your list' : `the ${th.name} list`} of ${th.L}${th.k ? `, plus ${th.k} random word${th.k > 1 ? 's' : ''} from a list of 7,776` : ''}.`,
                'Plus a number, and a random choice of capitals and the mark between words.',
                `We count as if someone knows your theme. That is about ${Math.round(th.bits)} bits of randomness.`,
                `Someone with a stolen password file, trying a million guesses a second, would need ${PW.timeText(th.bits)}.`].map(t => html`<li key=${t}>${t}</li>`)}</ul>`}
            </div>`}`
          : html`<div class="pw-th-empty"><span><strong>Your passphrases appear here once you have ${PW.OWN_MIN} words.</strong><span class="muted">Type them under “Your own words” in Options.</span></span>
              <button type="button" class="btn-sec" disabled>Add ${th.need} more word${th.need === 1 ? '' : 's'}</button></div>`}
          <span class="muted pw-private"><${Icon} d="M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM7 11V7a5 5 0 0 1 10 0v4" size=${16} sw=${2.25} />Made on this computer. Never sent or saved.</span>
        </section>` : html`        <section class="adm-panel pw-result" aria-labelledby="res-h">
          <h2 id="res-h" class="pw-res-label">${phrase ? 'Your new passphrase' : 'Your new password'}</h2>
          <output class=${`pw-out${phrase ? '' : ' is-pw'}`} tabindex="0" aria-label=${out ? `${phrase ? 'Passphrase' : 'Password'}: ${out.value}` : 'Making one…'}>${st.pwErr ? html`<span class="tok-err">${st.pwErr}</span>` : out ? tokens : '…'}</output>
          <div class="pw-btns">
            <button type="button" class=${`btn-go pw-copy${st.pwCopied === 'main' ? ' is-done' : ''}`} disabled=${!out} onClick=${() => this.pwCopy(out.value, 'main')}>${st.pwCopied === 'main' && html`<${Icon} d=${P.check} size=${18} sw=${2.5} />`}${st.pwCopied === 'main' ? 'Copied' : 'Copy'}</button>
            <button type="button" class="btn-sec pw-again" aria-keyshortcuts="R" onClick=${() => this.pwMake()}><${Icon} d=${P.rotR} size=${18} sw=${2.25} />Make another<kbd>R</kbd></button>
          </div>
          ${bnd && html`<div class="pw-strength">
            <div class="pw-str-row"><span class=${`pw-bars is-${bnd.tone}`} aria-hidden="true">${[1, 2, 3, 4].map(i => html`<span key=${i} class=${i <= bnd.n ? 'on' : ''}></span>`)}</span>
              <strong class=${`pw-str is-${bnd.tone}`}>${bnd.label}</strong><span>${bnd.sub}</span></div>
            <button type="button" class="cv-more-btn" aria-expanded=${st.pwWhy} onClick=${() => this.setState({ pwWhy: !st.pwWhy })}><${Icon} d=${P.down} size=${16} sw=${2.5} />Why?</button>
            ${st.pwWhy && html`<ul class="pw-why">${(phrase ? [`${out.parts.length} words picked at random from a list of 7,776.`] : [`${out.parts.length} characters, each picked at random from ${out.pool}.`]).concat([
              `That is about ${Math.round(out.bits)} bits of randomness${phrase && (e.num || e.sym) ? ', counting the number and symbol' : ''}.`,
              `Someone with a stolen password file, trying a million guesses a second, would need ${PW.timeText(out.bits)}.`]).map(t => html`<li key=${t}>${t}</li>`)}</ul>`}
          </div>`}
          <span class="muted pw-private"><${Icon} d="M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM7 11V7a5 5 0 0 1 10 0v4" size=${16} sw=${2.25} />Made on this computer. Never sent or saved.</span>
        </section>`}
        ${!isTheme && html`<section class="adm-panel pw-sev" aria-labelledby="sev-h">
          <button type="button" id="sev-h" class="cv-more-btn pw-sev-btn" aria-expanded=${st.pwSev} onClick=${() => this.setState({ pwSev: !st.pwSev }, () => this.pwMake())}><${Icon} d=${P.down} size=${16} sw=${2.5} />Make several<span class="muted">For new starters or shared devices</span></button>
          ${st.pwSev && html`<div class="pw-sev-body">
            <div class="pw-sev-top"><span class="cv-seg-label">How many</span>${pwSeg('How many', [[5, '5'], [10, '10'], [20, '20'], [50, '50']], st.pwCount, n => this.setState({ pwCount: n }, () => this.pwMake()))}
              <span class="pw-sev-btns"><button type="button" class="btn-go small" onClick=${() => this.pwCopy(st.pwList.join('\n'), 'all', `Copied all ${st.pwList.length}`)}>${st.pwCopied === 'all' ? 'Copied all' : `Copy all ${st.pwList.length}`}</button>
                <button type="button" class="btn-sec small" onClick=${() => this.pwSave()}>Save as .txt</button></span></div>
            <ol class="pw-list">${st.pwList.map((v, i) => html`<li key=${i}><span class="muted tnum">${i + 1}.</span><span class="pw-list-v">${v}</span>
              <button type="button" class=${`btn-sec small${st.pwCopied === i ? ' is-done' : ''}`} aria-label=${`Copy ${phrase ? 'passphrase' : 'password'} ${i + 1}`} onClick=${() => this.pwCopy(v, i)}>${st.pwCopied === i ? 'Copied' : 'Copy'}</button></li>`)}</ol>
          </div>`}
        </section>`}
        <div class="pw-tip"><strong>Use a different one for every account.</strong><span class="muted">Already have one? Checking a password is coming to Check.</span></div>
      </div>
      <section class="adm-panel pw-opts" aria-labelledby="opt-h">
        <h2 id="opt-h">Options</h2>
        ${R && html`<div class="pw-rules"><${Icon} d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" size=${20} sw=${2.25} /><span>${PW.rulesNote(R, brand.name)}</span></div>`}
        ${isTheme ? html`
          <div class="pw-opt"><span class="cv-seg-label" id="tt-l">Theme</span>
            <div role="radiogroup" aria-labelledby="tt-l" class="pw-tiles" onKeyDown=${ev => { const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 }[ev.key]; if (d == null) return; ev.preventDefault();
              const all = [...PW.THEMES, PW.OWN_THEME], cur = all.findIndex(t => t.id === pw.theme), n = (cur + d + all.length) % all.length; this.pwMake({ theme: all[n].id }); setTimeout(() => { const b = document.querySelector(`[data-tile="${n}"]`); if (b) b.focus(); }, 0); }}>
              ${[...PW.THEMES, PW.OWN_THEME].map((t, i) => html`<button key=${t.id} type="button" role="radio" aria-checked=${pw.theme === t.id} tabindex=${pw.theme === t.id ? 0 : -1} data-tile=${i} class=${`pw-tile${pw.theme === t.id ? ' is-on' : ''}`} onClick=${() => this.pwMake({ theme: t.id })}>
                <span class="pw-tile-i"><${Icon} d=${t.d} size=${20} /></span><span>${t.t}</span></button>`)}</div></div>
          ${pw.theme === 'own' && html`<div class="pw-opt">
            <label for="own-in" class="cv-seg-label">Your own words</label>
            <span id="own-help" class="muted pw-small">${PW.OWN_MIN} to ${PW.OWN_MAX} words you link with something you love. Press Enter or type a comma after each one.</span>
            <div class=${`pw-own${st.ownFocus ? ' is-focus' : ''}`} onClick=${ev => { if (ev.target === ev.currentTarget) { const i = document.getElementById('own-in'); if (i) i.focus(); } }}>
              ${pw.own.map(w => html`<span key=${w} class="pw-chip">${w}<button type="button" aria-label=${`Remove ${w}`} onClick=${() => this.pwMake({ own: pw.own.filter(x => x !== w) })}><${Icon} d=${P.x} size=${14} sw=${2.5} /></button></span>`)}
              <input id="own-in" type="text" autocomplete="off" spellcheck="false" aria-describedby="own-help own-count" placeholder=${pw.own.length ? 'Add a word' : 'jawa, hoth, speeder, saber, cruiser, wookiee, droid, falcon'} value=${st.ownText}
                onInput=${ev => { const v = ev.target.value; if (/[,;\n]/.test(v)) { const parts = v.split(/[,;\n]/), rest = parts.pop(); this.ownAdd(parts.join(','), rest); } else this.setState({ ownText: v }); }}
                onKeyDown=${ev => { if (ev.key === 'Enter') { ev.preventDefault(); if (st.ownText.trim()) this.ownAdd(st.ownText); } else if (ev.key === 'Backspace' && !st.ownText && pw.own.length) { ev.preventDefault(); this.pwMake({ own: pw.own.slice(0, -1) }); } }}
                onFocus=${() => this.setState({ ownFocus: true })} onBlur=${() => { this.setState({ ownFocus: false }); if (st.ownText.trim()) this.ownAdd(st.ownText); }} /></div>
            <span class="pw-own-foot"><span id="own-count" aria-live="polite" class=${pw.own.length >= PW.OWN_MIN ? 'is-ok' : 'muted'}>${pw.own.length >= PW.OWN_MAX ? `${PW.OWN_MAX} words · that’s the most` : pw.own.length >= PW.OWN_MIN ? `${pw.own.length} words · enough` : `${pw.own.length} word${pw.own.length === 1 ? '' : 's'} · add ${PW.OWN_MIN - pw.own.length} more`}</span>
              ${pw.own.length > 0 && html`<button type="button" class="link-btn" onClick=${() => { this.setState({ ownText: '' }); this.pwMake({ own: [] }); }}>Clear all</button>`}</span>
            <span class="muted pw-private"><${Icon} d="M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM7 11V7a5 5 0 0 1 10 0v4" size=${16} sw=${2.25} />Your words stay on this computer. Never sent or saved.</span>
          </div>`}
          <div class="pw-opt"><span class="cv-seg-label" id="tw-l">Words from the theme</span>
            <div role="group" aria-labelledby="tw-l" class="pw-step"><button type="button" class="pw-step-btn" aria-label="One theme word fewer" disabled=${pw.tWords <= 3} onClick=${() => this.pwMake({ tWords: pw.tWords - 1 })}>−</button>
              <span class="tnum" aria-live="polite">${pw.tWords}</span><button type="button" class="pw-step-btn" aria-label="One theme word more" disabled=${pw.tWords >= 7} onClick=${() => this.pwMake({ tWords: pw.tWords + 1 })}>+</button><span class="muted">3 to 7</span></div></div>
          <div class="pw-tip-box"><${Icon} d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 16v-4M12 8h.01" size=${18} sw=${2.25} /><span>Don't use words from your public profile, your pet's name, or the team you post about.</span></div>`
        : phrase ? html`
          <div class="pw-opt"><span class="cv-seg-label" id="w-l">Number of words</span>
            <div role="group" aria-labelledby="w-l" class="pw-step"><button type="button" class="pw-step-btn" aria-label="One word fewer" disabled=${pw.words <= 3} onClick=${() => this.pwMake({ words: pw.words - 1 })}>−</button>
              <span class="tnum" aria-live="polite">${pw.words}</span><button type="button" class="pw-step-btn" aria-label="One word more" disabled=${pw.words >= 8} onClick=${() => this.pwMake({ words: pw.words + 1 })}>+</button><span class="muted">3 to 8</span></div></div>
          <div class="pw-opt"><span class="cv-seg-label">Between words</span>
            <div role="radiogroup" aria-label="Between words" class="pw-seps">${[['-', '-', 'Dash'], ['.', '.', 'Dot'], ['_', '_', 'Underscore'], [' ', 'Space', 'Space'], ['', 'None', 'None']].map(([v, t, a]) => html`<button key=${a} type="button" role="radio" aria-checked=${pw.sep === v} aria-label=${a} class=${pw.sep === v ? 'is-on' : ''} onClick=${() => this.pwMake({ sep: v })}>${t}</button>`)}</div></div>
          <div class="pw-opt"><span class="cv-seg-label">Capitals</span>
            ${pwSeg('Capitals', [['none', 'None'], ['first', 'First letters'], ['one', 'One word']], e.caps, v => this.pwMake({ caps: v }), v => v === 'none' && R && R.upper)}
            ${R && R.upper && html`<span class="muted pw-small">“None” is off: your company needs a capital letter.</span>`}</div>
          <div class="pw-switches">
            ${pwSw('Add a number', R && R.number ? need : 'One digit after a word', e.num, () => this.pwMake({ num: !pw.num }), R && R.number)}
            ${pwSw('Add a symbol', R && R.symbol ? need : 'For sites that insist on one', e.sym, () => this.pwMake({ sym: !pw.sym }), R && R.symbol)}</div>`
        : html`
          <div class="pw-opt"><span class="pw-len-top"><label for="pw-len" class="cv-seg-label">Length</label>
            <input class="text-in pw-len-n" type="number" min=${R ? R.min : 8} max="64" value=${e.len} aria-label="Length in characters" onChange=${ev => { const v = Math.round(+ev.target.value); if (v >= 8 && v <= 64) this.pwMake({ len: v }); else ev.target.value = e.len; }} /></span>
            <input id="pw-len" class="range" type="range" min=${R ? R.min : 8} max="64" value=${e.len} onInput=${ev => this.pwMake({ len: +ev.target.value })} />
            <span class="muted pw-small">${R ? `Your company’s minimum is ${R.min}.` : '20 or more is a good habit.'}</span></div>
          <div class="pw-switches">
            ${kinds.map(([k, t, sub, req]) => pwSw(t, req ? need : e[k] && onKinds === 1 ? 'Keep at least one kind on.' : sub, e[k], () => this.pwMake({ [k]: !pw[k] }), req || (e[k] && onKinds === 1)))}
            ${pwSw('Leave out look-alikes', '0 O l 1 I, which are easy to mix up when reading aloud', pw.look, () => this.pwMake({ look: !pw.look }))}</div>
          <label class="ctl"><span class="cv-seg-label">Leave out these characters</span>
            <input class="text-in pw-excl" type="text" maxlength="40" placeholder=${EXCL_HINT} value=${pw.excl} onInput=${ev => this.pwMake({ excl: ev.target.value })} />
            <span class="muted pw-small">Useful when a website won’t accept some symbols.</span></label>`}
      </section>
    </div>`}
  </div>
</div>`;
    })();
    // Admin: Passwords (the rules above), with an example that follows them.
    const pwRulesNow = se ? { min: +se.pw_min || 8, upper: !!se.pw_upper, lower: !!se.pw_lower, number: !!se.pw_number, symbol: !!se.pw_symbol, phrase: se.pw_phrase !== false } : null;
    const pwExample = pwRulesNow && st.adSec === 'pw' ? (() => { try { const ex = PW.make(PW.effective({ ...st.pw, mode: pwRulesNow.phrase ? 'phrase' : 'password', words: 4, len: Math.max(pwRulesNow.min, 14) }, pwRulesNow)); return ex; } catch (err) { return null; } })() : null;
    const pwAdmin = se && html`<section class="adm-panel adm-two" aria-label="Password rules">
      <div class="adm-col">
        <div class="pw-opt"><span class="cv-seg-label" id="ml-l">Shortest allowed</span>
          <div role="group" aria-labelledby="ml-l" class="pw-step"><button type="button" class="pw-step-btn" aria-label="One character fewer" disabled=${(+se.pw_min || 8) <= 8} onClick=${() => setSE({ pw_min: Math.max(8, (+se.pw_min || 8) - 1) })}>−</button>
            <span class="tnum" aria-live="polite">${+se.pw_min || 8}</span><button type="button" class="pw-step-btn" aria-label="One character more" disabled=${(+se.pw_min || 8) >= 64} onClick=${() => setSE({ pw_min: Math.min(64, (+se.pw_min || 8) + 1) })}>+</button><span class="muted">characters</span></div>
          <span class="adm-def">Default: no rule (FileMill makes at least 8)${se.pw_min != null && se.pw_min !== '' && html`<button type="button" class="link-btn" onClick=${() => setSE({ pw_min: null })}>Reset to default</button>`}</span></div>
        <fieldset class="pw-need"><legend class="cv-seg-label">Must include</legend>
          ${[['pw_upper', 'A capital letter'], ['pw_lower', 'A small letter'], ['pw_number', 'A number'], ['pw_symbol', 'A symbol']].map(([k, t]) => html`<label key=${k}><input type="checkbox" checked=${!!se[k]} onChange=${() => setSE({ [k]: !se[k] })} />${t}</label>`)}</fieldset>
        <div class="pw-sw"><span><span class="pw-sw-t">Allow passphrases</span><span class="muted">Words joined together. Easier to type, just as strong.</span></span><button type="button" role="switch" class="adm-sw" aria-checked=${se.pw_phrase !== false} aria-label="Allow passphrases" onClick=${() => setSE({ pw_phrase: se.pw_phrase === false })}><span aria-hidden="true"></span></button></div>
      </div>
      <div class="adm-col"><span class="cv-seg-label">Example that meets these rules</span>
        <div class="adm-preview"><output class="pw-ex">${pwExample ? pwExample.value : 'Open this section again to see one.'}</output>
          ${pwExample && html`<span class="muted pw-small">${PW.band(pwExample.bits).label} ${PW.band(pwExample.bits).sub}</span>`}</div>
        <div class="adm-preview"><b>Staff will see:</b> ${PW.rulesNote(pwRulesNow, brand.name)}</div>
      </div>
    </section>`;
    // ---- Admin (mock "FileMill Admin") -------------------------------------------------------------------------------
    const AS = st.admSet, AU = st.admUse, sec = st.adSec || 'overview', secs = ADM.filter(([id]) => (id !== 'usage' && id !== 'audit') || (AS ? AS.history : true));
    const secInfo = ADM.find(x => x[0] === sec) || ADM[0];
    const dirtyN = AS && se ? Object.keys(se).filter(k => !sameSetting(se[k], AS.values[k])).length : 0;
    const sw = (on, label, go, dis) => html`<button type="button" role="switch" class="adm-sw" aria-checked=${!!on} aria-label=${label} disabled=${dis} onClick=${go}><span aria-hidden="true"></span></button>`;
    const def = k => AS && AS.defaults[k];
    const numRow = (k, label, unit, min, max, effect) => { const v = se[k], eff = v === '' || v == null ? def(k) : +v, bad = v !== '' && v != null && (!(+v >= min) || !(+v <= max) || !Number.isInteger(+v));
      return html`<div key=${k} class="adm-row">
        <div class="adm-row-text"><label for=${`f-${k}`}>${label}</label><span>${bad ? '' : effect(eff)}</span></div>
        <div class="adm-row-ctl"><input id=${`f-${k}`} class="text-in adm-num" type="text" inputmode="numeric" placeholder=${String(def(k))} value=${v ?? ''} aria-invalid=${bad ? 'true' : undefined} onInput=${e => setSE({ [k]: e.target.value })} /><span class="muted">${unit}</span></div>
        ${bad && html`<span class="adm-err" role="alert">${label}: a whole number from ${min} to ${max}.</span>`}
        <span class="adm-def">Default: ${def(k)} ${unit}${v !== '' && v != null && html`<button type="button" class="link-btn" onClick=${() => setSE({ [k]: null })}>Reset to default</button>`}</span>
      </div>`; };
    const swRow = (k, label, onText, offText, go) => html`<div key=${k} class="adm-row">
        <div class="adm-row-text"><span class="adm-label">${label}</span><span>${se[k] ? onText : offText}</span></div>
        <div class="adm-row-ctl">${sw(se[k], label, go || (() => setSE({ [k]: !se[k] })))}</div></div>`;
    const bars = (rows, label) => { const max = Math.max(1, ...rows.map(r => r.n));
      return html`<ol class="adm-bars" aria-label=${label}>${rows.map(r => html`<li key=${r.t}><span class="adm-bar-t">${r.t}</span><span class="adm-bar"><span style=${`width:${r.n / max * 100}%`}></span></span><span class="tnum muted">${r.n.toLocaleString()}</span></li>`)}</ol>`; };
    const toolRows = AU ? AU.per_tool.map(r => ({ t: jobLabel(r), n: r.n })) : [];
    const usesOf = id => { if (!AU) return null; const r = AU.per_tool.find(x => id === 'combine' ? x.action === 'combine' : x.action === 'tool' && x.target === id); return r ? r.n : 0; };
    const est = AU && AU.replaces ? (() => { const r = AU.replaces, pr = AU.prices || {}, cur = pr.currency || '$';
      const parts = [[r.pdf.people, pr.pdf, 'PDF editor'], [r.picture.people, pr.picture, 'picture editor']].filter(([n, p]) => n && p);
      return { cur, parts, total: parts.reduce((a, [n, p]) => a + n * p, 0) }; })() : null;
    const scan = st.scan || {}, eng = st.engines || {};
    const cards = [
      !scan.enabled ? { name: 'Virus scanning', kind: 'off', label: 'Off', reason: 'Uploads aren’t scanned for viruses. Ask IT to add the ClamAV scanner before using FileMill with outside files.' }
        : scan.ok ? { name: 'Virus scanning', kind: 'good', label: 'Good', reason: 'Every upload is scanned before anyone can use it.', rows: [['ClamAV', 'answering', 'ok']] }
        : { name: 'Virus scanning', kind: 'warn', label: 'Needs attention', reason: 'The virus scanner isn’t answering, so uploads are refused until it’s back.', rows: [['ClamAV', 'not answering', 'warn']] },
      (() => { const list = [['PDF', eng.pdf], ['HEIC photos', eng.heic], ['Text recognition', eng.ocr], ['Office files', eng.office], ['Video and audio', eng.media]], on = list.filter(x => x[1]).length;
        return { name: 'Engines', kind: eng.pdf ? 'good' : 'warn', label: eng.pdf ? 'Good' : 'Needs attention', reason: `${on} of ${list.length} are running.${on < list.length ? ' The others are only needed for the tools that say “Not set up”.' : ''}`,
          rows: list.map(([t, ok]) => [t, ok ? 'running' : 'not set up', ok ? 'ok' : 'off']) }; })(),
      st.auth === 'trial' ? { name: 'Sign-in', kind: 'warn', label: 'Trial', reason: 'Trial sign-in takes names on trust. Switch to the company directory (LDAP) before everyone uses it.', rows: [['Trial passwords', 'on', 'warn']] }
        : { name: 'Sign-in', kind: 'good', label: 'Good', reason: 'Staff sign in with their company account.', rows: [['Company directory (LDAP)', 'on', 'ok']] },
      { name: 'Storage & cleanup', kind: 'good', label: 'Good', reason: st.retention.none ? 'Nothing is kept: files are deleted as soon as each result goes back.' : `Results are deleted ${(st.limits && st.limits.ttl_min) || 60} minutes after they’re made.`,
        rows: AS && AS.values.history_days !== undefined ? [['Job history', `kept for ${(se && se.history_days) || def('history_days')} days, never file names`, 'ok']] : [] },
    ];
    const cardIcon = k => k === 'good' ? html`<${Icon} d="m8.5 12 2.5 2.5 4.5-5" size=${26} sw=${2.25}><circle cx="12" cy="12" r="10" /></${Icon}>` : k === 'warn' ? html`<${Icon} d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01" size=${26} sw=${2.25} />` : html`<${Icon} d="M8 12h8" size=${26} sw=${2.25}><circle cx="12" cy="12" r="10" /></${Icon}>`;
    const warnSecs = cards.some(c => c.kind === 'warn') ? ['overview'] : [];
    // Audit log: plain sentences and filters, all in the page (the server sends the last 200).
    const af = st.audF || {}, rows0 = st.admAudit || [];
    const verb = r => r.action === 'convert' ? `converted ${r.files > 1 ? `${r.files} files` : 'a file'} to ${(r.target || '').toUpperCase()}` : r.action === 'tool' ? `used ${jobLabel(r)}`
      : r.action === 'combine' ? `combined ${r.files || 'some'} files into one PDF` : r.action === 'sign-in' ? (r.result === 'ok' ? 'signed in' : 'tried to sign in') : r.action === 'settings' ? (r.target === 'reset' ? 'reset the settings' : 'changed the settings')
      : r.action === 'report' ? `reported ${(CHECKS.find(c => c.id === r.target) || { rep: 'a check' }).rep} to IT` : r.action === 'assistant-key' ? 'made an AI assistant key' : r.action === 'branding' ? 'changed the branding' : `${jobLabel(r).toLowerCase()}`;
    const resOf = r => r.result === 'ok' ? ['Done', 'ok'] : r.status === 422 && /malware/.test(r.error || '') ? ['Blocked by virus scan', 'bad'] : r.status === 401 && r.action === 'sign-in' ? ['Wrong password', 'warn'] : ['Didn’t work', 'bad'];
    const auRows = rows0.filter(r => (!af.q || `${r.user || ''} ${verb(r)}`.toLowerCase().includes(af.q.toLowerCase())) && (!af.person || r.user === af.person) && (!af.tool || jobLabel(r) === af.tool)
      && (!af.from || r.ts.slice(0, 10) >= af.from) && (!af.to || r.ts.slice(0, 10) <= af.to)
      && (!af.res || (af.res === 'ok' ? r.result === 'ok' : af.res === 'blocked' ? resOf(r)[0].startsWith('Blocked') : r.result !== 'ok'))
      && (!af.via || (af.via === 'assistant' ? !!r.via : !r.via)));
    const setAF = o => this.setState(x => ({ audF: { ...(x.audF || {}), ...o } }));
    const seg = (label, opts, cur, go) => html`<div role="radiogroup" aria-label=${label} class="cv-seg adm-seg">${opts.map(([v, t]) => html`<button key=${t} type="button" role="radio" aria-checked=${cur === v} class=${cur === v ? 'is-on' : ''} onClick=${() => go(v)}>${t}</button>`)}</div>`;
    const days = AU ? AU.days : 30, dayList = Array.from({ length: days }, (_, i) => { const d = new Date(Date.now() - (days - 1 - i) * 864e5); return d.toISOString().slice(0, 10); });
    const tzh = -new Date().getTimezoneOffset() / 60, hourN = h => AU ? AU.hours_utc[((h - Math.round(tzh)) % 24 + 24) % 24] : 0, dayHours = Array.from({ length: 13 }, (_, i) => 7 + i), hmax = Math.max(1, ...dayHours.map(hourN));
    const busiest = AU ? [...dayHours].sort((a, b) => hourN(b) - hourN(a))[0] : null;
    const aiAdmin = se && AS && html`<div class="adm-panel adm-ai">      <section aria-labelledby="set-ai">
        <div class="ai-admin-top">
          <div><h3 id="set-ai">Let people connect an AI assistant</h3>
            <p class="muted">${se.assistants ? 'People can connect their own assistant with a personal access key.' : 'Off by default. When it’s on, people can connect their own assistant with a personal access key.'}</p></div>
          <button type="button" role="switch" class="switch ai-main" aria-checked=${!!se.assistants} onClick=${() => setSE({ assistants: !se.assistants })}>Let people connect AI assistants<span class="switch-track" aria-hidden="true"><span></span></span></button>
        </div>
        ${!se.assistants ? html`<p class="ai-off-note">Off: assistants can't use FileMill, and existing keys stop working. ${st.aiAll ? `The ${st.aiAll.length} key${st.aiAll.length === 1 ? ' is' : 's are'} kept` : 'Keys are kept'}, so turning this back on restores them.</p>`
        : html`<div class="set-group"><span class="field-label">Tools assistants may use</span>
            <span class="rd-hint">Only tools that are on above can be picked here.</span>
            <div class="ai-tools">${(AS.assistant_tools || []).map(t => { const offAll = t.id === 'convert' ? se.disabled_formats.length === AS.formats.length : se.disabled_tools.includes(t.id), on = !offAll && !se.assistant_tools_off.includes(t.id);
              return html`<label key=${t.id} class=${`ai-tool${on ? ' is-on' : ''}${offAll ? ' is-off' : ''}`}><input type="checkbox" checked=${on} disabled=${offAll} onChange=${() => flip('assistant_tools_off', t.id)} />
                <span><span>${t.label}</span>${offAll && html`<span class="muted">Off for everyone</span>`}</span></label>`; })}</div>
          </div>`}
        <div class="set-group">
          <div class="ai-head"><div><span class="field-label">Keys across the company</span>
            <span class="rd-hint">${!st.aiAll ? 'Loading…' : st.aiAll.length ? `${st.aiAll.length} key${st.aiAll.length === 1 ? '' : 's'} from ${new Set(st.aiAll.map(k => k.user)).size} ${new Set(st.aiAll.map(k => k.user)).size === 1 ? 'person' : 'people'}` : 'None'}</span></div>
            ${!st.aiAllConfirm && html`<button type="button" class="chip is-danger" disabled=${!st.aiAll || !st.aiAll.length} onClick=${() => this.setState({ aiAllConfirm: true })}>Remove all keys</button>`}</div>
          ${st.aiAllConfirm && html`<div role="alertdialog" aria-label="Remove all keys" class="ai-confirm">
            <span>Remove all ${st.aiAll.length} keys? Everyone's assistant stops working until they create a new key. This can't be undone.</span>
            <span class="ai-confirm-btns"><button type="button" class="chip" onClick=${() => this.setState({ aiAllConfirm: false })}>Keep them</button>
              <button type="button" class="chip is-danger-fill" onClick=${() => this.aiRemove('/api/admin/assistants/remove-all', true)}>Remove all keys</button></span></div>`}
          ${st.aiAll && st.aiAll.length > 0 && html`<div class="act-table ai-all" role="table" aria-label="Keys across the company">
            <div class="act-row act-head" role="row"><span role="columnheader">Person</span><span role="columnheader">Key name</span><span role="columnheader">Last used</span><span role="columnheader"><span class="sr-only">Remove</span></span></div>
            ${st.aiAll.map(k => html`<div key=${k.id} class="act-row" role="row"><strong role="cell">${k.user}</strong><span role="cell">${k.name}</span>
              <span role="cell" class=${k.last_used ? '' : 'muted'}>${k.last_used ? new Date(k.last_used).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Never used'}</span>
              <span role="cell" class="ai-rm"><button type="button" class="chip" aria-label=${`Remove ${k.user}'s key ${k.name}`} onClick=${() => this.aiRemove(`/api/admin/assistants/keys/${k.id}/remove`, true)}>Remove</button></span></div>`)}
          </div>`}
        </div>
        <p class="rd-hint">For IT: assistants connect over MCP (Model Context Protocol) at ${new URL(`${API}/mcp`, location.href).href}. Each request uses the person's own key and is limited to the tools picked here. Save settings to apply the switch and the tools.</p>
      </section>
</div>`;
    const adminSection = !AS ? html`<p class="muted" aria-live="polite">Loading…</p>` : sec === 'overview' ? html`
      <div class="adm-cards">${cards.map(c => html`<article key=${c.name} class=${`adm-card is-${c.kind}`}>
        <div class="adm-card-top">${cardIcon(c.kind)}<span><span class="adm-card-name">${c.name}</span><strong>${c.label}</strong><span>${c.reason}</span></span></div>
        ${c.rows && c.rows.length > 0 && html`<ul class="adm-card-rows">${c.rows.map(([t, sub, k]) => html`<li key=${t}><span class=${`adm-dot is-${k}`} aria-hidden="true"></span><span><b>${t}</b> <span class="muted">${sub}</span></span></li>`)}</ul>`}
      </article>`)}</div>
      ${AU && html`<section class="adm-panel adm-month" aria-labelledby="month-h">
        <div class="adm-month-l"><h3 id="month-h">Last 30 days</h3>
          <div class="adm-big"><span><strong class="tnum">${AU.jobs.toLocaleString()}</strong><span class="muted">jobs</span></span><span><strong class="tnum">${AU.people}</strong><span class="muted">${AU.people === 1 ? 'person' : 'people'}</span></span></div>
          <div class="adm-save-box"><span class="adm-save-l">Licences saved</span>${est && est.parts.length ? html`<strong>About ${money(est.total * 12, est.cur)} a year</strong><span class="muted">${money(est.total, est.cur)} a month</span>` : html`<strong>Set seat prices to see it in money</strong>`}
            <button type="button" class="link-btn" onClick=${() => this.loadAdmin('usage')}>How it’s worked out</button></div></div>
        <div><h3>Most used tools</h3>${toolRows.length ? bars(toolRows.slice(0, 5), 'Most used tools') : html`<p class="muted">No jobs yet.</p>`}</div>
      </section>`}
      ${AS.version && html`<p class="adm-version" id="find-version"><b>FileMill ${AS.version.number}</b>${AS.version.since && html`<span>This copy dates from ${new Date(`${AS.version.since}T12:00:00`).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' })}</span>`}
        <a href="https://github.com/wildfire770/filemill/blob/main/CHANGELOG.md" target="_blank" rel="noopener">Release notes</a><span class="muted">FileMill doesn’t go online, so it can’t check for newer versions.</span></p>`}`
    : sec === 'tools' ? html`
      ${[...ED_GROUPS, ['Check', '', ['scam', 'email', 'link', 'qr', 'open', 'inspect', 'pwcheck']], ['Create', '', ['password', 'secret', 'poll', 'qrcode', 'ooo', 'invite', 'chart', 'timeline', 'background', 'notice', 'sheet', 'cert', 'cards', 'labels', 'card', 'receipts', 'fixtext']]].map(([g, , ids]) => html`<section key=${g} class="adm-panel adm-list" aria-label=${g}><h3>${g}</h3>
        ${ids.map(id => { const t = id === 'combine' ? { id, label: 'Images → one PDF' } : id === 'password' ? { id, label: 'Create a password', sub: 'Made in people’s browsers' } : id === 'scam' ? { id, label: 'Is this message a scam?', sub: 'Checked in people’s browsers' } : id === 'open' ? { id, label: 'Why won’t this file open?', sub: 'Finds out what’s wrong, and fixes what it can' } : id === 'inspect' ? { id, label: 'Check a document before sending', sub: 'Comments, hidden sheets, personal details; a clean copy' } : id === 'email' ? { id, label: 'Is this email real?', sub: 'Reads the sender checks; no outbound calls' } : id === 'link' ? { id, label: 'Check a link or file', sub: 'Look-alike links, disguised programs, macros; virus scan' } : id === 'pwcheck' ? { id, label: 'Is this password safe to use?', sub: 'Checked in people’s browsers; nothing sent' } : id === 'secret' ? { id, label: 'Share a secret link', sub: 'Encrypted in the browser; FileMill can’t read it' } : id === 'poll' ? { id, label: 'Polls and forms', sub: 'Answers kept until the poll is deleted' } : id === 'qr' ? { id, label: 'Check a QR code', sub: 'Read in the browser; what scanning it would do' } : id === 'qrcode' ? { id, label: 'Create a QR code', sub: 'Links, Wi-Fi, contacts; made in the browser' } : CR_TOOLS.some(t => t.id === id) ? { id, label: CR_TOOLS.find(t => t.id === id).t, sub: 'Made in the browser' } : TL.find(x => x.id === id); if (!t) return null;
          const unset = t.engine && !st.engines[t.engine], on = !se.disabled_tools.includes(id), u = usesOf(id);
          return html`<div key=${id} class=${`adm-tool${unset ? ' is-unset' : ''}`}>
            <span class="adm-row-text"><span><strong>${t.label}</strong>${unset && html`<span class="adm-tag">Not set up on this server</span>`}</span><span class="muted">${ED_JOB[id] || t.sub}</span></span>
            <span class="adm-uses tnum muted">${u == null ? '' : `${u.toLocaleString()} use${u === 1 ? '' : 's'}`}</span>
            ${sw(on && !unset, t.label, () => flip('disabled_tools', id), unset)}</div>`; })}
      </section>`)}
      <section class="adm-panel" aria-labelledby="fmt-h"><h3 id="fmt-h">Convert to</h3>
        <div class="chips" role="group" aria-label="Formats">${AS.formats.map(id => html`<button key=${id} type="button" class="chip" aria-pressed=${!se.disabled_formats.includes(id)} onClick=${() => flip('disabled_formats', id)}>${id.toUpperCase()}</button>`)}</div>
        <span class="muted adm-small">Switched-off formats disappear from Convert, and the server refuses them.</span></section>
      <section class="adm-panel adm-two" aria-labelledby="adv-h">
        <div class="adm-col"><h3 id="adv-h">Advanced editor link</h3><span class="muted adm-small">Optional. For jobs FileMill doesn’t do. Leave empty to hide it.</span>
          <label class="ctl"><span class="field-label">Name</span><input class="text-in" type="text" maxlength="40" placeholder="Advanced editor" value=${se.editor_label ?? ''} onInput=${e => setSE({ editor_label: e.target.value })} /></label>
          <label class="ctl"><span class="field-label">Web address</span><input class="text-in" type="url" placeholder="https://pdf.example.com/" value=${se.editor_url ?? ''} onInput=${e => setSE({ editor_url: e.target.value })} /></label></div>
        <div class="adm-col"><span class="field-label">Staff will see</span><div class="adm-preview">${se.editor_url ? html`A card in Edit: <b>${se.editor_label || 'Advanced editor'}</b>, opening ${(() => { try { return new URL(se.editor_url).host; } catch (e) { return se.editor_url; } })()} in a new tab.` : 'Nothing: the link is hidden.'}</div></div>
      </section>`
    : sec === 'files' ? html`<section class="adm-panel adm-list" aria-label="Files & privacy">
        ${numRow('max_mb', 'Largest file', 'MB', 1, 500, n => `Files bigger than ${n} MB can’t be added.${AS.scanning ? ' The virus scanner must allow this size too.' : ''}`)}
        ${swRow('no_retention', 'Keep nothing', 'Uploads and results are deleted the moment each result goes back. Good for health, legal and finance teams.', 'Results stay for the time below, so people can download them again.', () => setSE(se.no_retention ? { no_retention: false } : { no_retention: true, recent_in_browser: false }))}
        ${!se.no_retention && numRow('ttl_min', 'Keep results for', 'minutes', 5, 1440, n => `Results are deleted ${n} minutes after they’re made.`)}
        ${swRow('recent_in_browser', 'Recent results in this browser', 'Each person sees their own recent results for an hour. They stay in that browser only and go on sign-out.', 'Nothing is remembered in the browser.')}
        ${AS.history && numRow('history_days', 'Keep job history for', 'days', 1, 3650, n => `The list of who did what (never the files or their names) is kept for ${n} days.`)}
      </section>`
    : sec === 'people' ? html`<section class="adm-panel adm-list" aria-label="People & limits">
        ${AS.auth !== 'off' && numRow('session_hours', 'Stay signed in for', 'hours', 1, 720, n => `People sign in again after ${n} hours.`)}
        ${numRow('user_jobs_at_once', 'Jobs at the same time', 'per person', 1, 10, n => `Nobody can run more than ${n} job${n === 1 ? '' : 's'} at the same time.`)}
        ${numRow('user_jobs_per_min', 'New jobs a minute', 'per person', 10, 1000, n => `Each person can start up to ${n} jobs a minute. Enough for normal work, not for a script.`)}
        <div class="adm-row"><div class="adm-row-text"><label for="f-domains">Your company’s email domains</label><span>${(se.company_domains || []).length ? '“Is this email real?” warns when a colleague’s name comes from any other address.' : 'Optional. Lets “Is this email real?” spot a colleague’s name on a personal address.'}</span></div>
          <input id="f-domains" class="text-in adm-notice" type="text" placeholder="e.g. northfield.co.uk, nf-housing.org" value=${Array.isArray(se.company_domains) ? se.company_domains.join(', ') : se.company_domains || ''} onInput=${e => setSE({ company_domains: e.target.value })} /></div>
        <div class="adm-row"><div class="adm-row-text"><label for="f-offices">Your offices</label><span>One per line, as City=Time zone (London=Europe/London). “Make a calendar invite” shows the time in each.</span></div>
          <textarea id="f-offices" class="text-in adm-notice" rows="3" placeholder=${'London=Europe/London\nNew York=America/New_York'} value=${Array.isArray(se.offices) ? se.offices.join('\n') : se.offices || ''} onInput=${e => setSE({ offices: e.target.value })}></textarea></div>
        <div class="adm-row"><div class="adm-row-text"><label for="f-holidays">Company holidays</label><span>Dates like 2026-12-25, separated by commas. “Write an out-of-office” skips them when it works out the day someone is back.</span></div>
          <input id="f-holidays" class="text-in adm-notice" type="text" placeholder="2026-12-25, 2026-12-26, 2027-01-01" value=${Array.isArray(se.holidays) ? se.holidays.join(', ') : se.holidays || ''} onInput=${e => setSE({ holidays: e.target.value })} /></div>
        <div class="adm-row"><div class="adm-row-text"><label for="f-notice">Notice for everyone</label><span>${se.notice ? 'Shows at the top of every page until you clear it. People can hide it for themselves.' : 'No notice. Use it for things like an upgrade tonight.'}</span></div>
          <input id="f-notice" class="text-in adm-notice" type="text" maxlength="200" placeholder="e.g. FileMill is being upgraded tonight, 18:00 to 18:30." value=${se.notice ?? ''} onInput=${e => setSE({ notice: e.target.value })} /></div>
        <div class="adm-row"><div class="adm-row-text"><span class="adm-label" id="f-update-l">Planned update</span><span>${se.update_from ? `If FileMill can’t be reached in this window, staff see “FileMill is being updated, back by ${new Date(se.update_until || se.update_from).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}” instead of an error, and carry on by themselves when it’s back.` : 'Optional. When you update FileMill, set the window so staff see a calm “being updated” card instead of an error.'}</span></div>
          <div class="adm-row-ctl adm-update" role="group" aria-labelledby="f-update-l">
            <label><span class="muted">From</span><input id="f-update" class="text-in" type="datetime-local" value=${LOCALDT(se.update_from)} onInput=${e => setSE({ update_from: e.target.value ? new Date(e.target.value).toISOString() : null, update_until: se.update_until || (e.target.value ? new Date(new Date(e.target.value).getTime() + 30 * 60000).toISOString() : null) })} /></label>
            <label><span class="muted">Until</span><input class="text-in" type="datetime-local" value=${LOCALDT(se.update_until)} onInput=${e => setSE({ update_until: e.target.value ? new Date(e.target.value).toISOString() : null })} /></label>
            ${se.update_from && html`<button type="button" class="link-btn" onClick=${() => setSE({ update_from: null, update_until: null })}>Clear</button>`}</div></div>
      </section>`
    : sec === 'polls' ? html`<section class="adm-panel adm-list" aria-label="Polls and secret links">
        ${numRow('polls_open_max', 'Open polls per person', 'polls', 1, 500, n => `Someone with ${n} open poll${n === 1 ? '' : 's'} closes or deletes one before making another.`)}
        ${numRow('polls_keep_max', 'Keep polls for at most', 'days', 1, 365, n => `A poll and its answers are deleted at most ${n} days after it closes, whatever its maker chose.`)}
        ${AS.auth !== 'off' && swRow('polls_guests', 'Guests can answer polls', 'A poll’s maker can let people answer without signing in, for visitors in a meeting room. They still need to reach FileMill.', 'Everyone signs in to answer.')}
        ${numRow('secret_days_max', 'Secret links last at most', 'days', 1, 90, n => `A secret link is deleted after ${n} day${n === 1 ? '' : 's'} at the latest, or sooner once it’s been opened.`)}
      </section>
      ${(() => { const d = st.admPolls; if (!d) return html`<p class="muted">Loading…</p>`;
        return html`<section class="adm-panel" aria-labelledby="ap-h"><div class="adm-h"><h3 id="ap-h">Every poll</h3><span class="muted">${d.polls.length} poll${d.polls.length === 1 ? '' : 's'} · ${d.secrets.live} secret link${d.secrets.live === 1 ? '' : 's'} waiting to be opened</span></div>
          ${!d.polls.length ? html`<p class="muted">No polls yet.</p>` : html`<div class="adm-polls" role="table" aria-label="Every poll">
            <div class="adm-polls-row is-head" role="row"><span role="columnheader">Poll</span><span role="columnheader">Made by</span><span role="columnheader">Answers</span><span role="columnheader">Deleted after</span><span role="columnheader"></span></div>
            ${d.polls.map(p => html`<div key=${p.id} class="adm-polls-row" role="row">
              <span role="cell"><strong>${p.title}</strong><span class="muted"> · ${p.closed ? 'closed' : 'open'}${p.names === 'anonymous' ? ' · anonymous' : ''}${p.guests ? ' · guests' : ''}</span></span>
              <span role="cell">${p.owner || '–'}</span><span role="cell">${p.count}</span><span role="cell">${new Date(p.delete_after).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
              <span role="cell">${st.admPollDel === p.id ? html`<span class="adm-polls-del"><button type="button" class="chip is-danger-fill" onClick=${() => this.adminPollDelete(p.id)}>Delete</button><button type="button" class="chip" onClick=${() => this.setState({ admPollDel: null })}>Keep</button></span>`
                : html`<button type="button" class="link-btn is-danger" aria-label=${`Delete the poll ${p.title}`} onClick=${() => this.setState({ admPollDel: p.id })}>Delete</button>`}</span></div>`)}</div>`}
          <p class="muted adm-small">Admins see each poll’s title, maker and count, never the answers. Secret links can’t be read by anyone but the person they were sent to.</p></section>`; })()}`
    : sec === 'pw' ? pwAdmin
    : sec === 'ai' ? aiAdmin
    : sec === 'brand' ? (brandForm || html`<p class="muted">Loading…</p>`)
    : sec === 'usage' ? html`
      ${seg('Period', [[7, 'Last 7 days'], [30, 'Last 30 days']], st.adDays, d => this.loadAdmin('usage', { adDays: d }))}
      ${!AU ? html`<p class="muted">Loading…</p>` : html`
        <section class="adm-panel" aria-labelledby="ot-h"><div class="adm-h"><h3 id="ot-h">Jobs over time</h3><span class="muted">${AU.jobs.toLocaleString()} jobs, ${AU.failed} didn’t work</span></div>
          <div class="adm-time" role="img" aria-label=${`Jobs a day over the last ${days} days`}>${dayList.map(d => { const n = (AU.per_day.find(x => x.day === d) || {}).n || 0, m = Math.max(1, ...AU.per_day.map(x => x.n));
            return html`<span key=${d} class="adm-col-bar" title=${`${d}: ${n}`}><span style=${`height:${n / m * 100}%`}></span></span>`; })}</div></section>
        <div class="adm-grid2">
          <section class="adm-panel" aria-labelledby="bt-h"><h3 id="bt-h">By tool</h3>${toolRows.length ? bars(toolRows.slice(0, 10), 'By tool') : html`<p class="muted">No jobs yet.</p>`}</section>
          <section class="adm-panel" aria-labelledby="bp-h"><h3 id="bp-h">By person</h3>${AU.people_top.length ? bars(AU.people_top.map(r => ({ t: r.user, n: r.n })), 'By person') : html`<p class="muted">No jobs yet.</p>`}</section>
          <section class="adm-panel" aria-labelledby="bh-h"><div class="adm-h"><h3 id="bh-h">Busiest hours</h3><span class="muted">7am to 7pm, your time</span></div>
            <div class="adm-hours" role="img" aria-label=${busiest != null && hourN(busiest) ? `Busiest between ${busiest} and ${busiest + 1} o’clock` : 'No jobs yet'}>${dayHours.map(h => html`<span key=${h}><span style=${`opacity:${.12 + .88 * hourN(h) / hmax}`}></span><span class="muted">${h > 12 ? h - 12 : h}${h >= 12 ? 'pm' : 'am'}</span></span>`)}</div></section>
        </div>
        <section class="adm-panel adm-two" aria-labelledby="ls-h" id="find-licence">
          <div class="adm-col"><h3 id="ls-h">Licences saved</h3>
            <label class="adm-inline"><span>PDF editor, per person a month</span><input class="text-in" type="number" min="0" step="0.01" placeholder="e.g. 20" value=${se.seat_pdf ?? ''} onInput=${e => setSE({ seat_pdf: e.target.value })} /></label>
            <label class="adm-inline"><span>Picture editor, per person a month</span><input class="text-in" type="number" min="0" step="0.01" placeholder="e.g. 23" value=${se.seat_picture ?? ''} onInput=${e => setSE({ seat_picture: e.target.value })} /></label>
            <label class="adm-inline"><span>Currency</span><input class="text-in" type="text" maxlength="4" placeholder="$" value=${se.currency ?? '$'} onInput=${e => setSE({ currency: e.target.value })} /></label></div>
          <div class="adm-save-box big">${replaces(AU)}</div>
        </section>`}`
    : sec === 'audit' ? html`
      ${st.admReports && st.admReports.length > 0 && html`<section class="adm-panel" aria-labelledby="rep-it-h"><div class="adm-h"><h3 id="rep-it-h">Reports to IT</h3><span class="muted">What people saw when they pressed Report to IT, newest first. Never the message or file itself.</span></div>
        <ul class="adm-reports">${st.admReports.slice(0, 20).map((r, i) => html`<li key=${i}><span class=${`adm-res is-${/^No|^Safe/.test(r.label) ? 'ok' : /Be careful|Paste/.test(r.label) ? 'warn' : 'bad'}`}>${r.label}</span>
          <span><b>${r.user}</b> · ${(CHECKS.find(c => c.id === r.check_id) || {}).t || r.check_id} · <span class="muted">${when(r.ts)}</span><br />${r.reason}${r.evidence.length ? html`<span class="muted"> (${r.evidence.join('; ')})</span>` : ''}</span></li>`)}</ul></section>`}
      <section class="adm-panel adm-filters" aria-label="Filters">
        <div class="adm-filter-row">
          <label class="ctl adm-grow"><span class="field-label">Search</span><input class="text-in" type="search" placeholder="Person or tool" value=${af.q || ''} onInput=${e => setAF({ q: e.target.value })} /></label>
          <label class="ctl"><span class="field-label">Person</span><select class="text-in" value=${af.person || ''} onChange=${e => setAF({ person: e.target.value })}><option value="">Everyone</option>${[...new Set(rows0.map(r => r.user).filter(Boolean))].sort().map(u => html`<option key=${u} value=${u}>${u}</option>`)}</select></label>
          <label class="ctl"><span class="field-label">Tool</span><select class="text-in" value=${af.tool || ''} onChange=${e => setAF({ tool: e.target.value })}><option value="">All tools</option>${[...new Set(rows0.map(jobLabel))].sort().map(t => html`<option key=${t} value=${t}>${t}</option>`)}</select></label>
          <label class="ctl"><span class="field-label">From</span><input class="text-in" type="date" value=${af.from || ''} onInput=${e => setAF({ from: e.target.value })} /></label>
          <label class="ctl"><span class="field-label">To</span><input class="text-in" type="date" value=${af.to || ''} onInput=${e => setAF({ to: e.target.value })} /></label>
        </div>
        <div class="adm-filter-row">
          ${seg('Result', [['', 'All'], ['ok', 'Done'], ['bad', 'Didn’t work'], ['blocked', 'Blocked']], af.res || '', v => setAF({ res: v }))}
          ${seg('Via', [['', 'All'], ['web', 'Web'], ['assistant', 'Assistant']], af.via || '', v => setAF({ via: v }))}
          ${Object.values(af).some(Boolean) && html`<button type="button" class="link-btn" onClick=${() => this.setState({ audF: {} })}>Clear filters</button>`}
          <a class="btn-sec small adm-export" href=${`${API}/api/admin/audit.csv?problems=${af.res === 'bad'}`} download="filemill-audit.csv">Export CSV</a>
        </div>
      </section>
      <section class="adm-panel" aria-label="Audit log">
        <p class="muted adm-small" aria-live="polite">${st.admAudit ? `Showing ${auRows.length} of ${rows0.length}${rows0.length >= 200 ? ' (the latest 200)' : ''}` : 'Loading…'}</p>
        ${st.admAudit && html`<table class="adm-table"><thead><tr><th scope="col">When</th><th scope="col">What happened</th><th scope="col">Result</th><th scope="col">Via</th></tr></thead>
          <tbody>${auRows.map((r, i) => { const [res, k] = resOf(r); return html`<tr key=${i}><td class="muted tnum">${when(r.ts)}</td><td><b>${r.user || 'Someone'}</b> ${verb(r)}</td><td><span class=${`adm-res is-${k}`}>${res}</span></td><td class="muted">${r.via ? `Assistant (${r.via})` : 'Web'}</td></tr>`; })}</tbody></table>`}
        ${st.admAudit && !auRows.length && html`<p class="muted">Nothing matches these filters.</p>`}
      </section>` : null;
    const changed = AS && AS.changed && ADM_SETTINGS.includes(sec) ? `Changed by ${AS.changed.user}, ${ago(AS.changed.ts)}` : '';
    const adminPage = st.view === 'admin' && isAdmin && html`<div class="area-page adm-page">
  <div class="area-head"><div class="wrap area-head-in adm-head">
    <div class="adm-title">${brand.logo ? html`<img class="adm-logo" src=${`${API}/api/brand/logo?v=${brand.rev || 0}`} alt="" />` : html`<span class="brand-sq big" aria-hidden="true">${(brand.name || 'FileMill').trim()[0].toUpperCase()}</span>`}
      <div><h1>Admin</h1><p>${brand.name ? `${brand.name} · ` : ''}Only admins can see this page.</p></div></div>
    <button type="button" class="area-link" onClick=${() => this.setState({ view: null })}>Back to FileMill</button>
  </div></div>
  <div class="wrap adm-grid">
    <nav aria-label="Admin sections" class="adm-nav">${secs.map(([id, t], i) => html`<button key=${id} type="button" aria-current=${sec === id ? 'page' : undefined} onClick=${() => this.loadAdmin(id)}>
      <span class="adm-nav-n tnum">${i + 1}</span><span>${t}</span>${warnSecs.includes(id) && html`<span class="adm-nav-dot" aria-label="Needs attention"></span>`}</button>`)}</nav>
    <main class="adm-main" aria-labelledby="adm-h">
      <div class="adm-sec-head"><h2 id="adm-h" tabindex="-1">${secInfo[1]}</h2><span class="muted">${secInfo[2]}</span>${changed && html`<span class="muted adm-meta">${changed}</span>`}</div>
      ${st.adErr ? html`<div role="alert" class="warn">${st.adErr}</div>` : adminSection}
      ${st.stMsg && ADM_SETTINGS.includes(sec) && html`<p class="saved-note" role="status">${st.stMsg}</p>`}
      ${AS && AS.customised && ADM_SETTINGS.includes(sec) && html`<button type="button" class="link-btn adm-reset" disabled=${st.stBusy} onClick=${() => this.saveSettings(true)}>Reset all settings to the defaults IT set</button>`}
    </main>
  </div>
  ${dirtyN > 0 && ADM_SETTINGS.includes(sec) && html`<div class="adm-savebar" role="region" aria-label="Unsaved changes">
    <span><b>${dirtyN} change${dirtyN === 1 ? '' : 's'} not saved.</b> <span class="muted">They apply for everyone once saved.</span></span>
    <button type="button" class="link-btn" onClick=${() => this.setState({ stEdit: { ...AS.values }, stMsg: '' })}>Undo</button>
    <button type="button" class="btn-go" disabled=${st.stBusy} onClick=${() => this.saveSettings()}>Save changes</button>
  </div>`}
</div>`;
    if (this.stepWas !== st.step) { this.stepDir = st.step < (this.stepWas || 1) ? 'back' : 'fwd'; this.stepWas = st.step; }
    return html`
<a class="skip" href="#main">Skip to the content</a>
<header class="hdr">
  <div class="wrap hdr-row">
    <a href="./" class="home" aria-label=${brand.name ? `FileMill for ${brand.name}, home` : 'FileMill home'} onClick=${() => this.goArea('convert')}>
      ${brand.name
        ? html`${brand.logo ? html`<img class="brand-logo" src=${`${API}/api/brand/logo?v=${brand.rev || 0}`} alt="" />` : html`<span class="brand-sq" aria-hidden="true">${brand.name.trim()[0].toUpperCase()}</span>`}
          <span class="brand-text"><strong>${brand.name}</strong><span>${brand.strip || 'Files, with FileMill'}</span></span>`
        : html`${brand.logo && html`<img class="brand-logo" src=${`${API}/api/brand/logo?v=${brand.rev || 0}`} alt="" />`}<${Wordmark} size=${30} />`}</a>
    <nav aria-label="Main" class="nav">
      ${AREAS.map(([id, label], i) => html`<a key=${id} href=${id === 'convert' ? './' : `#${id}`} aria-current=${st.active === id && !st.view ? 'page' : undefined} aria-keyshortcuts=${`Alt+${i + 1}`}
        onClick=${e => { e.preventDefault(); this.goArea(id); }}>${label}${id === 'edit' && needsServer && st.mode !== 'checking' && html`<span class="nav-dot" title="Some tools need the server" aria-label="Some tools need the server"></span>`}</a>`)}
    </nav>
    <span class="nav-end">
      <button type="button" class="search-btn" onClick=${() => this.openSearch()} aria-keyshortcuts=${isMac ? 'Meta+K' : 'Control+K'} aria-label="Search tools and formats">
        <${Icon} d=${P.search} size=${16} sw=${2.25} /><span>Search</span><kbd>${isMac ? '⌘K' : 'Ctrl K'}</kbd></button>
      <button type="button" class="icon-btn" onClick=${toggleTheme} aria-pressed=${isDark} aria-label="Dark theme" aria-keyshortcuts="Alt+T">
        ${isDark ? html`<${Icon} d=${P.sun}><circle cx="12" cy="12" r="4" /></${Icon}>` : html`<${Icon} d=${P.moon} />`}
      </button>
      ${needSignIn && html`<a class="signin-link" href="#signin" onClick=${e => { e.preventDefault(); const u = document.querySelector('#signin input'); if (u) u.focus(); }}>Sign in</a>`}
      ${st.user && html`<span class="who-wrap">
        <button type="button" class="who" aria-expanded=${st.menu} aria-controls="who-menu" aria-haspopup="true" ref=${el => (this.whoBtn = el)} onClick=${() => this.setState({ menu: !st.menu })}>
          <span class="avatar" aria-hidden="true">${initials}</span><span class="who-text">${st.user.display.split(/\s+/)[0]}</span>${isAdmin && html`<span class="admin-badge">Admin</span>`}<${Icon} d=${P.down} size=${14} sw=${2.5} /></button>
        ${st.menu && html`<span class="who-menu" id="who-menu" onKeyDown=${e => { if (e.key === 'Escape') { this.setState({ menu: false }); this.whoBtn && this.whoBtn.focus(); } }}>
          <span class="who-head"><strong>${st.user.display}</strong><span>${st.user.via === 'trial' ? 'Trial sign-in' : `${st.user.name} · signed in with company login`}</span></span>
          ${st.hasHistory && html`<button type="button" onClick=${() => this.openActivity('mine')}>Your recent jobs</button>`}
          ${st.aiOn && html`<button type="button" onClick=${() => this.openAssistants()}>Connect an AI assistant</button>`}
          ${isAdmin && html`<button type="button" aria-current=${st.view === 'admin' ? 'page' : undefined} onClick=${() => this.openAdmin('overview')}>Admin</button>`}
          <span class="who-sep" aria-hidden="true"></span>
          <button type="button" onClick=${() => this.signOutNow()}>Sign out</button>
        </span>`}
      </span>`}
    </span>
  </div>
  ${st.mode === 'browser' && html`<div role="status" class="mode-bar">
    <div class="wrap mode-bar-in"><${Icon} d=${P.wifiOff} size=${20} sw=${2.25} />
      <span><b>Working in your browser only.</b> Files stay on this computer. Tools marked “${serverWord}” are paused.</span>
      ${st.modeReason !== 'demo' && html`<button type="button" class="mode-retry" disabled=${st.retrying} onClick=${() => this.retryServer()}>${st.retrying ? 'Trying…' : 'Try the server again'}</button>`}</div>
  </div>`}
  ${st.notice && st.noticeHidden !== st.notice && st.mode === 'server' && html`<div role="status" class="notice-bar">
    <div class="wrap notice-in"><${Icon} d=${P.clock} size=${20} sw=${2.25}><circle cx="12" cy="12" r="10" /></${Icon}>
      <span><b>${st.notice}</b> <span class="muted">From IT</span></span>
      <button type="button" class="notice-x" aria-label="Hide this notice" onClick=${() => this.hideNotice()}><${Icon} d=${P.x} size=${16} sw=${2.5} /></button></div>
  </div>`}
</header>
${st.lost && st.modeReason === 'update' && st.update && html`<div class="wrap lost-wrap"><article role="status" class="lost-card is-update">
  <div class="lost-top"><${Icon} d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5" size=${26} sw=${2.25} />
    <span><strong>FileMill is being updated</strong><span>Back by ${new Date(st.update.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. This page will carry on by itself when it’s back.</span>
      <span class="muted">${st.update.by ? `From ${st.update.by}, IT · ` : ''}started ${new Date(st.update.from).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span></span></div>
  <p class="lost-still">Browser tools still work: convert pictures, crop, resize, make a password, check a message. Tools that need the server say “Back after the update”.</p>
  <span class="muted lost-when">${st.retrying ? 'Checking…' : `Checking again in ${st.lostIn} second${st.lostIn === 1 ? '' : 's'}.`}</span>
</article></div>`}
${st.lost && st.modeReason !== 'update' && html`<div class="wrap lost-wrap"><article role="alert" class="lost-card">
  <div class="lost-top"><${Icon} d=${P.wifiOff} size=${26} sw=${2.25} />
    <span><strong>Can’t reach FileMill</strong><span>Your files are safe on this computer. Tools that work in your browser still work.</span></span></div>
  <span class="muted lost-when">${st.retrying ? 'Trying again…' : `Trying again by itself in ${st.lostIn} second${st.lostIn === 1 ? '' : 's'}.`}</span>
  <div class="lost-btns"><button type="button" class="btn-go" disabled=${st.retrying} onClick=${() => this.retryServer()}>Try again now</button>
    <button type="button" class="btn-sec" onClick=${() => this.stayInBrowser()}>Keep working in browser mode</button></div>
</article></div>`}

<main id="main" tabindex="-1" class=${wsView ? 'is-ws' : ''} data-files=${st.files.length}>
${activity || assistantsPage || adminPage || wsView}
${keyDialog}
${!activity && !assistantsPage && !adminPage && !wsView && st.active === 'convert' && convertPage}
${!activity && !assistantsPage && !adminPage && !wsView && st.active === 'edit' && editPage}
${!activity && !assistantsPage && !adminPage && !wsView && st.active === 'create' && createPage}
${!activity && !assistantsPage && !adminPage && !wsView && st.active === 'check' && checkPage}
</main>

<footer class="wrap foot">
  <span>${brand.name ? `FileMill · file tools for ${brand.name}` : 'FileMill · internal file tools'}</span>
  <span class="foot-end"><a href="about/">About FileMill</a><span>${modeText}</span></span>
</footer>

<input ref=${el => (this.input = el)} type="file" multiple hidden onChange=${e => { this.addFiles([...e.target.files]); e.target.value = ''; }} />
${searchBox}
${matrixDlg}
${st.help === 'samples' && html`<div class="search-backdrop" onPointerDown=${e => { if (e.target === e.currentTarget) this.setState({ help: null }); }}>
  <div class="keys-dlg" role="dialog" aria-modal="true" aria-labelledby="smp-h" tabindex="-1" ref=${el => { if (el && !el.contains(document.activeElement)) el.focus(); }}
    onKeyDown=${e => { if (e.key === 'Escape') { e.stopPropagation(); this.setState({ help: null }); } }}>
    <div class="keys-top"><h2 id="smp-h">Try a sample</h2><button type="button" class="keys-x" aria-label="Close" onClick=${() => this.setState({ help: null })}><kbd>Esc</kbd></button></div>
    <p class="muted smp-lead">Made-up files, safe to play with. Nothing is shared.</p>
    ${sampleList.map(x => html`<button key=${x.id} type="button" class="smp" onClick=${() => this.trySample(x)}>
      <span class="smp-ext" aria-hidden="true">${x.ext}</span>
      <span class="smp-text"><strong>${x.t}</strong><span class="muted">${x.meta}</span><span class="smp-try">${x.go.label}</span></span></button>`)}
  </div>
</div>`}
${st.help === 'keys' && html`<div class="search-backdrop" onPointerDown=${e => { if (e.target === e.currentTarget) this.setState({ help: null }); }}>
  <div class="keys-dlg" role="dialog" aria-modal="true" aria-labelledby="keys-h" tabindex="-1" ref=${el => { if (el && !el.contains(document.activeElement)) el.focus(); }}
    onKeyDown=${e => { if (e.key === 'Escape') { e.stopPropagation(); this.setState({ help: null }); } }}>
    <div class="keys-top"><h2 id="keys-h">Keyboard shortcuts</h2><button type="button" class="keys-x" aria-label="Close" onClick=${() => this.setState({ help: null })}><kbd>Esc</kbd></button></div>
    <dl class="keys-list">${SHORTCUTS(isMac).map(([t, k]) => html`<div key=${t}><dt>${t}</dt><dd><kbd>${k}</kbd></dd></div>`)}</dl>
  </div>
</div>`}
<div class="sr-only" role="status" aria-live="polite">${st.srNote}</div>
${st.note && html`<div class=${`note-pop${st.noteVis ? ' is-on' : ''}`} aria-hidden="true" onMouseEnter=${() => this.pauseNote()} onMouseLeave=${() => this.resumeNote()}>
  <${Icon} d=${P.check} size=${18} sw=${2.5} /><span>${st.note.text}</span>
  ${st.note.undo ? html`<span class="note-sep"></span><button type="button" tabindex="-1" onClick=${() => this.undoNote()}>Undo</button>` : html`<span class="note-pad"></span>`}
</div>`}
${st.drag && !(st.active === 'convert' && !st.files.length && !st.view && !needSignIn) && html`<div class="overlay" aria-hidden="true">
  <span class="overlay-edge"></span>
  <span class="fan"><span class="f1"></span><span class="f3"></span><span class="f2"><${Icon} d=${P.upload} size=${30} /></span></span>
  <span class="overlay-title">${st.dragN > 1 ? `Drop to add ${st.dragN} files` : 'Drop to add file'}</span>
  <span class="overlay-sub">Drop anywhere on this page</span>
</div>`}`;
  }
}

render(html`<${App} />`, document.getElementById('app'));

// QR codes, made and read in the browser (IK-131 Create a QR code, IK-133 Check a QR code). Nothing is sent anywhere.
// Making: qrcode-generator (MIT). Reading: jsQR (Apache-2.0). Both vendored in web/vendor (THIRD_PARTY_NOTICES.md).
import qrcode from './vendor/qrcode-generator.js';
import jsQR from './vendor/jsqr.js';
import { linkCheck, scamCheck } from './filemill-check.js';

qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];   // names and passwords with accents or emoji

// ---- Making ----------------------------------------------------------------------------------------------------------
// Wi-Fi and contact cards use the formats every phone camera understands.
const wifiEsc = s => String(s).replace(/([\\;,:"])/g, '\\$1');
const vcEsc = s => String(s).replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');

export function payload(kind, f) {
  if (kind === 'link') { const u = (f.url || '').trim(); return !u ? '' : /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : `https://${u}`; }
  if (kind === 'wifi') return !(f.ssid || '').trim() ? '' : `WIFI:T:${f.sec === 'none' ? 'nopass' : f.sec || 'WPA'};S:${wifiEsc(f.ssid.trim())};${f.sec === 'none' ? '' : `P:${wifiEsc(f.pass || '')};`}${f.hidden ? 'H:true;' : ''};`;
  if (kind === 'contact') {
    if (!(f.name || '').trim()) return '';
    const name = f.name.trim(), parts = name.split(/\s+/), last = parts.length > 1 ? parts.pop() : '', first = parts.join(' ');
    return ['BEGIN:VCARD', 'VERSION:3.0', `N:${vcEsc(last)};${vcEsc(first)};;;`, `FN:${vcEsc(name)}`, f.org && `ORG:${vcEsc(f.org)}`, f.title && `TITLE:${vcEsc(f.title)}`,
      f.phone && `TEL;TYPE=WORK,VOICE:${vcEsc(f.phone)}`, f.email && `EMAIL:${vcEsc(f.email)}`, f.web && `URL:${vcEsc(f.web)}`, 'END:VCARD'].filter(Boolean).join('\r\n');
  }
  return f.text || '';
}

// The code as a grid, or null when the text is too long for any QR code. Level M survives a little damage.
export function make(text, level = 'M') {
  if (!text) return null;
  try { const q = qrcode(0, level); q.addData(text); q.make(); const n = q.getModuleCount(); return { n, dark: (r, c) => q.isDark(r, c) }; }
  catch (e) { return null; }
}

// SVG with the 4-module quiet zone scanners need; one path, so it stays small and sharp at any size.
export function svg(q, fg = '#000000', bg = '#ffffff') {
  const m = q.n + 8; let d = '';
  for (let r = 0; r < q.n; r++) for (let c = 0; c < q.n; c++) if (q.dark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${m} ${m}" shape-rendering="crispEdges"><rect width="${m}" height="${m}" fill="${bg}"/><path d="${d}" fill="${fg}"/></svg>`;
}

export function png(q, size = 1200) {
  const m = q.n + 8, s = Math.max(1, Math.floor(size / m)), c = document.createElement('canvas');
  c.width = c.height = m * s;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000';
  for (let r = 0; r < q.n; r++) for (let k = 0; k < q.n; k++) if (q.dark(r, k)) x.fillRect((k + 4) * s, (r + 4) * s, s, s);
  return new Promise(res => c.toBlob(res, 'image/png'));
}

// ---- Reading ---------------------------------------------------------------------------------------------------------
export function decode(data, w, h) { const r = jsQR(data, w, h, { inversionAttempts: 'attemptBoth' }); return r ? r.data : null; }

// Read a QR code from a photo or screenshot: full size first (screenshots), then smaller (big photos read better).
export async function readFile(file) {
  const bmp = await createImageBitmap(file);
  try {
    let last = 0;
    for (const max of [2000, 1000, 600]) {
      const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
      if (w === last) continue;
      last = w;
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0, w, h);
      const t = decode(x.getImageData(0, 0, w, h).data, w, h);
      if (t !== null) return t;
    }
    return null;
  } finally { bmp.close && bmp.close(); }
}

// ---- What a scanned code would do ------------------------------------------------------------------------------------
// The answer for "Check a QR code": what the phone would do, then the link check for links. Never "Safe" (as for links).
const safeDecode = t => { try { return decodeURIComponent(t); } catch (e) { return t; } };
function wifiField(t, k) { const m = new RegExp(`(?:^|;)${k}:((?:\\\\.|[^;])*)`).exec(t.slice(5)); return m ? m[1].replace(/\\(.)/g, '$1') : ''; }

export function qrVerdict(text) {
  const t = (text || '').trim(), short = t.length > 80 ? `${t.slice(0, 77)}…` : t, subject = `The code says: ${short}`;
  if (/^https?:\/\//i.test(t) || /^www\./i.test(t)) {
    const v = linkCheck(t) || { tone: 'careful', label: 'Be careful', reason: 'It opens a web address FileMill couldn’t read.', ev: [], next: '' };
    return { ...v, subject, ev: ['Scanning it opens a website', ...v.ev].slice(0, 3) };
  }
  if (/^WIFI:/i.test(t)) {
    const ssid = wifiField(t, 'S'), sec = (wifiField(t, 'T') || 'nopass').toUpperCase();
    return { tone: 'none', label: 'It joins a Wi-Fi network', reason: `Scanning it connects your phone to “${ssid}”. Only join it if you expected to, like your office’s or a café’s own network.`,
      ev: [sec === 'NOPASS' ? 'The network has no password, so others nearby could see what you send' : `The network uses ${sec} security`, 'It doesn’t open a website'], next: '', subject: `Wi-Fi network: ${ssid}` };
  }
  if (/^BEGIN:VCARD/i.test(t) || /^MECARD:/i.test(t)) {
    const name = (/(?:^|\n)FN:(.*)/i.exec(t) || /N:([^;]*)/i.exec(t) || [])[1] || 'someone';
    return { tone: 'none', label: 'It adds a contact', reason: `Scanning it offers to save “${name.trim()}” to your phone’s contacts. Nothing else happens.`, ev: ['It doesn’t open a website', 'Your phone asks before saving'], next: '', subject: `Contact: ${name.trim()}` };
  }
  if (/^(smsto?|mmsto?):/i.test(t)) {
    const [, num = '', body = ''] = /^[a-z]+:([^:?]*)[:?]?(?:body=)?(.*)$/i.exec(t) || [];
    return { tone: 'careful', label: 'Be careful', reason: `Scanning it starts a text message to ${num || 'a number'}${body ? ` saying “${safeDecode(body).slice(0, 60)}”` : ''}. Scam codes use this to sign you up to paid text services.`,
      ev: ['It sends a text from your phone', 'Texts to short numbers can cost money'], next: 'Don’t send it unless you know who the number belongs to', subject };
  }
  if (/^tel:/i.test(t)) return { tone: 'none', label: 'It calls a number', reason: `Scanning it offers to call ${t.slice(4)}. Your phone asks first.`, ev: ['It doesn’t open a website'], next: '', subject };
  if (/^mailto:/i.test(t)) return { tone: 'none', label: 'It starts an email', reason: `Scanning it starts an email to ${t.slice(7).split('?')[0]}. Nothing is sent until you press Send.`, ev: ['It doesn’t open a website'], next: '', subject };
  if (/^(bitcoin|ethereum|litecoin|monero|upi|paypal|bank|payto):/i.test(t)) {
    return { tone: 'dont', label: 'Don’t pay through it', reason: 'Scanning it starts a payment. Scammers stick codes like this over real ones on parking meters and posters.', ev: ['It asks your phone to pay someone', 'You can’t see who you’d be paying'], next: 'Pay through the official app or website instead', subject };
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return { tone: 'careful', label: 'Be careful', reason: `Scanning it opens an app on your phone (${t.split(':')[0]}:), not a website. FileMill can’t tell what that app will do.`, ev: ['It opens an app, not a website'], next: 'Ask IT if you’re unsure', subject };
  const s = t.length >= 8 ? scamCheck(t) : null;
  if (s && s.tone !== 'safe') return { ...s, subject };
  return { tone: 'none', label: 'It’s just text', reason: 'Scanning it shows some text. It doesn’t open a website, join a network or start a payment.', ev: ['No link, payment or app inside'], next: '', subject };
}

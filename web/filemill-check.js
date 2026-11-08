// The Check area (mock "FileMill Check and Fix"): checks that run in the browser, so what people paste never leaves it.
// Each returns a verdict for the shared card: { tone: 'safe' | 'careful' | 'dont', label, reason, ev: [up to 3], next }.

// ---- Is this message a scam? (IK-132) --------------------------------------------------------------------------------
// Rules, not AI: the patterns behind the costliest fraud. Each rule says why in plain words.

// Brands scammers copy, and the domains that really belong to them.
const BRANDS = {
  'royal mail': ['royalmail.com', 'royalmail.co.uk'], royalmail: ['royalmail.com', 'royalmail.co.uk'], evri: ['evri.com'], dpd: ['dpd.co.uk', 'dpd.com'], dhl: ['dhl.com', 'dhl.co.uk'],
  ups: ['ups.com'], fedex: ['fedex.com'], usps: ['usps.com'], amazon: ['amazon.com', 'amazon.co.uk'], paypal: ['paypal.com'], apple: ['apple.com', 'icloud.com'],
  microsoft: ['microsoft.com', 'office.com', 'live.com', 'microsoftonline.com', 'sharepoint.com'], office365: ['office.com', 'microsoft.com'], outlook: ['outlook.com', 'office.com'],
  netflix: ['netflix.com'], hmrc: ['gov.uk'], dvla: ['gov.uk'], 'gov.uk': ['gov.uk'], irs: ['irs.gov'], google: ['google.com'], docusign: ['docusign.com', 'docusign.net'],
  barclays: ['barclays.co.uk'], hsbc: ['hsbc.co.uk', 'hsbc.com'], natwest: ['natwest.com'], lloyds: ['lloydsbank.com'], santander: ['santander.co.uk'], nationwide: ['nationwide.co.uk'],
};
const SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'cutt.ly', 'rebrand.ly', 'shorturl.at', 'tiny.cc', 'rb.gy', 'buff.ly', 't.ly'];
const RISKY_TLDS = ['top', 'xyz', 'click', 'loan', 'work', 'zip', 'mov', 'icu', 'cam', 'rest', 'support', 'buzz', 'cyou', 'cfd', 'sbs', 'live', 'online', 'site', 'shop', 'info'];

// The part of a host name someone actually registered (good enough for the common endings).
export function baseDomain(host) {
  const parts = host.toLowerCase().replace(/\.$/, '').split('.');
  const two = ['co.uk', 'org.uk', 'gov.uk', 'ac.uk', 'com.au', 'co.nz', 'co.za', 'com.br'];
  return parts.length > 2 && two.includes(parts.slice(-2).join('.')) ? parts.slice(-3).join('.') : parts.slice(-2).join('.');
}

export function findLinks(text) {
  const out = [];
  const re = /\b((?:https?:\/\/|www\.)[^\s<>"')\]]+|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|uk|top|xyz|click|info|io|co|me|ly|gd|ru|cn|live|online|site|shop|support|icu|cam|zip|mov)(?:\/[^\s<>"')\]]*)?)/gi;
  for (const m of text.matchAll(re)) {
    const raw = m[1].replace(/[.,;:!?]+$/, '');
    try { const u = new URL(/^https?:/i.test(raw) ? raw : `http://${raw}`); out.push({ raw, host: u.hostname.toLowerCase(), https: u.protocol === 'https:' || !/^http:/i.test(raw), port: u.port }); } catch (e) {}
  }
  return out;
}

// What's wrong with one link, if anything: [strength 1..3, reason].
export function linkProblem(l, text = '') {
  const host = l.host, base = baseDomain(host), tld = host.split('.').pop();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return [3, `The link goes to a bare number address (${host}), not a company’s website`];
  if (host.includes('xn--')) return [3, `The link uses look-alike letters (${host})`];
  // A brand's name in the address, on a domain that isn't the brand's. Short names (ups, dhl) must be a whole part.
  const tokens = host.split(/[.-]/);
  for (const [brand, real] of Object.entries(BRANDS)) {
    const b = brand.replace(/[ .]/g, '');
    if (tokens.some(tok => tok === b || (b.length >= 5 && tok.includes(b))) && !real.includes(base)) return [3, `The link goes to ${base}, not ${real[0]}`];
  }
  if (SHORTENERS.includes(base) || SHORTENERS.includes(host)) return [2, `The link is shortened (${host}), so you can’t see where it really goes`];
  if (RISKY_TLDS.includes(tld)) return [2, `The link ends in .${tld}, an ending scammers often use`];
  if (l.port && !['80', '443'].includes(l.port)) return [2, `The link uses an unusual port (${l.port})`];
  return null;
}

const RULES = [
  { k: 'bank', w: 3, re: /\b(new|change[ds]?|updated?|different)\b[^.\n]{0,40}\b(bank|account|payment) (details|account|information)\b|\b(sort code|iban|account number)\b[^.\n]{0,60}\b(new|changed|updated)\b/i, why: 'Asks to change where a payment goes', next: 'Call them on a number you already have' },
  { k: 'gift', w: 3, re: /\b(gift ?cards?|itunes|google play card|steam card|amazon voucher|vouchers?)\b/i, why: 'Asks for gift cards or vouchers', next: 'Ask the person face to face or by phone' },
  { k: 'code', w: 3, re: /\b(send|share|tell|give|forward)\b[^.\n]{0,30}\b(code|otp|pin|passcode)\b|\b(verification|one[- ]time|security|6[- ]digit) code\b[^.\n]{0,40}\b(send|reply|share|tell)\b/i, why: 'Asks you to share a code sent to you', next: 'Never share a code. Report it to IT' },
  { k: 'login', w: 3, re: /\b(verify|confirm|validate|re-?activate|unlock|restore)\b[^.\n]{0,30}\b(account|mailbox|password|identity|details)\b|\bmailbox (is )?(full|almost full|over (its )?quota)\b|\b(log ?in|sign ?in)\b[^.\n]{0,30}\b(keep|avoid|prevent|or (your|it))\b/i, why: 'Asks you to sign in or confirm your password', next: 'Report it to IT' },
  { k: 'fee', w: 2, re: /\b(redelivery|re-delivery|delivery|customs|shipping|toll|unpaid|outstanding)\b[^.\n]{0,25}\b(fee|charge|payment|balance)\b|\bpay (a )?(small )?(fee|£\s?\d|\$\s?\d|€\s?\d)/i, why: 'Asks for a small fee to release something', next: 'Report it to IT' },
  { k: 'urgent', w: 1, re: /\b(urgent(ly)?|immediately|right away|asap|within (24|48) hours|before \d{1,2}(:\d\d)?\s?(am|pm)?|today only|final (notice|warning|reminder)|act now|last chance|will be (suspended|closed|deleted|blocked))\b/i, why: 'Says it’s urgent', next: '' },
  { k: 'secret', w: 2, re: /\b(keep (this|it) (between us|quiet|confidential)|don'?t tell|i'?m in a meeting|can'?t (talk|take calls)|i need a favou?r)\b/i, why: 'Asks you to keep it quiet or says they can’t talk', next: 'Check with them another way' },
  { k: 'prize', w: 2, re: /\b(you('ve| have)? won|claim your (prize|reward|refund)|you are (entitled|eligible) to a refund|tax refund|lottery|winner)\b/i, why: 'Says you’ve won something or are owed a refund', next: 'Report it to IT' },
  { k: 'money', w: 1, re: /\b(transfer|wire|pay|payment|invoice)\b[^.\n]{0,30}(£|\$|€)\s?\d/i, why: 'Asks you to pay or transfer money', next: '' },
];

export function scamCheck(text) {
  const t = (text || '').trim();
  if (t.length < 8) return null;
  const links = findLinks(t), linkHits = links.map(l => linkProblem(l, t)).filter(Boolean).sort((a, b) => b[0] - a[0]);
  const hits = RULES.filter(r => r.re.test(t));
  const score = hits.reduce((a, r) => a + r.w, 0) + (linkHits[0] ? linkHits[0][0] : 0);
  const ev = [...linkHits.map(h => h[1]), ...hits.sort((a, b) => b.w - a.w).map(r => r.why)].slice(0, 3);
  const strongest = hits.sort((a, b) => b.w - a.w)[0];
  const first = t.trim().split('\n')[0].trim(), subject = first.length > 80 ? `${first.slice(0, 77).trimEnd()}…` : first;
  if (linkHits.some(h => h[0] >= 3) || (linkHits.length && score >= 4)) {
    return { tone: 'dont', label: 'Don’t click the link', reason: `It looks like a scam. ${linkHits[0][1]}.`, ev, next: 'Report to IT', subject };
  }
  if (score >= 3 || (strongest && strongest.w >= 3)) {
    const r = strongest || { why: 'It has several warning signs' };
    return { tone: score >= 5 ? 'dont' : 'careful', label: score >= 5 ? 'Don’t do what it asks' : 'Be careful', reason: `${r.why}${hits.some(h => h.k === 'urgent') ? ', and says it’s urgent' : ''}.`, ev, next: strongest && strongest.next ? strongest.next : 'Report to IT', subject };
  }
  if (score >= 1) return { tone: 'careful', label: 'Be careful', reason: `${ev[0]}. On its own that’s common, but check who sent it.`, ev, next: 'Check another message', subject };
  return { tone: 'safe', label: 'No warning signs found', reason: links.length ? 'It doesn’t ask for money, passwords or codes, and its links look ordinary. If anything feels off, ask IT.' : 'It doesn’t ask for money, passwords or codes, and has no links. If anything feels off, ask IT.', ev: ['No requests for money, passwords or codes', links.length ? 'Links go where they say' : 'No links', 'No pressure to act fast'], next: 'Check another message', subject };
}

// ---- Check a link or file (IK-012): the link half -------------------------------------------------------------------
// Only the address is read; FileMill never opens the page. Per docs/proposals/suspicious-check.md the best answer is
// "No known problems found", never "Safe": nothing short of opening the page could prove that.
export function linkCheck(text) {
  const t = (text || '').trim();
  const l = findLinks(t)[0];
  if (!l) return null;
  const base = baseDomain(l.host), subject = l.raw.length > 80 ? `${l.raw.slice(0, 77)}…` : l.raw;
  const goes = `It goes to ${base}`;
  const bad = [], warn = [];
  const p = linkProblem(l);
  if (p) (p[0] >= 3 ? bad : warn).push(p[1]);
  if (/^https?:\/\/[^/?#]*@/i.test(l.raw)) bad.push(`The part before the @ is there to fool you: it really goes to ${l.host}`);
  if (/^http:\/\//i.test(l.raw)) warn.push('It isn’t secure (http, not https), so anything you type could be read');
  if (l.host.split('.').length > 5) warn.push(`The address has a lot of parts (${l.host}), a way to hide the real one at the end`);
  if (/\b(login|signin|sign-in|verify|password|account|secure|update)\b/i.test(l.raw) && warn.length) warn.push('It looks like a sign-in or account page');
  if (bad.length) return { tone: 'dont', label: 'Don’t click it', reason: `${bad[0]}.`, ev: [...bad, ...warn, goes].slice(0, 3), next: 'Report to IT', subject };
  if (warn.length) return { tone: 'careful', label: 'Be careful', reason: `${warn[0]}.`, ev: [...warn, goes].slice(0, 3), next: 'Go to the website yourself instead of clicking', subject };
  return { tone: 'none', label: 'No known problems found', reason: `${goes}, and nothing about the address looks wrong. This doesn’t prove it’s safe.`,
    ev: [goes, 'Not a look-alike, shortened or bare number address', 'FileMill didn’t open the page: check it’s who you expect'], next: '', subject };
}

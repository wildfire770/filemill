// Share a secret link (FM-142). A password or note is encrypted here (AES-GCM, Web Crypto) before it's sent. The key goes
// only in the link's # part, which browsers never send to a server, so FileMill keeps a scrambled copy it can't read.
//   #create-secret             make a link, and see the ones you made
//   #create-secret/<id>.<key>  the reader's page
// With a passphrase, the key also depends on it (PBKDF2), and a check value made from both lets the server refuse a
// wrong passphrase without using up a view. The check value is useless to anyone without the link.
import { html, Component } from './vendor/htm-preact-standalone.js';
import * as PW from './filemill-password.js';

const KEYS = 'filemill-secrets';
const keys = () => { try { return JSON.parse(localStorage.getItem(KEYS) || '{}') || {}; } catch (e) { return {}; } };
const keep = (id, key) => { try { localStorage.setItem(KEYS, JSON.stringify({ ...keys(), [id]: key })); } catch (e) {} };
const enc = new TextEncoder();

// ---- The cryptography ------------------------------------------------------------------------------------------------
const b64 = bytes => { let s = ''; const u = new Uint8Array(bytes); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export const b64url = bytes => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64url = s => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
const join = (...parts) => { const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const sha = async bytes => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
const hex = u => [...u].map(b => b.toString(16).padStart(2, '0')).join('');

// The AES key, and (with a passphrase) the check value the server compares. Different labels keep them unrelated.
async function derive(raw, passphrase) {
  let pbk = new Uint8Array(0);
  if (passphrase) {
    const base = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveBits']);
    pbk = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: raw, iterations: 210000, hash: 'SHA-256' }, base, 256));
  }
  const key = await crypto.subtle.importKey('raw', await sha(join(raw, pbk, enc.encode('filemill-secret-key'))), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const verifier = passphrase ? hex(await sha(join(raw, pbk, enc.encode('filemill-secret-check')))) : null;
  return { key, verifier };
}

export async function seal(text, passphrase = '') {
  const raw = crypto.getRandomValues(new Uint8Array(32)), iv = crypto.getRandomValues(new Uint8Array(12));
  const { key, verifier } = await derive(raw, passphrase);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
  return { ct: b64(ct), iv: b64(iv), verifier, linkKey: b64url(raw) };
}
export async function checkValue(linkKey, passphrase) { return (await derive(unb64url(linkKey), passphrase)).verifier; }
export async function unseal({ ct, iv }, linkKey, passphrase = '') {
  const { key } = await derive(unb64url(linkKey), passphrase);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ct)));
}

async function call(path, { method = 'GET', body, key } = {}) {
  const headers = { Accept: 'application/json' };
  if (key) headers['X-Secret-Key'] = key;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(path, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) });
  let d = null;
  try { d = await r.json(); } catch (e) {}
  if (!r.ok) { const e = new Error((d && d.detail) || `Something went wrong (${r.status}). Try again.`); e.status = r.status; throw e; }
  return d;
}

// ---- Words -------------------------------------------------------------------------------------------------------------
const day = iso => new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const GONE = { views: 'Opened as many times as allowed', days: 'Ran out of time', deleted: 'Deleted', wrong: 'Wrong passphrase too many times' };
const DAY_STOPS = [1, 2, 3, 5, 7, 14, 30, 60, 90];

export class SecretLinks extends Component {
  state = { route: this.parse(), text: '', show: true, days: 7, views: 5, pass: '', step: true, readerDel: true, busy: false, err: '', made: null, mine: null, copied: '', info: null, secret: null, tries: '', readPass: '', confirm: null };

  parse() {
    const m = /^#create-secret\/([A-Za-z0-9_-]{16,32})(?:\.([A-Za-z0-9_-]{20,64}))?$/.exec(location.hash || '');
    return m ? { view: 'read', id: m[1], key: m[2] || null } : { view: 'make' };
  }
  componentDidMount() { window.addEventListener('hashchange', this.route); this.route(); }
  componentWillUnmount() { window.removeEventListener('hashchange', this.route); }
  route = () => {
    if (!location.hash.startsWith('#create-secret')) return;
    const r = this.parse();
    this.setState({ route: r, err: '', secret: null, info: null, confirm: null });
    if (r.view === 'make') this.loadMine(); else this.loadInfo(r);
  };
  async loadMine() { try { this.setState({ mine: (await call('/api/secrets/mine', { method: 'POST', body: { keys: keys() } })).secrets }); } catch (e) { this.setState({ mine: [], err: e.message }); } }
  async loadInfo(r) {
    try {
      const info = await call(`/api/secrets/${r.id}`);
      this.setState({ info });
      if (!info.gone && !info.step && !info.passphrase && r.key) this.reveal();
    } catch (e) { this.setState({ err: e.message, info: { missing: true } }); }
  }

  async makePassphrase() {
    try { await PW.loadWords(''); } catch (e) { return this.setState({ err: e.message }); }
    const r = PW.make({ mode: 'phrase', words: 4, sep: '-', caps: 'first', num: true, sym: false, min: 0 });
    return r && r.value;
  }
  async make() {
    const st = this.state;
    if (!st.text.trim()) return this.setState({ err: 'Type or paste the secret first.' });
    this.setState({ busy: true, err: '' });
    try {
      const sealed = await seal(st.text, st.pass);
      const d = await call('/api/secrets', { method: 'POST', body: { ct: sealed.ct, iv: sealed.iv, verifier: sealed.verifier, days: Math.min(st.days, this.props.daysMax || 90), views: st.views, step: st.step, reader_delete: st.readerDel } });
      keep(d.id, d.key);
      const link = `${location.origin}${location.pathname}#create-secret/${d.id}.${sealed.linkKey}`;
      this.setState({ busy: false, made: { ...d, link, pass: st.pass }, text: '', pass: '' });
      this.loadMine();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) { this.setState({ busy: false, err: e.message }); }
  }
  async reveal() {
    const { route: r, readPass, info } = this.state;
    if (!r.key) return this.setState({ err: 'This link is missing its last part, the key. Copy the whole link from the message you were sent.' });
    if (info && info.passphrase && !readPass) return this.setState({ err: 'Type the passphrase first. Whoever sent the link should have told you it another way.' });
    this.setState({ busy: true, err: '' });
    try {
      const verifier = info && info.passphrase ? await checkValue(r.key, readPass) : null;
      const d = await call(`/api/secrets/${r.id}/open`, { method: 'POST', body: { verifier } });
      let text;
      try { text = await unseal(d, r.key, readPass); }
      catch (e) { throw new Error('This link doesn’t open the secret: part of it may be missing. Copy the whole link from the message you were sent.'); }
      // The key leaves the address bar and this page's history entry, so it isn't left lying around.
      try { history.replaceState(null, '', `#create-secret/${r.id}`); } catch (e) {}
      this.setState({ busy: false, secret: { text, left: d.views_left, expires: d.expires, readerDel: d.reader_delete }, readPass: '' });
    } catch (e) {
      this.setState({ busy: false, err: e.message });
      if (e.status === 410 || e.status === 404) this.loadInfo({ ...r, key: null });
    }
  }
  async del(id, asSender) {
    this.setState({ busy: true, err: '', confirm: null });
    try {
      await call(`/api/secrets/${id}/delete`, { method: 'POST', body: {}, key: asSender ? keys()[id] : undefined });
      this.setState({ busy: false });
      if (asSender) { this.loadMine(); this.props.note && this.props.note('Deleted. The link no longer works.'); }
      else { this.setState({ secret: null }); this.loadInfo({ ...this.state.route, key: null }); }
    } catch (e) { this.setState({ busy: false, err: e.message }); }
  }
  async copy(text, key) {
    try { await navigator.clipboard.writeText(text); this.setState({ copied: key }); setTimeout(() => this.state.copied === key && this.setState({ copied: '' }), 2000); }
    catch (e) { this.setState({ err: 'Couldn’t copy. Select it and copy it yourself.' }); }
  }

  render(props, st) {
    return st.route.view === 'read' ? this.reader(props, st) : this.maker(props, st);
  }

  // ---- Making a link
  maker(props, st) {
    const { Icon } = props, len = [...st.text].length;
    const sw = (label, sub, on, go) => html`<div class="pw-sw"><span><span class="pw-sw-t">${label}</span><span class="muted">${sub}</span></span><button type="button" role="switch" class="adm-sw" aria-checked=${!!on} aria-label=${label} onClick=${go}><span aria-hidden="true"></span></button></div>`;
    const stops = DAY_STOPS.filter(d => d <= (props.daysMax || 90)).concat((props.daysMax || 90) < 90 && !DAY_STOPS.includes(props.daysMax) ? [props.daysMax] : []);
    const days = Math.min(st.days, stops[stops.length - 1]), dayIdx = Math.max(0, stops.indexOf(days));
    const m = st.made;
    const message = m && `Here’s what you asked for: ${m.link}\nIt works ${m.views_total === 1 ? 'once' : `${m.views_total} times`}, until ${day(m.expires)}, then it deletes itself.${m.passphrase ? ' I’ll send you the passphrase separately.' : ''}`;
    return html`<div class="sl-wrap">
      ${m && html`<section class="adm-panel sl-made" aria-labelledby="sl-made-h" role="status">
        <div class="sl-made-top"><span class="pl-tick" aria-hidden="true"><${Icon} d="M20 6 9 17l-5-5" size=${24} sw=${3} /></span>
          <div><h2 id="sl-made-h">Your secret link is ready</h2><p class="muted">It works ${m.views_total === 1 ? 'once' : `${m.views_total} times`}, until ${day(m.expires)}. FileMill can’t show it again, so copy it now.</p></div></div>
        <div class="pl-link"><input class="text-in mono" type="text" readonly aria-label="The secret link" value=${m.link} onFocus=${e => e.target.select()} />
          <button type="button" class=${`btn-go small${st.copied === 'link' ? ' is-done' : ''}`} onClick=${() => this.copy(m.link, 'link')}>${st.copied === 'link' ? 'Copied' : 'Copy link'}</button></div>
        <h3 class="cr-h3">A message to send with it</h3>
        <pre class="pl-invite">${message}</pre>
        <div class="sl-btns"><button type="button" class=${`btn-sec small${st.copied === 'msg' ? ' is-done' : ''}`} onClick=${() => this.copy(message, 'msg')}>${st.copied === 'msg' ? 'Copied' : 'Copy the message'}</button>
          <button type="button" class="link-btn" onClick=${() => this.setState({ made: null })}>Make another</button></div>
        ${m.pass && html`<p class="sl-warn"><${Icon} d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" size=${18} sw=${2.25} /><span>Send the passphrase <b>another way</b>: say it on a call or send it by text. Never in the same message as the link.</span></p>`}
      </section>`}
      <div class="sl-two">
        <section class="adm-panel sl-form" aria-labelledby="sl-h">
          <h2 id="sl-h">The secret</h2>
          <div class="sl-box">
            <textarea id="sl-text" class=${`text-in sl-text${st.show ? '' : ' is-masked'}`} rows="6" maxlength="100000" spellcheck="false" autocomplete="off" placeholder="A password, a Wi-Fi key, a door code…" aria-label="The secret to share" value=${st.text} onInput=${e => this.setState({ text: e.target.value, err: '' })}></textarea>
            <button type="button" class="link-btn sl-eye" aria-pressed=${!st.show} aria-label=${st.show ? 'Hide what I typed' : 'Show what I typed'} onClick=${() => this.setState({ show: !st.show })}><${Icon} d=${st.show ? 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z' : 'M9.88 9.88a3 3 0 1 0 4.24 4.24M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68M6.61 6.61A13.53 13.53 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61M2 2l20 20'} size=${18} sw=${2.25} /></button>
          </div>
          <div class="sl-under"><button type="button" class="btn-sec small" onClick=${async () => { const v = await this.makePassphrase(); v && this.setState({ text: v }); }}>Make a passphrase for me</button><span class="muted sl-count">${len.toLocaleString('en-US')} characters</span></div>
          <div class="sl-limits" role="group" aria-labelledby="sl-lim-h">
            <h3 id="sl-lim-h" class="cr-h3">Delete it after</h3>
            <label class="sl-slider"><span>Days</span><input type="range" min="0" max=${stops.length - 1} step="1" value=${dayIdx} aria-valuetext=${plural(days, 'day')} onInput=${e => this.setState({ days: stops[Number(e.target.value)] })} /><output class="sl-chip">${plural(days, 'day')}</output></label>
            <label class="sl-slider"><span>Views</span><input type="range" min="1" max="20" step="1" value=${st.views} aria-valuetext=${plural(st.views, 'view')} onInput=${e => this.setState({ views: Number(e.target.value) })} /><output class="sl-chip">${plural(st.views, 'view')}</output></label>
            <span class="muted sl-first">whichever comes first</span>
          </div>
          <label class="ctl"><span class="cv-seg-label">Passphrase (optional)</span>
            <span class="sl-pass"><input class="text-in" type="text" autocomplete="off" spellcheck="false" maxlength="200" placeholder="They type it to open the link" value=${st.pass} onInput=${e => this.setState({ pass: e.target.value })} />
              <button type="button" class="btn-sec small" onClick=${async () => { const v = await this.makePassphrase(); v && this.setState({ pass: v }); }}>Make one</button></span>
            <span class="muted pl-hint">Extra safety: even someone who gets hold of the link can’t open it without this.</span></label>
          ${sw('Ask before showing it', 'They press “Show the secret” first, so link previews in Teams or Outlook and email scanners don’t use up a view.', st.step, () => this.setState({ step: !st.step }))}
          ${sw('Let them delete it after reading', 'A “Delete it now” button, for when they’ve saved it somewhere safe.', st.readerDel, () => this.setState({ readerDel: !st.readerDel }))}
          ${st.err && html`<p class="pl-err" role="alert">${st.err}</p>`}
          <button type="button" id="sl-make" class="btn-go" disabled=${st.busy || !st.text.trim()} onClick=${() => this.make()}><${Icon} d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" size=${18} sw=${2.25} />${st.busy ? 'Making the link…' : 'Make the secret link'}</button>
        </section>
        <div class="sl-side">
          <section class="adm-panel sl-how" aria-labelledby="sl-how-h">
            <h2 id="sl-how-h">How it stays secret</h2>
            <ul>
              <li><b>Scrambled on this computer</b> before it’s sent. The key is only in the link, so FileMill and IT can’t read it.</li>
              <li><b>Deleted for good</b> after the last view or the last day, whichever comes first.</li>
              <li><b>Only the secret in the box.</b> Don’t add whose password it is or what it’s for; say that in your message.</li>
            </ul>
          </section>
          <section class="adm-panel sl-mine" aria-labelledby="sl-mine-h">
            <h2 id="sl-mine-h">Links you’ve made</h2>
            ${st.mine == null ? html`<p class="muted">Loading…</p>` : !st.mine.length ? html`<p class="muted">None yet. You’ll see here when they’re opened.</p>`
              : html`<ul class="sl-list">${st.mine.map(s => html`<li key=${s.id}>
                  <span class="sl-li-t"><strong>Made ${day(s.created)}</strong><span class="muted">${s.gone ? `${GONE[s.gone_why] || 'Gone'} · opened ${plural(s.opened, 'time')}` : `${s.opened ? `Opened ${plural(s.opened, 'time')} · ` : 'Not opened yet · '}${plural(s.views_left, 'view')} left until ${day(s.expires)}`}</span></span>
                  ${s.gone ? html`<span class="adm-tag">Gone</span>` : st.confirm === s.id ? html`<span class="sl-li-b"><button type="button" class="chip is-danger-fill" onClick=${() => this.del(s.id, true)}>Delete</button><button type="button" class="chip" onClick=${() => this.setState({ confirm: null })}>Keep</button></span>`
                    : html`<button type="button" class="link-btn is-danger" onClick=${() => this.setState({ confirm: s.id })}>Delete now</button>`}</li>`)}</ul>`}
            <p class="muted pl-small">FileMill can’t show a link again: only the person you sent it to has it.</p>
          </section>
        </div>
      </div>
    </div>`;
  }

  // ---- Opening one
  reader(props, st) {
    const { Icon } = props, i = st.info, sec = st.secret;
    const lock = 'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM7 11V7a5 5 0 0 1 10 0v4';
    if (!i) return html`<div class="sl-read"><div class="adm-panel"><p class="muted">Opening…</p></div></div>`;
    if (i.missing || i.gone) return html`<div class="sl-read"><section class="adm-panel sl-gone" role="status">
      <span class="ck-icon"><${Icon} d=${lock} size=${22} /></span>
      <h2>${i.missing ? 'There’s no secret at this link' : 'This secret has gone'}</h2>
      <p class="muted">${i.missing ? 'Check you copied all of the link.' : `${{ views: 'It has been opened as many times as allowed', days: 'It reached its time limit', deleted: 'It was deleted', wrong: 'The passphrase was wrong too many times' }[i.gone_why] || 'It was deleted'}, so FileMill deleted it for good.`} Ask whoever sent it for a new link.</p>
      <a class="btn-sec small" href="#create-secret">Make a secret link of your own</a></section></div>`;
    if (sec) return html`<div class="sl-read"><section class="adm-panel sl-shown" aria-labelledby="sl-shown-h">
      <h2 id="sl-shown-h">The secret</h2>
      <pre class="sl-secret" tabindex="0">${sec.text}</pre>
      <div class="sl-btns"><button type="button" class=${`btn-go small${st.copied === 'secret' ? ' is-done' : ''}`} onClick=${() => this.copy(sec.text, 'secret')}>${st.copied === 'secret' ? 'Copied' : 'Copy it'}</button>
        ${sec.readerDel && sec.left > 0 && html`<button type="button" class="btn-sec small is-danger" disabled=${st.busy} onClick=${() => this.del(st.route.id, false)}>Delete it now</button>`}</div>
      <p class="muted">${sec.left > 0 ? `This link works ${plural(sec.left, 'more time')}, until ${day(sec.expires)}. ${sec.readerDel ? 'Once you’ve saved it somewhere safe, delete it.' : ''}` : 'That was the last view: the secret has been deleted from FileMill. Save it somewhere safe now, like a password manager.'}</p>
      ${err(st)}</section></div>`;
    return html`<div class="sl-read"><section class="adm-panel sl-ask" aria-labelledby="sl-ask-h">
      <span class="ck-icon"><${Icon} d=${lock} size=${22} /></span>
      <h2 id="sl-ask-h">${i.from ? `${i.from} shared a secret with you` : 'Someone shared a secret with you'}</h2>
      <p class="muted">The link works ${plural(i.views_left, 'more time')}, until ${day(i.expires)}. Opening it uses one.</p>
      ${i.passphrase && html`<label class="ctl sl-readpass"><span class="cv-seg-label">Passphrase</span><input id="sl-readpass" class="text-in" type="password" autocomplete="off" value=${st.readPass} onInput=${e => this.setState({ readPass: e.target.value, err: '' })} onKeyDown=${e => { if (e.key === 'Enter') this.reveal(); }} />
        <span class="muted pl-hint">Whoever sent the link should have told you it another way.</span></label>`}
      ${err(st)}
      <button type="button" id="sl-show" class="btn-go" disabled=${st.busy} onClick=${() => this.reveal()}>${st.busy ? 'Opening…' : 'Show the secret'}</button>
    </section></div>`;
  }
}
const err = st => st.err && html`<p class="pl-err" role="alert">${st.err}</p>`;

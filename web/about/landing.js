// Product page behaviour: the live demo (FileMill's own browser converter), the "Where does the file go?" route,
// and the copy button. The page reads fine without it: the demo then links to the app, and the route shows FileMill's.
import * as E from '../filemill-engine.js';

const $ = (sel, root = document) => root.querySelector(sel);
const reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const show = (el, on) => { el.hidden = !on; };

// --- Live demo -------------------------------------------------------------------------------------------------

function demo() {
  const root = $('[data-demo]');
  if (!root) return;
  root.hidden = false;
  const drop = $('[data-drop]', root), pick = $('[data-pick]', root), samples = $('[data-samples]', root);
  const fileRow = $('[data-file]', root), fmts = $('[data-fmts]', root), warn = $('[data-warn]', root);
  const go = $('[data-convert]', root), err = $('[data-err]', root), result = $('[data-result]', root);
  let file = null, info = null, thumb = '', out = '', to = 'webp', busy = false;

  const setFmt = id => { to = id; for (const b of fmts.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.fmt === id)); render(); };
  const render = () => {
    show(drop, !file); show(samples, !file);
    show(fileRow, !!file); show(fmts, !!file);
    show(warn, !!file && to === 'jpg' && info && info.alpha);
    show(go, !!file && !out); go.disabled = busy; go.textContent = busy ? 'Converting…' : `Convert to ${to.toUpperCase()}`;
    show(result, !!out);
  };
  const fail = msg => { err.textContent = msg; show(err, !!msg); };
  const clear = () => { if (thumb) URL.revokeObjectURL(thumb); if (out) URL.revokeObjectURL(out); file = info = null; thumb = out = ''; fail(''); render(); };

  async function load(f) {
    clear();
    const k = E.kindOfFile(f);
    if (!k.ok || k.cat !== 'images') return fail(`The demo takes pictures. ${f.name} isn't one it can open here.`);
    try { info = await E.analyze(f); } catch (e) {
      return fail(`This browser can't open ${f.name}. On a FileMill server, HEIC (iPhone), TIFF, ICO and PDF work too.`);
    }
    file = f; thumb = URL.createObjectURL(f);
    $('[data-thumb]', root).style.backgroundImage = `url("${thumb}")`;
    $('[data-name]', root).textContent = f.name;
    $('[data-meta]', root).textContent = `${info.w} × ${info.h} px · ${E.kb(f.size)}`;
    setFmt(f.type === 'image/webp' ? 'png' : 'webp');
  }

  async function convert() {
    if (!file || busy) return;
    busy = true; fail(''); render();
    const t0 = performance.now(), fmt = E.FMTS.find(x => x.id === to);
    try {
      const { blob, name } = await E.convert(file, fmt, 'browser', '');
      const ms = Math.round(performance.now() - t0), d = Math.round((1 - blob.size / file.size) * 100);
      out = URL.createObjectURL(blob);
      $('[data-sizes]', root).textContent = `${E.kb(file.size)} → ${E.kb(blob.size)}`;
      $('[data-delta]', root).textContent = d >= 0 ? `${d}% smaller` : `${-d}% larger`;
      $('[data-result-name]', root).textContent = `${name} · ${ms} ms · made in this browser`;
      const dl = $('[data-download]', root); dl.href = out; dl.download = name;
    } catch (e) {
      fail(to === 'webp' ? "This browser can't write WEBP. Try PNG or JPG; the server version writes all of them." : e.message);
    }
    busy = false; render();
  }

  pick.addEventListener('change', () => { const f = pick.files && pick.files[0]; pick.value = ''; if (f) load(f); });
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('is-drag'); $('[data-drop-title]', root).textContent = 'Let go to load it'; });
  const leave = () => { drop.classList.remove('is-drag'); $('[data-drop-title]', root).textContent = 'Drop a picture here'; };
  drop.addEventListener('dragleave', leave);
  drop.addEventListener('drop', e => { e.preventDefault(); leave(); const f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) load(f); });
  for (const b of fmts.querySelectorAll('button')) b.addEventListener('click', () => { if (out) { URL.revokeObjectURL(out); out = ''; } setFmt(b.dataset.fmt); });
  go.addEventListener('click', convert);
  $('[data-clear]', root).addEventListener('click', clear);
  $('[data-again]', root).addEventListener('click', () => { URL.revokeObjectURL(out); out = ''; render(); });

  // Two sample pictures drawn in the browser, so there's something to try without hunting for a file.
  const make = (w, h, draw, type, q) => new Promise(res => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); c.toBlob(res, type, q); });
  Promise.all([
    make(800, 800, x => {
      x.fillStyle = '#4B3FD6'; x.beginPath(); x.roundRect(100, 100, 600, 600, 170); x.fill();
      x.strokeStyle = '#fff'; x.lineWidth = 68; x.lineCap = 'round'; x.lineJoin = 'round';
      x.beginPath(); x.moveTo(306, 550); x.lineTo(306, 250); x.lineTo(512, 250); x.moveTo(306, 400); x.lineTo(456, 400); x.stroke();
      x.fillStyle = '#C6F24E'; x.beginPath(); x.roundRect(494, 475, 84, 84, 22); x.fill();
    }, 'image/png'),
    make(1600, 1067, (x, w, h) => {
      x.fillStyle = '#9FB7D9'; x.fillRect(0, 0, w, h * .62);
      x.fillStyle = '#F4D58D'; x.beginPath(); x.arc(w * .72, h * .26, 110, 0, 7); x.fill();
      x.fillStyle = '#5E7F4E'; x.fillRect(0, h * .62, w, h);
      x.fillStyle = '#3F5A35'; x.beginPath(); x.moveTo(0, h * .7); x.quadraticCurveTo(w * .4, h * .5, w, h * .72); x.lineTo(w, h); x.lineTo(0, h); x.fill();
      const d = x.getImageData(0, 0, w, h), a = d.data;
      for (let i = 0; i < a.length; i += 4) { const n = (Math.random() - .5) * 26; a[i] += n; a[i + 1] += n; a[i + 2] += n; }
      x.putImageData(d, 0, 0);
    }, 'image/jpeg', .92),
  ]).then(([logo, photo]) => {
    for (const [name, blob, type] of [['logo.png', logo, 'image/png'], ['site-photo.jpg', photo, 'image/jpeg']]) {
      if (!blob) continue;
      const b = document.createElement('button'); b.type = 'button'; b.textContent = name;
      b.addEventListener('click', () => load(new File([blob], name, { type })));
      samples.append(b);
    }
  });
  render();
}

// --- Where does the file go? -----------------------------------------------------------------------------------

const ROUTES = {
  web: { color: 'var(--err)', chip: 'contract.pdf', end: 'contract.pdf · kept by ?', bad: 2,
    verdict: 'A free converter site is a third party with your file and no contract. Nobody at your company can say where it went.',
    stops: [['Your computer', 'A contract, an ID scan, a customer photo.'], ['The public internet', 'Uploaded to a site someone found by searching.'],
      ['Their server', "Run by a company you have no agreement with, somewhere you can't check."], ['Kept for…', 'Nobody knows. Often with ads, size caps and an upsell.']] },
  fm: { color: 'var(--ok)', chip: 'contract.pdf', end: 'contract.pdf · deleted', bad: 9,
    verdict: 'With FileMill the file stays on equipment you control, and the copy on the server is gone an hour later.',
    stops: [['Your computer', 'A contract, an ID scan, a customer photo.'], ['Your network', 'Signed in with the work account people already have.'],
      ['Your FileMill', "One container on your own server. The file isn't sent anywhere else."], ['Deleted in 60 minutes', 'Removed on a timer. The original on the computer is never changed.']] },
};

function route() {
  const card = $('[data-route-card]'), group = $('[data-routes]');
  if (!card || !group) return;
  group.hidden = false;
  const fill = $('[data-fill]', card), chip = $('[data-chip]', card), stops = $('[data-stops]', card), verdict = $('[data-verdict]');
  let current = 'web', timers = [];

  // Show route `id`; with `move`, the file travels along it once (skipped for reduced motion).
  function play(id, move = true) {
    timers.forEach(clearTimeout); timers = [];
    current = id;
    const R = ROUTES[id];
    for (const b of group.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.route === id));
    card.style.setProperty('--route', R.color);
    stops.innerHTML = '';
    R.stops.forEach(([t, d], i) => {
      const li = document.createElement('li'); if (i >= R.bad) li.classList.add('is-bad');
      li.innerHTML = '<strong></strong><span></span>'; li.firstChild.textContent = t; li.lastChild.textContent = d;
      stops.append(li);
    });
    verdict.textContent = R.verdict;
    const items = [...stops.children], ahead = n => items.forEach((li, i) => li.classList.toggle('is-ahead', i >= n));
    if (reduce) { card.classList.remove('is-moving'); card.style.setProperty('--pos', '100%'); chip.textContent = R.end; ahead(4); return; }
    // Back to the start without animating, then travel once.
    card.classList.remove('is-moving'); card.style.setProperty('--pos', '0%'); chip.textContent = R.chip; ahead(1);
    if (!move) return;
    void card.offsetWidth;
    timers.push(setTimeout(() => { card.classList.add('is-moving'); card.style.setProperty('--pos', '100%'); }, 80));
    timers.push(setTimeout(() => ahead(3), 1400));
    timers.push(setTimeout(() => { chip.textContent = R.end; ahead(4); }, 2300));
  }
  for (const b of group.querySelectorAll('button')) b.addEventListener('click', () => { if (b.dataset.route !== current) play(b.dataset.route); });

  // Start with the free website, played when the section comes into view; FileMill's route is one click away.
  if (reduce || !('IntersectionObserver' in window)) return play('web');
  play('web', false);
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); play(current); } }, { threshold: .35 });
  io.observe(card);
}

// --- Copy the install commands ---------------------------------------------------------------------------------

function copy() {
  const btn = $('[data-copy]'), cmd = $('[data-cmd]');
  if (!btn || !cmd || !navigator.clipboard) return;
  btn.hidden = false;
  let t;
  btn.addEventListener('click', async () => {
    const lines = cmd.textContent.split('\n').filter(l => l.trim() && !l.trim().startsWith('#'));
    try { await navigator.clipboard.writeText(lines.join('\n')); btn.textContent = 'Copied'; }
    catch (e) { btn.textContent = "Couldn't copy"; }
    clearTimeout(t); t = setTimeout(() => { btn.textContent = 'Copy commands'; }, 1600);
  });
}

demo();
route();
copy();

// Pictures of poll results (FM-141): every view is SVG built as text, so the same picture is the page, the .svg and
// (drawn on a canvas) the .png for a slide. Light, in the company colours, so a saved chart looks right anywhere.
import { palette } from './filemill-picture.js';

const esc = t => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const FONT = "Sora, 'Segoe UI', system-ui, sans-serif";
const textW = (t, size, weight = 600) => String(t).length * size * (weight >= 700 ? 0.62 : 0.57);
const clip = (t, max) => { t = String(t); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
const pctOf = (v, total) => (total ? Math.round((100 * v) / total) : 0);
const svgOpen = (W, H, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(label)}" font-family="${FONT}"><rect width="${W}" height="${H}" fill="#FFFFFF"/>`;

export function colours(main) {
  const P = palette(main);
  return { ...P, yes: '#1F6B48', maybe: '#E0B341', no: '#D9D7E8', soft: '#E6E3FB', cats: [P.main, '#221E5C', '#8A80E6', '#B07A1A', '#1F6B48', '#C2417A', '#3C8DBC', '#575573', '#C9C5F2', '#E0B341'] };
}

// A title strip over every saved picture: the question, and how many answered.
function head(W, title, sub, C) {
  if (!title) return { h: 0, s: '' };
  const lines = [];
  let line = '';
  for (const w of String(title).split(/\s+/)) {
    if (textW(`${line} ${w}`, 22, 800) > W - 64 && line) { lines.push(line); line = w; } else line = line ? `${line} ${w}` : w;
  }
  lines.push(line);
  const ls = lines.slice(0, 2);
  let s = ls.map((l, i) => `<text x="32" y="${44 + i * 28}" font-size="22" font-weight="800" fill="${C.ink}">${esc(i === 1 && lines.length > 2 ? clip(l, 60) + '…' : l)}</text>`).join('');
  const y = 44 + (ls.length - 1) * 28 + 26;
  if (sub) s += `<text x="32" y="${y}" font-size="14" fill="${C.muted}">${esc(sub)}</text>`;
  return { h: y + 22, s };
}

// ---- Bars and columns --------------------------------------------------------------------------------------------
// items: [{ label, value, note? }]. Percentages are of `total` (people who answered), so multiple choice can add up
// to more than 100%.
export function bars(items, o = {}) {
  const C = colours(o.color), W = o.W || 720, total = o.total ?? items.reduce((a, b) => a + b.value, 0);
  const top = Math.max(1, ...items.map(i => i.value));
  const labW = Math.min(300, Math.max(90, ...items.map(i => textW(clip(i.label, 40), 15)))) + 12;
  const H0 = head(W, o.title, o.sub, C), rowH = 44, H = H0.h + 16 + items.length * rowH + 16;
  const lead = Math.max(...items.map(i => i.value));
  let s = svgOpen(W, H, o.alt || o.title || 'Results') + H0.s;
  items.forEach((it, k) => {
    const y = H0.h + 16 + k * rowH, bw = Math.max(it.value ? 4 : 0, ((W - 32 - labW - 96) * it.value) / top);
    const win = o.lead !== false && it.value === lead && lead > 0;
    s += `<text x="32" y="${y + 26}" font-size="15" font-weight="${win ? 700 : 500}" fill="${C.ink}">${esc(clip(it.label, 40))}</text>`;
    s += `<rect x="${32 + labW}" y="${y + 8}" width="${W - 32 - labW - 96}" height="26" rx="6" fill="${C.grid}"/>`;
    s += `<rect x="${32 + labW}" y="${y + 8}" width="${bw}" height="26" rx="6" fill="${it.fill || (win ? C.main : C.light)}"/>`;
    s += `<text x="${W - 32}" y="${y + 26}" font-size="15" font-weight="700" fill="${C.ink}" text-anchor="end">${it.value}<tspan fill="${C.muted}" font-weight="500"> · ${pctOf(it.value, total)}%</tspan></text>`;
  });
  return { svg: s + '</svg>', W, H };
}

export function columns(items, o = {}) {
  const C = colours(o.color), W = o.W || 720, total = o.total ?? items.reduce((a, b) => a + b.value, 0);
  const H0 = head(W, o.title, o.sub, C), plotH = 240, H = H0.h + plotH + 76;
  const top = Math.max(1, ...items.map(i => i.value)), n = Math.max(1, items.length), gap = 16;
  const cw = Math.min(110, (W - 64 - gap * (n - 1)) / n), x0 = (W - (cw * n + gap * (n - 1))) / 2, base = H0.h + plotH + 20;
  const lead = Math.max(...items.map(i => i.value));
  let s = svgOpen(W, H, o.alt || o.title || 'Results') + H0.s;
  s += `<line x1="32" x2="${W - 32}" y1="${base}" y2="${base}" stroke="${C.grid}" stroke-width="2"/>`;
  items.forEach((it, k) => {
    const h = (plotH - 30) * it.value / top, x = x0 + k * (cw + gap), win = it.value === lead && lead > 0;
    s += `<rect x="${x}" y="${base - h}" width="${cw}" height="${h}" rx="6" fill="${it.fill || (win ? C.main : C.light)}"/>`;
    s += `<text x="${x + cw / 2}" y="${base - h - 10}" font-size="15" font-weight="700" fill="${C.ink}" text-anchor="middle">${it.value}</text>`;
    s += `<text x="${x + cw / 2}" y="${base + 22}" font-size="13" fill="${C.ink}" text-anchor="middle">${esc(clip(it.label, Math.max(4, Math.floor(cw / 7.5))))}</text>`;
    s += `<text x="${x + cw / 2}" y="${base + 40}" font-size="12" fill="${C.muted}" text-anchor="middle">${pctOf(it.value, total)}%</text>`;
  });
  return { svg: s + '</svg>', W, H };
}

// ---- Donut ---------------------------------------------------------------------------------------------------------
export function donut(items, o = {}) {
  const C = colours(o.color), W = o.W || 720, total = items.reduce((a, b) => a + b.value, 0);
  const H0 = head(W, o.title, o.sub, C), R = 110, r = 68, legH = items.length * 30, H = H0.h + Math.max(2 * R + 40, legH + 40);
  const cx = 32 + R + 10, cy = H0.h + 20 + R;
  let s = svgOpen(W, H, o.alt || o.title || 'Results') + H0.s, a = -Math.PI / 2;
  const fills = items.map((it, k) => it.fill || C.cats[k % C.cats.length]);
  if (!total) s += `<circle cx="${cx}" cy="${cy}" r="${(R + r) / 2}" fill="none" stroke="${C.grid}" stroke-width="${R - r}"/>`;
  items.forEach((it, k) => {
    if (!it.value) return;
    const da = (2 * Math.PI * it.value) / total;
    if (it.value === total) { s += `<circle cx="${cx}" cy="${cy}" r="${(R + r) / 2}" fill="none" stroke="${fills[k]}" stroke-width="${R - r}"/>`; a += da; return; }
    const p = (ang, rad) => `${(cx + rad * Math.cos(ang)).toFixed(2)} ${(cy + rad * Math.sin(ang)).toFixed(2)}`, big = da > Math.PI ? 1 : 0;
    s += `<path d="M${p(a, R)} A${R} ${R} 0 ${big} 1 ${p(a + da, R)} L${p(a + da, r)} A${r} ${r} 0 ${big} 0 ${p(a, r)} Z" fill="${fills[k]}" stroke="#FFFFFF" stroke-width="2"/>`;
    a += da;
  });
  s += `<text x="${cx}" y="${cy + 4}" font-size="30" font-weight="800" fill="${C.ink}" text-anchor="middle">${o.centre ?? total}</text>`;
  s += `<text x="${cx}" y="${cy + 26}" font-size="13" fill="${C.muted}" text-anchor="middle">${esc(o.centreSub ?? (total === 1 ? 'answer' : 'answers'))}</text>`;
  const lx = cx + R + 48, ly = cy - legH / 2 + 10;
  items.forEach((it, k) => {
    s += `<rect x="${lx}" y="${ly + k * 30 - 12}" width="16" height="16" rx="4" fill="${fills[k]}"/>`;
    s += `<text x="${lx + 26}" y="${ly + k * 30 + 1}" font-size="15" fill="${C.ink}">${esc(clip(it.label, 36))} <tspan font-weight="700">${pctOf(it.value, total)}%</tspan><tspan fill="${C.muted}"> (${it.value})</tspan></text>`;
  });
  return { svg: s + '</svg>', W, H };
}

// ---- One bar split in parts (yes / maybe / no) -------------------------------------------------------------------
export function split(items, o = {}) {
  const C = colours(o.color), W = o.W || 720, total = items.reduce((a, b) => a + b.value, 0);
  const H0 = head(W, o.title, o.sub, C), H = H0.h + 120;
  let s = svgOpen(W, H, o.alt || o.title || 'Results') + H0.s, x = 32;
  const y = H0.h + 16, w = W - 64;
  s += `<rect x="32" y="${y}" width="${w}" height="44" rx="10" fill="${C.grid}"/>`;
  items.forEach(it => {
    if (!total || !it.value) return;
    const bw = (w * it.value) / total;
    s += `<rect x="${x}" y="${y}" width="${bw}" height="44" fill="${it.fill}"/>`;
    if (bw > 56) s += `<text x="${x + bw / 2}" y="${y + 28}" font-size="16" font-weight="800" fill="${it.ink || '#FFFFFF'}" text-anchor="middle">${pctOf(it.value, total)}%</text>`;
    x += bw;
  });
  s += `<rect x="32" y="${y}" width="${w}" height="44" rx="10" fill="none" stroke="#FFFFFF" stroke-width="3"/>`;
  let lx = 32;
  items.forEach(it => {
    s += `<rect x="${lx}" y="${y + 64}" width="16" height="16" rx="4" fill="${it.fill}"/><text x="${lx + 24}" y="${y + 77}" font-size="15" fill="${C.ink}">${esc(it.label)} <tspan font-weight="700">${it.value}</tspan></text>`;
    lx += 24 + textW(`${it.label} ${it.value}`, 15) + 28;
  });
  return { svg: s + '</svg>', W, H };
}

// ---- Date slots: who can make each one ---------------------------------------------------------------------------
// slots: [{ label, yes, maybe, no, best }]; total = people who answered.
export function dates(slots, o = {}) {
  const C = colours(o.color), W = o.W || 720, total = o.total || 0;
  const labW = Math.min(260, Math.max(120, ...slots.map(sl => textW(sl.label, 15)))) + 16;
  const H0 = head(W, o.title, o.sub, C), rowH = 42, H = H0.h + 16 + slots.length * rowH + 48;
  let s = svgOpen(W, H, o.alt || o.title || 'Dates') + H0.s;
  const bx = 32 + labW, bwMax = W - 32 - labW - 110;
  slots.forEach((sl, k) => {
    const y = H0.h + 16 + k * rowH;
    if (sl.best) s += `<rect x="20" y="${y + 2}" width="${W - 40}" height="${rowH - 4}" rx="10" fill="${C.soft}"/>`;
    s += `<text x="32" y="${y + 26}" font-size="15" font-weight="${sl.best ? 800 : 500}" fill="${C.ink}">${esc(sl.label)}</text>`;
    s += `<rect x="${bx}" y="${y + 9}" width="${bwMax}" height="24" rx="6" fill="${C.grid}"/>`;
    const yw = total ? (bwMax * sl.yes) / total : 0, mw = total ? (bwMax * sl.maybe) / total : 0;
    if (yw) s += `<rect x="${bx}" y="${y + 9}" width="${yw}" height="24" rx="6" fill="${C.yes}"/>`;
    if (mw) s += `<rect x="${bx + yw}" y="${y + 9}" width="${mw}" height="24" fill="${C.maybe}"/>`;
    s += `<text x="${W - 32}" y="${y + 26}" font-size="15" font-weight="700" fill="${C.ink}" text-anchor="end">${sl.yes + sl.maybe}<tspan fill="${C.muted}" font-weight="500">/${total}</tspan>${sl.best ? ' ★' : ''}</text>`;
  });
  const ly = H0.h + 16 + slots.length * rowH + 22;
  s += `<rect x="32" y="${ly - 12}" width="14" height="14" rx="3" fill="${C.yes}"/><text x="52" y="${ly}" font-size="13" fill="${C.muted}">Can make it</text>`;
  s += `<rect x="150" y="${ly - 12}" width="14" height="14" rx="3" fill="${C.maybe}"/><text x="170" y="${ly}" font-size="13" fill="${C.muted}">If need be</text>`;
  return { svg: s + '</svg>', W, H };
}

// ---- Likert: agree to the right, disagree to the left --------------------------------------------------------------
export function likert(rows, o = {}) {
  const C = colours(o.color), W = o.W || 760, pts = o.points || 5, labels = o.labels || [];
  const cols = pts === 7 ? ['#A12622', '#D56A5E', '#EDB8AE', '#D9D7E8', '#B9B2F0', '#8A80E6', C.main] : ['#A12622', '#EDB8AE', '#D9D7E8', '#8A80E6', C.main];
  const labW = Math.min(260, Math.max(120, ...rows.map(r => textW(clip(r.label, 36), 14)))) + 16;
  const H0 = head(W, o.title, o.sub, C), rowH = 40, H = H0.h + 16 + rows.length * rowH + 70;
  const mid = 32 + labW + (W - 64 - labW) / 2, half = (W - 64 - labW) / 2 - 8;
  let s = svgOpen(W, H, o.alt || o.title || 'Agreement') + H0.s;
  s += `<line x1="${mid}" x2="${mid}" y1="${H0.h + 8}" y2="${H0.h + 16 + rows.length * rowH}" stroke="${C.muted}" stroke-dasharray="3 3"/>`;
  rows.forEach((r, k) => {
    const y = H0.h + 16 + k * rowH, n = r.dist.reduce((a, b) => a + b, 0) || 1, c = (pts - 1) / 2;
    s += `<text x="32" y="${y + 24}" font-size="14" fill="${C.ink}">${esc(clip(r.label, 36))}</text>`;
    // Neutral straddles the middle; disagree grows left from it, agree grows right.
    const neu = r.dist[c] / n * half;
    let left = mid - neu / 2, right = mid + neu / 2;
    if (r.dist[c]) s += `<rect x="${left}" y="${y + 8}" width="${neu}" height="22" fill="${cols[c]}"/>`;
    for (let i = c - 1; i >= 0; i--) { const w = r.dist[i] / n * half; if (w) { left -= w; s += `<rect x="${left}" y="${y + 8}" width="${w}" height="22" fill="${cols[i]}"/>`; } }
    for (let i = c + 1; i < pts; i++) { const w = r.dist[i] / n * half; if (w) { s += `<rect x="${right}" y="${y + 8}" width="${w}" height="22" fill="${cols[i]}"/>`; right += w; } }
    const agree = r.dist.slice(c + 1).reduce((a, b) => a + b, 0);
    s += `<text x="${W - 32}" y="${y + 24}" font-size="13" font-weight="700" fill="${C.ink}" text-anchor="end">${pctOf(agree, n)}%</text>`;
  });
  let lx = 32;
  const ly = H0.h + 16 + rows.length * rowH + 30;
  labels.forEach((l, i) => {
    if (lx + 22 + textW(l, 12) > W - 32) return;
    s += `<rect x="${lx}" y="${ly - 11}" width="14" height="14" rx="3" fill="${cols[i]}"/><text x="${lx + 20}" y="${ly}" font-size="12" fill="${C.muted}">${esc(l)}</text>`;
    lx += 20 + textW(l, 12) + 20;
  });
  s += `<text x="${W - 32}" y="${ly}" font-size="12" fill="${C.muted}" text-anchor="end">% agree</text>`;
  return { svg: s + '</svg>', W, H };
}

// ---- Numbers: how the answers spread ---------------------------------------------------------------------------------
export function histogram(values, o = {}) {
  const C = colours(o.color), W = o.W || 720, H0 = head(W, o.title, o.sub, C), plotH = 200, H = H0.h + plotH + 90;
  let s = svgOpen(W, H, o.alt || o.title || 'Numbers') + H0.s;
  if (!values.length) return { svg: s + '</svg>', W, H };
  const lo = Math.min(...values), hi = Math.max(...values);
  const k = lo === hi ? 1 : Math.min(10, Math.max(3, Math.ceil(Math.sqrt(values.length)) + 1));
  const step = lo === hi ? 1 : (hi - lo) / k;
  const counts = Array(k).fill(0);
  values.forEach(v => { counts[Math.min(k - 1, Math.floor((v - lo) / step))]++; });
  const top = Math.max(...counts), base = H0.h + plotH + 16, bw = (W - 64) / k;
  const fmt = v => (Math.abs(v) >= 100 || Number.isInteger(v) ? Math.round(v) : +v.toFixed(1)).toLocaleString('en-US');
  counts.forEach((n, i) => {
    const h = ((plotH - 24) * n) / top, x = 32 + i * bw;
    s += `<rect x="${x + 3}" y="${base - h}" width="${bw - 6}" height="${h}" rx="4" fill="${C.light}"/>`;
    if (n) s += `<text x="${x + bw / 2}" y="${base - h - 8}" font-size="13" font-weight="700" fill="${C.ink}" text-anchor="middle">${n}</text>`;
    if (k <= 6 || i % 2 === 0) s += `<text x="${x + bw / 2}" y="${base + 20}" font-size="12" fill="${C.muted}" text-anchor="middle">${lo === hi ? fmt(lo) : `${fmt(lo + i * step)}–${fmt(lo + (i + 1) * step)}`}</text>`;
  });
  s += `<line x1="32" x2="${W - 32}" y1="${base}" y2="${base}" stroke="${C.grid}" stroke-width="2"/>`;
  if (o.median != null && lo !== hi) {
    const mx = 32 + ((o.median - lo) / (hi - lo)) * (W - 64);
    s += `<line x1="${mx}" x2="${mx}" y1="${H0.h + 4}" y2="${base}" stroke="${C.dark}" stroke-width="2" stroke-dasharray="5 4"/>`;
  }
  const u = o.unit ? ` ${o.unit}` : '';
  s += `<text x="32" y="${base + 52}" font-size="15" fill="${C.ink}">Middle answer <tspan font-weight="800">${fmt(o.median)}${esc(u)}</tspan> · average <tspan font-weight="800">${fmt(o.avg)}${esc(u)}</tspan> · from ${fmt(lo)} to ${fmt(hi)}</text>`;
  return { svg: s + '</svg>', W, H };
}

// ---- Net Promoter Score -----------------------------------------------------------------------------------------------
export function nps(r, o = {}) {
  const C = colours(o.color), W = o.W || 720, H0 = head(W, o.title, o.sub, C), H = H0.h + 290;
  let s = svgOpen(W, H, o.alt || o.title || 'Net Promoter Score') + H0.s;
  const cx = W / 2, cy = H0.h + 170, R = 130;
  const arc = (a0, a1, col) => { const p = a => `${(cx + R * Math.cos(a)).toFixed(2)} ${(cy + R * Math.sin(a)).toFixed(2)}`; return `<path d="M${p(a0)} A${R} ${R} 0 0 1 ${p(a1)}" fill="none" stroke="${col}" stroke-width="26"/>`; };
  s += arc(Math.PI, Math.PI * 1.5, '#EDB8AE') + arc(Math.PI * 1.5, Math.PI * 1.75, '#D9D7E8') + arc(Math.PI * 1.75, Math.PI * 2, '#B7DCC6');
  const score = r.score ?? 0, a = Math.PI + ((score + 100) / 200) * Math.PI;
  s += `<line x1="${cx}" y1="${cy}" x2="${(cx + (R - 30) * Math.cos(a)).toFixed(2)}" y2="${(cy + (R - 30) * Math.sin(a)).toFixed(2)}" stroke="${C.ink}" stroke-width="5" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="9" fill="${C.ink}"/>`;
  s += `<text x="${cx}" y="${cy + 52}" font-size="40" font-weight="800" fill="${C.ink}" text-anchor="middle">${r.score == null ? '–' : (score > 0 ? '+' : '') + score}</text>`;
  s += `<text x="${cx - R - 10}" y="${cy + 26}" font-size="13" fill="${C.muted}" text-anchor="middle">-100</text><text x="${cx + R + 10}" y="${cy + 26}" font-size="13" fill="${C.muted}" text-anchor="middle">+100</text>`;
  const n = r.n || 1, parts = [['Detractors (0–6)', r.detractors, '#A12622'], ['Passives (7–8)', r.passives, C.muted], ['Promoters (9–10)', r.promoters, C.yes]];
  parts.forEach(([l, v, col], i) => { s += `<text x="${W / 2 + (i - 1) * 220}" y="${cy + 96}" font-size="14" fill="${col}" font-weight="700" text-anchor="middle">${esc(l)}: ${pctOf(v, n)}%</text>`; });
  return { svg: s + '</svg>', W, H };
}

// ---- Word cloud ---------------------------------------------------------------------------------------------------------
// Placed on a spiral from the middle out, biggest first, each word kept clear of the ones already placed.
export function cloud(words, o = {}) {
  const C = colours(o.color), W = o.W || 720, H0 = head(W, o.title, o.sub, C), H = H0.h + 380;
  let s = svgOpen(W, H, o.alt || o.title || 'Word cloud') + H0.s;
  const list = words.slice(0, 80);
  if (!list.length) return { svg: s + '</svg>', W, H };
  const top = list[0].n, low = list[list.length - 1].n, placed = [];
  const cx = W / 2, cy = H0.h + 190, cols = [C.main, C.dark, C.light, C.gold, C.yes];
  list.forEach((w, i) => {
    const size = Math.round(top === low ? 34 : 15 + (Math.sqrt(w.n - low) / Math.sqrt(top - low)) * 44);
    const bw = textW(w.w, size, 700) + 8, bh = size * 1.05;
    for (let t = 0; t < 2400; t += 1) {
      const ang = t * 0.35, rad = 2.2 * Math.sqrt(t) * 3.2, x = cx + rad * Math.cos(ang) * 1.6 - bw / 2, y = cy + rad * Math.sin(ang) - bh / 2;
      if (x < 16 || y < H0.h + 8 || x + bw > W - 16 || y + bh > H - 10) continue;
      if (placed.some(p => x < p.x + p.w && x + bw > p.x && y < p.y + p.h && y + bh > p.y)) continue;
      placed.push({ x, y, w: bw, h: bh });
      s += `<text x="${(x + bw / 2).toFixed(1)}" y="${(y + bh * 0.8).toFixed(1)}" font-size="${size}" font-weight="${size > 30 ? 800 : 600}" fill="${cols[i % cols.length]}" text-anchor="middle">${esc(w.w)}</text>`;
      break;
    }
  });
  return { svg: s + '</svg>', W, H };
}

// ---- Ranked choice: how the votes moved, round by round ------------------------------------------------------------
export function rounds(rs, labels, o = {}) {
  const C = colours(o.color), W = o.W || 760, H0 = head(W, o.title, o.sub, C);
  const ids = Object.keys(rs[0]?.counts || {}), rowH = 34, colW = Math.min(150, (W - 64 - 200) / Math.max(1, rs.length));
  const H = H0.h + 48 + ids.length * rowH + 40;
  let s = svgOpen(W, H, o.alt || o.title || 'Ranked choice rounds') + H0.s;
  const total = Math.max(1, ...rs.map(r => Object.values(r.counts).reduce((a, b) => a + b, 0)));
  rs.forEach((r, j) => { s += `<text x="${232 + j * colW + colW / 2}" y="${H0.h + 30}" font-size="13" font-weight="700" fill="${C.muted}" text-anchor="middle">Round ${j + 1}</text>`; });
  const winner = rs[rs.length - 1]?.winner;
  ids.forEach((id, k) => {
    const y = H0.h + 44 + k * rowH;
    s += `<text x="32" y="${y + 20}" font-size="15" font-weight="${id === winner ? 800 : 500}" fill="${C.ink}">${esc(clip(labels[id] || id, 24))}${id === winner ? ' ★' : ''}</text>`;
    rs.forEach((r, j) => {
      const x = 232 + j * colW, v = r.counts[id];
      if (v == null) return;
      const w = ((colW - 16) * v) / total;
      s += `<rect x="${x + 8}" y="${y + 6}" width="${colW - 16}" height="20" rx="5" fill="${C.grid}"/><rect x="${x + 8}" y="${y + 6}" width="${w}" height="20" rx="5" fill="${r.out === id ? '#D56A5E' : id === winner ? C.main : C.light}"/>`;
      s += `<text x="${x + colW / 2}" y="${y + 21}" font-size="12" font-weight="700" fill="${C.ink}" text-anchor="middle">${v}</text>`;
    });
  });
  s += `<text x="32" y="${H - 14}" font-size="13" fill="${C.muted}">Each round, the choice with fewest first places is knocked out (red) and its votes move to each person's next choice.</text>`;
  return { svg: s + '</svg>', W, H };
}

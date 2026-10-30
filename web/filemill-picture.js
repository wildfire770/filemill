// Pictures made in the browser for slides and calls (docs/plans/create-ideas.md, batch 2): a chart (IK-159), a timeline
// (IK-165), a meeting background and profile photo (IK-156). Nothing is sent. SVG is built as text, so the same picture
// is the preview, the .svg and (drawn on a canvas) the .png.

const esc = t => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n2 = v => +(+v).toFixed(2);

// Company colours: the brand's main colour leads; the rest stay FileMill's (they read well beside any main colour).
export function palette(main) {
  const m = /^#[0-9a-f]{6}$/i.test(main || '') ? main : '#4B3FD6';
  return { main: m, dark: '#221E5C', light: '#8A80E6', gold: '#B07A1A', ink: '#15132E', muted: '#575573', grid: '#ECECF6', accent: '#C6F24E', series: [m, '#221E5C', '#8A80E6', '#B07A1A'], slices: [m, '#221E5C', '#8A80E6', '#B07A1A', '#575573', '#C9C5F2'] };
}

// ---- Make a chart (IK-159) -------------------------------------------------------------------------------------------
export const CHART_SIZES = { slide: [960, 540], email: [600, 380], square: [600, 600] };

// Pasted from Excel: tabs (or commas) between cells. The first row is names when it has no numbers after its first cell.
export function readTable(text) {
  const num = x => { const v = parseFloat(String(x).replace(/[$£€,%\s]/g, '')); return Number.isFinite(v) ? v : NaN; };
  const lines = String(text || '').split(/\r?\n/).map(l => (l.includes('\t') ? l.split('\t') : l.split(/[,;]/)).map(x => x.trim())).filter(r => r.length >= 2 && r[0]);
  const head = lines.length && lines[0].slice(1).every(x => isNaN(num(x))) ? lines.shift() : null;
  const data = lines.filter(r => !isNaN(num(r[1])));
  const cut = data.length > 16;
  const body = data.slice(0, 16);
  const ns = body.length ? Math.min(4, Math.max(...body.map(r => r.length - 1))) : 1;
  const series = Array.from({ length: ns }, (_, j) => (head && head[j + 1]) || (ns === 1 ? 'Value' : `Series ${j + 1}`));
  return { series, rows: body.map(r => ({ k: r[0], vals: series.map((_, j) => num(r[j + 1]) || 0) })), cut };
}

export function chart(o) {
  const P = palette(o.color), [W, H] = CHART_SIZES[o.size] || CHART_SIZES.slide;
  const { series: ser, rows: read, cut } = readTable(o.data), ns = ser.length;
  const isLine = o.type === 'line', isDonut = o.type === 'donut', isBar = o.type === 'bar';
  let rows = read;
  if (!isLine && o.sort !== 'none') rows = rows.slice().sort((a, b) => o.sort === 'desc' ? b.vals[0] - a.vals[0] : a.vals[0] - b.vals[0]);
  const cur = o.currency || '$';
  const fmtV = v => { const money = o.fmt === 'money' && !Number.isInteger(n2(v)), t = n2(v).toLocaleString('en-US', money ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {}); return o.fmt === 'pct' ? `${t}%` : o.fmt === 'money' ? (v < 0 ? `-${cur}${t.slice(1)}` : `${cur}${t}`) : t; };
  const target = o.target === '' || o.target == null || isNaN(parseFloat(o.target)) || isDonut ? null : parseFloat(o.target);
  const vmax = Math.max(1, target ?? 0, ...rows.flatMap(r => r.vals));
  const raw = vmax / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(x => x >= raw), top = Math.ceil(vmax / step) * step;
  const firsts = rows.map(r => r.vals[0]);
  const hiIdx = o.hi === 'last' ? rows.length - 1 : o.hi === 'biggest' ? firsts.indexOf(Math.max(...firsts)) : -1;
  const colour = (j, i) => isDonut ? P.slices[i % P.slices.length] : i === -1 ? (ns === 1 ? P.main : P.series[j]) : ns === 1 ? (hiIdx < 0 ? P.main : i === hiIdx ? P.dark : P.light) : P.series[j];

  // A description for screen readers, to paste as alt text.
  let alt = `${{ column: 'Column', bar: 'Bar', line: 'Line', donut: 'Donut' }[o.type] || 'Column'} chart${o.title ? `: ${o.title}` : ''}. `;
  if (rows.length) {
    ser.slice(0, isDonut ? 1 : 4).forEach((sn, j) => {
      const vs = rows.map(r => r.vals[j]), mx = Math.max(...vs), mn = Math.min(...vs);
      alt += `${ns > 1 && !isDonut ? `${sn}: highest` : 'Highest'} ${rows[vs.indexOf(mx)].k} (${fmtV(mx)}), lowest ${rows[vs.indexOf(mn)].k} (${fmtV(mn)}). `;
    });
    if (isLine && rows.length > 1) { const d = rows[rows.length - 1].vals[0] - rows[0].vals[0]; alt += `${ns > 1 ? `${ser[0]} is ` : ''}${d >= 0 ? 'up' : 'down'} ${fmtV(Math.abs(d))} from ${rows[0].k} to ${rows[rows.length - 1].k}. `; }
    if (target != null) alt += `${rows.filter(r => r.vals[0] >= target).length} of ${rows.length} reach the target of ${fmtV(target)}.`;
  }
  alt = alt.trim();

  // The chart check: what's right, and what could mislead.
  const checks = [], ok = t => checks.push({ t, ok: true }), warn = t => checks.push({ t, ok: false });
  if (!rows.length) warn('Nothing to draw yet: paste a label and at least one number on each line.');
  else {
    ok(`${rows.length} row${rows.length === 1 ? '' : 's'} and ${ns} column${ns === 1 ? '' : 's'} of numbers read${cut ? ' (16 rows at most)' : ''}.`);
    if (!isDonut && !isLine) ok('Bars start at zero, so their lengths compare fairly.');
    if (!isDonut && rows.some(r => r.vals.some(v => v < 0))) warn('Negative numbers aren’t drawn yet; they show as zero.');
    if (isLine && o.sort !== 'none') warn('Sorting is off for line charts, because the order of time matters.');
    if (isLine && rows.length < 3) warn('A line needs at least 3 points. Columns work better for two.');
    if (isDonut && ns > 1) warn(`A donut shows one column only, so ${ser.slice(1).join(' and ')} ${ns > 2 ? 'are' : 'is'} left out. Columns compare them side by side.`);
    if (isDonut && rows.length > 6) warn(`${rows.length} slices are hard to tell apart. Bars show the same thing more clearly.`);
    if (isDonut && o.fmt === 'pct') { const sum = rows.reduce((a, r) => a + r.vals[0], 0); if (Math.abs(sum - 100) > 0.5) warn(`The percentages add up to ${fmtV(sum)}, not 100%.`); }
    if (isDonut && target == null && o.target) warn('A target line doesn’t apply to a donut.');
    if (o.hi !== 'none' && ns > 1 && !isDonut) warn('Highlight works with one column of numbers. With several, each column keeps its own colour.');
    if (o.type === 'column' && rows.length > 4 && rows.some(r => r.k.length > 10)) warn('Long labels may crowd under the columns. Bars fit them better.');
    if (target != null) ok(`Target line at ${fmtV(target)}.`);
  }

  // Drawing. Title and subtitle on top, the source and company under, a legend when there are several series.
  const fs = Math.round(Math.min(W, 960) / 960 * 15 + 2), out = [], T = (x, y, t, a = {}) => out.push(`<text x="${n2(x)}" y="${n2(y)}" fill="${a.fill || P.muted}" font-size="${a.fs || fs}" font-weight="${a.fw || 400}" text-anchor="${a.a || 'middle'}"${a.b ? ` dominant-baseline="${a.b}"` : ''}>${esc(t)}</text>`);
  const headH = (o.title ? fs * 2.2 : 0) + (o.sub ? fs * 1.5 : 0) + (o.title || o.sub ? fs * 0.8 : fs * 0.5), footH = o.src || o.company ? fs * 2.4 : fs;
  if (o.title) T(fs * 1.4, fs * 2.3, o.title, { a: 'start', fill: P.ink, fs: Math.round(fs * 1.6), fw: 800 });
  if (o.sub) T(fs * 1.4, (o.title ? fs * 2.3 : 0) + fs * 1.6, o.sub, { a: 'start' });
  if (o.src) T(fs * 1.4, H - fs * 0.9, o.src, { a: 'start', fs: Math.round(fs * 0.85) });
  if (o.company) T(W - fs * 1.4, H - fs * 0.9, o.company, { a: 'end', fill: P.ink, fw: 800, fs: Math.round(fs * 0.95) });
  const cx0 = 0, cy0 = headH, cw = W, chH = H - headH - footH;
  if (!isDonut && ns > 1) {
    let lx = W - fs * 1.4;
    [...ser].reverse().forEach((sn, jr) => { const j = ns - 1 - jr, w = sn.length * fs * 0.6; T(lx, cy0 - fs * 0.2, sn, { a: 'end', fill: P.ink, fw: 600 }); lx -= w + fs * 0.4; out.push(`<rect x="${n2(lx - fs)}" y="${n2(cy0 - fs * 1.05)}" width="${fs}" height="${fs}" rx="3" fill="${colour(j, -1)}"/>`); lx -= fs * 2.2; });
  }
  if (!rows.length) T(W / 2, cy0 + chH / 2, 'Paste some numbers to see a chart');
  else if (isDonut) {
    const tot = rows.reduce((a, r) => a + Math.max(0, r.vals[0]), 0) || 1, ccx = W * 0.3, ccy = cy0 + chH / 2, R = Math.min(W * 0.22, chH * 0.44), r = R * 0.62;
    const pt = (a, rad) => `${n2(ccx + rad * Math.cos(a))} ${n2(ccy + rad * Math.sin(a))}`;
    let a0 = -Math.PI / 2;
    rows.forEach((row, i) => {
      const f = Math.max(0, row.vals[0]) / tot; if (f <= 0) return;
      const a1 = a0 + Math.min(f, 0.9999) * 2 * Math.PI, lg = a1 - a0 > Math.PI ? 1 : 0;
      out.push(`<path d="M ${pt(a0, R)} A ${n2(R)} ${n2(R)} 0 ${lg} 1 ${pt(a1, R)} L ${pt(a1, r)} A ${n2(r)} ${n2(r)} 0 ${lg} 0 ${pt(a0, r)} Z" fill="${colour(0, i)}" stroke="#FFFFFF" stroke-width="2"/>`);
      a0 = a1;
    });
    T(ccx, ccy + fs * 0.3, fmtV(tot), { fill: P.ink, fs: fs + 10, fw: 800 });
    T(ccx, ccy + fs * 1.8, 'in total');
    const lx = W * 0.58, lh = Math.min(fs * 2.4, (chH - 20) / rows.length), ly = ccy - lh * rows.length / 2 + lh / 2;
    rows.forEach((row, i) => {
      const y = ly + i * lh, pct = Math.round(Math.max(0, row.vals[0]) / tot * 100);
      out.push(`<rect x="${n2(lx)}" y="${n2(y - fs * 0.55)}" width="${n2(fs * 1.1)}" height="${n2(fs * 1.1)}" rx="3" fill="${colour(0, i)}"/>`);
      T(lx + fs * 1.8, y, row.k, { a: 'start', b: 'middle', fill: P.ink, fw: 600 });
      T(W - fs * 1.4, y, `${pct}%${o.nums ? ` · ${fmtV(row.vals[0])}` : ''}`, { a: 'end', b: 'middle' });
    });
  } else {
    const n = rows.length, ticks = [];
    for (let v = 0; v <= top + 1e-9; v += step) ticks.push(+v.toFixed(6));
    const tickW = Math.max(...ticks.map(v => fmtV(v).length)) * fs * 0.62;
    const padL = isBar ? Math.min(W * 0.32, fs * 1.6 + Math.max(...rows.map(r => r.k.length)) * fs * 0.6) : fs * 1.4 + tickW, padR = isBar ? fs * 4.5 : fs * 1.4;
    const padT = fs * 1.2, padB = isBar ? fs * 1.8 : fs * 2.6, pw = cw - padL - padR, ph = chH - padT - padB, x0 = cx0 + padL, y0 = cy0 + padT;
    if (!isBar) {
      const y = v => y0 + ph * (1 - Math.max(0, v) / top), gw = pw / n;
      ticks.forEach(v => { out.push(`<line x1="${n2(x0)}" x2="${n2(x0 + pw)}" y1="${n2(y(v))}" y2="${n2(y(v))}" stroke="${P.grid}"/>`); T(x0 - fs * 0.7, y(v), fmtV(v), { a: 'end', b: 'middle' }); });
      rows.forEach((row, i) => T(x0 + gw * (i + 0.5), y0 + ph + fs * 1.7, row.k));
      if (!isLine) {
        const inner = gw * (ns > 1 ? 0.78 : 0.62), bw = inner / ns;
        rows.forEach((row, i) => row.vals.forEach((v, j) => {
          const x = x0 + gw * i + (gw - inner) / 2 + bw * j, yy = y(v);
          out.push(`<rect x="${n2(x + (ns > 1 ? 1 : 0))}" y="${n2(yy)}" width="${n2(Math.max(1, bw - (ns > 1 ? 2 : 0)))}" height="${n2(Math.max(0, y0 + ph - yy))}" rx="3" fill="${colour(j, i)}"/>`);
          if (o.nums && (ns === 1 || n * ns <= 12)) T(x + bw / 2, yy - fs * 0.5, fmtV(v), { fill: P.ink, fw: 700 });
        }));
      } else {
        const X = i => x0 + gw * (i + 0.5);
        ser.forEach((_, j) => {
          out.push(`<polyline points="${rows.map((r, i) => `${n2(X(i))},${n2(y(r.vals[j]))}`).join(' ')}" fill="none" stroke="${colour(j, -1)}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`);
          rows.forEach((r, i) => {
            const hl = hiIdx === i && ns === 1;
            out.push(`<circle cx="${n2(X(i))}" cy="${n2(y(r.vals[j]))}" r="${hl ? 7 : 4.5}" fill="${hl ? P.dark : '#FFFFFF'}" stroke="${hl ? P.dark : colour(j, -1)}" stroke-width="2"/>`);
            if (o.nums && (ns === 1 || hl)) T(X(i), y(r.vals[j]) - fs * 0.9, fmtV(r.vals[j]), { fill: P.ink, fw: 700 });
          });
        });
      }
      if (target != null) { const ty = y(target); out.push(`<line x1="${n2(x0)}" x2="${n2(x0 + pw)}" y1="${n2(ty)}" y2="${n2(ty)}" stroke="${P.gold}" stroke-width="2" stroke-dasharray="6 5"/>`); T(x0 + pw, ty - fs * 0.5, `Target ${fmtV(target)}`, { a: 'end', fill: P.gold, fw: 700 }); }
    } else {
      const x = v => x0 + pw * Math.max(0, v) / top, gh = ph / n, inner = gh * (ns > 1 ? 0.8 : 0.64), bh = inner / ns;
      ticks.forEach(v => { out.push(`<line x1="${n2(x(v))}" x2="${n2(x(v))}" y1="${n2(y0)}" y2="${n2(y0 + ph)}" stroke="${P.grid}"/>`); T(x(v), y0 + ph + fs * 1.4, fmtV(v)); });
      rows.forEach((row, i) => {
        T(x0 - fs * 0.7, y0 + gh * (i + 0.5), row.k, { a: 'end', b: 'middle', fill: P.ink, fw: 600 });
        row.vals.forEach((v, j) => {
          const yy = y0 + gh * i + (gh - inner) / 2 + bh * j;
          out.push(`<rect x="${n2(x0)}" y="${n2(yy + (ns > 1 ? 1 : 0))}" width="${n2(Math.max(0, x(v) - x0))}" height="${n2(Math.max(1, bh - (ns > 1 ? 2 : 0)))}" rx="3" fill="${colour(j, i)}"/>`);
          if (o.nums && (ns === 1 || n * ns <= 12)) T(x(v) + fs * 0.5, yy + bh / 2, fmtV(v), { a: 'start', b: 'middle', fill: P.ink, fw: 700 });
        });
      });
      if (target != null) { const tx = x(target); out.push(`<line x1="${n2(tx)}" x2="${n2(tx)}" y1="${n2(y0)}" y2="${n2(y0 + ph)}" stroke="${P.gold}" stroke-width="2" stroke-dasharray="6 5"/>`); T(tx, y0 - fs * 0.4, `Target ${fmtV(target)}`, { fill: P.gold, fw: 700 }); }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(alt)}" font-family="Sora, system-ui, sans-serif"><rect width="${W}" height="${H}" fill="#FFFFFF"/>${out.join('')}</svg>`;
  return { svg, alt, checks, rows, series: ser, W, H };
}

// ---- Make a timeline (IK-165) ----------------------------------------------------------------------------------------
const pd = t => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(t).trim()); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; };
const fmtD = t => new Date(t).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
const wrap = (t, max) => { const words = String(t).split(/\s+/), lines = ['']; words.forEach(w => { const l = lines[lines.length - 1]; if (l && (l + ' ' + w).length > max) lines.push(w); else lines[lines.length - 1] = l ? `${l} ${w}` : w; }); return lines.slice(0, 2); };

export function timeline(o) {
  const P = palette(o.color), W = 960, H = 540, today = o.todayMs ?? Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
  const isPh = o.mode === 'phases';
  const ms = String(o.data || '').split('\n').map(l => l.split(',')).filter(r => r.length >= 2 && !isNaN(pd(r[0]))).map(r => ({ t: pd(r[0]), label: r.slice(1).join(',').trim() })).sort((a, b) => a.t - b.t).slice(0, 10);
  const ph = String(o.phases || '').split('\n').map(l => l.split(',')).filter(r => r.length >= 3 && !isNaN(pd(r[1])) && !isNaN(pd(r[2])) && pd(r[2]) >= pd(r[1])).map(r => ({ label: r[0].trim(), a: pd(r[1]), b: pd(r[2]) })).slice(0, 8);
  const pts = isPh ? ph.flatMap(x => [x.a, x.b]) : ms.map(m => m.t);
  let t0 = pts.length ? Math.min(...pts) : today, t1 = pts.length ? Math.max(...pts) : today + 864e5 * 90;
  if (t1 - t0 < 864e5 * 30) t1 = t0 + 864e5 * 30;
  const padL = 60, padR = 60, pos = t => padL + (t - t0) / (t1 - t0) * (W - padL - padR);
  const out = [], T = (x, y, t, a = {}) => out.push(`<text x="${n2(x)}" y="${n2(y)}" fill="${a.fill || P.muted}" font-size="${a.fs || 14}" font-weight="${a.fw || 400}" text-anchor="${a.a || 'middle'}">${esc(t)}</text>`);
  if (o.title) T(40, 62, o.title, { a: 'start', fill: P.ink, fs: 28, fw: 800 });
  if (o.company) T(W - 40, H - 24, o.company, { a: 'end', fill: P.ink, fw: 800 });
  const count = isPh ? ph.length : ms.length, done = isPh ? ph.filter(x => x.b <= today).length : ms.filter(m => m.t < today).length;
  if (!count) T(W / 2, H / 2, isPh ? 'Type a phase, its start and its end on each line' : 'Type a date and a milestone on each line');
  // Month ticks: every month, or every second or third when there are many.
  const ticks = [];
  { const d0 = new Date(t0); let mt = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 1); while (mt <= t1) { const dd = new Date(mt); ticks.push([mt, dd.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short' }) + (dd.getUTCMonth() === 0 ? ` ${dd.getUTCFullYear()}` : '')]); mt = Date.UTC(dd.getUTCFullYear(), dd.getUTCMonth() + 1, 1); } }
  const every = ticks.length > 8 ? 3 : ticks.length > 4 ? 2 : 1;
  const axisY = isPh ? H - 96 : H / 2 + 20;
  if (count) {
    out.push(`<line x1="${padL}" x2="${W - padR}" y1="${axisY}" y2="${axisY}" stroke="${P.grid}" stroke-width="${isPh ? 1 : 4}" stroke-linecap="round"/>`);
    ticks.forEach(([t, label], i) => { if (i % every) return; out.push(`<line x1="${n2(pos(t))}" x2="${n2(pos(t))}" y1="${isPh ? 100 : axisY - 6}" y2="${axisY + 6}" stroke="${P.grid}"/>`); T(pos(t), axisY + 26, label, { fs: 13 }); });
  }
  if (o.today && today >= t0 && today <= t1 && count) {
    const x = pos(today);
    out.push(`<line x1="${n2(x)}" x2="${n2(x)}" y1="${isPh ? 92 : axisY - 150}" y2="${axisY + 8}" stroke="${P.gold}" stroke-width="2" stroke-dasharray="5 4"/>`);
    T(x, isPh ? 86 : axisY - 158, 'Today', { fill: P.gold, fw: 700, fs: 13 });
  }
  if (!isPh) ms.forEach((m, i) => {
    const x = pos(m.t), up = i % 2 === 0, past = o.today && m.t < today;
    out.push(`<circle cx="${n2(x)}" cy="${axisY}" r="9" fill="${past ? P.light : '#FFFFFF'}" stroke="${past ? P.light : P.main}" stroke-width="3"/>`);
    const lines = wrap(m.label, 18), base = up ? axisY - 36 - (lines.length - 1) * 18 : axisY + 54, ink = past ? P.muted : P.ink;
    const a = x < padL + 60 ? 'start' : x > W - padR - 60 ? 'end' : 'middle';
    T(x, up ? base - 22 : base, fmtD(m.t), { a, fs: 13 });
    lines.forEach((l, k) => T(x, (up ? base : base + 22) + k * 18, l, { a, fill: ink, fw: 700, fs: 15 }));
  });
  else {
    const rowH = Math.min(46, (axisY - 120) / Math.max(1, ph.length));
    ph.forEach((x, i) => {
      const k = !o.today ? 'now' : x.b <= today ? 'done' : x.a <= today ? 'now' : 'next', y = 110 + i * rowH, w = Math.max(6, pos(x.b) - pos(x.a));
      out.push(`<rect x="${n2(pos(x.a))}" y="${n2(y)}" width="${n2(w)}" height="${n2(rowH - 10)}" rx="8" fill="${k === 'done' ? P.light : k === 'now' ? P.main : '#FFFFFF'}"${k === 'next' ? ` stroke="${P.main}" stroke-width="2"` : ''}/>`);
      // The label goes inside the bar when it fits, else to its right, else to its left, so it never leaves the picture.
      const label = `${x.label} · ${fmtD(x.a)} – ${fmtD(x.b)}`, lw = label.length * 7.6, inside = w > lw + 20, ty = y + (rowH - 10) / 2 + 5;
      if (inside) T(pos(x.a) + 12, ty, label, { a: 'start', fill: k !== 'next' ? '#FFFFFF' : P.ink, fw: 700 });
      else if (pos(x.b) + 10 + lw < W - 16) T(pos(x.b) + 10, ty, label, { a: 'start', fill: P.ink, fw: 700 });
      else T(pos(x.a) - 10, ty, label, { a: 'end', fill: P.ink, fw: 700 });
    });
  }
  if (o.today && count) {
    const lx = 40, ly = H - 30;
    const key = isPh ? [['Done', P.light, 'fill'], ['Now', P.main, 'fill'], ['Next', P.main, 'ring']] : [['Done', P.light, 'fill'], ['To come', P.main, 'ring']];
    let x = lx; key.forEach(([t, c, kind]) => { out.push(`<rect x="${x}" y="${ly - 11}" width="14" height="14" rx="4" fill="${kind === 'fill' ? c : '#FFFFFF'}" stroke="${c}" stroke-width="2"/>`); T(x + 22, ly, t, { a: 'start', fs: 13 }); x += 22 + t.length * 8 + 20; });
  }
  const alt = !count ? 'An empty timeline.' : isPh ? `Timeline${o.title ? `: ${o.title}` : ''}. ${ph.map(x => `${x.label}, ${fmtD(x.a)} to ${fmtD(x.b)}`).join('; ')}.` : `Timeline${o.title ? `: ${o.title}` : ''}. ${ms.map(m => `${fmtD(m.t)}, ${m.label}`).join('; ')}.`;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(alt)}" font-family="Sora, system-ui, sans-serif"><rect width="${W}" height="${H}" fill="#FFFFFF"/>${out.join('')}</svg>`, alt, count, done, W, H };
}

// ---- Saving pictures ------------------------------------------------------------------------------------------------
// Saved SVGs carry Sora inside them, so they look the same in PowerPoint or a browser without the font installed.
let fontCss = null;
async function embeddedFonts() {
  if (fontCss) return fontCss;
  const faces = await Promise.all([400, 600, 700, 800].map(async w => {
    try {
      const b = await (await fetch(new URL(`./fonts/sora-latin-${w}-normal.woff2`, import.meta.url))).arrayBuffer();
      let s = ''; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return `@font-face{font-family:Sora;font-weight:${w};src:url(data:font/woff2;base64,${btoa(s)}) format("woff2")}`;
    } catch (e) { return ''; }
  }));
  return (fontCss = faces.join(''));
}
export async function svgFile(svg) { const css = await embeddedFonts(); return svg.replace(/(<svg[^>]*>)/, `$1<style>${css}</style>`); }

// A PNG at twice the size, for slides and email.
export async function pngOf(svg, W, H, scale = 2) {
  const full = await svgFile(svg), img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(full)}`;
  await img.decode();
  const c = document.createElement('canvas'); c.width = W * scale; c.height = H * scale;
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/png'));
}

// ---- Meeting background and profile photo (IK-156) -------------------------------------------------------------------
// Drawn on a canvas at Teams' size. Others see the background un-mirrored, so the preview shows it the way they do.
export async function background(canvas, o) {
  const W = 1920, H = 1080, x = canvas.getContext('2d'), P = palette(o.color);
  canvas.width = W; canvas.height = H;
  await Promise.all(['800 80px Sora', '400 40px Sora'].map(f => document.fonts && document.fonts.load(f).catch(() => null)));
  x.fillStyle = o.band || P.dark; x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(255,255,255,.05)'; x.beginPath(); x.arc(W * 0.5, H * 1.05, H * 0.62, Math.PI, 0); x.fill();
  x.fillStyle = P.accent; x.fillRect(0, H - 14, W, 14);
  if (o.logo) { const r = Math.min(220 / o.logo.width, 120 / o.logo.height); x.drawImage(o.logo, W - 96 - o.logo.width * r, 84, o.logo.width * r, o.logo.height * r); }
  else if (o.company) { x.fillStyle = '#FFFFFF'; x.font = '800 54px Sora, system-ui, sans-serif'; x.textAlign = 'right'; x.fillText(o.company, W - 96, 140); }
  const left = o.side !== 'right', tx = left ? 110 : W - 110;
  x.textAlign = left ? 'left' : 'right';
  if (o.name) { x.fillStyle = '#FFFFFF'; x.font = '800 76px Sora, system-ui, sans-serif'; x.fillText(o.name, tx, H - 150, 760); }
  if (o.role) { x.fillStyle = '#CFCCF2'; x.font = '400 40px Sora, system-ui, sans-serif'; x.fillText(o.role, tx, H - 90, 760); }
}

export const initials = name => String(name || '').trim().split(/\s+/).map(w => w[0] || '').slice(0, 2).join('').toUpperCase();

// A round profile picture: the photo cropped to a circle (centre), or initials, in the company's rings.
export async function profile(canvas, o) {
  const S = 800, x = canvas.getContext('2d'), P = palette(o.color);
  canvas.width = canvas.height = S;
  x.clearRect(0, 0, S, S);
  x.fillStyle = o.band || P.dark; x.beginPath(); x.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); x.fill();
  x.fillStyle = P.accent; x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 34, 0, Math.PI * 2); x.fill();
  x.save(); x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 64, 0, Math.PI * 2); x.clip();
  if (o.photo) { const p = o.photo, k = Math.max(S / p.width, S / p.height); x.drawImage(p, (S - p.width * k) / 2, (S - p.height * k) / 2, p.width * k, p.height * k); }
  else { x.fillStyle = '#E6E3FB'; x.fillRect(0, 0, S, S); await (document.fonts ? document.fonts.load('800 200px Sora').catch(() => null) : null); x.fillStyle = P.main; x.font = '800 220px Sora, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(initials(o.name) || '?', S / 2, S / 2 + 10); }
  x.restore();
}

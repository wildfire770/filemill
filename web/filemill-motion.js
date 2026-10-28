// Motion (FM-120, Claude Design "FileMill Motion Pass"). Durations and easings come from the CSS tokens, so under
// prefers-reduced-motion (tokens set to 0) everything here is skipped too. No library: View Transitions where the
// browser has them, and FLIP with the Web Animations API.
const root = document.documentElement;
const tok = n => getComputedStyle(root).getPropertyValue(n).trim();
export const ms = n => parseFloat(tok(n)) || 0;

// A whole-view change (workspace open/close, theme): the browser cross-fades or morphs between the two states.
// `update` must finish the DOM change before it resolves. Browsers without View Transitions just update.
export function swap(update, type = '') {
  if (!document.startViewTransition || !ms('--dur-3')) return Promise.resolve(update());
  root.dataset.vt = type;
  const t = document.startViewTransition(update);
  t.finished.finally(() => { delete root.dataset.vt; });
  return t.updateCallbackDone;
}

// Measure the items (each with data-k), change the DOM, then play every item from where it was to where it is.
// New items rise in; items that moved slide. Never blocks input: animations don't hold up clicks.
export async function flip(box, sel, update) {
  if (!box || !ms('--dur-3')) return update();
  const first = new Map([...box.querySelectorAll(sel)].map(el => [el.dataset.k, el.getBoundingClientRect()]));
  await update();
  const d = ms('--dur-3'), enter = ms('--dur-2');
  let n = 0;
  for (const el of box.querySelectorAll(sel)) {
    const a = first.get(el.dataset.k), b = el.getBoundingClientRect();
    if (!a) { el.animate([{ opacity: 0, transform: 'translateY(6px)' }, {}], { duration: enter, easing: tok('--ease-enter'), delay: Math.min(n++, 5) * 30, fill: 'backwards' }); continue; }
    const dx = a.left - b.left, dy = a.top - b.top;
    if (Math.abs(dx) + Math.abs(dy) >= 0.5) el.animate([{ transform: `translate(${dx}px,${dy}px)` }, {}], { duration: d, easing: tok('--ease-move') });
  }
}

// An item leaving: it fades and shrinks a little, then `update` removes it and the rest close the gap (FLIP).
export async function leave(el, box, sel, update) {
  if (!el || !ms('--dur-1')) return update();
  el.inert = true;
  await el.animate([{}, { opacity: 0, transform: 'scale(.98)' }], { duration: ms('--dur-1'), easing: tok('--ease-exit'), fill: 'forwards' }).finished.catch(() => {});
  return flip(box, sel, update);
}

// Zoom: the real size changes at once (so scrolling and pointer maths stay exact); this plays it from the old size.
export function grow(el, from) {
  if (!el || !from || !ms('--dur-2')) return;
  const to = el.getBoundingClientRect().width;
  if (!to || Math.abs(to - from) < 1) return;
  el.animate([{ transform: `scale(${from / to})` }, {}], { duration: ms('--dur-2'), easing: tok('--ease-move') });
}

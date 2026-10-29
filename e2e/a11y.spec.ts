import { test, expect, Page } from '@playwright/test';
import path from 'node:path';

// Accessibility checks (FM-110) for the WCAG 2.2 AA rules a script can test reliably. Run on the main screens in both
// themes. Manual checks (screen readers, meaning, zoom by hand) are in docs/accessibility.md.

const fx = (name: string) => path.join(__dirname, '../tests/fixtures', name);

type Problem = string;

async function audit(page: Page): Promise<Problem[]> {
  // Measure colours at rest: switch transitions off so nothing is caught mid-fade.
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
  return page.evaluate(() => {
    const out: string[] = [];
    const visible = (el: Element) => { const r = (el as HTMLElement).getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    const describe = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''} "${(el.textContent || '').trim().slice(0, 30)}"`;
    const nameOf = (el: Element): string => {
      const by = el.getAttribute('aria-labelledby');
      if (by) return by.split(' ').map(id => (document.getElementById(id)?.textContent || '')).join(' ').trim();
      const label = el.getAttribute('aria-label'); if (label) return label.trim();
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
        if (el.labels && el.labels.length) return [...el.labels].map(l => l.textContent || '').join(' ').trim();
        return (el.getAttribute('title') || el.getAttribute('placeholder') || '').trim();
      }
      const alt = [...el.querySelectorAll('img[alt]')].map(i => i.getAttribute('alt')).join(' ');
      return ((el.textContent || '') + ' ' + alt + ' ' + (el.getAttribute('title') || '')).trim();
    };
    // 1. Page language and title.
    if (!document.documentElement.lang) out.push('html has no lang');
    if (!document.title.trim()) out.push('page has no title');
    // 2. Every control has an accessible name.
    for (const el of document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=option], [role=combobox], [role=switch]')) {
      if (!visible(el) && !(el instanceof HTMLInputElement && el.type === 'file')) continue;
      if (el instanceof HTMLInputElement && el.type === 'file' && !visible(el)) continue; // the visible button opens it
      if (!nameOf(el)) out.push(`no accessible name: ${describe(el)}`);
    }
    // 3. Images say what they are, or that they're decoration (alt="").
    for (const img of document.querySelectorAll('img')) if (!img.hasAttribute('alt')) out.push(`img without alt: ${img.getAttribute('src')?.slice(0, 40)}`);
    // 4. One h1, and headings don't skip a level.
    const hs = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(visible);
    if (hs.filter(h => h.tagName === 'H1').length !== 1) out.push(`${hs.filter(h => h.tagName === 'H1').length} h1 elements`);
    let last = 0;
    for (const h of hs) { const lv = +h.tagName[1]; if (last && lv > last + 1) out.push(`heading skips from h${last} to h${lv}: "${h.textContent!.trim().slice(0, 30)}"`); last = lv; }
    // 5. No positive tabindex, no duplicate ids.
    for (const el of document.querySelectorAll('[tabindex]')) if (+el.getAttribute('tabindex')! > 0) out.push(`positive tabindex: ${describe(el)}`);
    const ids = new Map<string, number>(); for (const el of document.querySelectorAll('[id]')) ids.set(el.id, (ids.get(el.id) || 0) + 1);
    for (const [id, n] of ids) if (n > 1) out.push(`duplicate id: ${id}`);
    // 6. Text contrast on solid backgrounds (4.5:1; 3:1 for large text). Text over pictures or gradients is skipped.
    const rgb = (c: string) => { const m = c.match(/[\d.]+/g); return m ? m.map(Number) : [0, 0, 0, 0]; };
    const lum = ([r, g, b]: number[]) => { const f = (v: number) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
    const blend = (top: number[], under: number[]) => { const a = top[3] ?? 1; return [0, 1, 2].map(i => top[i] * a + under[i] * (1 - a)); };
    const background = (el: Element | null): number[] | null => {
      const layers: number[][] = [];
      for (let e = el; e; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.backgroundImage !== 'none' || s.filter !== 'none' || +s.opacity < 1) return null;
        const c = rgb(s.backgroundColor); if (c.length < 4) c.push(1);
        if (c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
      }
      let base = [255, 255, 255];
      for (let i = layers.length - 1; i >= 0; i--) base = blend(layers[i], base);
      return base;
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    while (walker.nextNode()) {
      const t = walker.currentNode as Text, el = t.parentElement;
      if (!el || seen.has(el) || !t.textContent!.trim() || !visible(el)) continue;
      seen.add(el);
      if (el.closest('[aria-hidden="true"], .is-off, :disabled, [aria-disabled="true"], .overlay')) continue; // decoration and disabled controls are exempt
      // A pressed segmented button's background is the sliding highlight (.seg-thumb) behind it, not its own.
      const pressed = el.closest('[aria-pressed="true"]'), thumb = pressed && pressed.parentElement && pressed.parentElement.querySelector(':scope > .seg-thumb');
      const s = getComputedStyle(el), bg = thumb ? background(thumb) : background(el); if (!bg) continue;
      const fg = blend(rgb(s.color).length < 4 ? [...rgb(s.color), 1] : rgb(s.color), bg);
      const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x), ratio = (a + .05) / (b + .05);
      const size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.66 && +s.fontWeight >= 700);
      if (ratio < (large ? 3 : 4.5) - 0.05) out.push(`contrast ${ratio.toFixed(2)}:1 on ${describe(el)}`);
    }
    return out;
  });
}

// Tab through the page: every stop must show a visible focus indicator.
async function focusRings(page: Page, stops = 40): Promise<Problem[]> {
  const out: string[] = [];
  await page.locator('body').focus();
  for (let i = 0; i < stops; i++) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      const ring = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== 'none');
      return ring ? '' : `${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)}"`;
    });
    if (r) out.push(`no visible focus: ${r}`);
  }
  return [...new Set(out)];
}

test.describe('app', () => {
  test('home page', async ({ page }) => {
    await page.goto('/?#edit');
    await expect(page.locator('footer')).toContainText('Working on the FileMill server');
    expect(await audit(page)).toEqual([]);
    expect(await focusRings(page)).toEqual([]);
  });

  test('convert and edit steps, and results', async ({ page }) => {
    await page.goto('/?#edit');
    await page.locator('input[type=file]').setInputFiles([fx('photo_rotated.jpg')]);
    await page.getByRole('button', { name: 'Next: choose what to do' }).click();
    expect(await audit(page)).toEqual([]);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    for (const tool of ['Crop & rotate', 'Cut out', 'Adjust photo', 'Rename files']) {
      await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: new RegExp(`^${tool.replace(/[&]/g, '\\$&')}`) }).click();
      expect(await audit(page), tool).toEqual([]);
    }
    await page.getByRole('button', { name: 'Convert format' }).click();
    await page.getByRole('button', { name: /^PNG/ }).click();
    await page.getByRole('button', { name: 'Convert 1 file to PNG' }).click();
    await expect(page.locator('.job-title')).toHaveText('photo_rotated.png');
    expect(await audit(page)).toEqual([]);
  });

  test('PDF tools', async ({ page }) => {
    await page.goto('/?#edit');
    await page.locator('input[type=file]').setInputFiles([fx('agreement.pdf')]);
    await page.getByRole('button', { name: 'Next: choose what to do' }).click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    for (const tool of ['PDF pages', 'Split PDF', 'Protect PDF', 'Redact PDF', 'Compress PDF', 'Sign a PDF']) {
      await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: new RegExp(`^${tool}`) }).click();
      expect(await audit(page), tool).toEqual([]);
    }
    // Hands-on tools open in the workspace (FM-118).
    for (const tool of ['Redact PDF', 'PDF pages']) {
      await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: new RegExp(`^${tool}`) }).click();
      await page.getByRole('button', { name: 'Open the editor' }).click();
      await page.waitForFunction(() => !document.documentElement.dataset.vt); // the card has finished growing into the workspace
      await expect(page.getByRole('region', { name: `${tool} editor` })).toBeVisible();
      await expect(page.locator(tool === 'Redact PDF' ? '.rd-page img' : '.pg img').first()).toBeVisible();
      expect(await audit(page), `${tool} editor`).toEqual([]);
      await page.getByRole('button', { name: 'Back to FileMill' }).click();
    }
  });

  test('search', async ({ page }) => {
    await page.goto('/?#edit');
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox').fill('pdf');
    expect(await audit(page)).toEqual([]);
  });
});

test.describe('product page', () => {
  test('/about/', async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop-light', 'single colour scheme');
    await page.goto('/about/');
    await page.locator('#route').scrollIntoViewIfNeeded();
    await page.waitForTimeout(2500); // let the trips finish (stops are faded on purpose until then)
    expect(await audit(page)).toEqual([]);
    expect(await focusRings(page, 50)).toEqual([]);
  });
});

test.describe('sign-in and admin', () => {
  test.use({ baseURL: 'http://localhost:8767' });
  test('sign-in, then the admin views', async ({ page }) => {
    await page.goto('/?#edit');
    expect(await audit(page)).toEqual([]);
    await page.getByLabel('Your name').fill(`A11y ${test.info().project.name}`);
    await page.getByLabel('Trial password').fill('admin-2026');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.locator('.who').click();
    expect(await audit(page)).toEqual([]);
    await page.locator('.who-menu').getByRole('button', { name: 'Usage and audit log' }).click();
    await expect(page.getByRole('heading', { name: 'Usage' })).toBeVisible();
    expect(await audit(page)).toEqual([]);
    for (const tab of ['Audit log', 'Branding', 'Settings', 'Your jobs']) {
      await page.getByRole('group', { name: 'Activity' }).getByRole('button', { name: tab }).click();
      await expect(page.locator('.activity')).not.toContainText('Loading…');
      expect(await audit(page), tab).toEqual([]);
    }
  });
});

// FM-114: the Content-Security-Policy mustn't block anything the page needs.
test('no Content-Security-Policy violations on the main screens', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', m => { if (/Content.Security.Policy|Refused to/i.test(m.text())) violations.push(m.text()); });
  await page.goto('/?#edit');
  await page.locator('input[type=file]').setInputFiles([fx('photo_rotated.jpg')]);
  await page.getByRole('button', { name: 'Next: choose what to do' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /^Adjust photo/ }).click();
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /^Cut out/ }).click();
  await page.goto('/about/');
  await page.getByRole('button', { name: 'logo.png' }).click();
  await page.getByRole('button', { name: /^Convert to/ }).click();
  await expect(page.locator('[data-result-name]')).toBeVisible();
  expect(violations).toEqual([]);
});

// Motion (FM-120): with reduced motion on, nothing is still moving a moment after each of these.
test('reduced motion: nothing keeps moving', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop-light', 'one run is enough');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const running = () => page.evaluate(async () => { await new Promise(r => setTimeout(r, 50)); return document.getAnimations().filter(a => a.playState === 'running').length; });
  await page.goto('/?#edit');
  await page.locator('input[type=file]').setInputFiles([fx('logo_padded.png'), fx('photo_rotated.jpg')]);
  await expect(page.locator('.file')).toHaveCount(2);
  expect(await running(), 'files added').toBe(0);
  await page.getByRole('button', { name: 'Remove logo_padded.png' }).click();
  await expect(page.locator('.file')).toHaveCount(1);
  expect(await running(), 'a file removed').toBe(0);
  await page.getByRole('button', { name: 'Next: choose what to do' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Crop & rotate/ }).click();
  await page.getByRole('button', { name: 'Open the editor' }).click();
  await expect(page.getByRole('heading', { name: 'Crop & rotate', level: 1 })).toBeVisible();
  expect(await running(), 'workspace opened').toBe(0);
  await page.getByRole('button', { name: 'Crop 1 file' }).click();
  await expect(page.locator('.job-title')).toHaveText('photo_rotated_cropped.jpg');
  expect(await running(), 'job finished').toBe(0);
});

test('motion plays when reduced motion is off: files leave, pages slide', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop-light', 'one run is enough');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const moving = () => page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length);
  await page.goto('/?#edit');
  await page.locator('input[type=file]').setInputFiles([fx('two_pages.pdf'), fx('logo_padded.png')]);
  await expect(page.locator('.file')).toHaveCount(2);
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Remove logo_padded.png' }).click();
  expect(await moving(), 'a file leaving').toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Next: choose what to do' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /^PDF pages/ }).click();
  await page.getByRole('button', { name: 'Open the editor' }).click();
  await page.waitForFunction(() => !document.documentElement.dataset.vt);
  await page.locator('.pg').first().click();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Move later' }).click();
  expect(await moving(), 'pages sliding').toBeGreaterThan(0);
});

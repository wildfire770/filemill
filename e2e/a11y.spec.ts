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

// Edit (FM-124): back to the tool grid from a tool page or the workspace, then open a tool.
async function toTool(page: Page, name: string) {
  await page.waitForFunction(() => !document.documentElement.dataset.vt);
  const back = page.getByRole('button', { name: 'Back to FileMill' }).first();
  if (await back.isVisible()) { await back.click(); await page.waitForFunction(() => !document.documentElement.dataset.vt); }
  const all = page.getByRole('button', { name: 'All Edit tools' });
  if (await all.isVisible()) await all.click();
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: new RegExp(`^${name.replace(/[&]/g, '\\$&')}`) }).click();
  await page.waitForFunction(() => !document.documentElement.dataset.vt);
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
    expect(await audit(page)).toEqual([]);
    for (const tool of ['Crop & rotate', 'Cut out', 'Adjust photo', 'Rename files']) {
      await toTool(page, tool);
      expect(await audit(page), tool).toEqual([]);
    }
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
    await page.getByRole('radio', { name: /^PNG/ }).click();
    await page.getByRole('button', { name: /^Turn .* into PNG$/ }).click();
    await expect(page.locator('.job-title')).toHaveText('photo_rotated.png');
    expect(await audit(page)).toEqual([]);
  });

  test('PDF tools', async ({ page }) => {
    await page.goto('/?#edit');
    await page.locator('input[type=file]').setInputFiles([fx('agreement.pdf')]);
    for (const tool of ['PDF pages', 'Split PDF', 'Protect PDF', 'Redact PDF', 'Compress PDF', 'Sign a PDF']) {
      await toTool(page, tool);
      expect(await audit(page), tool).toEqual([]);
    }
    // Hands-on tools open in the workspace (FM-118).
    for (const tool of ['Redact PDF', 'PDF pages']) {
      await toTool(page, tool);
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
    await page.locator('.who-menu').getByRole('button', { name: 'Admin' }).click();
    await expect(page.getByRole('heading', { name: 'Overview', level: 2 })).toBeVisible();
    expect(await audit(page)).toEqual([]);
    for (const tab of ['Tools & formats', 'Files & privacy', 'People & limits', 'AI assistants', 'Branding', 'Usage & savings', 'Polls & secret links', 'Audit log']) {
      await page.getByRole('navigation', { name: 'Admin sections' }).getByRole('button', { name: tab }).click();
      await expect(page.getByRole('heading', { name: tab, level: 2 })).toBeVisible();
      await expect(page.locator('.adm-main')).not.toContainText('Loading…');
      expect(await audit(page), tab).toEqual([]);
    }
  });
});

test('polls and secret links: every screen', async ({ page, browser }) => {
  // Polls (FM-141): the list and starters, the builder with every kind of question, a poll's results and present mode.
  await page.goto('/#create-poll');
  await expect(page.getByRole('heading', { name: 'Start a poll or form' })).toBeVisible();
  expect(await audit(page), 'polls home').toEqual([]);
  await page.getByRole('button', { name: /Team pulse/ }).click();
  for (const t of ['Find a date', 'Put in order', 'A number', 'Word cloud']) {
    await page.getByRole('button', { name: /^Add a question/ }).click();
    await page.getByRole('button', { name: new RegExp(`^${t}`) }).click();
    await page.locator('.pl-q-title').last().fill(`About ${t}`);
  }
  await page.locator('.pl-qed').nth(4).getByLabel('Choice 1', { exact: true }).fill('A');
  await page.locator('.pl-qed').nth(4).getByLabel('Choice 2', { exact: true }).fill('B');
  expect(await audit(page), 'poll builder').toEqual([]);
  await page.getByRole('radio', { name: 'Everyone sees' }).click();
  await page.getByRole('button', { name: 'Publish and get the link' }).click();
  await expect(page.getByRole('tab', { name: 'Share' })).toHaveAttribute('aria-selected', 'true');
  expect(await audit(page), 'poll share').toEqual([]);
  await page.getByRole('tab', { name: 'Answer it' }).click();
  expect(await audit(page), 'poll form').toEqual([]);
  await page.getByRole('tab', { name: 'Results' }).click();
  expect(await audit(page), 'poll results').toEqual([]);
  await page.getByRole('button', { name: 'Present' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await audit(page), 'present mode').toEqual([]);
  await page.keyboard.press('Escape');
  // Secret links (FM-142): making one, and opening it.
  await page.goto('/#create-secret');
  await expect(page.getByRole('heading', { name: 'How it stays secret' })).toBeVisible();
  expect(await audit(page), 'secret: make').toEqual([]);
  await page.getByLabel('The secret to share').fill('a11y check');
  await page.getByPlaceholder('They type it to open the link').fill('pass-phrase');
  await page.getByRole('button', { name: 'Make the secret link' }).click();
  const link = await page.getByLabel('The secret link').inputValue();
  expect(await audit(page), 'secret: made').toEqual([]);
  const reader = await (await browser.newContext({ colorScheme: test.info().project.name.includes('dark') ? 'dark' : 'light' })).newPage();
  await reader.goto(link);
  await expect(reader.getByRole('button', { name: 'Show the secret' })).toBeVisible();
  expect(await audit(reader), 'secret: ask').toEqual([]);
  await reader.getByLabel('Passphrase').fill('pass-phrase');
  await reader.getByRole('button', { name: 'Show the secret' }).click();
  await expect(reader.locator('.sl-secret')).toBeVisible();
  expect(await audit(reader), 'secret: shown').toEqual([]);
});

// FM-114: the Content-Security-Policy mustn't block anything the page needs.
test('no Content-Security-Policy violations on the main screens', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', m => { if (/Content.Security.Policy|Refused to/i.test(m.text())) violations.push(m.text()); });
  await page.goto('/?#edit');
  await page.locator('input[type=file]').setInputFiles([fx('photo_rotated.jpg')]);
  await toTool(page, 'Adjust photo');
  await toTool(page, 'Cut out');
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
  await page.goto('/?');
  await page.locator('input[type=file]').setInputFiles([fx('logo_padded.png'), fx('photo_rotated.jpg')]);
  await expect(page.locator('.file')).toHaveCount(2);
  expect(await running(), 'files added').toBe(0);
  await page.getByRole('button', { name: 'Remove logo_padded.png' }).click();
  await expect(page.locator('.file')).toHaveCount(1);
  expect(await running(), 'a file removed').toBe(0);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Edit' }).click();
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Crop & rotate/ }).click();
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
  await page.goto('/?');
  await page.locator('input[type=file]').setInputFiles([fx('two_pages.pdf'), fx('logo_padded.png')]);
  await expect(page.locator('.file')).toHaveCount(2);
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Remove logo_padded.png' }).click();
  expect(await moving(), 'a file leaving').toBeGreaterThan(0);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Edit' }).click();
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /^PDF pages/ }).click();
  await page.waitForFunction(() => !document.documentElement.dataset.vt);
  await page.locator('.pg').first().click();
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Move later' }).click();
  expect(await moving(), 'pages sliding').toBeGreaterThan(0);
});

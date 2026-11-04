import { test, expect, Page } from '@playwright/test';

// The product page at /about/ (design: FileMill Product Landing D2). Desktop only; one theme (the page is always light).
test.beforeEach(() => { test.skip(test.info().project.name !== 'desktop-light', 'the product page has a single colour scheme'); });

async function layoutProblems(page: Page) {
  return page.evaluate(() => ({
    sideways: document.documentElement.scrollWidth > window.innerWidth,
    clipped: [...document.querySelectorAll('button, a')]
      .filter(el => (el as HTMLElement).offsetParent && el.scrollWidth > el.clientWidth + 1)
      .map(el => el.textContent!.trim()),
  }));
}

test('the product page loads at /about/, and /about redirects there', async ({ page }) => {
  await page.goto('/about');
  await expect(page).toHaveURL(/\/about\/$/);
  await expect(page).toHaveTitle('About FileMill · file tools your IT team runs');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The converter IT can say yes to.');
  await page.screenshot({ path: 'screenshots/landing-1440.png', fullPage: true, animations: 'disabled' });
});

for (const [w, h] of [[1366, 768], [1440, 900], [1920, 1080], [1024, 768], [720, 450]]) {
  test(`product page at ${w}×${h}: no sideways scrolling or clipped buttons`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/about/');
    expect(await layoutProblems(page)).toEqual({ sideways: false, clipped: [] });
    if (w >= 1366) await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
  });
}

test('the live demo converts a sample in the browser and uploads nothing', async ({ page }) => {
  const posts: string[] = [];
  page.on('request', r => { if (r.method() !== 'GET') posts.push(r.url()); });
  await page.goto('/about/');
  await page.getByRole('button', { name: 'logo.png' }).click();
  await expect(page.locator('[data-name]')).toHaveText('logo.png');
  await expect(page.locator('[data-meta]')).toContainText('800 × 800 px');
  await page.getByRole('group', { name: 'Convert to' }).getByRole('button', { name: 'JPG' }).click();
  await expect(page.getByText('JPG has no transparency')).toBeVisible();
  await page.getByRole('group', { name: 'Convert to' }).getByRole('button', { name: 'PNG' }).click();
  await page.getByRole('button', { name: 'Convert to PNG' }).click();
  await expect(page.locator('[data-result-name]')).toContainText('logo.png · ');
  await expect(page.getByRole('link', { name: 'Download' })).toHaveAttribute('href', /^blob:/);
  await page.getByRole('button', { name: 'Another format' }).click();
  await expect(page.getByRole('button', { name: 'Convert to PNG' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove the picture' }).click();
  await expect(page.getByText('Drop a picture here')).toBeVisible();
  expect(posts).toEqual([]);
});

test('where the file goes: both trips wait at the first stop, then travel once in view', async ({ page }) => {
  await page.goto('/about/');
  const paths = page.locator('[data-paths]');
  await expect(paths).toHaveClass(/is-waiting/);
  await expect(paths.locator('.is-fm li').nth(3)).toHaveCSS('opacity', '0.3');
  await paths.scrollIntoViewIfNeeded();
  await expect(paths).not.toHaveClass(/is-waiting/);
  await expect(paths.locator('.is-fm li').nth(3)).toHaveCSS('opacity', '1', { timeout: 5000 });
  await expect(paths.getByRole('heading', { name: 'A free converter website' })).toBeVisible();
  await expect(paths.locator('.is-fm')).toContainText("The file isn't sent anywhere else.");
  await expect(paths.locator('.is-web')).toContainText('Kept for…');
  await page.waitForTimeout(2300); // let the trip finish for the screenshot
  await page.screenshot({ path: 'screenshots/landing-route.png', animations: 'disabled' });
  await page.locator('#uses').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'screenshots/landing-uses.png', animations: 'disabled' });
});

test('with reduced motion both trips show in full straight away', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto('/about/');
  await expect(page.locator('[data-paths]')).not.toHaveClass(/is-waiting/);
  await expect(page.locator('.is-web li').nth(3)).toHaveCSS('opacity', '1');
  await ctx.close();
});

test('every tool row shows real before → after examples', async ({ page }) => {
  await page.goto('/about/');
  await expect(page.locator('.l-tool h3')).toHaveText(['Convert', 'Edit pictures', 'PDF tools', 'Check', 'Create']);
  await expect(page.getByRole('list', { name: 'Examples: Convert' })).toContainText('IMG_4021.HEIC');
  await expect(page.getByRole('list', { name: 'Examples: PDF tools' })).toContainText('Phone numbers blacked out');
  await expect(page.getByRole('list', { name: 'Examples: Check' })).toContainText('Statement.pdf.exe');
  await expect(page.getByRole('list', { name: 'Examples: Create' })).toContainText('Barcode labels on Avery sheets');
});

test('the FAQ opens with the keyboard, and the links go somewhere real', async ({ page }) => {
  await page.goto('/about/');
  const q = page.locator('summary', { hasText: 'Do files leave our network?' });
  await q.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('never sent to an outside conversion service')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Try the browser demo' })).toHaveAttribute('href', '../?mode=browser');
  await page.getByRole('link', { name: 'Try the browser demo' }).click();
  await expect(page.locator('footer')).toContainText('Browser demo · working in this browser');
});

test('the app links to the product page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'About FileMill' }).click();
  await expect(page).toHaveURL(/\/about\/$/);
});

test('without JavaScript the page still reads, and the demo points to the app', async ({ browser }) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto('/about/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open the browser demo of FileMill' })).toBeVisible();
  await expect(page.locator('.is-fm li').nth(3)).toHaveCSS('opacity', '1'); // both trips shown in full
  await ctx.close();
});

test('under a GitHub Pages-style subfolder the styles, fonts and links still work', async ({ page }) => {
  // Pretend the site lives at /filemill/, as on GitHub Pages: rewrite those requests to the real server.
  await page.route('**/filemill/**', route => route.continue({ url: route.request().url().replace('/filemill/', '/') }));
  const missing: string[] = [];
  page.on('response', r => { if (r.status() >= 400) missing.push(r.url()); });
  await page.goto('/filemill/about/');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(34, 30, 92)');
  await expect(page.getByRole('link', { name: 'Try the browser demo' })).toHaveAttribute('href', '../?mode=browser');
  expect(await page.evaluate(() => new URL('../?mode=browser', location.href).pathname)).toBe('/filemill/');
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('800 40px Sora'))).toBe(true);
  expect(missing).toEqual([]);
});

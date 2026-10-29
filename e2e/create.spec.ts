import { test, expect, Page } from '@playwright/test';

// Create (FM-121, mock "FileMill Create"): Create a password, made in the browser.
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `screenshots/${test.info().project.name}-create-${name}.png`, fullPage: true, animations: 'disabled' });

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  (page as any).errors = errors;
  await page.goto('/#create');
  await expect(page.locator('footer')).toContainText('Working on the FileMill server');
});

test('the Create area: one tool now, more coming later', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Create', level: 1 })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Create' })).toHaveAttribute('aria-current', 'page');
  const tools = page.getByRole('region', { name: 'Create tools' });
  await expect(tools.getByRole('button', { name: /Create a password/ })).toBeVisible();
  await expect(tools).toContainText('Coming later');
  await shot(page, 'entry');
  expect((page as any).errors).toEqual([]);
});

test('a passphrase by default: words, a strength in plain words, copy and make another', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: /Create a password/ }).click();
  const out = page.locator('.pw-out');
  await expect(out).toHaveText(/^[A-Z][a-z-]+\d?(-[A-Z][a-z-]+\d?){4}$/); // 5 words, first letters capital, one number
  await expect(page.locator('.pw-strength')).toContainText('Very strong:');
  const first = await out.textContent();
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(first);
  await expect(page.locator('.note-pop')).toContainText('Copied');
  await shot(page, 'passphrase');
  await page.locator('body').press('r');
  await expect(out).not.toHaveText(first!);
  await page.getByRole('button', { name: 'One word fewer' }).click();
  await page.getByRole('button', { name: 'One word fewer' }).click();
  await page.getByRole('radio', { name: 'Dot' }).click();
  await page.getByRole('switch', { name: 'Add a number' }).click();
  await expect(out).toHaveText(/^[A-Z][a-z-]+(\.[A-Z][a-z-]+){2}$/);
  await expect(page.locator('.pw-strength')).toContainText(/OK,|Strong:|Weak:/);
  await page.getByRole('button', { name: 'Why?' }).click();
  await expect(page.locator('.pw-why')).toContainText('3 words picked at random from a list of 7,776.');
});

test('a password: length, kinds of character, look-alikes; make several and copy them all', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/#create-password');
  await page.getByRole('radio', { name: 'Password' }).click();
  const out = page.locator('.pw-out');
  await expect(out).toHaveText(/^.{20}$/);
  await page.getByLabel('Length in characters').fill('12');
  await page.getByLabel('Length in characters').press('Enter');
  await expect(out).toHaveText(/^.{12}$/);
  await page.getByRole('switch', { name: 'Symbols' }).click();
  await page.getByRole('switch', { name: 'Leave out look-alikes' }).click();
  await expect(out).toHaveText(/^[A-HJ-NP-Za-km-z2-9]{12}$/);
  await page.getByRole('button', { name: 'Make several' }).click();
  await page.getByRole('radio', { name: '5', exact: true }).click();
  await expect(page.locator('.pw-list li')).toHaveCount(5);
  await page.getByRole('button', { name: 'Copy all 5' }).click();
  expect((await page.evaluate(() => navigator.clipboard.readText())).split('\n')).toHaveLength(5);
  await shot(page, 'several');
});

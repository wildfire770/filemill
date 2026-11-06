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

test('the Create area: tools in groups, and what’s coming later', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Create', level: 1 })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Create' })).toHaveAttribute('aria-current', 'page');
  for (const g of ['For people', 'For the office', 'For slides and documents', 'Accounts', 'Coming later']) await expect(page.getByRole('heading', { name: g, level: 2 })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Accounts' }).getByRole('button', { name: /Create a password/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'For the office' }).getByRole('button', { name: /Make a notice/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Coming later' })).toContainText('Email signature');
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

// Themed passphrases (IK-151, the maintainer's idea): words from a theme, scored as if the theme is known.
test('themed passphrases: three from a theme, a picture for each, and an honest added word', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/#create-password');
  await page.getByRole('radio', { name: 'Themed passphrase' }).click();
  const rows = page.locator('.pw-th-rows li');
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText('Picture it:');
  await expect(page.locator('.pw-th-lede')).toContainText('Three from Space.');
  await expect(page.locator('.pw-strength')).toContainText(/Strong:|Very strong:/);
  await page.getByRole('radio', { name: 'Football' }).click();
  await page.getByRole('button', { name: 'One theme word fewer' }).click();
  await page.getByRole('button', { name: 'One theme word fewer' }).click();
  await expect(page.locator('.pw-th-note')).toContainText('so we added');
  await expect(rows.first().locator('.tok-added')).not.toHaveCount(0);
  await shot(page, 'themed');
  const first = (await rows.first().locator('output').textContent())!;
  await page.getByRole('button', { name: 'Copy passphrase 1' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(first);
});

test('your own words: chips, a count, and passphrases once there are eight', async ({ page }) => {
  await page.goto('/#create-password');
  await page.getByRole('radio', { name: 'Themed passphrase' }).click();
  await page.getByRole('radio', { name: 'Your own words' }).click();
  const box = page.getByLabel('Your own words');
  await box.fill('jawa, hoth, speeder,');
  await expect(page.locator('.pw-chip')).toHaveText(['jawa', 'hoth', 'speeder']);
  await expect(page.locator('#own-count')).toHaveText('3 words · add 5 more');
  await expect(page.getByRole('button', { name: 'Add 5 more words' })).toBeDisabled();
  await box.fill('saber, cruiser, wookiee, droid, falcon');
  await box.press('Enter');
  await expect(page.locator('#own-count')).toHaveText('8 words · enough');
  await expect(page.locator('.pw-th-rows li')).toHaveCount(3);
  await expect(page.locator('.pw-th-note')).toContainText('Your words are a small list');
  await shot(page, 'own-words');
  await page.getByRole('button', { name: 'Remove hoth' }).click();
  await expect(page.locator('#own-count')).toHaveText('7 words · add 1 more');
});

test('scrolling on Create or Check stays there (an old scroll handler used to jump to Edit)', async ({ page }) => {
  for (const [hash, name] of [['#create-password', 'Create a password'], ['#check', 'Check']]) {
    await page.goto(`/${hash}`);
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await page.mouse.move(600, 500);
    await page.mouse.wheel(0, 600);
    await page.evaluate(() => window.dispatchEvent(new Event('scroll')));
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(page.locator('nav a[aria-current="page"], nav [aria-current="page"]').first()).not.toHaveText('Edit');
  }
});

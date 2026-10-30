import { test, expect, Page } from '@playwright/test';

// The Create tools made in the browser (docs/plans/create-ideas.md): out-of-office, calendar invite, fix copied text.
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `screenshots/${test.info().project.name}-create-${name}.png`, fullPage: true, animations: 'disabled' });

test('the new tools sit on the Create page and open by address', async ({ page }) => {
  await page.goto('/#create');
  for (const name of ['Write an out-of-office', 'Make a calendar invite', 'Fix copied text']) {
    await expect(page.getByRole('button', { name: new RegExp(name) })).toBeVisible();
  }
  await page.goto('/#create-fixtext');
  await expect(page.getByRole('heading', { name: 'Fix copied text', level: 1 })).toBeVisible();
});

test('write an out-of-office: the day back skips the weekend, with inside and outside versions', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/#create-ooo');
  await expect(page.getByText('Pick your days away and your replies appear here.')).toBeVisible();
  await page.locator('#cr-from').fill('2026-11-03');
  await page.locator('#cr-to').fill('2026-11-13');
  await page.locator('#cr-cover').fill('Sam Lee');
  await page.locator('#cr-mail').fill('sam.lee@northwind.example');
  await expect(page.locator('.cr-back')).toContainText('Monday, November 16');
  const msgs = page.locator('.cr-msg');
  await expect(msgs.nth(0)).toContainText('on holiday from Tuesday, November 3 and back on Monday, November 16');
  await expect(msgs.nth(1)).toContainText('until Friday, November 13');
  await expect(msgs.nth(1)).not.toContainText('holiday');
  await msgs.nth(0).getByRole('button', { name: 'Copy' }).click();
  await expect(msgs.nth(0).getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Sam Lee (sam.lee@northwind.example) is covering');
  await shot(page, 'ooo');
});

test('make a calendar invite: an .ics file with the right moment', async ({ page }) => {
  await page.goto('/#create-invite');
  await page.locator('#cr-title').fill('Autumn town hall');
  await page.locator('#cr-date').fill('2026-11-19');
  await page.locator('#cr-time').fill('15:00');
  await page.locator('#cr-where').fill('Teams');
  await expect(page.locator('.cr-zones li')).toHaveCount(1);
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save invite (.ics)' }).click();
  const d = await dl;
  expect(d.suggestedFilename()).toBe('Autumn town hall.ics');
  const fs = await import('node:fs');
  const ics = fs.readFileSync(await d.path(), 'utf8');
  expect(ics).toContain('SUMMARY:Autumn town hall');
  expect(ics).toMatch(/DTSTART:20261119T\d{6}Z/);
  expect(ics).toContain('LOCATION:Teams');
  await shot(page, 'invite');
});

test('fix copied text: joins broken lines, keeps paragraphs, counts against a limit', async ({ page }) => {
  await page.goto('/#create-fixtext');
  await page.locator('#cr-raw').fill('Our refund policy allows returns within 30\ndays.  Items must be un-\nused.\n\nEmail “returns” now.');
  const out = page.locator('.cr-fixed');
  await expect(out).toHaveText('Our refund policy allows returns within 30 days. Items must be unused.\n\nEmail "returns" now.');
  await expect(page.getByText('2 line breaks removed')).toBeVisible();
  await page.getByLabel('Character limit').fill('50');
  await expect(page.locator('.cr-over')).toContainText('over the limit');
  await shot(page, 'fixtext');
});

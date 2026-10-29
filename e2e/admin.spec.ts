import { test, expect, Page } from '@playwright/test';

// The Admin page (FM-125, mock "FileMill Admin"), on the trial sign-in server. Nothing here is saved, so it can
// run beside the other specs; saving is covered in settings.spec.ts.
test.use({ baseURL: 'http://localhost:8767' });
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `screenshots/${test.info().project.name}-admin-${name}.png`, fullPage: true, animations: 'disabled' });

async function openAdmin(page: Page) {
  await page.goto('/');
  await page.getByLabel('Your name').fill(`Ada ${test.info().project.name}`);
  await page.getByLabel('Trial password').fill('admin-2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.locator('.who').click();
  await page.locator('.who-menu').getByRole('button', { name: 'Admin' }).click();
  await expect(page.getByRole('heading', { name: 'Admin', level: 1 })).toBeVisible();
}
const nav = (page: Page) => page.getByRole('navigation', { name: 'Admin sections' });

test('overview: health in plain words, then each section from the list', async ({ page }) => {
  await openAdmin(page);
  await expect(page.getByRole('heading', { name: 'Overview', level: 2 })).toBeVisible();
  await expect(page.locator('.adm-card', { hasText: 'Engines' })).toContainText('running');
  await expect(page.locator('.adm-card', { hasText: 'Sign-in' })).toContainText('Trial');
  await shot(page, 'overview');
  for (const [name, check] of [['Tools & formats', 'Convert to'], ['Files & privacy', 'Largest file'], ['People & limits', 'Jobs at the same time'], ['Passwords', 'Example that meets these rules'],
    ['AI assistants', 'Let people connect AI assistants'], ['Usage & savings', 'Jobs over time'], ['Audit log', 'What happened']] as const) {
    await nav(page).getByRole('button', { name }).click();
    await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
    await expect(page.locator('.adm-main')).toContainText(check);
    await shot(page, name.split(' ')[0].toLowerCase());
  }
});

test('changing a setting shows the save bar; Undo puts it back', async ({ page }) => {
  await openAdmin(page);
  await nav(page).getByRole('button', { name: 'Files & privacy' }).click();
  const size = page.getByLabel('Largest file');
  await size.fill('25');
  await expect(page.locator('.adm-row', { hasText: 'Largest file' })).toContainText('Files bigger than 25 MB can’t be added.');
  const bar = page.getByRole('region', { name: 'Unsaved changes' });
  await expect(bar).toContainText('1 change not saved.');
  await shot(page, 'savebar');
  await size.fill('0');
  await expect(page.getByRole('alert')).toContainText('a whole number from 1 to 500');
  await bar.getByRole('button', { name: 'Undo' }).click();
  await expect(bar).toHaveCount(0);
});

test('the audit log reads as sentences and filters in place', async ({ page }) => {
  await openAdmin(page);
  await nav(page).getByRole('button', { name: 'Audit log' }).click();
  const table = page.locator('.adm-table');
  await expect(table).toContainText('signed in');
  await page.getByRole('radiogroup', { name: 'Result' }).getByRole('radio', { name: 'Didn’t work' }).click();
  await expect(page.getByText(/^Showing \d+ of \d+/)).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('button', { name: 'Clear filters' })).toHaveCount(0);
});

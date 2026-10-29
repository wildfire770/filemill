import { test, expect, Page } from '@playwright/test';
import path from 'node:path';

// The Edit page (FM-124, mock "FileMill Edit"): tools grouped by what you have; a tool's page shows your files
// beside its options; hands-on tools open full screen.
const fx = (name: string) => path.join(__dirname, '../tests/fixtures', name);
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `screenshots/${test.info().project.name}-edit-${name}.png`, fullPage: true, animations: 'disabled' });
const tools = (page: Page) => page.getByRole('group', { name: 'Edit tools' });

test.beforeEach(async ({ page }) => {
  await page.goto('/#edit');
  await expect(page.locator('footer')).toContainText('Working on the FileMill server');
});

test('the grid groups tools by what you have', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Edit', level: 1 })).toBeVisible();
  for (const g of ['Pictures', 'PDFs', 'Lots of files']) /* Scans needs the OCR engine, missing here */ await expect(tools(page).getByRole('heading', { name: g })).toBeVisible();
  await expect(tools(page).getByRole('button', { name: /^Sign a PDF/ })).toContainText('Opens full screen');
  await shot(page, 'grid');
});

test('dropping photos filters the tools, best match first; a quick tool runs and hands off', async ({ page }) => {
  await page.locator('input[type=file]').setInputFiles([fx('photo_rotated.jpg'), fx('logo_padded.png')]);
  await expect(page.getByText('Tools for your')).toBeVisible();
  await expect(tools(page).getByRole('button').first()).toContainText('Best match');
  await expect(tools(page).getByRole('button', { name: /Sign a PDF/ })).toHaveCount(0);
  await shot(page, 'filtered');
  await tools(page).getByRole('button', { name: /^Compress(?! PDF)/ }).click();
  await expect(page.getByRole('heading', { name: 'Compress', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'How small?' })).toBeVisible();
  await shot(page, 'compress');
  await page.getByRole('button', { name: 'Compress 2 files' }).click();
  await expect(page.locator('.cv-done')).toContainText(/All done|ready/);
  await expect(page.locator('.job-title')).toHaveCount(2);
  await page.getByRole('button', { name: 'All Edit tools' }).click();
  await expect(page.getByRole('heading', { name: 'Edit', level: 1 })).toBeVisible();
});

test('picking a tool first asks for the right kind of file', async ({ page }) => {
  await tools(page).getByRole('button', { name: /^Split PDF/ }).click();
  await expect(page.getByText('Drop a PDF here')).toBeVisible();
  await page.locator('input[type=file]').setInputFiles([fx('two_pages.pdf')]);
  await page.getByRole('button', { name: 'Every page' }).click();
  await page.getByRole('button', { name: 'Split 1 PDF' }).click();
  await expect(page.locator('.job-title')).toHaveText('two_pages_split.zip');
});

test('a hands-on tool opens full screen; Back shows its page with Open the editor', async ({ page }) => {
  await page.locator('input[type=file]').setInputFiles([fx('two_pages.pdf')]);
  await tools(page).getByRole('button', { name: /^Sign a PDF/ }).click();
  await expect(page.getByRole('button', { name: 'Back to FileMill' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to FileMill' }).click();
  await page.waitForFunction(() => !document.documentElement.dataset.vt);
  await page.getByRole('button', { name: 'Open the editor' }).click();
  await expect(page.getByRole('button', { name: 'Back to FileMill' })).toBeVisible();
});

import { test, expect } from '@playwright/test';
import path from 'node:path';

// Admins change branding on the page (FM-094 follow-up), on its own server (playwright.config.ts) because saving
// changes it for everyone. One project only, so parallel runs don't fight over the saved branding.
test.use({ baseURL: 'http://localhost:8769' });

test('an admin changes the branding on the page and everyone sees it at once', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop-light', 'saves shared state; run once');
  await page.goto('/?#edit');
  await page.getByLabel('Your name').fill('Sam Admin');
  await page.getByLabel('Trial password').fill('admin-2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.locator('.who').click();
  await page.locator('.who-menu').getByRole('button', { name: 'Admin' }).click();
  await page.getByRole('navigation', { name: 'Admin sections' }).getByRole('button', { name: 'Branding' }).click();
  await expect(page.getByRole('heading', { name: 'Branding', level: 2 })).toBeVisible();
  await page.getByLabel('Company name').fill('Acme Equipment');
  await page.getByRole('button', { name: '#E8B931' }).click();
  await expect(page.locator('.br-check').first()).toContainText('Dark text used');
  await expect(page.locator('.brand-preview.is-light .bp-btn')).toHaveCSS('color', 'rgb(41, 36, 26)');
  await page.locator('input[type=file][accept^="image/png"]').setInputFiles(path.join(__dirname, '../tests/fixtures/photo_rotated.jpg'));
  await expect(page.getByText('Logo saved.')).toBeVisible();
  await page.getByRole('button', { name: 'Save branding' }).click();
  await expect(page.getByText('Saved. Everyone sees the new branding now.')).toBeVisible();
  await expect(page).toHaveTitle('FileMill · Acme Equipment');
  await expect(page.locator('.brand-text')).toContainText('Acme Equipment');
  await expect(page.locator('.hdr .brand-logo')).toBeVisible();
  await page.screenshot({ path: 'screenshots/desktop-light-admin-branding.png', fullPage: true, animations: 'disabled' });
  // A fresh visitor gets the new colours from the first paint.
  const other = await page.context().browser()!.newPage();
  await other.goto('http://localhost:8769/');
  await expect(other.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await other.getByLabel('Your name').fill('x');
  await other.getByLabel('Trial password').fill('y');
  await expect(other.getByRole('button', { name: 'Sign in', exact: true })).toHaveCSS('background-color', 'rgb(232, 185, 49)');
  await expect(other.locator('.brand-text')).toContainText('Acme Equipment');
  await other.close();
  await page.getByRole('button', { name: 'Reset to defaults' }).click();
  await expect(page.getByText('Back to the defaults IT set.')).toBeVisible();
  await expect(page).toHaveTitle('FileMill');
});

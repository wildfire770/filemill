import { test, expect, Page } from '@playwright/test';
import path from 'node:path';

// Trial sign-in (FM-073) and the activity views (FM-099), against the second server in playwright.config.ts.
test.use({ baseURL: 'http://localhost:8767' });
const fx = (name: string) => path.join(__dirname, '../tests/fixtures', name);
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `screenshots/${test.info().project.name}-${name}.png`, fullPage: true, animations: 'disabled' });

async function signIn(page: Page, name: string, password = 'pilot-2026') {
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Trial password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}
// Names are unique per test and project, so parallel runs don't share a lockout or a job list.
const who = (base: string) => `${base} ${test.info().project.name}`;

test('the sign-in card replaces the converter until you sign in', async ({ page }) => {
  await page.goto('/?#edit');
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByText('This is a trial.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Steps' })).toHaveCount(0);
  await shot(page, 'signin');
  await signIn(page, who('Jo'), 'not-the-password');
  await expect(page.getByRole('alert')).toContainText("That trial password isn't right.");
  await signIn(page, who('Jo'));
  await expect(page.locator('.who')).toBeVisible(); // signed in
  await page.locator('.who').click();
  await expect(page.locator('.who-menu')).toContainText('Trial sign-in');
});

test('your recent jobs, then sign out', async ({ page }) => {
  await page.goto('/?#edit');
  await signIn(page, who('Al Khan'));
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await page.locator('input[type=file]').setInputFiles([fx('photo_rotated.jpg')]);
  await page.getByRole('radio', { name: /^PNG/ }).click();
  await page.getByRole('button', { name: /^Turn .* into PNG$/ }).click();
  await expect(page.locator('.job-title')).toHaveText('photo_rotated.png');
  await page.locator('.who').click();
  await expect(page.locator('.who-menu').getByRole('button', { name: 'Usage and audit log' })).toHaveCount(0);
  await page.locator('.who-menu').getByRole('button', { name: 'Your recent jobs' }).click();
  await expect(page.getByRole('heading', { name: 'Your recent jobs' })).toBeVisible();
  const table = page.getByRole('table', { name: 'Your recent jobs' });
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table).toContainText('Convert to PNG');
  await expect(table).not.toContainText('photo_rotated');
  await expect(page.getByText('1 of 1 job')).toBeVisible();
  await page.getByLabel('When').selectOption('Today');
  await expect(table.getByRole('row')).toHaveCount(2);
  await page.getByRole('button', { name: 'Do it again: Convert to PNG' }).click();
  await expect(page.getByRole('heading', { name: 'Convert', level: 1 })).toBeVisible();
  await page.locator('.who').click();
  await page.locator('.who-menu').getByRole('button', { name: 'Your recent jobs' }).click();
  await page.getByRole('button', { name: 'Back to FileMill' }).click();
  await page.locator('.who').click();
  await page.locator('.who-menu').getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
});

test('admins see Usage and the Audit log', async ({ page }) => {
  await page.goto('/?#edit');
  await signIn(page, who('Sam Admin'), 'admin-2026');
  await page.locator('.who').click();
  await page.locator('.who-menu').getByRole('button', { name: 'Usage and audit log' }).click();
  await expect(page.getByRole('heading', { name: 'Usage' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What FileMill replaces' })).toBeVisible();
  await expect(page.locator('.stat').filter({ hasText: /^Jobs/ })).toBeVisible();
  await page.getByRole('button', { name: 'Last 30 days' }).click();
  await expect(page.getByRole('button', { name: 'Last 30 days' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('group', { name: 'Activity' }).getByRole('button', { name: 'Audit log' }).click();
  const table = page.getByRole('table', { name: 'Audit log' });
  await expect(table).toContainText('Sign-in');
  await expect(page.getByRole('link', { name: 'Export CSV' })).toHaveAttribute('href', /audit\.csv\?problems=false/);
  await page.getByRole('button', { name: 'Problems' }).click();
  await expect(page.getByRole('link', { name: 'Export CSV' })).toHaveAttribute('href', /problems=true/);
  await shot(page, 'admin-audit');
});

test('a session that ends sends you back to sign in', async ({ page, context }) => {
  await page.goto('/?#edit');
  await signIn(page, who('Lee'));
  await expect(page.locator('.who')).toBeVisible(); // signed in
  await context.clearCookies();
  await page.locator('input[type=file]').setInputFiles([fx('photo.heic')]); // needs the server's preview
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.locator('.si-ended')).toContainText(/You were signed out after \d+ hours?\..*Sign in to carry on\./, { timeout: 10_000 });
});

test('company branding: name, logo and a readable main colour', async ({ page }) => {
  await page.goto('/?#edit');
  await expect(page).toHaveTitle('FileMill · Acme Equipment');
  await expect(page.locator('.brand-text')).toContainText('Acme Equipment');
  await expect(page.locator('.hdr .brand-logo')).toBeVisible();
  await expect(page.getByRole('link', { name: 'FileMill for Acme Equipment, home' })).toBeVisible();
  await page.getByLabel('Your name').fill('x');
  await page.getByLabel('Trial password').fill('y');
  const button = page.getByRole('button', { name: 'Sign in', exact: true });
  // The company's yellow fails with white text, so buttons get dark text in both themes (mock 6b).
  const dark = test.info().project.name.includes('dark');
  await expect(button).toHaveCSS('background-color', 'rgb(232, 185, 49)');
  await expect(button).toHaveCSS('color', dark ? 'rgb(30, 26, 17)' : 'rgb(41, 36, 26)'); // a near-black tinted to the yellow, not FileMill's purple
  await expect(page.locator('footer')).toContainText('FileMill · file tools for Acme Equipment');
});

test('on a 1366×768 laptop the sign-in fields are on the first screen', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop-light', 'one theme is enough for layout');
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/?#edit');
  await expect(page.getByLabel('Your name')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeInViewport({ ratio: 1 });
});

test('the user menu closes with Escape and returns focus to its button', async ({ page }) => {
  await page.goto('/?#edit');
  await signIn(page, who('Menu'));
  const chip = page.locator('.who');
  await chip.click();
  await expect(chip).toHaveAttribute('aria-expanded', 'true');
  await page.locator('.who-menu').getByRole('button', { name: 'Sign out' }).focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('.who-menu')).toHaveCount(0);
  await expect(chip).toBeFocused();
  await chip.click();
  await page.locator('h1').click();
  await expect(page.locator('.who-menu')).toHaveCount(0);
});

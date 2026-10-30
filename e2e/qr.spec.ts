import { test, expect, Page } from '@playwright/test';

// QR codes (IK-131, IK-133): made and read in the browser. The tests make a code, save it, then check that file.
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `screenshots/${test.info().project.name}-qr-${name}.png`, fullPage: true, animations: 'disabled' });

async function makeCode(page: Page, link: string) {
  await page.goto('/#create-qr');
  await expect(page.getByRole('heading', { name: 'Create a QR code', level: 1 })).toBeVisible();
  await page.locator('#qr-url').fill(link);
  await expect(page.locator('.qr-img')).toBeVisible();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as PNG' }).click();
  const d = await dl;
  expect(d.suggestedFilename()).toBe('Link QR code.png');
  return d.path();
}

test('create a QR code: a link, then guest Wi-Fi, saved as PNG and SVG', async ({ page }) => {
  await page.goto('/#create');
  await page.getByRole('button', { name: /Create a QR code/ }).click();
  await expect(page.getByText('Type the link and your code appears here.')).toBeVisible();
  await page.locator('#qr-url').fill('www.northfield.co.uk/visit');
  await expect(page.locator('.qr-img')).toHaveAttribute('alt', 'QR code: https://www.northfield.co.uk/visit');
  await page.getByRole('radio', { name: 'Joins Wi-Fi' }).click();
  await page.locator('#qr-ssid').fill('Northfield-Guest');
  await page.locator('#qr-pass').fill('welcome-2026');
  await expect(page.locator('.qr-img')).toHaveAttribute('alt', 'QR code: joins Northfield-Guest');
  await expect(page.getByText('Anyone who sees the code can join')).toBeVisible();
  await shot(page, 'create-wifi');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as SVG' }).click();
  expect((await dl).suggestedFilename()).toBe('Wi-Fi QR code.svg');
});

test('a link that looks wrong is flagged while you make the code', async ({ page }) => {
  await page.goto('/#create-qr');
  await page.locator('#qr-url').fill('https://microsoft-login.secure-verify.top/office365');
  await expect(page.locator('.qr-warn')).toContainText('microsoft');
});

test('check a QR code: a saved code is read, and a look-alike link is a Don’t', async ({ page }) => {
  const good = await makeCode(page, 'https://www.bbc.co.uk/news');
  const bad = await makeCode(page, 'https://microsoft-login.secure-verify.top/office365');
  await page.goto('/#check-qr');
  await expect(page.getByRole('heading', { name: 'The QR code' })).toBeVisible();
  const card = page.locator('.vd');
  await page.locator('#ck-file').setInputFiles(good);
  await expect(card).toHaveClass(/is-none/);
  await expect(card).toContainText('The code says: https://www.bbc.co.uk/news');
  await expect(card).not.toContainText(/\bSafe\b/);
  await page.locator('#ck-file').setInputFiles(bad);
  await expect(card).toHaveClass(/is-dont/);
  await expect(card).toContainText('Don’t click it');
  await shot(page, 'check-dont');
});

test('a picture with no QR code in it says so', async ({ page }) => {
  const path = await import('node:path');
  await page.goto('/#check-qr');
  await page.locator('#ck-file').setInputFiles(path.join(__dirname, '../tests/fixtures/photo_rotated.jpg'));
  await expect(page.locator('.vd')).toContainText('No QR code found');
});

import { test, expect, Page } from '@playwright/test';
import path from 'node:path';

// The Convert page (FM-123, mock "FileMill Convert"): drop zone and common jobs, then files beside "Turn into".
const fx = (name: string) => path.join(__dirname, '../tests/fixtures', name);
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `screenshots/${test.info().project.name}-convert-${name}.png`, fullPage: true, animations: 'disabled' });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('footer')).toContainText('Working on the FileMill server');
});

test('start: a big drop zone, common jobs and the format table', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Convert', level: 1 })).toBeVisible();
  await expect(page.getByText('Drop files here')).toBeVisible();
  const jobs = page.getByRole('region', { name: 'Common jobs' });
  await expect(jobs.getByRole('button')).toHaveCount(6);
  await expect(jobs.getByRole('button', { name: /Office files to PDF/ })).toHaveAttribute('aria-disabled', 'true');
  await shot(page, 'start');
  await page.getByRole('button', { name: 'What can I convert?' }).click();
  const dlg = page.getByRole('dialog', { name: 'What can I convert?' });
  await expect(dlg.getByRole('row', { name: /^HEIC/ })).toContainText('Yes');
  await expect(dlg.getByRole('row', { name: /^PNG/ })).toContainText('Trace');
  await page.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
});

test('dragging files in says what they are and what you can do', async ({ page }) => {
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['x'], 'a.jpg', { type: 'image/jpeg' }));
    dt.items.add(new File(['x'], 'b.jpg', { type: 'image/jpeg' }));
    dt.items.add(new File(['x'], 'c.pdf', { type: 'application/pdf' }));
    window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true }));
  });
  await expect(page.locator('.cv-drop')).toContainText('2 photos and a PDF');
  await expect(page.locator('.cv-sugg')).toContainText('Put them in one PDF');
  await shot(page, 'dragging');
});

test('a mixed batch: each format says which files it applies to, then convert and save', async ({ page }) => {
  await page.locator('input[type=file]').setInputFiles([fx('photo_rotated.jpg'), fx('logo_padded.png'), fx('two_pages.pdf')]);
  await expect(page.locator('.file')).toHaveCount(3);
  const turnInto = page.getByRole('radiogroup', { name: 'Turn into' });
  await expect(turnInto.getByRole('radio', { name: /WEBP/ })).toContainText('2 of 3 files');
  await turnInto.getByRole('radio', { name: /WEBP/ }).click();
  await expect(page.locator('.cv-why')).toContainText('two_pages.pdf');
  await expect(page.locator('.cv-row.is-out .file-name')).toHaveText('two_pages.pdf');
  await turnInto.getByRole('radio', { name: /^JPG/ }).click();
  await expect(page.locator('.cv-row.is-out')).toHaveCount(0);
  await shot(page, 'files');
  await page.getByRole('button', { name: /^Turn .* into JPG$/ }).click();
  await expect(page.getByRole('heading', { name: 'Ready' })).toBeVisible();
  await expect(page.locator('.cv-res')).toHaveCount(3);
  await expect(page.locator('.cv-done')).toContainText('All done');
  await expect(page.getByRole('button', { name: 'Save all (3 files)' })).toBeVisible();
  await shot(page, 'done');
  await page.getByRole('button', { name: 'Start again' }).click();
  await expect(page.getByText('Drop files here')).toBeVisible();
});

test('a common job sets the format; results hand off to Edit', async ({ page }) => {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Pictures into a PDF/ }).click();
  await (await chooser).setFiles([fx('photo_rotated.jpg'), fx('logo_padded.png')]);
  await expect(page.getByRole('radio', { name: /PDF/ })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'More options' }).click();
  await expect(page.getByRole('radio', { name: 'One PDF', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: /^Turn .* into PDF$/ }).click();
  await expect(page.locator('.cv-done')).toContainText('2 files in one PDF');
  await page.getByRole('button', { name: /Make a PDF smaller/ }).click();
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Edit' })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.file-name')).toHaveText([/\.pdf$/]);
});

test('a logo can become an SVG (traced); removing a file can be undone', async ({ page }) => {
  await page.locator('input[type=file]').setInputFiles([fx('logo_transparent.png'), fx('photo_rotated.jpg')]);
  await expect(page.getByRole('radio', { name: /PNG/ })).toContainText('Best for these');
  await page.getByRole('button', { name: 'Remove photo_rotated.jpg' }).click();
  await expect(page.locator('.file')).toHaveCount(1);
  await page.locator('body').press('Control+z');
  await expect(page.locator('.file')).toHaveCount(2);
  await page.getByRole('radio', { name: /SVG/ }).click();
  await expect(page.locator('.cv-row', { hasText: 'logo_transparent.png' })).toContainText('→ SVG');
  await page.getByRole('button', { name: /^Turn .* into SVG$/ }).click();
  await expect(page.locator('.cv-res .job-title').first()).toHaveText(/\.svg$/);
});

test('in browser mode, formats that need the server are left out with a reason', async ({ page }) => {
  await page.goto('/?mode=browser');
  await page.locator('input[type=file]').setInputFiles([fx('photo_rotated.jpg')]);
  await expect(page.getByRole('radio', { name: /PDF/ })).toBeDisabled();
  await expect(page.getByRole('radio', { name: /SVG/ })).toHaveCount(0);
  await page.getByRole('radio', { name: /^JPG/ }).click();
  await page.getByRole('button', { name: /^Turn .* into JPG$/ }).click();
  await expect(page.locator('.cv-done')).toContainText('All done');
});

test('photo details: a photo that records a place is flagged, and the details go unless kept (Convert v2)', async ({ page }) => {
  await page.locator('input[type=file]').setInputFiles([fx('photo_gps.jpg'), fx('photo_camera.jpg')]);
  const gpsRow = page.locator('.cv-row', { hasText: 'photo_gps.jpg' });
  await expect(gpsRow.getByText('Has location')).toBeVisible();
  await expect(page.locator('.cv-row', { hasText: 'photo_camera.jpg' }).getByText('Has location')).toHaveCount(0);
  const sw = page.getByRole('switch', { name: 'Keep photo details (date, camera, place)' });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText('Off recommended')).toBeVisible();
  await expect(page.locator('#cv-meta-d')).toContainText('This photo records where it was taken, so this is off for this batch');
  await shot(page, 'photo-details');
  await page.getByRole('radio', { name: /^PNG/ }).click();
  await page.getByRole('button', { name: /^Turn .* into PNG$/ }).click();
  await expect(page.getByText('Location and camera details removed')).toBeVisible();
  const href = await page.locator('.cv-res', { hasText: 'photo_gps.png' }).getByRole('link', { name: /Save/ }).getAttribute('href');
  const bytes = await page.evaluate(async u => Array.from(new Uint8Array(await (await fetch(u)).arrayBuffer())), href!);
  expect(Buffer.from(bytes).includes(Buffer.from('TestCam'))).toBe(false);
});

test('photo details can be kept on purpose', async ({ page }) => {
  await page.locator('input[type=file]').setInputFiles([fx('photo_gps.jpg')]);
  const sw = page.getByRole('switch', { name: 'Keep photo details (date, camera, place)' });
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#cv-meta-d')).toContainText('Anyone you send it to can see the place');
  await page.getByRole('radio', { name: /^PNG/ }).click();
  await page.getByRole('button', { name: /^Turn .* into PNG$/ }).click();
  await expect(page.locator('.cv-res')).toBeVisible();
  await expect(page.getByText('Location and camera details removed')).toHaveCount(0);
  const href = await page.locator('.cv-res').getByRole('link', { name: /Save/ }).getAttribute('href');
  const bytes = await page.evaluate(async u => Array.from(new Uint8Array(await (await fetch(u)).arrayBuffer())), href!);
  expect(Buffer.from(bytes).includes(Buffer.from('TestCam'))).toBe(true);
});

test('a locked PDF asks for its password and tries again (App Moments v2)', async ({ page }) => {
  await page.locator('input[type=file]').setInputFiles([fx('locked.pdf'), fx('photo_rotated.jpg')]);
  await page.getByRole('radio', { name: /^PNG/ }).click();
  await page.getByRole('button', { name: /^Turn .* into PNG$/ }).click();
  const card = page.locator('.cv-res-fail', { hasText: 'locked.pdf' });
  await expect(card).toContainText('This PDF has a password');
  await expect(page.locator('.cv-res', { hasText: 'photo_rotated.png' })).toBeVisible(); // the other file finished
  const field = card.getByLabel('Password for locked.pdf');
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('type', 'password');
  await field.fill('wrong');
  await field.press('Enter');
  await expect(card.getByRole('alert')).toContainText('That password didn’t open it');
  await expect(field).toHaveValue(''); // not kept
  await shot(page, 'locked-pdf');
  await field.fill('harbour7');
  await expect(card.getByRole('button', { name: 'Try again' })).toBeEnabled();
  await field.press('Enter');
  await expect(page.locator('.cv-res', { hasText: 'locked.png' })).toBeVisible();
});

// The server's preview reads it (as on Linux, where the browser can't open a PDF itself): it must not be refused.
test('a locked PDF the browser can’t read is still accepted, tagged “Has a password”', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop-light');
  await page.addInitScript(() => { (window as any).createImageBitmap = () => Promise.reject(new Error('no')); });
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles([fx('locked.pdf')]);
  await expect(page.locator('.cv-row', { hasText: 'locked.pdf' })).toContainText('Has a password');
  await page.getByRole('radio', { name: /^PNG/ }).click();
  await page.getByRole('button', { name: /^Turn .* into PNG$/ }).click();
  await expect(page.locator('.cv-res-fail', { hasText: 'locked.pdf' })).toContainText('This PDF has a password');
});

// Office documents (FM-058): when the server has LibreOffice, Word files go to PDF or a picture per page.
test('a Word document turns into a PDF when the server has LibreOffice', async ({ page }) => {
  await page.route('**/api/health', async route => { const r = await route.fetch(); const j = await r.json(); j.engines.office = true; await route.fulfill({ response: r, json: j }); });
  await page.route('**/api/convert', route => route.fulfill({ status: 200, contentType: 'application/pdf', body: '%PDF-1.7\n%%EOF',
    headers: { 'content-disposition': 'attachment; filename="minutes.pdf"', 'x-filemill-note': 'Made with LibreOffice. Check the layout: fonts and spacing can differ a little from the original.' } }));
  await page.goto('/');
  const jobs = page.getByRole('region', { name: 'Common jobs' });
  await expect(jobs.getByRole('button', { name: /Office files to PDF/ })).not.toHaveAttribute('aria-disabled', 'true');
  await page.locator('input[type=file]').first().setInputFiles(fx('minutes.docx'));
  await expect(page.locator('main')).toHaveAttribute('data-files', '1');
  await expect(page.getByText(/minutes\.docx/).first()).toBeVisible();
  await expect(page.getByText('→ PDF').first()).toBeVisible();
  await expect(page.getByText('Applies to a document.')).toBeVisible();
  await shot(page, 'office');
  await page.getByRole('button', { name: 'Turn a document into PDF' }).click();
  await expect(page.getByText('minutes.pdf').first()).toBeVisible();
});

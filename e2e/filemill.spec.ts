import { test, expect, Page } from '@playwright/test';
import path from 'node:path';

const FIX = path.resolve(__dirname, '../tests/fixtures');
const fx = (name: string) => path.join(FIX, name);
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `screenshots/${test.info().project.name}-${name}.png`, fullPage: true, animations: 'disabled' });

async function addFiles(page: Page, ...names: string[]) {
  await page.locator('input[type=file]').setInputFiles(names.map(fx));
  await expect(page.locator('main')).toHaveAttribute('data-files', String(names.length));
}

test.beforeEach(async ({ page }) => {
  await page.goto('/#edit');
  await expect(page.locator('footer')).toContainText('Working on the FileMill server');
});

test('page renders without horizontal scroll or clipped buttons', async ({ page }) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  const clipped = await page.evaluate(() => [...document.querySelectorAll('button, a')]
    .filter(el => (el as HTMLElement).offsetParent && el.scrollWidth > el.clientWidth + 1)
    .map(el => el.textContent!.trim()));
  expect(clipped).toEqual([]);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Edit');
  await shot(page, 'home');
});

test('theme follows the system and the toggle persists', async ({ page }) => {
  const scheme = test.info().project.use.colorScheme;
  await expect(page.locator('html')).toHaveAttribute('data-theme', scheme!);
  await page.getByRole('button', { name: 'Dark theme' }).click();
  const flipped = scheme === 'dark' ? 'light' : 'dark';
  await expect(page.locator('html')).toHaveAttribute('data-theme', flipped);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', flipped);
});

test('add files, convert, download', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await addFiles(page, 'logo_padded.png');
  await expect(page.locator('.file-meta')).toContainText('200×200');
  // Transparency makes PNG the best choice, and it's picked. Pick JPG to see the warning, then convert.
  const png = page.getByRole('radio', { name: /^PNG/ });
  await expect(png).toHaveAttribute('aria-checked', 'true');
  await expect(png).toContainText('Best for these');
  await page.getByRole('radio', { name: /^JPG/ }).click();
  await expect(page.locator('.cv-warn')).toContainText("JPG can't store transparency");
  await shot(page, 'step2-convert');
  await page.getByRole('button', { name: /^Turn .* into JPG$/ }).click();
  await expect(page.locator('.cv-done')).toContainText('All done');
  await expect(page.locator('.cv-res-note')).toHaveText('Transparency replaced with white for JPG.');
  await shot(page, 'step3-done');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.cv-save').click()]);
  expect(dl.suggestedFilename()).toBe('logo_padded.jpg');
});

test('edit, crop, download', async ({ page }) => {
  await addFiles(page, 'photo_rotated.jpg');
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Crop & rotate/ }).click();
  await page.waitForFunction(() => !document.documentElement.dataset.vt); // the card has finished growing into the workspace
  await page.getByRole('button', { name: 'Square' }).click();
  await page.getByRole('button', { name: 'Rotate right' }).click();
  // Keyboard control of the frame.
  const stage = page.getByRole('group', { name: /Crop frame/ });
  await stage.focus();
  await page.keyboard.press('Shift+ArrowUp');
  await expect(page.locator('.crop-foot strong')).toHaveText('180 × 180 px');
  await shot(page, 'step2-crop');
  await page.getByRole('button', { name: 'Crop 1 file' }).click();
  await expect(page.getByText('1 file ready')).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download' }).click()]);
  expect(dl.suggestedFilename()).toBe('photo_rotated_cropped.jpg');
});

test('tool card opens the converter with the tool chosen', async ({ page }) => {
  await page.getByRole('button', { name: /Trim borders/ }).click();
  await expect(page.getByText('Drop pictures here')).toBeVisible();
  await addFiles(page, 'logo_padded.png');
  await expect(page.getByText('1 of 1 file has transparency.')).toBeVisible();
  await page.getByRole('button', { name: 'Trim 1 file' }).click();
  await expect(page.locator('.job-title')).toHaveText('logo_padded_trimmed.png');
});

test('Images → one PDF combines pictures and PDFs in the chosen order', async ({ page }) => {
  await page.getByRole('button', { name: /Images → one PDF/ }).click();
  await expect(page.getByRole('heading', { name: 'Convert', level: 1 })).toBeVisible();
  await addFiles(page, 'photo_rotated.jpg', 'two_pages.pdf', 'logo_padded.png');
  await expect(page.locator('.cv-row', { hasText: 'two_pages.pdf' })).toContainText('PDF · 2 pages');
  await expect(page.getByRole('radio', { name: /^PDF/ })).toHaveAttribute('aria-checked', 'true');
  const names = page.locator('.cv-row .file-name');
  await expect(names).toHaveText(['photo_rotated.jpg', 'two_pages.pdf', 'logo_padded.png']);
  await page.getByRole('button', { name: 'Move two_pages.pdf up' }).click();
  await expect(names.first()).toHaveText('two_pages.pdf');
  await expect(page.getByRole('button', { name: 'Move two_pages.pdf up' })).toBeDisabled();
  await shot(page, 'step2-combine');
  await page.getByRole('button', { name: /^Turn .* into PDF$/ }).click();
  await expect(page.locator('.cv-done')).toContainText('3 files in one PDF');
  await expect(page.locator('.job-title')).toHaveText('two_pages_combined.pdf');
  await shot(page, 'step3-combine');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.cv-save').click()]);
  expect(dl.suggestedFilename()).toBe('two_pages_combined.pdf');
});

test('PDF for several files makes one PDF, or one each from More options', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await addFiles(page, 'logo_padded.png', 'photo_rotated.jpg');
  await page.getByRole('radiogroup', { name: 'Turn into' }).getByRole('radio', { name: /^PDF/ }).click();
  await page.getByRole('button', { name: 'More options' }).click();
  await expect(page.getByRole('radio', { name: 'One PDF', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: 'One PDF per file' }).click();
  await page.getByRole('button', { name: /^Turn .* into PDF$/ }).click();
  await expect(page.locator('.cv-res')).toHaveCount(2);
});

test('server errors are shown word for word', async ({ page }) => {
  await addFiles(page, 'two_pages.pdf');
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Split PDF/ }).click();
  await page.getByRole('button', { name: 'Pull out pages', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Split 1 PDF' })).toBeDisabled(); // no pages typed yet
  await page.getByRole('textbox', { name: 'Pages' }).fill('2-9');
  await page.getByRole('button', { name: 'Split 1 PDF' }).click();
  await expect(page.getByText('Nothing was saved', { exact: true }).first()).toBeVisible();
  await expect(page.locator('.job-sub')).toHaveText(`Didn't work. Pages "2-9" aren't in this PDF. It has 2 pages.`);
});

test('Edit shows the tools that fit the files, and each tool skips the others', async ({ page }) => {
  const tiles = page.getByRole('group', { name: 'Edit tools' }).locator('.ed-tile strong');
  await addFiles(page, 'two_pages.pdf');
  await expect(tiles).toHaveText(['Compress PDF', 'Split PDF', 'Protect PDF', 'Sign a PDF', 'Redact PDF', 'PDF pages', 'Rename files']);
  await page.locator('input[type=file]').setInputFiles([fx('logo_padded.png')]);
  await expect(page.locator('main')).toHaveAttribute('data-files', '2');
  await expect(tiles).toHaveCount(17);
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Resize/ }).click();
  await expect(page.getByText('Resize works on pictures only, so it skips the 1 PDF.')).toBeVisible();
  await expect(page.locator('.cv-row.is-out .file-name')).toHaveText('two_pages.pdf');
  await page.getByRole('button', { name: 'Resize 1 file' }).click();
});

test('Split PDF: every page as its own PDF, in one ZIP', async ({ page }) => {
  await page.getByRole('button', { name: /Split PDF/ }).click();
  await expect(page.getByText('Drop a PDF here')).toBeVisible();
  await addFiles(page, 'two_pages.pdf');
  await page.getByRole('button', { name: 'Split 1 PDF' }).click();
  await expect(page.locator('.job-title')).toHaveText('two_pages_split.zip');
  await expect(page.locator('.job-note')).toHaveText('You get a ZIP with 2 PDFs, one per page.');
});

test('Compress PDF offers three levels', async ({ page }) => {
  await addFiles(page, 'two_pages.pdf');
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Compress PDF/ }).click();
  await expect(page.getByRole('button', { name: 'Balanced', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Smallest', exact: true }).click();
  await page.getByRole('button', { name: 'Compress 1 PDF' }).click();
  await expect(page.locator('.job-title')).toHaveText('two_pages_compressed.pdf');
});

test('PDF pages: select, rotate, reorder, delete and undo, then save', async ({ page }) => {
  await page.getByRole('button', { name: /PDF pages/ }).click();
  await addFiles(page, 'two_pages.pdf');
  const grid = page.getByRole('group', { name: 'Pages of two_pages.pdf' }), cards = grid.locator('.pg');
  await expect(cards).toHaveCount(2);
  await expect(page.locator('.org-status')).toHaveText('2 pages · click to select, drag to reorder');
  await expect(page.getByRole('button', { name: 'Rotate', exact: true })).toBeDisabled();
  await cards.nth(1).click();
  await expect(page.locator('.org-status')).toHaveText('1 selected');
  await page.getByRole('button', { name: 'Rotate', exact: true }).click();
  await page.getByRole('button', { name: 'Move earlier' }).click();
  await expect(grid.locator('.pg-label')).toHaveText(['2', '1']);
  await expect(cards.first()).toHaveAccessibleName('Page 2, turned 90°, selected');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(cards).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(cards).toHaveCount(2);
  await shot(page, 'step2-pages');
  await page.getByRole('button', { name: 'Save as new PDF' }).click();
  await expect(page.locator('.job-title')).toHaveText('two_pages_organized.pdf');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download' }).click()]);
  expect(dl.suggestedFilename()).toBe('two_pages_organized.pdf');
});

test('PDF pages: a page can be dragged to a new place', async ({ page }) => {
  await page.getByRole('button', { name: /PDF pages/ }).click();
  await addFiles(page, 'two_pages.pdf');
  const labels = page.locator('.pg-label');
  await expect(labels).toHaveText(['1', '2']);
  await page.locator('.pg').nth(1).dragTo(page.locator('.pg').nth(0));
  await expect(labels).toHaveText(['2', '1']);
});

test('a disguised file is turned away when added, with the server reason', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await addFiles(page, 'fake.png');
  await expect(page.locator('.file-err')).toHaveText("FileMill can't read this kind of file yet.");
  await expect(page.getByRole('button', { name: 'Nothing to convert' })).toBeDisabled();
});

test('HEIC gets a server preview: thumbnail, best format and crop stage', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await addFiles(page, 'photo.heic');
  await expect(page.locator('.file-meta')).toContainText('400×300');
  await expect(page.locator('.thumb > span').first()).toHaveAttribute('style', /data:image\/jpeg;base64/);
  await expect(page.getByRole('radio', { name: /^JPG/ })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Edit' }).click();
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Crop & rotate/ }).click();
  await page.waitForFunction(() => !document.documentElement.dataset.vt);
  await expect(page.getByRole('img', { name: 'Preview of photo.heic' })).toBeVisible();
  await expect(page.locator('.crop-foot strong')).toHaveText('360 × 270 px');
  await shot(page, 'heic-crop');
  await page.getByRole('button', { name: 'Crop 1 file' }).click();
  await expect(page.locator('.job-title')).toHaveText('photo_cropped.heic');
});

test('PDF gets a preview with its page count', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await addFiles(page, 'two_pages.pdf');
  await expect(page.locator('.cv-row')).toContainText('PDF · 2 pages');
  await expect(page.locator('.file-meta')).toContainText('828×1167');
  await expect(page.locator('.thumb > span').first()).toHaveAttribute('style', /data:image\/jpeg;base64/);
});

test('unsupported files are rejected with a reason', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await addFiles(page, 'empty.txt');
  await expect(page.locator('.file-err')).toHaveText("FileMill doesn't recognise .txt files.");
  await expect(page.getByRole('button', { name: 'Nothing to convert' })).toBeDisabled();
});

test('drag-and-drop overlay appears', async ({ page }) => {
  const dt = await page.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(['x'], 'a.png', { type: 'image/png' })); return d; });
  await page.dispatchEvent('body', 'dragenter', { dataTransfer: dt });
  await expect(page.getByText('Drop to add file')).toBeVisible();
  await shot(page, 'drag-overlay');
  await page.dispatchEvent('body', 'drop', { dataTransfer: dt });
  await expect(page.getByText('Drop to add file')).toBeHidden();
  await expect(page.locator('main')).toHaveAttribute('data-files', '1');
});

test('browser mode works without the server', async ({ page }) => {
  await page.goto('/?mode=browser#edit');
  await expect(page.locator('footer')).toContainText('Browser demo · working in this browser');
  // Built features that need the server say so, rather than looking unfinished (review item 9).
  await expect(page.getByRole('button', { name: /Redact PDF/ })).toContainText('Needs the server');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await addFiles(page, 'logo_padded.png');
  await page.getByRole('radio', { name: /^WEBP/ }).click();
  await page.getByRole('button', { name: /^Turn .* into WEBP$/ }).click();
  await expect(page.locator('.cv-done')).toContainText('All done');
  await expect(page.locator('.cv-keep')).toContainText('Done in this browser');
});

// Names in a ZIP's central directory (enough to check what "Download all" produced).
function zipNames(buf: Buffer): string[] {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = buf.readUInt32LE(eocd + 16); const names: string[] = [];
  for (let i = 0; i < buf.readUInt16LE(eocd + 10); i++) {
    const n = buf.readUInt16LE(p + 28), x = buf.readUInt16LE(p + 30), c = buf.readUInt16LE(p + 32);
    names.push(buf.toString('utf8', p + 46, p + 46 + n)); p += 46 + n + x + c;
  }
  return names;
}

async function convertThree(page: Page) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await page.locator('input[type=file]').setInputFiles([fx('logo_padded.png'), fx('photo_rotated.jpg')]);
  await page.locator('input[type=file]').setInputFiles([fx('logo_padded.png')]); // same name again
  await expect(page.locator('main')).toHaveAttribute('data-files', '3');
  await page.getByRole('radio', { name: /^PNG/ }).click();
  await page.getByRole('button', { name: /^Turn .* into PNG$/ }).click();
  await expect(page.locator('.cv-done')).toContainText('All done');
}

test('Download all without a folder picker gives one ZIP, not one save per file', async ({ page }) => {
  await page.addInitScript(() => { delete (window as any).showDirectoryPicker; });
  await page.goto('/?#edit');
  await convertThree(page);
  const downloads: any[] = []; page.on('download', d => downloads.push(d));
  await page.getByRole('button', { name: 'Save all (3 files)' }).click();
  await expect(page.getByText('Saved as one ZIP with 3 files.')).toBeVisible();
  await page.waitForTimeout(500);
  expect(downloads).toHaveLength(1);
  expect(downloads[0].suggestedFilename()).toBe('FileMill files.zip');
  const fs = await import('node:fs');
  const names = zipNames(fs.readFileSync(await downloads[0].path()));
  expect(names).toEqual(['logo_padded.png', 'photo_rotated.png', 'logo_padded (2).png']);
});

test('Download all with a folder picker asks once and never overwrites', async ({ page }) => {
  await page.addInitScript(() => {
    const files = new Map<string, number>([['logo_padded.png', 1]]); // already in the folder
    (window as any).__saved = files;
    (window as any).showDirectoryPicker = async () => ({
      name: 'Downloads',
      async getFileHandle(name: string, opts?: { create?: boolean }) {
        if (!files.has(name) && !opts?.create) throw new DOMException('missing', 'NotFoundError');
        return { async createWritable() { return { async write(b: Blob) { files.set(name, b.size); }, async close() {} }; } };
      },
    });
  });
  await page.goto('/?#edit');
  await convertThree(page);
  const downloads: any[] = []; page.on('download', d => downloads.push(d));
  await page.getByRole('button', { name: 'Save all (3 files)' }).click();
  await expect(page.getByText('Saved 3 files to “Downloads”.')).toBeVisible();
  const saved = await page.evaluate(() => [...(window as any).__saved.entries()]);
  expect(saved.map(([n]: [string]) => n)).toEqual(['logo_padded.png', 'logo_padded (2).png', 'photo_rotated.png', 'logo_padded (3).png']);
  expect(saved[0][1]).toBe(1); // the existing file was left alone
  expect(downloads).toHaveLength(0);
});

test('crop: 3:2, flips and grayscale, and a separate frame per file', async ({ page }) => {
  await addFiles(page, 'photo_rotated.jpg', 'logo_padded.png');
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Crop & rotate/ }).click();
  await page.waitForFunction(() => !document.documentElement.dataset.vt); // the card has finished growing into the workspace
  const foot = page.locator('.crop-foot .tnum');
  await expect(foot).toContainText('same frame for all 2 files');
  // Frame each file: the first file gets 3:2 + grayscale, the second keeps the shared frame.
  await page.getByRole('switch', { name: 'Frame each file separately' }).click();
  await page.getByRole('button', { name: '3:2', exact: true }).click();
  await page.getByRole('button', { name: 'Grayscale' }).click();
  await page.getByRole('button', { name: 'Flip left to right' }).click();
  await expect(page.locator('.stage img')).toHaveCSS('filter', 'grayscale(1)');
  await expect(foot).toContainText('frame for photo_rotated.jpg');
  await page.getByRole('button', { name: 'Next file' }).click();
  await expect(page.getByRole('button', { name: 'Original', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Grayscale' })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Previous file' }).click();
  await expect(page.getByRole('button', { name: '3:2', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await shot(page, 'step2-crop-each');
  await page.getByRole('button', { name: 'Crop 2 files' }).click();
  await expect(page.locator('.job-title')).toHaveCount(2);
});

test('pasting a screenshot adds it with a findable name', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 30; c.height = 20; c.getContext('2d').fillRect(0, 0, 30, 20);
    const blob: Blob = await new Promise(r => c.toBlob(b => r(b!), 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'image.png', { type: 'image/png' }));
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt }));
  });
  await expect(page.locator('.file-name')).toHaveText(/^Pasted image \d{4}-\d\d-\d\d \d{6}\.png$/);
  await expect(page.locator('.file-meta')).toContainText('30×20');
});

test('More options: quality for JPG, icon sizes for ICO', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await addFiles(page, 'logo_padded.png');
  await page.getByRole('radiogroup', { name: 'Turn into' }).getByRole('radio', { name: /^JPG/ }).click();
  await page.getByRole('button', { name: 'More options' }).click();
  await expect(page.getByRole('radio', { name: 'Balanced' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('radio', { name: 'Best quality' })).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('group', { name: 'Other formats' }).getByRole('button', { name: /ICO/ }).click();
  const sizes = page.getByRole('group', { name: 'Icon sizes in the file' });
  await expect(sizes.getByRole('button', { pressed: true })).toHaveText(['16', '32', '48', '256']);
  await sizes.getByRole('button', { name: '128' }).click();
  await sizes.getByRole('button', { name: '16', exact: true }).click();
  await shot(page, 'step2-more-options');
  await page.getByRole('button', { name: /^Turn .* into ICO$/ }).click();
  await expect(page.locator('.job-title')).toHaveText('logo_padded.ico');
});

test('PDF input offers a page resolution', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await addFiles(page, 'two_pages.pdf');
  await page.getByRole('radiogroup', { name: 'Turn into' }).getByRole('radio', { name: /^PNG/ }).click();
  await page.getByRole('button', { name: 'More options' }).click();
  const res = page.getByRole('radiogroup', { name: 'PDF pages as pictures' });
  await expect(res.getByRole('radio', { checked: true })).toHaveText('200 · standard');
  await res.getByRole('radio', { name: '72 · screen' }).click();
  await page.getByRole('button', { name: /^Turn .* into PNG$/ }).click();
  await expect(page.locator('.job-title')).toHaveText('two_pages.zip');
});

test('an advanced editor link appears when IT sets one', async ({ page }) => {
  await page.route('**/api/health', async route => {
    const r = await route.fetch(), body = await r.json();
    await route.fulfill({ response: r, json: { ...body, editor: { url: 'https://pdf.corp.example.com/', label: 'Stirling-PDF' } } });
  });
  await page.goto('/?#edit');
  const card = page.getByRole('link', { name: /Stirling-PDF/ });
  await expect(card).toHaveAttribute('href', 'https://pdf.corp.example.com/');
  await expect(card).toHaveAttribute('target', '_blank');
  await expect(card).toContainText('opens pdf.corp.example.com in a new tab');
});

test('Protect PDF: watermark, page numbers and a password', async ({ page }) => {
  await page.getByRole('button', { name: /Protect PDF/ }).click();
  await addFiles(page, 'two_pages.pdf');
  await expect(page.getByRole('switch', { name: 'Watermark' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.prot-wm')).toHaveText('DRAFT');
  await expect(page.locator('.prot-num')).toHaveText('1 / 2');
  await page.getByLabel('Watermark text').fill('CONFIDENTIAL');
  await page.getByRole('button', { name: 'Right' }).click();
  await page.getByRole('switch', { name: 'Password to open' }).click();
  const run = page.getByRole('button', { name: 'Protect 1 PDF' });
  await page.getByLabel('Open password').fill('short');
  await expect(page.getByText('At least 8 characters')).toBeVisible();
  await expect(run).toBeDisabled();
  await page.getByLabel('Open password').fill('correct horse');
  await expect(page.locator('.prot-lock')).toBeVisible();
  await shot(page, 'step2-protect');
  await run.click();
  await expect(page.locator('.job-title')).toHaveText('two_pages_protected.pdf');
  await expect(page.locator('.job-note')).toContainText("doesn't store it");
});

test('Redact PDF: find and mark, skip a mark, draw a box on a scan, then redact', async ({ page }) => {
  await page.getByRole('button', { name: /Redact PDF/ }).click();
  await addFiles(page, 'agreement.pdf');
  const marks = page.locator('.rd-page .rd-mark');
  const find = (name: string) => page.locator('.rd-find', { hasText: name });
  // Phone numbers and email addresses are on by default; account numbers are found but not marked until switched on.
  await expect(marks).toHaveCount(2);
  await expect(find('Account and ID numbers')).toContainText('1 found');
  await expect(find('Account and ID numbers')).toHaveAttribute('aria-pressed', 'false');
  await find('Account and ID numbers').click();
  await expect(marks).toHaveCount(3);
  await page.getByLabel('Names or words').fill('jordan mitchell');
  await page.getByRole('button', { name: 'Find', exact: true }).click();
  await expect(page.getByText('1 found for “jordan mitchell”')).toBeVisible();
  await expect(marks).toHaveCount(4);
  const email = page.getByRole('button', { name: 'Email address “jordan.m@example.com”: marked' });
  await email.click();
  await expect(page.getByRole('button', { name: 'Email address “jordan.m@example.com”: skipped' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'Redact 3 areas' })).toBeEnabled();
  await shot(page, 'step2-redact');
  // Page 2 is only a picture, so finding can't read it: draw a box instead.
  await expect(page.getByText("Page 2 is a scan, so finding can't read it. Drag boxes over what to hide.")).toBeVisible();
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await page.locator('.rd-page').scrollIntoViewIfNeeded();
  const box = (await page.locator('.rd-page').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.45);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.55, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Area you drew. Select to remove it.' })).toBeVisible();
  await page.getByRole('button', { name: 'Redact 4 areas' }).click();
  await expect(page.locator('.job-title')).toHaveText('agreement_redacted.pdf');
  await expect(page.locator('.job-note')).toHaveText('4 areas removed for good. Check every page before you send it.');
});

test('Redact PDF: nothing marked means nothing to run', async ({ page }) => {
  await page.getByRole('button', { name: /Redact PDF/ }).click();
  await addFiles(page, 'two_pages.pdf');
  await expect(page.locator('.rd-page img')).toBeVisible();
  await expect(page.getByText('Pick what to find, or drag over the page.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark something to redact' })).toBeDisabled();
});

async function lasso(page: Page, pts: [number, number][], opts: { hold?: boolean } = {}) {
  const stage = page.locator('.cut-stage');
  await stage.evaluate(el => el.scrollIntoView({ block: 'center' }));
  const b = (await stage.boundingBox())!, at = ([x, y]: [number, number]) => [b.x + b.width * x, b.y + b.height * y] as const;
  if (opts.hold) {
    await page.mouse.move(...at(pts[0])); await page.mouse.down();
    for (const p of pts.slice(1)) await page.mouse.move(...at(p), { steps: 4 });
    await page.mouse.up();
  } else for (const p of pts) await page.mouse.click(...at(p));
}
// A rough circle around the middle of the picture, as someone would drag it.
const ring = Array.from({ length: 24 }, (_, i) => [0.5 + 0.3 * Math.cos(i / 24 * 2 * Math.PI), 0.5 + 0.3 * Math.sin(i / 24 * 2 * Math.PI)] as [number, number]);

test('Cut out: freehand lasso, preview, then a transparent PNG', async ({ page }) => {
  await page.getByRole('button', { name: /Cut out/ }).first().click();
  await addFiles(page, 'photo_rotated.jpg');
  await expect(page.locator('.cut-hint')).toHaveText('Drag around the part to keep');
  await expect(page.getByRole('button', { name: 'Cut out 1 file' })).toBeDisabled();
  await lasso(page, ring, { hold: true });
  await expect(page.locator('.cut-hint')).toHaveText('Selection closed · preview or cut out');
  await page.getByRole('button', { name: 'Preview cut-out' }).click();
  await expect(page.locator('.cut-stage svg image')).toHaveCount(1);
  await shot(page, 'step2-cutout');
  await page.getByRole('button', { name: 'Back to selection' }).click();
  await page.getByRole('button', { name: 'Cut out 1 file' }).click();
  await expect(page.locator('.job-title')).toHaveText('photo_rotated_cutout.png');
});

test('Cut out: points mode, Backspace and Enter, keep outside on white', async ({ page }) => {
  await page.getByRole('button', { name: /Cut out/ }).first().click();
  await addFiles(page, 'photo_rotated.jpg');
  await page.getByRole('button', { name: 'Points', exact: true }).click();
  await expect(page.locator('.cut-hint')).toHaveText('Click to place the first point');
  await lasso(page, [[0.2, 0.2], [0.8, 0.2], [0.8, 0.6], [0.5, 0.9]]);
  await expect(page.locator('.cut-dot')).toHaveCount(4);
  await page.keyboard.press('Backspace');
  await expect(page.locator('.cut-dot')).toHaveCount(3);
  await page.keyboard.press('Enter');
  await expect(page.locator('.cut-hint')).toHaveText('Selection closed · preview or cut out');
  await page.getByRole('button', { name: 'Outside' }).click();
  await page.getByRole('button', { name: 'White', exact: true }).click();
  await expect(page.getByText('Saves a full-resolution JPG of the whole picture')).toBeVisible();
  await page.getByRole('button', { name: 'Cut out 1 file' }).click();
  await expect(page.locator('.job-title')).toHaveText('photo_rotated_cutout.jpg');
});

test('Cut out: the magic wand selects an area of similar colour, and Backspace takes a click back', async ({ page }) => {
  await page.getByRole('button', { name: /Cut out/ }).first().click();
  await addFiles(page, 'photo_rotated.jpg');
  await page.getByRole('button', { name: 'Magic wand' }).click();
  await expect(page.locator('.cut-hint')).toHaveText('Click a plain area, like the sky or a wall');
  await expect(page.getByText('Tolerance · 32')).toBeVisible();
  await lasso(page, [[0.5, 0.2], [0.5, 0.8]]);
  await expect(page.locator('.cut-seed')).toHaveCount(2);
  await expect(page.locator('.cut-stage svg > image')).toHaveCount(1); // the tinted area
  await page.keyboard.press('Backspace');
  await expect(page.locator('.cut-seed')).toHaveCount(1);
  await page.getByRole('button', { name: 'Outside' }).click();
  await shot(page, 'step2-wand');
  await page.getByRole('button', { name: 'Cut out 1 file' }).click();
  await expect(page.locator('.job-title')).toHaveText('photo_rotated_cutout.png');
});

test('Cut out works in browser mode too', async ({ page }) => {
  await page.goto('/?mode=browser#edit');
  await page.getByRole('button', { name: /Cut out/ }).first().click();
  await addFiles(page, 'logo_padded.png');
  await lasso(page, ring, { hold: true });
  await page.getByRole('button', { name: 'Cut out 1 file' }).click();
  await expect(page.locator('.job-title')).toHaveText('logo_padded_cutout.png');
  await expect(page.locator('.job-sub')).not.toContainText("Didn't work");
});

test('The magic wand works in browser mode too', async ({ page }) => {
  await page.goto('/?mode=browser#edit');
  await page.getByRole('button', { name: /Cut out/ }).first().click();
  await addFiles(page, 'logo_padded.png');
  await page.getByRole('button', { name: 'Magic wand' }).click();
  await lasso(page, [[0.5, 0.5]]);
  await page.getByRole('button', { name: 'Cut out 1 file' }).click();
  await expect(page.locator('.job-title')).toHaveText('logo_padded_cutout.png');
  await expect(page.locator('.job-sub')).toContainText('→'); // the lime block alone, trimmed: smaller than the picture
});

test('Trace to SVG: black and white, simple detail', async ({ page }) => {
  await page.getByRole('button', { name: /Trace to SVG/ }).click();
  await addFiles(page, 'logo_padded.png');
  await expect(page.getByText('Full colour suits logos')).toBeVisible();
  await page.getByRole('button', { name: 'Black & white' }).click();
  await page.getByRole('button', { name: 'Simple', exact: true }).click();
  await expect(page.getByText('Black & white suits signatures')).toBeVisible();
  await page.getByRole('button', { name: 'Trace 1 file' }).click();
  await expect(page.locator('.job-title')).toHaveText('logo_padded_traced.svg');
});

test('Trace to SVG is server only', async ({ page }) => {
  await page.goto('/?mode=browser#edit');
  await expect(page.getByRole('button', { name: /Trace to SVG/ })).toBeDisabled();
  await addFiles(page, 'logo_padded.png');
  await expect(page.getByRole('group', { name: 'Edit tools' }).getByText('Trace to SVG')).toHaveCount(0);
});

test('Adjust photo: presets, sliders and a before/after divider', async ({ page }) => {
  await page.getByRole('button', { name: /Adjust photo/ }).click();
  await addFiles(page, 'photo_rotated.jpg');
  await expect(page.getByRole('button', { name: 'Original' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Black & white' }).click();
  await expect(page.locator('.adj-grid .tnum')).toHaveText(['0', '+12', '-50', '0']);
  await expect(page.locator('feColorMatrix')).toHaveAttribute('values', /^0\.238/);
  await page.getByLabel('Warmth').fill('20');
  await expect(page.getByRole('button', { name: 'Black & white' })).toHaveAttribute('aria-pressed', 'false');
  await page.getByLabel('Before and after divider').fill('30');
  await expect(page.locator('.cmp-before')).toHaveAttribute('style', /inset\(0px 70% 0px 0px\)|inset\(0 70% 0 0\)/);
  await shot(page, 'step2-adjust');
  await page.getByRole('button', { name: 'Adjust 1 file' }).click();
  await expect(page.locator('.job-title')).toHaveText('photo_rotated_adjusted.jpg');
});

test('Adjust photo works in browser mode too', async ({ page }) => {
  await page.goto('/?mode=browser#edit');
  await addFiles(page, 'logo_padded.png');
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Adjust photo/ }).click();
  await page.getByRole('button', { name: 'Vivid' }).click();
  await page.getByRole('button', { name: 'Adjust 1 file' }).click();
  await expect(page.locator('.job-title')).toHaveText('logo_padded_adjusted.png');
});

test('Rename files: pattern, live preview, clash warning, then renamed copies', async ({ page }) => {
  await page.getByRole('button', { name: /Rename files/ }).click();
  await addFiles(page, 'photo_rotated.jpg', 'two_pages.pdf', 'logo_padded.png', 'logo_padded.png');
  const after = page.locator('.rn-to');
  await expect(after).toHaveText(['photo_rotated_01.jpg', 'two_pages_02.pdf', 'logo_padded_03.png', 'logo_padded_04.png']);
  const pattern = page.getByLabel('Name pattern');
  await pattern.fill('Site Visit');
  await expect(page.getByRole('alert')).toHaveText('Some files would get the same name. Add {n} or {name}.');
  await expect(page.locator('.rn-to.is-bad')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Rename 4 files' })).toBeDisabled();
  await page.getByRole('button', { name: '{n}' }).click();
  await page.getByRole('switch', { name: 'Lower case' }).click();
  await page.getByRole('switch', { name: 'Spaces → dashes' }).click();
  await expect(after).toHaveText(['site-visit01.jpg', 'site-visit02.pdf', 'site-visit03.png', 'site-visit04.png']);
  await pattern.fill('a:b');
  await expect(page.getByRole('alert')).toContainText("Names can't contain");
  await pattern.fill('visit_{n}');
  await shot(page, 'step2-rename');
  await page.getByRole('button', { name: 'Rename 4 files' }).click();
  await expect(page.getByText('4 files ready')).toBeVisible();
  await expect(page.locator('.job-title')).toHaveText(['visit_01.jpg', 'visit_02.pdf', 'visit_03.png', 'visit_04.png']);
});

test('Rename files works without the server', async ({ page }) => {
  await page.goto('/?mode=browser#edit');
  await addFiles(page, 'logo_padded.png');
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Rename files/ }).click();
  await page.getByLabel('Name pattern').fill('logo');
  await page.getByRole('button', { name: 'Rename 1 file' }).click();
  await expect(page.locator('.job-title')).toHaveText('logo.png');
});

async function dropWeb(page: Page, data: Record<string, string>) {
  await page.evaluate(d => {
    const dt = new DataTransfer();
    for (const [k, v] of Object.entries(d)) dt.setData(k, v);
    for (const type of ['dragenter', 'dragover', 'drop']) window.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, data);
}

test('a picture dragged from another web page is copied in the browser', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  // Same-origin stands in for a site that allows copying.
  await dropWeb(page, { 'text/html': '<a href="/x"><img src="http://localhost:8766/favicon-32.png"></a>', 'text/uri-list': 'http://localhost:8766/x' });
  await expect(page.locator('.file-name')).toHaveText('favicon-32.png');
  await expect(page.locator('.file-meta')).toContainText('32×32');
});

test('a site that blocks copying gets a clear next step, and the server is never asked', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  const outbound: string[] = [];
  page.on('request', r => { if (r.url().startsWith('http://localhost:8766/api/')) outbound.push(r.url()); });
  await page.route('https://pictures.example.com/**', route => route.abort());
  await dropWeb(page, { 'text/uri-list': 'https://pictures.example.com/site%20photo.jpg' });
  await expect(page.locator('.file-name')).toHaveText('site photo.jpg');
  await expect(page.locator('.file-err')).toHaveText("That site doesn't let other pages copy its pictures. Save the picture to your computer first, then add it here.");
  expect(outbound).toEqual([]);
});

test('dragging the page\'s own pictures adds nothing', async ({ page }) => {
  await page.locator('.home').dispatchEvent('dragstart');
  await dropWeb(page, { 'text/uri-list': 'http://localhost:8766/img/hero.svg' });
  await page.locator('.home').dispatchEvent('dragend');
  await expect(page.locator('main')).toHaveAttribute('data-files', '0');
});

// --- Review fixes (2026-10-27): server detection, retention copy, late web pictures -----------------------------

test('only a real FileMill health answer means server mode', async ({ page }) => {
  for (const [what, fulfil] of [
    ['an HTML sign-in page', { status: 200, contentType: 'text/html', body: '<html><body>Sign in</body></html>' }],
    ['broken JSON', { status: 200, contentType: 'application/json', body: '{"ok": tr' }],
    ['JSON that isn\'t FileMill', { status: 200, json: { status: 'up' } }],
  ] as const) {
    await page.unrouteAll();
    await page.route('**/api/health', route => route.fulfill(fulfil));
    await page.goto('/?#edit'); await page.reload();
    await expect(page.locator('footer'), what).toContainText('Server answered unexpectedly · working in this browser');
  }
  await page.unrouteAll();
  await page.route('**/api/health', route => route.abort());
  await page.goto('/?#edit'); await page.reload();
  await expect(page.locator('footer')).toContainText('Server not connected · working in this browser');
});

test('a server that never answers gives up after a few seconds', async ({ page }) => {
  await page.route('**/api/health', () => { /* never answers */ });
  await page.goto('/?#edit');
  await expect(page.locator('footer')).toContainText('Server too slow to answer · working in this browser', { timeout: 8000 });
});

test('retention copy follows the server setting, and browser mode makes no server promise', async ({ page }) => {
  await page.route('**/api/health', async route => {
    const r = await route.fetch(), body = await r.json();
    await route.fulfill({ response: r, json: { ...body, limits: { ...body.limits, ttl_min: 90 } } });
  });
  await page.goto('/?');
  await expect(page.locator('.welcome')).toContainText('deleted from FileMill after 90 minutes');
  await page.unrouteAll();
  await page.goto('/?mode=browser');
  await expect(page.locator('footer')).toContainText('Browser demo · working in this browser');
  await expect(page.locator('.welcome')).toContainText('Nothing leaves this computer.');
  await expect(page.locator('.welcome')).not.toContainText('deleted from FileMill');
});

test('a web picture that arrives after a batch started is not added and leaves the batch alone', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>(r => (release = r));
  await page.route('**/favicon-32.png', async route => { await held; await route.continue(); });
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await addFiles(page, 'photo_rotated.jpg');
  await dropWeb(page, { 'text/uri-list': 'http://localhost:8766/favicon-32.png' });
  await page.getByRole('radio', { name: /^PNG/ }).click();
  await page.getByRole('button', { name: /^Turn .* into PNG$/ }).click();
  release();
  await expect(page.locator('.job-title')).toHaveText('photo_rotated.png');
  await expect(page.locator('.cv-res')).toHaveCount(1);
  await expect(page.getByText('“favicon-32.png” arrived after these files started, so it wasn\'t added. Drop it in again.')).toBeVisible();
});

test('What can I convert? shows what works on this server', async ({ page }) => {
  await page.goto('/?');
  await page.getByRole('button', { name: 'What can I convert?' }).click();
  const dlg = page.getByRole('dialog', { name: 'What can I convert?' });
  await expect(dlg.getByRole('row', { name: /^HEIC/ }).getByRole('cell').first()).toHaveText('Yes');
  await expect(dlg.getByRole('row', { name: /^Word, Excel/ })).toContainText('Off');
});

test('the skip link jumps past the header', async ({ page }) => {
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to the content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
});

test('a picture result can be copied to the clipboard as PNG (FM-105)', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await addFiles(page, 'photo_rotated.jpg');
  await page.getByRole('radio', { name: /^JPG/ }).click();
  await page.getByRole('button', { name: /^Turn .* into JPG$/ }).click();
  const copy = page.getByRole('button', { name: 'Copy photo_rotated.jpg' });
  await copy.click();
  await expect(copy).toHaveText('Copied');
  const types = await page.evaluate(async () => (await navigator.clipboard.read()).flatMap(i => i.types));
  expect(types).toContain('image/png');
});

test('PDF results have no Copy button', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await addFiles(page, 'photo_rotated.jpg');
  await page.getByRole('radiogroup', { name: 'Turn into' }).getByRole('radio', { name: /^PDF/ }).click();
  await page.getByRole('button', { name: /^Turn .* into PDF$/ }).click();
  await expect(page.locator('.job-title')).toHaveText('photo_rotated.pdf');
  await expect(page.locator('.jobs').getByRole('button', { name: /^Copy / })).toHaveCount(0);
});

// --- Ctrl+K search (FM-100) -----------------------------------------------------------------------------------

test('Ctrl+K finds a tool by an everyday word and goes straight to it', async ({ page }) => {
  await addFiles(page, 'photo_rotated.jpg');
  await page.keyboard.press('Control+k');
  const box = page.getByRole('combobox');
  await expect(box).toBeFocused();
  await box.fill('shrink');
  await expect(page.getByRole('option').first()).toContainText('Compress');
  await shot(page, 'search');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Compress 1 file' })).toBeVisible();
});

test('search: arrows move, words like "black out" find Redact, Escape closes and gives focus back', async ({ page }) => {
  const btn = page.getByRole('button', { name: 'Search tools and formats' });
  await btn.click();
  const box = page.getByRole('combobox');
  await box.fill('black out');
  await expect(page.getByRole('option')).toHaveText([/Redact PDF/]);
  await box.fill('iphone');
  const options = page.getByRole('option');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(box).toHaveAttribute('aria-activedescendant', await options.nth(1).getAttribute('id') as string);
  await box.fill('zzzz');
  await expect(page.getByText('Nothing matched “zzzz”')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(btn).toBeFocused();
});

test('search in browser mode marks server-only tools and skips them', async ({ page }) => {
  await page.goto('/?mode=browser#edit');
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox').fill('password');
  const opt = page.getByRole('option', { name: /Protect PDF/ });
  await expect(opt).toHaveAttribute('aria-disabled', 'true');
  await expect(opt).toContainText('Needs the server');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible(); // nothing happened
  await page.getByRole('combobox').fill('png');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Drop files here')).toBeVisible();
});

test('when the server says "busy" (fair use), the page waits and carries on by itself (FM-115)', async ({ page }) => {
  let n = 0;
  await page.route('**/api/convert', async route => {
    if (++n === 1) return route.fulfill({ status: 429, headers: { 'Retry-After': '1' }, json: { detail: 'busy' } });
    return route.continue();
  });
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await addFiles(page, 'photo_rotated.jpg');
  await page.getByRole('radiogroup', { name: 'Turn into' }).getByRole('radio', { name: /^PNG/ }).click();
  await page.getByRole('button', { name: /^Turn .* into PNG$/ }).click();
  await expect(page.locator('.job-title')).toHaveText('photo_rotated.png');
  expect(n).toBe(2);
});

// Shrink to a target size (FM-116): a noisy photo made in the page, so it's big enough to need it.
async function bigPhoto(page: Page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1200;
    const x = c.getContext('2d')!, d = x.createImageData(c.width, c.height);
    for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : (Math.random() * 255) | 0;
    x.putImageData(d, 0, 0);
    return c.toDataURL('image/jpeg', 0.95).split(',')[1];
  });
  await page.locator('input[type=file]').setInputFiles({ name: 'site-photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') });
  await expect(page.locator('main')).toHaveAttribute('data-files', '1');
}

for (const mode of ['server', 'browser']) {
  test(`Compress: get a photo under a size (${mode})`, async ({ page }) => {
    if (mode === 'browser') await page.goto('/?mode=browser#edit');
    await bigPhoto(page);
    await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /^Compress(?! PDF)/ }).click();
    await page.getByRole('button', { name: 'Under a size' }).click();
    await expect(page.getByRole('button', { name: '2 MB' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: '500 KB' }).click();
    if (mode === 'server') await shot(page, 'step2-shrink');
    await page.getByRole('button', { name: 'Compress 1 file' }).click();
    await expect(page.locator('.job-title')).toHaveText('site-photo_compressed.jpg');
    await expect(page.locator('.job-note')).toContainText(/^Now \d+(\.\d)? KB: quality \d+/);
  });
}

test('Compress PDF: under a size, typed in MB', async ({ page }) => {
  await addFiles(page, 'two_pages.pdf');
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Compress PDF/ }).click();
  await page.getByRole('button', { name: 'Under a size' }).click();
  await page.getByLabel('Or type a size in MB').fill('0.5');
  await page.getByLabel('Or type a size in MB').blur();
  await expect(page.getByRole('button', { name: '500 KB' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Compress 1 PDF' }).click();
  await expect(page.locator('.job-note')).toHaveText('Already under 500 KB. You get the original.');
});

test('Compress PDF: when it can’t get under the size, the best copy and a split (Edit v2)', async ({ page }) => {
  const MB = 1048576, meta = { missed: { target_kb: 2000, before: Math.round(18.4 * MB), after: Math.round(6.1 * MB), pages: 24, parts: 4, part_bytes: Math.round(1.53 * MB) } };
  await page.route('**/api/tools/pdfcompress', async route => {
    const asked = route.request().postDataBuffer()!.toString('latin1');
    if (asked.includes('"split":4')) return route.fulfill({ status: 200, contentType: 'application/zip', body: 'PK',
      headers: { 'Content-Disposition': 'attachment; filename="two_pages_split.zip"', 'X-FileMill-Note': 'Split into 4 PDFs.',
        'X-FileMill-Meta': JSON.stringify({ parts: [1, 2, 3, 4].map(i => ({ name: `two_pages_part${i}.pdf`, pages: `${i * 6 - 5}-${i * 6}`, bytes: Math.round(1.5 * MB) })) }) } });
    await route.fulfill({ status: 200, contentType: 'application/pdf', body: '%PDF-1.7',
      headers: { 'Content-Disposition': 'attachment; filename="two_pages_compressed.pdf"', 'X-FileMill-Note': "It can't get under 2 MB. The smallest it can make is 6.1 MB, because 24 pages of pictures are a lot for one file.", 'X-FileMill-Meta': JSON.stringify(meta) } });
  });
  await addFiles(page, 'two_pages.pdf');
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Compress PDF/ }).click();
  await page.getByRole('button', { name: 'Compress 1 PDF' }).click();
  const card = page.locator('.miss');
  await expect(card).toContainText('It can’t get under 2 MB');
  await expect(card).toContainText('What FileMill did: 18.40 MB → 6.10 MB, 67% smaller.');
  await expect(card.getByRole('link', { name: 'Save the 6.10 MB copy' })).toBeVisible();
  await expect(card).toContainText('4 files of about 6 pages each would be about 1.53 MB each.');
  await shot(page, 'shrink-missed');
  await card.getByRole('button', { name: 'Split it into 4 PDFs' }).click();
  await expect(page.locator('.miss.is-split')).toContainText('Split into 4 PDFs');
  await expect(page.locator('.miss-parts li')).toHaveCount(4);
  await expect(page.getByRole('link', { name: 'Save all (4 files, zip)' })).toBeVisible();
});

// Sign a PDF (FM-117, mock "FileMill Sign a PDF").
async function openSign(page: Page) {
  await page.getByRole('button', { name: /Sign a PDF/ }).first().click();
  await addFiles(page, 'two_pages.pdf');
  await expect(page.locator('.sg-page img')).toBeVisible();
}

test('Sign a PDF: draw a signature, place it with the keyboard, add a date, and save a signed copy', async ({ page }) => {
  await openSign(page);
  await expect(page.getByRole('button', { name: 'Make your signature first' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Use this signature' })).toBeDisabled();
  const pad = page.getByLabel('Signature pad');
  await pad.scrollIntoViewIfNeeded();
  const b = (await pad.boundingBox())!;
  await page.mouse.move(b.x + 40, b.y + 120);
  await page.mouse.down();
  for (const [x, y] of [[80, 60], [120, 130], [170, 50], [220, 120], [270, 70]]) await page.mouse.move(b.x + x, b.y + y, { steps: 4 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Use this signature' }).click();

  const sig = page.getByRole('button', { name: /^Signature on page 1/ });
  await expect(sig).toBeFocused();
  const before = (await sig.boundingBox())!;
  await page.keyboard.press('Shift+ArrowUp');
  await expect.poll(async () => (await sig.boundingBox())!.y).toBeLessThan(before.y - 5);
  await page.getByRole('button', { name: '+ Date' }).click();
  await expect(page.getByRole('button', { name: /^Date on page 1/ })).toBeVisible();
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.locator('.pager-label').first()).toHaveText('Page 2 of 2');
  await page.getByRole('button', { name: '+ Text' }).click();
  await page.getByLabel('Text in the box').fill('Received');
  await page.keyboard.press('Tab');
  await expect(page.locator('.sg-rows li')).toHaveCount(3);
  await shot(page, 'step2-sign');
  await page.getByRole('button', { name: 'Remove text on page 2' }).click();
  await expect(page.locator('.sg-rows li')).toHaveCount(2);

  await page.getByRole('button', { name: 'Sign and save as new PDF' }).click();
  await expect(page.locator('.job-title')).toHaveText('two_pages_signed.pdf');
  await expect(page.locator('.job-note')).toHaveText("Signed: 2 items on 1 page. This adds a picture of your signature. It isn't a certified digital signature.");
});

test('Sign a PDF: a typed signature in a handwriting style', async ({ page }) => {
  await openSign(page);
  await page.getByRole('tab', { name: 'Type' }).click();
  await expect(page.getByRole('tab', { name: 'Type' })).toHaveAttribute('aria-selected', 'true');
  await page.getByLabel('Your name').fill('Dana Whitfield');
  await page.getByRole('radio', { name: 'Style 2' }).click();
  await expect(page.getByRole('radio', { name: 'Style 2' })).toHaveAttribute('aria-checked', 'true');
  await shot(page, 'step2-sign-type');
  await page.getByRole('button', { name: 'Use this signature' }).click();
  await expect(page.getByRole('img', { name: 'Your signature' })).toBeVisible();
  await page.getByRole('button', { name: '+ Initials' }).click();
  await expect(page.getByRole('textbox', { name: 'Initials' })).toHaveValue('DW');
  await page.getByRole('button', { name: 'Sign and save as new PDF' }).click();
  await expect(page.locator('.job-title')).toHaveText('two_pages_signed.pdf');
});

// Blur or pixelate (FM-106).
for (const mode of ['server', 'browser']) {
  test(`Blur or pixelate: drag over part of a picture, remove a box, then save (${mode})`, async ({ page }) => {
    if (mode === 'browser') await page.goto('/?mode=browser#edit');
    await addFiles(page, 'logo_padded.png');
    await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Blur or pixelate/ }).click();
    await page.waitForFunction(() => !document.documentElement.dataset.vt); // the card has finished growing into the workspace
    await expect(page.getByRole('button', { name: 'Mark something to hide' })).toBeDisabled();
    const stage = page.locator('.bl-stage');
    await stage.scrollIntoViewIfNeeded();
    const b = (await stage.boundingBox())!;
    for (const [x0, y0, x1, y1] of [[0.1, 0.1, 0.4, 0.4], [0.6, 0.6, 0.9, 0.9]]) {
      await page.mouse.move(b.x + b.width * x0, b.y + b.height * y0);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width * x1, b.y + b.height * y1, { steps: 5 });
      await page.mouse.up();
    }
    await expect(page.locator('.bl-box')).toHaveCount(2);
    await page.getByRole('button', { name: 'Hidden area 2. Select to remove it.' }).click();
    await expect(page.locator('.bl-box')).toHaveCount(1);
    await page.getByRole('group', { name: 'How to hide it' }).getByRole('button', { name: 'Pixelate' }).click();
    if (mode === 'server') await shot(page, 'step2-blur');
    await page.getByRole('button', { name: 'Pixelate 1 picture' }).click();
    await expect(page.locator('.job-title')).toHaveText('logo_padded_blurred.png');
    await expect(page.locator('.job-note')).toContainText('1 area pixelated for good.');
  });
}

// Before/after preview for Compress and Resize (FM-111).
test('Compress and Resize show a before/after preview with both sizes', async ({ page }) => {
  await bigPhoto(page);
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /^Compress(?! PDF)/ }).click();
  const sizes = page.locator('.tl-sizes strong');
  await expect(sizes).toHaveText(/^\d.* MB → \d.* (KB|MB)$/);
  await expect(page.getByRole('img', { name: 'site-photo.jpg, detail after compressing' })).toBeVisible();
  const first = await sizes.textContent();
  await page.getByRole('slider', { name: /^Quality/ }).fill('40');
  await expect(sizes).not.toHaveText(first!);
  await shot(page, 'step2-compress-preview');
  await page.getByRole('button', { name: 'All Edit tools' }).click();
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /^Resize/ }).click();
  await expect(page.getByRole('img', { name: 'site-photo.jpg, detail after resizing' })).toBeVisible();
  await page.getByLabel('Before and after divider').fill('20');
  await expect(page.locator('.tl-cmp .cmp-before')).toHaveAttribute('style', /inset\(0px 80% 0px 0px\)|inset\(0 80% 0 0\)/);
});

test('No preview for pictures this browser cannot open, and the tool still works', async ({ page }) => {
  await addFiles(page, 'photo.heic');
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /^Resize/ }).click();
  await expect(page.getByText("No preview for photo.heic: this browser can't open it. The server will still resize it.")).toBeVisible();
});

// Full-screen tool leftovers (FM-143 G, mock "FileMill Edit v2").
test('Crop to an exact size; a true 100% zoom and the zoom keys; finished files ticked', async ({ page }) => {
  await addFiles(page, 'photo_rotated.jpg');
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Crop & rotate/ }).click();
  await page.waitForFunction(() => !document.documentElement.dataset.vt);
  await page.getByRole('button', { name: /^Email signature/ }).click();
  await expect(page.getByLabel('Width in pixels')).toHaveValue('600');
  await expect(page.getByLabel('Height in pixels')).toHaveValue('200');
  await expect(page.getByText('saved at exactly 600 × 200 px')).toBeVisible();
  await page.getByLabel('Lock ratio').check();
  await page.getByLabel('Width in pixels').fill('300');
  await expect(page.getByLabel('Height in pixels')).toHaveValue('100');
  // Zoom: 100% is actual pixels; + and − step; 0 fits.
  const zoom = page.getByRole('group', { name: 'Zoom' });
  await zoom.getByRole('button', { name: '100%' }).click();
  await expect(zoom.getByRole('button', { name: '100%' })).toHaveAttribute('aria-pressed', 'true');
  await expect(zoom.locator('.tnum')).toHaveText('100%');
  await page.locator('body').press('-');
  await expect(zoom.locator('.tnum')).toHaveText('80%');
  await page.locator('body').press('0');
  await expect(zoom.getByRole('button', { name: 'Fit' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^Crop 1/ }).click();
  await expect(page.locator('.ws-file .ws-tick')).toHaveCount(1);
  await expect(page.locator('.job-sub').first()).toContainText('→');
});

test('Cut out: remove a plain background by clicking it', async ({ page }) => {
  await page.getByRole('button', { name: /Cut out/ }).first().click();
  await addFiles(page, 'logo_padded.png');
  await page.getByRole('button', { name: 'Plain background' }).click();
  await expect(page.locator('.cut-hint')).toHaveText('Click the background colour');
  await expect(page.getByRole('group', { name: 'Keep' })).toHaveCount(0);
  await lasso(page, [[0.03, 0.03]]);
  await expect(page.locator('.cut-seed')).toHaveCount(1);
  await lasso(page, [[0.97, 0.97]]);
  await expect(page.locator('.cut-seed')).toHaveCount(1); // a new click replaces the colour
  await page.getByRole('button', { name: 'Cut out 1 file' }).click();
  await expect(page.locator('.job-title')).toHaveText('logo_padded_cutout.png');
});

// Crop handles and a Free shape (FM-074).
test('Crop: drag a corner or edge, a Free shape, and Alt+arrows to resize', async ({ page }) => {
  await addFiles(page, 'photo_rotated.jpg');
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Crop & rotate/ }).click();
  await page.waitForFunction(() => !document.documentElement.dataset.vt); // the card has finished growing into the workspace
  const size = page.locator('.crop-foot strong'), stage = page.locator('.stage');
  await stage.scrollIntoViewIfNeeded();
  await expect(page.locator('.frame .handle')).toHaveCount(4);
  const before = await size.textContent();
  // A corner keeps the shape and makes the frame smaller.
  const se = (await page.locator('.handle.is-se').boundingBox())!, sb = (await stage.boundingBox())!;
  await page.mouse.move(se.x + 8, se.y + 8); await page.mouse.down();
  await page.mouse.move(sb.x + sb.width * 0.6, sb.y + sb.height * 0.6, { steps: 5 }); await page.mouse.up();
  await expect(page.getByText(/^Frame size · \d+%$/)).not.toHaveText('Frame size · 90%');
  // Free: edges too, any shape.
  await page.getByRole('group', { name: 'Shape' }).getByRole('button', { name: 'Free' }).click();
  await expect(page.locator('.frame .handle')).toHaveCount(8);
  const e = (await page.locator('.handle.is-e').boundingBox())!;
  await page.mouse.move(e.x + 8, e.y + 8); await page.mouse.down();
  await page.mouse.move(sb.x + sb.width * 0.3, e.y + 8, { steps: 5 }); await page.mouse.up();
  const [w1, h1] = (await size.textContent())!.match(/\d+/g)!.map(Number);
  expect(w1).toBeLessThan(h1);
  await stage.focus();
  await page.keyboard.press('Alt+ArrowDown');
  await expect(size).not.toHaveText(`${w1} × ${h1} px`);
  expect(await size.textContent()).not.toBe(before);
  await shot(page, 'step2-crop-free');
  await page.getByRole('button', { name: 'Crop 1 file' }).click();
  await expect(page.locator('.job-title')).toHaveText('photo_rotated_cropped.jpg');
});

// Combining selections in Cut out (FM-084).
for (const mode of ['server', 'browser']) {
  test(`Cut out: add with Shift and subtract with the buttons (${mode})`, async ({ page }) => {
    if (mode === 'browser') await page.goto('/?mode=browser#edit');
    await addFiles(page, 'logo_padded.png');
    await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Cut out/ }).click();
    await page.waitForFunction(() => !document.documentElement.dataset.vt); // the card has finished growing into the workspace
    const stage = page.locator('.cut-stage');
    await stage.scrollIntoViewIfNeeded();
    const b = (await stage.boundingBox())!;
    const loop = async (cx: number, cy: number, r: number) => {
      await page.mouse.move(b.x + b.width * (cx + r), b.y + b.height * cy); await page.mouse.down();
      for (let i = 1; i <= 16; i++) { const a = i / 16 * Math.PI * 2; await page.mouse.move(b.x + b.width * (cx + r * Math.cos(a)), b.y + b.height * (cy + r * Math.sin(a))); }
      await page.mouse.up();
    };
    await loop(0.3, 0.3, 0.2);
    await expect(page.getByRole('group', { name: 'Next outline' })).toBeVisible();
    await page.keyboard.down('Shift'); await loop(0.7, 0.7, 0.2); await page.keyboard.up('Shift');
    await expect(page.getByText('1 more outline combined.', { exact: false })).toBeVisible();
    await page.getByRole('group', { name: 'Next outline' }).getByRole('button', { name: 'Subtract' }).click();
    await loop(0.3, 0.3, 0.08);
    await expect(page.getByText('2 more outlines combined.', { exact: false })).toBeVisible();
    await expect(page.locator('.cut-line.is-subtract')).toHaveCount(1);
    if (mode === 'server') await shot(page, 'step2-cutout-combined');
    await page.getByRole('button', { name: 'Cut out 1 file' }).click();
    await expect(page.locator('.job-title')).toHaveText('logo_padded_cutout.png');
  });
}

// The workspace for hands-on tools (FM-118, mock "FileMill Workspace").
test('Workspace: hand-off, zoom, files, Back keeps the work, and the result inside', async ({ page }) => {
  await addFiles(page, 'logo_padded.png', 'photo_rotated.jpg', 'two_pages.pdf');
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Blur or pixelate/ }).click();
  await page.waitForFunction(() => !document.documentElement.dataset.vt); // the card has finished growing into the workspace

  const ws = page.getByRole('region', { name: 'Blur or pixelate editor' });
  await expect(ws.getByRole('heading', { name: 'Blur or pixelate', level: 1 })).toBeVisible();
  await expect(ws.locator('.ws-file')).toHaveCount(2);
  const stage = page.locator('.bl-stage'), w0 = (await stage.boundingBox())!.width;
  const pct = ws.getByRole('group', { name: 'Zoom' }).locator('.tnum'), p0 = parseInt((await pct.textContent())!, 10);
  await ws.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(async () => parseInt((await pct.textContent())!, 10)).toBeGreaterThan(p0); // % of the real size
  await expect.poll(async () => (await stage.boundingBox())!.width).toBeGreaterThan(w0 * 1.2);
  await ws.getByRole('button', { name: 'Fit' }).click();

  // Mark the second picture, then go back and in again: the box is still there.
  await ws.locator('.ws-file').nth(1).click();
  await expect(ws.locator('.ws-name')).toHaveText('photo_rotated.jpg');
  const b = (await stage.boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.2); await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.5, { steps: 4 }); await page.mouse.up();
  await expect(page.locator('.bl-box')).toHaveCount(1);
  await shot(page, 'workspace-blur');
  await ws.getByRole('button', { name: 'Back to FileMill' }).click();
  await page.waitForFunction(() => !document.documentElement.dataset.vt);
  await expect(page.getByText('Blur or pixelate opens in the editor')).toBeVisible();
  await page.getByRole('button', { name: 'Open the editor' }).click();
  await page.waitForFunction(() => !document.documentElement.dataset.vt);
  await ws.locator('.ws-file').nth(1).click();
  await expect(page.locator('.bl-box')).toHaveCount(1);

  await page.getByRole('button', { name: 'Blur 1 picture' }).click();
  await expect(ws.locator('.job-title')).toHaveText('photo_rotated_blurred.jpg');
  await expect(ws.getByRole('link', { name: 'Save photo_rotated_blurred.jpg' })).toBeVisible();
  await ws.getByRole('button', { name: 'Make changes' }).click();
  await expect(page.getByRole('button', { name: 'Blur 1 picture' })).toBeVisible();
});

// Text recognition (FM-059, FM-112). This test server has no OCR engine, so the second test stands in for one.
test('Text recognition stays out of the way until the server has it', async ({ page }) => {
  await expect(page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /^Searchable PDF/ })).toContainText('Not set up on this server');
  await addFiles(page, 'photo_rotated.jpg');
  await expect(page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Copy text/ })).toHaveCount(0);
});

test('Copy text: pick the languages, read a picture, copy the text', async ({ page }) => {
  await page.route('**/api/health', async route => {
    const r = await route.fetch(), body = await r.json();
    await route.fulfill({ response: r, json: { ...body, engines: { ...body.engines, ocr: true }, ocr_langs: ['deu', 'eng', 'fra'] } });
  });
  let sent = '';
  await page.route('**/api/tools/text', async route => {
    sent = route.request().postDataBuffer()!.toString('latin1');
    await route.fulfill({ status: 200, contentType: 'text/plain; charset=utf-8', body: 'Invoice 4471\nBrightline Supplies\n',
      headers: { 'Content-Disposition': 'attachment; filename="photo_rotated.txt"', 'X-FileMill-Note': '4 words found. Read with text recognition, so check names and numbers.', 'X-FileMill-Meta': '{"unsure":["4471"]}' } });
  });
  await page.goto('/?#edit');
  await addFiles(page, 'photo_rotated.jpg');
  await page.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Copy text/ }).click();
  const langs = page.getByRole('group', { name: 'Language of the text' });
  await expect(langs.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
  await langs.getByRole('button', { name: 'German' }).click();
  await shot(page, 'step2-copy-text');
  await page.getByRole('button', { name: 'Copy text from 1 file' }).click();
  const panel = page.getByRole('region', { name: 'The words in photo_rotated.jpg' });
  await expect(panel.locator('.tx-text')).toHaveText('Invoice 4471?\nBrightline Supplies');
  await expect(panel.locator('mark.tx-u')).toHaveText('4471?');
  await expect(panel).toContainText('One word was hard to read and is marked.');
  await expect(panel.getByRole('link', { name: 'Save as text file' })).toBeVisible();
  expect(sent).toContain('{"lang":"eng+deu"}');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await panel.getByRole('button', { name: 'Copy all' }).click();
  await expect(panel.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n')).toBe('Invoice 4471\nBrightline Supplies\n');
  await shot(page, 'step3-copy-text');
});

// App moments (mock "FileMill App Moments"): the welcome, shortcuts, Undo notes and the header's areas.
test('first visit: a welcome card that stays closed once dismissed', async ({ page }) => {
  await page.goto('/');
  const welcome = page.getByRole('article', { name: 'Welcome to FileMill' });
  await expect(welcome).toBeVisible();
  await shot(page, 'welcome');
  await welcome.getByRole('button', { name: 'Got it' }).click();
  await expect(welcome).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Convert', level: 1 })).toBeVisible();
  await expect(welcome).toHaveCount(0);
});

test('? shows the keyboard shortcuts; Esc closes them', async ({ page }) => {
  await page.goto('/');
  await page.locator('body').press('?');
  const dlg = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText('Search tools, jobs and help');
  await shot(page, 'shortcuts');
  await page.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
  await page.keyboard.press('Alt+2');
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Edit' })).toHaveAttribute('aria-current', 'page');
});

test('removing a file can be undone from the note, or with Ctrl+Z', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await addFiles(page, 'logo_padded.png', 'photo_rotated.jpg');
  await page.getByRole('button', { name: 'Remove logo_padded.png' }).click();
  await expect(page.locator('.file-name')).toHaveText(['photo_rotated.jpg']);
  await expect(page.getByRole('status').filter({ hasText: 'Removed logo_padded.png' })).toHaveCount(1);
  await expect(page.locator('.note-pop')).toContainText('Removed logo_padded.png');
  await shot(page, 'note-undo');
  await page.locator('.note-pop button').click() // the note is hidden from screen readers; they get Ctrl+Z;
  await expect(page.locator('.file-name')).toHaveText(['logo_padded.png', 'photo_rotated.jpg']);
  await page.getByRole('button', { name: 'Remove photo_rotated.jpg' }).click();
  await expect(page.locator('.file-name')).toHaveText(['logo_padded.png']);
  await page.locator('body').press('Control+z');
  await expect(page.locator('.file-name')).toHaveText(['logo_padded.png', 'photo_rotated.jpg']);
});

test('at 640 px wide the areas get their own row', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 800 });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  const home = await page.locator('.home').boundingBox(), box = await nav.boundingBox();
  expect(box!.y).toBeGreaterThan(home!.y + home!.height - 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('Ctrl+K understands plain words: "under 2 MB" opens Compress with the size filled in', async ({ page }) => {
  await addFiles(page, 'photo_rotated.jpg');
  await page.keyboard.press('Control+k');
  const box = page.getByRole('combobox');
  await box.fill('shrink under 2 MB');
  const first = page.getByRole('group', { name: 'Tools' }).getByRole('option').first();
  await expect(first).toContainText('Compress');
  await expect(first).toContainText('Under 2 MB each');
  await expect(page.getByRole('group', { name: 'Help' })).toContainText('How small can a file get?');
  await shot(page, 'search-intent');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Compress 1 file' })).toBeVisible();
  await page.keyboard.press('Control+k');
  await box.fill('pages 3 to 5');
  await expect(page.getByRole('option').first()).toContainText('Keep pages 3–5');
});

test('a job that fails says what happened, what is safe, and what to do next', async ({ page }) => {
  await page.route('**/api/convert', route => route.fulfill({ status: 422, json: { detail: 'The PDF has a password, so FileMill can’t open it.' } }));
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await addFiles(page, 'photo_rotated.jpg');
  await page.getByRole('radio', { name: /^PNG/ }).click();
  await page.getByRole('button', { name: /^Turn .* into PNG$/ }).click();
  const card = page.locator('.cv-res-fail');
  await expect(card).toContainText('Didn’t work');
  await expect(card).toContainText('The PDF has a password');
  await expect(card).toContainText('your original hasn’t changed');
  await expect(page.locator('.cv-done')).toContainText('Nothing was saved');
  await shot(page, 'job-failed');
  await page.getByRole('button', { name: 'Start again' }).click();
  await expect(page.getByText('Drop files here')).toBeVisible();
});

test('the admin’s notice shows at the top until someone hides it', async ({ page }) => {
  await page.route('**/api/health', async route => {
    const r = await route.fetch(), h = await r.json();
    await route.fulfill({ response: r, json: { ...h, notice: 'FileMill is being upgraded tonight, 18:00 to 18:30.' } });
  });
  await page.goto('/');
  const bar = page.getByRole('status').filter({ hasText: 'being upgraded tonight' });
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: 'Hide this notice' }).click();
  await expect(bar).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Convert', level: 1 })).toBeVisible();
  await expect(page.getByText('being upgraded tonight')).toHaveCount(0);
});

test('when the server goes away, a card says files are safe and tries again by itself', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');
  await expect(page.getByText('Working on the FileMill server')).toBeVisible();
  await page.route('**/api/health', route => route.abort());
  await page.clock.runFor(31_000);
  const card = page.getByRole('alert').filter({ hasText: 'Can’t reach FileMill' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Your files are safe on this computer.');
  await shot(page, 'server-lost');
  await page.unroute('**/api/health');
  await card.getByRole('button', { name: 'Try again now' }).click();
  await expect(card).toHaveCount(0);
  await expect(page.locator('.note-pop')).toContainText('Connected to FileMill again');
});

test('an unknown address gets a friendly page', async ({ page }) => {
  const r = await page.goto('/no/such/page');
  expect(r!.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'There’s nothing at this address' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to FileMill' }).click();
  await expect(page.getByRole('heading', { name: 'Convert', level: 1 })).toBeVisible();
});

test('try a sample: a made-up file opens in the tool it shows off', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('article', { name: 'Welcome to FileMill' }).getByRole('button', { name: 'Try a sample' }).click();
  const dlg = page.getByRole('dialog', { name: 'Try a sample' });
  await expect(dlg).toBeVisible();
  await shot(page, 'try-sample');
  await dlg.getByRole('button', { name: /A contract/ }).click();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByRole('article', { name: 'Welcome to FileMill' })).toHaveCount(0);
  await page.goto('/');
  await page.getByRole('button', { name: 'Try a sample', exact: true }).click();
  await page.getByRole('dialog', { name: 'Try a sample' }).getByRole('button', { name: /A photo/ }).click();
  await expect(page.getByRole('button', { name: 'Turn a photo into JPG' })).toBeVisible();
});

test('browser mode offers no samples (they need the server)', async ({ page }) => {
  await page.goto('/?mode=browser');
  await expect(page.getByRole('article', { name: 'Welcome to FileMill' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Try a sample/ })).toHaveCount(0);
});

test('during a planned update, a calm card instead of an error; browser tools carry on (App Moments v2)', async ({ page }) => {
  await page.clock.install();
  const now = Date.now();
  const update = { from: new Date(now - 5 * 60000).toISOString(), until: new Date(now + 25 * 60000).toISOString(), by: 'Alex Morgan' };
  await page.route('**/api/health', async route => { const r = await route.fetch(); route.fulfill({ response: r, json: { ...(await r.json()), update } }); });
  await page.goto('/');
  await expect(page.getByText('Working on the FileMill server')).toBeVisible();
  await page.unroute('**/api/health');
  await page.route('**/api/health', route => route.abort());
  await page.clock.runFor(31_000);
  const card = page.getByRole('status').filter({ hasText: 'FileMill is being updated' });
  await expect(card).toBeVisible();
  await expect(card).toContainText('From Alex Morgan, IT');
  await expect(page.getByText('Can’t reach FileMill')).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Create' }).click();
  await expect(page.locator('.cr-tile', { hasText: 'Make a notice' })).toContainText('Back after the update');
  await expect(page.getByRole('button', { name: /Create a QR code/ })).toBeEnabled(); // a browser tool
  await page.unroute('**/api/health');
  await page.clock.runFor(21_000);
  await expect(page.locator('.note-pop', { hasText: 'FileMill is back' })).toBeVisible();
  await expect(card).toHaveCount(0);
});

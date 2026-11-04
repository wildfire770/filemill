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

test('make a chart: a sample, the chart check, a description, and SVG with the font inside', async ({ page }) => {
  await page.goto('/#create-chart');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  const svg = page.locator('.cr-svg svg');
  await expect(svg.locator('rect').nth(5)).toBeAttached();
  await expect(page.locator('.cr-checks')).toContainText('6 rows and 2 columns of numbers read');
  await expect(page.locator('.cr-out')).toContainText('Bristol: highest Oct (498)');
  await page.getByRole('radio', { name: 'Donut' }).click();
  await expect(page.locator('.cr-checks')).toContainText('A donut shows one column only, so Leeds is left out');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save SVG' }).click();
  const d = await dl;
  expect(d.suggestedFilename()).toBe('Helpdesk calls by month.svg');
  const fs = await import('node:fs');
  const text = fs.readFileSync(await d.path(), 'utf8');
  expect(text).toContain('@font-face{font-family:Sora');
  const png = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save PNG' }).click();
  expect((await png).suggestedFilename()).toBe('Helpdesk calls by month.png');
  await shot(page, 'chart');
});

test('make a timeline: milestones and phases from a sample', async ({ page }) => {
  await page.goto('/#create-timeline');
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await expect(page.locator('.cr-svg svg')).toContainText('Kick-off');
  await page.getByRole('radio', { name: 'Phases' }).click();
  await page.getByRole('button', { name: 'Try a sample' }).click();
  await expect(page.locator('.cr-svg svg')).toContainText('Roll out');
  await shot(page, 'timeline');
});

test('meeting background: your name on the picture, saved at Teams size, and a profile photo', async ({ page }) => {
  await page.goto('/#create-background');
  await page.locator('#cr-name').fill('Priya Raman');
  await page.locator('#cr-role').fill('Customer Success · Bristol');
  await expect(page.locator('img.cr-bg')).toHaveAttribute('alt', 'Meeting background with Priya Raman, Customer Success · Bristol');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save background' }).click();
  const d = await dl;
  expect(d.suggestedFilename()).toBe('Priya Raman meeting background.png');
  const fs = await import('node:fs');
  const buf = fs.readFileSync(await d.path());
  expect([buf.readUInt32BE(16), buf.readUInt32BE(20)]).toEqual([1920, 1080]);
  const pf = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save profile photo' }).click();
  expect((await pf).suggestedFilename()).toBe('Priya Raman profile photo.png');
  await shot(page, 'background');
});

// Batch 3: PDFs made on the server, with a live preview of page 1.
for (const [id, title, fill, file] of [
  ['notice', 'Make a notice', async (p: Page) => { await p.getByRole('button', { name: 'Wet floor' }).click(); }, 'Wet floor.pdf'],
  ['sheet', 'Sign-in and sign-up sheets', async (p: Page) => { await p.locator('#cr-title').fill('Fire warden training'); await p.getByRole('radio', { name: 'Sign up for a slot' }).click(); }, 'Fire warden training.pdf'],
  ['cert', 'Certificates', async (p: Page) => { await p.locator('#cr-names').fill('Priya Raman\nTom Haddad'); await p.locator('#cr-course').fill('First aid at work'); }, 'First aid at work.pdf'],
  ['cards', 'Name cards and badges', async (p: Page) => { await p.locator('#cr-people').fill('Priya Raman, Customer Success\nTom Haddad, Finance'); await p.locator('#cr-event').fill('Supplier day'); }, 'Supplier day.pdf'],
  ['labels', 'Asset and stock labels', async (p: Page) => { await p.locator('#cr-count').fill('40'); await p.getByLabel('Add a QR code').check(); }, 'Labels.pdf'],
] as const) {
  test(`${title}: a preview of page 1, then the PDF`, async ({ page }) => {
    await page.goto(`/#create-${id}`);
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await fill(page);
    const prev = page.locator('img.cr-pdf');
    await expect(prev).toBeVisible();
    await expect.poll(() => prev.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBeGreaterThan(100);
    const dl = page.waitForEvent('download');
    await page.getByRole('button', { name: /^Save (labels )?PDF$/ }).click();
    const d = await dl;
    expect(d.suggestedFilename()).toBe(file);
    const fs = await import('node:fs');
    expect(fs.readFileSync(await d.path()).subarray(0, 5).toString()).toBe('%PDF-');
    if (id === 'labels') await expect(page.locator('.cr-out')).toContainText('page 1 of 2');
    await shot(page, id);
  });
}

test('certificates can come as one file each, in a ZIP', async ({ page }) => {
  await page.goto('/#create-cert');
  await page.locator('#cr-names').fill('Priya Raman\nTom Haddad');
  await page.locator('#cr-course').fill('First aid');
  await page.getByLabel(/One file each/).check();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save ZIP of PDFs' }).click();
  expect((await dl).suggestedFilename()).toBe('First aid.zip');
});

test('business card to a contact: marked fields are checked before the .vcf is saved', async ({ page }) => {
  // This test server has no text recognition, so pretend it does and answer as the card reader would.
  await page.route('**/api/health', async route => { const r = await route.fetch(); const j = await r.json(); j.engines.ocr = true; await route.fulfill({ response: r, json: j }); });
  await page.route('**/api/create/card', route => route.fulfill({ json: {
    fields: { name: 'Dana Okafor', role: 'Head of Purchasing', company: 'Harbour Joinery Ltd', email: 'dana.okafor@harbourjoinery.example', phone: '+44 117 496 0B32', mobile: '', web: '', address: '' },
    unsure: ['phone'], other: [] } }));
  await page.goto('/#create-card');
  await expect(page.getByRole('heading', { name: 'Business card to a contact', level: 1 })).toBeVisible();
  const path = await import('node:path');
  await page.locator('#cr-card-file').setInputFiles([path.join(__dirname, '../tests/fixtures/photo_rotated.jpg'), path.join(__dirname, '../tests/fixtures/photo_rotated.jpg')]);
  await expect(page.locator('.cd-card')).toHaveCount(2);
  await expect(page.locator('.cd-card input.is-unsure')).toHaveCount(2);
  await expect(page.locator('.cd-save')).toContainText('2 things to check');
  await page.getByRole('button', { name: 'Save 2 contacts (.vcf)' }).click();
  await expect(page.locator('.cd-card input.is-unsure').first()).toBeFocused();
  const first = page.locator('.cd-card').nth(0), second = page.locator('.cd-card').nth(1);
  await first.locator('input.is-unsure').fill('+44 117 496 0832');
  await second.getByRole('button', { name: /Phone may be wrong/ }).click();
  await expect(page.locator('.cd-save')).toContainText('All checked');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save 2 contacts (.vcf)' }).click();
  const d = await dl;
  expect(d.suggestedFilename()).toBe('Contacts (2).vcf');
  const fs = await import('node:fs');
  const vcf = fs.readFileSync(await d.path(), 'utf8');
  expect(vcf.match(/BEGIN:VCARD/g)).toHaveLength(2);
  expect(vcf).toContain('TEL;TYPE=WORK,VOICE:+44 117 496 0832');
  expect(vcf).toContain('ORG:Harbour Joinery Ltd');
  const csv = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save spreadsheet (.csv)' }).click();
  expect((await csv).suggestedFilename()).toBe('Contacts (2).csv');
  await shot(page, 'card');
});

test('receipts to an expense pack: check the marked ones, then CSV and a PDF pack', async ({ page }) => {
  await page.route('**/api/health', async route => { const r = await route.fetch(); const j = await r.json(); j.engines.ocr = true; await route.fulfill({ response: r, json: j }); });
  let n = 0;
  await page.route('**/api/create/receipt', route => route.fulfill({ json: n++ === 0
    ? { fields: { shop: 'Great Western Railway', date: '2026-10-14', total: '86.40', currency: '£' }, unsure: [] }
    : { fields: { shop: 'Uber', date: '2026-03-04', total: '15.20', currency: '' }, unsure: ['date', 'total'] } }));
  await page.goto('/#create-receipts');
  await page.locator('#rc-title').fill('Bristol trip');
  const path = await import('node:path');
  const photo = path.join(__dirname, '../tests/fixtures/photo_rotated.jpg');
  await page.locator('#rc-file').setInputFiles([photo, photo]);
  await expect(page.locator('.rc-row:not(.rc-head)')).toHaveCount(2);
  await expect(page.locator('.rc-sum')).toHaveText('Total $101.60');
  await expect(page.locator('.cr-out')).toContainText('2 to check');
  await expect(page.locator('.qr-warn')).toContainText('One receipt is in another currency (£)');
  await page.getByRole('button', { name: 'Make expense PDF' }).click();
  await expect(page.locator('input.is-unsure').first()).toBeFocused();
  await page.getByLabel('Total, receipt 2').fill('18.20');
  await page.getByRole('button', { name: /Date on receipt 2 may be wrong/ }).click();
  await expect(page.locator('.rc-sum')).toHaveText('Total $104.60');
  const csv = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save CSV' }).click();
  const c = await csv;
  expect(c.suggestedFilename()).toBe('Bristol trip.csv');
  const fs = await import('node:fs');
  expect(fs.readFileSync(await c.path(), 'utf8')).toContain('Uber,2026-03-04,18.20,$');
  const pdf = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Make expense PDF' }).click();
  const d = await pdf;
  expect(d.suggestedFilename()).toBe('Bristol trip.pdf');
  expect(fs.readFileSync(await d.path()).subarray(0, 5).toString()).toBe('%PDF-');
  await shot(page, 'receipts');
});

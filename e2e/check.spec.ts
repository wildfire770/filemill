import { test, expect, Page } from '@playwright/test';

// The Check area (mock "FileMill Check and Fix", docs/plans/check-area.md): tiles as questions, one verdict card.
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `screenshots/${test.info().project.name}-check-${name}.png`, fullPage: true, animations: 'disabled' });

test.beforeEach(async ({ page }) => {
  await page.goto('/#check');
  await expect(page.locator('footer')).toContainText('Working on the FileMill server');
});

test('the Check area: questions as tiles, the unbuilt ones marked', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Check', level: 1 })).toBeVisible();
  const checks = page.getByRole('region', { name: 'Checks' });
  await expect(checks.getByRole('button', { name: /Is this message a scam\?/ })).toBeVisible();
  await expect(checks).toContainText('Coming soon');
  await page.keyboard.press('Alt+4');
  await expect(page.getByRole('heading', { name: 'Create', level: 1 })).toBeVisible();
  await page.keyboard.press('Alt+3');
  await expect(page.getByRole('heading', { name: 'Check', level: 1 })).toBeVisible();
  await shot(page, 'area');
});

test('a scam message gets a calm Don’t, with the reasons under Why?', async ({ page }) => {
  await page.getByRole('button', { name: /Is this message a scam\?/ }).click();
  const box = page.getByLabel('Paste the message');
  await box.fill('Royal Mail: your parcel could not be delivered. Pay the $1.45 redelivery fee at https://royalmail-redelivery.top/track');
  await page.getByRole('button', { name: 'Check it' }).click();
  const card = page.locator('.vd');
  await expect(card).toHaveClass(/is-dont/);
  await expect(card).toContainText('Don’t click the link');
  await expect(card).toContainText('royalmail-redelivery.top, not royalmail.com');
  await card.getByRole('button', { name: 'Why?' }).click();
  await expect(card.locator('.vd-why li')).toHaveCount(3);
  await shot(page, 'scam-dont');
  await box.fill('Hi, reminder that your dentist appointment is on Tuesday at 10:30. Reply C to cancel.');
  await page.getByRole('button', { name: 'Check it' }).click();
  await expect(card).toHaveClass(/is-safe/);
  await expect(card).toContainText('No warning signs found');
  await box.fill('Please pay the invoice into our new bank account details today, urgent.');
  await box.press('Control+Enter');
  await expect(card).toHaveClass(/is-careful/);
  await expect(card).toContainText('Call them on a number you already have');
});

test('Report to IT is logged for admins to see (signed in)', async ({ browser }) => {
  test.skip(test.info().project.name !== 'desktop-light', 'one run is enough');
  const ctx = await browser.newContext({ baseURL: 'http://localhost:8767' }), page = await ctx.newPage();
  await page.goto('/#check-scam');
  await page.getByLabel('Your name').fill('Rita Report');
  await page.getByLabel('Trial password').fill('pilot-2026');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('.who')).toBeVisible();
  await page.getByLabel('Paste the message').fill('Your mailbox is full. Log in within 24 hours to keep your email: http://bit.ly/3xyz');
  await page.getByRole('button', { name: 'Check it' }).click();
  await page.getByRole('button', { name: 'Report to IT' }).click();
  await expect(page.locator('.vd')).toContainText('Reported. IT can see what you saw.');
  await ctx.close();
  const admin = await (await browser.newContext({ baseURL: 'http://localhost:8767' })).newPage();
  await admin.goto('/');
  await admin.getByLabel('Your name').fill('Ada Report');
  await admin.getByLabel('Trial password').fill('admin-2026');
  await admin.getByRole('button', { name: 'Sign in', exact: true }).click();
  await admin.locator('.who').click();
  await admin.locator('.who-menu').getByRole('button', { name: 'Admin' }).click();
  await admin.getByRole('navigation', { name: 'Admin sections' }).getByRole('button', { name: 'Audit log' }).click();
  await expect(admin.locator('.adm-reports')).toContainText('Rita Report');
  await expect(admin.locator('.adm-table')).toContainText('reported a suspicious message to IT');
});

test('why won’t this file open: a PDF with the wrong ending, fixed with one click', async ({ page }) => {
  const fs = await import('node:fs'), path = await import('node:path');
  const pdf = fs.readFileSync(path.join(__dirname, '../tests/fixtures/two_pages.pdf'));
  await page.getByRole('button', { name: /Why won’t this file open\?/ }).click();
  await expect(page.getByText('Drop the file here')).toBeVisible();
  await page.locator('#ck-file').setInputFiles({ name: 'Report.docx', mimeType: 'application/octet-stream', buffer: pdf });
  const card = page.locator('.vd');
  await expect(card).toContainText('It’s a PDF with the wrong ending');
  await shot(page, 'open-wrong-ending');
  const dl = page.waitForEvent('download');
  await card.getByRole('button', { name: 'Save it as a .pdf' }).click();
  expect((await dl).suggestedFilename()).toBe('Report.pdf');
  await page.locator('#ck-file').setInputFiles({ name: 'Minutes.docx', mimeType: 'application/octet-stream', buffer: Buffer.alloc(0) });
  await expect(card).toHaveClass(/is-dont/);
  await expect(card).toContainText('The file is empty.');
});

test('check a document before sending: a verdict, and a clean copy when there is something to remove', async ({ page }) => {
  await page.getByRole('button', { name: /Check a document before sending/ }).click();
  await expect(page.getByRole('heading', { name: 'The document' })).toBeVisible();
  const path = await import('node:path');
  await page.locator('#ck-file').setInputFiles(path.join(__dirname, '../tests/fixtures/agreement.pdf'));
  const card = page.locator('.vd');
  await expect(card).toBeVisible();
  await shot(page, 'inspect');
  const tone = await card.getAttribute('class');
  if (/is-safe/.test(tone!)) {
    await expect(card).toContainText('Safe to send');
  } else {
    const dl = page.waitForEvent('download');
    await card.getByRole('button', { name: 'Remove them and save a copy' }).click();
    expect((await dl).suggestedFilename()).toBe('agreement_clean.pdf');
  }
});

test('is this email real: a fake Microsoft email file is a Don’t; pasted headers with no results are Can’t tell', async ({ page }) => {
  await page.getByRole('button', { name: /Is this email real\?/ }).click();
  await expect(page.getByRole('heading', { name: 'The email' })).toBeVisible();
  const eml = 'Authentication-Results: mx.example.org; spf=pass; dkim=none; dmarc=none\r\nFrom: Microsoft 365 <alert@secure-o365.net>\r\nSubject: Password expires\r\n\r\nHi';
  await page.locator('#ck-file').setInputFiles({ name: 'Password expires.eml', mimeType: 'message/rfc822', buffer: Buffer.from(eml) });
  const card = page.locator('.vd');
  await expect(card).toHaveClass(/is-dont/);
  await expect(card).toContainText('isn’t Microsoft');
  await expect(card).toContainText('From: Microsoft 365 <alert@secure-o365.net>');
  await shot(page, 'email-fake');
  await page.locator('#ck-text').fill('From: Sam <sam@example.org>\nSubject: lunch\n');
  await page.getByRole('button', { name: 'Check the headers' }).click();
  await expect(card).toContainText('Can’t tell');
});

test('check a link or file: never "Safe", a look-alike link is a Don’t, a disguised program is a Don’t', async ({ page }) => {
  await page.getByRole('button', { name: /Check a link or file/ }).click();
  await expect(page.getByRole('heading', { name: 'The link or file' })).toBeVisible();
  const card = page.locator('.vd');
  await page.locator('#ck-text').fill('https://www.bbc.co.uk/news');
  await page.getByRole('button', { name: 'Check the link' }).click();
  await expect(card).toHaveClass(/is-none/);
  await expect(card).toContainText('No known problems found');
  await expect(card).toContainText('This doesn’t prove it’s safe.');
  await expect(card).not.toContainText(/\bSafe\b/);
  await shot(page, 'link-none');
  await page.locator('#ck-text').fill('https://microsoft-login.secure-verify.top/office365');
  await page.keyboard.press('Enter');
  await expect(card).toHaveClass(/is-dont/);
  await expect(card).toContainText('Don’t click it');
  await page.locator('#ck-file').setInputFiles({ name: 'Statement.pdf.exe', mimeType: 'application/octet-stream', buffer: Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200)]) });
  await expect(card).toContainText('named like a .pdf but it’s really a .exe program');
  await shot(page, 'link-file-dont');
});

test('in the browser demo the link check still works; only files need the server', async ({ page }) => {
  await page.goto('/?mode=browser#check-link');
  await expect(page.getByRole('heading', { name: 'The link or file' })).toBeVisible();
  await expect(page.getByText('this browser demo checks links only')).toBeVisible();
  await page.locator('#ck-text').fill('bit.ly/3xYzAbc');
  await page.getByRole('button', { name: 'Check the link' }).click();
  await expect(page.locator('.vd')).toHaveClass(/is-careful/);
  await expect(page.locator('.vd')).toContainText('shortened');
});

test('every typed check offers a labelled sample; the person still presses Check', async ({ page }) => {
  for (const [hash, button] of [['#check-scam', 'Check it'], ['#check-link', 'Check the link'], ['#check-email', 'Check the headers']]) {
    await page.goto(`/${hash}`);
    await page.getByRole('button', { name: 'Try a sample' }).click();
    await expect(page.locator('.ck-in-foot')).toContainText('Sample');
    await expect(page.getByRole('button', { name: button })).toBeFocused();
    await expect(page.locator('.vd')).toHaveCount(0);
    await page.getByRole('button', { name: button }).click();
    await expect(page.locator('.vd')).toHaveClass(/is-dont/);
  }
});

test('is this password safe to use: judged as you type, on this computer (Check v2)', async ({ page }) => {
  // Reached from Create a password.
  await page.goto('/#create-password');
  await page.getByRole('button', { name: 'Already have one? Check a password' }).click();
  await expect(page.getByRole('heading', { name: 'Is this password safe to use?', level: 1 })).toBeVisible();
  let sent = 0;
  page.on('request', r => { if (r.method() !== 'GET') sent++; });
  const box = page.getByLabel('Type or paste the password');
  await expect(box).toHaveAttribute('type', 'password');
  await box.fill('Dr4gon');
  const card = page.locator('article.vd').filter({ hasText: 'Don’t use it' });
  await expect(card).toContainText('a common password with letters swapped');
  await box.fill('Northfield!2026');
  await expect(page.locator('article.vd')).toContainText('Be careful');
  await page.getByRole('button', { name: 'Why?' }).click();
  await expect(page.locator('.vd-why')).toContainText('“2026” looks like a year');
  await page.getByRole('button', { name: 'Harbour-Lantern-Maple-7' }).click();
  await expect(box).toHaveAttribute('type', 'text');
  await expect(page.locator('article.vd')).toContainText('Strong');
  await expect(page.getByText('Use it for one account only.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Report to IT/ })).toHaveCount(0);
  await shot(page, 'password-check');
  expect(sent).toBe(0); // nothing was sent anywhere
  await box.fill('qwerty123');
  await page.getByRole('button', { name: 'Make a stronger one' }).click();
  await expect(page.getByRole('heading', { name: 'Create a password', level: 1 })).toBeVisible();
});

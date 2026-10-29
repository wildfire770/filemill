import { test, expect, Page, Browser } from '@playwright/test';
import path from 'node:path';

// Admin settings (FM-102, FM-104, FM-113, FM-107) on their own server (playwright.config.ts): saving changes them for
// every viewer, so these run in one project, one after another.
test.use({ baseURL: 'http://localhost:8770' });
test.describe.configure({ mode: 'serial' });
test.beforeEach(() => { test.skip(test.info().project.name !== 'desktop-light', 'saves shared state; run once'); });
const fx = (name: string) => path.join(__dirname, '../tests/fixtures', name);

async function signIn(page: Page, name: string, password: string) {
  await page.goto('/#edit');
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Trial password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('.who')).toBeVisible();
}
// The Admin page (FM-125): the account menu's Admin, then a section from the list.
async function openSettings(page: Page, section = 'Tools & formats') {
  if (!(await page.getByRole('navigation', { name: 'Admin sections' }).isVisible())) {
    await page.locator('.who').click();
    await page.locator('.who-menu').getByRole('button', { name: 'Admin' }).click();
  }
  await page.getByRole('navigation', { name: 'Admin sections' }).getByRole('button', { name: section }).click();
  await expect(page.getByRole('heading', { name: section, level: 2 })).toBeVisible();
}
async function staffPage(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await signIn(page, 'Jo Staff', 'pilot-2026');
  return { ctx, page };
}

test('an admin switches off Redact PDF and WEBP; staff no longer see them, and the server refuses them', async ({ page, browser }) => {
  await signIn(page, 'Sam Admin', 'admin-2026');
  await openSettings(page);
  await page.getByRole('switch', { name: 'Redact PDF' }).click();
  await page.getByRole('group', { name: 'Formats' }).getByRole('button', { name: 'WEBP' }).click();
  await expect(page.getByRole('switch', { name: 'Redact PDF' })).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Saved. The changes apply for everyone now.')).toBeVisible();
  await page.screenshot({ path: 'screenshots/desktop-light-admin-settings.png', fullPage: true, animations: 'disabled' });

  const { ctx, page: staff } = await staffPage(browser);
  await expect(staff.getByRole('group', { name: 'Edit tools' }).getByRole('button', { name: /Redact PDF/ })).toHaveCount(0);
  await staff.keyboard.press('Control+k');
  await staff.getByRole('combobox').fill('black out');
  await expect(staff.getByRole('option')).toHaveCount(0);
  await staff.keyboard.press('Escape');
  await staff.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await staff.locator('input[type=file]').setInputFiles([fx('photo_rotated.jpg')]);
  await expect(staff.getByRole('radiogroup', { name: 'Turn into' }).getByRole('radio')).toHaveText([/^JPG/, /^PNG/, /^PDF/, /^SVG/]);
  const refused = await staff.evaluate(async () => {
    const fd = new FormData(); fd.append('file', new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])]), 'x.png'); fd.append('to', 'webp');
    const r = await fetch('/api/convert', { method: 'POST', body: fd }); return [r.status, (await r.json()).detail];
  });
  expect(refused).toEqual([403, 'Your IT team has turned off converting to WEBP.']);
  await ctx.close();

  await page.getByRole('button', { name: 'Reset all settings to the defaults IT set' }).click();
  await expect(page.getByText('Back to the defaults IT set.')).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Redact PDF' })).toHaveAttribute('aria-checked', 'true');
});

test('no-retention mode: the page says nothing is kept, and recent results switch off with it', async ({ page, browser }) => {
  await signIn(page, 'Sam Admin', 'admin-2026');
  await openSettings(page, 'Files & privacy');
  await page.getByRole('switch', { name: 'Keep nothing' }).click();
  await expect(page.getByRole('switch', { name: 'Recent results in this browser' })).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Saved. The changes apply for everyone now.')).toBeVisible();

  const { ctx, page: staff } = await staffPage(browser);
  await staff.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await expect(staff.locator('.welcome')).toContainText('Nothing is kept on the server.');
  await staff.locator('input[type=file]').setInputFiles([fx('photo_rotated.jpg')]);
  await staff.getByRole('radiogroup', { name: 'Turn into' }).getByRole('radio', { name: /^PNG/ }).click();
  await staff.getByRole('button', { name: /^Turn .* into PNG$/ }).click();
  await expect(staff.locator('.cv-keep')).toContainText('Nothing is kept on the server');
  await staff.reload();
  await expect(staff.locator('.recent')).toHaveCount(0); // recent results are off too
  await ctx.close();

  await page.getByRole('button', { name: 'Reset all settings to the defaults IT set' }).click();
  await expect(page.getByText('Back to the defaults IT set.')).toBeVisible();
});

test('recent results: after a reload they can be saved again, and signing out clears them', async ({ page }) => {
  await signIn(page, 'Lee Recent', 'pilot-2026');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Convert' }).click();
  await page.locator('input[type=file]').setInputFiles([fx('photo_rotated.jpg')]);
  await page.getByRole('radiogroup', { name: 'Turn into' }).getByRole('radio', { name: /^PNG/ }).click();
  await page.getByRole('button', { name: /^Turn .* into PNG$/ }).click();
  await expect(page.locator('.job-title')).toHaveText('photo_rotated.png');
  await page.reload();
  const recent = page.locator('.recent');
  await expect(recent).toContainText('Recent results in this browser');
  await recent.locator('summary').click();
  const download = page.waitForEvent('download');
  await recent.getByRole('button', { name: 'Save photo_rotated.png again' }).click();
  expect((await download).suggestedFilename()).toBe('photo_rotated.png');
  await page.locator('.who').click();
  await page.locator('.who-menu').getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await signIn(page, 'Lee Recent', 'pilot-2026');
  await expect(page.locator('.recent')).toHaveCount(0);
});

test('bad values get a plain message', async ({ page }) => {
  await signIn(page, 'Sam Admin', 'admin-2026');
  await openSettings(page, 'Files & privacy');
  await page.getByLabel('Largest file').fill('0');
  await expect(page.getByRole('alert')).toHaveText('Largest file: a whole number from 1 to 500.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('The upload limit must be between 1 and 500.')).toBeVisible();
  await page.getByRole('region', { name: 'Unsaved changes' }).getByRole('button', { name: 'Undo' }).click();
});

test('licences saved: job counts on Usage, and money only once seat prices are set', async ({ page, browser }) => {
  const { ctx, page: staff } = await staffPage(browser);
  const fs = await import('node:fs');
  const r = await staff.request.post('/api/convert', { multipart: { to: 'png', file: { name: 'p.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync(fx('photo_rotated.jpg')) } } });
  expect(r.status()).toBe(200);
  const t = await staff.request.post('/api/tools/resize', { multipart: { params: '{"max": 100}', file: { name: 'p.jpg', mimeType: 'image/jpeg', buffer: fs.readFileSync(fx('photo_rotated.jpg')) } } });
  expect(t.status()).toBe(200);
  await ctx.close();

  await signIn(page, 'Sam Admin', 'admin-2026');
  await openSettings(page, 'Usage & savings');
  const rep = page.locator('.replaces');
  await expect(rep.getByRole('heading', { name: 'What FileMill replaces' })).toBeVisible();
  await expect(rep.locator('.stat').filter({ hasText: 'Conversions' }).locator('strong')).not.toHaveText('0');
  await expect(rep.getByText('Set seat prices to see')).toBeVisible();

  await page.getByLabel('Picture editor, per person a month').fill('23');
  await page.getByLabel('Currency').fill('$');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Saved. The changes apply for everyone now.')).toBeVisible();
  await expect(page.locator('.rep-est')).toContainText('× $23 picture editor seat');
  await page.screenshot({ path: 'screenshots/desktop-light-licences-saved.png', fullPage: true, animations: 'disabled' });
  await page.getByLabel('Picture editor, per person a month').fill('');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Saved. The changes apply for everyone now.')).toBeVisible();
});

test('AI assistants: off until an admin turns them on; people make a key, an assistant uses it, and it can be removed', async ({ page, browser }) => {
  await signIn(page, 'Sam Admin', 'admin-2026');
  await expect(page.locator('.who')).toBeVisible();
  await page.locator('.who').click();
  await expect(page.locator('.who-menu').getByRole('button', { name: 'Connect an AI assistant' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await openSettings(page, 'AI assistants');
  const main = page.getByRole('switch', { name: 'Let people connect AI assistants' });
  await expect(main).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByText("Off: assistants can't use FileMill")).toBeVisible();
  await main.click();
  await page.getByRole('checkbox', { name: 'Trace to SVG' }).uncheck();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Saved. The changes apply for everyone now.')).toBeVisible();
  await page.screenshot({ path: 'screenshots/desktop-light-admin-assistants.png', fullPage: true, animations: 'disabled' });

  const { ctx, page: staff } = await staffPage(browser);
  await staff.locator('.who').click();
  await staff.locator('.who-menu').getByRole('button', { name: 'Connect an AI assistant' }).click();
  await expect(staff.getByRole('heading', { name: 'AI assistants', level: 1 })).toBeVisible();
  await expect(staff.getByText('No keys yet')).toBeVisible();
  await staff.getByRole('button', { name: 'Create a key' }).click();
  const dialog = staff.getByRole('dialog', { name: 'Create a key' });
  await expect(dialog.getByRole('button', { name: 'Create key' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Claude on my laptop' }).click();
  await dialog.getByRole('button', { name: 'Create key' }).click();
  const made = staff.getByRole('dialog', { name: 'Your new access key' });
  const key = (await made.locator('code').textContent())!;
  expect(key).toMatch(/^fm_[A-Za-z0-9]{32}$/);
  await expect(made.getByText("You won't see this again.")).toBeVisible();
  await expect(made.locator('pre')).toContainText(`claude mcp add --transport http filemill http://localhost:8770/mcp --header "Authorization: Bearer ${key}"`);
  await made.getByRole('tab', { name: 'Copilot' }).click();
  await expect(made.locator('pre')).toContainText('"type": "http"');
  await staff.screenshot({ path: 'screenshots/desktop-light-assistant-key.png', animations: 'disabled' });
  await made.getByRole('button', { name: 'Done' }).click();
  await expect(staff.locator('.ai-keys li')).toHaveCount(1);
  await expect(staff.locator('.ai-keys li')).toContainText(`Ends in ${key.slice(-4)}`);

  // An assistant with the key sees the tools the admin allowed, and its jobs say so.
  const call = (method: string, params = {}) => staff.request.post('/mcp', { headers: { Authorization: `Bearer ${key}` }, data: { jsonrpc: '2.0', id: 1, method, params } });
  const init = await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '2' } });
  expect(init.status()).toBe(200);
  const names = ((await (await call('tools/list')).json()).result.tools as { name: string }[]).map(t => t.name);
  expect(names).toContain('convert');
  expect(names).not.toContain('trace');

  await staff.locator('.ai-keys').getByRole('button', { name: /^Remove / }).click();
  await expect(staff.locator('.note-pop')).toContainText('Key removed');
  // The key stops working once the note (and its Undo) has gone.
  await expect(staff.getByText('No keys yet')).toBeVisible({ timeout: 10_000 });
  expect((await call('ping')).status()).toBe(401);
  await ctx.close();

  await page.reload();
  await openSettings(page, 'AI assistants');
  await page.getByRole('checkbox', { name: 'Trace to SVG' }).check();
  await page.getByRole('switch', { name: 'Let people connect AI assistants' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Saved. The changes apply for everyone now.')).toBeVisible();
});

test('password rules: staff see the note, and what they make follows it (FM-121)', async ({ page, browser }) => {
  await signIn(page, 'Sam Admin', 'admin-2026');
  await openSettings(page, 'Passwords');
  for (let i = 0; i < 12; i++) await page.getByRole('button', { name: 'One character more' }).click();
  await page.getByRole('checkbox', { name: 'A symbol' }).check();
  await page.getByRole('switch', { name: 'Allow passphrases' }).click();
  await expect(page.locator('.adm-preview').last()).toContainText('at least 20 characters with a symbol, and passwords rather than passphrases');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Saved. The changes apply for everyone now.')).toBeVisible();

  const { ctx, page: staff } = await staffPage(browser);
  await staff.goto('/#create-password');
  await expect(staff.locator('.pw-rules')).toContainText('at least 20 characters with a symbol');
  await expect(staff.getByRole('radio', { name: 'Passphrase', exact: true })).toBeDisabled();
  await expect(staff.getByRole('radio', { name: 'Themed passphrase' })).toBeDisabled();
  await expect(staff.locator('.pw-out')).toHaveText(/^(?=.*[!@#$%^&*\-_=+?]).{20,}$/);
  await expect(staff.getByRole('switch', { name: 'Symbols' })).toBeDisabled();
  await ctx.close();

  await page.getByRole('button', { name: 'Reset all settings to the defaults IT set' }).click();
  await expect(page.getByText('Back to the defaults IT set.')).toBeVisible();
});

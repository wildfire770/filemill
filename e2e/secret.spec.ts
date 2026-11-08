import { test, expect, Page } from '@playwright/test';

// Share a secret link (FM-142): make one, open it in another browser, run out of views; a passphrase; deleting.
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `screenshots/${test.info().project.name}-${name}.png`, fullPage: true, animations: 'disabled' });

async function makeLink(page: Page, text: string, opts: { views?: number, pass?: string, step?: boolean } = {}) {
  await page.goto('/#create-secret');
  await page.getByLabel('The secret to share').fill(text);
  if (opts.views) await page.getByRole('slider').nth(1).fill(String(opts.views));
  if (opts.pass) await page.getByPlaceholder('They type it to open the link').fill(opts.pass);
  if (opts.step === false) await page.getByRole('switch', { name: 'Ask before showing it' }).click();
  await page.getByRole('button', { name: 'Make the secret link' }).click();
  await expect(page.getByRole('heading', { name: 'Your secret link is ready' })).toBeVisible();
  return page.getByLabel('The secret link').inputValue();
}

test('a secret link opens in another browser and deletes itself after its views', async ({ page, browser }) => {
  await page.goto('/#create');
  await page.getByRole('button', { name: /Share a secret link/ }).click();
  await expect(page.getByRole('heading', { name: 'How it stays secret' })).toBeVisible();
  await page.getByRole('button', { name: 'Make a passphrase for me' }).click();
  await expect(page.getByLabel('The secret to share')).toHaveValue(/^[A-Z][a-z]+(-[A-Z][a-z]+\d?){3}|\d/);
  await shot(page, 'secret-make');
  const link = await makeLink(page, 'Wi-Fi key: correct-horse-battery-staple', { views: 2 });
  expect(link).toMatch(/#create-secret\/[A-Za-z0-9_-]{16,32}\.[A-Za-z0-9_-]{40,}$/);
  await expect(page.locator('.pl-invite')).toContainText('It works 2 times');
  await shot(page, 'secret-made');
  // The server never sees the key: it's after the #.
  const id = link.split('#create-secret/')[1].split('.')[0];
  const raw = await (await page.request.get(`/api/secrets/${id}`)).json();
  expect(JSON.stringify(raw)).not.toContain('correct-horse');

  const other = await browser.newContext();
  const reader = await other.newPage();
  for (const left of [1, 0]) {
    await reader.goto(link);
    await expect(reader.getByRole('heading', { name: 'Someone shared a secret with you' })).toBeVisible();
    await reader.getByRole('button', { name: 'Show the secret' }).click();
    await expect(reader.locator('.sl-secret')).toHaveText('Wi-Fi key: correct-horse-battery-staple');
    await expect(reader).not.toHaveURL(/\./); // the key has left the address bar
    if (left) await expect(reader.getByText('This link works 1 more time')).toBeVisible();
    else await expect(reader.getByText('That was the last view')).toBeVisible();
  }
  await shot(reader, 'secret-shown');
  await reader.goto(link);
  await expect(reader.getByRole('heading', { name: 'This secret has gone' })).toBeVisible();
  await expect(reader.getByText('opened as many times as allowed')).toBeVisible();
  await other.close();

  // The sender's list says what happened.
  await page.reload();
  await expect(page.locator('.sl-list li').first()).toContainText('Opened as many times as allowed · opened 2 times');
});

test('a passphrase is asked for, and a wrong one doesn’t use a view', async ({ page, browser }) => {
  const link = await makeLink(page, 'Door code 4821', { pass: 'Maple-Orbit-Lantern7' });
  await expect(page.getByText('Send the passphrase another way')).toBeVisible();
  const reader = await (await browser.newContext()).newPage();
  await reader.goto(link);
  await reader.getByLabel('Passphrase').fill('wrong');
  await reader.getByRole('button', { name: 'Show the secret' }).click();
  await expect(reader.getByRole('alert')).toContainText('4 more tries');
  await reader.getByLabel('Passphrase').fill('Maple-Orbit-Lantern7');
  await reader.getByRole('button', { name: 'Show the secret' }).click();
  await expect(reader.locator('.sl-secret')).toHaveText('Door code 4821');
  await expect(reader.getByText('This link works 4 more times')).toBeVisible(); // 5 views, the wrong try didn't count
  await reader.getByRole('button', { name: 'Delete it now' }).click();
  await expect(reader.getByRole('heading', { name: 'This secret has gone' })).toBeVisible();
});

test('without the ask-first step it opens straight away; a cut-off link says so', async ({ page, browser }) => {
  const link = await makeLink(page, 'Temp password Qx7-Bell', { step: false });
  const reader = await (await browser.newContext()).newPage();
  await reader.goto(link);
  await expect(reader.locator('.sl-secret')).toHaveText('Temp password Qx7-Bell');
  const cut = await (await browser.newContext()).newPage();
  await cut.goto(link.split('.').slice(0, -1).join('.'));
  await cut.getByRole('button', { name: 'Show the secret' }).click();
  await expect(cut.getByRole('alert')).toContainText('missing its last part');
});

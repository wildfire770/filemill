import { test, expect, Page, APIRequestContext } from '@playwright/test';

// Polls batch 3 (FM-141): admin limits and the list of every poll, and guests answering without signing in.
// Against the settings server (saving settings changes them for everyone there).
const BASE = 'http://localhost:8770';
test.use({ baseURL: BASE });
const who = (base: string) => `${base} ${test.info().project.name}`;

async function signedIn(playwright: any, name: string, password = 'pilot-2026'): Promise<APIRequestContext> {
  const c = await playwright.request.newContext({ baseURL: BASE });
  expect((await c.post('/api/auth/login', { data: { username: name, password } })).status()).toBe(200);
  return c;
}
async function signIn(page: Page, name: string, password = 'pilot-2026') {
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Trial password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('guests answer a poll that allows them; other polls ask them to sign in', async ({ page, playwright }) => {
  const admin = await signedIn(playwright, who('Ada Admin'), 'admin-2026');
  const cur = await (await admin.get('/api/admin/settings')).json();
  expect((await admin.post('/api/admin/settings', { data: { ...cur.values, polls_guests: true } })).status()).toBe(200);
  const maker = await signedIn(playwright, who('Mo'));
  const open = await (await maker.post('/api/polls', { data: { title: 'Visitor feedback', settings: { guests: true, names: 'public', results: 'always' },
    questions: [{ type: 'rating', title: 'How was your visit?' }] } })).json();
  const closed = await (await maker.post('/api/polls', { data: { title: 'Staff only', questions: [{ type: 'yesno', title: 'Staff only?' }] } })).json();

  await page.goto(`/p/${open.poll.id}`);
  await expect(page.getByText('Answering as a guest')).toBeVisible();
  await page.getByRole('radio', { name: '5 out of 5' }).click();
  await page.getByLabel('Your name').fill('Visitor Vi');
  await page.getByRole('button', { name: 'Send my answer' }).click();
  await expect(page.getByText('Thanks, your answer is in.')).toBeVisible();
  await expect(page.locator('.pl-sum')).toContainText('Average 5 out of 5');

  await page.goto(`/p/${closed.poll.id}`);
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await signIn(page, who('Sam'));
  await expect(page.locator('.pl-top-t')).toHaveText('Staff only');
});

test('admins set poll limits and see every poll', async ({ page, playwright }) => {
  const maker = await signedIn(playwright, who('Lee'));
  const made = await (await maker.post('/api/polls', { data: { title: `Team quiz ${test.info().project.name}`, questions: [{ type: 'yesno', title: 'In?' }] } })).json();
  await page.goto('/?#create');
  await signIn(page, who('Ada Admin'), 'admin-2026');
  await page.locator('.who').click();
  await page.locator('.who-menu').getByRole('button', { name: 'Admin' }).click();
  await page.getByRole('navigation', { name: 'Admin sections' }).getByRole('button', { name: /Polls & secret links/ }).click();
  await expect(page.getByLabel('Open polls per person')).toHaveAttribute('placeholder', '50');
  const row = page.locator('.adm-polls-row', { hasText: `Team quiz ${test.info().project.name}` });
  await expect(row).toContainText(who('Lee'));
  await row.getByRole('button', { name: /Delete the poll/ }).click();
  await row.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row).toHaveCount(0);
  expect((await maker.get(`/api/polls/${made.poll.id}`)).status()).toBe(404);
});

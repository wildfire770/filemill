import { test, expect, Page } from '@playwright/test';

// Polls and forms (FM-141, docs/plans/polls.md): make one from a starter, share it, answer it, watch the results come in.
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `screenshots/${test.info().project.name}-${name}.png`, fullPage: true, animations: 'disabled' });

test('a lunch vote from a starter: publish, answer, see the results', async ({ page }) => {
  await page.goto('/#create');
  await page.getByRole('button', { name: /Polls and forms/ }).click();
  await expect(page).toHaveURL(/#create-poll$/);
  await expect(page.getByRole('heading', { name: 'Start a poll or form' })).toBeVisible();
  await shot(page, 'poll-home');
  await page.getByRole('button', { name: /Team lunch vote/ }).click();
  await expect(page).toHaveURL(/#create-poll\/new$/);
  // The preview shows the question as people will see it, with the privacy line.
  const preview = page.getByRole('complementary', { name: 'Preview' });
  await expect(preview.getByRole('heading', { name: 'Where shall we go for lunch?' })).toBeVisible();
  await expect(preview).toContainText('Everyone who sees the results sees who answered what.');
  await page.getByLabel('Choice 4', { exact: true }).fill('Noodles');
  await expect(preview.getByText('Noodles')).toBeVisible();
  await shot(page, 'poll-builder');
  await page.getByRole('button', { name: 'Publish and get the link' }).click();

  // Its maker lands on Share: the link and a QR code.
  await expect(page).toHaveURL(/#create-poll\/[a-z0-9]{8}$/);
  const id = page.url().split('/').pop();
  await expect(page.getByRole('tab', { name: 'Share' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('Link to the poll')).toHaveValue(new RegExp(`/p/${id}$`));
  await expect(page.getByRole('img', { name: /QR code for the poll/ })).toBeVisible();
  await shot(page, 'poll-share');

  // Answer it (sign-in is off here, and the poll shows names, so a name is asked for).
  await page.getByRole('tab', { name: 'Answer it' }).click();
  await page.getByText('Sushi', { exact: true }).click();
  await page.getByRole('button', { name: 'Send my answer' }).click();
  await expect(page.getByRole('alert')).toContainText('Type your name first');
  await page.getByLabel('Your name').fill('Sam');
  await page.getByRole('button', { name: 'Send my answer' }).click();
  await expect(page.getByText('Thanks, your answer is in.')).toBeVisible();

  await page.getByRole('tab', { name: 'Results' }).click();
  await expect(page.getByText('Most picked: Sushi (1 of 1).')).toBeVisible();
  const pic = page.locator('.pl-pic svg');
  await expect(pic).toBeVisible();
  await page.getByRole('radio', { name: 'Donut' }).click();
  await expect(pic).toContainText('100%');
  await page.getByText('Who answered what', { exact: true }).click();
  await expect(page.locator('.pl-names')).toContainText('Sam');
  await shot(page, 'poll-results');

  // Your polls lists it; the short link opens it.
  await page.getByRole('link', { name: 'Your polls' }).click();
  await expect(page.locator('.pl-item', { hasText: 'Team lunch' }).first()).toContainText('1');
  await page.goto(`/p/${id}`);
  await expect(page).toHaveURL(new RegExp(`#create-poll/${id}$`));
  await expect(page.getByRole('heading', { name: 'Team lunch', level: 2 })).toBeVisible();
});

test('a form with every kind of question can be built and answered', async ({ page }) => {
  await page.goto('/#create-poll/new');
  await page.getByLabel('Question', { exact: true }).fill('Which do you prefer?');
  await page.getByLabel('Choice 1', { exact: true }).fill('Tea');
  await page.getByLabel('Choice 2', { exact: true }).fill('Coffee');
  for (const t of ['Yes, no or maybe', 'Find a date', 'Rating', 'Would you recommend it?', 'Put in order', 'Agree or disagree', 'A number', 'Word cloud', 'Written answer']) {
    await page.getByRole('button', { name: /^Add a question/ }).click();
    await page.getByRole('button', { name: new RegExp(`^${t.replace('?', '\\?')}`) }).click();
    await page.locator('.pl-q-title').last().fill(`About ${t}`);
  }
  const panels = page.locator('.pl-qed');
  await expect(panels).toHaveCount(10);
  await panels.nth(5).getByLabel('Choice 1', { exact: true }).fill('Plan');
  await panels.nth(5).getByLabel('Choice 2', { exact: true }).fill('Build');
  await panels.nth(6).getByLabel('Statement 1', { exact: true }).fill('It works');
  await panels.nth(6).getByLabel('Statement 2', { exact: true }).fill('It is fast');
  await page.getByRole('radio', { name: 'Anonymous' }).click();
  await page.getByRole('button', { name: 'Publish and get the link' }).click();
  await page.getByRole('tab', { name: 'Answer it' }).click();
  const form = page.locator('.pl-answer');
  await form.getByText('Coffee').click();
  await form.getByRole('radio', { name: 'Yes', exact: true }).first().click();
  await form.locator('.pl-date').first().getByRole('radio', { name: 'Yes' }).click();
  await form.getByRole('radio', { name: '4 out of 5' }).click();
  await form.getByRole('radio', { name: '9', exact: true }).click();
  await form.getByRole('button', { name: 'Move Build up' }).click();
  await form.getByRole('radio', { name: 'It works: Agree', exact: true }).click();
  await form.getByRole('radio', { name: 'It is fast: Strongly agree' }).click();
  await form.getByRole('spinbutton').fill('12');
  await form.getByLabel('Word 1').fill('Calm');
  await page.getByRole('button', { name: 'Send my answers' }).click();
  await expect(page.getByText('Thanks, your answer is in.')).toBeVisible();
  // Anonymous: nothing shows until 3 people have answered, the maker included.
  await page.getByRole('tab', { name: 'Results' }).click();
  await expect(page.getByText('1 answer so far')).toBeVisible();
  await expect(page.getByText('results show once 3 people have answered')).toBeVisible();
});

test('results for every kind of question, as three people answered them', async ({ page, playwright, baseURL }) => {
  const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const api = await playwright.request.newContext({ baseURL });
  const made = await (await api.post('/api/polls', { data: { title: 'Team day 2026', settings: { names: 'public', results: 'always' }, questions: [
    { type: 'single', title: 'Where shall we go?', options: ['Lake', 'City', 'Hills'] },
    { type: 'multi', title: 'Activities', options: ['Walk', 'Quiz', 'Bowling', 'Karaoke'] },
    { type: 'yesno', title: 'Bringing a plus one?' },
    { type: 'dates', title: 'Which day?', slots: [{ date: day(14) }, { date: day(15), start: '12:00', end: '15:00' }, { date: day(21) }] },
    { type: 'rating', title: 'How was last year?' },
    { type: 'nps', title: 'Would you recommend the team day to a new starter?' },
    { type: 'ranking', title: 'Food, in order', options: ['Pizza', 'Curry', 'Salad'] },
    { type: 'likert', title: 'How much do you agree?', statements: ['Team days are worth it', 'A weekday is better'] },
    { type: 'number', title: 'How many hours?', unit: 'hours' },
    { type: 'words', title: 'One word for this year', per: 1 },
    { type: 'text', title: 'Anything else?', long: true },
  ] } })).json();
  const q = made.poll.questions, id = made.poll.id;
  const o = (i: number, k: number) => q[i].options[k].id, s = (k: number) => q[3].slots[k].id, t = (k: number) => q[7].statements[k].id;
  const people: [string, any][] = [
    ['Sam', { q1: o(0, 0), q2: [o(1, 0), o(1, 3)], q3: 'yes', q4: { [s(0)]: 'yes', [s(1)]: 'maybe', [s(2)]: 'no' }, q5: 4, q6: 9, q7: [o(6, 1), o(6, 0), o(6, 2)], q8: { [t(0)]: 5, [t(1)]: 2 }, q9: 6, q10: ['Busy'], q11: 'More snacks, please.' }],
    ['Jo', { q1: o(0, 0), q2: [o(1, 1)], q3: 'maybe', q4: { [s(0)]: 'yes', [s(1)]: 'yes', [s(2)]: 'no' }, q5: 5, q6: 10, q7: [o(6, 0), o(6, 1), o(6, 2)], q8: { [t(0)]: 4, [t(1)]: 4 }, q9: 4, q10: ['Growth'] }],
    ['Lee', { q1: o(0, 2), q2: [o(1, 1), o(1, 2)], q3: 'no', q4: { [s(0)]: 'maybe', [s(1)]: 'no', [s(2)]: 'yes' }, q5: 3, q6: 6, q7: [o(6, 2), o(6, 1), o(6, 0)], q8: { [t(0)]: 3, [t(1)]: 1 }, q9: 5, q10: ['busy'], q11: 'Somewhere with parking' }],
  ];
  for (const [name, answers] of people) {
    const voter = await playwright.request.newContext({ baseURL });
    const r = await voter.post(`/api/polls/${id}/answer`, { data: { name, answers } });
    expect(r.status(), await r.text()).toBe(200);
  }
  await page.addInitScript(([pid, key]) => localStorage.setItem('filemill-polls', JSON.stringify({ [pid]: key })), [id, made.key]);
  await page.goto(`/#create-poll/${id}`);
  await expect(page.getByRole('tab', { name: 'Results' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.pl-sum', { hasText: 'Best: ' })).toContainText('3 of 3 can make it');
  await expect(page.getByText(/Ranked choice winner: Curry after 2 rounds/)).toBeVisible();
  await expect(page.getByText(/Net Promoter Score \+33/)).toBeVisible();
  await expect(page.locator('.pl-wall li')).toHaveCount(2);
  await expect(page.locator('.pl-pic svg')).toHaveCount(10);
  await page.locator('.pl-res', { hasText: 'Food, in order' }).getByRole('radio', { name: 'Ranked choice' }).click();
  await expect(page.locator('.pl-res', { hasText: 'Food, in order' }).locator('svg')).toContainText('Round 2');
  await shot(page, 'poll-every-type');
  // A new answer appears without reloading.
  const late = await playwright.request.newContext({ baseURL });
  await late.post(`/api/polls/${id}/answer`, { data: { name: 'Ana', answers: { ...people[1][1] } } });
  await expect(page.locator('.pl-top-s')).toContainText('4 answers', { timeout: 10000 });
  // Save the answers as CSV.
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save answers (CSV)' }).click()]);
  expect(dl.suggestedFilename()).toBe('Team day 2026 answers.csv');
});

test('present mode: full screen, live count, a question at a time; the best date becomes an invite', async ({ page, playwright, baseURL }) => {
  const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const api = await playwright.request.newContext({ baseURL });
  const made = await (await api.post('/api/polls', { data: { title: 'Offsite', settings: { names: 'public', results: 'always' }, questions: [
    { type: 'dates', title: 'Which day?', slots: [{ date: day(10) }, { date: day(11), start: '13:00', end: '16:00' }] },
    { type: 'words', title: 'One word for the offsite', per: 1 },
  ] } })).json();
  const id = made.poll.id, s = made.poll.questions[0].slots;
  await page.addInitScript(([pid, key]) => localStorage.setItem('filemill-polls', JSON.stringify({ [pid]: key })), [id, made.key]);
  const answer = async (name: string, a: any) => { const v = await playwright.request.newContext({ baseURL }); expect((await v.post(`/api/polls/${id}/answer`, { data: { name, answers: a } })).status()).toBe(200); };
  await answer('Sam', { q1: { [s[0].id]: 'no', [s[1].id]: 'yes' }, q2: ['Sunny'] });
  await page.goto(`/#create-poll/${id}`);
  // The best date, as a calendar file.
  await expect(page.locator('.pl-best')).toContainText('1 of 1 can make it');
  const [ics] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Make a calendar invite' }).click()]);
  expect(ics.suggestedFilename()).toBe('Offsite.ics');
  const text = require('node:fs').readFileSync(await ics.path(), 'utf8');
  expect(text).toContain('DTSTART:'); expect(text).toContain('SUMMARY:Offsite');
  // Present.
  await page.getByRole('button', { name: 'Present' }).click();
  const dlg = page.getByRole('dialog', { name: 'Presenting Offsite' });
  await expect(dlg.getByRole('heading', { name: 'Which day?' })).toBeVisible();
  await expect(dlg.getByRole('img', { name: 'QR code to answer' })).toBeVisible();
  await expect(dlg.locator('.pl-pr-count')).toContainText('1answer');
  await answer('Jo', { q1: { [s[0].id]: 'yes', [s[1].id]: 'yes' }, q2: ['Sunny'] });
  await expect(dlg.locator('.pl-pr-count')).toContainText('2answers', { timeout: 8000 });
  await page.keyboard.press('ArrowRight');
  await expect(dlg.getByRole('heading', { name: 'One word for the offsite' })).toBeVisible();
  await expect(dlg.locator('.pl-pr-pic svg')).toContainText('Sunny');
  await shot(page, 'poll-present');
  await page.keyboard.press('h');
  await expect(dlg.getByText('Results are hidden')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
});

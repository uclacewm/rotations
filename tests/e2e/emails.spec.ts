import { expect, test, type Page } from '@playwright/test';
import { defaultState, mockSupabase } from './mock-supabase';

async function openEmails(page: Page, isMobile: boolean, state = defaultState()) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await mockSupabase(page, state);
  await page.goto('./#/planner');
  await page.getByLabel('Email').fill('coord@example.edu');
  await page.getByLabel('Password').fill('correct-horse');
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (isMobile) await page.getByLabel('Section', { exact: true }).selectOption({ label: 'Rotator Emails' });
  else await page.getByRole('button', { name: 'Rotator Emails' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('Rotator Emails');
  return state;
}

test('MS4 welcome email fills in from the picked rotator', async ({ page, isMobile }) => {
  await openEmails(page, isMobile);
  await page.getByRole('combobox', { name: /^MS4/ }).selectOption({ label: 'Ada Example, MS4 · 03/02/99–03/20/99' });
  await expect(page.getByLabel('First name')).toHaveValue('Ada');
  await page.getByLabel('First in-person clinical day').fill('2099-03-03');
  const preview = page.getByLabel('Email preview');
  await expect(preview).toContainText('Subject: ME-ME207.01 Integrative East-West Medicine – Ada Example – March 2, 2099');
  await expect(preview).toContainText('First in-person clinical day: Tuesday, March 3, 2099');
  await page.getByRole('button', { name: '📋 Copy email' }).click();
  await expect(page.getByText('✓ Copied to clipboard')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Dear Ada,');
});

test('resident/fellow email uses the saved schedule for the first session', async ({ page, isMobile }) => {
  await openEmails(page, isMobile);
  await page.getByRole('tab', { name: /Resident \/ Fellow/ }).click();
  await page.getByRole('combobox', { name: /^Resident \/ fellow/ }).selectOption({ label: 'Cy Test, Fellow · 05/07/99, 05/14/99' });
  await expect(page.getByText(/Scattered focus sessions/)).toBeVisible();
  await expect(page.getByLabel('First session provider')).toHaveValue('Dr. Mary Fok');
  await expect(page.getByLabel('Email preview')).toContainText('Your first session will be Thursday, May 7, 2099 at 1:00 PM with Dr. Mary Fok.');
  // Another date: provider and time come from that day of the schedule
  await page.getByLabel('Rotation start date').selectOption('2099-05-14');
  await expect(page.getByLabel('First session provider')).toHaveValue('Dr. Katie Hu');
  await expect(page.getByLabel('Email preview')).toContainText('Thursday, May 14, 2099 at 8:00 AM with Dr. Katie Hu');
  // A later session is not a first-day welcome
  await expect(page.getByText(/Later session or returning rotator/)).toBeVisible();
  await expect(page.getByLabel('Email preview')).toContainText('Welcome back to the East-West Medicine rotation! Your next session will be Thursday, May 14, 2099 at 8:00 AM with Dr. Katie Hu. This will be your last session with us.');

  await page.getByRole('combobox', { name: /^Resident \/ fellow/ }).selectOption({ label: 'Ben Sample, Resident · 04/06/99–04/17/99' });
  await expect(page.getByText(/Block rotation/)).toBeVisible();
  await expect(page.getByLabel('Email preview')).toContainText('Subject: East-West Medicine Rotation – Ben Sample, MD, UCLA Internal Medicine PGY-2 – 4/6/99');
});

test('copying the evaluation reminder records the sent date', async ({ page, isMobile }) => {
  const state = await openEmails(page, isMobile);
  await page.getByRole('tab', { name: /Evaluation Reminder/ }).click();
  await page.getByRole('combobox', { name: /^Rotator/ }).selectOption({ label: 'Ben Sample · last day April 17, 2099' });
  await expect(page.getByText('Not sent yet.', { exact: false })).toBeVisible();
  await expect(page.getByLabel('Email preview')).toContainText('Dear Dr. Sample,');
  await page.getByRole('button', { name: '📋 Copy email' }).click();
  await expect(page.getByText(/✓ Evaluation email sent/)).toBeVisible();
  const write = state.writes.find(w => w.table === 'rot_docs' && JSON.stringify(w.body).includes('ewm_eval_sent'));
  expect(write?.body).toMatchObject({ collection: 'kv', id: 'ewm_eval_sent', is_public: false, data: { value: { 102: expect.any(String) } } });
});

test('Visiting tab: procedure templates filled in from the rotator and saved office contacts', async ({ page, isMobile }) => {
  const st = defaultState();
  (st.rotDocs.private.seed as { seed_rotators: unknown[] }).seed_rotators.push(
    { id: 104, name: 'Vera Visit', type: 'visiting', email: 'vera@example.org', start: '2099-03-02', end: '2099-03-27', degree: 'DO', affil: 'Example University', specialty: 'Family Medicine', trainingYear: 'PGY-3' });
  st.rotDocs.kv = { visiting_onboarding: { value: { steps: {}, rotators: { 104: { box: 'https://example.box.com/f/abc' } } } } };
  const state = await openEmails(page, isMobile, st);
  // Visiting rotators aren't offered the resident welcome
  await page.getByRole('tab', { name: /Resident \/ Fellow/ }).click();
  await expect(page.getByRole('combobox', { name: /^Resident \/ fellow/ }).locator('option', { hasText: 'Vera Visit' })).toHaveCount(0);

  await page.getByRole('tab', { name: /Visiting/ }).click();
  await page.getByRole('combobox', { name: /^Visiting rotator/ }).selectOption({ label: 'Vera Visit, Visiting · 03/02/99–03/27/99' });
  const preview = page.getByLabel('Email preview');
  await expect(preview).toContainText('Subject: UCLA Visiting Resident Rotation | Inquiry | Vera Visit');
  await expect(preview).toContainText('secure link: https://example.box.com/f/abc.');

  // Template 4 to GME: contacts not set yet → placeholders; then save them
  await page.getByRole('combobox', { name: /^Template/ }).selectOption({ label: '4. New visiting trainee to GME' });
  await expect(preview).toContainText('To: [GME office email]');
  await page.getByText(/Office contacts/).click();
  await page.getByRole('button', { name: 'Edit contacts' }).click();
  await page.getByLabel('GME office email').fill('gme@example.org');
  await page.getByRole('button', { name: 'Save contacts' }).click();
  await expect(page.getByText('✓ Saved for all coordinators')).toBeVisible();
  await expect(preview).toContainText('To: gme@example.org');
  expect(state.rotDocs.kv.visiting_contacts).toMatchObject({ value: { gmeEmail: 'gme@example.org' } });
  await page.getByLabel('Affiliation Agreement').selectOption('pending');
  await expect(preview).toContainText('is in progress');

  // Template 11 records the evaluation as sent
  await page.getByRole('combobox', { name: /^Template/ }).selectOption({ label: '11. Evaluation and last day' });
  await expect(preview).toContainText('Before you leave on March 27, 2099');
  await page.getByRole('button', { name: '📋 Copy email' }).click();
  await expect(page.getByText(/✓ Evaluation email sent/)).toBeVisible();
  expect(state.rotDocs.kv.ewm_eval_sent).toMatchObject({ value: { 104: expect.any(String) } });
});

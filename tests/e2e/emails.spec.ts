import { expect, test, type Page } from '@playwright/test';
import { mockSupabase } from './mock-supabase';

async function openEmails(page: Page, isMobile: boolean) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const state = await mockSupabase(page);
  await page.goto('./#/planner');
  await page.getByLabel('Email').fill('coord@example.edu');
  await page.getByLabel('Password').fill('correct-horse');
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (isMobile) await page.getByLabel('Section', { exact: true }).selectOption({ label: 'Rotator Emails' });
  else await page.getByRole('button', { name: 'Rotator Emails' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('Rotator Emails');
  await expect(page.locator('iframe[title="Planner panels"]')).toBeHidden();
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

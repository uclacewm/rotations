import { expect, test } from '@playwright/test';
import { defaultState, mockSupabase } from './mock-supabase';

test('planner requires sign-in and rejects a wrong password', async ({ page }) => {
  await mockSupabase(page);
  await page.goto('./#/planner');
  await expect(page.getByRole('form', { name: 'Coordinator sign-in' })).toBeVisible();
  await page.getByLabel('Password').fill('wrong');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('Invalid login credentials');
});

test('non-coordinator accounts are turned away', async ({ page }) => {
  await mockSupabase(page, { ...defaultState(), coordinator: false });
  await page.goto('./#/planner');
  await page.getByLabel('Email').fill('coord@example.edu');
  await page.getByLabel('Password').fill('correct-horse');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('not on the coordinator list');
  await expect(page.getByRole('navigation', { name: 'Planner sections' })).toHaveCount(0);
});

test('coordinator edits shared availability and reads preceptor notes', async ({ page, isMobile }) => {
  const state = await mockSupabase(page);
  await page.goto('./#/planner');
  await page.getByLabel('Email').fill('coord@example.edu');
  await page.getByLabel('Password').fill('correct-horse');
  await page.getByRole('button', { name: 'Sign in' }).click();

  const go = async (label: string) => {
    if (isMobile) await page.getByLabel('Section', { exact: true }).selectOption({ label });
    else await page.getByRole('button', { name: label }).click();
  };

  await go('Provider Availability');
  await page.getByRole('button', { name: 'Edit grid' }).click();
  const cell = page.getByRole('button', { name: 'Katie Hu Santa Monica Wednesday PM: off' });
  await cell.click();
  await expect(page.getByRole('button', { name: 'Katie Hu Santa Monica Wednesday PM: available' })).toBeVisible();
  await expect(page.getByText('✓ Saved for everyone')).toBeVisible();
  expect(state.writes.find(w => w.table === 'overrides')?.body)
    .toEqual([expect.objectContaining({ key: 'Katie Hu||Santa Monica|wed|pm', avail: true, updated_by: 'coord@example.edu' })]);

  await go('Notes & Changes');
  await expect(page.getByText('Out the week of 12/21')).toBeVisible();
  await expect(page.getByText(/Katie Hu · Santa Monica · WED PM → ✓ available/)).toBeVisible();
});

test('legacy planner panels load inside the shell', async ({ page, isMobile }) => {
  await mockSupabase(page);
  await page.goto('./#/planner');
  await page.getByLabel('Email').fill('coord@example.edu');
  await page.getByLabel('Password').fill('correct-horse');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('Planning');
  await expect(page.locator('iframe[title="Planner panels"]')).toHaveCount(0);
  if (isMobile) await page.getByLabel('Section', { exact: true }).selectOption({ label: 'Draft Schedule' });
  else await page.getByRole('button', { name: 'Draft Schedule' }).click();
  const frame = page.frameLocator('iframe[title="Planner panels"]');
  await expect(frame.locator('#panel-schedule')).toBeVisible({ timeout: 20_000 });
  await expect(frame.locator('nav.nav')).toBeHidden();
});

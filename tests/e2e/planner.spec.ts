import { openPanel } from './helpers';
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
  // When each preceptor last edited or confirmed (Mary Fok confirmed 2 days ago in the mock)
  await expect(page.getByRole('rowheader', { name: /Mary Fok/ }).first()).toContainText('checked 2d ago');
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

test('Draft Schedule builds a grid and saves a draft', async ({ page, isMobile }) => {
  const state = defaultState();
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2099-02-20T10:00:00'));
  await openPanel(page, isMobile, 'Draft Schedule');
  await page.getByLabel('Rotator', { exact: true }).selectOption({ label: 'Ada Example' });
  const grid = page.getByRole('table', { name: 'Schedule grid' });
  await expect(grid).toBeVisible();
  await expect(page.getByLabel('3/2 day type')).toHaveValue('online'); // MS4s start online
  await page.getByLabel('3/4 AM provider').selectOption('__out__');
  await page.getByRole('button', { name: '💾 Save draft' }).click();
  await expect.poll(() => (state.rotDocs.approved_schedules?.['101-2099-03-02'] as { ms4Grid?: { date: string; am: string }[] })
    ?.ms4Grid?.find(r => r.date === '2099-03-04')?.am).toBe('__out__');
});

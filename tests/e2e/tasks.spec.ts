import { expect, test } from '@playwright/test';
import { openPanel } from './helpers';
import { defaultState, mockSupabase } from './mock-supabase';

test('Planning lists tasks by week and saves checkmarks', async ({ page, isMobile }) => {
  const state = defaultState();
  state.rotDocs.task_state = { 'draft-101': { done: true } };
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2099-03-04T10:00:00'));
  await openPanel(page, isMobile, 'Checklist');

  // Ada (MS4, starts Mon Mar 2): rotator email was due Wed Feb 25 → overdue section (collapsed)
  const overdue = page.locator('details.overdue');
  await expect(overdue).toContainText('Overdue');
  await overdue.locator('summary').click();
  await expect(overdue.getByRole('listitem').filter({ hasText: 'Send rotator email · Ada Example' })).toBeVisible();

  const week = page.getByRole('region', { name: 'This week (Mar 2–Mar 8)' });
  const myCourses = week.getByRole('checkbox', { name: 'Update evaluators on MyCourses · Ada Example' });
  await expect(myCourses).not.toBeChecked();
  await myCourses.click(); // checked tasks move to Completed
  await expect(myCourses).toHaveCount(0);
  await expect.poll(() => (state.rotDocs.task_state['mycourses-101'] as { done: boolean })?.done).toBe(true);

  const completed = page.locator('details', { hasText: 'Completed (2)' });
  await completed.locator('summary').click();
  await expect(completed.getByRole('checkbox', { name: /Draft schedule · Ada Example/ })).toBeChecked();
  await completed.getByRole('checkbox', { name: /Update evaluators on MyCourses/ }).click(); // moves back to This week
  await expect(myCourses).not.toBeChecked();
  await expect(page.locator('details', { hasText: 'Completed (1)' })).toBeVisible();
});

test('Visiting Rotators tracks onboarding per rotator', async ({ page, isMobile }) => {
  const state = defaultState();
  (state.rotDocs.private.seed as { seed_rotators: unknown[] }).seed_rotators.push(
    { id: 104, name: 'Dee Visit', type: 'visiting', start: '2099-09-07', end: '2099-09-18', affil: 'UCSF' });
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2099-03-04T10:00:00'));
  await openPanel(page, isMobile, 'Visiting Rotators');

  const card = page.locator('details', { hasText: 'Dee Visit' });
  await expect(card).toContainText('0/14 done');
  await expect(card).toContainText('UCSF');
  await card.getByRole('checkbox', { name: /Request CV, statement & dates/ }).check();
  await expect(card).toContainText('1/14 done');
  await expect.poll(() => (state.rotDocs.task_state?.['vis-inquiry-104'] as { done: boolean })?.done).toBe(true);
});

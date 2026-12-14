import { expect, test } from '@playwright/test';
import { openPanel } from './helpers';
import { defaultState, mockSupabase } from './mock-supabase';

test('Home: Needs you, Open buttons, Done and checkmarks', async ({ page, isMobile }) => {
  const state = defaultState();
  state.rotDocs.task_state = { 'draft-101': { done: true } };
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2099-03-04T10:00:00'));
  await openPanel(page, isMobile, 'Home');
  await expect(page.locator('.home-week')).toHaveText('Week of Mar 2 – Mar 6');
  await expect(page.getByLabel('This week at a glance')).toContainText('things to do');

  // Ada (MS4, starts Mon Mar 2): rotator email was due Wed Feb 25 → overdue, first in Needs you
  const needs = page.getByRole('list', { name: 'Tasks due' });
  await expect(needs.getByRole('listitem').first()).toContainText('⚠️ Send rotator email · Ada Example');
  await expect(page.locator('#home-needs-h + .card-sub')).toContainText('overdue');

  const myCourses = needs.getByRole('checkbox', { name: 'Update evaluators on MyCourses · Ada Example' });
  await expect(myCourses).not.toBeChecked();
  await myCourses.click(); // ticked tasks move to Done
  await expect(myCourses).toHaveCount(0);
  await expect.poll(() => (state.rotDocs.task_state['mycourses-101'] as { done: boolean })?.done).toBe(true);

  const done = page.locator('details', { hasText: 'Done (2)' });
  await done.locator('summary').click();
  await expect(done.getByRole('checkbox', { name: /Draft schedule · Ada Example/ })).toBeChecked();
  await done.getByRole('checkbox', { name: /Update evaluators on MyCourses/ }).click(); // back to Needs you
  await expect(myCourses).not.toBeChecked();
  await expect(page.locator('details', { hasText: 'Done (1)' })).toBeVisible();

  // Each task opens the page where it's done
  await needs.getByRole('button', { name: 'Open Rotator Emails: Send rotator email · Ada Example' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('Rotator Emails');
});

test('Home: first-visit tip opens the Guide and can be hidden', async ({ page, isMobile }) => {
  await mockSupabase(page, defaultState());
  await page.clock.setFixedTime(new Date('2099-03-04T10:00:00'));
  await openPanel(page, isMobile, 'Home');
  const tip = page.getByRole('note');
  await expect(tip).toContainText('New here?');
  await tip.getByRole('button', { name: 'Hide this tip' }).click();
  await expect(tip).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.home-week')).toBeVisible();
  await expect(page.getByRole('note')).toHaveCount(0);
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

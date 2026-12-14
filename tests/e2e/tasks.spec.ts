import { expect, test } from '@playwright/test';
import { openPanel } from './helpers';
import { defaultState, mockSupabase } from './mock-supabase';

test('Home: To do, Open buttons, Done and checkmarks', async ({ page, isMobile }) => {
  const state = defaultState();
  state.rotDocs.task_state = { 'draft-101': { done: true } };
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2099-03-04T10:00:00'));
  await openPanel(page, isMobile, 'Home');
  await expect(page.locator('.home-week')).toHaveText('Week of Mar 2 – Mar 6');
  await expect(page.getByLabel('This week at a glance')).toContainText('things to do');

  // Ada (MS4, starts Mon Mar 2): rotator email was due Wed Feb 25 → overdue, first in To do
  const needs = page.getByRole('list', { name: 'Tasks due' });
  await expect(needs.getByRole('listitem').first()).toContainText('⚠️ Send rotator email · Ada Example');
  await expect(page.locator('#home-todo-h + .card-sub')).toContainText('overdue');

  const myCourses = needs.getByRole('checkbox', { name: 'Update evaluators on MyCourses · Ada Example' });
  await expect(myCourses).not.toBeChecked();
  await myCourses.click(); // ticked tasks move to Done
  await expect(myCourses).toHaveCount(0);
  await expect.poll(() => (state.rotDocs.task_state['mycourses-101'] as { done: boolean })?.done).toBe(true);

  const done = page.locator('details', { hasText: 'Done (2)' });
  await done.locator('summary').click();
  await expect(done.getByRole('checkbox', { name: /Draft schedule · Ada Example/ })).toBeChecked();
  await done.getByRole('checkbox', { name: /Update evaluators on MyCourses/ }).click(); // back to To do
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

test('Visiting Onboarding: next step, step status, how-to, Box link and notes; Home follows', async ({ page, isMobile }) => {
  const state = defaultState();
  (state.rotDocs.private.seed as { seed_rotators: unknown[] }).seed_rotators.push(
    { id: 104, name: 'Dee Visit', type: 'external', start: '2099-08-17', end: '2099-08-28', affil: 'UCSF' });
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2099-03-04T10:00:00'));
  await openPanel(page, isMobile, 'Visiting Onboarding');

  // Folded to the next step ("external" is a visiting rotator too)
  const card = page.locator('details.vis-card', { hasText: 'Dee Visit' });
  await expect(card).not.toHaveAttribute('open');
  await expect(card.locator('> summary')).toContainText('Next: Request CV, statement of purpose and dates');
  await expect(card.locator('> summary')).toContainText('0/21 done');
  await card.locator('> summary').click();

  // How-to from the procedure
  await card.getByRole('listitem').filter({ hasText: 'Submit the UCPath form to DOM Academic Compensation' }).getByText('How').click();
  await expect(card).toContainText('Template 8. The UID/UCPath ID usually comes within a few days.');

  // Done by checkbox; waiting and not needed by status
  await card.getByRole('checkbox', { name: /Request CV, statement of purpose/ }).check();
  await expect.poll(() => (state.rotDocs.task_state?.['vis-inquiry-104'] as { done: boolean })?.done).toBe(true);
  await card.getByLabel('Status: Confirm home institution, program, PGY level, dates and licensure').selectOption('Waiting on others');
  await card.getByLabel('Status: Get Program Director approval of the CV and dates').selectOption('Not needed');
  await expect.poll(() => JSON.stringify(state.rotDocs.kv?.visiting_onboarding)).toContain('"vis-confirm-104":"waiting"');
  await expect(card.locator('> summary')).toContainText('2/21 done');
  await expect(card.locator('> summary')).toContainText('1 waiting');
  await expect(card.locator('> summary')).toContainText('Next: Check the Affiliation Agreement');

  // Box folder link (https only) and notes
  const box = card.getByLabel('Box folder link: Dee Visit');
  await box.fill('box.example/folder');
  await box.press('Enter');
  await expect(card).toContainText('Use a link starting with https://');
  await box.fill('https://box.example.com/folder/dee');
  await box.press('Enter');
  await expect(card.getByRole('link', { name: '📁 Open ↗' })).toHaveAttribute('href', 'https://box.example.com/folder/dee');
  await card.getByLabel('Notes: Dee Visit').fill('AA requested, waiting on the Dean’s Office');
  await card.getByLabel('Status: Check the Affiliation Agreement with the Dean’s Office').focus(); // blur saves
  await expect.poll(() => JSON.stringify(state.rotDocs.kv?.visiting_onboarding)).toContain('AA requested');

  // Home: waiting and not-needed steps are off To do; the rest open Visiting Onboarding
  if (isMobile) await page.getByLabel('Section', { exact: true }).selectOption({ label: 'Home' });
  else await page.getByRole('button', { name: 'Home', exact: true }).click();
  const todo = page.getByRole('list', { name: 'Tasks due' });
  await expect(todo).toContainText('Check the Affiliation Agreement with the Dean’s Office · Dee Visit');
  await expect(todo).not.toContainText('Confirm home institution');
  await expect(todo).not.toContainText('Program Director approval');
  await todo.getByRole('button', { name: /^Open Visiting Onboarding: Check the Affiliation Agreement/ }).click();
  await expect(page.locator('.topbar-title')).toHaveText('Visiting Onboarding');
});

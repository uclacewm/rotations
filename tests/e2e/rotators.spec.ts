import { expect, test } from '@playwright/test';
import { openPanel } from './helpers';
import { defaultState, mockSupabase } from './mock-supabase';

test('Rotators shows the calendar and adds, edits and removes rotators', async ({ page, isMobile }) => {
  const state = defaultState();
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2099-03-04T10:00:00'));
  await openPanel(page, isMobile, 'Rotators');

  // Calendar opens on the current month; Ada (MS4, March 2–20) is on weekdays
  await expect(page.locator('.month-label')).toHaveText('March 2099');
  await expect(page.getByRole('gridcell', { name: 'Mar 4: Ada E' })).toBeVisible();
  await page.getByRole('button', { name: 'Residents' }).click();
  await expect(page.getByRole('gridcell', { name: 'Mar 4', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'All', exact: true }).click();

  const active = page.getByRole('list', { name: 'Active rotators' });
  await expect(active.locator('li')).toHaveCount(3);
  await expect(active.locator('li').first()).toContainText('UCLA MS4');

  // Add
  await page.getByRole('button', { name: /Add a rotator/ }).click();
  const form = page.getByRole('form', { name: 'Add a rotator' });
  await form.getByRole('button', { name: 'Add rotator' }).click();
  await expect(form.getByRole('alert')).toContainText('Enter a name.');
  await form.getByLabel('Name').fill('Dee New');
  await form.getByLabel('Type').selectOption('visiting');
  await form.getByLabel('Start date').fill('2099-06-01');
  await form.getByLabel('End date').fill('2099-06-12');
  await form.getByLabel('Affiliation').fill('UCSF');
  await expect(form.getByLabel('GME onboarding status')).toBeVisible();
  await form.getByLabel('Blocked dates: date').fill('2099-06-03');
  await form.getByRole('button', { name: 'Add block' }).click();
  await form.getByRole('button', { name: 'Add rotator' }).click();
  await expect(active.getByText('Dee New')).toBeVisible();
  await expect(active.locator('li').filter({ hasText: 'Dee New' })).toContainText('⛔ 1 conflict');
  const added = Object.values(state.rotDocs.rotators ?? {}) as { name: string; affil: string; type: string }[];
  expect(added).toEqual([expect.objectContaining({ name: 'Dee New', type: 'visiting', affil: 'UCSF' })]);

  // Edit a master-list rotator: only editable fields are saved
  await page.getByRole('button', { name: 'Edit Ben Sample' }).click();
  const dlg = page.getByRole('dialog', { name: 'Edit Ben Sample' });
  await expect(dlg.getByLabel('Name')).toBeDisabled();
  await dlg.getByLabel(/Notes/).fill('Prefers afternoons');
  await dlg.getByLabel('Program coordinator').fill('Pat Coord');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toBeHidden();
  expect(state.rotDocs.rotators['102']).toEqual(expect.objectContaining({ id: 102, notes: 'Prefers afternoons', coordName: 'Pat Coord' }));
  expect(state.rotDocs.rotators['102']).not.toHaveProperty('start');

  // Remove
  await page.getByRole('button', { name: 'Remove Ada Example' }).click();
  await page.getByRole('dialog', { name: 'Remove rotator?' }).getByRole('button', { name: 'Remove' }).click();
  await expect(active.getByText('Ada Example')).toHaveCount(0);
  expect(state.rotDocs.rotator_tombstones['101']).toEqual(expect.objectContaining({ id: '101' }));
});

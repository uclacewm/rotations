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
  await form.getByRole('button', { name: 'Add rotator' }).click();
  await expect(form.getByRole('alert')).toContainText('Enter an email');
  await form.getByLabel('Email', { exact: true }).fill('dee@example.org');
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

test('Rotators can be saved as planner records once, then every field is editable', async ({ page, isMobile }) => {
  const state = defaultState();
  state.rotDocs.private.seed = {
    ...(state.rotDocs.private.seed as object),
    cherng_provider_map: { '104:2099-03-10': { am: 'Mary Fok', pm: '' } },
  };
  (state.rotDocs.private.seed as { seed_rotators: unknown[] }).seed_rotators.push(
    { id: 104, name: 'Eve Scholar', type: 'cherng', email: 'eve@example.org', start: '2099-03-10', end: '2099-03-10', dates: ['2099-03-10'] });
  state.rotDocs.rotator_tombstones = { '101': { id: '101' } };
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2099-03-04T10:00:00'));
  await openPanel(page, isMobile, 'Rotators');

  const active = page.getByRole('list', { name: 'Active rotators' });
  await expect(active.locator('li')).toHaveCount(3);
  await page.getByRole('button', { name: 'Save as planner records…' }).click();
  const dlg = page.getByRole('dialog', { name: 'Save rotators as planner records?' });
  await dlg.getByRole('button', { name: 'Save 3 rotators' }).click();
  await expect(page.getByRole('button', { name: 'Save as planner records…' })).toHaveCount(0);

  // Records saved, deleted rotator left out, Cherng pre-assignment moved onto the scholar
  expect(Object.keys(state.rotDocs.rotators).sort()).toEqual(['102', '103', '104']);
  expect(state.rotDocs.rotators['104']).toEqual(expect.objectContaining({ preassigned: { '2099-03-10': { am: 'Mary Fok', pm: '' } } }));
  expect(state.rotDocs.kv.rotators_consolidated).toEqual({ value: expect.objectContaining({ count: 3 }) });
  await expect(active.locator('li')).toHaveCount(3);

  // The master list no longer locks fields
  await page.getByRole('button', { name: 'Edit Ben Sample' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit Ben Sample' });
  await expect(edit.getByLabel('Name')).toBeEnabled();
  await edit.getByLabel('End date').fill('2099-04-24');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(edit).toBeHidden();
  expect(state.rotDocs.rotators['102']).toEqual(expect.objectContaining({ name: 'Ben Sample', end: '2099-04-24', email: 'ben@example.org' }));
  // Cherng pre-assignments are edited on the scholar and drive the Cherng tables
  await page.getByRole('button', { name: 'Edit Eve Scholar' }).click();
  const eve = page.getByRole('dialog', { name: 'Edit Eve Scholar' });
  const pre = eve.getByRole('list', { name: 'Pre-assigned providers' });
  await expect(pre).toContainText('Mar 10 2099: AM Mary Fok');
  await eve.getByLabel('Pre-assigned: date').fill('2099-03-10');
  await eve.getByLabel('Pre-assigned: PM provider').fill('Katie Hu');
  await eve.getByRole('button', { name: 'Replace' }).click();
  await eve.getByLabel('Pre-assigned: date').fill('2099-04-14');
  await eve.getByLabel('Pre-assigned: AM provider').fill('Alan Chu');
  await eve.getByLabel('Pre-assigned: PM provider').fill('Alan Chu');
  await eve.getByRole('button', { name: 'Add session' }).click();
  await expect(pre.locator('li')).toHaveCount(2);
  await eve.getByRole('button', { name: 'Save' }).click();
  await expect(eve).toBeHidden();
  expect(state.rotDocs.rotators['104']).toEqual(expect.objectContaining({ preassigned: {
    '2099-03-10': { am: '', pm: 'Katie Hu' }, '2099-04-14': { am: 'Alan Chu', pm: 'Alan Chu' },
  } }));

  if (isMobile) await page.getByLabel('Section', { exact: true }).selectOption({ label: 'Draft Schedule' });
  else await page.getByRole('button', { name: 'Draft Schedule', exact: true }).click();
  await page.getByRole('tab', { name: 'Cherng Scholar' }).click();
  const table = page.getByRole('table', { name: 'Eve Scholar: pre-assigned sessions' });
  await expect(table.getByRole('columnheader')).toHaveText(['Month', 'Katie Hu', 'Alan Chu']);
  await expect(table.getByRole('row', { name: /Mar/ })).toContainText('3/10 PM');
  await expect(table.getByRole('row', { name: /Apr/ })).toContainText('4/14');
});

import { expect, test } from '@playwright/test';
import { openPanel } from './helpers';
import { defaultState, mockSupabase } from './mock-supabase';

test('Rotators shows the calendar and adds, edits and removes rotators', async ({ page, isMobile }) => {
  const state = defaultState();
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2099-03-04T10:00:00'));
  await openPanel(page, isMobile, 'Rotators');

  // Evaluations stays folded when nobody finishes this week
  await expect(page.getByRole('button', { name: /Evaluations/ })).toHaveAttribute('aria-expanded', 'false');
  // Calendar is folded away; it opens on the current month, Ada (MS4, March 2–20) on weekdays
  await expect(page.getByRole('grid')).toHaveCount(0);
  // Folded cards first, then "Add a rotator" right above the list
  const titles = await page.locator('.rotators > section .card-title').allInnerTexts();
  expect(titles).toEqual(['Monthly calendar', 'Evaluations', 'Add a rotator', 'Rotators']);
  await page.getByRole('button', { name: /Monthly calendar/ }).click();
  await expect(page.locator('section:has(#rot-cal-h) .month-label')).toHaveText('March 2099');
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
  // Cherng scholars: calendar initials and the hide switch live on the record
  await page.getByRole('button', { name: 'Edit Eve Scholar' }).click();
  const eve = page.getByRole('dialog', { name: 'Edit Eve Scholar' });
  await expect(eve.getByLabel('Calendar initials')).toHaveAttribute('placeholder', 'ES (from the name)');
  await eve.getByLabel('End date').fill('2099-06-30');
  await eve.getByLabel('Calendar initials').fill('ev');
  await eve.getByLabel('Hide from public calendar').check();
  // A session date added here shows up in Draft Schedule as an unassigned row
  await eve.getByLabel('Session dates: date').fill('2099-03-19');
  await eve.getByRole('button', { name: 'Add date' }).click();
  await eve.getByRole('button', { name: 'Save' }).click();
  await expect(eve).toBeHidden();
  expect(state.rotDocs.rotators['104']).toEqual(expect.objectContaining({
    end: '2099-06-30', calendarInitials: 'EV', hidePublic: true, preassigned: { '2099-03-10': { am: 'Mary Fok', pm: '' } },
  }));

  // Sessions are edited in Draft Schedule → Cherng Scholar
  await page.getByRole('button', { name: 'Edit Eve Scholar' }).click();
  await page.getByRole('dialog', { name: 'Edit Eve Scholar' }).getByRole('button', { name: '📅 Edit sessions in Schedule' }).click();
  await expect(page.getByRole('tab', { name: 'Cherng Scholar' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('Scholar', { exact: true })).toHaveValue('104');
  const grid = page.getByRole('table', { name: 'Cherng session grid' });
  await expect(grid.getByLabel('3/10 AM provider')).toHaveValue('Mary Fok');
  await expect(grid.getByLabel('3/19 AM provider')).toHaveValue('');

  await page.getByLabel('Add a date', { exact: true }).fill('2099-04-14');
  await page.getByRole('button', { name: '➕ Add a date' }).click();
  await grid.getByLabel('4/14 PM provider').selectOption('Katie Hu');
  // Same preceptor both halves: one merged full-day cell, which can be split again
  await grid.getByLabel('4/14 AM provider').selectOption('Katie Hu');
  await expect(grid.getByLabel('4/14 full-day provider')).toHaveValue('Katie Hu');
  await expect(grid.getByLabel('4/14 AM provider')).toHaveCount(0);
  await grid.getByRole('button', { name: 'Split 4/14 into AM and PM' }).click();
  // A new date: pick the morning, then "Full day" fills the afternoon
  await page.getByLabel('Add a date', { exact: true }).fill('2099-04-21');
  await page.getByRole('button', { name: '➕ Add a date' }).click();
  await grid.getByLabel('4/21 AM provider').selectOption('Mary Fok');
  await grid.getByRole('button', { name: 'Make 4/21 a full day with Mary Fok' }).click();
  await expect(grid.getByLabel('4/21 full-day provider')).toHaveValue('Mary Fok');
  await grid.getByRole('button', { name: 'Remove 4/21', exact: true }).click();
  await grid.getByLabel('4/14 AM provider').selectOption('');
  await expect(grid.getByRole('row', { name: /April 2099/ })).toBeVisible();

  // Moving a session keeps the provider and checks it again on the new day
  const checks = page.getByRole('region', { name: 'Rule checks' });
  await grid.getByRole('button', { name: 'Move 3/10', exact: true }).click();
  await grid.getByLabel('Move 3/10 to').fill('2099-03-11');
  await expect(checks).toContainText("3/11 AM: Mary Fok isn't in clinic Wednesday AM");
  await expect(page.getByRole('button', { name: '✅ Approve' })).toBeDisabled();
  // An arrangement agreed by email: the approver can allow it as an exception
  await checks.getByRole('button', { name: 'Allow exception' }).click();
  await expect(checks).toContainText('✓ 1 exception allowed');
  await expect(page.getByRole('button', { name: '✅ Approve' })).toBeEnabled();
  await checks.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: '✅ Approve' })).toBeDisabled();
  await grid.getByRole('button', { name: 'Move 3/11', exact: true }).click();
  await grid.getByLabel('Move 3/11 to').fill('2099-03-12');
  await expect(checks).toContainText('No rule problems found');

  // A session somewhere other than the provider's usual clinic
  await expect(grid.getByLabel('3/12 AM location')).toHaveValue('');
  await grid.getByLabel('3/12 AM location').selectOption('SMMC Inpatient');

  // Approving saves a version and writes the sessions back to the scholar
  await page.getByRole('button', { name: '✅ Approve' }).click();
  const approveDlg = page.getByRole('dialog', { name: 'Approve schedule' });
  await approveDlg.getByLabel('Angela Ling').check();
  await approveDlg.getByRole('button', { name: 'Approve' }).click();
  // 3/19 (added on the Rotators page) has no preceptor yet, so approval asks first
  await approveDlg.getByRole('button', { name: 'Approve anyway' }).click();
  await expect(approveDlg).toBeHidden();
  await expect.poll(() => (state.rotDocs.rotators['104'] as { preassigned?: unknown } | undefined)?.preassigned).toEqual({
    '2099-03-12': { am: 'Mary Fok', pm: '', amLoc: 'SMMC Inpatient' }, '2099-04-14': { am: '', pm: 'Katie Hu' },
  });
  expect(state.rotDocs.approved_schedules?.['104-2099-03-10']).toEqual(expect.objectContaining({ approved: true, version: 1, rotatorType: 'cherng' }));
  // …and the grid's dates go back to the Session dates on the Rotators page
  expect((state.rotDocs.rotators['104'] as { dateSessions?: unknown }).dateSessions).toEqual([
    { date: '2099-03-12', session: 'AM' }, { date: '2099-03-19', session: '' }, { date: '2099-04-14', session: 'PM' },
  ]);
  // The public scholars calendar is rebuilt as a public doc; Eve is hidden from it
  await expect.poll(() => state.writes.some(w => w.table === 'rot_docs' && (w.body as { collection?: string; is_public?: boolean })?.collection === 'public'
    && (w.body as { is_public?: boolean }).is_public === true)).toBe(true);
  expect((state.rotDocs.public?.scholar_calendar as { scholars: unknown[] }).scholars).toEqual([]);

  // After approving, the saved version opens with the calendar invitation to send
  const invite = page.getByRole('region', { name: '📅 Send the calendar invitation' });
  await expect(invite).toContainText('2 upcoming sessions');
  await expect(invite.getByRole('link', { name: '✉ Start email' })).toHaveAttribute('href', /^mailto:eve%40example\.org\?subject=Your%20Cherng%20Scholar/);
  // The inpatient session needs the consult pager, which is kept in the database, not the code
  await expect(invite.getByRole('alert')).toContainText('No consult pager number for Santa Monica Medical Center (inpatient)');
  await invite.getByLabel('Santa Monica Medical Center (inpatient)').fill('p00001');
  await invite.getByRole('button', { name: 'Save pagers' }).click();
  await expect(invite).toContainText('✓ Saved for all coordinators');
  expect(state.rotDocs.kv?.clinic_pagers).toEqual({ value: { 'SMMC Inpatient': 'p00001' } });
  await expect(invite.getByRole('alert')).toHaveCount(0);
  const [dl] = await Promise.all([page.waitForEvent('download'), invite.getByRole('button', { name: '⬇ Download calendar file (.ics)' }).click()]);
  expect(dl.suggestedFilename()).toBe('cherng-sessions-scholar-v1.ics');
  const ics = await (await import('node:fs/promises')).readFile((await dl.path())!, 'utf8');
  expect(ics).toContain('DTSTART;TZID=America/Los_Angeles:20990312T080000');
  expect(ics.replace(/\r\n /g, '')).toContain('LOCATION:UCLA Santa Monica Medical Center – East-West Inpatient');
  expect(ics).toContain('DTSTART;TZID=America/Los_Angeles:20990414T130000');
  expect(ics.replace(/\r\n /g, '')).toContain('consult pager at p00001');
  await invite.getByText(/^Preview:/).click();
  await expect(invite.locator('pre')).toContainText('Dear Eve,');
  await page.getByRole('button', { name: 'Close saved schedule' }).click();

  // Year view: the printable table
  await page.getByRole('button', { name: 'Year view' }).click();
  const table = page.getByRole('table', { name: 'Eve Scholar: pre-assigned sessions' });
  await expect(table.getByRole('columnheader')).toHaveText(['Month', 'Mary Fok', 'Katie Hu']);
  await expect(table.getByRole('row', { name: /^Mar / })).toContainText('3/12 AM');
  await expect(table.getByRole('row', { name: /^Apr / })).toContainText('4/14 PM');
});

test('Rotators: search, details and the evaluation file', async ({ page, isMobile }) => {
  const state = defaultState();
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2099-05-12T10:00:00'));
  await openPanel(page, isMobile, 'Rotators');

  // Search covers current and completed rotators
  const search = page.getByLabel('Search rotators');
  await search.fill('ben');
  await expect(page.getByRole('list', { name: 'Completed rotators' }).locator('li')).toHaveCount(1);
  await expect(page.getByRole('list', { name: 'Active rotators' })).toHaveCount(0);
  await search.fill('nobody');
  await expect(page.getByText('No rotators match “nobody”.')).toBeVisible();
  await search.fill('');

  // Details: schedule status and preceptors from the approved schedule
  await page.getByRole('button', { name: 'Details for Cy Test' }).click();
  const details = page.getByRole('dialog', { name: 'Cy Test' });
  await expect(details).toContainText('Approved (v1)');
  await expect(details).toContainText('Mary Fok, Katie Hu');
  await expect(details).toContainText('cy@example.org');
  await details.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit Cy Test' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Edit Cy Test' }).getByRole('button', { name: 'Cancel' }).click();

  // Evaluations: Cy finishes this week (May 14); Ada is MS4 and Ben finished in April
  // The card opens by itself because someone finishes this week
  await expect(page.getByRole('button', { name: /Evaluations/ })).toHaveAttribute('aria-expanded', 'true');
  const evals = page.getByRole('list', { name: 'Finishing this week' });
  await expect(evals.locator('li')).toHaveCount(1);
  await expect(evals).toContainText('Cy Test');
  await expect(evals).toContainText('Mary Fok, Katie Hu');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV (1)' }).click()]);
  expect(download.suggestedFilename()).toBe('evaluations-2099-05-11.csv');
  const csv = await (await download.createReadStream()).toArray();
  expect(Buffer.concat(csv).toString()).toBe('FirstName,LastName,Email,RotatorType,EndDate,Preceptors\r\nCy,Test,cy@example.org,Fellow,2099-05-14,Mary Fok; Katie Hu\r\n');
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.getByText('Nobody finishes this week.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Download CSV/ })).toBeDisabled();
});

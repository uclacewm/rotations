import { openPanel } from './helpers';
import { expect, test } from '@playwright/test';
import { defaultState, mockSupabase } from './mock-supabase';

test('planner requires sign-in and rejects a wrong password', async ({ page }) => {
  await mockSupabase(page);
  await page.goto('./#/planner');
  await expect(page.getByRole('form', { name: 'Coordinator sign-in' })).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue(''); // nobody's address is pre-filled
  await page.getByLabel('Email').fill('coord@example.edu');
  await page.getByLabel('Password').fill('wrong');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('Invalid login credentials');
});

test('a coordinator changes their password and signs in with the new one', async ({ page }) => {
  const state = await mockSupabase(page);
  await page.goto('./#/planner');
  const signIn = async (pw: string) => {
    await page.getByLabel('Email').fill('coord@example.edu');
    await page.getByLabel('Password').fill(pw);
    await page.getByRole('button', { name: 'Sign in' }).click();
  };
  await signIn('correct-horse');
  await page.getByRole('button', { name: 'Change password' }).click();
  const dlg = page.getByRole('dialog', { name: 'Change password' });
  const save = async (pw: string, again: string) => {
    await dlg.getByLabel('New password', { exact: true }).fill(pw);
    await dlg.getByLabel('New password again').fill(again);
    await dlg.getByRole('button', { name: 'Save password' }).click();
  };
  await save('short', 'short');
  await expect(dlg.getByRole('alert')).toContainText('at least 8 characters');
  await save('battery-staple', 'battery-stable');
  await expect(dlg.getByRole('alert')).toContainText('don’t match');
  expect(state.password).toBe('correct-horse');
  await save('correct-horse', 'correct-horse'); // the server's own refusal is shown
  await expect(dlg.getByRole('alert')).toContainText('should be different');
  await page.screenshot({ path: test.info().outputPath('change-password.png') });
  await save('battery-staple', 'battery-staple');
  await expect(dlg).toBeHidden();
  await expect(page.getByText('Password changed')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('topbar.png') });

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('form', { name: 'Coordinator sign-in' })).toBeVisible();
  await signIn('battery-staple');
  await expect(page.getByRole('button', { name: 'Change password' })).toBeVisible();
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
    else await page.getByRole('button', { name: label, exact: true }).click();
  };

  await go('Availability');
  // The preceptor page link lives on Availability only, not in the planner header
  await expect(page.getByRole('link', { name: 'Preceptor page ↗' })).toHaveAttribute('href', '#/');
  await expect(page.locator('.topbar-actions').getByRole('link', { name: 'Preceptor page ↗' })).toHaveCount(0);
  // When each preceptor last edited or confirmed (Mary Fok confirmed 2 days ago in the mock)
  await expect(page.getByRole('rowheader', { name: /Mary Fok/ }).first()).toContainText('checked 2d ago');
  await page.getByRole('tab', { name: 'Usual week' }).click();
  await page.getByRole('button', { name: 'Edit grid' }).click();
  const cell = page.getByRole('button', { name: 'Katie Hu Santa Monica Wednesday PM: off' });
  await cell.click();
  await expect(page.getByRole('button', { name: 'Katie Hu Santa Monica Wednesday PM: available' })).toBeVisible();
  await expect(page.getByText('✓ Saved for everyone')).toBeVisible();
  expect(state.writes.find(w => w.table === 'overrides')?.body)
    .toEqual([expect.objectContaining({ key: 'Katie Hu||Santa Monica|wed|pm', avail: true, updated_by: 'coord@example.edu' })]);

  // Preceptor notes and recent edits are on the same page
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

  // Week overview: one folded line above the grid that follows the row being edited
  const week = page.locator('details.week-fold');
  await expect(week).not.toHaveAttribute('open');
  await expect(week.locator('summary')).toContainText('Week of 3/2:');
  await page.getByLabel('3/10 AM provider').focus();
  await expect(week.locator('summary')).toContainText('Week of 3/9:');
  await week.locator('summary').click();
  await expect(week.getByText("All rotators that week, with this draft's unsaved changes")).toBeVisible();
});

test('Availability week view marks leave, date conflicts and holidays', async ({ page, isMobile }) => {
  const state = defaultState();
  state.notes.push(...[2, 3, 4].map(id => ({ id, name: 'Katie Hu', note: `Note ${id}`, submitted_at: Date.now() - id * 86_400_000 })));
  state.rotDocs.kv = { ewm_faculty_leave: { value: [
    { name: 'Mary Fok', date: '2026-12-22', half: 'pm' },
    { name: 'Katie Hu', date: '2026-12-29', half: 'both' },
  ] } };
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2026-12-21T10:00:00'));
  await openPanel(page, isMobile, 'Availability');

  // Faculty leave is the first thing on the page; long lists show the newest few
  await expect(page.locator('.availability > *').first()).toContainText('Faculty leave');
  const notes = page.getByRole('region', { name: 'Preceptor Notes' });
  await expect(notes.locator('.list-item')).toHaveCount(3);
  await notes.getByRole('button', { name: 'Show all 4 notes' }).click();
  await expect(notes.locator('.list-item')).toHaveCount(4);

  const grid = page.getByRole('table', { name: /Availability, Dec 21/ });
  await expect(grid.getByRole('columnheader', { name: /Thu 12\/24/ })).toContainText('Winter Holiday');
  await expect(grid.getByLabel('Mary Fok Tue 12/22 PM: On leave').first()).toBeVisible();
  await expect(grid.getByLabel('Mary Fok Tue 12/22 AM: available').first()).toBeVisible();
  await expect(page.getByLabel('Out this week')).toContainText('Mary Fok (Tue PM)');
  await expect(page.getByLabel('Out this week')).not.toContainText('Katie Hu');

  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.getByLabel('Out this week')).toContainText('Katie Hu (Tue)');
  await expect(page.getByRole('table', { name: /Availability, Dec 28/ }).getByLabel('Katie Hu Tue 12/29 AM: On leave').first()).toBeVisible();
});

test('Draft Schedule checks the scheduling rules as you assign', async ({ page, isMobile }) => {
  const state = defaultState();
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2099-02-20T10:00:00'));
  await openPanel(page, isMobile, 'Draft Schedule');
  await page.getByLabel('Rotator', { exact: true }).selectOption({ label: 'Ada Example' });
  const checks = page.getByRole('region', { name: 'Rule checks' });

  // An acupuncturist in the morning greys out acupuncturists for the afternoon
  await page.getByLabel('3/4 AM provider').selectOption('Sallie Hong');
  const pm = page.getByLabel('3/4 PM provider');
  await expect(pm.locator('option[value="Sandi Chiu"]')).toBeDisabled();
  await expect(pm.locator('option[value="Sandi Chiu"]')).toContainText('acupuncturist already this day');

  // MS4's first clinical session away from Santa Monica is a warning, not a block
  await page.getByLabel('3/4 AM provider').selectOption('Andrew Shubov');
  await expect(checks).toContainText("an MS4's first clinical session should be at Santa Monica");
  await expect(page.getByRole('button', { name: '✅ Approve' })).toBeEnabled();
});

test('Draft Schedule holds Approve while a saved schedule breaks a hard rule', async ({ page, isMobile }) => {
  const state = defaultState();
  state.rotDocs.approved_schedules['101-2099-03-02'] = {
    key: '101-2099-03-02', rotatorId: 101, rotatorName: 'Ada Example', startDate: '2099-03-02', approved: false, savedAt: '2099-02-19T10:00:00Z',
    ms4Grid: [{ date: '2099-03-04', dayType: 'clinical', am: 'Sallie Hong', pm: 'Sandi Chiu' }],
  };
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2099-02-20T10:00:00'));
  await openPanel(page, isMobile, 'Draft Schedule');
  await page.getByLabel('Rotator', { exact: true }).selectOption({ label: 'Ada Example' });
  await expect(page.getByLabel('3/4 PM provider')).toHaveValue('Sandi Chiu');
  const checks = page.getByRole('region', { name: 'Rule checks' });
  await expect(checks).toContainText('1 to fix before approving');
  await expect(checks).toContainText('3/4: two acupuncturists the same day (Sallie Hong, Sandi Chiu)');
  await expect(page.getByRole('button', { name: '✅ Approve' })).toBeDisabled();

  await page.getByLabel('3/4 PM provider').selectOption('Edward Hui');
  await expect(checks).not.toContainText('to fix before approving');
  await expect(page.getByRole('button', { name: '✅ Approve' })).toBeEnabled();
});

import { expect, test } from '@playwright/test';
import { openPanel } from './helpers';
import { defaultState, mockSupabase } from './mock-supabase';

// Made-up scholars; workshops and case reviews come from the public 2026–2027 cohort.
test('Cherng Scholars → Hours & Attendance: completed of scheduled per scholar, attendance, and a report for leadership', async ({ page, isMobile }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const state = defaultState();
  state.rotDocs.kv = { rotators_consolidated: { value: { at: '2026-11-01T00:00:00Z', count: 2 } } };
  state.rotDocs.rotators = {
    201: { id: 201, name: 'Eve Scholar', type: 'cherng', start: '2026-08-03',
      preassigned: { '2026-08-04': { am: 'Mary Fok', pm: 'Katie Hu' }, '2026-12-08': { am: 'Mary Fok', pm: '' }, '2027-02-02': { am: '', pm: 'Katie Hu' } } },
    202: { id: 202, name: 'Finn Trainee', type: 'cherng', start: '2026-10-01', preassigned: { '2026-11-12': { am: 'Mary Fok', pm: '' } } },
  };
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2026-12-10T10:00:00'));
  await openPanel(page, isMobile, 'Cherng Scholars');
  await page.getByRole('tab', { name: '⏱️ Hours & Attendance' }).click();

  const table = page.getByRole('table', { name: 'Training hours' });
  const row = (name: RegExp) => table.getByRole('row').filter({ has: page.getByRole('rowheader', { name }) });
  const eve = row(/Eve Scholar/);
  // Clinic 3 half-days done of 4; workshops 1–3 done (4 + 3.5 + 3.5) of all six; case review 1 done of four
  await expect(eve).toContainText('12 of 16 h');
  await expect(eve).toContainText('72 h required · 56 h not yet scheduled'); // syllabus: 72 h of clinic
  await expect(eve).toContainText('11 of 22 h');
  await expect(eve).toContainText('2 of 8 h');
  await expect(eve).toContainText('25 of 46 h');
  await expect(eve).toContainText('Jul 1, 2026 – Jun 30, 2027');
  // Finn started in October: September's workshop and case review aren't his
  await expect(row(/Finn Trainee/)).toContainText('7 of 18 h');

  // Mark the September workshop missed: its hours come off and it's saved
  await page.getByRole('button', { name: 'Attendance for Eve Scholar' }).click();
  const att = page.getByRole('group', { name: 'Attendance for Eve Scholar' });
  await expect(att).toContainText('Every past session counts as attended.');
  await expect(att).toContainText('Still to come');
  await att.getByRole('checkbox').nth(2).uncheck(); // Aug 4 AM, Aug 4 PM, Sep 8 workshop 1
  await expect(eve).toContainText('7 of 18 h');
  await expect(eve).toContainText('21 of 42 h');
  await expect(page.getByRole('button', { name: 'Attendance for Eve Scholar' })).toContainText('1 missed');
  await expect.poll(() => state.rotDocs.kv.cherng_missed).toEqual({ value: { 201: { 'ws:2026-w1': true } } });
  await att.getByRole('checkbox').nth(2).check();
  await expect(eve).toContainText('25 of 46 h');
  await expect.poll(() => state.rotDocs.kv.cherng_missed).toEqual({ value: {} });

  // Report for leadership
  await page.getByRole('button', { name: '📋 Copy' }).click();
  await expect(page.getByText('✓ Copied')).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('Cherng Scholar training hours, 2026–2027 (completed as of December 10, 2026');
  expect(text).toContain('Eve Scholar: 25 of 46 h');

  // Moving a clinic day happens in Draft Schedule
  await att.getByRole('button', { name: 'Draft Schedule → Cherng Scholar' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('Draft Schedule');
});

import { expect, test } from '@playwright/test';
import { defaultState, mockSupabase } from './mock-supabase';

test('public scholars page: sessions, syllabus and clinic days as initials, no sign-in', async ({ page }) => {
  const state = defaultState();
  state.rotDocs.public = { scholar_calendar: { updatedAt: '2026-12-01T00:00:00Z', scholars: [
    { initials: 'YT', cohort: '2026–2027', color: 0, days: ['2026-12-08', '2026-12-15'] },
    { initials: 'GL', cohort: '2026–2027', color: 1, days: ['2026-12-15'] },
  ] } };
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2026-12-09T10:00:00'));
  await page.goto('./#/cherngscholars');

  await expect(page.getByRole('heading', { name: 'Cherng Scholar Curriculum & Calendar 2026–2027' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Online course on Bruin Learn ↗' })).toHaveAttribute('href', 'https://bruinlearn.ucla.edu/courses/196496');

  // Calendar: legend with initials; the next day with something on is open (case review + clinic)
  const legend = page.getByLabel('Legend');
  await expect(legend).toContainText('Clinical training:');
  await expect(legend.locator('.sc-chip')).toHaveText(['YT', 'GL']);
  const day = page.getByRole('region', { name: 'Selected day' });
  await expect(day.getByRole('heading', { level: 2 })).toHaveText('Tuesday, December 15, 2026');
  await expect(day).toContainText('Case review 2');
  await expect(day).toContainText('💻 Zoom');
  await expect(day.locator('.sc-clinic .sc-chip')).toHaveText(['YT', 'GL']);

  // Picking a workshop day shows its syllabus
  await page.getByRole('button', { name: /^December 3; Acupuncture workshop 3/ }).click();
  await expect(day.getByRole('heading', { level: 2 })).toHaveText('Thursday, December 3, 2026');
  await expect(day).toContainText('Completed');
  await expect(day).toContainText('In person');
  await day.getByRole('button', { name: '+ Syllabus topics' }).click();
  await expect(day).toContainText('Battlefield acupuncture');
  await expect(page.getByRole('button', { name: 'December 8; clinical training YT' })).toBeVisible();

  // List: workshops and case reviews only, upcoming by default
  await page.getByRole('button', { name: '☰ List' }).click();
  const items = page.locator('.sc-list > li');
  await expect(items).toHaveCount(6); // 12/15, 2/22, 3/30, 4/19, 6/15, 6/26
  await expect(items.first()).toContainText('Case review 2');
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(items).toHaveCount(10);
  await expect(page.locator('.sc-list')).not.toContainText('YT');
});

test('the old #/scholars address opens the Cherng scholars page', async ({ page }) => {
  await mockSupabase(page);
  await page.goto('./#/scholars');
  await expect(page).toHaveURL(/#\/cherngscholars$/);
  await expect(page.getByRole('heading', { name: /Cherng Scholar Curriculum & Calendar/ })).toBeVisible();
});

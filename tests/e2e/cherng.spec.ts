import { expect, test } from '@playwright/test';
import { openPanel } from './helpers';
import { defaultState, mockSupabase } from './mock-supabase';

type Saved = { cohorts: { label: string; workshops: { id: string; date: string; note?: string; cancelled?: boolean }[]; caseReviews: { id: string; date: string; title: string }[] }[] };

test('Cherng Scholars → Sessions: edit, cancel and add sessions; the public page follows', async ({ page, isMobile }) => {
  const state = defaultState();
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2026-12-10T10:00:00'));
  await openPanel(page, isMobile, 'Cherng Scholars');

  await expect(page.getByRole('tab', { name: '🗓️ Sessions' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('These are the dates built into the site.')).toBeVisible();
  const table = page.getByRole('table', { name: 'Sessions 2026–2027' });
  await expect(table.locator('tbody tr')).toHaveCount(10); // 6 workshops + 4 case reviews

  // Case review 2 (next session): add an update note; Workshop 4: cancel it
  await page.getByRole('button', { name: 'Edit case review 2' }).click();
  const dlg = page.getByRole('dialog', { name: 'Edit session' });
  await expect(dlg.getByLabel('Date', { exact: true })).toHaveValue('2026-12-15');
  await dlg.getByLabel(/Update note/).fill('New Zoom link this time — check your invitation');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toBeHidden();
  await page.getByRole('button', { name: 'Edit workshop 4' }).click();
  await expect(dlg.getByLabel('Title')).toHaveValue('symptoms and points; electroacupuncture');
  await expect(dlg.getByLabel(/Syllabus topics/)).not.toHaveValue('');
  await dlg.getByLabel('Mark as cancelled').check();
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toBeHidden();
  await expect(page.getByText('These are the dates built into the site.')).toBeHidden();
  await expect(table.getByRole('row', { name: /Workshop 4/ })).toContainText('Cancelled');

  let saved = state.rotDocs.public.cherng_sessions as Saved;
  const year = saved.cohorts.find(c => c.label === '2026–2027')!;
  expect(year.workshops.find(w => w.date === '2027-02-22')).toEqual(expect.objectContaining({ id: '2026-w4', cancelled: true }));
  expect(year.caseReviews).toHaveLength(4);

  // A date outside the year is refused; a new case review is added
  await page.getByRole('button', { name: '+ Case review' }).click();
  const add = page.getByRole('dialog', { name: 'New case review · 2026–2027' });
  await add.getByLabel('Date', { exact: true }).fill('2027-08-03');
  await add.getByRole('button', { name: 'Save' }).click();
  await expect(add.getByRole('alert')).toContainText('outside 2026–2027');
  await add.getByLabel('Date', { exact: true }).fill('2027-05-11');
  await add.getByRole('button', { name: 'Save' }).click();
  await expect(add).toBeHidden();
  await expect(table.locator('tbody tr')).toHaveCount(11);
  saved = state.rotDocs.public.cherng_sessions as Saved;
  expect(saved.cohorts[0].caseReviews.map(c => c.date)).toContain('2027-05-11');

  // Next year, starting from this year's sessions
  await page.getByRole('button', { name: '+ New year' }).click();
  const ny = page.getByRole('dialog', { name: 'Add 2027–2028' });
  await ny.getByRole('button', { name: 'Add year' }).click();
  await expect(ny).toBeHidden();
  await expect(page.getByRole('table', { name: 'Sessions 2027–2028' }).getByRole('row', { name: /Workshop 1/ })).toContainText('Wed, Sep 8, 2027');
  saved = state.rotDocs.public.cherng_sessions as Saved;
  expect(saved.cohorts.map(c => c.label)).toEqual(['2027–2028', '2026–2027']);
  expect(saved.cohorts[0].workshops.every(w => !w.cancelled)).toBe(true);

  // The public page shows the note and the cancellation, and offers the year menu
  await page.goto('./#/cherngscholars');
  await page.getByRole('button', { name: '☰ List' }).click();
  const nextCard = page.getByRole('region', { name: 'Next session' });
  await expect(nextCard).toContainText('Case review 2');
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(page.getByRole('article', { name: /Case review 2/ })).toContainText('New Zoom link this time');
  await expect(page.getByRole('article', { name: /Acupuncture workshop 4, .*cancelled/ })).toContainText('Cancelled');
  await expect(page.getByLabel('Year')).toHaveValue('2026–2027');
});

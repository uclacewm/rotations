import { expect, test } from '@playwright/test';
import { mockSupabase } from './mock-supabase';

test('preceptor sees the grid, edits a slot, and it is saved for everyone', async ({ page }) => {
  const state = await mockSupabase(page);
  await page.goto('./');
  await expect(page.getByRole('heading', { name: /ROTATION PRECEPTOR/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Santa Monica' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Torrance' }).getByText('Nova Newdoc')).toBeVisible();

  await page.getByLabel('I am:').selectOption('Katie Hu');
  const wedPm = page.getByRole('button', { name: 'Wednesday PM at Santa Monica' });
  await expect(wedPm).toHaveAttribute('aria-pressed', 'false');
  await wedPm.click();
  await expect(page.getByText('✓ Saved for everyone')).toBeVisible();

  const write = state.writes.find(w => w.table === 'overrides');
  expect(write?.body).toEqual([expect.objectContaining({ key: 'Katie Hu||Santa Monica|wed|pm', avail: true, pref: false, updated_by: 'Katie Hu' })]);

  // Still there after a reload (read back from the mocked database)
  await page.reload();
  await page.getByLabel('I am:').selectOption('Katie Hu');
  await expect(page.getByRole('button', { name: 'Wednesday PM at Santa Monica' })).toHaveAttribute('aria-pressed', 'true');
});

test('preceptor can leave a note', async ({ page }) => {
  const state = await mockSupabase(page);
  await page.goto('./');
  await page.getByLabel('I am:').selectOption('Mary Fok');
  await page.getByLabel('Note for the coordinator').fill('Out 12/24 PM');
  await page.getByRole('button', { name: 'Submit Note' }).click();
  await expect(page.getByText('✓ Note submitted!')).toBeVisible();
  expect(state.writes.find(w => w.table === 'notes')?.body).toEqual(expect.objectContaining({ name: 'Mary Fok', note: 'Out 12/24 PM' }));
});

test('page fits a phone screen without sideways scrolling of the page', async ({ page }) => {
  await mockSupabase(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('./');
  await expect(page.getByRole('region', { name: 'Santa Monica' })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  // ...and the Friday column can be scrolled into view rather than being cut off
  const fri = page.getByRole('region', { name: 'Santa Monica' }).getByText('Friday');
  await fri.scrollIntoViewIfNeeded();
  await expect(fri).toBeInViewport();
});

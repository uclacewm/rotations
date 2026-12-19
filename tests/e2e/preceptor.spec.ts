import { expect, test } from '@playwright/test';
import { mockSupabase } from './mock-supabase';

test('preceptor picks their name, edits their own week, and it is saved', async ({ page }) => {
  const state = await mockSupabase(page);
  await page.goto('./');
  await expect(page.getByRole('heading', { name: /ROTATION PRECEPTOR/ })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Nova Newdoc' })).toBeAttached();
  // No one else's availability on the page
  await expect(page.getByRole('region', { name: 'My week' })).toHaveCount(0);

  await page.getByLabel('I am:').selectOption('Katie Hu');
  const week = page.getByRole('region', { name: 'My week' });
  await week.getByRole('button', { name: 'Wednesday PM at Santa Monica: off' }).click();
  await expect(week.getByRole('button', { name: 'Wednesday PM at Santa Monica: available' })).toBeVisible();
  await expect(week.getByText('✓ Saved')).toBeVisible();

  const write = state.writes.find(w => w.table === 'overrides');
  expect(write?.body).toEqual([expect.objectContaining({ key: 'Katie Hu||Santa Monica|wed|pm', avail: true, pref: false, updated_by: 'Katie Hu' })]);

  // After a reload the name is remembered and the edit is read back from the mocked database
  await page.reload();
  await expect(page.getByRole('region', { name: 'My week' }).getByRole('button', { name: 'Wednesday PM at Santa Monica: available' })).toBeVisible();
});

test('preceptor confirms their availability is still correct', async ({ page }) => {
  const state = await mockSupabase(page);
  await page.goto('./');
  await page.getByLabel('I am:').selectOption('Mary Fok');
  const week = page.getByRole('region', { name: 'My week' });
  await expect(week.getByText('Last checked 2d ago')).toBeVisible();
  await week.getByRole('button', { name: '✓ My availability is correct' }).click();
  await expect(page.getByText('✓ Thanks — marked as up to date')).toBeVisible();
  await expect(week.getByText('Last checked just now')).toBeVisible();
  expect(state.writes.find(w => w.table === 'rot_preceptor_confirmations')?.body).toEqual(expect.objectContaining({ name: 'Mary Fok' }));
});

test('preceptor can leave a note', async ({ page }) => {
  const state = await mockSupabase(page);
  await page.goto('./');
  await page.getByLabel('I am:').selectOption('Mary Fok');
  await page.getByRole('textbox', { name: 'Note for the coordinator' }).fill('Out 12/24 PM');
  await page.getByRole('button', { name: 'Send note' }).click();
  await expect(page.getByText('✓ Note sent to the coordinator')).toBeVisible();
  expect(state.writes.find(w => w.table === 'notes')?.body).toEqual(expect.objectContaining({ name: 'Mary Fok', note: 'Out 12/24 PM' }));
});

test('my week fits a phone screen without sideways scrolling', async ({ page }) => {
  await mockSupabase(page);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('./');
  await page.getByLabel('I am:').selectOption('Edward Hui');
  await expect(page.getByRole('group', { name: 'CSC Health' })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  const fri = page.getByRole('button', { name: 'Friday PM at CSC Health: available' });
  await fri.scrollIntoViewIfNeeded();
  await expect(fri).toBeInViewport();
  const box = await fri.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
});

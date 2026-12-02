import { expect, test } from '@playwright/test';
import { mockSupabase } from './mock-supabase';

test('Rules & Guide is a React panel whose steps open other panels', async ({ page, isMobile }) => {
  await mockSupabase(page);
  await page.goto('./#/planner');
  await page.getByLabel('Email').fill('coord@example.edu');
  await page.getByLabel('Password').fill('correct-horse');
  await page.getByRole('button', { name: 'Sign in' }).click();

  if (isMobile) await page.getByLabel('Section', { exact: true }).selectOption({ label: 'Rules & Guide' });
  else await page.getByRole('button', { name: 'Rules & Guide' }).click();

  await expect(page.locator('.topbar-title')).toHaveText('Rules & Guide');
  await expect(page.getByRole('region', { name: 'How to Use This System' })).toBeVisible();
  await expect(page.getByText('Never 2 acupuncturists on the same day')).toBeVisible();
  // Rendered by React, not the legacy frame
  await expect(page.locator('iframe[title="Planner panels"]')).toBeHidden();

  await page.getByRole('button', { name: 'Open Draft Schedule (step 3)' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('Draft Schedule');
});

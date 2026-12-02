import { expect, test } from '@playwright/test';
import { mockSupabase } from './mock-supabase';

test('Weekly Email shows the week calendar and builds the preceptor email', async ({ page, isMobile }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await mockSupabase(page);
  await page.goto('./#/planner');
  await page.getByLabel('Email').fill('coord@example.edu');
  await page.getByLabel('Password').fill('correct-horse');
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (isMobile) await page.getByLabel('Section', { exact: true }).selectOption({ label: 'Weekly Email' });
  else await page.getByRole('button', { name: 'Weekly Email' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('Weekly Email');
  await expect(page.locator('iframe[title="Planner panels"]')).toBeHidden();

  // All mock rotators are in the future, so the first week is shown
  const week = page.getByLabel('Week', { exact: true });
  await expect(week).toHaveValue('2099-03-02');
  await expect(page.getByRole('row', { name: /Ada Example/ })).toContainText('TBD');

  await week.selectOption({ label: 'May 4 – May 8, 2099' });
  const row = page.getByRole('row', { name: /Cy Test/ });
  await expect(row).toContainText('Mary Fok, MD');
  await expect(page.getByLabel('Previous week')).toBeEnabled();

  await page.getByLabel('From name').fill('Pat');
  await expect(page.locator('#wk-subject')).toHaveText("Weekly Rotator's Schedule - 5/4/99 – 5/8/99");
  await expect(page.locator('#wk-to')).toHaveText('Mary Fok <MFok@mednet.ucla.edu>');
  await expect(page.locator('#wk-cc')).not.toContainText('Mary Fok');
  await expect(page.getByLabel('Email preview')).toContainText('• Cy Test, UCLA Fellow');
  await page.getByRole('button', { name: '📋 Copy email' }).click();
  await expect(page.getByText('✓ Copied subject, To, Cc and body')).toBeVisible();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toMatch(/^Subject: Weekly Rotator's Schedule - 5\/4\/99 – 5\/8\/99\nTo: Mary Fok <MFok@mednet\.ucla\.edu>\nCc: /);
  expect(clip).toContain('Best regards,\nPat');
});

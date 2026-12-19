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

  // All mock rotators are in the future, so the first week with rotators after this one is shown
  const week = page.getByLabel('Week', { exact: true });
  await expect(week).toHaveValue('2099-03-02');
  await expect(page.getByRole('button', { name: 'Next week to send' })).toBeDisabled();
  await expect(page.getByRole('table', { name: /Rotator schedule/ }).getByRole('row', { name: /Ada Example/ })).toContainText('TBD');
  const checks = page.getByRole('region', { name: 'Before sending' });
  await expect(checks).toContainText('Ada Example: no approved schedule for 5 days');

  await week.selectOption({ label: 'May 4 – May 8, 2099' });
  const row = page.getByRole('table', { name: /Rotator schedule/ }).getByRole('row', { name: /Cy Test/ });
  await expect(row).toContainText('Mary Fok, MD');
  await expect(page.getByLabel('Previous week')).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Next week to send' })).toBeEnabled();
  // Cy Test comes on their own dates only (Thu 5/7 PM), not the Friday after
  await expect(row.locator('td').nth(4)).not.toContainText('TBD');
  await expect(checks).toContainText('✓ Every day has an approved schedule');

  await page.getByLabel('From name').fill('Pat');
  await expect(page.locator('#wk-subject')).toHaveText("Weekly Rotator's Schedule - 5/4/99 – 5/8/99");
  await expect(page.locator('#wk-to')).toHaveText('Mary Fok <MFok@mednet.ucla.edu>');
  await expect(page.locator('#wk-cc')).not.toContainText('Mary Fok');
  await expect(page.getByLabel('Email preview')).toContainText('• Cy Test, UCLA Fellow');
  // The calendar is in the email itself: no screenshot
  const preview = page.getByLabel('Email preview');
  await expect(preview.locator('table').first()).toContainText('Mary Fok, MD');
  await expect(preview).not.toContainText('screenshot');
  const mailto = page.getByRole('link', { name: '✉️ Open in email app' });
  await expect(mailto).toHaveAttribute('href', /^mailto:MFok%40mednet\.ucla\.edu\?subject=Weekly%20Rotator/);

  await page.getByRole('button', { name: '📋 Copy email body' }).click();
  await expect(page.getByText('✓ Copied the email body')).toBeVisible();
  const clip = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const html = item.types.includes('text/html') ? await (await item.getType('text/html')).text() : '';
    return { html, text: await navigator.clipboard.readText() };
  });
  expect(clip.text).toMatch(/^Hi everyone,/);
  expect(clip.text).toContain('Schedule:');
  expect(clip.text).toContain('Best regards,\nPat');
  if (clip.html) expect(clip.html).toContain('<table'); // rich clipboard isn't in every browser

  // The calendar as a picture, for email apps that change the table
  await page.getByRole('button', { name: /Copy calendar as picture/ }).click();
  await expect(page.getByText('✓ Copied the calendar picture')).toBeVisible();
  const size = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const bmp = await createImageBitmap(await item.getType('image/png'));
    return { w: bmp.width, h: bmp.height };
  });
  expect(size.w).toBeGreaterThan(1000);
  expect(size.h).toBeGreaterThan(100);
});

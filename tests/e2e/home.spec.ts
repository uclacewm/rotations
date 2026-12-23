import { expect, test } from '@playwright/test';
import { openPanel } from './helpers';
import { defaultState, mockSupabase } from './mock-supabase';

// Tue May 12, 2099: Cy Test (fellow) finishes Thu May 14; Ben Sample (resident) finished Apr 17
// and hasn't been sent an evaluation; Ada is an MS4 (MyCourses), so she is never listed.
test('Home: evaluations to send, this week’s rotators and talks', async ({ page, isMobile }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const state = defaultState();
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2099-05-12T10:00:00'));
  await openPanel(page, isMobile, 'Home');

  const evals = page.getByRole('list', { name: 'Evaluations to send' });
  await expect(evals.locator('li')).toHaveCount(2);
  await expect(evals.locator('li').first()).toContainText('Ben Sample');
  await expect(evals.locator('li').first()).toContainText('finished, not sent');
  await expect(evals.locator('li').nth(1)).toContainText('Mary Fok, Katie Hu');
  // Scattered sessions: sent on the day of the last one
  await expect(evals.locator('li').nth(1)).toContainText('send that day');
  await expect(evals.locator('li').first()).not.toContainText('send that day');

  // CSV for the Qualtrics mailer: everyone not yet sent who has an email
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV (2)' }).click()]);
  expect(download.suggestedFilename()).toBe('evaluations-2099-05-11.csv');
  const csv = Buffer.concat(await (await download.createReadStream()).toArray()).toString();
  expect(csv).toContain('Cy,Test,cy@example.org,Fellow,2099-05-14,Mary Fok; Katie Hu');
  expect(csv).toContain('Ben,Sample,ben@example.org,Resident,2099-04-17,');

  // Copy email: the reminder goes on the clipboard and today is recorded as sent
  await page.getByRole('button', { name: 'Copy email for Ben Sample' }).click();
  await expect(evals.locator('li').first()).toContainText('✓ Sent');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Dear Dr. Sample,');
  await expect.poll(() => JSON.stringify(state.rotDocs.kv?.ewm_eval_sent ?? {})).toContain('102');
  await expect(page.getByRole('button', { name: 'Download CSV (1)' })).toBeVisible();

  // Mark sent (after the Qualtrics mailer), then undo
  await page.getByRole('button', { name: 'Mark sent for Cy Test' }).click();
  await expect(page.locator('#home-eval-h')).toContainText('all sent');
  await page.getByRole('button', { name: 'Undo sent for Cy Test' }).click();
  await expect(page.getByRole('button', { name: 'Mark sent for Cy Test' })).toBeVisible();

  // This week's rotators come from approved schedules: Cy with Katie Hu on Thursday
  const cal = page.getByRole('table', { name: /Rotator schedule/ });
  await expect(cal).toContainText('Cy Test');
  await expect(cal).toContainText('Katie Hu');

  // No Academic Day or Cherng sessions this week in the test data
  await expect(page.getByText('No talks or sessions this week.')).toBeVisible();

  // ‹ › look at other weeks; the summary at the top stays on this week
  const happening = page.locator('#home-happening-h + .card-sub');
  await expect(happening).toHaveText('This week · May 11 – May 15');
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(happening).toHaveText('Next week · May 18 – May 22');
  await expect(page.getByText('No talks or sessions that week.')).toBeVisible();
  await page.getByRole('button', { name: 'This week', exact: true }).click();
  await expect(happening).toHaveText('This week · May 11 – May 15');
});

test('Rotators no longer has the Evaluations card', async ({ page, isMobile }) => {
  await mockSupabase(page, defaultState());
  await page.clock.setFixedTime(new Date('2099-05-12T10:00:00'));
  await openPanel(page, isMobile, 'Rotators');
  await expect(page.locator('.rotators > section .card-title')).toHaveText(['Monthly calendar', 'Add a rotator', 'Rotators']);
});

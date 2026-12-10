// Not a test of behavior: saves screenshots for a visual check. Run with SHOTS=1.
import { test } from '@playwright/test';
import { mockSupabase } from './mock-supabase';

const dir = process.env.SHOTS_DIR ?? 'test-results/shots';
test.skip(!process.env.SHOTS, 'screenshots only when SHOTS=1');
test.describe.configure({ mode: 'serial' });

for (const scheme of ['light', 'dark'] as const) {
  test(`screens ${scheme}`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: scheme });
    await mockSupabase(page);
    const tag = `${info.project.name}-${scheme}`;
    await page.goto('./');
    await page.getByLabel('I am:').selectOption('Katie Hu');
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${dir}/preceptor-${tag}.png` });
    await page.goto('./#/planner');
    await page.getByLabel('Email').fill('coord@example.edu');
    await page.getByLabel('Password').fill('correct-horse');
    await page.screenshot({ path: `${dir}/signin-${tag}.png` });
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.locator('.topbar-title').getByText('Checklist').waitFor();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${dir}/planner-${tag}.png` });
    if (info.project.name === 'phone') await page.getByLabel('Section', { exact: true }).selectOption({ label: 'Availability' });
    else await page.getByRole('button', { name: 'Availability', exact: true }).click();
    await page.screenshot({ path: `${dir}/planner-week-${tag}.png` });
    await page.getByRole('tab', { name: 'Usual week' }).click();
    await page.getByRole('button', { name: 'Edit grid' }).click();
    await page.screenshot({ path: `${dir}/planner-grid-${tag}.png` });
  });
}

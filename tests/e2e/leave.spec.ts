import { expect, test, type Page } from '@playwright/test';
import { defaultState, mockSupabase } from './mock-supabase';

async function openPanel(page: Page, isMobile: boolean, label: string) {
  await page.goto('./#/planner');
  await page.getByLabel('Email').fill('coord@example.edu');
  await page.getByLabel('Password').fill('correct-horse');
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (isMobile) await page.getByLabel('Section', { exact: true }).selectOption({ label });
  else await page.getByRole('button', { name: label, exact: true }).click();
  await expect(page.locator('.topbar-title')).toHaveText(label);
  await expect(page.locator('iframe[title="Planner panels"]')).toBeHidden();
}

test('Faculty Leave adds leave by hand, reads a PDF and removes entries', async ({ page, isMobile }) => {
  const state = defaultState();
  state.rotDocs.kv = { ewm_faculty_leave: { value: [{ name: 'Katie Hu', date: '2099-02-03', half: 'pm' }] } };
  await mockSupabase(page, state);
  // Stand-in for PDF.js (loaded from a CDN in the app): returns two agenda lines.
  await page.addInitScript(() => {
    const line = (str: string, y: number) => ({ str, transform: [1, 0, 0, 1, 10, y] });
    (window as unknown as { pdfjsLib: unknown }).pdfjsLib = {
      GlobalWorkerOptions: { workerSrc: '' },
      getDocument: () => ({ promise: Promise.resolve({
        numPages: 1,
        getPage: async () => ({ getTextContent: async () => ({ items: [line('Alan - Out', 700), line('Mon 3/2/2099 to Tue 3/3/2099', 680)] }) }),
      }) }),
    };
  });
  await openPanel(page, isMobile, 'Faculty Leave');

  const list = page.getByRole('list', { name: 'Leave entries' });
  await expect(list).toContainText('Katie Hu');

  await page.getByText('Add leave by hand').click();
  await page.getByLabel('Provider').selectOption('Mary Fok');
  await page.getByLabel('From').fill('2099-01-05');
  await page.getByLabel('Half-day').selectOption('am');
  await page.getByRole('button', { name: 'Add leave' }).click();
  await expect(list.locator('li').first()).toContainText('Mary Fok');
  await expect(list.locator('li').first()).toContainText('AM');

  await page.getByLabel('Upload leave calendar PDF').setInputFiles({ name: 'nov.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await expect(page.getByRole('status').filter({ hasText: 'Read nov.pdf' })).toContainText('2 new leave entries added');
  await expect(list.getByText('Alan Chu')).toHaveCount(2);

  await page.getByRole('button', { name: /Remove Katie Hu/ }).click();
  await expect(list).not.toContainText('Katie Hu');
  const saved = (state.rotDocs.kv.ewm_faculty_leave as { value: { name: string }[] }).value.map(e => e.name);
  expect(saved.sort()).toEqual(['Alan Chu', 'Alan Chu', 'Mary Fok']);
});

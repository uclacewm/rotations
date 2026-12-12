import { expect, type Page } from '@playwright/test';

/** Signs in to the planner and opens a React panel (nav button on desktop, section menu on phones). */
/** label: the sidebar name; title: the page heading, when it is longer (e.g. Academic Day → Academic Day & Case Conferences). */
export async function openPanel(page: Page, isMobile: boolean, label: string, title = label) {
  await page.goto('./#/planner');
  await page.getByLabel('Email').fill('coord@example.edu');
  await page.getByLabel('Password').fill('correct-horse');
  await page.getByRole('button', { name: 'Sign in' }).click();
  if (isMobile) await page.getByLabel('Section', { exact: true }).selectOption({ label });
  else await page.getByRole('button', { name: label, exact: true }).click();
  await expect(page.locator('.topbar-title')).toHaveText(title);
}

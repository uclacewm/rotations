import { expect, test } from '@playwright/test';
import { openPanel } from './helpers';
import { defaultState, mockSupabase } from './mock-supabase';

// Zoom keeps recordings 90 days: each recorded Zoom session gets a Checklist task to upload it to Box,
// ticked there or on the Academic Day / Cherng Scholars pages. Box folder links are coordinator-only data.
test('Zoom recordings → Box: Checklist reminders, Box ticks and folder links', async ({ page, isMobile }) => {
  const state = defaultState();
  state.rotDocs.kv = {
    rotators_consolidated: { value: { at: '2026-11-01T00:00:00Z', count: 0 } },
    box_folders: { value: { talks: 'https://box.example.com/folder/talks' } }, // made-up link; the real ones are coordinator-only data
  };
  state.rotDocs.public = { cherng_sessions: { updatedAt: '2026-12-01T00:00:00Z', cohorts: [{
    label: '2026–2027', start: '2026-07-01', end: '2027-06-30',
    workshops: [{ id: 'w1', date: '2026-09-08', time: '5:00–9:00 PM', format: 'in-person', title: 'Acupuncture workshop 1: basics' }],
    caseReviews: [
      { id: 'c1', date: '2026-11-17', time: '5:30–7:30 PM', format: 'zoom', title: 'Case review discussion' },
      { id: 'c2', date: '2026-12-15', time: '5:30–7:30 PM', format: 'zoom', title: 'Case review discussion' },
    ],
    academic: [
      { id: 't1', date: '2026-12-03', time: '12:10–1:00 PM', format: 'zoom', title: 'Sample talk', speaker: 'Dr. Sample Speaker', talk: 'case' },
      { id: 't2', date: '2027-01-07', time: '12:10–1:00 PM', format: 'zoom', title: '', talk: 'academic' },
    ],
  }] } };
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2026-12-12T10:00:00'));
  // label: the sidebar name; title: the page heading, when longer
  const go = async (label: string, title = label) => {
    if (isMobile) await page.getByLabel('Section', { exact: true }).selectOption({ label });
    else await page.getByRole('navigation', { name: 'Planner sections' }).getByRole('button', { name: label, exact: true }).click();
    await expect(page.locator('.topbar-title')).toHaveText(title);
  };

  // Checklist: overdue upload for the Dec 3 talk, with the day Zoom deletes it; no Box link until one is set
  await openPanel(page, isMobile, 'Checklist');
  const checklist = page.locator('.panel-body.tasks');
  const dec3 = page.getByRole('listitem').filter({ hasText: 'Case Conference Dec 3' });
  await expect(dec3).toContainText('⚠️ Upload Zoom recording to Box (Zoom deletes it Mar 3) · Case Conference Dec 3');
  await expect(dec3).toContainText('Thu Dec 10'); // due a week after
  await expect(checklist).toContainText('Upload Zoom recording to Box (Zoom deletes it Feb 15) · Cherng case review 1 (Nov 17)');
  await expect(dec3.getByRole('link', { name: '📁 Box ↗' })).toHaveAttribute('href', 'https://box.example.com/folder/talks');

  // Academic Day page: the folder link for reference, changeable if the folder moves; tick the Dec 3 recording
  await go('Academic Day', 'Academic Day & Case Conferences');
  await expect(page.getByRole('link', { name: '📁 Recordings on Box ↗' })).toHaveAttribute('href', 'https://box.example.com/folder/talks');
  await page.getByRole('button', { name: 'Change Box folder link: Academic Day & Case Conferences' }).click();
  const field = page.getByLabel('Box folder link: Academic Day & Case Conferences');
  await field.fill('box.example/folder/moved');
  await page.getByRole('button', { name: 'Save', exact: true }).first().click();
  await expect(page.getByRole('alert')).toContainText('starting with https://');
  await field.fill('https://box.example.com/folder/moved');
  await field.press('Enter');
  await expect(page.getByRole('link', { name: '📁 Recordings on Box ↗' })).toHaveAttribute('href', 'https://box.example.com/folder/moved');
  await expect.poll(() => state.rotDocs.kv.box_folders).toEqual({ value: { talks: 'https://box.example.com/folder/moved' } });
  await expect(page.getByLabel('Recording uploaded to Box, row 2')).toHaveCount(0); // Jan 7 hasn't happened
  await page.getByLabel('Recording uploaded to Box, row 1').check();
  await expect.poll(() => state.rotDocs.task_state?.['rec-t1']).toEqual({ done: true });

  // Cherng Scholars → Sessions: no case-review folder stored here, so no link (and no button to add one);
  // a Box tick only on the past Zoom case review
  await go('Cherng Scholars');
  await expect(page.getByRole('link', { name: '📁 Recordings on Box ↗' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Box folder/ })).toHaveCount(0);
  await expect(page.getByLabel('Recording uploaded to Box, case review 2')).toHaveCount(0);
  await page.getByLabel('Recording uploaded to Box, case review 1').check();
  await expect.poll(() => state.rotDocs.task_state?.['rec-c1']).toEqual({ done: true });

  // Back in the Checklist both are done; the Jan 7 talk's task links to its Box folder
  await go('Checklist');
  await expect(page.locator('.u-overdue')).toHaveCount(0);
  await expect(checklist).toContainText('Completed (2)');
  await page.getByText('Later (').click();
  const later = page.getByRole('listitem').filter({ hasText: 'Academic Day Jan 7' });
  await expect(later.getByRole('link', { name: '📁 Box ↗' })).toHaveAttribute('href', 'https://box.example.com/folder/moved');
  await expect(page.getByRole('listitem').filter({ hasText: 'Cherng case review 2 (Dec 15)' }).getByRole('link')).toHaveCount(0); // its folder isn't set
});

import { expect, test } from '@playwright/test';
import { defaultState, mockSupabase } from './mock-supabase';

test('public scholars page: sessions, syllabus and clinic days as initials, no sign-in', async ({ page }) => {
  const state = defaultState();
  state.rotDocs.public = { scholar_calendar: { updatedAt: '2026-12-01T00:00:00Z', scholars: [
    { initials: 'YT', cohort: '2026–2027', color: 0, days: ['2026-12-08', '2026-12-15'] },
    { initials: 'GL', cohort: '2026–2027', color: 1, days: ['2026-12-15'] },
  ] } };
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2026-12-09T10:00:00'));
  await page.goto('./#/cherngscholars');

  await expect(page.getByRole('heading', { name: 'Cherng Scholar Training Calendar' })).toBeVisible();
  await expect(page.getByText('Cherng Scholars Program · 2026–2027')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Online course on Bruin Learn ↗' })).toHaveAttribute('href', 'https://bruinlearn.ucla.edu/courses/196496');

  // Calendar: legend with initials; no day card until a date is tapped (case review + clinic)
  const legend = page.getByLabel('Legend');
  await expect(legend).toContainText('Clinical training:');
  await expect(legend.locator('.sc-chip')).toHaveText(['YT', 'GL']);
  const day = page.getByRole('region', { name: 'Selected day' });
  await expect(day).toHaveCount(0);
  await page.getByRole('button', { name: /^December 15;/ }).click();
  await expect(day.getByRole('heading', { level: 2 })).toHaveText('Tuesday, December 15, 2026');
  await expect(day).toContainText('Case review 2');
  await expect(day).toContainText('💻 Zoom');
  await expect(day.locator('.sc-clinic .sc-chip')).toHaveText(['YT', 'GL']);

  // Picking a workshop day shows its syllabus
  await page.getByRole('button', { name: /^December 3; Acupuncture workshop 3/ }).click();
  await expect(day.getByRole('heading', { level: 2 })).toHaveText('Thursday, December 3, 2026');
  await expect(day).toContainText('Completed');
  await expect(day).toContainText('In person');
  await day.getByRole('button', { name: '+ Syllabus topics' }).click();
  await expect(day).toContainText('Battlefield acupuncture');
  await expect(page.getByRole('button', { name: 'December 8; clinical training YT' })).toBeVisible();

  // List: upcoming by default; the next session (12/15) is on the blue card, not repeated.
  // Academic Day talks (placeholders: 1st and 2nd Thursdays) are listed too, tagged Optional, not numbered.
  await page.getByRole('button', { name: '☰ List' }).click();
  const items = page.locator('.sc-list > li:not(:has(.k-academic))');
  const talks = page.locator('.sc-list > li:has(.sc-event.k-academic)');
  await expect(items).toHaveCount(5); // 2/22, 3/30, 4/19, 6/15, 6/26
  await expect(talks).toHaveCount(13); // Dec 10 – Jun 10
  await expect(page.locator('.sc-list > li').first()).toContainText('Optional'); // Dec 10 comes first, by date
  await expect(items.first()).toContainText('Workshop 4');
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(items).toHaveCount(10);
  await expect(talks).toHaveCount(24);
  await expect(page.locator('.sc-list')).not.toContainText('YT');
});

test('the old #/scholars address opens the Cherng scholars page', async ({ page }) => {
  await mockSupabase(page);
  await page.goto('./#/scholars');
  await expect(page).toHaveURL(/#\/cherngscholars$/);
  await expect(page.getByRole('heading', { name: 'Cherng Scholar Training Calendar' })).toBeVisible();
});

test('branded header with the next session, and a scholar can show only their own clinic days', async ({ page }) => {
  const state = defaultState();
  state.rotDocs.public = { scholar_calendar: { updatedAt: '2026-12-01T00:00:00Z', scholars: [
    { initials: 'YT', cohort: '2026–2027', color: 0, days: ['2026-12-08', '2026-12-15'] },
    { initials: 'GL', cohort: '2026–2027', color: 1, days: ['2026-12-15', '2026-12-16'] },
  ] } };
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2026-12-09T10:00:00'));
  await page.goto('./#/cherngscholars');

  await expect(page.getByRole('img', { name: 'UCLA Health Center for East-West Medicine' })).toBeVisible();
  await expect(page.getByText('Curriculum developed by Xiuling Ma, PhD, OMD, LAc')).toBeVisible();
  const next = page.getByRole('region', { name: 'Next session' });
  await expect(next).toContainText('Case review 2');
  await expect(next).toContainText('5:30–7:30 PM · 💻 Zoom');

  await page.getByRole('button', { name: '▦ Calendar' }).click();
  await expect(page.getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Only GL' }).click();
  await expect(page).toHaveURL(/#\/cherngscholars\?s=GL$/);
  await expect(page.getByText("Showing GL's clinical training days.")).toBeVisible();
  await page.getByRole('button', { name: /^December 15;/ }).click();
  const day = page.getByRole('region', { name: 'Selected day' });
  await expect(day.locator('.sc-clinic .sc-chip')).toHaveText(['GL']);
  await expect(day).toContainText('Case review 2'); // sessions for everyone stay
  await expect(page.getByRole('button', { name: /^December 8$/ })).toBeVisible(); // YT's day no longer marked

  // The choice is remembered on this device, and the link opens already filtered
  await page.goto('./#/cherngscholars');
  await expect(page.getByRole('button', { name: 'Only GL' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Show all scholars' }).click();
  await expect(page.getByRole('button', { name: 'December 8; clinical training YT' })).toBeVisible();
  await page.goto('./#/cherngscholars?s=yt');
  await expect(page.getByRole('button', { name: 'Only YT' })).toHaveAttribute('aria-pressed', 'true');
});

test('first-time visitor: initials explained, calendar starts this month, details by the date, tidy list', async ({ page }) => {
  const state = defaultState();
  state.rotDocs.public = { scholar_calendar: { updatedAt: '2026-12-01T00:00:00Z', scholars: [
    { initials: 'YT', cohort: '2026–2027', color: 0, days: ['2026-09-08', '2026-12-15', '2027-01-14'] },
  ] } };
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2026-12-09T10:00:00'));
  await page.goto('./#/cherngscholars');

  // Where to go, how to join, and whom to ask
  await expect(page.getByText('Locations and Zoom links are in your calendar invitations.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'cewm@mednet.ucla.edu' }).first()).toHaveAttribute('href', 'mailto:cewm@mednet.ucla.edu');

  // Calendar: initials explained; months already over wait behind a button
  await page.getByRole('button', { name: '▦ Calendar' }).click();
  await expect(page.getByText('Tap your initials to see only your clinical training days. Tap a date for details.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Selected day' })).toHaveCount(0);
  const months = page.locator('.sc-month h3');
  await expect(months.first()).toHaveText('December 2026');
  await expect(page.getByRole('region', { name: 'September 2026' })).toHaveCount(0);
  await page.getByRole('button', { name: '+ Show earlier months (5)' }).click();
  await expect(months.first()).toHaveText('July 2026');
  await expect(page.getByRole('button', { name: /^September 8;.*clinical training YT$/ })).toBeVisible();
  await page.getByRole('button', { name: '− Hide earlier months' }).click();
  await expect(months.first()).toHaveText('December 2026');

  // A tapped date's details sit right after its month
  await page.getByRole('button', { name: 'January 14; Academic Day (optional); clinical training YT' }).click(); // also an Academic Day placeholder (2nd Thursday)
  const day = page.getByRole('region', { name: 'Selected day' });
  await expect(day.getByRole('heading', { level: 2 })).toHaveText('Thursday, January 14, 2027');
  await expect(day).toBeInViewport();
  await expect(page.locator('.sc-months > section')).toContainText(['December 2026', 'January 2027', 'Thursday, January 14, 2027']);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(day).toHaveCount(0);
  await page.getByRole('button', { name: 'January 14; Academic Day (optional); clinical training YT' }).click();
  await page.getByRole('button', { name: 'January 14; Academic Day (optional); clinical training YT' }).click(); // the same date again closes it
  await expect(day).toHaveCount(0);

  // List: the next-session card sits under the tabs; status tags only where the tab doesn't already say it
  await page.getByRole('button', { name: '☰ List' }).click();
  await expect(page.getByRole('region', { name: 'Next session' })).toBeVisible();
  await expect(page.locator('.sc-list')).not.toContainText('Upcoming');
  await page.getByRole('button', { name: 'Past', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Next session' })).toHaveCount(0);
  await expect(page.locator('.sc-list')).not.toContainText('Completed');
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(page.locator('.sc-list')).toContainText('Completed');
  await expect(page.locator('.sc-list')).toContainText('Upcoming');
  await expect(page.locator('.sc-list')).toContainText('Case review 2'); // All still lists the next session
  await expect(page.locator('footer')).toHaveCount(0);
  await page.getByRole('button', { name: 'Calendar view' }).click();
  await expect(page.getByRole('button', { name: '▦ Calendar' })).toHaveAttribute('aria-pressed', 'true');
});

test('embedded in Bruin Learn (?embed=1): no logo or Bruin Learn button; title, description and credit stay; picking initials keeps the embed', async ({ page }) => {
  const state = defaultState();
  state.rotDocs.public = { scholar_calendar: { updatedAt: '2026-12-01T00:00:00Z', scholars: [
    { initials: 'YT', cohort: '2026–2027', color: 0, days: ['2026-12-08'] },
    { initials: 'GL', cohort: '2026–2027', color: 1, days: ['2026-12-15'] },
  ] } };
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2026-12-09T10:00:00'));
  await page.goto('./#/cherngscholars?embed=1');

  await expect(page.getByText('Cherng Scholars Program · 2026–2027')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Cherng Scholar Training Calendar' })).toBeVisible();
  await expect(page.getByText("each scholar's clinical training days.")).toBeVisible();
  await expect(page.getByRole('link', { name: 'Learn more about Dr. Ma' })).toBeVisible();
  await expect(page.getByRole('img', { name: /Center for East-West Medicine/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Online course on Bruin Learn ↗' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '🔐 Coordinator' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'cewm@mednet.ucla.edu' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Next session' })).toBeVisible();

  await page.getByRole('button', { name: 'Calendar', exact: false }).filter({ hasText: '▦' }).click();
  await page.getByLabel('Legend').getByRole('button', { name: /YT/ }).first().click();
  await expect(page).toHaveURL(/embed=1/);
  await expect(page).toHaveURL(/s=YT/);
  await expect(page.getByRole('img', { name: /Center for East-West Medicine/ })).toHaveCount(0);
});

test('Coordinator link (bottom right) goes back to the planner sign-in', async ({ page }) => {
  await mockSupabase(page, defaultState());
  await page.clock.setFixedTime(new Date('2026-12-09T10:00:00'));
  await page.goto('./#/cherngscholars');
  await page.getByRole('link', { name: '🔐 Coordinator' }).click();
  await expect(page).toHaveURL(/#\/planner$/);
});

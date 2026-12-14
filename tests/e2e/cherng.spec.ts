import { expect, test } from '@playwright/test';
import { openPanel } from './helpers';
import { defaultState, mockSupabase } from './mock-supabase';

type Saved = { cohorts: { label: string; workshops: { id: string; date: string; note?: string; cancelled?: boolean }[]; caseReviews: { id: string; date: string; title: string }[] }[] };

test('Cherng Scholars → Sessions: edit, cancel and add sessions; the public page follows', async ({ page, isMobile }) => {
  const state = defaultState();
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2026-12-10T10:00:00'));
  await openPanel(page, isMobile, 'Cherng Scholars');

  await expect(page.getByRole('tab', { name: '🗓️ Sessions' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('These are the dates built into the site.')).toBeVisible();
  const table = page.getByRole('table', { name: 'Sessions 2026–2027' });
  await expect(table.locator('tbody tr')).toHaveCount(10); // 6 workshops + 4 case reviews

  // Case review 2 (next session): add an update note; Workshop 4: cancel it
  await page.getByRole('button', { name: 'Edit case review 2' }).click();
  const dlg = page.getByRole('dialog', { name: 'Edit session' });
  await expect(dlg.getByLabel('Date', { exact: true })).toHaveValue('2026-12-15');
  await dlg.getByLabel(/Update note/).fill('New Zoom link this time — check your invitation');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toBeHidden();
  await page.getByRole('button', { name: 'Edit workshop 4' }).click();
  await expect(dlg.getByLabel('Title')).toHaveValue('symptoms and points; electroacupuncture');
  await expect(dlg.getByLabel(/Syllabus topics/)).not.toHaveValue('');
  await dlg.getByLabel('Mark as cancelled').check();
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toBeHidden();
  await expect(page.getByText('These are the dates built into the site.')).toBeHidden();
  await expect(table.getByRole('row', { name: /Workshop 4/ })).toContainText('Cancelled');

  let saved = state.rotDocs.public.cherng_sessions as Saved;
  const year = saved.cohorts.find(c => c.label === '2026–2027')!;
  expect(year.workshops.find(w => w.date === '2027-02-22')).toEqual(expect.objectContaining({ id: '2026-w4', cancelled: true }));
  expect(year.caseReviews).toHaveLength(4);

  // A date past next year is refused; a new case review is added
  await page.getByRole('button', { name: '+ Case review' }).click();
  const add = page.getByRole('dialog', { name: 'New case review · 2026–2027' });
  await add.getByLabel('Date', { exact: true }).fill('2028-08-03');
  await add.getByRole('button', { name: 'Save' }).click();
  await expect(add.getByRole('alert')).toContainText('Pick a date from');
  await expect(add.getByRole('alert')).toContainText('to 2028-06-30');
  await add.getByLabel('Date', { exact: true }).fill('2027-05-11');
  await add.getByRole('button', { name: 'Save' }).click();
  await expect(add).toBeHidden();
  await expect(table.locator('tbody tr')).toHaveCount(11);
  saved = state.rotDocs.public.cherng_sessions as Saved;
  expect(saved.cohorts[0].caseReviews.map(c => c.date)).toContain('2027-05-11');

  // Next year is always in the menu; it starts empty, nothing saved, and can start from this year's sessions
  await expect(page.getByRole('button', { name: '+ New year' })).toHaveCount(0);
  const yearSel = page.getByLabel('Program year');
  await expect(yearSel.locator('option').first()).toHaveText('2027–2028 · not started');
  await yearSel.selectOption('2027–2028');
  await expect(page.getByText('No sessions in 2027–2028 yet')).toBeVisible();
  expect((state.rotDocs.public.cherng_sessions as Saved).cohorts.map(c => c.label)).toEqual(['2026–2027']);
  await page.getByRole('button', { name: "Start from 2026–2027's sessions" }).click();
  await expect(page.getByRole('table', { name: 'Sessions 2027–2028' }).getByRole('row', { name: /Workshop 1/ })).toContainText('Wed, Sep 8, 2027');
  await expect(yearSel.locator('option').first()).toHaveText('2027–2028');
  saved = state.rotDocs.public.cherng_sessions as Saved;
  expect(saved.cohorts.map(c => c.label)).toEqual(['2027–2028', '2026–2027']);
  expect(saved.cohorts[0].workshops.every(w => !w.cancelled)).toBe(true);

  // From 2026–2027, a session dated in 2027–2028 is saved there
  await yearSel.selectOption('2026–2027');
  await page.getByRole('button', { name: '+ Case review' }).click();
  await add.getByLabel('Date', { exact: true }).fill('2027-08-10');
  await add.getByRole('button', { name: 'Save' }).click();
  await expect(add).toBeHidden();
  await expect(page.getByRole('status')).toHaveText('Saved in 2027–2028 (its date is in that year).');
  await expect(table.locator('tbody tr')).toHaveCount(11);
  saved = state.rotDocs.public.cherng_sessions as Saved;
  expect(saved.cohorts[0].caseReviews.map(c => c.date)).toContain('2027-08-10');

  // The public page shows the note and the cancellation, and offers the year menu
  await page.goto('./#/cherngscholars');
  await page.getByRole('button', { name: '☰ List' }).click();
  const nextCard = page.getByRole('region', { name: 'Next session' });
  await expect(nextCard).toContainText('Case review 2');
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(page.getByRole('article', { name: /Case review 2/ })).toContainText('New Zoom link this time');
  await expect(page.getByRole('article', { name: /Acupuncture workshop 4, .*cancelled/ })).toContainText('Cancelled');
  await expect(page.getByLabel('Year')).toHaveValue('2026–2027');
});

test('Academic Day & Case Conferences (own page under Programs): edit the placeholder dates, tick attendance in Cherng Scholars, shown on the public calendar', async ({ page, isMobile }) => {
  const state = defaultState();
  state.rotDocs.kv = { rotators_consolidated: { value: { at: '2026-11-01T00:00:00Z', count: 1 } } };
  state.rotDocs.rotators = { 301: { id: 301, name: 'Gia Example', type: 'cherng', start: '2026-10-01', preassigned: {} } };
  await mockSupabase(page, state);
  await page.clock.setFixedTime(new Date('2026-12-10T10:00:00'));
  // label: the sidebar name; title: the page heading, when longer
  const go = async (label: string, title = label) => {
    if (isMobile) await page.getByLabel('Section', { exact: true }).selectOption({ label });
    else await page.getByRole('navigation', { name: 'Planner sections' }).getByRole('button', { name: label, exact: true }).click();
    await expect(page.locator('.topbar-title')).toHaveText(title);
  };
  await openPanel(page, isMobile, 'Cherng Scholars');
  // Not in Cherng Scholars → Sessions any more; a link there opens its own page
  await expect(page.getByRole('table', { name: /Academic Day talks/ })).toHaveCount(0);
  await page.locator('.cherng-links').getByRole('button', { name: 'Academic Day & Case Conferences' }).click();
  await expect(page.locator('.topbar-title')).toHaveText('Academic Day & Case Conferences');
  await expect(page.getByLabel('Program year')).toHaveValue('2026–2027');

  // Placeholders (1st and 2nd Thursdays) until a schedule is saved
  await expect(page.getByText('Placeholder dates: the 1st and 2nd Thursdays.')).toBeVisible();
  const talks = page.getByRole('table', { name: 'Academic Day talks 2026–2027' });
  await expect(talks.locator('tbody tr')).toHaveCount(24);
  const adCard = page.getByRole('region', { name: 'Talk schedule' });
  const save = adCard.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: 'Remove row 12' }).click();  // Dec 10: no talk (future, no attendance: no question asked)
  await page.getByLabel('Date, row 13').fill('2027-01-21');            // Jan 14 (now row 13) moves a week
  await page.getByLabel('Type, row 13').selectOption('Case Conference');
  await page.getByLabel('Speaker, row 13').fill('Dr. Example Presenter');   // speaker, no title yet
  await page.getByLabel('Talk title, row 12').fill('Integrative care for low back pain');
  await page.getByLabel('Speaker, row 12').fill('Dr. Sample Speaker');
  await page.getByRole('button', { name: '+ Add date' }).click();
  await expect(page.getByLabel('Date, row 24')).toBeFocused();        // new row at the bottom gets focus
  await page.getByLabel('Date, row 24').fill('2028-08-05');            // past next year
  await save.click();
  await expect(page.getByRole('alert')).toContainText('Pick dates from');
  await page.getByLabel('Date, row 24').fill('2027-05-27');
  await save.click();
  await expect(page.getByText('Placeholder dates: the 1st and 2nd Thursdays.')).toBeHidden();
  await expect(save).toBeDisabled();
  type Talk = { id: string; date: string; title: string; speaker?: string; talk?: string };
  const saved = () => (state.rotDocs.public?.cherng_sessions as { cohorts: { label: string; academic?: Talk[] }[] } | undefined)?.cohorts.find(c => c.label === '2026–2027')?.academic;
  await expect.poll(() => saved()?.length).toBe(24);
  expect(saved()!.find(t => t.id === '2026-a12' || t.date === '2026-12-10')).toBeUndefined();
  expect(saved()!.find(t => t.id === '2026-a14')).toEqual(expect.objectContaining({ date: '2027-01-21', talk: 'case' }));
  expect(saved()!.find(t => t.id === '2026-a13')).toEqual(expect.objectContaining({ date: '2027-01-07', title: 'Integrative care for low back pain', speaker: 'Dr. Sample Speaker', talk: 'academic' }));
  expect(saved()!.find(t => t.id === '2026-a1')).not.toHaveProperty('speaker');

  // Next year is in the menu (placeholders, nothing saved); a talk dated in it moves there on Save
  const yearSel = page.getByLabel('Program year');
  await expect(yearSel.locator('option').first()).toHaveText('2027–2028 · not started');
  await page.getByRole('button', { name: '+ Add date' }).click();
  await page.getByLabel('Date, row 25').fill('2027-07-08');
  await page.getByLabel('Speaker, row 25').fill('Dr. Example Presenter');
  await save.click();
  await expect(adCard.getByRole('status')).toHaveText('1 talk moved to 2027–2028 (dated in that year).');
  await expect(talks.locator('tbody tr')).toHaveCount(24);
  await expect(yearSel.locator('option').first()).toHaveText('2027–2028');
  const next = () => (state.rotDocs.public?.cherng_sessions as { cohorts: { label: string; academic?: Talk[] }[] }).cohorts.find(c => c.label === '2027–2028')?.academic;
  expect(next()).toEqual([expect.objectContaining({ date: '2027-07-08', speaker: 'Dr. Example Presenter' })]);
  await yearSel.selectOption('2027–2028');
  await expect(page.getByRole('table', { name: 'Academic Day talks 2027–2028' }).locator('tbody tr')).toHaveCount(1);
  await yearSel.selectOption('2026–2027');

  // Cherng Scholars → Hours & Attendance: 0 attended until ticked
  await go('Cherng Scholars');
  await page.getByRole('tab', { name: '⏱️ Hours & Attendance' }).click();
  const row = page.getByRole('table', { name: 'Training hours' }).getByRole('row').filter({ has: page.getByRole('rowheader', { name: /Gia Example/ }) });
  await expect(row).toContainText('0 attended');
  await expect(row).toContainText('6 more to reach 6');
  await page.getByRole('button', { name: 'Attendance for Gia Example' }).click();
  const ad = page.getByRole('list', { name: 'Academic Day & Case Conferences attendance' });
  await expect(ad.getByRole('checkbox')).toHaveCount(5); // Oct 1, 8, Nov 5, 12, Dec 3
  await ad.getByRole('checkbox').first().check();
  await expect(row).toContainText('1 attended');
  await expect.poll(() => state.rotDocs.kv.cherng_missed).toEqual({ value: { 301: { 'ad:2026-a7': true } } });

  // Removing a past talk that someone attended asks first; saying no keeps it
  await go('Academic Day', 'Academic Day & Case Conferences');
  let asked = '';
  page.once('dialog', d => { asked = d.message(); void d.dismiss(); });
  await page.getByRole('button', { name: 'Remove row 7' }).click(); // Oct 1, attended
  expect(asked).toContain('Scholars are marked as attending it');
  await expect(page.getByRole('table', { name: 'Academic Day talks 2026–2027' }).locator('tbody tr')).toHaveCount(24);

  // Public page: only saved talks with a speaker (Jan 7, Jan 21); not Dec 3 (no speaker yet) or the removed Dec 10
  await page.goto('./#/cherngscholars');
  await page.getByRole('button', { name: '▦ Calendar' }).click();
  await expect(page.getByLabel('Legend')).toContainText('Academic Day (optional)');
  await expect(page.getByRole('button', { name: /^December 3\b/ })).not.toHaveAccessibleName(/Academic Day/);
  await page.getByRole('button', { name: /^January 21;.*Academic Day \(optional\)/ }).click();
  await expect(page.getByRole('region', { name: 'Selected day' })).toContainText('Case ConferenceOptionalTopic to be announced · Dr. Example Presenter · 12:10–1:00 PM · 💻 Zoom');
  await expect(page.getByRole('button', { name: /^December 10\b/ })).not.toHaveAccessibleName(/Academic Day/);
  await expect(page.getByRole('button', { name: /^January 21;.*Academic Day/ })).toBeVisible();
  await page.getByRole('button', { name: /^January 7;.*Academic Day/ }).click();
  await expect(page.getByRole('region', { name: 'Selected day' })).toContainText('Integrative care for low back pain · Dr. Sample Speaker · 12:10–1:00 PM');
  await page.getByRole('button', { name: '☰ List' }).click();
  await expect(page.getByText('Academic Day & Case Conferences: Zoom talks, usually the 1st and 2nd Thursdays')).toBeVisible();
  const talk = page.getByRole('article', { name: /^Academic Day \(optional\), Thursday, January 7/ });
  await expect(talk.locator('.sc-event-meta')).toContainText('Academic DayOptional');
  await expect(talk).toContainText('Integrative care for low back pain');
  await expect(talk.locator('.sc-talk-sub')).toHaveText('Dr. Sample Speaker');
  await expect(talk).not.toContainText(/Talk \d|Academic Day \d|Case Conferences/);
  await expect(page.getByRole('article', { name: /^Case Conference \(optional\), Thursday, January 21/ })).toContainText('Topic to be announced');
  await expect(page.getByRole('article', { name: /\(optional\), Thursday, December 10/ })).toHaveCount(0);
  // In date order among the required sessions
  const order = await page.locator('.sc-list > li article').evaluateAll(a => a.map(x => x.getAttribute('aria-label') ?? ''));
  expect(order.findIndex(l => l.includes('January 7'))).toBeLessThan(order.findIndex(l => l.includes('January 21')));
});

import { describe, expect, it } from 'vitest';
import type { Cohort } from '../../src/data/scholars';
import { recordingTasks, validBoxLink, zoomDeletes, zoomRecordings } from '../../src/lib/recordings';

const Y: Cohort = {
  label: '2026–2027', start: '2026-07-01', end: '2027-06-30',
  workshops: [{ id: 'w1', date: '2026-09-08', time: '5:00–9:00 PM', format: 'in-person', title: 'Workshop' }],
  caseReviews: [
    { id: 'c1', date: '2026-09-22', time: '5:30–7:30 PM', format: 'zoom', title: 'Case review discussion' },
    { id: 'c2', date: '2026-12-15', time: '5:30–7:30 PM', format: 'zoom', title: 'Case review discussion' },
    { id: 'c3', date: '2027-03-30', time: '5:30–7:30 PM', format: 'in-person', title: 'Case review discussion' },
  ],
  academic: [
    { id: 't1', date: '2026-07-02', time: '12:10–1:00 PM', format: 'zoom', title: 'Old talk', talk: 'academic' },
    { id: 't2', date: '2026-12-03', time: '12:10–1:00 PM', format: 'zoom', title: '', talk: 'case' },
    { id: 't3', date: '2027-01-07', time: '12:10–1:00 PM', format: 'zoom', title: 'Next talk' },
    { id: 't4', date: '2026-12-10', time: '12:10–1:00 PM', format: 'zoom', title: '', cancelled: true },
  ],
};

describe('Zoom recordings → Box', () => {
  it('lists saved talks and Zoom case reviews; not workshops, in-person or cancelled sessions', () => {
    expect(zoomRecordings([Y]).map(r => [r.id, r.folder, r.name])).toEqual([
      ['t1', 'talks', 'Academic Day Jul 2'],
      ['c1', 'caseReviews', 'Cherng case review 1 (Sep 22)'],
      ['t2', 'talks', 'Case Conference Dec 3'],
      ['c2', 'caseReviews', 'Cherng case review 2 (Dec 15)'],
      ['t3', 'talks', 'Academic Day Jan 7'],
    ]);
  });

  it('placeholder dates (no saved schedule) have no recordings', () => {
    expect(zoomRecordings([{ ...Y, academic: undefined }]).every(r => r.folder === 'caseReviews')).toBe(true);
  });

  it('a task due a week after each session, naming the day Zoom deletes it; none once Zoom has deleted it', () => {
    expect(zoomDeletes('2026-12-03')).toBe('2027-03-03');
    const tasks = recordingTasks([Y], '2026-12-12');
    expect(tasks.map(t => [t.id, t.due, t.rotName, t.folder, t.category])).toEqual([
      ['rec-c1', '2026-09-29', 'Cherng case review 1 (Sep 22)', 'caseReviews', 'recording'], // Zoom deletes Dec 21: still there
      ['rec-t2', '2026-12-10', 'Case Conference Dec 3', 'talks', 'recording'],
      ['rec-c2', '2026-12-22', 'Cherng case review 2 (Dec 15)', 'caseReviews', 'recording'],
      ['rec-t3', '2027-01-14', 'Academic Day Jan 7', 'talks', 'recording'],
    ]); // Jul 2 talk: Zoom deleted it Sep 30, so no task
    expect(tasks[0].label).toBe('Upload Zoom recording to Box (Zoom deletes it Dec 21)');
  });

  it('Box folder links must be https', () => {
    expect(validBoxLink('https://example.app.box.com/folder/1')).toBe(true);
    expect(validBoxLink('example.app.box.com/folder/1')).toBe(false);
    expect(validBoxLink('http://x')).toBe(false);
  });
});

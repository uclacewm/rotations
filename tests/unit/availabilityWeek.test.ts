import { describe, expect, it } from 'vitest';
import type { DateConflict, SiteBlock } from '../../src/data/scheduling';
import { buildProviderIndex } from '../../src/lib/availability';
import { outThisWeek, weekCell, weekDays, type WeekContext } from '../../src/lib/availabilityWeek';
import type { Schedule } from '../../src/lib/providers';

// Made-up providers and a week with no UCLA holiday (Mon 2099-03-02).
const slot = (name: string, loc: string, am: boolean, pm: boolean, prefPm = false) =>
  ({ name, cred: 'MD', tier: 'md', loc, avail: { am, pm }, pref: { am: false, pm: prefPm } });
const schedule = {
  mon: [slot('Pat Doc', 'Santa Monica', true, true, true)],
  tue: [slot('Pat Doc', 'Santa Monica', true, false), slot('Lee Acu', 'Torrance', false, true)],
  wed: [], thu: [], fri: [slot('Lee Acu', 'Torrance', true, true)],
} as unknown as Schedule;
const conflicts: DateConflict[] = [{ name: 'Lee Acu', from: '2099-03-06', to: '2099-03-06', half: 'am', icon: '🏥', label: 'Inpatient', note: '' }];
const blocks: SiteBlock[] = [{ date: '2099-03-03', half: 'am', loc: 'Santa Monica', label: 'SM closed AM' }];
const ctx: WeekContext = {
  index: buildProviderIndex(schedule), overrides: {}, conflicts, blocks,
  leave: [{ name: 'Pat Doc', date: '2099-03-02', half: 'pm' }, { name: 'Lee Acu', date: '2099-03-03', half: 'both' }],
};

describe('weekDays', () => {
  it('lists Monday to Friday with closures and holidays', () => {
    const days = weekDays('2099-03-02', blocks);
    expect(days.map(d => d.date)).toEqual(['2099-03-02', '2099-03-03', '2099-03-04', '2099-03-05', '2099-03-06']);
    expect(days[1].closures).toEqual(blocks);
    expect(weekDays('2026-12-21').find(d => d.date === '2026-12-24')?.holiday).toBeTruthy();
  });
});

describe('weekCell', () => {
  it('shows usual, preferred and off slots', () => {
    expect(weekCell(ctx, 'Pat Doc', 'Santa Monica', '2099-03-02', 'mon', 'am')).toEqual({ state: 'on' });
    expect(weekCell(ctx, 'Pat Doc', 'Santa Monica', '2099-03-09', 'mon', 'pm')).toEqual({ state: 'pref' });
    expect(weekCell(ctx, 'Pat Doc', 'Santa Monica', '2099-03-03', 'tue', 'pm')).toEqual({ state: 'off' });
  });
  it('marks leave, date conflicts and closures on usual slots only', () => {
    expect(weekCell(ctx, 'Pat Doc', 'Santa Monica', '2099-03-02', 'mon', 'pm').state).toBe('leave');
    expect(weekCell(ctx, 'Lee Acu', 'Torrance', '2099-03-03', 'tue', 'am').state).toBe('off');
    expect(weekCell(ctx, 'Lee Acu', 'Torrance', '2099-03-03', 'tue', 'pm').state).toBe('leave');
    expect(weekCell(ctx, 'Lee Acu', 'Torrance', '2099-03-06', 'fri', 'am')).toEqual({ state: 'conflict', label: '🏥 Inpatient' });
    expect(weekCell(ctx, 'Lee Acu', 'Torrance', '2099-03-06', 'fri', 'pm').state).toBe('on');
    expect(weekCell(ctx, 'Pat Doc', 'Santa Monica', '2099-03-03', 'tue', 'am')).toEqual({ state: 'closed', label: 'SM closed AM' });
  });
  it('follows preceptor edits', () => {
    const edited = { ...ctx, overrides: { 'Pat Doc||Santa Monica|mon|am': { key: 'x', avail: false, pref: false, updated_by: null, updated_at: 1 } } };
    expect(weekCell(edited, 'Pat Doc', 'Santa Monica', '2099-03-02', 'mon', 'am').state).toBe('off');
  });
  it('shows a holiday for everyone', () => {
    expect(weekCell(ctx, 'Pat Doc', 'Santa Monica', '2026-12-24', 'thu', 'am').state).toBe('holiday');
  });
});

describe('outThisWeek', () => {
  it('summarises leave and date conflicts by provider', () => {
    expect(outThisWeek(ctx, '2099-03-02')).toEqual([
      { name: 'Lee Acu', what: 'Tue, Fri AM (Inpatient)' },
      { name: 'Pat Doc', what: 'Mon PM' },
    ]);
  });
});

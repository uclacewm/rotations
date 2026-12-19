// Faculty leave: dates providers are out, used to filter Draft Schedule dropdowns.
// Pure functions; ported from public/legacy/js/planner-app.js (FACULTY_LEAVE, parseLeaveCells).
// Stored in rot_docs kv/ewm_faculty_leave as { value: LeaveEntry[] } (coordinators only).
import type { Half } from './providers';
import type { ISODate } from './rotators';

export type LeaveHalf = Half | 'both';
export interface LeaveEntry { name: string; date: ISODate; half: LeaveHalf }

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** Every calendar day from start to end (inclusive), local dates. */
export function daysBetween(start: ISODate, end: ISODate): ISODate[] {
  if (!start || !end || end < start) return [];
  const out: ISODate[] = [];
  const d = new Date(start + 'T00:00:00');
  const last = new Date(end + 'T00:00:00');
  while (d <= last && out.length < 400) {
    out.push(iso(d.getFullYear(), d.getMonth() + 1, d.getDate()));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

const same = (a: LeaveEntry, b: LeaveEntry) => a.name === b.name && a.date === b.date && a.half === b.half;

/** Adds entries that aren't already there. Returns the new list and how many were added. */
export function addLeave(list: LeaveEntry[], add: LeaveEntry[]): { list: LeaveEntry[]; added: number } {
  const out = [...list];
  let added = 0;
  for (const e of add) if (!out.some(x => same(x, e))) { out.push(e); added++; }
  return { list: out, added };
}

export function removeLeave(list: LeaveEntry[], e: LeaveEntry): LeaveEntry[] {
  return list.filter(x => !same(x, e));
}

/** Manual entry: one entry per day in the range. */
export function leaveRange(name: string, from: ISODate, to: ISODate | '', half: LeaveHalf): LeaveEntry[] {
  return daysBetween(from, to || from).map(date => ({ name, date, half }));
}

export function isOnLeave(list: LeaveEntry[], name: string, date: ISODate, half: Half): boolean {
  return list.some(e => e.name === name && e.date === date && (e.half === 'both' || e.half === half));
}

/** Sorted by date, then name. */
export function sortLeave(list: LeaveEntry[]): LeaveEntry[] {
  return [...list].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

/** Upcoming (today or later) and past entries. */
export function splitLeave(list: LeaveEntry[], today: ISODate): { upcoming: LeaveEntry[]; past: LeaveEntry[] } {
  const s = sortLeave(list);
  return { upcoming: s.filter(e => e.date >= today), past: s.filter(e => e.date < today).reverse() };
}

// ---------- PDF agenda parsing ----------
// First name (or alias) on the faculty calendar → provider name in the template.
export const LEAVE_NAME_MAP: Record<string, string> = {
  alan: 'Alan Chu', emily: 'Emily Chang', ricky: 'Ricky Chang',
  ed: 'Edward Hui', edward: 'Edward Hui', katie: 'Katie Hu',
  mary: 'Mary Fok', sara: 'Sara Ptasnik', pranav: 'Pranav Sharma',
  payam: 'Payam Bokhoor', andrew: 'Andrew Shubov', ping: 'Ping Wang',
  sallie: 'Sallie Hong', sandi: 'Sandi Chiu', shawn: 'Shawn Yang',
  irene: 'Irene Wang', 'ka-kit': 'Ka-Kit Hui', kk: 'Ka-Kit Hui',
  lawrence: 'Lawrence Rolle', lorien: 'Lorien Ahn', annie: 'Annie Zhang',
  xiuling: 'Xiuling Ma', ma: 'Xiuling Ma',
};

const to24 = (h: number, ampm: string) => (ampm === 'pm' && h !== 12 ? h + 12 : ampm === 'am' && h === 12 ? 0 : h);

/** Which half-day a partial-day title covers, e.g. "Alan - Out @ 12pm" → am. */
export function detectHalf(title: string): LeaveHalf {
  // "@ 12pm": leaves at that time
  const at = /@\s*(\d+)(?::(\d+))?\s*(am|pm)/i.exec(title);
  if (at) {
    const h = to24(parseInt(at[1], 10), at[3].toLowerCase());
    const min = parseInt(at[2] || '0', 10);
    return h < 12 || (h === 12 && min === 0) ? 'am' : 'pm';
  }
  // "1 - 5pm", "9am - 1pm"
  const range = /(\d+)(?::(\d+))?\s*(am|pm)?\s*[-–]\s*(\d+)(?::(\d+))?\s*(am|pm)/i.exec(title);
  if (range) {
    const endH = to24(parseInt(range[4], 10), range[6].toLowerCase());
    let startH = parseInt(range[1], 10);
    const startAmPm = (range[3] || '').toLowerCase();
    if (startAmPm) startH = to24(startH, startAmPm);
    else if (endH > 12 && startH >= 1 && startH <= 11 && startH + 12 < endH) startH += 12; // "3 - 4pm" → 15–16
    if (endH <= 12) return 'am';
    if (startH >= 12) return 'pm';
    return 'both';
  }
  if (/am\s+only/i.test(title)) return 'am';
  if (/pm\s+only/i.test(title)) return 'pm';
  return 'both';
}

const DATE_LINE = /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+to\s+(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+(\d{1,2})\/(\d{1,2})\/(\d{4}))?/i;
const OUT_LINE = /^([\w-]+(?:\s+[\w-]+)?(?:\s*[,&]\s*[\w-]+(?:\s+[\w-]+)?)*)\s*[-–]\s*[Oo]ut/;
const DAY_HEADER = /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),\s/i;

/**
 * Leave entries from the text of the faculty calendar printed in agenda view:
 *   "Alan - Out (conference)"           ← title
 *   "Mon 11/2/2026 to Wed 11/4/2026"    ← date line(s) that follow
 * Names not in LEAVE_NAME_MAP are skipped.
 */
export function parseLeaveText(text: string): LeaveEntry[] {
  const out: LeaveEntry[] = [];
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  let names: string[] | null = null;
  let half: LeaveHalf = 'both';
  for (const line of lines) {
    const dm = DATE_LINE.exec(line);
    if (dm && names) {
      const start = iso(+dm[3], +dm[1], +dm[2]);
      const dates = dm[4] ? daysBetween(start, iso(+dm[6], +dm[4], +dm[5])) : [start];
      for (const raw of names) {
        const first = raw.split(/\s+/)[0].toLowerCase().replace(/[^a-z-]/g, '');
        const name = LEAVE_NAME_MAP[first];
        if (name) dates.forEach(date => out.push({ name, date, half }));
      }
      continue; // one title can have several date lines
    }
    const om = OUT_LINE.exec(line);
    if (om) {
      names = om[1].split(/[,&/]|\band\b/i).map(n => n.trim()).filter(Boolean);
      half = detectHalf(line);
    } else if (DAY_HEADER.test(line)) {
      names = null;
    } else if (names && line.length > 5 && !/Organizer:|Required Attendees:|Attendings/i.test(line)
      && !/^[A-Z].*@|ExchangeLabs|FYDIBOH/.test(line)) {
      names = null; // unrelated line: stop applying the last title
    }
  }
  return addLeave([], out).list;
}

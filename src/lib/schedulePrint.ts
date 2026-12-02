// Printable schedule (legacy buildCalendarGrid / buildPrintHTML / printLoadedHistory).
// Builds a standalone HTML page; the panel opens it in a new window and prints it.
// The legacy page loaded fonts and a logo from the old artifact host (/_blob/…), which
// no longer resolve here, so this version uses system fonts and a text wordmark.
import { UCLA_HOLIDAYS } from '../data/holidays';
import type { DidacticSession } from '../data/didactics';
import type { ISODate, SchedRow } from './rotators';
import { mondayOf, addDays } from './weekly';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Print colours for a location (legacy getLocStyle). */
export function locStyle(loc: string): { bg: string; color: string } {
  const l = (loc || '').toLowerCase();
  if (l.includes('santa monica')) return { bg: '#FEF3C7', color: '#92400E' };
  if (l.includes('westwood') || l.includes('ww ext')) return { bg: '#DBEAFE', color: '#1E40AF' };
  if (/rrumc|rrmc|ranch|inpatient/.test(l)) return { bg: '#FCE7F3', color: '#9D174D' };
  if (l.includes('westlake')) return { bg: '#D1FAE5', color: '#065F46' };
  if (l.includes('online')) return { bg: '#F3F4F6', color: '#6B7280' };
  if (l.includes('torrance')) return { bg: '#EDE9FE', color: '#5B21B6' };
  if (l.includes('csc')) return { bg: '#CCFBF1', color: '#0F766E' };
  return { bg: '#F5F0E8', color: '#7A5C1E' };
}

const OUTISH = new Set(['__locked__', '__out__', '__conflict__']);
const at = (iso: ISODate) => new Date(iso + 'T00:00:00');
const md = (iso: ISODate) => { const d = at(iso); return `${d.getMonth() + 1}/${d.getDate()}`; };
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

/** Week-by-week calendar table: AM and PM rows per week. */
export function calendarGrid(rows: SchedRow[]): string {
  const weeks = new Map<ISODate, (SchedRow | null)[]>();
  for (const r of rows) {
    if (!r.date || r.dayType === 'holiday') continue;
    const dow = at(r.date).getDay();
    if (dow === 0 || dow === 6) continue;
    const w = mondayOf(r.date);
    (weeks.get(w) ?? weeks.set(w, [null, null, null, null, null]).get(w)!)[dow - 1] = r;
  }
  let html = '';
  [...weeks.entries()].sort((a, b) => a[0].localeCompare(b[0])).forEach(([monday, cols], wi) => {
    const dates = DOW.map((_, i) => addDays(monday, i));
    html += `<tr class="week-header-row"><td class="row-label-cell">Week ${wi + 1}</td>`;
    dates.forEach((d, i) => { html += `<th class="day-header-cell${cols[i] ? '' : ' day-out'}"><span class="dow-label">${DOW[i]}</span> <span class="date-label">${md(d)}</span></th>`; });
    html += '</tr>';
    for (const half of ['am', 'pm'] as const) {
      html += `<tr class="${half}-row"><td class="row-label-cell ${half}-label">${half.toUpperCase()}</td>`;
      cols.forEach((row, i) => {
        const iso = dates[i];
        if (UCLA_HOLIDAYS[iso]) { html += '<td class="session-cell holiday-cell">Holiday</td>'; return; }
        if (!row) { html += '<td class="session-cell out-cell"></td>'; return; }
        if (row.dayType === 'online') { html += '<td class="session-cell online-cell">Online</td>'; return; }
        if (row.dayType === 'blocked' || row.dayType === 'sick' || row.dayType === 'jeopardy') {
          html += `<td class="session-cell out-cell">${row.dayType === 'jeopardy' ? 'Jeopardy' : row.dayType === 'sick' ? 'Sick' : 'Out'}</td>`; return;
        }
        const raw = row[half] || '';
        if (raw === '__out__' || raw === '__conflict__') { html += '<td class="session-cell out-cell">Out</td>'; return; }
        const val = OUTISH.has(raw) ? '' : raw;
        if (!val) { html += '<td class="session-cell out-cell">—</td>'; return; }
        const loc = (half === 'am' ? row.amLoc : row.pmLoc) || '';
        const s = locStyle(loc);
        const tag = loc ? `<div class="inline-loc" style="background:${s.bg};color:${s.color};">${esc(loc)}</div>` : '';
        html += `<td class="session-cell">${tag}<span class="prov-name">${esc(val === 'Online Curriculum' ? 'Online' : val)}</span></td>`;
      });
      html += '</tr>';
    }
    html += '<tr class="week-spacer"><td colspan="6"></td></tr>';
  });
  return `<table class="cal-table"><colgroup><col style="width:48px"><col><col><col><col><col></colgroup><tbody>${html}</tbody></table>`;
}

export function didacticsHtml(sessions: DidacticSession[]): string {
  if (!sessions.length) return '';
  return `<div class="didactics-section">
  <div class="didactics-header">★ Thursday TCM Didactics and Practice Sessions</div>
  <p class="didactics-intro">Thursday TCM didactics will be held in person in the conference room at our Santa Monica clinic and will be taught by Dr. Xiuling Ma. You can learn more about Dr. Ma here: <a href="http://acupunctureworld.org/interview-with-dr-ma/">acupunctureworld.org/interview-with-dr-ma/</a></p>
  <p class="didactics-intro">Topics during your rotation will include:</p>
  <table class="didactics-table">
    <colgroup><col style="width:7%"><col style="width:25%"><col style="width:47%"><col style="width:21%"></colgroup>
    <thead><tr><th>Session</th><th>Topics Covered</th><th>Specific Objectives</th><th>Reading</th></tr></thead>
    <tbody>${sessions.map(s => `<tr><td><strong>${esc(md(s.date))}</strong></td><td>${esc(s.topics)}</td><td>${esc(s.objectives)}</td><td>${esc(s.reading)}</td></tr>`).join('')}</tbody>
  </table>
</div>`;
}

/** "Rotation_Schedule_Ada_Example_03022099" */
export function printFileTitle(name: string, rows: SchedRow[]): string {
  const first = rows.find(r => r.date)?.date ?? '';
  const safe = name.replace(/[^a-z0-9 ]/gi, '').trim().replace(/\s+/g, '_') || 'CEWM';
  const [y, m, d] = first.split('-');
  return `Rotation_Schedule_${safe}${first ? `_${m}${d}${y}` : ''}`;
}

export interface PrintInput { title: string; sub: string; rotatorType: string; rows: SchedRow[]; didactics: DidacticSession[]; fileTitle: string; printDate: string }

export function printHtml(p: PrintInput): string {
  const eyebrow = p.rotatorType === 'ms4' ? 'UCLA Center for East-West Medicine · ME 207.01' : 'UCLA Center for East-West Medicine';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(p.fileTitle || p.title)}</title>
<style>
@page { size: letter landscape; margin: 9mm 12mm 11mm 12mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: "Helvetica Neue", Arial, sans-serif; font-size: 12px; color: #333; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; line-height: 1.38; }
.ph-header { display: flex; align-items: center; justify-content: space-between; padding-bottom: 7px; margin-bottom: 20px; border-bottom: 1px solid #d8dde6; }
.ph-wordmark { font-weight: 700; color: #2774AE; font-size: 13px; letter-spacing: .02em; }
.ph-wordmark span { color: #555; font-weight: 400; }
.ph-tagline { font-size: 8px; color: #888; }
.ph-title-block { margin-bottom: 12px; }
.ph-eyebrow { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .12em; color: #888; margin-bottom: 7px; }
.ph-name { font-size: 28px; font-weight: 600; text-transform: uppercase; color: #1a3a5c; line-height: 1; letter-spacing: .02em; }
.ph-gold-bar { width: 32px; height: 3px; background: #FFB81C; margin: 6px 0 5px; border-radius: 1px; }
.ph-approved { font-family: Georgia, serif; font-size: 10px; color: #555; }
.ph-section-head { margin: 10px 0 6px; padding-bottom: 4px; border-bottom: 1px solid #d8dde6; font-size: 15px; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; color: #1a3a5c; }
.ph-section-head span { color: #2774AE; }
.cal-table { width: 100%; border-collapse: collapse; margin-bottom: 12px; table-layout: fixed; }
.week-header-row td, .week-header-row th { padding: 5px 8px; background: #2774AE; color: #fff; font-weight: 700; font-size: 10.5px; text-transform: uppercase; letter-spacing: .07em; border: none; }
.row-label-cell { width: 48px; font-weight: 700; font-size: 9.5px; text-transform: uppercase; letter-spacing: .07em; vertical-align: middle; padding: 5px 6px; color: #2774AE; border: none; border-right: 2px solid #d0dcea; }
.day-header-cell { text-align: center; border-left: 1px solid rgba(255,255,255,.2); }
.day-out { background: #3a6fa0 !important; }
.dow-label { display: block; font-size: 11px; }
.date-label { font-size: 9.5px; font-weight: 400; opacity: .85; }
.inline-loc { font-size: 8px; font-weight: 700; text-transform: uppercase; letter-spacing: .07em; margin-bottom: 2px; padding: 1px 4px; border-radius: 2px; display: block; }
.pm-label { color: #00703C; }
.am-row td { border-bottom: 1px solid #e5ecf5; padding: 5px 8px; vertical-align: top; background: #f5f8fd; }
.pm-row td { border-bottom: 1px solid #e5ecf5; padding: 5px 8px; vertical-align: top; background: #fff; }
.out-cell { color: #c0c8d8; font-style: italic; font-size: 11px; }
.online-cell { color: #999; font-style: italic; font-size: 11px; }
.holiday-cell { color: #bbb; font-style: italic; font-size: 11px; background: #fafafa !important; }
.prov-name { color: #1a3a5c; font-size: 12px; }
.week-spacer td { height: 9px; border: none; background: transparent; }
.didactics-section { background: #EFF4FB; border-radius: 3px; padding: 10px 13px 16px; margin-bottom: 12px; }
.didactics-header { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .1em; color: #2774AE; margin-bottom: 5px; }
.didactics-intro { font-size: 10.5px; margin-bottom: 6px; line-height: 1.5; }
.didactics-intro a { color: #2774AE; }
.didactics-table { width: 100%; border-collapse: collapse; font-size: 10px; table-layout: fixed; }
.didactics-table th { color: #666; font-size: 9px; text-transform: uppercase; letter-spacing: .07em; padding: 3px 6px 3px 0; text-align: left; border-bottom: 1px solid #c5d5e8; }
.didactics-table td { padding: 4px 6px 4px 0; border-bottom: 1px solid #d8e4f0; vertical-align: top; line-height: 1.45; }
.ph-footer { border-top: 1px solid #d8dde6; margin-top: 10px; padding-top: 6px; display: flex; justify-content: space-between; align-items: flex-start; }
.ph-footer-note { font-size: 8px; color: #888; line-height: 1.5; max-width: 74%; }
.ph-footer-note p + p { margin-top: 3px; }
.ph-footer-credit { font-size: 8px; color: #888; text-align: right; white-space: nowrap; }
</style>
</head>
<body>
<div class="ph-header">
  <div class="ph-wordmark">UCLA Health <span>· Center for East-West Medicine</span></div>
  <div class="ph-tagline">Rotation Schedule &nbsp;·&nbsp; Generated ${esc(p.printDate)}</div>
</div>
<div class="ph-title-block">
  <div class="ph-eyebrow">${esc(eyebrow)}</div>
  <div class="ph-name">${esc(p.title)}</div>
  <div class="ph-gold-bar"></div>
  ${p.sub ? `<div class="ph-approved">${esc(p.sub)}</div>` : ''}
</div>
<div class="ph-section-head">Rotation <span>Schedule</span></div>
${calendarGrid(p.rows)}
${didacticsHtml(p.didactics)}
<div class="ph-footer">
  <div class="ph-footer-note">
    <p>Please note that the rotation schedule is subject to change based on clinic volume and attending availability. An attending physician may ask you to see a new patient with them when you are otherwise scheduled with a fellow or acupuncturist.</p>
    <p>If you have any questions about your schedule before the rotation begins, please contact both <strong>Annie Law</strong> (alaw@mednet.ucla.edu) and <strong>Angela Ling</strong> (yling@mednet.ucla.edu).</p>
  </div>
  <div class="ph-footer-credit">UCLA Center for East-West Medicine<br>Integrative East-West Medicine Rotation</div>
</div>
</body>
</html>`;
}

/** Opens the page in a new window and starts printing. Returns false when pop-ups are blocked. */
export function openPrintWindow(html: string): boolean {
  const w = window.open('', '_blank', 'width=1200,height=900');
  if (!w) return false;
  w.document.open();
  w.document.write(html.replace(/<\/body>/i, '<script>window.onload=function(){setTimeout(function(){window.print();},500);};<\/script></body>'));
  w.document.close();
  return true;
}

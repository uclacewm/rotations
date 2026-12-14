// Faculty and staff addresses for the weekly preceptor email. Copied from the
// legacy planner (PROVIDER_EMAILS and the weekly email's CC list).

/** Provider name → email, for the To: line. */
export const PROVIDER_EMAILS: Record<string, string> = {
  'Alan Chu': 'ASChu@mednet.ucla.edu',
  'Ed Hui': 'EHui@mednet.ucla.edu',
  'Edward Hui': 'EHui@mednet.ucla.edu',
  'Katie Hu': 'KHu@mednet.ucla.edu',
  'Mary Fok': 'MFok@mednet.ucla.edu',
  'Tracey Tan': 'QTan@mednet.ucla.edu',
  'Sara Ptasnik': 'SPtasnik@mednet.ucla.edu',
  'Pranav Sharma': 'PJSharma@mednet.ucla.edu',
  'Payam Bokhoor': 'PBBokhoor@mednet.ucla.edu',
  'Lawrence Rolle': 'LRolle@mednet.ucla.edu',
  'Ka-Kit Hui': 'KHui@mednet.ucla.edu',
  'Andrew Shubov': 'AShubov@mednet.ucla.edu',
  'Ricky Chang': 'RickyChang@mednet.ucla.edu',
  'Anne Wang': 'AnneWang@mednet.ucla.edu',
  'Ping Wang': 'PingWang@mednet.ucla.edu',
  'Sallie Hong': 'SallieHong@mednet.ucla.edu',
  'Emily Chang': 'EmilyChang@mednet.ucla.edu',
  'Sandi Chiu': 'SChiu@mednet.ucla.edu',
  'Lorien Ahn': 'LorienAhn@mednet.ucla.edu',
  'Shawn Yang': 'ShawnYang@mednet.ucla.edu',
  'Xiuling Ma': 'drxiulingma@gmail.com',
  'Annie Zhang': 'AnnieZhang@mednet.ucla.edu',
  'Calvin Fong': 'CCFong@mednet.ucla.edu',
  'Jade March': 'JMarch@mednet.ucla.edu',
  'Lawrence Taw': 'LTaw@mednet.ucla.edu',
  'Sungjin Kuon': 'SKuon@mednet.ucla.edu',
  'Annie Law': 'ALaw@mednet.ucla.edu',
  'Irene Wang': 'IreneWang@mednet.ucla.edu',
};

/** Always copied on the weekly email (unless already in To:, or the sender). */
export const WEEKLY_CC: { name: string; email: string }[] = [
  { name: 'Annie Law', email: 'ALaw@mednet.ucla.edu' },
  { name: 'Mary Fok', email: 'MFok@mednet.ucla.edu' },
  { name: 'Edward Hui', email: 'EHui@mednet.ucla.edu' },
  { name: 'Linda Kemp', email: 'LKemp@mednet.ucla.edu' },
  { name: 'Marleni Gomez', email: 'MYGomez@mednet.ucla.edu' },
  { name: 'Yuchen (Angela) Ling', email: 'yling@mednet.ucla.edu' },
];

/** Location shown for providers whose template location isn't the one they're scheduled at. */
export const LOC_OVERRIDES: Record<string, string> = {
  'Andrew Shubov': 'RRUMC Inpatient',
  'Lawrence Taw': 'Torrance',
  'Sungjin Kuon': 'Torrance',
  'Annie Zhang': 'Westlake Village',
  'Calvin Fong': 'Westlake Village',
  'Jade March': 'Westlake Village',
  'Irene Wang': 'Santa Monica / RRUMC',
  'Annie Law': 'CSC Health',
};

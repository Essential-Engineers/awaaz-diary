// Self-test cases shared by the in-app panel and `npm test`.
import { parse, addDays } from './parser.js';
import { Dialog } from './dialog.js';
import { followUpStats, toCSV } from './report.js';
import { PACK, LANGS } from './langs.js';

const TODAY = new Date(2026, 10, 30);
const WEEK = addDays(TODAY, 7);
const TOMORROW = addDays(TODAY, 1);

const FULL = { name: 'Lakshmi', pregnancy_month: 7, bp_checked: true, iron_given: true, follow_up_date: WEEK };

export const PARSER_CASES = [
  { label: 'Hindi (Roman)', text: 'Lakshmi, saatva mahina, BP check kiya, iron ki goli di, agle hafte phir jaana hai.', expect: FULL },
  { label: 'Hindi (Devanagari)', text: 'लक्ष्मी सातवां महीना बीपी चेक किया आयरन की गोली दी अगले हफ्ते फिर जाना है', expect: FULL },
  { label: 'Kannada (Roman)', text: 'Lakshmi, ELane tingaLu, BP nodide, iron matre kotte, mundina vaara matte hogtini.', expect: FULL },
  { label: 'Kannada (script)', text: 'ಲಕ್ಷ್ಮಿ ಏಳನೇ ತಿಂಗಳು ಬಿಪಿ ನೋಡಿದೆ ಐರನ್ ಮಾತ್ರೆ ಕೊಟ್ಟೆ ಮುಂದಿನ ವಾರ ಮತ್ತೆ ಹೋಗ್ತೀನಿ', expect: FULL },
  { label: 'Mixed Hindi + Kannada', text: 'Meena aathva mahina, iron matre kotte, kal phir jaana hai', expect: { name: 'Meena', pregnancy_month: 8, iron_given: true, follow_up_date: TOMORROW } },
  { label: 'Correction', text: 'Nahi, BP check nahi hua, machine kharab thi', expect: { bp_checked: false, notes: ['BP machine not working'] } },
  { label: 'Mid-sentence fix', text: '7 nahi, 8 mahina', expect: { pregnancy_month: 8 } },
  { label: 'Vague BP', text: 'BP thoda high tha', expect: { bp_checked: true, bpVague: 'high' } },
  { label: 'BP reading', text: 'Radha ka BP 140 by 90 tha', expect: { name: 'Radha', bp_reading: '140/90' } },
  { label: 'Not given (Kannada)', text: 'iron matre kottilla', expect: { iron_given: false } },
  { label: 'Misheard name', text: 'Lakshmy saatva mahina', expect: { name: 'Lakshmi', nameExact: false } },
  { label: 'Immunisation + N days', text: 'Pooja ke bacche ko teeka lagaya, 15 din baad', expect: { name: 'Pooja', visit_type: 'immunisation', follow_up_date: addDays(TODAY, 15) } },
  { label: 'Due visits question', text: 'Aaj kiske ghar jaana hai?', expect: { isDueQuery: true } },
  { label: 'Yes (Kannada)', text: 'Houdu', expect: { isYes: true } },
];

function flatten(r) {
  return { ...r.fields, name: r.name?.name, nameExact: r.name?.exact, bpVague: r.bpVague, notes: r.notes, isDueQuery: r.isDueQuery, isYes: r.isYes };
}

function check(actual, expect) {
  const bad = [];
  for (const [k, v] of Object.entries(expect)) {
    if (JSON.stringify(actual[k]) !== JSON.stringify(v)) bad.push(`${k}: got ${JSON.stringify(actual[k])}, want ${JSON.stringify(v)}`);
  }
  return bad;
}

// Multi-turn conversations through the state machine.
export const DIALOG_CASES = [
  {
    label: 'Record, correct BP, confirm',
    turns: ['Lakshmi, saatva mahina, BP check kiya, iron ki goli di, agle hafte phir jaana hai', 'Nahi, BP check nahi hua, machine kharab thi', 'Haan, sahi hai'],
    expect: { name: 'Lakshmi', pregnancy_month: 7, bp_checked: false, iron_given: true, follow_up_date: WEEK, notes: 'BP machine not working' },
  },
  {
    label: 'Vague BP, reading unknown, flagged',
    turns: ['Meena, BP thoda high tha, kal phir jaana hai', 'pata nahi', 'haan'],
    expect: { name: 'Meena', visit_type: 'bp_check', bp_reading: null, flagged: true, notes: 'BP high, reading not noted' },
  },
  {
    label: 'Two noisy tries, then one question at a time',
    turns: ['', 'hmm', 'Radha', 'teeka', 'agle hafte', 'haan'],
    expect: { name: 'Radha', visit_type: 'immunisation', follow_up_date: WEEK },
  },
  {
    label: 'Misheard name confirmed, month fixed mid-sentence',
    turns: ['Lakshmy, saatva mahina, iron di, kal jaana hai', 'haan', '7 nahi, 8 mahina', 'Houdu'],
    expect: { name: 'Lakshmi', pregnancy_month: 8, follow_up_date: TOMORROW },
  },
  {
    label: 'Cancel discards draft',
    turns: ['Pooja, teeka lagaya', 'Ruko'],
    expect: null,
  },
];

export function runSelfTests() {
  const results = [];
  for (const c of PARSER_CASES) {
    const bad = check(flatten(parse(c.text, { today: TODAY })), c.expect);
    results.push({ group: 'Parser', label: c.label, input: c.text, pass: !bad.length, detail: bad.join('; ') });
  }
  for (const c of DIALOG_CASES) {
    const dlg = new Dialog({ today: () => TODAY });
    dlg.start();
    let saved = null;
    for (const t of c.turns) {
      const out = dlg.handle(t, { silence: t === '' });
      if (out.event === 'saved') saved = out.record;
    }
    const bad = c.expect === null ? (saved ? ['record was saved'] : []) : saved ? check(saved, c.expect) : ['no record saved'];
    results.push({ group: 'Conversation', label: c.label, input: c.turns.join(' | '), pass: !bad.length, detail: bad.join('; ') });
  }
  // Every extra language: the demo sentences must parse and complete both demo conversations.
  for (const [code, pack] of Object.entries(PACK)) {
    const name = LANGS.find((l) => l.code === code).en;
    const d = pack.demo;
    const bad = check(flatten(parse(d.record, { today: TODAY })), FULL);
    if (!parse(d.due, { today: TODAY }).isDueQuery) bad.push('due question not recognised');
    const run = (turns) => {
      const dlg = new Dialog({ today: () => TODAY });
      let saved = null, last = null;
      for (const t of turns) { last = dlg.handle(t); if (last.event === 'saved') saved = last.record; }
      return { saved, say: last?.say?.[code] };
    };
    const a1 = run([d.record, d.correct, d.yes]);
    if (!a1.saved) bad.push('record + correction not saved');
    else bad.push(...check(a1.saved, { bp_checked: false, notes: 'BP machine not working', pregnancy_month: 7 }));
    if (!a1.say || a1.say === a1.saved) bad.push('no spoken reply');
    const a2 = run([d.vague, d.unknown, d.yes]);
    if (!a2.saved) bad.push('vague BP not saved');
    else bad.push(...check(a2.saved, { name: 'Meena', flagged: true, follow_up_date: TOMORROW }));
    results.push({ group: 'Language', label: `${name}: parse, correct, vague BP`, input: d.record, pass: !bad.length, detail: bad.join('; ') });
  }

  // Report: follow-up kept, late and missed, and CSV quoting.
  const rec = (name, visit, follow, created) => ({ name, household_id: name, visit_date: visit, follow_up_date: follow, created_at: created || `${visit}T10:00:00Z`,
    visit_type: 'general', pregnancy_month: null, bp_checked: null, bp_reading: null, iron_given: null, notes: '' });
  const fs = followUpStats([
    rec('A', '2026-11-01', '2026-11-08'), rec('A', '2026-11-08', null),
    rec('B', '2026-11-01', '2026-11-08'), rec('B', '2026-11-10', null),
    rec('C', '2026-11-01', '2026-11-20'),
  ], TODAY);
  const fsBad = check(fs, { onTime: 1, late: 1, missed: 1, pct: 33 });
  results.push({ group: 'Report', label: 'Follow-up on time / late / missed', input: '3 households', pass: !fsBad.length, detail: fsBad.join('; ') });
  const csv = toCSV([{ ...rec('Lakshmi', '2026-11-30', null), notes: 'BP high, reading not noted' }]);
  const csvOk = csv.split('\r\n')[1]?.endsWith('"BP high, reading not noted"');
  results.push({ group: 'Report', label: 'CSV quotes commas in remarks', input: 'BP high, reading not noted', pass: Boolean(csvOk), detail: csvOk ? '' : csv });
  return results;
}

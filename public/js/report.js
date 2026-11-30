// Supervisor report: the pilot signals from the impact plan, computed from on-device records.
import { addDays, toISO } from './parser.js';
import { registerRow } from './store.js';

const localDate = (isoTs) => toISO(new Date(isoTs));
const byHousehold = (records) => {
  const map = new Map();
  for (const r of records) {
    const k = r.household_id || r.name;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(r);
  }
  for (const list of map.values()) list.sort((a, b) => a.created_at.localeCompare(b.created_at));
  return map;
};

// A follow-up counts as on time if the next visit to that household happened on or before its date.
export function followUpStats(records, today = new Date()) {
  const iso = toISO(today);
  let onTime = 0, late = 0, missed = 0;
  for (const list of byHousehold(records).values()) {
    list.forEach((r, i) => {
      if (!r.follow_up_date) return;
      const next = list[i + 1];
      if (next) (next.visit_date <= r.follow_up_date ? onTime++ : late++);
      else if (r.follow_up_date < iso) missed++;
    });
  }
  const total = onTime + late + missed;
  return { onTime, late, missed, total, pct: total ? Math.round((onTime / total) * 100) : null };
}

export function metrics(records, today = new Date()) {
  const iso = toISO(today);
  const weekStart = addDays(today, -6);
  const monthStart = addDays(today, -29);
  const week = records.filter((r) => r.visit_date >= weekStart && r.visit_date <= iso);
  const month = records.filter((r) => r.visit_date >= monthStart && r.visit_date <= iso);
  const sameDay = month.filter((r) => localDate(r.created_at) === r.visit_date).length;
  return {
    week: week.length,
    today: records.filter((r) => r.visit_date === iso).length,
    sameDayPct: month.length ? Math.round((sameDay / month.length) * 100) : null,
    sameDayCount: sameDay,
    monthCount: month.length,
    followUp: followUpStats(records, today),
    flagged: records.filter((r) => r.flagged).length,
    pendingSync: records.filter((r) => !r.synced).length,
    // Assumption from the impact plan, not a measurement: about 5 minutes of re-typing saved per record.
    minutesSaved: month.length * 5,
  };
}

export function householdHistory(records, name) {
  return records.filter((r) => r.name === name).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function toCSV(records) {
  const rows = [...records].sort((a, b) => a.visit_date.localeCompare(b.visit_date)).map(registerRow);
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const cell = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map(cell).join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n');
}

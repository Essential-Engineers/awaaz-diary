// Records live on the device: IndexedDB when available, in-memory otherwise.
import { addDays } from './parser.js';

const DB_NAME = 'awaaz-diary';
const STORE = 'records';

function seedRecords(today = new Date()) {
  const past = (n) => addDays(today, -n);
  const base = { bp_reading: null, notes: '', flagged: false, synced: true };
  const rec = (id, name, hid, visitAgo, extra) => ({
    ...base, id, name, household_id: hid, visit_date: past(visitAgo), created_at: `${past(visitAgo)}T10:00:00.000Z`, ...extra,
  });
  return [
    rec('seed1', 'Lakshmi', 'h1', 7, { visit_type: 'pregnancy', pregnancy_month: 6, bp_checked: true, bp_reading: '118/76', iron_given: true, follow_up_date: addDays(today, 0) }),
    rec('seed2', 'Meena', 'h2', 14, { visit_type: 'pregnancy', pregnancy_month: 4, bp_checked: true, iron_given: true, follow_up_date: addDays(today, 0) }),
    rec('seed3', 'Radha', 'h4', 4, { visit_type: 'bp_check', pregnancy_month: null, bp_checked: true, bp_reading: '146/94', iron_given: null, follow_up_date: addDays(today, 3) }),
    rec('seed4', 'Pooja', 'h5', 20, { visit_type: 'immunisation', pregnancy_month: null, bp_checked: null, iron_given: null, follow_up_date: addDays(today, 10), notes: 'Child: measles dose next' }),
    rec('seed5', 'Sunita', 'h3', 2, { visit_type: 'general', pregnancy_month: null, bp_checked: null, iron_given: null, follow_up_date: null }),
    // Older history, so the report has follow-ups that were kept, late or missed.
    rec('seed6', 'Lakshmi', 'h1', 21, { visit_type: 'pregnancy', pregnancy_month: 5, bp_checked: true, bp_reading: '116/74', iron_given: true, follow_up_date: past(7) }),
    rec('seed7', 'Meena', 'h2', 25, { visit_type: 'pregnancy', pregnancy_month: 3, bp_checked: true, iron_given: false, follow_up_date: past(16), created_at: `${past(24)}T09:00:00.000Z` }),
    rec('seed8', 'Radha', 'h4', 12, { visit_type: 'bp_check', pregnancy_month: null, bp_checked: true, bp_reading: '150/96', iron_given: null, follow_up_date: past(5) }),
    rec('seed9', 'Pooja', 'h5', 48, { visit_type: 'immunisation', pregnancy_month: null, bp_checked: null, iron_given: null, follow_up_date: past(20), notes: 'Child: pentavalent dose 3' }),
    rec('seed10', 'Sunita', 'h3', 9, { visit_type: 'bp_check', pregnancy_month: null, bp_checked: true, bp_reading: '128/84', iron_given: null, follow_up_date: past(2) }),
  ];
}

function memoryStore() {
  let rows = [];
  return {
    mode: 'memory',
    async all() { return rows.map((r) => ({ ...r })); },
    async put(r) { rows = rows.filter((x) => x.id !== r.id).concat({ ...r }); },
    async clear() { rows = []; },
  };
}

function idbStore(db) {
  const tx = (mode, fn) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined);
    t.onerror = () => reject(t.error);
  });
  return {
    mode: 'indexeddb',
    all: () => tx('readonly', (s) => s.getAll()),
    put: (r) => tx('readwrite', (s) => s.put(r)),
    clear: () => tx('readwrite', (s) => s.clear()),
  };
}

function openIDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no indexedDB'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    setTimeout(() => reject(new Error('indexedDB timeout')), 3000);
  });
}

export async function openStore() {
  let store;
  try { store = idbStore(await openIDB()); } catch { store = memoryStore(); }
  if (!(await store.all()).length) await resetSample(store);
  return store;
}

export async function resetSample(store) {
  await store.clear();
  for (const r of seedRecords()) await store.put(r);
}

// Register-style row (paper register columns) and app-style JSON for one record.
const VISIT_EN = { pregnancy: 'ANC', immunisation: 'Immunisation', child: 'Child health', bp_check: 'BP check', general: 'General' };
const yn = (v) => (v === true ? 'Yes' : v === false ? 'No' : '-');

export function registerRow(r) {
  return {
    Date: r.visit_date, Name: r.name, Visit: VISIT_EN[r.visit_type] || r.visit_type,
    'Preg. month': r.pregnancy_month ?? '-', 'BP done': yn(r.bp_checked), 'BP reading': r.bp_reading || '-',
    IFA: yn(r.iron_given), 'Next visit': r.follow_up_date || '-', Remarks: r.notes || '-',
  };
}

export function appPayload(r) {
  return {
    beneficiary_name: r.name,
    household_ref: r.household_id,
    visit_date: r.visit_date,
    visit_type: r.visit_type,
    anc: r.visit_type === 'pregnancy' ? { pregnancy_month: r.pregnancy_month, bp_checked: r.bp_checked, bp_reading: r.bp_reading, ifa_given: r.iron_given } : undefined,
    bp: r.visit_type !== 'pregnancy' && r.bp_checked !== null ? { checked: r.bp_checked, reading: r.bp_reading } : undefined,
    next_visit_date: r.follow_up_date,
    remarks: r.notes || undefined,
    needs_review: r.flagged || undefined,
    captured_by: 'voice',
  };
}

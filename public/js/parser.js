// Rule-based parser: turns one spoken sentence (Roman, Devanagari or Kannada
// script, or a mix) into record fields. No network, no external API.
import * as L from './lexicon.js';

// Indic digit blocks sit 0x80 apart, each with 0-9 at offset 0x66 (Devanagari through Malayalam).
const INDIC_DIGITS = /[\u0966-\u096F\u09E6-\u09EF\u0A66-\u0A6F\u0AE6-\u0AEF\u0B66-\u0B6F\u0BE6-\u0BEF\u0C66-\u0C6F\u0CE6-\u0CEF\u0D66-\u0D6F]/g;

// Script-level cleanup: lowercase, drop nukta, unify chandrabindu, native digits to ASCII.
export function normText(s) {
  return String(s || '')
    .normalize('NFD').replace(/़/g, '').replace(/ँ/g, 'ं').normalize('NFC')
    .toLowerCase()
    .replace(INDIC_DIGITS, (d) => String((d.charCodeAt(0) & 0x7f) - 0x66));
}

// Roman spelling squash so "saatva"/"satva", "teeka"/"tika", "haan"/"han" match.
export function key(token) {
  const t = normText(token);
  if (!/^[a-z0-9]+$/.test(t)) return t;
  return t.replace(/chh/g, 'ch').replace(/ksh/g, 'x').replace(/sh/g, 's').replace(/w/g, 'v').replace(/z/g, 'j')
    .replace(/aa+/g, 'a').replace(/ee+/g, 'i').replace(/oo+/g, 'u').replace(/(.)\1+/g, '$1');
}

// Extra squash for names only: drop aspiration so "Radha"/"Rada", "Lakshmi"/"Laxmi" agree.
function phon(token) {
  const k = key(token);
  if (!/^[a-z0-9]+$/.test(k)) return k;
  return k.replace(/([kgcjtdpb])h/g, '$1').replace(/ph/g, 'f').replace(/a$/, '');
}

const keySet = (arr) => new Set(arr.map(key));
const NUM = new Map();
for (const [n, words] of Object.entries(L.NUMBER_WORDS)) for (const w of words) NUM.set(key(w), Number(n));
for (const [w, n] of [['das', 10], ['दस', 10], ['hattu', 10], ['ಹತ್ತು', 10], ['pandrah', 15], ['पंद्रह', 15], ['hadinaidu', 15], ['ಹದಿನೈದು', 15]]) NUM.set(key(w), n);

const S = {
  month: keySet(L.MONTH_WORDS), bp: keySet(L.BP_WORDS), iron: keySet(L.IRON_WORDS),
  high: keySet(L.VAGUE_HIGH), low: keySet(L.VAGUE_LOW), neg: keySet(L.NEG_WORDS),
  yes: keySet(L.YES_WORDS), no: keySet(L.NO_WORDS), cancel: keySet(L.CANCEL_WORDS),
  day: keySet(L.DAY_WORDS), machine: keySet(L.MACHINE_WORDS), broken: keySet(L.BROKEN_WORDS),
  dueToday: keySet(L.DUE_TODAY_WORDS), dueWho: keySet(L.DUE_WHO_WORDS),
};
const phrases = (list) => list.map((p) => p.map(key));
const FOLLOW = L.FOLLOWUP_PHRASES.map(([p, d]) => [p.map(key), d]);
const FOLLOW_STARTS = new Set(FOLLOW.map(([p]) => p[0]));
const UNKNOWN = phrases(L.UNKNOWN_PHRASES);
const WAKE = phrases(L.WAKE_PHRASES);
const NOT_HOME = phrases(L.NOT_HOME_PHRASES);
const VISIT = Object.fromEntries(Object.entries(L.VISIT_STEMS).map(([k, v]) => [k, v.map(key)]));

const ALL_KEYWORDS = new Set([...NUM.keys(), ...Object.values(S).flatMap((s) => [...s]), ...FOLLOW_STARTS, 'ki', 'ka', 'ke', 'kiya', 'di', 'diya', 'check']);

export function tokenize(text) {
  let s = normText(text)
    .replace(/\bb\s*\.?\s*p\b\.?/g, 'bp')
    .replace(/बी\s*\.?\s*पी/g, 'बीपी')
    .replace(/ಬಿ\s*\.?\s*ಪಿ/g, 'ಬಿಪಿ');
  return s.split(/[^\p{L}\p{M}\p{N}/]+/u).filter(Boolean);
}

function findPhrase(keys, phrase, from = 0) {
  outer: for (let i = from; i <= keys.length - phrase.length; i++) {
    for (let j = 0; j < phrase.length; j++) if (keys[i + j] !== phrase[j]) continue outer;
    return i;
  }
  return -1;
}
const hasPhrase = (keys, list) => list.some((p) => findPhrase(keys, p) >= 0);

const NEG_SUFFIX = L.GIVEN_NEG_SUFFIX.map(normText);
function isNeg(k) {
  return S.neg.has(k) || NEG_SUFFIX.some((suf) => k.length > suf.length && k.endsWith(suf))
    || L.NEG_PREFIX.some((pre) => k.length > pre.length + 2 && k.startsWith(pre));
}

function numAt(keys, i, allowBig = false) {
  if (i < 0 || i >= keys.length) return null;
  const k = keys[i];
  const m = k.match(/^(\d{1,2})(st|nd|rd|th|va|van|vi|ve|ne)?$/);
  if (m) return allowBig || Number(m[1]) <= 9 ? Number(m[1]) : null;
  return NUM.has(k) ? NUM.get(k) : null;
}

export function toISO(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function addDays(today, n) {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  d.setDate(d.getDate() + n);
  return toISO(d);
}

// Levenshtein distance over code points.
export function editDistance(a, b) {
  a = [...a]; b = [...b];
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

function nameKeys(h) {
  return [h.name, h.hi, h.kn, ...(h.alt || [])].map(phon);
}

// Exact (script-aware, phonetic) match anywhere; fuzzy only in the first few words,
// since the name usually comes first and fuzzy matching elsewhere misfires.
export function matchName(tokens, households = L.HOUSEHOLDS, fuzzyWindow = 3) {
  for (const t of tokens) {
    const p = phon(t);
    const h = households.find((hh) => nameKeys(hh).includes(p));
    if (h) return { id: h.id, name: h.name, exact: true, heard: t };
  }
  let best = null;
  tokens.slice(0, fuzzyWindow).forEach((t) => {
    const k = key(t);
    if (ALL_KEYWORDS.has(k) || [...t].length < 3) return;
    const p = phon(t);
    for (const h of households) {
      for (const nk of nameKeys(h)) {
        const dist = editDistance(p, nk);
        const limit = Math.max(1, Math.floor(Math.max([...p].length, [...nk].length) / 3));
        if (dist <= limit && (!best || dist < best.dist)) best = { id: h.id, name: h.name, exact: false, heard: t, dist };
      }
    }
  });
  if (best) delete best.dist;
  return best;
}

function windowAfter(keys, i, ownSet, maxLen = 6) {
  const out = [];
  for (let j = i + 1; j < Math.min(keys.length, i + 1 + maxLen); j++) {
    const k = keys[j];
    const otherTopic = [S.bp, S.iron, S.month].some((s) => s !== ownSet && s.has(k)) || FOLLOW_STARTS.has(k);
    if (otherTopic) break;
    out.push(k);
  }
  return out;
}

/**
 * Parse one utterance. Only fields actually mentioned are returned, so the
 * result can be merged into a draft as a correction.
 */
export function parse(text, { today = new Date(), households = L.HOUSEHOLDS } = {}) {
  const tokens = tokenize(text);
  const keys = tokens.map(key);
  const fields = {};
  const notes = [];
  const r = { text, tokens, fields, notes };

  r.isCancel = keys.some((k) => S.cancel.has(k));
  r.isWake = hasPhrase(keys, WAKE);
  r.isDueQuery = keys.some((k) => S.dueToday.has(k)) && keys.some((k) => S.dueWho.has(k));
  r.isUnknown = hasPhrase(keys, UNKNOWN);
  const hasNeg = keys.some(isNeg);
  r.isYes = keys.some((k) => S.yes.has(k)) && !hasNeg;
  r.isNo = keys.some((k) => S.no.has(k)) || keys[0] === 'nahi';

  const name = matchName(tokens, households);
  if (name) r.name = name;

  // Pregnancy month: number word right before a month word; the last mention wins.
  let month = null;
  keys.forEach((k, i) => {
    if (!S.month.has(k)) return;
    let n = numAt(keys, i - 1) ?? (['ki', 'ka', 'ke', 'की', 'का'].includes(keys[i - 1]) ? numAt(keys, i - 2) : null);
    if (!n && keys[i + 1] === key('wa')) n = numAt(keys, i + 2); // Swahili: "mwezi wa saba"
    if (n && n >= 1 && n <= 9) month = n;
  });
  // "7 nahi, 8 mahina" / "saatva nahi aathva": a negated number is replaced by the next one.
  for (let i = 0; i + 2 < keys.length; i++) {
    const a = numAt(keys, i), b = numAt(keys, i + 2);
    if (a && b && isNeg(keys[i + 1]) && (month === a || month === null) && keys.slice(i).some((k) => S.month.has(k))) month = b;
  }
  if (month) fields.pregnancy_month = month;

  // BP: checked / not checked / reading / vague.
  const reading = normText(text).match(/(\d{2,3})\s*(?:\/|by|over|बाय|बटा|पर|par)\s*(\d{2,3})/);
  const bpIdx = keys.findIndex((k) => S.bp.has(k));
  if (bpIdx >= 0 || reading) {
    const win = bpIdx >= 0 ? windowAfter(keys, bpIdx, S.bp) : [];
    if (win.some(isNeg)) {
      fields.bp_checked = false;
    } else {
      fields.bp_checked = true;
      if (reading) fields.bp_reading = `${reading[1]}/${reading[2]}`;
      else if (win.some((k) => S.high.has(k))) r.bpVague = 'high';
      else if (win.some((k) => S.low.has(k))) r.bpVague = 'low';
    }
  }

  // Iron / IFA tablets.
  const ironIdx = keys.findIndex((k) => S.iron.has(k));
  if (ironIdx >= 0) fields.iron_given = !windowAfter(keys, ironIdx, S.iron, 5).some(isNeg);

  // Follow-up date as a real date.
  for (const [p, days] of FOLLOW) {
    if (findPhrase(keys, p) >= 0) { fields.follow_up_date = addDays(today, days); r.followUpDays = days; break; }
  }
  if (!fields.follow_up_date) {
    keys.forEach((k, i) => {
      const n = numAt(keys, i, true);
      if (n && S.day.has(keys[i + 1])) { fields.follow_up_date = addDays(today, n); r.followUpDays = n; }
      else if (S.day.has(k) && numAt(keys, i + 1, true)) { const m = numAt(keys, i + 1, true); fields.follow_up_date = addDays(today, m); r.followUpDays = m; }
    });
  }

  // Visit type, explicit keywords only (the dialog infers it when missing).
  for (const [type, stems] of Object.entries(VISIT)) {
    if (keys.some((k) => stems.some((s) => k.startsWith(s)))) { fields.visit_type = type; break; }
  }

  if (keys.some((k) => S.machine.has(k)) && keys.some((k) => S.broken.has(k))) notes.push('BP machine not working');
  if (hasPhrase(keys, NOT_HOME)) notes.push('Not at home');

  r.matchedAny = Boolean(r.name) || Object.keys(fields).length > 0 || Boolean(r.bpVague) || notes.length > 0;
  return r;
}

export function parseReading(text) {
  const m = normText(text).match(/(\d{2,3})\s*(?:\/|by|over|बाय|बटा|पर|par)?\s*(\d{2,3})/);
  return m ? `${m[1]}/${m[2]}` : null;
}

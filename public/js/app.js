// UI controller: wires the mic, demo box, store, sync and screens to the Dialog state machine.
import { Dialog, STATES, dueToday, describe } from './dialog.js';
import { HOUSEHOLDS } from './lexicon.js';
import { toISO, addDays } from './parser.js';
import { openStore, resetSample, registerRow, appPayload } from './store.js';
import * as speech from './speech.js';
import { runSelfTests } from './selftest.js';
import { metrics, householdHistory, toCSV } from './report.js';
import { LANGS, PACK } from './langs.js';
import { scriptName } from './dialog.js';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const STATUS = {
  idle: { hi: 'Mic dabaiye', kn: 'Mic otti', en: 'Tap the mic' },
  listening: { hi: 'Sun rahi hoon', kn: 'Kelisikolluttiddene', en: 'Listening' },
  speaking: { hi: 'Bol rahi hoon', kn: 'Heluttiddene', en: 'Speaking' },
  confirming: { hi: 'Pushti kijiye', kn: 'Khachitapadisi', en: 'Please confirm' },
  asking_missing_field: { hi: 'Jawab dijiye', kn: 'Uttara kodi', en: 'Please answer' },
  correcting: { hi: 'Sudhaar boliye', kn: 'Tiddupadi heli', en: 'Say the correction' },
  paused: { hi: 'Mic phir dabaiye', kn: 'Mic matte otti', en: 'Tap the mic to continue' },
};
const STATE_CHIP = {
  listening: ['Sun rahi', 'Listening', ''], asking_missing_field: ['Sawaal', 'Question', 'warn'],
  confirming: ['Pushti baaki', 'To confirm', 'warn'], correcting: ['Sudhaar', 'Correcting', 'warn'],
};
const VISIT_NAME = { pregnancy: 'Pregnancy (ANC)', immunisation: 'Immunisation', child: 'Child health', bp_check: 'BP check', general: 'General' };
const HH = Object.fromEntries(HOUSEHOLDS.map((h) => [h.name, h]));

// Per-viewer preferences only; the app works the same if storage is blocked.
const prefs = { lang: 'hi', muted: false, simOffline: false };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('awaaz-prefs') || '{}')); } catch { /* private mode */ }
if (!LANGS.some((l) => l.code === prefs.lang)) prefs.lang = 'hi';
const savePrefs = () => { try { localStorage.setItem('awaaz-prefs', JSON.stringify(prefs)); } catch { /* ignore */ } };

let store;
let records = [];
let voiceSession = false;
let stopListening = null;
let silentStreak = 0;
let demoRunning = false;
let lastDraft = null;

const today = () => new Date();
const isOffline = () => prefs.simOffline || !navigator.onLine;
const dialog = new Dialog({ today, getDue: () => dueToday(records, today()).map((r) => r.name) });

/* ---------- rendering ---------- */

function setStatus(key) {
  const s = STATUS[key] || STATUS.idle;
  const pack = PACK[prefs.lang];
  $('status-main').textContent = pack ? pack.ui[`s_${key === 'asking_missing_field' ? 'asking' : key}`] || s.en : s[prefs.lang] || s.hi;
  $('status-sub').textContent = s.en;
  $('hello').hidden = !['idle', 'paused'].includes(key);
}

function setMic(mode) {
  $('mic').classList.toggle('listening', mode === 'listening');
  $('mic').classList.toggle('speaking', mode === 'speaking');
  $('mic').setAttribute('aria-label', mode === 'listening' ? 'Stop listening' : 'Start speaking');
}

const spoken = (say) => (prefs.lang === 'hi' ? say.dv || say.hi : say[prefs.lang] || say.hi);
let lastSay = null;

function showReply(say, note = '') {
  lastSay = say;
  $('reply').hidden = false;
  $('reply').classList.toggle('big', Boolean(note));
  $('reply-main').textContent = spoken(say);
  $('reply-sub').textContent = say.en;
  $('reply-note').hidden = !note;
  $('reply-note').textContent = note;
}

function showHeard(prefix, text) {
  $('heard').hidden = !text;
  $('heard').textContent = text ? `${prefix}: "${text}"` : '';
}

function toast(text, ms = 2600) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, ms);
}

function fmtField(key, d) {
  switch (key) {
    case 'name': return d.name ? `${d.name}${HH[d.name] ? ` (${PACK[prefs.lang] ? scriptName(d.name, prefs.lang) : HH[d.name][prefs.lang === 'kn' ? 'kn' : 'hi']})` : ''}` : null;
    case 'visit_type': return d.visit_type ? VISIT_NAME[d.visit_type] : null;
    case 'pregnancy_month': return d.pregnancy_month ? `${d.pregnancy_month} months` : null;
    case 'bp':
      if (d.bp_checked === undefined || d.bp_checked === null) return null;
      if (d.bp_checked === false) return 'Not checked';
      if (d.bp_reading) return d.bp_reading;
      if (d.bp_vague) return d.flagged ? `${d.bp_vague}, reading not noted` : `${d.bp_vague}, reading ?`;
      return 'Checked';
    case 'iron': return d.iron_given === undefined || d.iron_given === null ? null : d.iron_given ? 'Given' : 'Not given';
    case 'follow': return d.follow_up_date === undefined ? null : d.follow_up_date === null ? 'None' : prettyDate(d.follow_up_date);
    case 'notes': return (Array.isArray(d.notes) ? d.notes.join('; ') : d.notes) || null;
  }
  return null;
}
const DRAFT_ROWS = [['name', 'Naam', 'Name'], ['visit_type', 'Visit', 'Type'], ['pregnancy_month', 'Mahina', 'Month'], ['bp', 'BP', ''],
  ['iron', 'Iron goli', 'IFA'], ['follow', 'Agla visit', 'Next visit'], ['notes', 'Note', '']];

function prettyDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const diff = Math.round((new Date(y, m - 1, d) - new Date(today().toDateString())) / 86400000);
  const label = new Date(y, m - 1, d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  if (diff === 0) return `${label} (today)`;
  if (diff === 1) return `${label} (tomorrow)`;
  return label;
}

function renderDraft(out) {
  const d = out.draft;
  if (!d || out.state === STATES.IDLE) { $('draft').hidden = true; lastDraft = null; return; }
  $('draft').hidden = false;
  const chip = STATE_CHIP[out.state] || ['', '', ''];
  $('draft-state').textContent = `${chip[0]} / ${chip[1]}`;
  $('draft-state').className = `chip ${chip[2]}`;
  const dl = $('draft-fields');
  dl.innerHTML = '';
  for (const [key, hi, en] of DRAFT_ROWS) {
    const val = fmtField(key, d);
    const prev = lastDraft ? fmtField(key, lastDraft) : null;
    const dt = document.createElement('dt');
    dt.textContent = en ? `${hi} / ${en}` : hi;
    const dd = document.createElement('dd');
    dd.textContent = val ?? '-';
    if (!val) dd.className = 'empty';
    else if (val !== prev) dd.className = 'flash';
    dl.append(dt, dd);
  }
  lastDraft = { ...d, notes: [...(d.notes || [])] };
}

function asDraft(r) {
  return {
    ...r,
    notes: r.notes ? r.notes.split('; ') : [],
    bp_checked: r.bp_checked ?? undefined,
    iron_given: r.iron_given ?? undefined,
    follow_up_date: r.follow_up_date ?? undefined,
  };
}
function summary(r) {
  const d = asDraft(r);
  return ['pregnancy_month', 'visit_type', 'bp', 'iron_given', 'follow_up', 'notes']
    .map((f) => describe(f, d, today())).filter(Boolean).map((p) => p.en).join(', ');
}

function recordCard(r, extra = '') {
  const el = document.createElement('article');
  el.className = `card rec ${extra}`;
  const h = HH[r.name];
  el.innerHTML = `
    <span class="rec-ic t-${r.visit_type}"><svg aria-hidden="true"><use href="#i-${r.visit_type}"/></svg></span>
    <div class="rec-main">
      <div class="card-head">
        <span class="card-title"></span>
        <span class="rec-badges"></span>
      </div>
      <div class="rec-line"></div>
    </div>`;
  const title = el.querySelector('.card-title');
  title.textContent = r.name;
  if (h) {
    const s = document.createElement('span');
    s.className = 'rec-scripts';
    s.textContent = `${h.hi} · ${h.kn}`;
    title.append(s);
  }
  el.querySelector('.rec-line').textContent = summary(r) || VISIT_NAME[r.visit_type];
  const badges = el.querySelector('.rec-badges');
  const badge = (text, cls) => { const b = document.createElement('span'); b.className = `chip ${cls}`; b.textContent = text; badges.append(b); };
  if (r.flagged) badge('Check / Dekhein', 'warn');
  badge(r.synced ? 'Synced' : 'Saved offline', r.synced ? 'muted' : '');
  return el;
}

function renderLists() {
  const iso = toISO(today());
  const todays = records.filter((r) => r.visit_date === iso).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const list = $('today-list');
  list.innerHTML = '';
  if (!todays.length) list.innerHTML = '<p class="empty-note">Abhi koi record nahi. <em>No records yet today. Tap the mic and describe a visit.</em></p>';
  todays.forEach((r) => list.append(recordCard(r)));

  const due = dueToday(records, today());
  const dl = $('due-list');
  dl.innerHTML = '';
  if (!due.length) dl.innerHTML = '<p class="empty-note">Aaj koi visit due nahi. <em>No visits due today.</em></p>';
  due.forEach((r) => {
    const card = recordCard(r, 'due-card');
    const line = card.querySelector('.rec-line');
    line.textContent = `Last visit ${prettyDate(r.visit_date)}: ${summary(r)}`;
    dl.append(card);
  });
  $('door-due').textContent = due.length;
  $('due-badge').hidden = !due.length;
  $('due-badge').textContent = due.length;

  const horizon = addDays(today(), 14);
  const latest = new Map();
  records.forEach((r) => { const p = latest.get(r.name); if (!p || r.created_at > p.created_at) latest.set(r.name, r); });
  const upcoming = [...latest.values()].filter((r) => r.follow_up_date > iso && r.follow_up_date <= horizon)
    .sort((a, b) => a.follow_up_date.localeCompare(b.follow_up_date));
  const ul = $('upcoming-list');
  ul.innerHTML = '';
  if (!upcoming.length) ul.innerHTML = '<p class="empty-note"><em>Nothing in the next two weeks.</em></p>';
  upcoming.forEach((r) => {
    const card = recordCard(r);
    card.querySelector('.rec-line').textContent = `Due ${prettyDate(r.follow_up_date)}`;
    ul.append(card);
  });

  renderReport();

  const pending = records.filter((r) => !r.synced).length;
  $('sync-count').textContent = pending;
  $('sync-pill').classList.toggle('pending', pending > 0);
  $('sync-pill').setAttribute('aria-label', `Sync ${pending} records`);
}

function renderNetwork() {
  $('offline-banner').hidden = !isOffline();
  $('sim-offline').checked = prefs.simOffline;
}

function renderLang() {
  document.documentElement.lang = prefs.lang;
  document.querySelectorAll('.seg-btn').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.lang === prefs.lang)));
  $('lang-pill').textContent = LANGS.find((l) => l.code === prefs.lang).label;
  setStatus(dialog.state === STATES.IDLE ? 'idle' : dialog.state);
  renderChips();
  renderQuick();
  if (lastSay) showReply(lastSay);
}

/* ---------- conversation ---------- */

async function respond(out) {
  showReply(out.say);
  renderDraft(out);
  if (out.event === 'saved') {
    await store.put(out.record);
    records.push(out.record);
    renderLists();
    toast('Saved offline / Phone par save');
  }
  if (out.event === 'due') renderLists();

  setStatus('speaking');
  setMic('speaking');
  renderQuick();
  const res = await speech.speak(spoken(out.say), prefs.lang, { muted: prefs.muted });
  setMic('');
  if (!res.spoken && res.reason === 'no-voice') {
    showReply(out.say, `No ${LANGS.find((l) => l.code === prefs.lang).en} voice on this device; reply shown as text.`);
  }

  if (dialog.state === STATES.IDLE) {
    voiceSession = false;
    setStatus('idle');
    return;
  }
  setStatus(dialog.state);
  if (voiceSession && speech.support.recognition && !demoRunning) startListening();
}

// Big on-screen backup for very noisy homes; voice stays the primary input.
const QUICK = {
  hi: { yes: ['हाँ', 'Haan'], no: ['नहीं', 'Nahi'], repeat: ['दोबारा'], cancel: ['रद्द', 'Ruko'] },
  kn: { yes: ['ಹೌದು', 'Houdu'], no: ['ಇಲ್ಲ', 'Illa'], repeat: ['ಮತ್ತೆ'], cancel: ['ಬೇಡ', 'Beda'] },
};
function quickFor(lang) {
  if (QUICK[lang]) return QUICK[lang];
  const u = PACK[lang].ui;
  return { yes: [u.q_yes, u.q_yes], no: [u.q_no, u.q_no], repeat: [u.q_repeat], cancel: [u.q_cancel, u.q_cancel] };
}
function renderQuick() {
  const st = dialog.state;
  const yesNo = st === STATES.CONFIRMING || st === STATES.CORRECTING || (st === STATES.ASKING && ['name_confirm', 'follow_up'].includes(dialog.pending));
  $('quick').hidden = st === STATES.IDLE;
  $('quick').querySelectorAll('[data-q="yes"], [data-q="no"]').forEach((b) => { b.hidden = !yesNo; });
  $('quick').style.gridTemplateColumns = `repeat(${yesNo ? 4 : 2}, 1fr)`;
  $('quick').querySelectorAll('[data-l]').forEach((el) => { el.textContent = quickFor(prefs.lang)[el.dataset.l][0]; });
}
async function onQuick(kind) {
  speech.unlock();
  if (kind === 'repeat') {
    if (!lastSay) return;
    setMic('speaking');
    await speech.speak(spoken(lastSay), prefs.lang, { muted: prefs.muted });
    setMic('');
    if (voiceSession && speech.support.recognition && dialog.state !== STATES.IDLE && !stopListening) startListening();
    return;
  }
  await submitText(quickFor(prefs.lang)[kind][1]);
}

function startListening() {
  setMic('listening');
  setStatus('listening');
  stopListening = speech.listen({
    lang: prefs.lang,
    onInterim: (t) => showHeard('Sun rahi', t),
    onResult: (alts) => {
      stopListening = null;
      setMic('');
      silentStreak = 0;
      // Prefer an alternative that names a known household.
      const pick = alts.find((a) => HOUSEHOLDS.some((h) => [h.name, h.hi, h.kn].some((n) => a.text.toLowerCase().includes(n.toLowerCase())))) || alts[0];
      showHeard('Suna / Heard', pick.text);
      respond(dialog.handle(pick.text, { confidence: pick.confidence }));
    },
    onSilence: () => {
      stopListening = null;
      setMic('');
      if (++silentStreak >= 3) {
        // Never listen forever: after three silent turns, wait for a tap.
        silentStreak = 0;
        voiceSession = false;
        setStatus('paused');
        return;
      }
      respond(dialog.handle('', { silence: true }));
    },
    onError: (err) => {
      stopListening = null;
      setMic('');
      voiceSession = false;
      const msg = err === 'not-allowed' || err === 'service-not-allowed'
        ? 'Mic ki permission nahi mili. Neeche demo box use karein. / Mic permission denied; use the demo box.'
        : err === 'network'
          ? 'Is browser mein awaaz pehchaan ke liye internet chahiye. Demo box use karein. / Browser speech needs internet; use the demo box.'
          : `Speech error: ${err}. Use the demo box.`;
      toast(msg, 5000);
      setStatus(dialog.state === STATES.IDLE ? 'idle' : dialog.state);
    },
  });
}

function onMic() {
  speech.unlock();
  if (stopListening) {
    stopListening();
    stopListening = null;
    voiceSession = false;
    setMic('');
    setStatus(dialog.state === STATES.IDLE ? 'idle' : dialog.state);
    return;
  }
  speech.stopSpeaking();
  if (!speech.support.recognition) {
    toast(speech.support.insecure
      ? 'Mic sirf https ya localhost par chalta hai. Demo box use karein. / Mic needs https or localhost; use the demo box.'
      : 'Is browser mein speech recognition nahi hai (Chrome use karein). Demo box use karein. / No speech recognition here; use Chrome or the demo box.', 5000);
    if (dialog.state === STATES.IDLE) respond(dialog.start());
    $('demo-box').open = true;
    $('demo-text').focus();
    return;
  }
  if (isOffline()) toast('Offline: browser speech needs signal. Demo box works offline.', 4000);
  voiceSession = true;
  silentStreak = 0;
  if (dialog.state === STATES.IDLE) respond(dialog.start());
  else startListening();
}

function submitText(text, { silence = false } = {}) {
  speech.unlock();
  if (stopListening) { stopListening(); stopListening = null; setMic(''); }
  voiceSession = false;
  showHeard(silence ? 'Shor / Noise' : 'Likha / Typed', silence ? '(kuch saaf nahi suna / nothing clear)' : text);
  return respond(dialog.handle(text, { silence }));
}

const CHIPS = {
  hi: ['Diary shuru karo', 'Lakshmi, saatva mahina, BP check kiya, iron ki goli di, agle hafte phir jaana hai', 'Haan, sahi hai',
    'Nahi, BP check nahi hua, machine kharab thi', '7 nahi, 8 mahina', 'Meena, BP thoda high tha, kal phir jaana hai', 'Aaj kiske ghar jaana hai?', 'Ruko'],
  kn: ['Diary shuru madi', 'Lakshmi, ELane tingaLu, BP nodide, iron matre kotte, mundina vaara matte hogtini', 'Houdu',
    'Illa, BP nodilla, machine kettide', '7 alla, 8 tingalu', 'Meena, BP swalpa jaasti ittu, naale matte hogtini', 'Ivattu yaara manege hogbeku?', 'Beda'],
};
function renderChips() {
  const box = $('demo-chips');
  box.innerHTML = '';
  const d = PACK[prefs.lang]?.demo;
  (CHIPS[prefs.lang] || [d.record, d.yes, d.correct, d.vague, d.due, d.cancel]).forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = c;
    b.addEventListener('click', () => submitText(c));
    box.append(b);
  });
}

/* ---------- report ---------- */

const ICON_OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>';
const ICON_WARN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 21h22L12 2zm12-3h-2v-2h2zm0-4h-2v-4h2z"/></svg>';

function tile(label, value, sub, status) {
  const el = document.createElement('div');
  el.className = 'tile';
  el.innerHTML = '<span class="tile-label"></span><span class="tile-value"></span><span class="tile-sub"></span>';
  el.querySelector('.tile-label').textContent = label;
  el.querySelector('.tile-value').textContent = value;
  el.querySelector('.tile-sub').textContent = sub;
  if (status) {
    const chip = document.createElement('span');
    chip.className = `chip ${status.ok ? '' : 'warn'}`;
    chip.innerHTML = status.ok ? ICON_OK : ICON_WARN;
    chip.append(status.text);
    el.append(chip);
  }
  return el;
}

function renderReport() {
  const m = metrics(records, today());
  const f = m.followUp;
  const box = $('tiles');
  box.innerHTML = '';
  box.append(
    tile('Aaj / Today', m.today, `${m.week} visits in the last 7 days`),
    tile('Same-day record', m.sameDayPct === null ? '-' : `${m.sameDayPct}%`, `${m.sameDayCount} of ${m.monthCount} in 30 days`,
      m.sameDayPct === null ? null : { ok: m.sameDayPct >= 80, text: m.sameDayPct >= 80 ? 'Target 80% met' : 'Below 80% target' }),
    tile('Follow-up on time', f.pct === null ? '-' : `${f.pct}%`, `${f.onTime} on time, ${f.late} late, ${f.missed} missed`),
    tile('Needs review', m.flagged, 'Records flagged by the readback',
      { ok: m.flagged === 0, text: m.flagged ? 'Check flagged cards' : 'Nothing to check' }),
    tile('Waiting to sync', m.pendingSync, isOffline() ? 'Offline: queued on phone' : 'Tap sync to send',
      { ok: m.pendingSync === 0, text: m.pendingSync ? 'Not synced yet' : 'All synced' }),
    tile('Re-typing saved', `${(m.minutesSaved / 60).toFixed(1)} h`, `Estimate for ${m.monthCount} records in 30 days`),
  );

  const list = $('household-list');
  list.innerHTML = '';
  HOUSEHOLDS.forEach((h) => {
    const hist = householdHistory(records, h.name);
    const last = hist[0];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'card tap';
    const type = last ? last.visit_type : 'general';
    btn.innerHTML = `<div class="rec"><span class="rec-ic t-${type}"><svg aria-hidden="true"><use href="#i-${type}"/></svg></span>`
      + '<div class="rec-main"><div class="card-head"><span class="card-title"></span><span class="rec-badges"></span></div><div class="rec-line"></div></div></div>';
    btn.querySelector('.card-title').textContent = h.name;
    const sc = document.createElement('span');
    sc.className = 'rec-scripts';
    sc.textContent = `${h.hi} · ${h.kn}`;
    btn.querySelector('.card-title').append(sc);
    const chip = document.createElement('span');
    chip.className = 'chip muted';
    chip.textContent = `${hist.length} visit${hist.length === 1 ? '' : 's'}`;
    btn.querySelector('.rec-badges').append(chip);
    btn.querySelector('.rec-line').textContent = last
      ? `Last: ${prettyDate(last.visit_date)}${last.follow_up_date ? `. Next: ${prettyDate(last.follow_up_date)}` : ''}`
      : 'No visits yet';
    btn.addEventListener('click', () => openHousehold(h));
    list.append(btn);
  });
}

function openHousehold(h) {
  const hist = householdHistory(records, h.name);
  openSheet(`${h.name} · ${h.hi} · ${h.kn}`, `${hist.length} visit record(s) on this phone, newest first.`);
  const ol = document.createElement('ol');
  ol.className = 'timeline';
  hist.forEach((r) => {
    const li = document.createElement('li');
    li.innerHTML = '<div class="tl-date"></div><div class="tl-body"></div><div class="rec-badges"></div>';
    li.querySelector('.tl-date').textContent = `${prettyDate(r.visit_date)} · ${VISIT_NAME[r.visit_type] || r.visit_type}`;
    li.querySelector('.tl-body').textContent = summary(r) || '-';
    const b = li.querySelector('.rec-badges');
    if (r.flagged) { const c = document.createElement('span'); c.className = 'chip warn'; c.textContent = 'Check / Dekhein'; b.append(c); }
    const c = document.createElement('span');
    c.className = `chip ${r.synced ? 'muted' : ''}`;
    c.textContent = r.synced ? 'Synced' : 'Saved offline';
    b.append(c);
    ol.append(li);
  });
  $('sync-output').append(ol);
}

function downloadCSV(rows = records) {
  const csv = toCSV(rows);
  if (!csv) { toast('Koi record nahi / No records to export'); return; }
  // BOM so Excel opens Devanagari and Kannada names correctly.
  const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `awaaz-register-${toISO(today())}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Register CSV downloaded');
}

/* ---------- sync ---------- */

function openSheet(title, msg) {
  $('sync-title').textContent = title;
  $('sync-msg').textContent = msg;
  $('sync-output').innerHTML = '';
  const dlg = $('sync-dialog');
  if (!dlg.open) dlg.showModal();
}

function registerTable(rows) {
  const wrap = document.createElement('div');
  wrap.className = 'table-wrap';
  const table = document.createElement('table');
  table.className = 'register';
  const cols = Object.keys(registerRow(rows[0]));
  const thead = table.createTHead().insertRow();
  cols.forEach((c) => { const th = document.createElement('th'); th.textContent = c; thead.append(th); });
  const body = table.createTBody();
  rows.forEach((r) => {
    const tr = body.insertRow();
    Object.values(registerRow(r)).forEach((v) => { tr.insertCell().textContent = v; });
  });
  wrap.append(table);
  return wrap;
}

async function sync() {
  const pending = records.filter((r) => !r.synced);
  if (isOffline()) {
    openSheet('Offline', `Signal nahi hai. ${pending.length} record phone par surakshit hain, signal aane par sync honge. / No signal: ${pending.length} record(s) queued on this phone.`);
    if (pending.length) $('sync-output').append(registerTable(pending));
    return;
  }
  if (!pending.length) { toast('Sab sync ho chuka / Everything is synced'); return; }
  openSheet('Sync ho raha hai...', 'Syncing (simulated)...');
  await sleep(900);
  for (const r of pending) { r.synced = true; await store.put(r); }
  renderLists();
  $('sync-title').textContent = 'Sync ho gaya / Synced';
  $('sync-msg').textContent = `${pending.length} record(s) synced at ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}. Same record, two formats: no double entry.`;
  const out = $('sync-output');
  const h1 = document.createElement('h3');
  h1.textContent = 'Register row (paper register format)';
  const h2 = document.createElement('h3');
  h2.textContent = 'App JSON (government app format)';
  const pre = document.createElement('pre');
  pre.className = 'json';
  pre.textContent = JSON.stringify(pending.map(appPayload), null, 2);
  const actions = document.createElement('div');
  actions.className = 'sheet-actions';
  const csvBtn = document.createElement('button');
  csvBtn.type = 'button';
  csvBtn.className = 'btn';
  csvBtn.innerHTML = 'CSV<em>Download these rows</em>';
  csvBtn.addEventListener('click', () => downloadCSV(pending));
  actions.append(csvBtn);
  out.append(h1, registerTable(pending), actions, h2, pre);
}

/* ---------- demo ---------- */

const DEMO = [
  { cap: '1/5 Subah: aaj kiske ghar? / Morning: who is due today?', key: 'due', hi: 'Aaj kiske ghar jaana hai?', kn: 'Ivattu yaara manege hogbeku?' },
  { cap: '2/5 Visit ke baad bolna / Speaking right after a visit', key: 'wake', hi: 'Diary shuru karo', kn: 'Diary shuru madi' },
  { key: 'record', hi: 'Lakshmi, saatva mahina, BP check kiya, iron ki goli di, agle hafte phir jaana hai.', kn: 'Lakshmi, ELane tingaLu, BP nodide, iron matre kotte, mundina vaara matte hogtini.' },
  { cap: '3/5 Awaaz se sudhaar / Correcting by voice', key: 'correct', hi: 'Nahi, BP check nahi hua, machine kharab thi', kn: 'Illa, BP nodilla, machine kettide' },
  { key: 'yes', hi: 'Haan, sahi hai', kn: 'Houdu' },
  { cap: '4/5 Shor, phir adhoori BP / Noisy doorway, then a vague BP', key: 'wake', hi: 'Diary shuru karo', kn: 'Diary shuru madi' },
  { silence: true },
  { key: 'vague', hi: 'Meena, BP thoda high tha, kal phir jaana hai', kn: 'Meena, BP swalpa jaasti ittu, naale matte hogtini' },
  { key: 'unknown', hi: 'Pata nahi', kn: 'Gottilla' },
  { key: 'yes', hi: 'Haan', kn: 'Houdu' },
  { cap: '5/5 Signal nahi, phir sync / No signal, then sync', action: 'offline' },
  { action: 'sync' },
  { action: 'online' },
  { action: 'sync' },
];

function setDemoDoor(running) {
  const door = $('door-demo');
  door.classList.toggle('running', running);
  door.querySelector('use').setAttribute('href', running ? '#i-stop' : '#i-play');
  door.querySelector('span').innerHTML = running ? 'Demo rokiye<small>Stop the demo</small>' : 'Demo dekhiye<small>Play the full story</small>';
}

function stopDemo() {
  demoRunning = false;
  speech.stopSpeaking();
  $('demo-caption').textContent = 'Demo roka / Demo stopped';
}

async function typeInto(text) {
  const input = $('demo-text');
  input.value = '';
  for (const ch of text) {
    if (!demoRunning) return;
    input.value += ch;
    await sleep(18);
  }
  await sleep(250);
  input.value = '';
}

async function runDemo() {
  if (demoRunning) return;
  speech.unlock();
  const own = records.some((r) => !r.id.startsWith('seed'));
  if (own && !confirm('Demo sample data reset karega. Aage badhein? / The demo resets sample data. Continue?')) return;
  await resetSample(store);
  records = await store.all();
  dialog.reset();
  renderLists();
  renderDraft({ draft: null, state: STATES.IDLE });
  renderQuick();
  demoRunning = true;
  setDemoDoor(true);
  $('run-demo').hidden = true;
  $('stop-demo').hidden = false;
  $('demo-caption').hidden = false;
  showView('home');
  try {
    for (const step of DEMO) {
      if (!demoRunning) break;
      if (step.cap) $('demo-caption').textContent = step.cap;
      if (step.action === 'offline' || step.action === 'online') {
        prefs.simOffline = step.action === 'offline';
        renderNetwork();
        await sleep(1200);
      } else if (step.action === 'sync') {
        await sync();
        await sleep(3200);
        if (step === DEMO[DEMO.length - 3] && $('sync-dialog').open) $('sync-dialog').close();
      } else if (step.silence) {
        await submitText('', { silence: true });
      } else if (PACK[prefs.lang] && step.key === 'wake') {
        // Other languages start the record as a mic tap would.
        showHeard('Mic', '(tap)');
        await respond(dialog.start());
      } else {
        const text = PACK[prefs.lang] ? PACK[prefs.lang].demo[step.key] : step[prefs.lang] || step.hi;
        await typeInto(text);
        if (!demoRunning) break;
        await submitText(text);
      }
      await sleep(prefs.muted ? 1400 : 600);
    }
    if (demoRunning) $('demo-caption').textContent = 'Demo poora hua / Demo finished';
  } finally {
    demoRunning = false;
    setDemoDoor(false);
    prefs.simOffline = false;
    savePrefs();
    renderNetwork();
    $('run-demo').hidden = false;
    $('stop-demo').hidden = true;
  }
}

/* ---------- views & settings ---------- */

function showView(name) {
  document.querySelectorAll('.view').forEach((v) => { v.hidden = v.dataset.view !== name; });
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.go === name));
  document.querySelector('main').scrollTo({ top: 0, behavior: 'instant' });
}

function renderTests() {
  const results = runSelfTests();
  const passed = results.filter((r) => r.pass).length;
  const sum = $('test-summary');
  sum.hidden = false;
  sum.className = `test-summary ${passed === results.length ? 'ok' : 'bad'}`;
  sum.textContent = `${passed}/${results.length} passed`;
  const box = $('test-results');
  box.innerHTML = '';
  results.forEach((r) => {
    const row = document.createElement('div');
    row.className = 'test-row';
    row.innerHTML = '<span class="res"></span><div><div class="lbl"></div><div class="inp"></div></div>';
    row.querySelector('.res').textContent = r.pass ? 'PASS' : 'FAIL';
    row.querySelector('.res').classList.add(r.pass ? 'pass' : 'fail');
    row.querySelector('.lbl').textContent = `${r.group}: ${r.label}`;
    row.querySelector('.inp').textContent = r.pass ? r.input : `${r.input}  (${r.detail})`;
    box.append(row);
  });
}

function bind() {
  $('mic').addEventListener('click', onMic);
  $('demo-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('demo-text').value.trim();
    $('demo-text').value = '';
    submitText(text);
  });
  $('run-demo').addEventListener('click', runDemo);
  $('quick').querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => onQuick(b.dataset.q)));
  $('stop-demo').addEventListener('click', stopDemo);
  document.querySelectorAll('[data-go]').forEach((t) => t.addEventListener('click', () => showView(t.dataset.go)));
  $('door-demo').addEventListener('click', () => (demoRunning ? stopDemo() : runDemo()));
  $('due-speak').addEventListener('click', () => { speech.unlock(); submitText(PACK[prefs.lang]?.demo.due || 'Aaj kiske ghar jaana hai?'); });
  LANGS.forEach((l) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'seg-btn';
    b.dataset.lang = l.code;
    b.setAttribute('role', 'radio');
    b.innerHTML = `<span></span><em>${l.en}</em>`;
    b.querySelector('span').textContent = l.label;
    b.addEventListener('click', async () => {
      prefs.lang = l.code;
      savePrefs();
      renderLang();
      if (l.code !== 'hi' && speech.support.synthesis && !(await speech.hasVoice(l.code))) {
        toast(`${l.en} voice not found on this device; replies will be shown as large text.`, 4500);
      }
    });
    $('lang-seg').append(b);
  });
  $('sync-btn').addEventListener('click', sync);
  $('sync-pill').addEventListener('click', sync);
  $('lang-pill').addEventListener('click', () => showView('settings'));
  $('sync-close').addEventListener('click', () => $('sync-dialog').close());
  $('sim-offline').addEventListener('change', (e) => { prefs.simOffline = e.target.checked; savePrefs(); renderNetwork(); renderReport(); });
  $('mute').addEventListener('change', (e) => { prefs.muted = e.target.checked; savePrefs(); if (prefs.muted) speech.stopSpeaking(); });
  $('run-tests').addEventListener('click', renderTests);
  $('csv-btn').addEventListener('click', () => downloadCSV());
  $('reset-data').addEventListener('click', async () => {
    if (!confirm('Sab records hata kar sample data wapas laayein? / Replace all records with sample data?')) return;
    await resetSample(store);
    records = await store.all();
    dialog.reset();
    renderDraft({ draft: null, state: STATES.IDLE });
    renderQuick();
    renderLists();
    toast('Sample data reset');
  });
  window.addEventListener('online', renderNetwork);
  window.addEventListener('offline', renderNetwork);
}

async function init() {
  bind();
  $('mute').checked = prefs.muted;
  renderLang();
  renderNetwork();
  store = await openStore();
  records = await store.all();
  $('storage-mode').textContent = store.mode === 'indexeddb'
    ? 'Records are stored on this device in IndexedDB.'
    : 'IndexedDB unavailable: records are kept in memory for this session only.';
  if (!speech.support.recognition) {
    $('speech-note').textContent = speech.support.insecure
      ? 'Prototype uses browser speech, which needs https or localhost. Use the demo box here. Production would run on-device.'
      : 'Prototype uses browser speech (Chrome or Edge). Use the demo box in this browser. Production would run on-device.';
  }
  renderLists();
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
}

init();

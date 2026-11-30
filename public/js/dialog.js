// Conversation state machine: idle -> listening -> (asking_missing_field)* -> confirming <-> correcting -> idle.
// Pure logic, no DOM or speech, so it runs the same in the browser and in node tests.
import { parse, parseReading, addDays, toISO } from './parser.js';
import { HOUSEHOLDS } from './lexicon.js';
import { PACK, EXTRA, LOCALE } from './langs.js';

export const STATES = { IDLE: 'idle', LISTENING: 'listening', CONFIRMING: 'confirming', CORRECTING: 'correcting', ASKING: 'asking_missing_field' };

// hi = Roman Hindi (shown), dv = Devanagari Hindi (spoken, so hi-IN voices sound natural).
const msg = (hi, en, kn, dv = hi) => ({ hi, en, kn, dv });
// Adds the other language packs to a message. vars values may be functions of the language code.
const fill = (tpl, vars, l) => tpl.replace(/\{(\w+)\}/g, (_, k) => (typeof vars[k] === 'function' ? vars[k](l) : vars[k]));
function ext(m, key, vars = {}) {
  for (const l of EXTRA) m[l] = fill(PACK[l].ui[key], vars, l);
  return m;
}
export const LANG_KEYS = ['hi', 'en', 'kn', 'dv', ...EXTRA];
export const T = {
  start: msg('Boliye, kiska visit tha?', 'Tell me, whose visit was it?', 'Heli, yaara mane bheti?', 'बोलिए, किसका विज़िट था?'),
  noisy: msg('Awaaz saaf nahi aayi, dobara boliye.', 'Could not hear clearly, please say it again.', 'Dhvani spashtavagilla, matte heli.', 'आवाज़ साफ़ नहीं आई, दोबारा बोलिए।'),
  unrelated: msg('Yeh samajh nahi aaya, dobara boliye.', 'I did not understand that, please say it again.', 'Artha aagalilla, matte heli.', 'यह समझ नहीं आया, दोबारा बोलिए।'),
  stepMode: msg('Chaliye, ek ek karke poochti hoon. Naam boliye.', 'Let me ask one thing at a time. Say the name.', 'Ondondagi keluttene. Hesaru heli.', 'चलिए, एक एक करके पूछती हूँ। नाम बोलिए।'),
  askName: msg('Kiska visit tha? Naam boliye.', 'Whose visit was it? Say the name.', 'Yaara mane bheti? Hesaru heli.', 'किसका विज़िट था? नाम बोलिए।'),
  nameAgain: msg('Naam dobara boliye.', 'Say the name again.', 'Hesaru matte heli.', 'नाम दोबारा बोलिए।'),
  askType: msg('Kaunsa visit tha? Garbhavastha, teeka, bachche ki jaanch, ya BP?', 'Which visit? Pregnancy, vaccination, child check or BP?', 'Yaava bheti? Garbha, lasike, maguvina pariksha athava BP?', 'कौन सा विज़िट था? गर्भावस्था, टीका, बच्चे की जाँच, या बीपी?'),
  askFollow: msg('Agla visit kab hai?', 'When is the next visit?', 'Mundina bheti yaavaga?', 'अगला विज़िट कब है?'),
  askReading: msg('Kitna tha reading?', 'What was the reading?', 'Reading eshtu ittu?', 'कितना था रीडिंग?'),
  askWhatWrong: msg('Kya galat hai? Boliye.', 'What is wrong? Tell me.', 'Enu tappu? Heli.', 'क्या गलत है? बोलिए।'),
  saved: msg('Save ho gaya. Phone par surakshit hai.', 'Saved offline on this phone.', 'Save aaytu. Phone nalli surakshita.', 'सेव हो गया। फ़ोन पर सुरक्षित है।'),
  cancelled: msg('Theek hai, draft hata diya.', 'OK, draft discarded.', 'Sari, draft tegeyalaytu.', 'ठीक है, ड्राफ़्ट हटा दिया।'),
  nothingDue: msg('Aaj koi visit due nahi hai.', 'No visits are due today.', 'Ivattu yaava bheti illa.', 'आज कोई विज़िट ड्यू नहीं है।'),
};

const VISIT_LABEL = {
  pregnancy: msg('garbhavastha jaanch', 'pregnancy check', 'garbha pariksha', 'गर्भावस्था जाँच'),
  immunisation: msg('teeka', 'immunisation', 'lasike', 'टीका'),
  child: msg('bachche ki jaanch', 'child check', 'maguvina pariksha', 'बच्चे की जाँच'),
  bp_check: msg('BP jaanch', 'BP check', 'BP pariksha', 'बीपी जाँच'),
  general: msg('saamanya visit', 'general visit', 'saamanya bheti', 'सामान्य विज़िट'),
};
const NOTE_LABEL = {
  'BP machine not working': msg('machine kharab thi', 'machine not working', 'machine kettittu', 'मशीन खराब थी'),
  'Not at home': msg('ghar par nahi thi', 'not at home', 'maneli iralilla', 'घर पर नहीं थी'),
  'BP high, reading not noted': msg('BP high, reading nahi li', 'BP high, reading not noted', 'BP jaasti, reading illa', 'बीपी हाई, रीडिंग नहीं ली'),
  'BP low, reading not noted': msg('BP low, reading nahi li', 'BP low, reading not noted', 'BP kadime, reading illa', 'बीपी लो, रीडिंग नहीं ली'),
};
for (const k of Object.keys(T)) ext(T[k], k);
for (const k of Object.keys(VISIT_LABEL)) ext(VISIT_LABEL[k], `v_${k}`);
const NOTE_KEY = { 'BP machine not working': 'n_machine', 'Not at home': 'n_nothome', 'BP high, reading not noted': 'n_bphigh', 'BP low, reading not noted': 'n_bplow' };
for (const k of Object.keys(NOTE_LABEL)) ext(NOTE_LABEL[k], NOTE_KEY[k]);
const COUNT = { hi: ['', 'ek', 'do', 'teen', 'chaar', 'paanch', 'chhah', 'saat', 'aath', 'nau'], dv: ['', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ'], kn: ['', 'ondu', 'eradu', 'mooru', 'naalku', 'aidu', 'aaru', 'elu', 'entu', 'ombattu'] };
const ESSENTIAL_ORDER = ['name', 'visit_type', 'follow_up'];

function dayDiff(iso, today) {
  const [y, m, d] = iso.split('-').map(Number);
  const a = new Date(y, m - 1, d), b = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((a - b) / 86400000);
}
function shortDate(iso, locale = 'en-IN') {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale, { day: 'numeric', month: locale === 'en-IN' ? 'short' : 'long' });
}

const dvName = (name) => HOUSEHOLDS.find((h) => h.name === name)?.hi || name;
// A household name in a language's own script (Marathi shares Devanagari, Swahili uses Latin).
export function scriptName(name, l) {
  const h = HOUSEHOLDS.find((x) => x.name === name);
  if (!h) return name;
  if (l === 'dv' || l === 'mr') return h.hi;
  return h[l] && !['hi', 'kn', 'en'].includes(l) ? h[l] : name;
}
const dvReading = (r) => r.replace('/', ' बटा ');

// One spoken phrase per field, in all three languages.
export function describe(field, draft, today) {
  switch (field) {
    case 'name': {
      if (!draft.name) return null;
      const m = msg(draft.name, draft.name, draft.name, dvName(draft.name));
      for (const l of EXTRA) m[l] = scriptName(draft.name, l);
      return m;
    }
    case 'pregnancy_month': {
      const n = draft.pregnancy_month;
      return n ? ext(msg(`${n} mahina`, `${n} months`, `${n} tingalu`, `${n} महीना`), 'month', { n }) : null;
    }
    case 'visit_type': return draft.visit_type && !(draft.visit_type === 'pregnancy' && draft.pregnancy_month) ? VISIT_LABEL[draft.visit_type] : null;
    case 'bp': {
      if (draft.bp_checked === undefined) return null;
      if (draft.bp_checked === false) return ext(msg('BP check nahi hua', 'BP not checked', 'BP nodilla', 'बीपी चेक नहीं हुआ'), 'bp_no');
      if (draft.bp_reading) return ext(msg(`BP ${draft.bp_reading}`, `BP ${draft.bp_reading}`, `BP ${draft.bp_reading}`, `बीपी ${dvReading(draft.bp_reading)}`), 'bp_reading', { r: draft.bp_reading });
      if (draft.bp_vague) return null; // covered by the note
      return ext(msg('BP check hua', 'BP checked', 'BP nodiddu', 'बीपी चेक हुआ'), 'bp_yes');
    }
    case 'iron_given':
      if (draft.iron_given === undefined) return null;
      return draft.iron_given ? ext(msg('iron ki goli di', 'iron tablets given', 'iron matre kottaddu', 'आयरन की गोली दी'), 'iron_yes')
        : ext(msg('iron ki goli nahi di', 'iron tablets not given', 'iron matre kottilla', 'आयरन की गोली नहीं दी'), 'iron_no');
    case 'follow_up': {
      if (draft.follow_up_date === undefined) return null;
      if (draft.follow_up_date === null) return ext(msg('agla visit tay nahi', 'no follow-up set', 'mundina bheti illa', 'अगला विज़िट तय नहीं'), 'fu_none');
      const diff = dayDiff(draft.follow_up_date, today), d = shortDate(draft.follow_up_date);
      if (diff === 1) return ext(msg('kal phir jaana', 'revisit tomorrow', 'naale bheti', 'कल फिर जाना'), 'fu_tomorrow');
      if (diff === 7) return ext(msg('agle hafte phir jaana', 'revisit next week', 'mundina vaara bheti', 'अगले हफ़्ते फिर जाना'), 'fu_week');
      return ext(msg(`${d} ko phir jaana`, `revisit on ${d}`, `${d} bheti`, `${shortDate(draft.follow_up_date, 'hi-IN')} को फिर जाना`), 'fu_date',
        { d: (l) => shortDate(draft.follow_up_date, LOCALE[l]) });
    }
    case 'notes': {
      if (!draft.notes?.length) return null;
      const parts = draft.notes.map((n) => NOTE_LABEL[n] || Object.fromEntries(LANG_KEYS.map((l) => [l, n])));
      return Object.fromEntries(LANG_KEYS.map((l) => [l, parts.map((p) => p[l]).join(', ')]));
    }
  }
  return null;
}

const READBACK_FIELDS = ['name', 'pregnancy_month', 'visit_type', 'bp', 'iron_given', 'follow_up', 'notes'];
const FIELD_GROUP = { name: 'name', pregnancy_month: 'pregnancy_month', visit_type: 'visit_type', bp_checked: 'bp', bp_reading: 'bp', iron_given: 'iron_given', follow_up_date: 'follow_up', notes: 'notes' };

export function readback(draft, today, fields = READBACK_FIELDS, prefix = null) {
  const parts = fields.map((f) => describe(f, draft, today)).filter(Boolean);
  const join = (lang) => parts.map((p) => p[lang]).join(', ');
  const pre = prefix || Object.fromEntries(LANG_KEYS.map((l) => [l, '']));
  const out = msg(`${pre.hi}${join('hi')}. Sahi hai?`, `${pre.en}${join('en')}. Correct?`, `${pre.kn}${join('kn')}. Sariyaa?`, `${pre.dv}${join('dv')}। सही है?`);
  for (const l of EXTRA) out[l] = `${pre[l]}${join(l)}${['bn', 'pa'].includes(l) ? '।' : '.'} ${PACK[l].ui.confirm}`;
  return out;
}

export class Dialog {
  constructor({ today = () => new Date(), getDue = () => [], households = HOUSEHOLDS } = {}) {
    this.today = today;
    this.getDue = getDue;
    this.households = households;
    this.reset();
  }

  reset() {
    this.state = STATES.IDLE;
    this.draft = null;
    this.pending = null;
    this.failures = 0;
    this.stepMode = false;
    this.retries = 0;
    this.nameUnconfirmed = false;
    this.readingAsked = false;
  }

  reply(say, extra = {}) {
    return { say, state: this.state, pending: this.pending, draft: this.draft ? { ...this.draft } : null, ...extra };
  }

  start() {
    this.reset();
    this.state = STATES.LISTENING;
    this.draft = { notes: [] };
    return this.reply(T.start);
  }

  dueReply() {
    const names = this.getDue();
    if (!names.length) return this.reply(T.nothingDue, { event: 'due', due: names });
    const n = names.length, list = names.join(', ');
    const dvList = names.map(dvName).join(', ');
    const m = msg(`Aaj ${COUNT.hi[n] || n} ghar: ${list}.`, `Today, ${n} home${n > 1 ? 's' : ''}: ${list}.`, `Ivattu ${COUNT.kn[n] || n} mane: ${list}.`, `आज ${COUNT.dv[n] || n} घर: ${dvList}।`);
    ext(m, 'due', { n, list: (l) => names.map((x) => scriptName(x, l)).join(', ') });
    return this.reply(m, { event: 'due', due: names });
  }

  fail(kind) {
    this.failures++;
    const noDraftYet = this.state === STATES.LISTENING && !this.draft?.name && !this.stepMode;
    if (this.failures >= 2 && noDraftYet) {
      this.stepMode = true;
      this.state = STATES.ASKING;
      this.pending = 'name';
      return this.reply(T.stepMode, { event: 'step_mode' });
    }
    return this.reply(kind === 'noisy' ? T.noisy : T.unrelated, { event: kind });
  }

  // Merge parsed fields into the draft. Returns the readback groups that changed.
  merge(p) {
    const d = this.draft, changed = new Set();
    if (p.name && p.name.name !== d.name) {
      d.name = p.name.name; d.household_id = p.name.id; changed.add('name');
      this.nameUnconfirmed = !p.name.exact;
    }
    for (const [k, v] of Object.entries(p.fields)) {
      if (d[k] !== v) { d[k] = v; changed.add(FIELD_GROUP[k]); }
    }
    if (p.fields.bp_checked === false) {
      delete d.bp_reading; delete d.bp_vague; d.flagged = false;
      d.notes = d.notes.filter((n) => !n.startsWith('BP high') && !n.startsWith('BP low'));
    }
    if (p.fields.bp_reading) { delete d.bp_vague; d.flagged = false; d.notes = d.notes.filter((n) => !n.includes('reading not noted')); }
    if (p.bpVague && !p.fields.bp_reading && !d.bp_reading) { d.bp_vague = p.bpVague; this.readingAsked = false; changed.add('bp'); }
    for (const n of p.notes) if (!d.notes.includes(n)) { d.notes.push(n); changed.add('notes'); }
    if (d.pregnancy_month && (!d.visit_type || d.visit_type === 'bp_check')) d.visit_type = 'pregnancy';
    return [...changed];
  }

  next() {
    const d = this.draft;
    const ask = (field, say) => { this.state = STATES.ASKING; this.pending = field; return this.reply(say); };
    if (d.name && this.nameUnconfirmed) return ask('name_confirm', ext(msg(`${d.name}, sahi?`, `${d.name}, correct?`, `${d.name}, sariyaa?`, `${dvName(d.name)}, सही?`), 'nameConfirm', { name: (l) => scriptName(d.name, l) }));
    for (const f of ESSENTIAL_ORDER) {
      if (f === 'name' && !d.name) return ask('name', this.stepMode ? T.stepMode : T.askName);
      if (f === 'visit_type' && !d.visit_type) {
        if (d.bp_checked !== undefined && !this.stepMode) d.visit_type = 'bp_check';
        else return ask('visit_type', T.askType);
      }
      if (f === 'follow_up') {
        if (d.bp_vague && !this.readingAsked) return ask('bp_reading', T.askReading);
        if (d.follow_up_date === undefined) return ask('follow_up', T.askFollow);
      }
    }
    this.state = STATES.CONFIRMING;
    this.pending = null;
    return this.reply(readback(d, this.today()));
  }

  answerField(p, text) {
    const d = this.draft;
    switch (this.pending) {
      case 'name_confirm':
        if (p.name && p.name.name !== d.name) { this.merge(p); break; }
        if (p.isYes) { this.nameUnconfirmed = false; this.merge({ ...p, name: null }); break; }
        d.name = null; this.nameUnconfirmed = false;
        this.pending = 'name';
        return this.reply(T.nameAgain);
      case 'name':
        if (p.name) { this.merge(p); this.retries = 0; break; }
        this.retries++;
        if (this.retries >= 2 && p.tokens.length && p.tokens.length <= 2) {
          // A name not in the household list: keep it as heard, she confirms in readback.
          d.name = p.tokens.map((t) => t[0].toUpperCase() + t.slice(1)).join(' ');
          this.retries = 0; this.merge({ ...p, name: null }); break;
        }
        return this.reply(T.nameAgain);
      case 'visit_type':
        this.merge(p);
        if (!d.visit_type) {
          if (p.fields.bp_checked !== undefined) d.visit_type = 'bp_check';
          else if (/general|normal|saamanya|samanya|सामान्य|ಸಾಮಾನ್ಯ/.test(text.toLowerCase()) || ++this.retries >= 2) d.visit_type = 'general';
          else return this.reply(T.askType);
        }
        this.retries = 0;
        break;
      case 'bp_reading': {
        const reading = p.fields.bp_reading || parseReading(text);
        this.readingAsked = true;
        if (reading) {
          d.bp_reading = reading; delete d.bp_vague; d.flagged = false;
        } else {
          const note = `BP ${d.bp_vague || 'high'}, reading not noted`;
          if (!d.notes.includes(note)) d.notes.push(note);
          d.flagged = true;
        }
        break;
      }
      case 'follow_up':
        this.merge(p);
        if (d.follow_up_date === undefined) {
          if (p.isNo || ++this.retries >= 2) d.follow_up_date = null;
          else return this.reply(T.askFollow);
        }
        this.retries = 0;
        break;
    }
    return this.next();
  }

  correct(p) {
    const changed = this.merge(p);
    if (this.nameUnconfirmed || (this.draft.bp_vague && !this.readingAsked)) return this.next();
    this.state = STATES.CONFIRMING;
    this.pending = null;
    const order = READBACK_FIELDS.filter((f) => changed.includes(f));
    return this.reply(readback(this.draft, this.today(), order, ext(msg('Theek hai: ', 'OK: ', 'Sari: ', 'ठीक है: '), 'ok')), { event: 'corrected', changed: order });
  }

  save() {
    const d = this.draft, now = new Date();
    const record = {
      id: `r${now.getTime()}${Math.random().toString(36).slice(2, 6)}`,
      name: d.name, household_id: d.household_id || null,
      visit_type: d.visit_type || 'general',
      pregnancy_month: d.pregnancy_month ?? null,
      bp_checked: d.bp_checked ?? null,
      bp_reading: d.bp_reading ?? null,
      iron_given: d.iron_given ?? null,
      follow_up_date: d.follow_up_date ?? null,
      notes: d.notes.join('; '),
      flagged: Boolean(d.flagged),
      visit_date: toISO(this.today()),
      created_at: now.toISOString(),
      synced: false,
    };
    this.reset();
    return this.reply(T.saved, { event: 'saved', record });
  }

  handle(text, { confidence = 1, silence = false } = {}) {
    const blank = !text || !String(text).trim();
    if (silence || blank || (confidence > 0 && confidence < 0.35)) {
      if (this.state === STATES.IDLE) return this.reply(T.noisy, { event: 'noisy' });
      return this.fail('noisy');
    }
    const p = parse(text, { today: this.today(), households: this.households });

    if (p.isCancel && this.state !== STATES.IDLE) { this.reset(); return this.reply(T.cancelled, { event: 'cancelled' }); }
    if (p.isDueQuery) return this.dueReply();
    if (this.state === STATES.IDLE) {
      if (p.isWake) return this.start();
      if (!p.matchedAny) return this.reply(T.unrelated, { event: 'unrelated' });
      this.start();
    }

    switch (this.state) {
      case STATES.LISTENING:
        if (!p.matchedAny) return this.fail('unrelated');
        this.failures = 0;
        this.merge(p);
        return this.next();
      case STATES.ASKING:
        return this.answerField(p, text);
      case STATES.CONFIRMING:
        if (p.matchedAny) return this.correct(p);
        if (p.isYes) return this.save();
        if (p.isNo) { this.state = STATES.CORRECTING; return this.reply(T.askWhatWrong); }
        return this.reply(T.unrelated, { event: 'unrelated' });
      case STATES.CORRECTING:
        if (p.matchedAny) return this.correct(p);
        if (p.isYes) return this.save();
        return this.reply(T.unrelated, { event: 'unrelated' });
    }
    return this.reply(T.unrelated);
  }
}

// Due visits: latest record per household whose follow-up date is today or earlier.
export function dueToday(records, today = new Date()) {
  const latest = new Map();
  for (const r of records) {
    const k = r.household_id || r.name;
    const prev = latest.get(k);
    if (!prev || r.created_at > prev.created_at) latest.set(k, r);
  }
  const iso = toISO(today);
  return [...latest.values()].filter((r) => r.follow_up_date && r.follow_up_date <= iso).sort((a, b) => a.follow_up_date.localeCompare(b.follow_up_date));
}

export { addDays };

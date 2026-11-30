// Keyword lists for Awaaz Diary, in Roman, Devanagari and Kannada script.
// Everything here is passed through key() in parser.js before matching,
// so spelling variants like "saatva"/"satva" or "हाँ"/"हां" collapse together.

export const HOUSEHOLDS = [
  { id: 'h1', name: 'Lakshmi', hi: 'लक्ष्मी', kn: 'ಲಕ್ಷ್ಮಿ', alt: ['laxmi', 'lakshmee', 'लक्ष्मि', 'ಲಕ್ಷ್ಮೀ'] },
  { id: 'h2', name: 'Meena', hi: 'मीना', kn: 'ಮೀನಾ', alt: ['mina', 'मिना', 'ಮೀನ'] },
  { id: 'h3', name: 'Sunita', hi: 'सुनीता', kn: 'ಸುನೀತಾ', alt: ['suneeta', 'सुनिता', 'ಸುನಿತಾ'] },
  { id: 'h4', name: 'Radha', hi: 'राधा', kn: 'ರಾಧಾ', alt: ['radhaa', 'ರಾಧ'] },
  { id: 'h5', name: 'Pooja', hi: 'पूजा', kn: 'ಪೂಜಾ', alt: ['puja', 'pujaa', 'ಪೂಜ'] },
];

// Ordinal and cardinal number words. Only trusted next to a month word.
export const NUMBER_WORDS = {
  1: ['pehla', 'pehle', 'pahla', 'pahle', 'ek', 'पहला', 'पहले', 'एक', 'modala', 'modalane', 'ಮೊದಲ', 'ಮೊದಲನೇ', 'ondu', 'ಒಂದು'],
  2: ['doosra', 'dusra', 'doosre', 'dusre', 'do', 'दूसरा', 'दूसरे', 'दो', 'eradane', 'ಎರಡನೇ', 'eradu', 'ಎರಡು'],
  3: ['teesra', 'tisra', 'teesre', 'teen', 'तीसरा', 'तीसरे', 'तीन', 'moorane', 'ಮೂರನೇ', 'mooru', 'ಮೂರು'],
  4: ['chautha', 'chotha', 'chauthe', 'char', 'chaar', 'चौथा', 'चौथे', 'चार', 'naalkane', 'ನಾಲ್ಕನೇ', 'naalku', 'ನಾಲ್ಕು'],
  5: ['paanchva', 'panchva', 'paanchvan', 'paanchvaan', 'paanchve', 'paanch', 'panch', 'पांचवां', 'पांचवा', 'पांचवें', 'पांच', 'aidane', 'ಐದನೇ', 'aidu', 'ಐದು'],
  6: ['chhatha', 'chhata', 'chatha', 'chhatva', 'chhathva', 'chhe', 'chhah', 'छठा', 'छठे', 'छठवां', 'छह', 'छः', 'aarane', 'ಆರನೇ', 'aaru', 'ಆರು'],
  7: ['saatva', 'satva', 'saatvan', 'saatvaan', 'saatve', 'saatwa', 'saatvaa', 'saat', 'सातवां', 'सातवा', 'सातवें', 'सात', 'elane', 'ಏಳನೇ', 'elu', 'ಏಳು'],
  8: ['aathva', 'athva', 'aathvan', 'aathvaan', 'aathve', 'aath', 'आठवां', 'आठवा', 'आठवें', 'आठ', 'entane', 'ಎಂಟನೇ', 'entu', 'ಎಂಟು'],
  9: ['nauva', 'nauvan', 'nauvaan', 'nauvaa', 'nauve', 'nava', 'nau', 'नौवां', 'नौवा', 'नौवें', 'नौ', 'ombattane', 'ಒಂಬತ್ತನೇ', 'ombattu', 'ಒಂಬತ್ತು'],
};

export const MONTH_WORDS = ['mahina', 'mahine', 'mahinaa', 'mahena', 'maheena', 'month', 'months', 'महीना', 'महीने', 'महिना', 'माह',
  'tingalu', 'tingala', 'thingalu', 'ತಿಂಗಳು', 'ತಿಂಗಳ'];

export const BP_WORDS = ['bp', 'बीपी', 'ಬಿಪಿ', 'pressure', 'प्रेशर', 'ಪ್ರೆಶರ್'];
export const IRON_WORDS = ['iron', 'आयरन', 'आइरन', 'ಐರನ್', 'ifa', 'goli', 'goliyan', 'गोली', 'गोलियां', 'tablet', 'tablets',
  'टैबलेट', 'matre', 'maatre', 'ಮಾತ್ರೆ'];
export const VAGUE_HIGH = ['high', 'हाई', 'zyada', 'jyada', 'ज्यादा', 'adhik', 'अधिक', 'badha', 'बढ़ा', 'jaasti', 'ಜಾಸ್ತಿ', 'hecchu', 'ಹೆಚ್ಚು'];
export const VAGUE_LOW = ['low', 'लो', 'kam', 'कम', 'kadime', 'ಕಡಿಮೆ'];

export const NEG_WORDS = ['nahi', 'nahin', 'nai', 'na', 'no', 'not', 'नहीं', 'नही', 'ना', 'illa', 'ಇಲ್ಲ', 'alla', 'ಅಲ್ಲ'];
export const YES_WORDS = ['haan', 'ha', 'haa', 'han', 'haanji', 'hanji', 'sahi', 'theek', 'thik', 'correct', 'yes', 'ok', 'okay',
  'हां', 'हा', 'सही', 'ठीक', 'houdu', 'haudu', 'howdu', 'hodu', 'ಹೌದು', 'sari', 'sariyagide', 'ಸರಿ', 'ಸರಿಯಾಗಿದೆ'];
export const NO_WORDS = ['nahi', 'nahin', 'nai', 'na', 'no', 'galat', 'गलत', 'नहीं', 'नही', 'ना', 'illa', 'ಇಲ್ಲ', 'alla', 'ಅಲ್ಲ', 'tappu', 'ತಪ್ಪು'];
export const CANCEL_WORDS = ['ruko', 'ruk', 'cancel', 'रुको', 'रद्द', 'radd', 'stop', 'nillisi', 'ನಿಲ್ಲಿಸಿ', 'beda', 'ಬೇಡ'];
export const UNKNOWN_PHRASES = [['pata', 'nahi'], ['nahi', 'pata'], ['yaad', 'nahi'], ['malum', 'nahi'], ['पता', 'नहीं'], ['याद', 'नहीं'],
  ['gottilla'], ['ಗೊತ್ತಿಲ್ಲ'], ['dont', 'know'], ['not', 'noted'], ['nahi', 'liya'], ['नहीं', 'लिया']];

export const GIVEN_NEG_SUFFIX = ['ila', 'ಲ್ಲ']; // Kannada "kottilla" = not given (matched after key() squash)

export const VISIT_STEMS = {
  pregnancy: ['garbh', 'pregnan', 'anc', 'गर्भ', 'प्रेग', 'basari', 'ಬಸುರಿ', 'garbhini', 'ಗರ್ಭ', 'delivery', 'डिलीवरी'],
  immunisation: ['tika', 'teeka', 'टीका', 'टीके', 'vaccin', 'injection', 'इंजेक्शन', 'lasike', 'ಲಸಿಕೆ', 'sui', 'सुई'],
  child: ['bacch', 'bachch', 'bache', 'बच्च', 'शिशु', 'child', 'baby', 'newborn', 'navjat', 'नवजात', 'magu', 'ಮಗು', 'ಮಗುವ'],
};

// Follow-up phrases: [tokens], days from today.
export const FOLLOWUP_PHRASES = [
  [['agle', 'hafte'], 7], [['agla', 'hafta'], 7], [['agle', 'hafta'], 7], [['next', 'week'], 7], [['ek', 'hafte'], 7], [['ek', 'hafta'], 7],
  [['अगले', 'हफ्ते'], 7], [['अगला', 'हफ्ता'], 7], [['अगले', 'हफ्ता'], 7], [['एक', 'हफ्ते'], 7],
  [['mundina', 'vaara'], 7], [['mundina', 'vara'], 7], [['ಮುಂದಿನ', 'ವಾರ'], 7],
  [['agle', 'mahine'], 30], [['agla', 'mahina'], 30], [['next', 'month'], 30], [['अगले', 'महीने'], 30],
  [['mundina', 'tingalu'], 30], [['ಮುಂದಿನ', 'ತಿಂಗಳು'], 30],
  [['parson'], 2], [['parso'], 2], [['परसों'], 2], [['nadiddu'], 2], [['ನಾಡಿದ್ದು'], 2],
  [['kal'], 1], [['कल'], 1], [['tomorrow'], 1], [['naale'], 1], [['ನಾಳೆ'], 1],
];
export const DAY_WORDS = ['din', 'dino', 'दिन', 'दिनों', 'days', 'day', 'dina', 'ದಿನ', 'ದಿನದ'];

export const MACHINE_WORDS = ['machine', 'mashin', 'मशीन', 'ಮಷೀನ್', 'meter'];
export const BROKEN_WORDS = ['kharab', 'kharaab', 'खराब', 'ketide', 'kettide', 'ಕೆಟ್ಟಿದೆ', 'broken', 'band', 'बंद'];
export const NOT_HOME_PHRASES = [['ghar', 'par', 'nahi'], ['ghar', 'pe', 'nahi'], ['घर', 'पर', 'नहीं'], ['maneli', 'illa'], ['ಮನೆಲಿ', 'ಇಲ್ಲ']];

export const WAKE_PHRASES = [['diary', 'shuru'], ['डायरी', 'शुरू'], ['start', 'diary'], ['ಡೈರಿ', 'ಶುರು']];
export const DUE_TODAY_WORDS = ['aaj', 'आज', 'ivattu', 'ಇವತ್ತು', 'indu', 'ಇಂದು', 'today'];
export const DUE_WHO_WORDS = ['kiske', 'kis', 'kaun', 'किसके', 'किस', 'कौन', 'yaara', 'yaar', 'ಯಾರ', 'ಯಾರು', 'whose', 'who', 'due'];

// Merge the extra language packs (Tamil, Telugu, Malayalam, Marathi, Bengali, Gujarati, Punjabi, Swahili).
import { PACK, NAME_SCRIPTS } from './langs.js';

export const NEG_PREFIX = [];
for (const h of HOUSEHOLDS) {
  Object.assign(h, NAME_SCRIPTS[h.name]);
  h.alt.push(...Object.values(NAME_SCRIPTS[h.name]));
}
for (const { words: w } of Object.values(PACK)) {
  YES_WORDS.push(...w.yes); NO_WORDS.push(...w.no); CANCEL_WORDS.push(...w.cancel);
  NEG_WORDS.push(...w.neg); GIVEN_NEG_SUFFIX.push(...w.negSuffix); NEG_PREFIX.push(...(w.negPrefix || []));
  MONTH_WORDS.push(...w.month); BP_WORDS.push(...w.bp); IRON_WORDS.push(...w.iron);
  VAGUE_HIGH.push(...w.high); VAGUE_LOW.push(...w.low); DAY_WORDS.push(...w.days);
  DUE_TODAY_WORDS.push(...w.today); DUE_WHO_WORDS.push(...w.who);
  MACHINE_WORDS.push(...w.machine); BROKEN_WORDS.push(...w.broken);
  VISIT_STEMS.pregnancy.push(...w.pregnancy); VISIT_STEMS.immunisation.push(...w.immunisation); VISIT_STEMS.child.push(...w.child);
  for (const t of w.tomorrow) FOLLOWUP_PHRASES.push([[t], 1]);
  for (const p of w.nextWeek) FOLLOWUP_PHRASES.unshift([p, 7]);
  for (const [n, list] of Object.entries(w.numbers)) NUMBER_WORDS[n].push(...list);
}

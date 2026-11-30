// Browser speech: Web Speech API recognition (hi-IN / kn-IN) and speech synthesis.
// Prototype only. Production would run recognition on-device so it works offline.
import { LOCALE } from './langs.js';

const Recognition = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
export const support = {
  recognition: Boolean(Recognition) && window.isSecureContext,
  insecure: Boolean(Recognition) && !window.isSecureContext,
  synthesis: typeof window !== 'undefined' && 'speechSynthesis' in window,
};


export const LOCALES = LOCALE;
const SILENCE_MS = 5000;

export function listen({ lang, onInterim, onResult, onSilence, onError }) {
  const rec = new Recognition();
  rec.lang = LOCALES[lang] || 'hi-IN';
  rec.interimResults = true;
  rec.maxAlternatives = 3;
  rec.continuous = false;
  let settled = false;
  const finish = (fn, ...args) => { if (settled) return; settled = true; clearTimeout(timer); fn?.(...args); };
  let timer = setTimeout(() => { rec.abort(); finish(onSilence); }, SILENCE_MS);

  rec.onresult = (e) => {
    const res = e.results[e.results.length - 1];
    clearTimeout(timer);
    if (!res.isFinal) {
      onInterim?.(res[0].transcript);
      timer = setTimeout(() => rec.stop(), 2500);
      return;
    }
    const alts = Array.from(res).map((a) => ({ text: a.transcript, confidence: a.confidence }));
    finish(onResult, alts);
  };
  rec.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') finish(onSilence);
    else finish(onError, e.error);
  };
  rec.onend = () => finish(onSilence);
  try { rec.start(); } catch (err) { finish(onError, err.message); }
  return () => { try { rec.abort(); } catch { /* already stopped */ } finish(null); };
}

let voices = [];
function loadVoices() {
  if (!support.synthesis) return Promise.resolve([]);
  voices = speechSynthesis.getVoices();
  if (voices.length) return Promise.resolve(voices);
  return new Promise((resolve) => {
    const done = () => { voices = speechSynthesis.getVoices(); resolve(voices); };
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1200);
  });
}

export async function hasVoice(lang) {
  await loadVoices();
  return voices.some((v) => v.lang.replace('_', '-').toLowerCase().startsWith(lang));
}

// The first tap must call speak() inside the click handler so phones allow later replies.
let unlocked = false;
export function unlock() {
  if (unlocked || !support.synthesis) return;
  unlocked = true;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  speechSynthesis.speak(u);
  loadVoices();
}

// Resolves { spoken } once speech ends; spoken=false means show the text large instead.
export async function speak(text, lang, { muted = false } = {}) {
  if (muted || !support.synthesis) return { spoken: false, reason: 'muted' };
  await loadVoices();
  const voice = voices.find((v) => v.lang.replace('_', '-').toLowerCase().startsWith(lang));
  if (!voice && lang !== 'hi') return { spoken: false, reason: 'no-voice' };
  speechSynthesis.cancel();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = LOCALES[lang] || 'hi-IN';
    if (voice) u.voice = voice;
    u.rate = 0.95;
    const end = () => { clearTimeout(t); resolve({ spoken: true }); };
    const t = setTimeout(end, 2000 + text.length * 90); // some browsers never fire onend
    u.onend = end;
    u.onerror = end;
    speechSynthesis.speak(u);
  });
}

export function stopSpeaking() {
  if (support.synthesis) speechSynthesis.cancel();
}

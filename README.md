# Awaaz Diary

A voice-only record keeper for ASHA health workers. After a home visit she speaks once, in her own language: Hindi, Kannada, Tamil, Telugu, Malayalam, Marathi, Bengali, Gujarati, Punjabi or Swahili, mixed with English medical words. The app turns that into a structured record, reads it back for her to confirm, and lets her fix it by voice. The record is then output both as a register row and as app-style JSON, so she never enters it twice.

> "Lakshmi, saatva mahina, BP check kiya, iron ki goli di, agle hafte phir jaana hai."
>
> App: "Lakshmi, 7 mahina, BP check hua, iron ki goli di, agle hafte phir jaana. Sahi hai?"

This is a hackathon prototype. It makes no clinical decisions, and the ASHA stays the final authority on every record.

## Run it

```bash
docker compose up --build
```

Open http://localhost:3000. You do not need API keys or a `.env` file. Speech uses the browser's Web Speech API, and parsing is rule-based and runs on the device.

Without Docker, any static file server works, for example `npx serve public` or `python3 -m http.server -d public 3000`.

## Try it in 1 minute

1. **Run demo** (Home screen) plays the scripted story. It goes through the morning due-visits question, a normal record, a voice correction, a noisy failed attempt followed by a vague BP, and offline queueing followed by sync.
2. **Demo input** box: type what she would say, or tap a sample chip. "Diary shuru karo" starts a record.
3. **Mic** button (Chrome or Edge): tap and speak in Hindi or, after switching in Settings, in Kannada.
4. **Report** tab: pilot signals from the records on the phone. Tap a household for its visit history, or download the register as CSV.
5. **Settings > Run self-test** runs the sample Hindi and Kannada sentences and conversations, and shows pass or fail for each.

The browser only allows mic access on `localhost` or `https`. If you open the app by IP over plain http, use the demo box, which runs the same conversation engine.

## What it does

| Feature | Where |
| --- | --- |
| Speech to record (name, visit type, pregnancy month, BP checked and reading, iron given, follow-up date, notes) | `public/js/parser.js` |
| Matching in Roman, Devanagari and Kannada script (`सातवां महीना` = 7, `ಏಳನೇ ತಿಂಗಳು` = 7, native digits) | `parser.js`, `lexicon.js` |
| "agle hafte" / "mundina vaara" become today + 7 and "kal" / "naale" become tomorrow, as real dates | `parser.js` |
| Conversation state machine: `idle`, `listening`, `asking_missing_field`, `confirming`, `correcting` | `public/js/dialog.js` |
| Spoken readback; a correction changes only the named field, and only that change is read back | `dialog.js` |
| "7 nahi, 8 mahina" mid-sentence fixes | `parser.js` |
| Vague "BP thoda high tha" prompts "Kitna tha reading?", and an unknown reading is saved as a flagged card | `dialog.js` |
| Silence or noise prompts a retry; after two failures it asks one question at a time | `dialog.js`, `speech.js` |
| Misheard name ("Lakshmy") goes to the closest household and asks "Lakshmi, sahi?" | `parser.js` (`matchName`) |
| "Ruko" / "Cancel" / "Beda" discards the draft | `dialog.js` |
| "Aaj kiske ghar jaana hai?" speaks the visits due today | `dialog.js` (`dueToday`) |
| On-device storage (IndexedDB, with in-memory fallback) and a "Saved offline" badge | `public/js/store.js` |
| Offline banner, simulated offline toggle, sync queue, register-row and JSON output | `app.js`, `store.js` |
| Offline app shell via service worker | `public/sw.js` |
| No Kannada voice on the device: the reply is shown as large text | `speech.js`, `app.js` |
| 10 languages (Hindi, Kannada, Tamil, Telugu, Malayalam, Marathi, Bengali, Gujarati, Punjabi, Swahili): recognition locale, spoken replies, keywords and household names in each script; self-test runs a full conversation in each | `public/js/langs.js` |
| Hindi replies are spoken from Devanagari text so hi-IN voices sound natural; Roman Hindi and English subtitles stay on screen | `dialog.js` |
| Large Haan / Nahi / Dobara / Radd (Yes / No / Repeat / Cancel) buttons as a backup in very noisy homes | `app.js` |
| Report tab: today's and this week's visits, same-day recording vs the 80% target, follow-ups on time / late / missed, flagged records, sync queue | `public/js/report.js` |
| Household visit history (timeline) and register download as CSV for Excel | `report.js`, `app.js` |

## Project layout

```
public/
  index.html        four screens: Home, Due visits, Report, Settings
  styles.css        mobile-first, 64px+ touch targets, green and white
  js/lexicon.js     Hindi and Kannada keywords; merges the other language packs
  js/langs.js       language packs: replies, keywords, names, demo sentences
  js/parser.js      rule-based extraction
  js/dialog.js      conversation state machine and readback text (hi / kn / en)
  js/store.js       IndexedDB store, seed data, register and JSON formats
  js/report.js      pilot metrics, household history, CSV export
  js/speech.js      Web Speech recognition and synthesis wrapper
  js/selftest.js    test cases shared by the app panel and npm test
  js/app.js         UI controller, demo script, sync
tests/run-tests.js  node runner for the self-tests
Dockerfile, docker-compose.yml, nginx.conf
```

## Tests

```bash
npm test
```

This runs with plain Node 18 or later and has no dependencies. It covers the parser on Hindi (Roman and Devanagari), Kannada (Roman and script), mixed-language input, corrections, vague BP, misheard names, full multi-turn conversations, and the report metrics and CSV export.

## Limits of this prototype

- Browser speech recognition needs an internet connection. Offline here means storage, the conversation flow and sync. Production would run recognition on-device.
- Ten languages with a rule-based parser and a fixed household list. Translations beyond Hindi and Kannada are prototype quality and need native-speaker review.
- Spoken replies need a voice for that language on the device. If there is none, the reply is shown as large text.
- Sync is simulated. There is no real government app integration, login, maps or analytics, and no health advice.

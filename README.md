# Thambi Enna Solludhu? (தம்பி என்ன சொல்லுது?)

A voice-first daily speech practice web app for Tamil-speaking children (ages 3 to 8) with speech delay. The child sees a big picture, hears the word, says it, and gets gentle spoken feedback on a target sound (க, ர or ல). Parents get a 7-day progress table, a spoken "ask by voice" summary and a shareable weekly report for the therapist. Built with plain HTML, CSS and ES-module JavaScript, with no secret keys and no paid APIs.

## Quick start

```
docker compose up --build
```

Then open **http://localhost:3000 in Google Chrome** and allow the microphone. No `.env` file or keys are needed (`.env.example` only holds `PORT=3000`).

Without Docker: `npm ci && npm start`.

### Why Chrome and localhost?

- Speech recognition uses the Web Speech API (`SpeechRecognition`, `ta-IN`), which is reliable only in Chrome, and it sends audio to Google's service, so it needs internet.
- Browsers expose the microphone only on a secure context: `http://localhost` or `https://`. Opening the app by a LAN IP over http will not work (the app explains this and offers Demo mode).

## Demo mode

Tick **Demo mode** in the footer (or open `http://localhost:3000/?demo=1`). Buttons let you simulate the child's answer: correct, close, not clear, English word, silence, noisy room, low confidence. They run through the same scorer and state machine as the microphone, so every path is reachable without a mic, including the two-low-confidence parent buttons and the 3-try limit. On the Parent screen, Demo mode also offers sample voice questions.

## Tests

```
npm test
```

Runs `node --test` on `test/scorer.test.js`.

## Project structure

```
server.js            Express static server + empty /api router
Dockerfile, docker-compose.yml, .env.example
public/index.html, css/style.css
public/js/app.js     screens + practice state machine
public/js/speech.js  voice (speak) and recognizer (listen, noise check) providers
public/js/scorer.js  pure matching logic (testable in Node)
public/js/storage.js localStorage wrapper with in-memory fallback, seed data, stats
public/js/content.js all words, variants and Tamil phrases (edit Tamil here)
public/audio/        optional recordings (see its README for file names)
test/scorer.test.js
```

`speech.js` puts speech input and output behind a small interface (`recognizer.listen()`, `voice.speak()`); the browser versions are the defaults, and `setProviders()` can swap them later. `server.js` exports `createApp()` and an empty `/api` router for future routes. No AI services are called today.

## How scoring works

The app compares transcripts, in this order, across all 5 recognizer alternatives (after trimming, removing spaces, punctuation and zero-width characters, lowercasing Latin text and NFC normalising):

1. Voice commands (next / அடுத்தது, repeat / மறுபடி, stop / நிறுத்து).
2. The word or an accepted variant gives **correct**.
3. A real confidence below 0.5 with no exact match gives **low_confidence** (not scored; after two in a row the parent chooses). Chrome often reports confidence 0, which means unknown and is not treated as low.
4. An English equivalent gives **english** (never correct, not counted as a try).
5. A listed close variant (target sound swapped) or edit distance 1 gives **close**.
6. Anything else is **not_clear**.

Silence, noisy-room and English results are not counted. Each word has at most 3 counted tries, then the app moves on. The app never says or shows "wrong".

## Adding recorded audio

Drop MP3 files into `public/audio/` using the names in [`public/audio/README.md`](public/audio/README.md). Recordings are used when present; otherwise the app uses a Tamil browser voice if one exists, and finally a visible speech bubble.

## Deploying `public/` to Vercel (static)

Import the repo, set **Root Directory** (or output directory) to `public`, framework "Other", and leave the build command empty. Everything in `public/` is static and needs no server. (`/api` exists only in the Express server.)

## Limitations

- Prototype. It matches **transcripts**, not acoustics, so it cannot judge how a sound was produced.
- Recognition quality for children and regional accents varies. The Web Speech API needs internet and Chrome.
- Progress is stored in the browser (localStorage). The first load seeds sample data for 7 days (ர weakest); "Reset data" restores it.

## Disclaimer

This app supports speech therapy practice. It does **not** diagnose any condition and does not replace a speech-language pathologist.

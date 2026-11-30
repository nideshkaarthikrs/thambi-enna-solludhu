# Thambi Enna Solludhu? (தம்பி என்ன சொல்லுது?)

A voice-first daily speech practice web app for Tamil-speaking children (ages 3 to 8) with speech delay. The child sees a big picture, hears the word, says it, and gets gentle spoken feedback on a target sound (க, ர or ல). Parents get a 7-day progress table, a spoken "ask by voice" summary and a shareable weekly report for the therapist. Built with plain HTML, CSS and ES-module JavaScript, with no secret keys and no paid APIs.

## Quick start

```
docker compose up --build
```

Then open **http://localhost:3000 in Google Chrome** and allow the microphone. No `.env` file or keys are needed (`.env.example` holds `PORT=3000` and an empty, optional `SARVAM_API_KEY` used only by the audio script).

Without Docker: `npm ci && npm start`.

### Why Chrome and localhost?

- Speech recognition uses the Web Speech API (`SpeechRecognition`, `ta-IN`), which is reliable only in Chrome, and it sends audio to Google's service, so it needs internet.
- Browsers expose the microphone only on a secure context: `http://localhost` or `https://`. Opening the app by a LAN IP over http will not work (the app explains this and offers Demo mode).

## Demo mode

Tick **Demo mode** in the footer (or open `http://localhost:3000/?demo=1`). Buttons let you simulate the child's answer: correct, close, not clear, English word, silence, noisy room, low confidence. They run through the same scorer and state machine as the microphone, so every path is reachable without a mic, including the two-low-confidence parent buttons and the 3-try limit. On the Parent screen, Demo mode also offers sample voice questions.

## Setup check (`?debug=1`)

Open **http://localhost:3000/?debug=1** (or the "Setup check" link in the footer) before a demo or a session. It shows:

- SpeechRecognition support, secure-context status and microphone permission state.
- A live room loudness meter in dBFS with the noise threshold marked, plus a slider to change the threshold. The slider value is saved in localStorage and used by the noise check; the default (-35 dBFS) is the `NOISE_THRESHOLD_DB` constant at the top of `public/js/speech.js`.
- **Test recognition**: listens in `ta-IN` for 4 seconds and lists every raw alternative with its confidence (Chrome often reports 0 = unknown), plus what `scorer.score()` returns for the word you choose.
- The speechSynthesis voices on this device (any `ta-IN` voice is highlighted) and a button to play a test phrase.
- Which audio files from the manifest exist.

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
public/js/debug.js   Setup check screen (?debug=1)
public/js/audio-files.js  list of all audio file names and their text
public/js/content.js all words, variants and Tamil phrases (edit Tamil here)
public/audio/        optional recordings + manifest.json (see its README)
scripts/generate-audio.mjs  optional Sarvam TTS generator (manual)
vercel.json          static deploy of public/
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

## Audio: recordings, manifest and generation

Spoken output tries, in order: a pre-recorded MP3, the browser's Tamil voice (if any), then a visible speech bubble. Every file name the app can use is listed in [`public/audio/README.md`](public/audio/README.md) (55 files).

**Manifest.** The app only requests MP3s listed in `public/audio/manifest.json` (`{"files": ["welcome.mp3", ...]}`), so missing files never cause 404s. The shipped manifest is empty, so today the app goes straight to speech synthesis and then the bubble. After adding recordings, list them in the manifest by hand or run `npm run generate-audio -- --manifest-only`.

**Human recordings.** Drop MP3s with the exact names into `public/audio/` and add them to the manifest. A phrase plays from recordings only if every part of it is listed.

**Generating with Sarvam (optional, manual).** `scripts/generate-audio.mjs` creates the files with Sarvam's Tamil text-to-speech (Bulbul). It is not run by Docker or by `npm start`, and the app never needs a key.

```
SARVAM_API_KEY=your-key npm run generate-audio             # only missing files
SARVAM_API_KEY=your-key npm run generate-audio -- --force  # regenerate (overwrites!)
npm run generate-audio -- --manifest-only                  # rebuild manifest.json, no key
```

Without `SARVAM_API_KEY` the script prints a message and exits normally. Existing files are skipped unless `--force` is passed, so human recordings are not overwritten. The model, speaker and pace are constants at the top of the script (default `bulbul:v3`, speaker `priya`, pace 0.8). Listen to the generated files before shipping: the docs do not say which speakers are warm or female, so choose the voice by ear, and have a Tamil speaker check pronunciation. `SARVAM_API_KEY` is also listed (empty) in `.env.example`, and only this script reads it.

## Deploying `public/` to Vercel (static)

The included `vercel.json` serves `public/` as a static site with no install or build step: import the repo on Vercel and deploy, with no settings to change. (Alternatively set the Root Directory to `public`.) Everything in `public/` is static. `/api` and the Express server exist only for Docker/local use.

## Limitations

- Prototype. It matches **transcripts**, not acoustics, so it cannot judge how a sound was produced.
- Recognition quality for children and regional accents varies. The Web Speech API needs internet and Chrome.
- The app pauses 300 ms after its own voice before opening the mic to avoid capturing its echo; in a very echoey room, use headphones or the Setup check to tune the noise threshold.
- Progress is stored in the browser (localStorage). The first load seeds sample data for 7 days (ர weakest); "Reset data" restores it.

## Disclaimer

This app supports speech therapy practice. It does **not** diagnose any condition and does not replace a speech-language pathologist.

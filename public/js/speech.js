// Speech input/output behind a tiny provider interface:
//   voice      = { speak(phraseId, params, opts), speakText(texts, opts), cancel() }
//   recognizer = { supported, checkNoise(), listen(opts), cancel() }
// The browser implementations below are the defaults. A different provider
// (e.g. a server-side one) can be plugged in with setProviders().
import { PHRASES } from './content.js';
import { getSetting, setSetting, clearSetting } from './storage.js';

// Average level above this (dBFS) means the room is too noisy to score.
// This is the default; the Setup check screen can override it (saved locally).
export const NOISE_THRESHOLD_DB = -35;
export function getNoiseThreshold() {
  const v = Number(getSetting('noiseThreshold', NOISE_THRESHOLD_DB));
  return Number.isFinite(v) ? v : NOISE_THRESHOLD_DB;
}
export function setNoiseThreshold(db) { setSetting('noiseThreshold', Number(db)); }
export function resetNoiseThreshold() { clearSetting('noiseThreshold'); }

// Pause after the app's own voice before opening the mic, so its tail isn't captured.
export const ECHO_GUARD_MS = 300;
export const echoGuard = () => sleep(ECHO_GUARD_MS);

const NOISE_WINDOW_MS = 500;
const AUDIO_LOAD_TIMEOUT_MS = 5000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- Environment detection -------------------------------------------------
export function detectSupport() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  return {
    recognition: !!SR,
    secure: window.isSecureContext !== false,
    mic: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
    tts: 'speechSynthesis' in window,
  };
}

// ---- Speech bubble hook (last-resort text output) --------------------------
let bubbleHandler = () => {};
export function setBubbleHandler(fn) { bubbleHandler = fn || (() => {}); }

// ---- Phrase helpers --------------------------------------------------------
function fillText(template, params = {}, romanized = false) {
  const w = params.word;
  const sd = params.sound;
  return template
    .replace(/\{word\}/g, w ? (romanized ? w.rom : w.ta) : '')
    .replace(/\{sound\}/g, sd ? (romanized ? sd.rom : sd.letter) : '')
    .replace(/\{english\}/g, w ? w.en : '')
    .replace(/\{n\}/g, params.n ?? '');
}

function phraseText(phraseId, params = {}) {
  const p = PHRASES[phraseId];
  if (!p) return { ta: String(phraseId), rom: '' };
  return { ta: fillText(p.ta, params), rom: fillText(p.rom, params, true) };
}

// Resolve a phrase to a list of audio urls, or null if a slot has no file id.
function audioUrls(phraseId, params = {}) {
  const p = PHRASES[phraseId];
  if (!p) return null;
  const urls = [];
  for (const part of p.parts) {
    if (part.audio) urls.push(`audio/${part.audio}.mp3`);
    else if (part.slot === 'word' && params.word) urls.push(`audio/word_${params.word.id}.mp3`);
    else if (part.slot === 'sound' && params.sound) urls.push(`audio/sound_${params.sound.id}.mp3`);
    else if (part.slot === 'n' && params.n !== undefined) urls.push(`audio/num_${params.n}.mp3`);
    else if (part.slot === 'english' && params.word) urls.push(`audio/en_${params.word.id}.mp3`);
    else return null;
  }
  return urls;
}

// ---- Audio manifest --------------------------------------------------------
// Only files listed in public/audio/manifest.json are ever requested, so missing
// recordings cause no 404s. Missing or empty manifest = skip to speech synthesis.
let manifestPromise = null;
export function loadManifest() {
  if (!manifestPromise) {
    manifestPromise = (async () => {
      try {
        const res = await fetch('audio/manifest.json', { cache: 'no-cache' });
        if (!res.ok) return new Set();
        const data = await res.json();
        const list = Array.isArray(data) ? data : data && data.files;
        return new Set(Array.isArray(list) ? list.filter((f) => typeof f === 'string') : []);
      } catch {
        return new Set();
      }
    })();
  }
  return manifestPromise;
}

// Warm every listed clip in the background so playback never waits on the network.
export async function preloadAudio() {
  const listed = await loadManifest();
  for (const f of listed) loadAudio(`audio/${f}`);
}

// ---- Pre-recorded audio ----------------------------------------------------
const available = new Map(); // url -> HTMLAudioElement | false
let currentAudio = null;
let cancelPlay = null;
let epoch = 0; // bumped by cancel(); in-flight speak() calls then stop quietly

function loadAudio(url) {
  if (available.has(url)) return Promise.resolve(available.get(url));
  return new Promise((resolve) => {
    let done = false;
    const finish = (val) => {
      if (done) return;
      done = true;
      available.set(url, val);
      resolve(val);
    };
    try {
      const a = new Audio();
      a.preload = 'auto';
      // Wait until the clip is buffered enough to play through; starting on the
      // first loaded frame makes slow loads stutter or cut off.
      a.addEventListener('canplaythrough', () => finish(a), { once: true });
      a.addEventListener('error', () => finish(false), { once: true });
      setTimeout(() => finish(a.readyState >= 3 ? a : false), AUDIO_LOAD_TIMEOUT_MS);
      a.src = url;
      a.load();
    } catch {
      finish(false);
    }
  });
}

function playAudio(audio, rate) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok) => { if (!done) { done = true; currentAudio = null; cancelPlay = null; resolve(ok); } };
    cancelPlay = () => finish(false);
    try {
      audio.currentTime = 0;
      audio.playbackRate = rate;
      currentAudio = audio;
      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);
      const maxMs = ((audio.duration || 8) / rate) * 1000 + 2000;
      setTimeout(() => finish(false), maxMs);
      const pr = audio.play();
      if (pr && pr.catch) pr.catch(() => finish(false));
    } catch {
      finish(false);
    }
  });
}

async function tryRecorded(phraseId, params, rate, e) {
  const urls = audioUrls(phraseId, params);
  if (!urls) return false;
  const listed = await loadManifest();
  if (!listed.size || urls.some((u) => !listed.has(u.replace(/^audio\//, '')))) return false;
  const loaded = await Promise.all(urls.map(loadAudio));
  if (loaded.some((a) => !a)) return false;
  for (const a of loaded) {
    if (e !== epoch) return false;
    if (!(await playAudio(a, rate))) return false;
  }
  return true;
}

// ---- Speech synthesis ------------------------------------------------------
let voicesReady = null;
function getVoices() {
  if (!('speechSynthesis' in window)) return Promise.resolve([]);
  if (!voicesReady) {
    voicesReady = new Promise((resolve) => {
      const have = window.speechSynthesis.getVoices();
      if (have.length) return resolve(have);
      const onChange = () => resolve(window.speechSynthesis.getVoices());
      window.speechSynthesis.addEventListener('voiceschanged', onChange, { once: true });
      setTimeout(() => resolve(window.speechSynthesis.getVoices()), 1000);
    });
  }
  return voicesReady;
}

async function findVoice(prefix) {
  const voices = await getVoices();
  return voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(prefix)) || null;
}

// Browser voices often read punctuation aloud ("exclamation point", "dot") or
// choke on symbols (even commas). Keep only letters/digits separated by spaces.
const TAMIL_DIGITS = { 0: 'பூஜ்யம்', 1: 'ஒன்று', 2: 'இரண்டு', 3: 'மூன்று', 4: 'நான்கு', 5: 'ஐந்து',
  6: 'ஆறு', 7: 'ஏழு', 8: 'எட்டு', 9: 'ஒன்பது' };
export function cleanForTTS(text, lang = 'ta') {
  let t = String(text);
  if (lang.startsWith('ta')) t = t.replace(/\d+/g, (n) => (n.length === 1 ? TAMIL_DIGITS[n] : n));
  return t
    .replace(/[\p{Extended_Pictographic}️]/gu, ' ')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

let keepAlive = null;
function utter(text, voice, lang, rate) {
  text = cleanForTTS(text, voice.lang || lang);
  if (!text) return Promise.resolve(true);
  return new Promise((resolve) => {
    let done = false;
    let started = false;
    const timers = [];
    const finish = (ok) => {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      resolve(ok);
    };
    const bail = () => { try { window.speechSynthesis.cancel(); } catch { /* ignore */ } finish(false); };
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice;
      u.lang = voice.lang || lang;
      u.rate = rate;
      u.onstart = () => { started = true; };
      u.onend = () => finish(true);
      u.onerror = (ev) => {
        if (ev && ev.error !== 'canceled' && ev.error !== 'interrupted') console.warn('TTS error', ev.error, voice.name);
        finish(false);
      };
      // A voice that never starts is silent/broken: give up quickly instead of stalling the lesson.
      timers.push(setTimeout(() => { if (!started) bail(); }, 1200));
      // Hard cap in case onend never fires.
      timers.push(setTimeout(bail, 2500 + text.length * 120 / rate));
      keepAlive = u; // Chrome may GC an utterance mid-speech and never fire onend
      window.speechSynthesis.cancel();
      // speak() right after cancel() is silently dropped in some Chrome builds
      timers.push(setTimeout(() => { try { window.speechSynthesis.speak(u); } catch { finish(false); } }, 60));
    } catch {
      finish(false);
    }
  });
}

async function tryTamilTTS(text, rate) {
  if (!('speechSynthesis' in window)) return false;
  const v = await findVoice('ta');
  if (!v) return false;
  return utter(text, v, 'ta-IN', rate);
}

let cancelBubble = null;
async function showBubble({ ta, rom }) {
  bubbleHandler({ ta, rom });
  await new Promise((resolve) => {
    cancelBubble = resolve;
    setTimeout(resolve, Math.min(5000, 1800 + ta.length * 60));
  });
  cancelBubble = null;
  bubbleHandler(null);
}

// ---- Default voice provider ------------------------------------------------
export const browserVoice = {
  /** Speak a phrase. Resolves when playback ends (or the fallback finishes). */
  async speak(phraseId, params = {}, { slow = false } = {}) {
    const rate = slow ? 0.65 : 1;
    const text = phraseText(phraseId, params);
    const e = epoch;
    if (await tryRecorded(phraseId, params, rate, e)) return 'recorded';
    if (e !== epoch) return 'cancelled';
    if (await tryTamilTTS(text.ta, slow ? 0.6 : 0.9)) return 'tts';
    if (e !== epoch) return 'cancelled';
    await showBubble(text);
    return 'bubble';
  },
  /** Speak free text (parent summaries): Tamil voice if present, else English. */
  async speakText({ ta, en }) {
    const e = epoch;
    if (ta && (await tryTamilTTS(ta, 0.9))) return 'tts-ta';
    if (e !== epoch) return 'cancelled';
    if (en && 'speechSynthesis' in window) {
      const v = (await findVoice('en-in')) || (await findVoice('en'));
      if (v && e === epoch && (await utter(en, v, 'en-IN', 1))) return 'tts-en';
    }
    return 'none';
  },
  cancel() {
    epoch++;
    try { if (currentAudio) currentAudio.pause(); } catch { /* ignore */ }
    if (cancelPlay) cancelPlay();
    if (cancelBubble) cancelBubble();
    currentAudio = null;
    try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch { /* ignore */ }
    bubbleHandler(null);
  },
};

// ---- Default recognizer provider -------------------------------------------
let activeRec = null;

async function checkNoise() {
  if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
    return { error: 'unsupported' };
  }
  let stream = null;
  let ctx = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    if (ctx.state === 'suspended') await ctx.resume();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    let sum = 0;
    let n = 0;
    const end = performance.now() + NOISE_WINDOW_MS;
    while (performance.now() < end) {
      await sleep(50);
      analyser.getFloatTimeDomainData(buf);
      let sq = 0;
      for (let i = 0; i < buf.length; i++) sq += buf[i] * buf[i];
      sum += Math.sqrt(sq / buf.length);
      n++;
    }
    const rms = n ? sum / n : 0;
    return { db: rms > 0 ? 20 * Math.log10(rms) : -100, threshold: getNoiseThreshold() };
  } catch (e) {
    const name = e && e.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') return { error: 'denied' };
    if (name === 'NotFoundError') return { error: 'nomic' };
    return { error: 'unknown' };
  } finally {
    // Always release the mic before recognition starts.
    try { if (stream) stream.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    try { if (ctx) await ctx.close(); } catch { /* ignore */ }
  }
}

function listen({ lang = 'ta-IN', ms = 4000, maxAlternatives = 5 } = {}) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return Promise.resolve({ type: 'error', error: 'unsupported' });
  return new Promise((resolve) => {
    let finished = false;
    let result = null;
    let rec;
    const timers = [];
    const done = (val) => {
      if (finished) return;
      finished = true;
      timers.forEach(clearTimeout);
      if (activeRec && activeRec.rec === rec) activeRec = null;
      resolve(val);
    };
    try {
      rec = new SR();
      rec.lang = lang;
      rec.maxAlternatives = maxAlternatives;
      rec.interimResults = false;
      rec.continuous = false;
      rec.onresult = (ev) => {
        const res = ev.results[ev.results.length - 1];
        const alternatives = [];
        for (let i = 0; i < res.length; i++) {
          alternatives.push({ transcript: res[i].transcript, confidence: res[i].confidence });
        }
        if (alternatives.length) result = { type: 'result', alternatives };
      };
      rec.onerror = (ev) => {
        const e = ev.error;
        if (e === 'no-speech') return done({ type: 'silence' });
        if (e === 'aborted') return done(result || { type: 'cancelled' });
        if (e === 'not-allowed' || e === 'service-not-allowed') return done({ type: 'error', error: 'denied' });
        if (e === 'network') return done({ type: 'error', error: 'network' });
        if (e === 'audio-capture') return done({ type: 'error', error: 'nomic' });
        return done({ type: 'error', error: 'unknown' });
      };
      rec.onend = () => done(result || { type: 'silence' });
      activeRec = { rec, cancel: () => { try { rec.abort(); } catch { /* ignore */ } done({ type: 'cancelled' }); } };
      rec.start();
      // Only speech inside this window is scored.
      timers.push(setTimeout(() => { try { rec.stop(); } catch { /* ignore */ } }, ms));
      // Safety net if the service never answers after stop().
      timers.push(setTimeout(() => { try { rec.abort(); } catch { /* ignore */ } done(result || { type: 'silence' }); }, ms + 2500));
    } catch {
      done({ type: 'error', error: 'unknown' });
    }
  });
}

export const browserRecognizer = {
  get supported() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); },
  checkNoise,
  listen,
  cancel() { if (activeRec) activeRec.cancel(); },
};

// ---- Provider registry -----------------------------------------------------
let providers = { voice: browserVoice, recognizer: browserRecognizer };

export function setProviders(next = {}) { providers = { ...providers, ...next }; }
export function getProviders() { return providers; }

// Convenience wrappers used by app.js.
export const speak = (phraseId, params, opts) => providers.voice.speak(phraseId, params, opts);
export const speakText = (texts) => providers.voice.speakText(texts);
export const stopSpeaking = () => providers.voice.cancel();
export const checkRoomNoise = () => providers.recognizer.checkNoise();
export const listenOnce = (opts) => providers.recognizer.listen(opts);
export const stopListening = () => providers.recognizer.cancel();

// Setup check screen (?debug=1). Diagnostics only; it never touches practice state.
import { SOUNDS, PHRASES } from './content.js';
import { score } from './scorer.js';
import { audioSpec } from './audio-files.js';
import {
  NOISE_THRESHOLD_DB, getNoiseThreshold, setNoiseThreshold, resetNoiseThreshold,
  detectSupport, loadManifest, listenOnce, stopListening,
} from './speech.js';

const METER_MIN = -80;
const METER_MAX = 0;
const pct = (db) => Math.max(0, Math.min(100, ((db - METER_MIN) / (METER_MAX - METER_MIN)) * 100));

/** Builds the screen. Returns { node, cleanup }. `h` is app.js's element helper. */
export function buildSetupCheck(h) {
  let stream = null;
  let ctx = null;
  let raf = 0;
  let alive = true;

  const out = (cls, ...kids) => h('section', { class: `dbg-card ${cls || ''}` }, ...kids);
  const row = (label, value, ok) => h('div', { class: 'dbg-row' },
    h('span', null, label), h('strong', { class: ok === true ? 'ok' : ok === false ? 'bad' : '' }, value));

  // --- 1. Support -----------------------------------------------------------
  const sup = detectSupport();
  const micState = h('strong', null, 'checking…');
  if (navigator.permissions && navigator.permissions.query) {
    navigator.permissions.query({ name: 'microphone' })
      .then((p) => {
        const show = () => { micState.textContent = p.state; micState.className = p.state === 'granted' ? 'ok' : p.state === 'denied' ? 'bad' : ''; };
        show(); p.onchange = show;
      })
      .catch(() => { micState.textContent = 'unknown (not queryable)'; });
  } else micState.textContent = 'unknown (not queryable)';
  const support = out('', h('h3', null, 'Browser support'),
    row('SpeechRecognition', sup.recognition ? 'supported' : 'NOT supported (use Chrome)', sup.recognition),
    row('Secure context (localhost / https)', sup.secure ? 'yes' : 'NO: mic will not work here', sup.secure),
    row('Microphone API', sup.mic ? 'available' : 'not available', sup.mic),
    h('div', { class: 'dbg-row' }, h('span', null, 'Microphone permission'), micState),
    row('speechSynthesis', sup.tts ? 'available' : 'not available', sup.tts));

  // --- 2. Meter + threshold -------------------------------------------------
  const readout = h('strong', { class: 'dbg-big' }, '— dBFS');
  const fill = h('div', { class: 'meter-fill' });
  const mark = h('div', { class: 'meter-mark' });
  const verdict = h('div', { class: 'hint' }, 'Meter is off. Press Start meter, then stay quiet for a moment.');
  const slider = h('input', { type: 'range', min: '-70', max: '-10', step: '1', value: String(getNoiseThreshold()), 'aria-label': 'Noise threshold in dBFS' });
  const tLabel = h('strong', null, '');
  let level = null;
  const paintThreshold = () => {
    const t = Number(slider.value);
    tLabel.textContent = `${t} dBFS${t === NOISE_THRESHOLD_DB ? ' (default)' : ''}`;
    mark.style.left = `${pct(t)}%`;
    if (level !== null) verdict.textContent = level > t ? 'Too noisy: a practice try would be skipped.' : 'Quiet enough: practice would listen.';
  };
  slider.addEventListener('input', () => { setNoiseThreshold(slider.value); paintThreshold(); });

  const stopMeter = () => {
    cancelAnimationFrame(raf);
    try { if (stream) stream.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    try { if (ctx) ctx.close(); } catch { /* ignore */ }
    stream = null; ctx = null;
  };
  const meterBtn = h('button', { type: 'button', class: 'btn small' }, 'Start meter');
  meterBtn.addEventListener('click', async () => {
    if (stream) { stopMeter(); meterBtn.textContent = 'Start meter'; return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (!alive) { stopMeter(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      if (ctx.state === 'suspended') await ctx.resume();
      const an = ctx.createAnalyser(); an.fftSize = 2048;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      meterBtn.textContent = 'Stop meter';
      let smooth = -100;
      const tick = () => {
        an.getFloatTimeDomainData(buf);
        let sq = 0;
        for (let i = 0; i < buf.length; i++) sq += buf[i] * buf[i];
        const rms = Math.sqrt(sq / buf.length);
        const db = rms > 0 ? 20 * Math.log10(rms) : -100;
        smooth = smooth * 0.8 + db * 0.2;
        level = smooth;
        readout.textContent = `${smooth.toFixed(1)} dBFS`;
        fill.style.width = `${pct(smooth)}%`;
        fill.classList.toggle('loud', smooth > Number(slider.value));
        paintThreshold();
        raf = requestAnimationFrame(tick);
      };
      tick();
    } catch (e) {
      stopMeter();
      verdict.textContent = `Could not open the microphone: ${e && e.name ? e.name : 'error'}`;
    }
  });
  const resetBtn = h('button', { type: 'button', class: 'btn small secondary' }, 'Reset to default');
  resetBtn.addEventListener('click', () => { resetNoiseThreshold(); slider.value = String(NOISE_THRESHOLD_DB); paintThreshold(); });
  const meter = out('', h('h3', null, 'Room loudness'),
    readout,
    h('div', { class: 'meter' }, fill, mark),
    h('div', { class: 'dbg-row' }, h('span', null, 'Noise threshold (marked)'), tLabel),
    slider, verdict,
    h('div', { class: 'btn-row' }, meterBtn, resetBtn));
  paintThreshold();

  // --- 3. Test recognition --------------------------------------------------
  const wordSel = h('select', { 'aria-label': 'Word to score against' },
    SOUNDS.flatMap((s) => s.words.map((w) => h('option', { value: w.id }, `${s.letter}  ${w.ta}  (${w.rom})`))));
  const recOut = h('div', { class: 'dbg-out' }, 'Press Test recognition and say the chosen word.');
  const recBtn = h('button', { type: 'button', class: 'btn small' }, 'Test recognition (4 s, ta-IN)');
  recBtn.addEventListener('click', async () => {
    if (!sup.recognition) { recOut.textContent = 'SpeechRecognition is not supported in this browser.'; return; }
    if (stream) { stopMeter(); meterBtn.textContent = 'Start meter'; } // free the mic first
    recBtn.disabled = true;
    recOut.textContent = 'Listening for 4 seconds…';
    const r = await listenOnce({ lang: 'ta-IN', ms: 4000 });
    recBtn.disabled = false;
    if (!alive) return;
    if (r.type === 'result') {
      const word = SOUNDS.flatMap((s) => s.words).find((w) => w.id === wordSel.value);
      const verdictText = score({ alternatives: r.alternatives, word });
      recOut.replaceChildren(
        h('table', { class: 'dbg-table' },
          h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'Transcript'), h('th', null, 'Confidence'))),
          h('tbody', null, r.alternatives.map((a, i) => h('tr', null,
            h('td', null, i + 1), h('td', null, a.transcript),
            h('td', null, a.confidence ? a.confidence.toFixed(3) : `${a.confidence} (unknown)`))))),
        h('p', null, 'scorer.score() for ', h('strong', null, word.ta), ': ', h('strong', { class: 'dbg-verdict' }, verdictText)));
    } else if (r.type === 'silence') recOut.textContent = 'No speech heard (silence).';
    else if (r.type === 'error') recOut.textContent = `Recognition error: ${r.error}`;
    else recOut.textContent = 'Cancelled.';
  });
  const rec = out('', h('h3', null, 'Test recognition'), h('label', { class: 'dbg-label' }, 'Score against: ', wordSel),
    h('div', { class: 'btn-row' }, recBtn), recOut);

  // --- 4. Voices ------------------------------------------------------------
  const voiceList = h('ul', { class: 'dbg-voices' });
  const voiceNote = h('div', { class: 'hint' }, '');
  let voices = [];
  const paintVoices = () => {
    voices = sup.tts ? window.speechSynthesis.getVoices() : [];
    const ta = voices.filter((v) => /^ta\b/i.test(v.lang));
    voiceNote.textContent = !sup.tts ? 'speechSynthesis not available.'
      : ta.length ? `${ta.length} Tamil (ta-IN) voice(s) found.` : `No Tamil voice found (${voices.length} voices total). The app will use recordings or the speech bubble.`;
    voiceList.replaceChildren(...voices.map((v) => h('li', { class: /^ta\b/i.test(v.lang) ? 'ta' : '' }, `${v.name} · ${v.lang}${v.default ? ' · default' : ''}${/^ta\b/i.test(v.lang) ? '  ← Tamil' : ''}`)));
  };
  if (sup.tts) {
    paintVoices();
    window.speechSynthesis.addEventListener('voiceschanged', paintVoices);
  } else paintVoices();
  const playBtn = h('button', { type: 'button', class: 'btn small' }, 'Play test phrase');
  playBtn.addEventListener('click', () => {
    if (!sup.tts) return;
    const u = new SpeechSynthesisUtterance(PHRASES.welcome.ta);
    const v = voices.find((x) => /^ta\b/i.test(x.lang));
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'ta-IN';
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
    voiceNote.textContent += v ? ` Playing with ${v.name}.` : ' No Tamil voice: using browser default (may be silent).';
  });
  const voiceCard = out('', h('h3', null, 'Speech synthesis voices'), voiceNote,
    h('div', { class: 'btn-row' }, playBtn), voiceList);

  // --- 5. Audio files -------------------------------------------------------
  const audioBox = h('div', null, 'Loading manifest…');
  loadManifest().then((listed) => {
    const spec = audioSpec();
    const have = spec.filter((f) => listed.has(f.file)).length;
    audioBox.replaceChildren(
      h('div', { class: 'dbg-row' }, h('span', null, 'Listed in manifest.json'), h('strong', { class: have ? 'ok' : '' }, `${have} of ${spec.length}`)),
      h('ul', { class: 'dbg-files' }, spec.map((f) => h('li', { class: listed.has(f.file) ? 'ok' : 'missing' },
        `${listed.has(f.file) ? '✓' : '✗'} ${f.file}`))));
  });
  const audioCard = out('', h('h3', null, 'Audio files'), audioBox);

  const node = h('div', { class: 'dbg' },
    h('h2', null, 'Setup check'),
    h('p', { class: 'range' }, 'Diagnostics for the microphone, speech recognition, voices and audio. Not part of practice.'),
    support, meter, rec, voiceCard, audioCard);

  return {
    node,
    cleanup() {
      alive = false;
      stopMeter();
      stopListening();
      try { window.speechSynthesis && window.speechSynthesis.removeEventListener('voiceschanged', paintVoices); } catch { /* ignore */ }
    },
  };
}

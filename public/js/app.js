// Screens and the practice state machine.
// Real mode and Demo mode share exactly the same pipeline: getOutcome() returns
// an answer, score() classifies it, handleOutcome() reacts to it.
import { SOUNDS, UI, LANGUAGES, ASK_KEYWORDS, PRACTICE, getSound } from './content.js';
import { score } from './scorer.js';
import * as store from './storage.js';
import { buildSetupCheck } from './debug.js';
import {
  getNoiseThreshold, echoGuard, detectSupport, setBubbleHandler,
  speak, speakText, stopSpeaking, checkRoomNoise, listenOnce, stopListening, preloadAudio,
} from './speech.js';

// ---- Tiny DOM helper -------------------------------------------------------
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
const $ = (id) => document.getElementById(id);

function btn(label, onClick, cls = '', extra = {}) {
  return h('button', { type: 'button', class: `btn ${cls}`, onclick: onClick, ...extra },
    label.ta, label.en ? h('small', null, label.en) : null);
}

// ---- State -----------------------------------------------------------------
const support = detectSupport();
const state = {
  demo: false,
  session: null,
  banners: new Map(),
  demoResolve: null,
  cleanup: null,
};

class Interrupt extends Error {
  constructor(kind) { super(kind); this.kind = kind; }
}

// ---- Banners ---------------------------------------------------------------
const ENV_MSG = {
  unsupported: {
    title: 'Use Google Chrome for voice',
    body: 'This browser has no speech recognition. Open the app in Google Chrome, or use Demo mode.',
  },
  insecure: {
    title: 'The microphone needs a secure page',
    body: 'Voice only works on http://localhost:3000 or an https:// address, not on a network IP address. Open http://localhost:3000, or use Demo mode.',
  },
  denied: {
    title: 'Microphone is blocked',
    body: 'Click the lock icon next to the address bar, set Microphone to Allow, then reload the page. Or use Demo mode.',
  },
  network: {
    title: 'Speech service unavailable, check internet',
    body: 'Chrome speech recognition needs an internet connection. Check it and try again, or use Demo mode.',
  },
  nomic: {
    title: 'No microphone found',
    body: 'Plug in or enable a microphone, or use Demo mode.',
  },
  unknown: {
    title: 'Voice input did not work',
    body: 'Try again, or use Demo mode.',
  },
};

function renderBanners() {
  const box = $('banners');
  box.replaceChildren();
  const list = [...state.banners.entries()];
  if (!store.isPersistent()) {
    list.push(['storage', { note: true, title: 'Saving is unavailable in this browser',
      body: 'Progress is kept in memory only and is lost when you close the tab.' }]);
  }
  for (const [key, b] of list) {
    box.append(h('div', { class: `banner ${b.note ? 'note' : ''}`, 'data-key': key },
      h('strong', null, b.title), b.body,
      !b.note && !state.demo
        ? h('div', { class: 'btn-row' }, btn({ ta: 'Demo mode', en: '' }, () => setDemo(true), 'small secondary'))
        : null));
  }
}

function setBanner(key) { state.banners.set(key, ENV_MSG[key]); renderBanners(); }
function clearVoiceBanners() {
  let changed = false;
  for (const k of ['denied', 'network', 'nomic', 'unknown']) changed = state.banners.delete(k) || changed;
  if (changed) renderBanners();
}

// ---- Demo mode -------------------------------------------------------------
const DEMO_ANSWERS = [
  { id: 'correct', label: 'Correct' },
  { id: 'close', label: 'Close' },
  { id: 'not_clear', label: 'Not clear' },
  { id: 'english', label: 'English word' },
  { id: 'silence', label: 'Silence' },
  { id: 'noisy', label: 'Noisy room' },
  { id: 'low', label: 'Low confidence' },
];

function simulate(kind, word) {
  const alt = (transcript, confidence) => ({ kind: 'alts', alternatives: [{ transcript, confidence }] });
  switch (kind) {
    case 'correct': return alt(word.ta, 0.92);
    case 'close': return alt(word.close[0], 0.85);
    case 'not_clear': return alt('அம்மா', 0.8);
    case 'english': return alt(word.english[0], 0.9);
    case 'low': return alt(word.close[0], 0.2);
    case 'silence': return { kind: 'silence' };
    case 'noisy': return { kind: 'noisy' };
    default: return { kind: 'silence' };
  }
}

function setDemoEnabled(on) {
  document.querySelectorAll('#demo-buttons button').forEach((b) => { b.disabled = !on; });
}

function initDemoPanel() {
  const box = $('demo-buttons');
  for (const a of DEMO_ANSWERS) {
    box.append(h('button', {
      type: 'button', class: 'btn', 'data-demo': a.id, disabled: true,
      onclick: () => { if (state.demoResolve) state.demoResolve(a.id); },
    }, a.label));
  }
}

function setDemo(on) {
  state.demo = on;
  $('demo-toggle').checked = on;
  $('demo-panel').hidden = !on;
  $('demo-ribbon').hidden = !on;
  document.body.classList.toggle('demo', on);
  renderBanners();
  if (document.querySelector('.parent')) goParent();
}

// ---- Session plumbing ------------------------------------------------------
function waitFor(s, register) {
  return new Promise((resolve) => {
    const fn = (v) => { s.waiters.delete(fn); resolve(v); };
    s.waiters.add(fn);
    register(fn);
  });
}
function releaseWaiters(s) { for (const fn of [...s.waiters]) fn(null); }

function guard(s) {
  if (s.dead) throw new Interrupt('abort');
  if (s.cmd) { const c = s.cmd; s.cmd = null; throw new Interrupt(c); }
}

function interrupt(s, cmd) {
  if (!s || s.dead) return;
  s.cmd = cmd;
  stopSpeaking();
  stopListening();
  releaseWaiters(s);
}

function stopEverything() {
  if (state.cleanup) { try { state.cleanup(); } catch { /* ignore */ } state.cleanup = null; }
  const s = state.session;
  if (s) { s.dead = true; releaseWaiters(s); }
  state.session = null;
  state.demoResolve = null;
  setDemoEnabled(false);
  stopSpeaking();
  stopListening();
}

// ---- Screens: home ---------------------------------------------------------
function show(...nodes) {
  const main = $('screen');
  main.replaceChildren(...nodes);
  window.scrollTo(0, 0);
}

function goHome({ greet = true } = {}) {
  stopEverything();
  show(h('section', { class: 'home' },
    h('p', { class: 'hello' }, 'வணக்கம்! என்ன சவுண்ட் பிராக்டீஸ் பண்ணலாம்?',
      h('small', null, 'Hello! Which sound shall we practise?')),
    h('div', { class: 'btn-row' },
      btn({ ta: '🔊', en: 'Hear again' }, () => { stopSpeaking(); speak('welcome', {}).catch(() => {}); }, 'small secondary',
        { 'aria-label': 'Hear the welcome again' })),
    h('div', { class: 'sound-grid' },
      SOUNDS.map((snd) => h('button', {
        type: 'button', class: 'sound-btn', 'data-sound': snd.id,
        onclick: () => startPractice(snd.id),
      }, h('span', { class: 'letter' }, snd.letter), h('span', { class: 'rom' }, snd.rom)))),
    h('div', { class: 'lang-picker', role: 'group', 'aria-label': 'Language' },
      LANGUAGES.map((l) => h('button', {
        type: 'button', class: `lang ${l.enabled ? 'on' : ''}`, disabled: !l.enabled,
        'aria-pressed': l.enabled ? 'true' : 'false',
      }, l.label, h('small', null, l.enabled ? l.en : `${l.en} · Coming soon`)))),
    h('div', { class: 'btn-row' }, btn(UI.parent, goParent, 'secondary')),
  ));
  if (greet) speak('welcome', {}).catch(() => {});
}

// ---- Screens: practice -----------------------------------------------------
const STATUS = {
  speaking: ['🔊', 'கேளு…', 'Listen'],
  checking: ['🎧', 'சத்தம் பாக்குறேன்…', 'Checking the room'],
  listening: ['🎤', 'இப்போ சொல்லு!', 'Your turn'],
  noisy: ['🔇', 'ரொம்ப சத்தம்', 'Too noisy'],
  correct: ['⭐', 'சூப்பர்!', 'Super!'],
  close: ['🟡', 'கிட்டத்தட்ட', 'Almost'],
  not_clear: ['⚪', 'இன்னொரு தடவை', 'Once more'],
};

let ui = null; // refs for the current practice screen

function setStatus(kind, { demo = false, extra = null } = {}) {
  if (!ui) return;
  const [icon, ta, en] = STATUS[kind];
  ui.status.dataset.phase = kind;
  try { ui.status.scrollIntoView({ block: 'nearest' }); } catch { /* ignore */ }
  ui.status.replaceChildren(
    h('div', { class: `circle ${kind}`, 'aria-hidden': 'true' }, icon),
    h('div', { class: 'status-label' }, ta, h('small', null, demo && kind === 'listening' ? 'Demo: pick an answer below' : en)),
    ...(extra ? [extra] : []),
  );
}

function setDots(s) {
  if (!ui) return;
  ui.dots.replaceChildren(...Array.from({ length: PRACTICE.maxCountedTries }, (_, i) =>
    h('span', { class: `dot ${s.tryResults[i] || ''}` })));
}

function renderPractice(s, word) {
  ui = {
    status: h('div', { class: 'status', 'aria-live': 'polite' }),
    dots: h('div', { class: 'dots', 'aria-label': 'Tries' }),
  };
  show(h('section', { class: 'practice' },
    h('div', { class: 'progress' }, `${s.sound.letter} · ${s.idx + 1} / ${s.words.length}`),
    h('div', { class: 'emoji', role: 'img', 'aria-label': word.en }, word.emoji),
    h('div', { class: 'word-ta' }, word.ta),
    h('div', { class: 'word-sub' }, `${word.rom} · ${word.en}`),
    ui.dots,
    ui.status,
    h('div', { class: 'cmds' },
      btn(UI.repeat, () => interrupt(s, 'repeat'), 'small secondary'),
      btn(UI.next, () => interrupt(s, 'next'), 'small secondary'),
      btn(UI.stop, () => interrupt(s, 'stop'), 'small secondary')),
  ));
  setDots(s);
}

function startPractice(soundId) {
  stopEverything();
  const sound = getSound(soundId);
  const s = {
    sid: `S${Date.now()}`, sound, words: sound.words.slice(0, PRACTICE.wordsPerSession),
    idx: 0, results: [], cmd: null, dead: false, waiters: new Set(),
    tries: 0, lowConf: 0, tryResults: [],
  };
  state.session = s;
  runSession(s).catch((err) => {
    if (err instanceof Interrupt) {
      if (err.kind === 'stop') goHome();
      return;
    }
    console.error(err);
    state.banners.set('unknown', { title: 'Something went wrong', body: 'Going back to the home screen.' });
    goHome({ greet: false });
    renderBanners();
  });
}

async function runSession(s) {
  for (; s.idx < s.words.length; s.idx++) {
    const res = await runWord(s, s.words[s.idx]);
    s.results.push({ word: s.words[s.idx], ...res });
  }
  await showSummary(s);
}

async function runWord(s, word) {
  s.tries = 0;
  s.lowConf = 0;
  s.tryResults = [];
  renderPractice(s, word);
  let needPrompt = true;
  for (;;) {
    try {
      if (needPrompt) {
        setStatus('speaking');
        await speak('say_word', { word });
        guard(s);
        needPrompt = false;
      }
      const outcome = await getOutcome(s, word);
      guard(s);
      const done = await handleOutcome(s, word, outcome);
      guard(s);
      if (done) return done;
    } catch (e) {
      if (!(e instanceof Interrupt)) throw e;
      if (e.kind === 'next') return { result: 'skipped', tries: s.tries };
      if (e.kind === 'repeat') { needPrompt = true; continue; }
      throw e; // stop / abort
    }
  }
}

// Returns one of: {kind:'alts', alternatives} | {kind:'silence'} | {kind:'noisy'} | {kind:'retry'}
async function getOutcome(s, word) {
  if (state.demo) {
    setStatus('listening', { demo: true });
    const pick = await waitFor(s, (fn) => { state.demoResolve = fn; setDemoEnabled(true); });
    state.demoResolve = null;
    setDemoEnabled(false);
    guard(s);
    return pick ? simulate(pick, word) : { kind: 'retry' };
  }

  if (!support.secure || !support.mic) return envError(s, 'insecure');
  if (!support.recognition) return envError(s, 'unsupported');

  // 1. Echo guard, then noise check (mic opened then released before recognition starts).
  setStatus('checking');
  await echoGuard();
  guard(s);
  const noise = await checkRoomNoise();
  guard(s);
  if (noise.error) return envError(s, noise.error);
  if (noise.db > getNoiseThreshold()) return { kind: 'noisy' };

  // 2. Listen (4 s window; only speech inside it is scored).
  setStatus('listening');
  const r = await listenOnce({ lang: 'ta-IN', ms: PRACTICE.listenMs });
  guard(s);
  if (r.type === 'result') { clearVoiceBanners(); return { kind: 'alts', alternatives: r.alternatives }; }
  if (r.type === 'silence') { clearVoiceBanners(); return { kind: 'silence' }; }
  if (r.type === 'error') return envError(s, r.error);
  return { kind: 'retry' };
}

async function envError(s, code) {
  const msg = ENV_MSG[code] || ENV_MSG.unknown;
  setBanner(ENV_MSG[code] ? code : 'unknown');
  const panel = h('div', { class: 'confirm-box' },
    h('p', null, h('strong', null, msg.title)),
    h('p', null, msg.body),
    h('div', { class: 'btn-row' },
      btn({ ta: 'மறுபடி', en: 'Try again' }, () => panelDone('retry'), 'small'),
      btn({ ta: 'Demo mode', en: '' }, () => panelDone('demo'), 'small secondary')));
  let panelDone = () => {};
  ui.status.replaceChildren(panel);
  const choice = await waitFor(s, (fn) => { panelDone = fn; });
  guard(s);
  if (choice === 'demo') setDemo(true);
  return { kind: 'retry' };
}

async function handleOutcome(s, word, outcome) {
  let out;
  if (outcome.kind === 'alts') out = score({ alternatives: outcome.alternatives, word });
  else out = outcome.kind;

  if (out !== 'low_confidence') s.lowConf = 0;

  switch (out) {
    case 'command:next': throw new Interrupt('next');
    case 'command:repeat': throw new Interrupt('repeat');
    case 'command:stop': throw new Interrupt('stop');

    case 'retry':
      return null;

    case 'noisy': {
      // Never scored, never counted.
      let tryNow = () => {};
      const tapped = waitFor(s, (fn) => { tryNow = fn; });
      setStatus('noisy', { extra: btn(UI.tryNow, () => tryNow('go'), '') });
      await speak('noisy', {});
      guard(s);
      await tapped;
      guard(s);
      return null;
    }

    case 'silence':
      setStatus('speaking');
      await speak('silence', {});
      return null;

    case 'english':
      // Does not count as a try.
      setStatus('speaking');
      await speak('english', { word });
      return null;

    case 'low_confidence': {
      s.lowConf++;
      if (s.lowConf < 2) {
        setStatus('speaking');
        await speak('not_clear', {});
        return null;
      }
      s.lowConf = 0;
      return parentConfirm(s, word);
    }

    case 'correct':
      return countedTry(s, word, 'correct');
    case 'close':
    case 'not_clear':
      return countedTry(s, word, out);
    default:
      return null;
  }
}

async function parentConfirm(s, word) {
  let choose = () => {};
  ui.status.replaceChildren(h('div', { class: 'confirm-box' },
    h('p', null, 'Parent: did your child say it?'),
    h('div', { class: 'btn-row' },
      btn(UI.sonnaSari, () => choose('sari'), ''),
      btn(UI.marubadi, () => choose('again'), 'secondary'))));
  const choice = await waitFor(s, (fn) => { choose = fn; });
  guard(s);
  if (choice === 'sari') return countedTry(s, word, 'correct', { overridden: true });
  setStatus('speaking');
  await speak('not_clear', {});
  return null;
}

async function countedTry(s, word, result, { overridden = false } = {}) {
  s.tries++;
  s.tryResults.push(result);
  store.addAttempt({ sid: s.sid, sound: s.sound.id, wordId: word.id, tryNo: s.tries, result, overridden });
  setDots(s);
  setStatus(result);

  if (result === 'correct') {
    await speak('correct', {});
    return { result: 'correct', tries: s.tries };
  }
  if (s.tries >= PRACTICE.maxCountedTries) {
    await speak('move_on', {});
    return { result: 'not_correct', tries: s.tries };
  }
  if (result === 'close') {
    await speak('close', { sound: s.sound });
    guard(s);
    await speak('word', { word }, { slow: true });
  } else {
    await speak('not_clear', {});
    guard(s);
    await speak('word', { word });
  }
  return null;
}

// ---- Screens: summary ------------------------------------------------------
function badgeFor(r) {
  if (r.result === 'correct') return h('span', { class: 'badge correct', 'aria-label': 'correct' }, '⭐');
  if (r.result === 'skipped') return h('span', { class: 'badge skipped', 'aria-label': 'skipped' }, '');
  return h('span', { class: 'badge', 'aria-label': 'practise more' }, '');
}

async function showSummary(s) {
  const countEl = h('span', null, '');
  const list = h('ul', { class: 'result-list' });
  const draw = () => {
    list.replaceChildren(...s.results.map((r, i) => h('li', null,
      h('button', {
        type: 'button', class: 'result-row', 'data-i': i,
        onclick: () => {
          const makeCorrect = r.result !== 'correct';
          r.result = makeCorrect ? 'correct' : 'not_correct';
          store.overrideWord(s.sid, s.sound.id, r.word.id, makeCorrect);
          draw();
        },
      },
      h('span', { class: 'e' }, r.word.emoji),
      h('span', { class: 'w' }, r.word.ta, h('small', null, `${r.word.rom} · ${r.word.en}`)),
      h('span', { class: 't' }, r.result === 'skipped' ? 'skipped' : `${r.tries} ${r.tries === 1 ? 'try' : 'tries'}`),
      badgeFor(r)))));
    const n = s.results.filter((r) => r.result === 'correct').length;
    countEl.textContent = `இன்னிக்கு ${s.results.length}-ல ${n} சரி! (${n} of ${s.results.length})`;
  };
  draw();
  ui = null;
  show(h('section', { class: 'summary' },
    h('h2', null, countEl),
    h('p', { class: 'sub' }, `${s.sound.letter} (${s.sound.rom}) · Today's practice`),
    list,
    h('p', { class: 'hint' }, 'Parent: tap a result to switch between correct and not correct.'),
    h('div', { class: 'btn-row' },
      btn({ ta: 'மறுபடி', en: 'Practise again' }, () => startPractice(s.sound.id)),
      btn(UI.home, () => goHome(), 'secondary'),
      btn(UI.parent, goParent, 'secondary')),
  ));

  const n = s.results.filter((r) => r.result === 'correct').length;
  await speak('summary', { n });
  if (s.dead) return;
  const stats = store.computeStats(store.getAttempts());
  const weak = store.weakestSound(stats);
  if (weak && stats[weak].pct < 100) await speak('summary_focus', { sound: getSound(weak) });
}

// ---- Screens: parent -------------------------------------------------------
const fmtDate = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
function weekRange() {
  const end = new Date();
  const start = new Date(end.getTime() - 6 * 24 * 60 * 60 * 1000);
  return `${fmtDate(start)} – ${fmtDate(end)}`;
}

function buildReport() {
  const stats = store.computeStats(store.getAttempts());
  const weak = store.weakestSound(stats);
  const lines = ['Thambi Enna Solludhu? - weekly practice report', `Dates: ${weekRange()}`, ''];
  for (const snd of SOUNDS) {
    const st = stats[snd.id];
    lines.push(`${snd.letter} (${snd.rom}): ${st.tried} words tried, ${st.first} correct on first try, ${st.retry} correct after retry, ${st.pct}%`);
  }
  lines.push('');
  lines.push(weak
    ? `Needs the most practice: ${getSound(weak).letter} (${getSound(weak).rom}) at ${stats[weak].pct}%`
    : 'No practice recorded this week.');
  lines.push('Practice only, not a diagnosis. Supports therapy; does not replace a therapist.');
  return lines.join('\n');
}

function summaryTexts(kind, soundId) {
  const stats = store.computeStats(store.getAttempts());
  const weak = store.weakestSound(stats);
  if (kind === 'sound') {
    const snd = getSound(soundId);
    const st = stats[soundId];
    return {
      en: `${snd.rom}: ${st.tried} words tried this week, ${st.first} correct on the first try, ${st.retry} correct after a retry, ${st.pct} percent.`,
      ta: `${snd.letter} சவுண்ட்: இந்த வாரம் ${st.tried} வார்த்தை, முதல் தடவையிலேயே ${st.first} சரி, மறுபடி சொல்லி ${st.retry} சரி, ${st.pct} சதவீதம்.`,
    };
  }
  const en = SOUNDS.map((x) => `${x.rom} ${stats[x.id].pct} percent`).join(', ');
  const ta = SOUNDS.map((x) => `${x.letter} ${stats[x.id].pct} சதவீதம்`).join(', ');
  return {
    en: `This week: ${en}.${weak ? ` ${getSound(weak).rom} needs the most practice.` : ''}`,
    ta: `இந்த வாரம்: ${ta}.${weak ? ` ${getSound(weak).letter} சவுண்டுக்கு இன்னும் பிராக்டீஸ் வேணும்.` : ''}`,
  };
}

export function parseIntent(transcript) {
  const text = String(transcript || '').toLowerCase();
  const tokens = text.split(/[^a-z]+/).filter(Boolean);
  for (const [id, keys] of Object.entries(ASK_KEYWORDS.sounds)) {
    const hit = keys.some((k) => (/^[a-z]+$/.test(k) ? tokens.includes(k) : text.includes(k)));
    if (hit) return { type: 'sound', id };
  }
  if (ASK_KEYWORDS.week.some((k) => tokens.includes(k) || text.includes(k))) return { type: 'week' };
  return { type: 'unknown' };
}

function goParent() {
  stopEverything();
  ui = null;
  const stats = store.computeStats(store.getAttempts());
  const weak = store.weakestSound(stats);
  const answer = h('div', { class: 'answer-box', hidden: true, 'aria-live': 'polite' });
  const tbody = h('tbody', null, SOUNDS.map((snd) => {
    const st = stats[snd.id];
    return h('tr', { class: snd.id === weak ? 'weak' : '', 'data-sound': snd.id },
      h('td', { class: 'letter-cell' }, snd.letter, ' ', h('small', null, snd.rom)),
      h('td', null, st.tried), h('td', null, st.first), h('td', null, st.retry), h('td', null, `${st.pct}%`));
  }));
  const tableWrap = h('div', { class: 'table-wrap', id: 'week-table' },
    h('table', null,
      h('thead', null, h('tr', null,
        h('th', null, 'Sound'), h('th', null, 'Words tried'), h('th', null, '1st try ✓'),
        h('th', null, 'After retry ✓'), h('th', null, '% correct'))),
      tbody));

  const shareLabel = { ta: 'பகிர்', en: 'Share with therapist' };
  const shareBtn = btn(shareLabel, async () => {
    const text = buildReport();
    try {
      if (navigator.share) { await navigator.share({ title: 'Weekly practice report', text }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    let copied = false;
    try { await navigator.clipboard.writeText(text); copied = true; } catch { /* try fallback */ }
    if (!copied) {
      try {
        const ta = h('textarea', { style: 'position:fixed;opacity:0' }, text);
        document.body.append(ta); ta.select(); copied = document.execCommand('copy'); ta.remove();
      } catch { /* ignore */ }
    }
    if (copied) {
      shareBtn.firstChild.textContent = 'Copied';
      setTimeout(() => { shareBtn.firstChild.textContent = shareLabel.ta; }, 2000);
    } else {
      answer.hidden = false;
      answer.replaceChildren(h('pre', { style: 'white-space:pre-wrap;margin:0' }, text));
    }
  }, 'secondary');

  let resetArmed = false;
  const resetBtn = btn({ ta: 'அழி', en: 'Reset data' }, () => {
    if (!resetArmed) {
      resetArmed = true;
      resetBtn.querySelector('small').textContent = 'Tap again to confirm';
      setTimeout(() => { resetArmed = false; resetBtn.querySelector('small').textContent = 'Reset data'; }, 3500);
      return;
    }
    store.resetData();
    goParent();
  }, 'secondary');

  const showAnswer = async (transcript) => {
    const intent = parseIntent(transcript);
    answer.hidden = false;
    let texts;
    if (intent.type === 'week') {
      texts = summaryTexts('week');
      highlight(tableWrap);
    } else if (intent.type === 'sound') {
      texts = summaryTexts('sound', intent.id);
      highlight(tbody.querySelector(`[data-sound="${intent.id}"]`));
    } else {
      texts = { en: "Sorry, I didn't understand. Here is this week's table.", ta: 'புரியல. இதோ இந்த வார அட்டவணை.' };
      highlight(tableWrap);
    }
    answer.replaceChildren(h('div', null, texts.en), h('div', { style: 'margin-top:6px' }, texts.ta));
    await speakText(texts);
  };

  const askStatus = h('div', { class: 'hint' }, '');
  const askBtn = btn({ ta: 'குரலில் கேளு', en: 'Ask by voice' }, async () => {
    stopSpeaking();
    if (state.demo) {
      askStatus.textContent = 'Demo mode: choose a question below.';
      return;
    }
    if (!support.secure || !support.mic) { setBanner('insecure'); return; }
    if (!support.recognition) { setBanner('unsupported'); return; }
    askStatus.textContent = 'Listening… try: "How was the week?" or "How is ra?"';
    const r = await listenOnce({ lang: 'en-IN', ms: 5000 });
    if (r.type === 'result') {
      clearVoiceBanners();
      const heard = r.alternatives.map((a) => a.transcript).join(' ');
      askStatus.textContent = `Heard: "${r.alternatives[0].transcript}"`;
      await showAnswer(heard);
    } else if (r.type === 'error') {
      askStatus.textContent = '';
      setBanner(ENV_MSG[r.error] ? r.error : 'unknown');
    } else if (r.type === 'silence') {
      askStatus.textContent = "I didn't hear anything.";
      await showAnswer('');
    } else {
      askStatus.textContent = '';
    }
  });

  const demoChips = state.demo
    ? h('div', { class: 'chips' },
      [['How was the week?', 'how was the week'], ['How is ra?', 'how is ra'], ['Something else', 'blah']]
        .map(([label, t]) => btn({ ta: label, en: '' }, () => { askStatus.textContent = `Demo question: "${t}"`; showAnswer(t); }, 'small secondary')))
    : null;

  show(h('section', { class: 'parent' },
    h('h2', null, 'பெற்றோர் பக்கம்'),
    h('p', { class: 'range' }, `Parent · last 7 days · ${weekRange()}`),
    tableWrap,
    h('div', { class: 'btn-row' }, askBtn, shareBtn, resetBtn),
    askStatus, demoChips, answer,
    h('div', { class: 'btn-row' }, btn(UI.home, () => goHome(), ''))));
}

function highlight(el) {
  if (!el) return;
  const cls = el.tagName === 'TR' ? 'hl' : 'highlight';
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 3500);
}

// ---- Screens: setup check (?debug=1) ---------------------------------------
function goDebug() {
  stopEverything();
  ui = null;
  const { node, cleanup } = buildSetupCheck(h);
  state.cleanup = cleanup;
  show(node, h('div', { class: 'btn-row' }, btn(UI.home, () => goHome(), '')));
}

// ---- Init ------------------------------------------------------------------
function init() {
  setBubbleHandler((b) => {
    const el = $('bubble');
    if (!b) { el.hidden = true; el.replaceChildren(); return; }
    el.replaceChildren(h('div', { class: 'ta' }, b.ta), h('div', { class: 'rom' }, b.rom));
    el.hidden = false;
  });
  initDemoPanel();
  try {
    const dock = $('dock');
    const setH = () => document.documentElement.style.setProperty('--dock-h', `${dock.offsetHeight}px`);
    setH();
    if (window.ResizeObserver) new ResizeObserver(setH).observe(dock);
  } catch { /* ignore */ }
  store.ensureSeeded();

  if (!support.secure || !support.mic) setBanner('insecure');
  else if (!support.recognition) setBanner('unsupported');
  else renderBanners();

  $('demo-toggle').addEventListener('change', (e) => setDemo(e.target.checked));
  $('brand').addEventListener('click', () => goHome());
  if (new URLSearchParams(location.search).get('demo') === '1') setDemo(true);
  if (new URLSearchParams(location.search).get('debug') === '1') goDebug();
  else goHome();
  preloadAudio().catch(() => {});
}

try {
  init();
} catch (e) {
  console.error(e);
  $('screen').textContent = 'Something went wrong. Please reload the page.';
}

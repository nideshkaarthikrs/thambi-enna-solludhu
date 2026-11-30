// localStorage wrapper. Every read/write is in try/catch; if localStorage is
// unavailable everything falls back to an in-memory object.
import { SOUNDS } from './content.js';

const KEY = 'tes.v1.attempts';
const DAY = 24 * 60 * 60 * 1000;

let persistent = true;
const memory = new Map();

function probe() {
  try {
    const k = '__tes_probe__';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    persistent = true;
  } catch {
    persistent = false;
  }
}
probe();

export function isPersistent() { return persistent; }

function rawGet(key) {
  if (persistent) {
    try { return window.localStorage.getItem(key); } catch { persistent = false; }
  }
  return memory.has(key) ? memory.get(key) : null;
}
function rawSet(key, value) {
  if (persistent) {
    try { window.localStorage.setItem(key, value); return; } catch { persistent = false; }
  }
  memory.set(key, value);
}
function rawRemove(key) {
  memory.delete(key);
  try { window.localStorage.removeItem(key); } catch { /* ignore */ }
}

export function loadAttempts() {
  try {
    const raw = rawGet(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

function saveAttempts(list) { rawSet(KEY, JSON.stringify(list)); }

export function getAttempts() { return loadAttempts() || []; }

export function addAttempt({ sid, sound, wordId, tryNo, result, overridden = false }) {
  const list = getAttempts();
  list.push({ ts: Date.now(), sid, sound, wordId, tryNo, result, overridden });
  saveAttempts(list);
}

// Parent override: set the final outcome of one word in one session.
export function overrideWord(sid, sound, wordId, isCorrect) {
  const list = getAttempts();
  const mine = list.filter((a) => a.sid === sid && a.wordId === wordId);
  if (!mine.length) {
    // Skipped word: only a "correct" override creates a record.
    if (isCorrect) {
      list.push({ ts: Date.now(), sid, sound, wordId, tryNo: 1, result: 'correct', overridden: true });
      saveAttempts(list);
    }
    return;
  }
  if (isCorrect) {
    const last = mine[mine.length - 1];
    last.result = 'correct';
    last.overridden = true;
  } else {
    // Not correct: any attempt marked correct becomes not_clear.
    for (const a of mine) {
      if (a.result === 'correct') { a.result = 'not_clear'; a.overridden = true; }
    }
  }
  saveAttempts(list);
}

// ---- Seed data -----------------------------------------------------------
// Deterministic pseudo-random so the sample looks the same every time.
function rng(seed) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

export function buildSeed(now = Date.now()) {
  const rand = rng(42);
  // Chance a word is correct on a given try, per sound. ர is the weakest.
  const skill = { ka: 0.4, la: 0.22, ra: 0.08 };
  const out = [];
  for (let d = 6; d >= 0; d--) {
    for (const sound of SOUNDS) {
      // Skip some sound/day combos so it looks like real, uneven practice.
      if (sound.id === 'la' && (d === 5 || d === 2)) continue;
      if (sound.id === 'ka' && d === 4) continue;
      const sid = `seed-${d}-${sound.id}`;
      let t = now - d * DAY - 2 * 60 * 60 * 1000 + SOUNDS.indexOf(sound) * 10 * 60 * 1000;
      for (const w of sound.words) {
        let tryNo = 1;
        // Slight improvement towards today.
        const p = Math.min(0.95, skill[sound.id] + (6 - d) * 0.015);
        while (tryNo <= 3) {
          const ok = rand() < p + (tryNo - 1) * 0.03;
          const result = ok ? 'correct' : rand() < 0.5 ? 'close' : 'not_clear';
          out.push({ ts: t, sid, sound: sound.id, wordId: w.id, tryNo, result, overridden: false });
          t += 20000;
          if (ok) break;
          tryNo++;
        }
      }
    }
  }
  return out;
}

export function ensureSeeded() {
  if (loadAttempts() === null) saveAttempts(buildSeed());
}

export function resetData() {
  rawRemove(KEY);
  saveAttempts(buildSeed());
}

// ---- Stats ---------------------------------------------------------------
// Per sound over the last `days` days: words tried, correct on first try,
// correct after retry, percentage correct.
export function computeStats(attempts, now = Date.now(), days = 7) {
  const since = now - days * DAY;
  const groups = new Map();
  for (const a of attempts) {
    if (a.ts < since) continue;
    const key = `${a.sid || new Date(a.ts).toDateString()}|${a.wordId}`;
    if (!groups.has(key)) groups.set(key, { sound: a.sound, list: [] });
    groups.get(key).list.push(a);
  }
  const stats = {};
  for (const s of SOUNDS) stats[s.id] = { tried: 0, first: 0, retry: 0, pct: 0 };
  for (const g of groups.values()) {
    const st = stats[g.sound];
    if (!st) continue;
    st.tried++;
    g.list.sort((x, y) => x.tryNo - y.tryNo);
    const first = g.list.find((a) => a.tryNo === 1);
    if (first && first.result === 'correct') st.first++;
    else if (g.list.some((a) => a.result === 'correct')) st.retry++;
  }
  for (const s of SOUNDS) {
    const st = stats[s.id];
    st.pct = st.tried ? Math.round(((st.first + st.retry) / st.tried) * 100) : 0;
  }
  return stats;
}

export function weakestSound(stats) {
  let worst = null;
  for (const s of SOUNDS) {
    const st = stats[s.id];
    if (!st.tried) continue;
    if (!worst || st.pct < stats[worst].pct) worst = s.id;
  }
  return worst;
}

// ---- Small settings (e.g. noise threshold) ---------------------------------
export function getSetting(name, fallback) {
  try {
    const raw = rawGet(`tes.v1.${name}`);
    if (raw === null) return fallback;
    const v = JSON.parse(raw);
    return v === null || v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}
export function setSetting(name, value) { rawSet(`tes.v1.${name}`, JSON.stringify(value)); }
export function clearSetting(name) { rawRemove(`tes.v1.${name}`); }

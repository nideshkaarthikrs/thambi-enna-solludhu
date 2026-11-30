// Pure matching logic. No browser APIs, so it runs in Node tests too.
import { COMMANDS } from './content.js';

// Zero-width characters: ZWSP, ZWNJ, ZWJ, word joiner, BOM.
const ZERO_WIDTH = /[​-‍⁠﻿]/g;
// Keep letters, combining marks (Tamil vowel signs, virama) and digits only.
const NOT_WORD = /[^\p{L}\p{M}\p{N}]/gu;

export function normalize(text) {
  return String(text ?? '')
    .normalize('NFC')
    .replace(ZERO_WIDTH, '')
    .replace(NOT_WORD, '')
    .toLowerCase();
}

// Levenshtein distance over Unicode code points.
export function levenshtein(a, b) {
  const x = Array.from(a);
  const y = Array.from(b);
  if (!x.length) return y.length;
  if (!y.length) return x.length;
  let prev = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[y.length];
}

const normSet = (list) => new Set((list || []).map(normalize).filter(Boolean));

// Chrome often reports confidence 0 (unknown). Treat 0 / missing / NaN as unknown.
function realConfidence(c) {
  return typeof c === 'number' && Number.isFinite(c) && c > 0 ? c : null;
}

/**
 * @param {{alternatives: {transcript: string, confidence?: number}[],
 *          word: {ta: string, accepted?: string[], close?: string[], english?: string[]},
 *          lowConfidenceThreshold?: number}} input
 * @returns {'correct'|'close'|'not_clear'|'english'|'low_confidence'|
 *           'command:next'|'command:repeat'|'command:stop'}
 */
export function score({ alternatives, word, lowConfidenceThreshold = 0.5 }) {
  const alts = (alternatives || [])
    .map((a) => ({ t: normalize(a && a.transcript), c: realConfidence(a && a.confidence) }))
    .filter((a) => a.t);
  if (!alts.length) return 'not_clear';

  // 1. Commands.
  for (const name of ['next', 'repeat', 'stop']) {
    const set = normSet(COMMANDS[name]);
    if (alts.some((a) => set.has(a.t))) return `command:${name}`;
  }

  // 2. Accepted forms (the word itself plus accepted variants) -> correct.
  const accepted = normSet([word.ta, ...(word.accepted || [])]);
  if (alts.some((a) => accepted.has(a.t))) return 'correct';

  // Low confidence only applies when no alternative is an exact accepted match.
  const known = alts.filter((a) => a.c !== null);
  if (known.length && Math.max(...known.map((a) => a.c)) < lowConfidenceThreshold) {
    return 'low_confidence';
  }

  // 3. English equivalents (never counts as correct).
  const english = normSet(word.english);
  if (alts.some((a) => english.has(a.t))) return 'english';

  // 4. Close variants, or edit distance 1 from any accepted form.
  const close = normSet(word.close);
  if (alts.some((a) => close.has(a.t))) return 'close';
  for (const a of alts) {
    for (const form of accepted) {
      if (levenshtein(a.t, form) === 1) return 'close';
    }
  }

  return 'not_clear';
}

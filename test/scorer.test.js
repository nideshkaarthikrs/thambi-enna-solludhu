import { test } from 'node:test';
import assert from 'node:assert/strict';
import { score, normalize, levenshtein } from '../public/js/scorer.js';
import { getWord, SOUNDS } from '../public/js/content.js';

const karadi = getWord('karadi');
const rayil = getWord('rayil');
const alt = (transcript, confidence = 0) => ({ transcript, confidence });
const run = (word, ...alts) => score({ alternatives: alts, word });

test('exact word is correct', () => {
  assert.equal(run(karadi, alt('கரடி', 0.9)), 'correct');
});

test('accepted variants are correct (ரெயில், காக்கை, கண்ணு, ராசா, ரோசா)', () => {
  assert.equal(run(rayil, alt('ரெயில்')), 'correct');
  assert.equal(run(getWord('kaakkaa'), alt('காக்கை')), 'correct');
  assert.equal(run(getWord('kan'), alt('கண்ணு')), 'correct');
  assert.equal(run(getWord('raajaa'), alt('ராசா')), 'correct');
  assert.equal(run(getWord('rojaa'), alt('ரோசா')), 'correct');
});

test('listed close variants are close', () => {
  assert.equal(run(karadi, alt('கலடி')), 'close');
  assert.equal(run(karadi, alt('கயடி')), 'close');
  assert.equal(run(rayil, alt('லயில்')), 'close');
});

test('edit distance 1 from an accepted form is close', () => {
  assert.equal(run(karadi, alt('கரடீ')), 'close');
  assert.equal(run(getWord('malai'), alt('மலைய')), 'close');
});

test('unrelated speech is not_clear', () => {
  assert.equal(run(karadi, alt('பூனை')), 'not_clear');
  assert.equal(run(karadi, alt('')), 'not_clear');
  assert.equal(score({ alternatives: [], word: karadi }), 'not_clear');
});

test('English equivalent is english and never correct', () => {
  assert.equal(run(karadi, alt('bear', 0.95)), 'english');
  assert.equal(run(getWord('paal'), alt('Milk')), 'english');
  assert.notEqual(run(getWord('maram'), alt('tree')), 'correct');
});

test('commands are recognised in English and Tamil', () => {
  assert.equal(run(karadi, alt('next')), 'command:next');
  assert.equal(run(karadi, alt('அடுத்தது')), 'command:next');
  assert.equal(run(karadi, alt('repeat')), 'command:repeat');
  assert.equal(run(karadi, alt('மறுபடி')), 'command:repeat');
  assert.equal(run(karadi, alt('stop')), 'command:stop');
  assert.equal(run(karadi, alt('நிறுத்து')), 'command:stop');
});

test('every alternative is checked, not just the first', () => {
  assert.equal(run(karadi, alt('பூனை'), alt('கலடி'), alt('கரடி')), 'correct');
  assert.equal(run(karadi, alt('பூனை'), alt('next')), 'command:next');
});

test('normalisation: spaces, punctuation, zero-width, case, NFC', () => {
  assert.equal(normalize(' க ர டி! '), 'கரடி');
  assert.equal(normalize('க​ரடி'), 'கரடி');
  assert.equal(normalize('  BeAr. '), 'bear');
  assert.equal(normalize('கொ'), normalize('கொ'));
  assert.equal(run(karadi, alt(' கரடி. ')), 'correct');
  assert.equal(run(karadi, alt('க ரடி')), 'correct');
});

test('confidence 0 or missing means unknown, not low', () => {
  assert.equal(run(karadi, alt('கலடி', 0)), 'close');
  assert.equal(run(karadi, { transcript: 'கலடி' }), 'close');
  assert.equal(run(karadi, alt('பூனை', 0)), 'not_clear');
});

test('real confidence below threshold gives low_confidence', () => {
  assert.equal(run(karadi, alt('கலடி', 0.2)), 'low_confidence');
  assert.equal(run(karadi, alt('பூனை', 0.3)), 'low_confidence');
  assert.equal(
    score({ alternatives: [alt('கலடி', 0.6)], word: karadi, lowConfidenceThreshold: 0.7 }),
    'low_confidence',
  );
});

test('exact accepted match is never low_confidence', () => {
  assert.equal(run(karadi, alt('கரடி', 0.1)), 'correct');
  assert.equal(run(karadi, alt('பூனை', 0.1), alt('கரடி', 0.1)), 'correct');
});

test('confidence at or above threshold is not low', () => {
  assert.equal(run(karadi, alt('கலடி', 0.5)), 'close');
});

test('levenshtein works on code points', () => {
  assert.equal(levenshtein('கரடி', 'கரடி'), 0);
  assert.equal(levenshtein('a😀', 'a'), 1);
  assert.equal(levenshtein('', 'abc'), 3);
});

test('content sanity: 3 sounds x 5 words, 2-3 close variants, none equals an accepted form', () => {
  assert.equal(SOUNDS.length, 3);
  for (const s of SOUNDS) {
    assert.equal(s.words.length, 5);
    for (const w of s.words) {
      assert.ok(w.close.length >= 2 && w.close.length <= 3, w.id);
      for (const c of w.close) {
        assert.ok(!w.accepted.map(normalize).includes(normalize(c)), `${w.id}:${c}`);
      }
      assert.equal(run(w, alt(w.ta)), 'correct', w.id);
    }
  }
});

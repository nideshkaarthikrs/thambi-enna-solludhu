// The full list of audio files the app can use, with the text each one says.
// Shared by the setup check screen and scripts/generate-audio.mjs (pure data,
// no browser APIs).
import { SOUNDS, PHRASES } from './content.js';

const NUMBER_WORDS = ['பூஜ்ஜியம்', 'ஒன்று', 'இரண்டு', 'மூன்று', 'நான்கு', 'ஐந்து'];

export function audioSpec() {
  const out = new Map();
  const add = (file, text, kind) => { if (text && !out.has(file)) out.set(`${file}.mp3`, { file: `${file}.mp3`, text, kind }); };
  for (const [id, p] of Object.entries(PHRASES)) {
    if (id === 'word') continue;
    for (const part of p.parts) {
      if (part.audio) add(part.audio, part.ta || p.ta, 'phrase');
    }
  }
  for (const s of SOUNDS) {
    add(`sound_${s.id}`, s.letter, 'sound');
    for (const w of s.words) {
      add(`word_${w.id}`, w.ta, 'word');
      add(`en_${w.id}`, w.en, 'english');
    }
  }
  NUMBER_WORDS.forEach((t, n) => add(`num_${n}`, t, 'number'));
  return [...out.values()];
}

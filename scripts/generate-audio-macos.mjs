#!/usr/bin/env node
// Generates public/audio/*.mp3 offline with the macOS `say` command (Tamil voice
// "Vani") + ffmpeg. No API key, no network. The mp3s are committed, so people
// running the app never need a key.
//
//   npm run generate-audio:mac            generate missing files
//   npm run generate-audio:mac -- --force regenerate everything
//
// Needs: macOS, the Tamil voice (System Settings > Accessibility > Spoken Content),
// and ffmpeg (`brew install ffmpeg`).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { audioSpec } from '../public/js/audio-files.js';

const AUDIO_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'audio');
const force = process.argv.includes('--force');
const TAMIL_VOICE = 'Vani';
const RATE_WPM = 130; // a little slower than default, for children

const voices = execFileSync('say', ['-v', '?'], { encoding: 'utf8' });
if (!new RegExp(`^${TAMIL_VOICE}\\s`, 'm').test(voices)) {
  console.error(`Voice "${TAMIL_VOICE}" not installed. Add it in System Settings > Accessibility > Spoken Content > System Voice > Manage Voices.`);
  process.exit(1);
}
const enVoice = ['Rishi', 'Veena', 'Samantha'].find((v) => new RegExp(`^${v}\\s`, 'm').test(voices)) || 'Samantha';

// Letters, marks, digits and spaces only (punctuation is sometimes read aloud).
const clean = (t) => t.replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

fs.mkdirSync(AUDIO_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'thambi-audio-'));
const made = [];
for (const { file, text, kind } of audioSpec()) {
  const out = path.join(AUDIO_DIR, file);
  if (fs.existsSync(out) && !force) { made.push(file); continue; }
  const voice = kind === 'english' ? enVoice : TAMIL_VOICE;
  const aiff = path.join(tmp, file.replace(/\.mp3$/, '.aiff'));
  execFileSync('say', ['-v', voice, '-r', String(RATE_WPM), '-o', aiff, clean(text)]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', aiff, '-ac', '1', '-ar', '22050', '-b:a', '64k', out]);
  made.push(file);
  console.log('wrote', file);
}
fs.rmSync(tmp, { recursive: true, force: true });
fs.writeFileSync(path.join(AUDIO_DIR, 'manifest.json'), JSON.stringify({ files: made.sort() }, null, 2) + '\n');
console.log(`Done: ${made.length} files, manifest updated.`);

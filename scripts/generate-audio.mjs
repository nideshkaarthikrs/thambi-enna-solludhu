#!/usr/bin/env node
// Generates public/audio/*.mp3 with Sarvam AI text-to-speech (Bulbul), Tamil.
// Run manually: `npm run generate-audio` (needs SARVAM_API_KEY in the environment).
// Not part of Docker or the app. Existing files are kept unless --force is passed,
// so recorded human audio is never overwritten.
//
//   npm run generate-audio                  generate missing files
//   npm run generate-audio -- --force       regenerate everything (overwrites!)
//   npm run generate-audio -- --manifest-only   just rebuild manifest.json (no key needed)
//
// API reference (checked against https://docs.sarvam.ai/api-reference/text-to-speech/convert):
//   POST https://api.sarvam.ai/text-to-speech, header `api-subscription-key`,
//   JSON body { text, language_code, model, speaker, pace, speech_sample_rate,
//   output_audio_codec }, response { request_id, audios: [base64 audio] }.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { audioSpec } from '../public/js/audio-files.js';

// ---- Configure here ----------------------------------------------------------
const MODEL = 'bulbul:v3';      // 'bulbul:v3' or 'bulbul:v4-flash'. Speaker names differ per model.
const SPEAKER = 'priya';        // Audition voices at https://docs.sarvam.ai (voices guide) and change this.
const PACE = 0.8;               // 0.5 to 2.0. Below 1 = slower, good for young children.
const PITCH = 0;                // -0.5 to 0.5
const SAMPLE_RATE = 22050;      // Hz
const LANGUAGE = 'ta-IN';
// ------------------------------------------------------------------------------

const ENDPOINT = process.env.SARVAM_TTS_URL || 'https://api.sarvam.ai/text-to-speech';
const AUDIO_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'audio');
const args = new Set(process.argv.slice(2));
const force = args.has('--force');
const manifestOnly = args.has('--manifest-only');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function exists(file) {
  try { await fs.access(file); return true; } catch { return false; }
}

async function writeManifest() {
  const names = (await fs.readdir(AUDIO_DIR)).filter((f) => f.toLowerCase().endsWith('.mp3')).sort();
  await fs.writeFile(path.join(AUDIO_DIR, 'manifest.json'), `${JSON.stringify({ files: names }, null, 2)}\n`);
  console.log(`manifest.json written with ${names.length} file(s).`);
}

async function synthesize(text, key) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api-subscription-key': key },
      body: JSON.stringify({
        text,
        language_code: LANGUAGE,
        model: MODEL,
        speaker: SPEAKER,
        pace: PACE,
        pitch: PITCH,
        speech_sample_rate: SAMPLE_RATE,
        output_audio_codec: 'mp3',
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const b64 = data && Array.isArray(data.audios) ? data.audios[0] : null;
      if (!b64) throw new Error('response had no audios[0]');
      return Buffer.from(b64, 'base64');
    }
    let detail = '';
    try { const j = await res.json(); detail = j && j.error && j.error.message ? j.error.message : JSON.stringify(j); } catch { /* ignore */ }
    if ((res.status === 429 || res.status >= 500) && attempt < 3) { await sleep(2000 * attempt); continue; }
    throw new Error(`HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  throw new Error('failed after retries');
}

async function main() {
  await fs.mkdir(AUDIO_DIR, { recursive: true });
  if (manifestOnly) return writeManifest();

  const key = process.env.SARVAM_API_KEY;
  if (!key) {
    console.log('SARVAM_API_KEY is not set, so no audio was generated.');
    console.log('Get a key from https://dashboard.sarvam.ai, then run:');
    console.log('  SARVAM_API_KEY=your-key npm run generate-audio');
    console.log('(The app works without audio files: it falls back to browser speech or the speech bubble.)');
    return; // exit code 0
  }

  const spec = audioSpec();
  console.log(`Sarvam ${MODEL}, speaker "${SPEAKER}", pace ${PACE}. ${spec.length} files listed.`);
  let made = 0; let kept = 0; let failed = 0;
  for (const item of spec) {
    const file = path.join(AUDIO_DIR, item.file);
    if (!force && (await exists(file))) { kept++; console.log(`skip   ${item.file} (exists)`); continue; }
    try {
      const buf = await synthesize(item.text, key);
      await fs.writeFile(file, buf);
      made++;
      console.log(`wrote  ${item.file}  "${item.text}"`);
    } catch (e) {
      failed++;
      console.error(`FAILED ${item.file}: ${e.message}`);
      if (/HTTP (401|403)/.test(e.message)) { console.error('Authentication failed: check SARVAM_API_KEY.'); break; }
    }
    await sleep(250);
  }
  await writeManifest();
  console.log(`Done: ${made} generated, ${kept} kept, ${failed} failed.`);
  if (failed) process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });

#!/usr/bin/env node
// Trims leading/trailing silence from public/audio/*.mp3 so that clips played
// back to back (templated phrases) join smoothly. Safe to re-run. Needs ffmpeg.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'audio');
const cut = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.04';
const filter = `${cut},areverse,${cut},areverse`;
for (const f of fs.readdirSync(DIR).filter((n) => n.endsWith('.mp3'))) {
  const src = path.join(DIR, f);
  const tmp = path.join(DIR, `.${f}.tmp.mp3`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-af', filter, '-ac', '1', '-ar', '22050', '-b:a', '64k', tmp]);
  fs.renameSync(tmp, src);
  console.log('trimmed', f);
}

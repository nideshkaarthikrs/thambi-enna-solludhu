// All words, variants and Tamil phrases live here so the team can edit Tamil
// text without touching any logic.
//
// Word fields:
//   accepted : the word itself plus accepted spelling/pronunciation variants (-> correct)
//   close    : target consonant swapped for a common substitution (-> close)
//   english  : English equivalents a child may say instead (-> english, not a try)

export const SOUNDS = [
  {
    id: 'ka', letter: 'க', rom: 'ka',
    words: [
      { id: 'kaakkaa', ta: 'காக்கா', rom: 'kaakkaa', emoji: '🐦', en: 'crow',
        accepted: ['காக்கா', 'காக்கை', 'kaakkaa', 'kaakaa'],
        close: ['தாக்கா', 'டாக்கா', 'தாத்தா'],
        english: ['crow', 'bird'] },
      { id: 'kaal', ta: 'கால்', rom: 'kaal', emoji: '🦵', en: 'leg',
        accepted: ['கால்', 'kaal'],
        close: ['தால்', 'டால்'],
        english: ['leg', 'foot'] },
      { id: 'kan', ta: 'கண்', rom: 'kan', emoji: '👁️', en: 'eye',
        accepted: ['கண்', 'கண்ணு', 'kan', 'kannu'],
        close: ['தண்', 'டண்'],
        english: ['eye', 'eyes'] },
      { id: 'kudai', ta: 'குடை', rom: 'kudai', emoji: '☂️', en: 'umbrella',
        accepted: ['குடை', 'kudai'],
        close: ['துடை', 'டுடை'],
        english: ['umbrella'] },
      { id: 'karadi', ta: 'கரடி', rom: 'karadi', emoji: '🐻', en: 'bear',
        accepted: ['கரடி', 'karadi'],
        close: ['கலடி', 'கயடி', 'தரடி'],
        english: ['bear', 'teddy'] },
    ],
  },
  {
    id: 'ra', letter: 'ர', rom: 'ra',
    words: [
      { id: 'rayil', ta: 'ரயில்', rom: 'rayil', emoji: '🚆', en: 'train',
        accepted: ['ரயில்', 'ரெயில்', 'rayil', 'rail'],
        close: ['லயில்', 'யயில்'],
        english: ['train'] },
      { id: 'raajaa', ta: 'ராஜா', rom: 'raajaa', emoji: '👑', en: 'king',
        accepted: ['ராஜா', 'ராசா', 'raajaa', 'raja'],
        close: ['லாஜா', 'யாஜா'],
        english: ['king'] },
      { id: 'rojaa', ta: 'ரோஜா', rom: 'rojaa', emoji: '🌹', en: 'rose',
        accepted: ['ரோஜா', 'ரோசா', 'rojaa', 'roja'],
        close: ['லோஜா', 'யோஜா'],
        english: ['rose', 'flower'] },
      // Close variants avoid "மலம்" (a vulgar word) on purpose.
      { id: 'maram', ta: 'மரம்', rom: 'maram', emoji: '🌳', en: 'tree',
        accepted: ['மரம்', 'maram'],
        close: ['மயம்', 'மளம்'],
        english: ['tree'] },
      { id: 'rasam', ta: 'ரசம்', rom: 'rasam', emoji: '🍲', en: 'rasam',
        accepted: ['ரசம்', 'rasam'],
        close: ['லசம்', 'யசம்'],
        english: ['soup'] },
    ],
  },
  {
    id: 'la', letter: 'ல', rom: 'la',
    words: [
      { id: 'laddu', ta: 'லட்டு', rom: 'laddu', emoji: '🟠', en: 'laddu',
        accepted: ['லட்டு', 'laddu', 'ladoo'],
        close: ['யட்டு', 'ளட்டு'],
        english: ['sweet', 'ladoo'] },
      { id: 'paal', ta: 'பால்', rom: 'paal', emoji: '🥛', en: 'milk',
        accepted: ['பால்', 'paal'],
        close: ['பாய்', 'பாள்'],
        english: ['milk'] },
      { id: 'malai', ta: 'மலை', rom: 'malai', emoji: '⛰️', en: 'hill',
        accepted: ['மலை', 'malai'],
        close: ['மயை', 'மளை'],
        english: ['hill', 'mountain'] },
      { id: 'nilaa', ta: 'நிலா', rom: 'nilaa', emoji: '🌙', en: 'moon',
        accepted: ['நிலா', 'nilaa', 'nila'],
        close: ['நியா', 'நிளா'],
        english: ['moon'] },
      { id: 'ilai', ta: 'இலை', rom: 'ilai', emoji: '🍃', en: 'leaf',
        accepted: ['இலை', 'ilai'],
        close: ['இயை', 'இளை'],
        english: ['leaf'] },
    ],
  },
];

// Phrases. `ta`/`rom` are the full strings (used for speech synthesis and the
// speech bubble). `parts` describes the recorded-audio sequence:
//   { audio: 'file_id', ta, rom }  -> public/audio/<file_id>.mp3
//   { slot: 'word' | 'sound' | 'n' | 'english' } -> word_<wordId>.mp3 / sound_<soundId>.mp3 /
//                                                  num_<n>.mp3 / en_<wordId>.mp3
// If any part's file is missing, the whole phrase falls back to speech synthesis.
export const PHRASES = {
  welcome: {
    ta: 'வணக்கம்! என்ன சவுண்ட் பிராக்டீஸ் பண்ணலாம்?',
    rom: 'Vanakkam! Enna sound practice pannalam?',
    parts: [{ audio: 'welcome' }],
  },
  say_word: {
    ta: 'இது {word}. நீ சொல்லு: {word}.',
    rom: 'Idhu {word}. Nee sollu: {word}.',
    parts: [
      { audio: 'say_word_1', ta: 'இது', rom: 'Idhu' },
      { slot: 'word' },
      { audio: 'say_word_2', ta: 'நீ சொல்லு:', rom: 'Nee sollu:' },
      { slot: 'word' },
    ],
  },
  // Just the word on its own (used to replay it, also slowly).
  word: {
    ta: '{word}',
    rom: '{word}',
    parts: [{ slot: 'word' }],
  },
  correct: {
    ta: 'சூப்பர்! சரியா சொன்ன!',
    rom: 'Super! Sariyaa sonna!',
    parts: [{ audio: 'correct' }],
  },
  close: {
    ta: "கிட்டத்தட்ட! '{sound}' சவுண்டை மறுபடி சொல்லு.",
    rom: "Kittathatta! '{sound}' sound-a marubadi sollu.",
    parts: [
      { audio: 'close_1', ta: 'கிட்டத்தட்ட!', rom: 'Kittathatta!' },
      { slot: 'sound' },
      { audio: 'close_2', ta: 'சவுண்டை மறுபடி சொல்லு.', rom: 'sound-a marubadi sollu.' },
    ],
  },
  not_clear: {
    ta: 'இன்னொரு தடவை சொல்லு.',
    rom: 'Innoru thadava sollu.',
    parts: [{ audio: 'not_clear' }],
  },
  move_on: {
    ta: 'பரவாயில்ல, அடுத்தது பாக்கலாம்.',
    rom: 'Paravaailla, aduthadhu paakalam.',
    parts: [{ audio: 'move_on' }],
  },
  noisy: {
    ta: 'ரொம்ப சத்தமா இருக்கு. அமைதியான இடத்துக்கு போங்க.',
    rom: 'Romba sathamaa irukku. Amaidhiyaana idathukku ponga.',
    parts: [{ audio: 'noisy' }],
  },
  silence: {
    ta: 'கேக்கல, கொஞ்சம் சத்தமா சொல்லு.',
    rom: 'Kekkala, konjam sathamaa sollu.',
    parts: [{ audio: 'silence' }],
  },
  english: {
    ta: 'ஆமா, அது {english} தான்! தமிழ்ல {word}-னு சொல்லு.',
    rom: 'Aamaa, adhu {english} dhaan! Tamil-la {word}-nu sollu.',
    parts: [
      { audio: 'english_1', ta: 'ஆமா, அது', rom: 'Aamaa, adhu' },
      { slot: 'english' },
      { audio: 'english_2', ta: 'தான்! தமிழ்ல', rom: 'dhaan! Tamil-la' },
      { slot: 'word' },
      { audio: 'english_3', ta: 'னு சொல்லு.', rom: 'nu sollu.' },
    ],
  },
  summary: {
    ta: 'இன்னிக்கு 5-ல {n} சரி!',
    rom: 'Innikku 5-la {n} sari!',
    parts: [
      { audio: 'summary_1', ta: 'இன்னிக்கு 5-ல', rom: 'Innikku 5-la' },
      { slot: 'n' },
      { audio: 'summary_2', ta: 'சரி!', rom: 'sari!' },
    ],
  },
  summary_focus: {
    ta: "'{sound}' சவுண்டுக்கு இன்னும் கொஞ்சம் பிராக்டீஸ் வேணும்.",
    rom: "'{sound}' soundukku innum konjam practice venum.",
    parts: [
      { slot: 'sound' },
      { audio: 'summary_focus', ta: 'சவுண்டுக்கு இன்னும் கொஞ்சம் பிராக்டீஸ் வேணும்.', rom: 'soundukku innum konjam practice venum.' },
    ],
  },
};

// Other on-screen text (Tamil + small English subtitle).
export const UI = {
  appName: { ta: 'தம்பி என்ன சொல்லுது?', en: 'Thambi Enna Solludhu?' },
  disclaimer: 'Practice only, not a diagnosis',
  parent: { ta: 'பெற்றோர்', en: 'Parent' },
  tryNow: { ta: 'இப்போ முயற்சி', en: 'Try now' },
  sonnaSari: { ta: 'சொன்னது சரி', en: 'Said it right' },
  marubadi: { ta: 'மறுபடி', en: 'Again' },
  next: { ta: 'அடுத்தது', en: 'Next' },
  repeat: { ta: 'மறுபடி', en: 'Repeat' },
  stop: { ta: 'நிறுத்து', en: 'Stop' },
  home: { ta: 'முகப்பு', en: 'Home' },
};

// Voice commands accepted instead of the word (normalised by scorer.js).
export const COMMANDS = {
  next: ['next', 'அடுத்தது', 'அடுத்து'],
  repeat: ['repeat', 'மறுபடி', 'மறுபடியும்'],
  stop: ['stop', 'நிறுத்து', 'நிறுத்துங்க'],
};

export const LANGUAGES = [
  { id: 'ta', label: 'தமிழ்', en: 'Tamil', enabled: true },
  { id: 'hi', label: 'हिन्दी', en: 'Hindi', enabled: false },
  { id: 'kn', label: 'ಕನ್ನಡ', en: 'Kannada', enabled: false },
];

// Parent "Ask by voice" keywords.
export const ASK_KEYWORDS = {
  week: ['week', 'vaaram', 'vaaramaa', 'eppadi', 'progress', 'how', 'did'],
  sounds: {
    ka: ['ka', 'kaa', 'க'],
    ra: ['ra', 'raa', 'ர'],
    la: ['la', 'laa', 'ல'],
  },
};

export const PRACTICE = {
  wordsPerSession: 5,
  maxCountedTries: 3,
  listenMs: 4000,
};

export function getSound(id) { return SOUNDS.find((s) => s.id === id); }
export function getWord(wordId) {
  for (const s of SOUNDS) {
    const w = s.words.find((x) => x.id === wordId);
    if (w) return { ...w, sound: s.id };
  }
  return null;
}

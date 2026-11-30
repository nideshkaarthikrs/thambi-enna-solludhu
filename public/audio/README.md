# Audio files

Optional. Record these as MP3 and drop them in this folder. Anything missing falls back to the browser's Tamil voice (if it has one) and then to an on-screen speech bubble. A phrase is played from recordings only if **all** of its parts exist.

## Phrases

| File | Says |
|---|---|
| `welcome.mp3` | வணக்கம்! என்ன சவுண்ட் பிராக்டீஸ் பண்ணலாம்? |
| `say_word_1.mp3` | இது |
| `say_word_2.mp3` | நீ சொல்லு: |
| `correct.mp3` | சூப்பர்! சரியா சொன்ன! |
| `close_1.mp3` | கிட்டத்தட்ட! |
| `close_2.mp3` | சவுண்டை மறுபடி சொல்லு. |
| `not_clear.mp3` | இன்னொரு தடவை சொல்லு. |
| `move_on.mp3` | பரவாயில்ல, அடுத்தது பாக்கலாம். |
| `noisy.mp3` | ரொம்ப சத்தமா இருக்கு. அமைதியான இடத்துக்கு போங்க. |
| `silence.mp3` | கேக்கல, கொஞ்சம் சத்தமா சொல்லு. |
| `english_1.mp3` | ஆமா, அது |
| `english_2.mp3` | தான்! தமிழ்ல |
| `english_3.mp3` | னு சொல்லு. |
| `summary_1.mp3` | இன்னிக்கு 5-ல |
| `summary_2.mp3` | சரி! |
| `summary_focus.mp3` | சவுண்டுக்கு இன்னும் கொஞ்சம் பிராக்டீஸ் வேணும். |

Templated phrases play in sequence, e.g. `say_word` = `say_word_1` + `word_<id>` + `say_word_2` + `word_<id>`.

## Words (15)

The word on its own, said clearly: `word_kaakkaa.mp3`, `word_kaal.mp3`, `word_kan.mp3`, `word_kudai.mp3`, `word_karadi.mp3`, `word_rayil.mp3`, `word_raajaa.mp3`, `word_rojaa.mp3`, `word_maram.mp3`, `word_rasam.mp3`, `word_laddu.mp3`, `word_paal.mp3`, `word_malai.mp3`, `word_nilaa.mp3`, `word_ilai.mp3`

## Sound names (3)

The letter name, used inside `close` and the summary: `sound_ka.mp3` (க), `sound_ra.mp3` (ர), `sound_la.mp3` (ல)

## Numbers (0 to 5)

`num_0.mp3` ... `num_5.mp3` (used in the summary, "5-ல {n} சரி")

## English-word replies (15)

The English meaning, used in the "Aamaa, adhu {english} dhaan" reply: `en_kaakkaa.mp3`, `en_kaal.mp3`, `en_kan.mp3`, `en_kudai.mp3`, `en_karadi.mp3`, `en_rayil.mp3`, `en_raajaa.mp3`, `en_rojaa.mp3`, `en_maram.mp3`, `en_rasam.mp3`, `en_laddu.mp3`, `en_paal.mp3`, `en_malai.mp3`, `en_nilaa.mp3`, `en_ilai.mp3`

## Manifest

`manifest.json` lists the files that exist (`{"files": ["welcome.mp3", ...]}`). The app only requests listed files, so unlisted ones cause no 404s. After adding or removing recordings, regenerate it with `npm run generate-audio -- --manifest-only` (or edit it by hand).

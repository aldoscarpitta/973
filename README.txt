97.3 — loop.html (21 Dec 2026)

NEW FILES ONLY. No existing file of the site is touched. Upload into the PUBLIC website repo, same folders:
  loop.html                 (root, next to index.html)
  assets/loop.js
  assets/loop-worklet.js
  assets/loop.css
Do NOT upload config.js: the page uses the live one (DROPBOX_URL already set).

Address after upload (about 10 minutes for GitHub Pages): https://973.live/loop.html

What it does: record a sound (up to 30 s) or pick a file -> it loops -> play it with grains (pad: length x pitch),
density, spray, tape speed (reverse below 0), filter, echo (+ hold), reverb, freeze, "sorprendimi", "azzera" ->
record your version (up to 45 s) -> send.
Sends to drop box room "loop" (Drive "97.3 contributi" / loop): NOT "radio", so the tower collector never takes it.
Each sending = <id>-versione.wav (stereo 16 bit) + <id>-originale.wav (the sound as recorded, mono; optional),
with a .json each: titolo, firma, nota, the controls at the start and end of the version (impostazioni).

Edit in loop.html (the R973_LOOP block): take_s, version_s, room.

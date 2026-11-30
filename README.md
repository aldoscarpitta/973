# 97.3 — website

Static site for GitHub Pages, served at https://973.live. No build step: the files are the site.

```
index.html  contribuisci.html  registra.html  palinsesto.html  progetto.html  privacy.html
config.js                 the only file to edit by hand (drop box URL, limits)
data/palinsesto.js        WRITTEN BY THE TOWER after each publish from the grid console: never edit or upload it
assets/                   style, scripts, fonts (Barlow and Nunito Sans, OFL: fallbacks for DIN and Avenir Next)
CNAME                     973.live
```

## The programme page
`data/palinsesto.js` holds 512 hours `{c, m, title, credits}`. The page shows only `title` (the public title set in the
console) and `credits`; an hour without a public title shows "?". `c` (category) and `m` (mode) are for the console
and are never shown. `tools/palinsesto_from_csv.py` (the old Google Sheet route) is retired.

## Open contributions and the reclami box
Paste the /exec address of the drop box (Apps Script, kept outside this repository) into `config.js` → `DROPBOX_URL`.

## Preview locally
Double-click `index.html`: everything works from disk except sending.

## Links worth printing
- `/registra` is the record-now page (for QR codes and flyers); `/contribuisci#registra` redirects there.
- `/contribuisci#invia` opens the upload form (old `#suono`, `#album`, `#campo` links land there too).
- `/progetto#reclami` opens the reclami e suggerimenti box.

## Name and credits
Not shown on the pages. The author is in the page metadata (meta author, JSON-LD on the home page) and on
`privacy.html` (data controller), which is linked only from the small print.

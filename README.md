# 97.3 — website

Static site for GitHub Pages, served at https://973.live. No build step: the files are the site.

```
index.html  contribuisci.html  registra.html  palinsesto.html  progetto.html  privacy.html
config.js                 the only file to edit to connect it (drop box URL, limits)
data/palinsesto.js        the grid
assets/                   style, scripts, fonts (Barlow and Nunito Sans, OFL: fallbacks for DIN and Avenir Next)
tools/palinsesto_from_csv.py
CNAME                     973.live
```

## Open contributions and the reclami box
Paste the /exec address of the drop box (Apps Script, kept outside this repository) into `config.js` → `DROPBOX_URL`.

## Preview locally
Double-click `index.html`: everything works from disk except sending.

## Links worth printing
- `/registra` is the record-now page (for QR codes and flyers); `/contribuisci#registra` redirects there.
- `/contribuisci#album`, `#campo` open that form (old `#suono` links open `#campo`).
- `/progetto#reclami` opens the reclami e suggerimenti box.
- `/palinsesto?q=cori` opens the grid with a search.

## Name and credits
Not shown on the pages. The author is in the page metadata (meta author, JSON-LD on the home page) and on
`privacy.html` (data controller), which is linked only from the small print.

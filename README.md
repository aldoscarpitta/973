# 97.3 — website

Static site for GitHub Pages. No build step: the files are the site.

```
index.html  contribuisci.html  palinsesto.html  about.html
config.js                 the only file to edit to connect it (drop box URL, limits, radio name)
data/palinsesto.js        the grid, generated from the Google Sheet
assets/                   style, scripts, fonts (Barlow and Nunito Sans, OFL: fallbacks for DIN and Avenir Next)
tools/palinsesto_from_csv.py
```

## Put it online
1. New public repository on GitHub, e.g. `973`. Upload the contents of this folder (not the folder itself).
2. Settings → Pages → Deploy from a branch → `main` / root → Save. After about a minute it is live at
   `https://<user>.github.io/973/`.
3. Own domain: Settings → Pages → Custom domain, then at the registrar a CNAME record pointing to
   `<user>.github.io`. Tick "Enforce HTTPS" when it becomes available (recording needs HTTPS).

## Open the contributions
1. Deploy `Radio973_dropbox.gs` (delivered separately, never in this repository: it holds the key).
2. Paste its `/exec` URL into `config.js` → `DROPBOX_URL`. Commit. The page then accepts uploads.

## Update the palinsesto
Sheet → tab Slots → File → Download → CSV, then:
`python3 tools/palinsesto_from_csv.py ~/Downloads/<file>.csv` and commit `data/palinsesto.js`.
Only category, mode, "Programme title" and "Contributors / credits" are published.

## Preview locally
Double-click `index.html`: everything works from disk except sending.

## Links worth printing
- `/contribuisci#registra` opens straight on the record button.
- `/palinsesto?q=cori` opens the grid with a search.

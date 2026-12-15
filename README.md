# Training Log (PWA, v3)

Static app, no build step. Data is stored on the device (IndexedDB) and the app works offline once installed.

## Layout
```
index.html  styles.css  sw.js  manifest.webmanifest  icon*.{svg,png}
js/calc.js      pure calculations (RPE table, E1RM, ranges, GL, classes, attempts)
js/data.js      data model: ids, defaults, validation, upgrades, merge
js/store.js     IndexedDB storage, snapshots, safe loading
js/state.js     shared state and selectors      js/ui.js  helpers      js/chart.js  SVG charts
js/views/       one file per tab: log, train, program, progress, comp, settings
js/main.js      boot, event routing, banners, recovery, update prompt
tests/          calc.test.mjs (unit)   app.smoke.mjs / main.smoke.mjs (stubbed DOM)
```
Run the tests with `npm test`, or `node tests/app.smoke.mjs` and `node tests/main.smoke.mjs`.

## Deploy on GitHub Pages
1. Create a repo and upload everything in this folder (keep the `js/` and `tests/` folders) to the repo root.
   Dragging the folders onto the GitHub upload page works.
2. Settings > Pages > Deploy from a branch > `main` / `(root)`.
3. Open https://YOUR-USERNAME.github.io/REPO-NAME/ in Chrome on Android, then menu > Install app.
The app uses JavaScript modules, so it must be served over http(s) (GitHub Pages is fine; opening index.html from disk is not).

## Existing data
The first launch picks up data saved by the earlier single-file version (a snapshot of the original is kept).
To bring data in from the Google Sheet, run `exportForPwa` (ExportForPwa.gs) and use Settings > Import.

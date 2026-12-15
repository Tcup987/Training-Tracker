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

## Existing data
The first launch picks up data saved by the earlier single-file version (a snapshot of the original is kept).
To bring data in from the Google Sheet, run `exportForPwa` (ExportForPwa.gs) and use Settings > Import.

## Disclosure
This application was designed by claude Sonnet 5.5 based on the program structure of a spreadsheet by the GitHUB repos author. 

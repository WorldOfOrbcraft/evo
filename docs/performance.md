# Performance

How the hosted Evo site is measured, the budgets the build is held to, and the
before/after figures of the 2026-12-08 round. All raw measurements are in
`docs/perf/` (`baseline-*` before, `after-*` right after the first deployment,
`final-*` after the last one).

## Commands

| Command | What it does |
| --- | --- |
| `npm run perf:bundle` | Raw, gzip and brotli size of every file in `site/evo`, the first-screen request set and the largest files |
| `npm run perf:data` | Cold and repeated requests for every application-data document on the live site: wire and decoded bytes, TTFB, total time, JSON parse time, cache headers and CDN state |
| `npm run perf:pages` | LCP, FCP, CLS, TBT, long tasks, time to interactive, requests and bytes by kind, JS heap, and frame times while dragging and zooming, using the locally installed Chrome; mobile uses Lighthouse's slow-4G throttling and 4× CPU slowdown |
| `npm run perf:serve` | Serves `site/evo` locally with the production rewrites, for measuring a build before it is deployed |
| `npm run perf:check` | Fails when the build in `site/evo` exceeds a budget; part of `npm run check` |

`perf:pages` reports the median of its runs. Put a cheap route first (for
example `--routes info,home`): the first page a fresh browser opens pays the
connection set-up, which once inflated home's desktop FCP to 2.3 s.

## Budgets (`scripts/perf/check.mjs`)

Tightened in the fifth round (Orbcraft 0.14.3) to its results with 3–10 % headroom
(15 % on the 2.6 KiB evidence chunk); the sixth round (Orbcraft 0.14.4) and the
seventh (map start document, search fold) keep the limits, which their results meet
with the same headroom.
The eighth (Orbcraft 0.15.0) raises the map vector worker's limit from 22 to 23.8 KiB:
the worker grew 20,904 → 23,932 bytes gzip with the library alone (`viewGeometry`
knowing thirteen maps and polygons round a pole, about 2.5 kB, and the projection
registry in `createProjection`, about 0.7 kB, as Orbcraft's `docs/entry-sizes.md`
measures them), and the new limit is that size plus 2 %.
The ninth (Orbcraft 0.15.2) sets it to 24.6 KiB: the worker grew again with the library alone,
23,786 → 24,700 bytes gzip, because it uses `viewGeometry`, which 0.15.1 taught to judge whole
lines, runs of eight stretches and ten-degree groups before stretches (+860 bytes in Orbcraft's
`docs/entry-sizes.md`); 0.15.2's tree-shaking fix saves nothing here, since the worker creates
projections and so needs the registry. The new limit is that size plus 2 %.
The ninth round's features then set it to 25.6 KiB (24,700 → 25,690 bytes: registering
Mollweide and the azimuthal equal-area projection when a reader picks one needs the
registry's write path, about 1 kB, although the definitions themselves load lazily), and
all scripts to 1090 KiB (1,057,321 → 1,093,366 bytes: the lazily loaded projection
catalogue, about 7 kB for the page and for each of the two map workers, and the guides),
each its measured size plus 2 %.
The tenth (Orbcraft 0.15.3) first set the worker's limit to 26.6 KiB for the library alone (25,690 →
26,731 bytes: `viewGeometry`'s grid tables, runs and groups built on the second view and the 55 % rule,
+1,032 B in Orbcraft's `docs/entry-sizes.md`), then, with each projection loaded from its own entry and
d3 split into modules, to 25.8 KiB (25,822 bytes), and all scripts to 1073 KiB (1,076,362 bytes), each
its measured size plus 2 %.
The eleventh (Orbcraft 0.15.4) sets the worker's limit to 26.2 KiB (25,822 → 26,311 bytes with the library
alone: Winkel tripel's frame and the idle preparation of lines in `viewGeometry`), all scripts to 1072 KiB
(1,076,487 bytes) and gives the terrain worker a limit of 14.5 KiB (14,570 bytes), each its measured size
plus 2 %.
The fourteenth (Orbcraft 0.15.6) keeps every limit but the map route's, 120 → 72 KiB: the map no longer
waits for the navigation tree (`navigation/atlas-ontology.json`, most of the 46.2 KiB the measure lost), which the
workspace now reads after its first render, so the route's measure fell 115.1 → 68.9 KiB; 72 KiB is that
plus 4.5 %. The tree's document is still read on every map page, right after.
A route budget is the gzip size of the scripts a lazily loaded entry adds to the
first screen plus the application documents those scripts read.

| Budget | Limit | Now |
| --- | --- | --- |
| First-screen requests | 18 | 17 |
| First-screen gzip | 125 KiB | 119.2 KiB |
| Largest script (DuckDB SQL worker, data lab only) | 330 KiB | 316.5 KiB |
| Largest other chunk (Chinese interface text) | 110 KiB | 103.1 KiB |
| All scripts (without the ledger's evidence chunks) | 1072 KiB | 1051.3 KiB |
| Map vector worker | 26.2 KiB | 25.7 KiB |
| Terrain worker (PALEOMAP grid) | 14.5 KiB | 14.2 KiB |
| Content packs | 120 KiB | 112.8 KiB |
| Application data read at start (map and tree) | 88 KiB | 82.9 KiB |
| Map route (map and timeline behind every page; the navigation tree loads after) | 72 KiB | 68.9 KiB |
| Events route (directory and headings) | 115 KiB | 109.1 KiB |
| Research route | 14 KiB | 12.9 KiB |
| Event evidence document (loaded when an event opens) | 255 KiB | 234.0 KiB |
| Extinction ledger route (cards without their evidence) | 68 KiB | 64.4 KiB |
| Largest ledger evidence chunk (one event's claims and sources) | 3 KiB | 2.6 KiB |
| All ledger evidence chunks | 96 KiB | 89.6 KiB |
| Snapshot documents | 26 | 26 |

`npm run perf:bundle` also lists, for every lazily loaded entry, the chunks it adds
to the first screen, their gzip size and the documents they read.

## What changed

* Application data: the API answers with `s-maxage`, `stale-while-revalidate`
  and `stale-if-error`, so the CDN serves repeat requests; documents are read in
  one query; the build ships a SHA-256-checked snapshot that the API serves when
  the database fails, with a one-minute circuit breaker so a failing database is
  not queried on every request.
* Derived documents: the start-up taxon profiles (`taxon-profiles~core`) and the
  event timeline (`events~timeline`) are projections built at deploy time; the
  long reading material (`taxon-profiles~details`) is loaded only by the taxon
  reading page.
* Bundling: vendor code is grouped by the entries that use it with a 24 KiB
  merge threshold, which removed 13 tiny chunks and five first-screen requests.
* React stays on 19.2.9: 19.3 adds 8.4 KiB gzip to the first screen.

## Before and after

### Build

| | Before | After |
| --- | --- | --- |
| First-screen requests | 23 | 18 |
| First-screen gzip / brotli | 131.5 / 113.4 KiB | 129.5 / 111.6 KiB |
| Script files | 103 | 90 |
| All scripts gzip | 992.6 KiB | 1039.8 KiB (new ledger, search and download features) |
| Content packs | 2, 32.1 KiB | 3, 112.8 KiB (Earth-events pack and relations) |
| Local build incl. snapshot | — | 7–10 s |
| Vercel build | — | about 22 s |

### Application data (live site)

| | Before | After |
| --- | --- | --- |
| Documents read at start: transferred | 1391 KB | 299 KB |
| Documents read at start: decoded | 10.6 MB | 2.8 MB |
| Slowest start-up document, cold | 2989 ms | 480 ms |
| All documents, cold, total | 25.2 s | 16.9–19.6 s |
| All documents, CDN hit, total | 568 ms | 668–879 ms |
| Encoding | gzip | brotli |

During every "after" measurement the database tables were missing in
production, so all documents came from the deployed snapshot, not from Neon.

### Pages (live site, median of 2 runs; desktop home re-measured with a warm-up route, 3 runs)

| Route | Profile | LCP before → after | TBT before → after | TTI before → after | Transferred before → after |
| --- | --- | --- | --- | --- | --- |
| home | desktop | 960 → 504 ms (FCP 460 → 168 ms) | 52 → 0 ms | 501 ms → (idle at FCP) | 1665 → 629 KB |
| home | mobile | 10.5 → 4.9 s | 958 → 267 ms | 16.4 → 10.3 s | 1660 → 624 KB |
| extinctions | desktop | 632 → 900 ms | 27 → 8 ms | 533 → 871 ms | 1672 → 636 KB |
| extinctions | mobile | 2.6 → 3.3 s | 532 → 87 ms | 15.6 → 10.4 s | 1672 → 636 KB |
| events | desktop | 11.7 → 7.2 s | 34 → 0 ms | 4.2 → 0.4 s | 2905 → 2059 KB |
| events | mobile | 18.4 → 16.4 s | 1047 → 464 ms | 21.5 → 15.4 s | 2905 → 2057 KB |
| research | desktop | 1.6 → 1.1 s | 67 → 0 ms | 1.1 → 0.3 s | 2614 → 1771 KB |
| research | mobile | 15.6 → 15.0 s | 1146 → 447 ms | 20.4 → 15.0 s | 2614 → 1771 KB |
| info | desktop | 1.3 → 1.1 s | 40 → 0 ms | 567 → 224 ms | 1679 → 646 KB |
| info | mobile | 2.5 → 2.7 s | 861 → 162 ms | 16.2 → 10.6 s | 1679 → 645 KB |

CLS is 0 on every route before and after. Frame times while dragging the
timeline and map have a median of 16.7 ms (60 fps) on desktop.

The extinction ledger's LCP grew by a few hundred milliseconds because the
board now carries 60 events, relations and the download table; its blocking
time fell by 70–85 %. The events and research pages on mobile remain slow
(LCP 15–16 s): their largest element waits for the full event and evidence
documents (about 2 MB). Splitting those documents further is the next step.

## Second round, 2026-12-08 (Orbcraft 0.14.0)

Measured locally with `perf:serve` (application data from the build's snapshot,
the production database being unavailable) on the same machine, alternating the
build of `e36e9aa` (before) and of this round (after), three runs each, median.
Raw medians: `docs/perf/round2-pages.json`; bundles: `docs/perf/round2-*-bundle.json`.

### What changed

* **Research page**: it shared a module with the unused catalogue hub, whose
  catalogue import pulled every event, claim, reference and story (1.36 MB of
  gzip) before the page could render. The hub is removed; the page reads 9 KB.
* **Events page**: two derived documents replace the full event catalogue.
  `events~outline.json` (every event with heading, time, places, branches,
  summary and `settlement: true` where the ledger holds one; 83 KB Brotli) shows
  the directory and an event's heading; `events~evidence.json` (observations,
  uncertainty, reading sections, the event claims with their Chinese texts and
  the 235 references they cite; 151 KB Brotli) is read when an event opens, and
  the evidence sections wait for it. Outline plus evidence give back exactly the
  catalogue's events: 231 events, 212 claims and 486 reference lookups compared
  with no difference. Derived documents may now read several stored documents;
  the API reads them two at a time with the IN query production serves.
* **Map behind every page**: the geological timeline reads outlines of the
  extinction and Earth-event packs (Orbcraft `outlineContentPack`, built at
  build time, 6.5 KB gzip) instead of the 66 KB chunk with their claims and
  sources; the map route's scripts fell from 89.5 to 37.2 KiB gzip.
* **Loading order**: a directly opened reading page or the ledger is shown before
  the map and tree behind it start loading; the documents of the map and of the
  events page are requested together when their modules start loading instead of
  one after another as each module evaluates.
* **Time cards** on the map find the profiles of an age with Orbcraft
  `createTimeIndex` (2.7 µs per age instead of a 16 µs scan; identical cards for
  2,000 sampled ages). Correction (third round): that card component had no
  importer since 2026-10-29 and never ran on the site; it has been deleted.
* The first-screen time scale stays in the geology chunk (17 requests).

### Pages, before → after (median of 3)

| Route | Profile | LCP | TBT | TTI | Transferred |
| --- | --- | --- | --- | --- | --- |
| events | mobile | 15.36 → 2.71 s (−82 %) | 337 → 208 ms | 18.7 → 13.8 s | 1720 → 592 KB |
| events | desktop | 516 → 460 ms | 0 → 0 | 380 → 276 ms | 1720 → 592 KB |
| research | mobile | 13.05 → 2.72 s (−79 %) | 363 → 180 ms | 17.7 → 13.8 s | 1478 → 493 KB |
| research | desktop | 504 → 432 ms | 0 → 0 | 276 → 284 ms | 1478 → 493 KB |
| home | mobile | 4.58 → 3.74 s (−18 %) | 247 → 282 ms | 13.9 → 13.0 s | 534 → 489 KB |
| home | desktop | 468 → 444 ms | 0 → 0 | 300 → 312 ms | 539 → 494 KB |
| extinctions | mobile | 3.04 → 2.77 s (−9 %) | 121 → 95 ms | 13.7 → 13.6 s | 545 → 557 KB |
| extinctions | desktop | 508 → 584 ms (+15 %) | 0 → 0 | 328 → 332 ms | 545 → 557 KB |
| info | mobile | 2.97 → 2.53 s (−15 %) | 189 → 197 ms | 13.9 → 13.3 s | 552 → 507 KB |
| info | desktop | 556 → 444 ms | 1 → 0 | 494 → 332 ms | 552 → 507 KB |

The extinctions desktop difference did not hold in a second alternating check
(before 460 and 516 ms, after 524 and 500 ms). Locally every route keeps requests
open until the 45 s settle cap, so TTI here is the end of the last long task of
the map's later loading, not of the page.

### Remaining

* The map behind every page still reads the 163 KB (Brotli) start-up taxon
  profiles before its first frame; home's mobile LCP element is the map's
  projection control at about 3.7 s.
* The extinction ledger's chunk carries all ledger content (93 KiB gzip): its
  cards show measures, which an outline does not carry.
* The compare page still reads the full catalogue (events, references, stories).

## Third round, 2026-12-09 (Orbcraft 0.14.1)

Measured locally with `perf:serve` (application data from the build's snapshot;
the production database was not touched) on one machine, alternating the build
of `718f22a` (before, end of the second round) and of this round (after), one
run per invocation, three each, median. Raw medians: `docs/perf/round3-pages.json`;
bundles: `docs/perf/round3-before-bundle.json`, `docs/perf/round3-after-bundle.json`.

To preview a build locally: `node scripts/check.mjs` (builds `site/evo`), then
`node scripts/perf/serve.mjs --port 52932 --dir site` and open
`http://localhost:52932/evo/`.

### What changed

* **Map without the taxon profiles**: the map behind every page no longer waits
  for the 163 KB (Brotli) `taxon-profiles~core` document. The navigator's Chinese
  names come from a derived `registry/taxon-profiles~names.json` (8.7 KB on the
  wire) and a route's own profile is read beside the map. The documents read at
  start fall from 299.4 to 97.1 KiB gzip.
* **Early requests**: `index.html` starts the first screen's documents and, on
  the map route, preloads the map's chunks and requests its documents while the
  entry scripts download (`scripts/early-start.mjs`). Before, the documents read
  with top-level await were requested only after every entry script arrived, and
  the map's only after those documents and App's first render. The loader takes a
  started request and sends its own when that one failed, so the snapshot
  fallback is unchanged.
* **Map worker messages**: vector scenes go to their worker with all coordinates
  in one transferred `Float64Array` (`src/utils/packedGeometry.ts`); posting the
  coastlines took 76.6 ms of the main thread at 4× CPU slowdown, now 6.5–12.4 ms.
* **Extinction ledger**: the route's chunk carries the events without claims and
  sources (92.8 → 63.8 KiB gzip); an event's evidence is its own chunk
  (Orbcraft `splitContentPack`, largest 2.6 KiB) loaded when it opens, behind a
  loading state. The board searches with `createScanSearch`, `EventLedger` takes
  sort, comparison and view from the route and renders twelve rows per frame.
  Site search also finds the ledger's 60 events (no first-screen bytes).
* **Compare and lab pages** read the event outline and the profiles instead of
  the full catalogue (route scripts 104.2 → 26.8 KiB gzip).
* **Measuring**: `perf:pages` settles on Playwright's request events. The page's
  CDP session sees dedicated worker scripts start but not finish, which held
  every route to the 45 s settle cap in the earlier rounds (the "TTI" there was
  the last long task, not a hanging request). `perf:serve` now compresses proxied
  release data like the CDN (the map's manifest arrives at 206 KB, not 895 KB).

### Pages, before → after (median of 3)

| Route | Profile | LCP | TBT | TTI | Transferred |
| --- | --- | --- | --- | --- | --- |
| home | mobile | 3.76 → 2.43 s (−35 %) | 297 → 52 ms | 9.3 → 7.8 s | 492 → 337 KB |
| home | desktop | 412 → 400 ms | 0 → 0 | 80 → 88 ms | 497 → 341 KB |
| extinctions | mobile | 2.86 → 2.58 s (−10 %) | 102 → 115 ms | 10.0 → 9.1 s | 561 → 379 KB |
| extinctions | desktop | 416 → 404 ms | 0 → 0 | 84 → 88 ms | 561 → 379 KB |
| events | mobile | 2.76 → 2.38 s (−13 %) | 276 → 209 ms | 10.4 → 9.1 s | 597 → 442 KB |
| events | desktop | 416 → 392 ms | 0 → 0 | 100 → 76 ms | 597 → 442 KB |
| research | mobile | 2.69 → 2.47 s (−8 %) | 278 → 145 ms | 10.3 → 9.1 s | 496 → 341 KB |
| research | desktop | 388 → 380 ms | 0 → 0 | 100 → 80 ms | 496 → 341 KB |
| info | mobile | 2.54 → 2.17 s (−15 %) | 271 → 148 ms | 9.4 → 8.5 s | 510 → 355 KB |
| info | desktop | 484 → 496 ms | 0 → 0 | 320 → 304 ms | 510 → 355 KB |

Home's three mobile LCP runs were 3788, 3764, 3708 ms before and 2496, 2432,
2376 ms after. Every route transfers about 155 KB less: the application data
read at start fell from 252 to 94 KB. The ledger route's scripts fell a further
25 KB (303 → 278 KB). In the second round its transfer had grown from 545 to
557 KB: the second round gave the timeline behind every page its own outline of
the packs (6.5 KB gzip), while the ledger still loaded the full content with
every claim and source, so the ledger route carried both. The evidence is now
split off, and the route is 182 KB below where it was. CLS is 0 everywhere; extinctions mobile TBT moved within run-to-run
noise (runs 102, 129, 100 ms before; 98, 115, 151 ms after).

### Remaining

* The map's first coastline frame waits for release data outside this
  repository: the map manifest (206 KB Brotli) and the coastline for the age
  (`ma-0065`, 649 KB gzip). Receiving it from the runtime-data worker costs
  34–51 ms of the main thread (structured clone of the reply).
* The catalogue chunk (67 KiB gzip, tree, details and catalogue pages) still
  holds the extinction content through `mergeExtinctionEvents`, so the ledger's
  events are in two chunks; all scripts grew from 1046.5 to 1084.0 KiB gzip.
* Mobile TTI (7.8–9.1 s) is the end of the map's later loading (release data
  and its drawing), not of the page's own content.

## Fourth round, 2026-12-09 (Orbcraft 0.14.2)

Measured locally with `perf:serve` (application data from the build's snapshot;
the production database was not touched) on one machine shared with other
builds, alternating the build of `6ed1948` (before, end of the third round) and
of this round (after), one run per invocation, three each, median. Raw runs:
`docs/perf/round4-pages.json`; bundles: `docs/perf/round4-before-bundle.json`,
`docs/perf/round4-after-bundle.json`. Local preview as in the third round:
`node scripts/check.mjs`, then `node scripts/perf/serve.mjs --port 52943 --dir site`.

### What changed

* **Orbcraft 0.14.2** ships one file per source module. Without a change, the
  vendor group's merging of small entry-aware groups put map modules, Capacitor's
  web shims and workbox-window into the ledger route (63.8 → 74.1 KiB gzip). The
  modules the first screen reads (data loading, worker RPC) now form one
  `vendor~index~orbcraft` chunk and the rest of Orbcraft is grouped by the
  entries that use it without merging (`vite.config.ts`). The seven root-entry
  imports (`createProjection`, `circularMeanLongitude`, `qualityPresets`,
  `equalAreaCell`, `sphericalMapCollection` and the projection helpers) have no
  narrower public entry; with per-module files they bring only
  `core/projection`, `core/sphere`, `core/quality` and
  `geometry/projectionGeometry` (5.0 kB together) and d3-geo. Orbcraft modules in
  the first screen: 11 (41.7 kB) → 10 (35.5 kB), the largest `data-verified`,
  `data-cache`, `data-concurrency`, `render/workerRpc`, `data-stream`.
* **d3-geo out of the first screen**: the store took a projection change and
  normalized the view itself, which imported Orbcraft's projections and d3-geo
  (12.5 KiB gzip) into the first screen; the map and the route now pass the
  normalized view (first screen 129.1 → 118.4 KiB gzip).
* **No Intl.NumberFormat at start**: the language context created one on its
  first render (24–28 ms at 4× CPU slowdown, inside the first long task). It is
  now created on the first `number()` that needs one, and non-negative safe
  integers are grouped without it, as Orbcraft's `formatAgeValue` does (identical
  text for 5,000,100 values in en-US and zh-CN). Home creates none.
* **Catalogue without the extinction content**: `events.json` already holds the
  settlements as the API and the snapshot serve it (merging again gives the same
  231 events byte for byte); the local data plugin merges them at build time and
  the catalogue no longer imports `config/extinction-content.mjs` (catalogue
  scripts 70.1 → 1.7 KiB gzip; all scripts 1084.0 → 1018.8).
* **Time scale**: `src/constants.ts` read two numbers from the `time-scale.json`
  document, the same JSON as the ICS chart the geology chunk holds; it reads the
  chart, so the first screen no longer requests that document (application data
  at start 97.1 → 82.9 KiB gzip, one API request fewer).
* **Map worker replies**: the runtime-data worker returns a map frame packed
  (`packReply`, transferred buffers). Receiving the 65 Ma coastlines (2,547
  features) took 28.8 ms of the main thread at 4× CPU slowdown as a structured
  clone and takes 18.5 ms with unpacking (median of seven alternating runs).
* **Brotli for application documents**: the snapshot writes `<path>.br` (quality
  11) beside every document and `/api/evo` sends it as it is to clients that
  accept Brotli when it answers from the snapshot. The CDN's own compression
  sent `navigation/atlas-ontology.json` as 56.0 kB (34.6 at quality 11),
  `events~timeline.json` 16.4 (12.9) and `time-scale.json` 15.5 (10.6). Static
  scripts stay with the CDN's compression (the React chunk 58.4 kB instead of 49.3).
* Not applicable here: 0.14.2's region culling and `createViewRaster` fixes (the
  map uses its own vector scenes and worker; no `drawRegions`, painter or view
  raster). Ledger searches: the same hits, scores and order for 1,980 queries;
  per query 26.2 → 15.8 µs (board) and 6.5 → 4.2 µs (site search) under Node.
  `outlineContentPack`'s `places`/`relations` options change nothing in
  `virtual:evo-extinction-outline` (it holds events only).

### Pages, before → after (median of 3)

| Route | Profile | LCP | TBT | TTI | FCP | Transferred |
| --- | --- | --- | --- | --- | --- | --- |
| home | mobile | 2.47 → 2.35 s (−5 %) | 83 → 87 ms | 7.76 → 7.79 s | 1668 → 1364 ms | 337 → 285 KB |
| home | desktop | 408 → 412 ms | 0 → 0 | 96 → 92 ms | 96 → 92 ms | 341 → 290 KB |
| extinctions | mobile | 2.40 → 2.17 s (−10 %) | 104 → 77 ms | 8.80 → 8.58 s | 1400 → 1224 ms | 379 → 337 KB |
| extinctions | desktop | 408 → 400 ms | 0 → 0 | 88 → 80 ms | 88 → 80 ms | 379 → 337 KB |
| events | mobile | 2.46 → 2.32 s (−5 %) | 178 → 204 ms | 9.06 → 9.09 s | 1456 → 1288 ms | 442 → 390 KB |
| events | desktop | 392 → 400 ms | 0 → 0 | 76 → 96 ms | 76 → 96 ms | 442 → 390 KB |
| research | mobile | 2.48 → 2.08 s (−16 %) | 158 → 261 ms | 9.11 → 8.68 s | 1444 → 1292 ms | 341 → 289 KB |
| research | desktop | 376 → 364 ms | 0 → 0 | 76 → 68 ms | 76 → 68 ms | 341 → 289 KB |
| info | mobile | 2.24 → 2.02 s (−10 %) | 102 → 184 ms | 8.37 → 8.26 s | 1504 → 1424 ms | 355 → 303 KB |
| info | desktop | 380 → 372 ms | 0 → 0 | 92 → 104 ms | 92 → 104 ms | 355 → 303 KB |

Home's mobile LCP runs were 2480, 2468, 2396 ms before and 2248, 2352, 2620
after. TBT on this machine drifts with the other builds running on it: research
mobile in five more alternating runs was 136 → 177 ms (before 115–238, after
43–197), and a build without the d3-geo change alternated with this round gave
249 and 245 ms an hour later, so the TBT differences above are within the noise;
the first screen's long task no longer holds the 24–28 ms number formatter.

### Remaining

* The map's first coastline frame still waits for release data outside this
  repository: the whole map manifest (895 kB, 177 kB Brotli at quality 11, about
  206 kB from the CDN) and the 65 Ma coastline (649 kB gzip). The first frame needs
  three layers' 65 Ma entries and the manifest's metadata, 3.4 kB (1.2 kB Brotli),
  or 10.7 kB (2.3 kB) with every frame age of those layers for later selection;
  the coastline layer's full frame list is 91 kB (20 kB). Splitting the manifest
  is a decision about the data release.
* Mobile TTI (7.8–9.1 s) is still the end of the map's later loading.
* The ledger route's chunk is mostly its events (`virtual:evo-ledger`, 36 KiB
  gzip of 64.3); its LCP element is the page's method note, rendered with the page.
* Orbcraft gaps met: `sendCached` (`/server`) passes gzip bodies through but has
  no pre-encoded Brotli body, so `api/evo.js` writes that answer itself;
  `localeNumber` (`content/numberFormat`) is not exported, so the integer
  grouping is repeated in `src/i18n/index.tsx`.

## Fifth round, 2026-12-09 (Orbcraft 0.14.3)

Measured locally with `perf:serve` (application data from the build's snapshot;
the production database was not touched) on one machine shared with other
builds, alternating the build of `7301dbf` (before, end of the fourth round) and
of this round (after), one run per invocation, three each (seven for home on
mobile), median. Raw runs, the API answer tables and the map worker's frame
times: `docs/perf/round5-pages.json`; bundles: `docs/perf/round5-before-bundle.json`,
`docs/perf/round5-after-bundle.json`. Local preview as before:
`node scripts/check.mjs`, then `node scripts/perf/serve.mjs --port 52954 --dir site`.

### What changed

* **Orbcraft 0.14.3**: the three content packs keep their SHA-256, the first
  screen stays 17 requests and 118.8 KiB gzip, and still frames of five routes
  differ only on home's map, by no more than two loads of one build differ.
  The region-drawing corrections, `mountViewport`'s size reads, the legs modules
  and `createViewRaster`'s notes do not reach Evo (no `drawRegions`, view raster
  or legs; the map's size follows window resizes, panel toggles, rotation, route
  changes and a hidden host exactly as before, and dragging the map runs no
  layout inside an animation frame before or after).
* **Snapshot answers through `sendCached`**: `api/evo.js` answers snapshot
  documents with Orbcraft's `acceptsEncoding` and `sendCached({encoding: 'br'})`
  instead of its own Brotli answer. Clients that accept Brotli get the build's
  bytes as before; the rest get the same `.br` copy decoded instead of fetching
  the 3–30 times larger JSON file. `time-scale.json` no longer fetches a `.br`
  copy the snapshot has not held since the first screen stopped reading it.
  Of 240 local answers (GET/HEAD × five `Accept-Encoding` × six `If-None-Match`
  × four documents) 168 are identical; the rest differ by `br;q=0` counting as
  refused, `If-None-Match: *` answering 304, `X-Content-Type-Options: nosniff`
  on Brotli answers and HEAD answers without `Content-Length`. On Vercel only a
  request that also names gzip (as browsers do) reaches the function with `br`;
  `br` or `br;q=0` alone arrive rewritten and get the CDN's own compression.
* **Numbers through `localeNumber`**: the language context formats with
  Orbcraft's function instead of a copy of its integer grouping; it also writes
  positive numbers with one to three decimals without `Intl.NumberFormat`. Same
  text for 840,050 values under Node and 360,024 in Chrome. No route's first
  screen creates a formatter before or after; dragging the map sends 19 values
  through one instead of 69 (the negative view centres).
* **Map worker with `viewGeometry`**: the worker gives d3 only what each view
  draws (after the preview detail, kept per projection so that repaints at rest
  reuse their paths). The 65 Ma layers' 105,943 points become 55,895–83,291 at
  zoom 2 and 1,548–16,224 at zoom 4 and 6 on a phone; the 194 path strings are
  identical in 18 views, still frames differ no more than two loads of either
  build, hover labels are the same. The worker's median frame while dragging
  (mobile profile, three alternating runs): zoom 2 45.3 → 39.3 ms, zoom 4
  72.6 → 8.8, zoom 6 82.8 → 5.8, and the same drag delivers 26 frames instead
  of 8. A whole-world desktop view leaves nothing out and pays 0.03–0.05 ms for
  the judgment. The worker script grows 12.4 → 19.6 KiB gzip. The page paints
  vectors itself only under terrain and keeps painting them whole there: a
  dynamic import of `/overlays` let the entry-aware chunk groups move the
  module into the map route's static chunks (40.2 → 48.5 KiB gzip).

### Pages, before → after (median of 3; home mobile of 7)

| Route | Profile | LCP | TBT | TTI | FCP | Transferred |
| --- | --- | --- | --- | --- | --- | --- |
| home | mobile | 2364 → 2352 ms | 92 → 121 ms | 7.71 → 7.65 s | 1368 → 1352 ms | 285 → 285 KB |
| home | desktop | 420 → 396 ms | 0 → 0 | 104 → 80 ms | 104 → 80 ms | 290 → 290 KB |
| extinctions | mobile | 2192 → 2144 ms | 94 → 92 ms | 8.70 → 8.67 s | 1256 → 1220 ms | 337 → 337 KB |
| extinctions | desktop | 392 → 392 ms | 0 → 0 | 76 → 72 ms | 76 → 72 ms | 337 → 337 KB |
| events | mobile | 2296 → 2308 ms | 186 → 164 ms | 9.15 → 9.23 s | 1276 → 1344 ms | 390 → 390 KB |
| events | desktop | 392 → 388 ms | 0 → 0 | 72 → 76 ms | 72 → 76 ms | 390 → 390 KB |
| research | mobile | 2028 → 2124 ms | 284 → 253 ms | 8.72 → 8.91 s | 1304 → 1336 ms | 289 → 289 KB |
| research | desktop | 376 → 376 ms | 0 → 0 | 76 → 76 ms | 76 → 76 ms | 289 → 289 KB |
| info | mobile | 1940 → 1868 ms | 237 → 187 ms | 8.48 → 8.37 s | 1308 → 1236 ms | 303 → 303 KB |
| info | desktop | 504 → 488 ms | 0 → 0 | 388 → 312 ms | 388 → 312 ms | 303 → 303 KB |

Home's mobile LCP runs were 2224, 2252, 2408, 2372, 2256, 2388, 2364 ms before
and 2804, 2352, 2248, 2360, 2404, 2236, 2312 after; its TBT ranged 47–142 ms
before and 37–192 after. Nothing this round changes the first screen beyond the
147-byte number module, so these differences are within the machine's noise.

### Remaining

* The map's first coastline frame still waits for release data outside this
  repository (the 895 kB map manifest and the 649 kB gzip 65 Ma coastline), and
  mobile TTI (7.6–9.2 s) is still the end of the map's later loading; splitting
  the manifest is a decision about the data release.
* The ledger route is still mostly its events (`virtual:evo-ledger`).
* Orbcraft gaps met: `localeNumber` still creates a formatter for negative
  numbers (the map's view centre while dragging, about 20 ms once at 4× CPU);
  `sendCached` sends HEAD without `Content-Length`; `paintMapGeometry`
  (`/canvas`) does not apply `viewGeometry` itself, so the site repeats its
  preview-detail rule to keep `mapDisplayDetail`'s cache.

## Sixth round, 2026-12-10 (Orbcraft 0.14.4)

Measured locally with `perf:serve` (application data from the build's snapshot;
the production database was not touched) on one machine shared with other
builds, alternating the build of `5042f17` (before, Orbcraft 0.14.3) and of this
round (after). Raw runs, the API answer tables, the number-formatter counts and
the map worker's frames and points: `docs/perf/round6-pages.json`; bundles:
`docs/perf/round6-before-bundle.json`, `docs/perf/round6-after-bundle.json`.
Local preview as before: `node scripts/check.mjs`, then
`node scripts/perf/serve.mjs --port 52954 --dir site`.

### What changed

* **Orbcraft 0.14.4**: the three content packs keep their SHA-256, the first
  screen stays 17 requests (121,776 → 121,816 bytes gzip), all scripts
  1,153,614 → 1,154,510 (the map vector worker 20,068 → 20,904). Still frames of
  five routes on desktop and mobile differ from 0.14.3 by 0–49 pixels where two
  loads of the same build differ by 0–52.
* **`sendCached` answers**: `time-scale.json` is the one document still answered
  with `gzip: true` without the database (the database path is the other); a
  client that accepts gzip now gets the ETag `"<sha>-gzip"`. Of 320 local answers
  (GET/HEAD × five `Accept-Encoding` × eight `If-None-Match` × four documents)
  198 are identical to 0.14.3; the rest are the new ETag (and the 304 it now
  earns only from the gzip representation: `"<sha>"` answers 304 only to clients
  that do not accept gzip, `"<sha>-gzip"` only to those that do) and HEAD answers
  that now carry `Content-Length`. GET and HEAD headers are equal in all 160
  pairs.
* **Negative numbers without a formatter**: dragging the home map on the mobile
  profile created one `Intl.NumberFormat` (15.9, 25.7, 27.7 ms at 4× CPU) and
  sent 43–44 negative view centres through it before; after, no formatter is
  created and none is called (three alternating runs each).
* **Map worker**: Evo's maps are Equal Earth (the default) and Mercator at
  precision 0.7, with no globe. 0.14.4's rule applies to Mercator only. Over the
  224 views a drag sequence sent to the worker (z2–z6, both projections, preview
  and rest), the 194 shapes' path strings are the same in every view (836 shapes
  that 0.14.3 handed over as geometry drawing nothing are now `null`). Points
  given to d3, median per preview frame: Mercator z2 22,065 → 15,959 (of
  26,268), z4 7,254 → 5,114 (of 57,784), z6 2,353 → 2,155 (of 68,923); Equal
  Earth unchanged (26,268 at z2, 5,991 at z4, 1,522 at z6). The worker's median
  frame while dragging (mobile profile, five alternating runs): Mercator z2
  36.6 → 32.5 ms, z4 9.8 → 7.3, z6 4.4 → 4.2; Equal Earth z2 35.7 → 34.4,
  z4 10.7 → 10.7, z6 5.4 → 5.7 (noise: the same work).

### Pages, before → after (median of 3)

| Route | Profile | LCP | TBT | TTI | FCP | Transferred |
| --- | --- | --- | --- | --- | --- | --- |
| home | mobile | 2440 → 2400 ms | 191 → 228 ms | 7.98 → 8.07 s | 1464 → 1500 ms | 285 → 285 KB |
| home | desktop | 440 → 460 ms | 0 → 0 | 116 → 112 ms | 116 → 112 ms | 290 → 290 KB |

Home's mobile TBT ranged 84–376 ms before and 172–242 after; nothing this round
changes the first screen beyond 40 bytes, so these differences are noise.

### Remaining

* Equal Earth, the default projection, is not one of the maps 0.14.4 reads by
  formula, so its whole-world z2 view still gives d3 every preview point
  (about 34 ms a frame at 4× CPU).
* The map's first coastline frame and mobile TTI still wait for release data
  outside this repository; splitting the manifest is a decision about the data
  release. The search fold is also left to the user.
* Orbcraft gap met: `paintMapGeometry` (`/canvas`) does not apply
  `viewGeometry` itself, so `src/utils/mapVectorRendering.ts` keeps about 20
  lines that repeat its preview-detail rule, keep the viewed geometry per
  projection and map hit indices back.

## Seventh round, 2026-12-10 (map start document, search fold)

The two items left to the user, decided by the coordinator's criteria (keep a change
only if alternating runs show a gain with the same picture and content). Measured
locally with `perf:serve` (application data from the build's snapshot; the database
was not touched) on a machine shared with other agents' builds (sampled load 0 % of
32 logical CPUs between runs), alternating the build of `17b575c` (before) and of
this round (after). Raw runs, map timelines, still-frame differences and the fold
comparison: `docs/perf/round7-pages.json`; bundles: `docs/perf/round7-before-bundle.json`,
`docs/perf/round7-after-bundle.json`. Local preview as before:
`node scripts/check.mjs`, then `node scripts/perf/serve.mjs --port 52954 --dir site`.

### What changed

* **Map start document instead of waiting for the whole manifest.** The release data
  is not changed. The build writes `/evo/map-start.json` (`scripts/map-start.mjs`,
  8.4 kB, 2.6 kB on the wire): the release map manifest's own frame entries for the
  timeline's start age (66 Ma) and their neighbours in every layer, made from the
  manifest whose SHA-256 the release's `current.json` names (checked at build time)
  and carrying that SHA-256; the build also checks that every layer resolves 66 Ma
  from it exactly as from the whole list. The page uses it only when the
  `current.json` it reads names the same manifest and only at that age; the frames
  themselves are checked against their SHA-256 as before. The whole manifest
  (895 kB, 214 kB on the wire) is read once the start frames have arrived, or at
  once when the start document is unusable or another age is asked for.
  `perf:pages` throttles only the page's own requests, not a worker's, so the map's
  release data arrived unthrottled in earlier rounds; this round's map timeline
  throttles the workers too (slow 4G, 4× CPU, five alternating runs, median):

  | | before | after |
  | --- | --- | --- |
  | map layers requested | 4281 ms (after the manifest, 2798–4233) | 2803 ms (after the start document) |
  | plate boundaries / polygons arrived | 4686 / 4936 ms | 3315 / 3613 ms |
  | 65 Ma coastline arrived | 7838 ms (7756–7891) | 6584 ms (6567–6715) |
  | TTI (end of the last long task) | 8247 ms (8213–8328) | 7035 ms (6982–7166) |
  | whole manifest arrived | 4233 ms | 8226 ms |
  | LCP / FCP / TBT | 2512 / 1548 / 248 ms | 2572 / 1536 / 224 ms |

  Still frames of home on desktop and mobile, at rest and after a timeline drag, differ
  between the builds by 4–57 pixels (largest channel difference 1–11) where two loads
  of one build differ by 5–61, apart from one load of each build that differs from
  every other by about 15,000–18,000 pixels of at most 7–14 levels; the layer
  controls, the frame ledger (requested age, each layer's selected frame) and the
  source line are the same text before and after the drag. Dragging the timeline
  while the start frames are still arriving reads the manifest at once and ends on
  the same frames (355 Ma) as before.
* **Search fold: Orbcraft's default.** The ledger's `q` search and the site search's
  ledger names folded by lower case only; they now use `createScanSearch`'s default
  fold (NFKD, combining marks removed, lower case). Over 10,252 queries (every word of
  every searched value in its own, lower, upper and accent-free spelling and their
  prefixes from three letters, every Chinese character and pair, the ids and 60
  likely searches) the ledger search answers 18 differently and the site search 2,
  and in all 20 the default finds more and loses nothing: `quebec`/`que…` finds
  Manicouagan (Québec), `yucatan` finds Chicxulub (Yucatán), full-width `ＰＥＴＭ` and
  `Ｋ－Ｐｇ` (as a Chinese input method writes them) find PETM and K–Pg. The one
  broadening is `qué`, which now also finds the Grande Coupure through "Quercy".
  Cost under Node on this machine (15 alternating rounds, median of three
  invocations): the first search, which folds the 60 events, 0.25 → 0.67 ms for the
  ledger and 0.09 → 0.18 ms for the site search; a query 16.4 → 17.5–18.2 µs and
  5.2–5.5 → 5.6–6.0 µs. Both run once per keystroke over 60 events, far below a frame.
* The first screen stays 17 requests (121,816 → 121,913 bytes gzip); all scripts
  1,127.5 → 1,127.6 KiB gzip.

### Pages, before → after (median of 3)

| Route | Profile | LCP | TBT | TTI | FCP | Transferred |
| --- | --- | --- | --- | --- | --- | --- |
| home | mobile | 2612 → 2568 ms | 245 → 264 ms | 8.30 → 7.08 s | 1552 → 1532 ms | 285 → 288 KB |
| home | desktop | 488 → 508 ms | 0 → 0 | 140 → 156 ms | 140 → 156 ms | 290 → 293 KB |
| extinctions | mobile | 2508 → 2448 ms | 160 → 143 ms | 9.35 → 8.01 s | 1476 → 1468 ms | 337 → 340 KB |
| extinctions | desktop | 436 → 440 ms | 0 → 0 | 104 → 108 ms | 104 → 108 ms | 337 → 340 KB |

Mobile TTI runs: home 8270, 8296, 8388 before and 7080, 7231, 6674 after;
extinctions 9352, 9559, 9276 before and 8009, 8161, 7746 after. The pages
transfer 2.9 kB more (the start document); the whole manifest now arrives after the
first frames instead of before them. LCP, FCP and TBT differences are within the
noise of earlier rounds.

### Remaining

* The 65 Ma coastline (649 kB gzip) is still the end of the map's first loading on a
  phone; a lighter first coastline would be a change to the data release.
* Equal Earth's whole-world z2 view still gives d3 every preview point (about 34 ms a
  frame at 4× CPU); the map worker's Orbcraft gap (`paintMapGeometry` without
  `viewGeometry`) is unchanged.
* The database stays as it is (Neon quota); the API answers from the snapshot.

## Eighth round, 2026-12-10 (Orbcraft 0.15.0)

Measured locally with `perf:serve` (application data from the build's snapshot; the
database was not touched), alternating the build of `3a9b78a` (before, Orbcraft 0.14.4)
and of this round (after); the upgrade alone (`7a687f1`) served as a third build for the
still frames of the replacement. Raw runs, the 247 replayed worker views, still-frame
differences and tooltips: `docs/perf/round8-pages.json`; bundles:
`docs/perf/round8-before-bundle.json`, `docs/perf/round8-after-bundle.json`. Local preview
as before: `node scripts/check.mjs`, then `node scripts/perf/serve.mjs --port 52954 --dir site`.

### What changed

* **Orbcraft 0.15.0** (own commit): the three content packs keep their SHA-256, the first
  screen stays 17 requests (121,913 → 121,914 bytes gzip), all scripts 1,154,705 →
  1,159,235 bytes gzip, the map route 114.1 → 114.8 KiB (the projection registry) and the
  map vector worker 20,904 → 23,932 bytes, which is the library's growth alone; its budget
  rises to 23.8 KiB (see Budgets). No code change was needed: the site's two projections
  are core ids, it uses neither `TimeAxis` nor `drawRegions`. Still frames of five routes
  on desktop and mobile differ from 0.14.4 no more than two loads of one build differ
  (info on mobile first differed by about 4,470 pixels of at most 6 levels in both
  pairs: the screenshot was taken while the map was still changing frames; taken 12 s
  after load the builds differ by 8 pixels where one build differs by 3–16, and by 0 with
  the canvases hidden).
* **Path strings**: the map worker's 247 render requests of one drag sequence (Equal Earth
  and Mercator, zoom 2–6, while dragging and at rest, 194 shapes of 105,943 points)
  replayed under Node with a canvas that records every call and every path's commands.
  Under 0.15.0 each shape's culled path is the same string as its whole path in every
  view; against 0.14.4 the visible canvas calls and the hits are the same in all 247
  views (in 18 chosen views — each projection at zoom 2, 4 and 6, one at rest and two
  while dragging — all 194 strings). What goes are the empty paths of shapes that
  0.15.0 now knows draw nothing (437 of 970 in the Equal Earth z2 rest views).
* **The worker's view culling is Orbcraft's**: `src/utils/mapVectorRendering.ts` passes
  `{view: viewGeometry}` to `paintMapGeometry` instead of applying the preview detail,
  keeping the viewed geometry per projection and mapping hit indices back itself
  (28 lines removed, 10 added). In all 247 views the canvas calls, the hits with their
  indices and paths, and the points given to d3 are identical to the old layer's; the
  tooltips under 540 pointer positions on home (both projections, zoom 2 and 4) are the
  same text (357 with a tooltip); still frames of five routes on desktop and mobile
  differ from the upgrade-only build no more than two loads of one build differ. The
  worker shrinks 23,932 → 23,786 bytes gzip.
* **Equal Earth is culled by its formula**. Points given to d3 per preview frame on the
  phone (median) and the worker's drag frame (mobile profile, 412×823, page at 4× CPU;
  Chrome refuses CPU throttling on a dedicated worker — "Operation is only supported
  for pages, not workers" — so the worker runs at full speed, as in earlier rounds;
  ten alternating runs, median), with the same views painted under Node (median of 7
  per view, three alternating processes):

  | | points to d3 | worker frame | of it geometry | Node paint |
  | --- | --- | --- | --- | --- |
  | Equal Earth z2 | 26,268 → 20,016 (of 26,268) | 28.7 → 26.9 ms | 27.2 → 25.5 | 10.1 → 8.6 ms |
  | Equal Earth z4 | 5,942 → 4,059 (of 57,784) | 5.2 → 5.6 ms | 3.1 → 3.8 | 2.96 → 2.33 ms |
  | Equal Earth z6 | 2,088 → 2,022 (of 68,923) | 4.7 → 4.5 ms | 1.7 → 2.2 | 1.82 → 1.81 ms |
  | Mercator z2 | 15,798 → 15,673 | 30.4 → 30.7 ms | 27.8 → 29.0 | 6.49 → 6.75 ms |
  | Mercator z4 | 4,865 → 4,865 | 6.6 → 6.8 ms | 4.3 → 5.1 | 2.36 → 2.42 ms |
  | Mercator z6 | 2,079 → 2,079 | 3.8 → 3.9 ms | 1.8 → 2.4 | 1.42 → 1.46 ms |

  The whole-world z2 view gains least in points per shape but most in time: about a
  quarter of its preview points go and its frame is 1.5–1.8 ms shorter. At z4 the points
  fall by a third and the Node paint by a fifth; the worker's frames there are bimodal
  (3.5–8 ms in both builds), so the browser does not resolve it. At z6 the view already
  gave d3 little. Mercator, which 0.14.4 already knew, costs 2–4 % more under Node (the
  checks 0.15.0 adds to draw culled geometry as d3 draws the whole); the worker's
  `geometryMs` reads 0.6 ms more at z4 and z6 in both projections, which the Node paint
  does not show (+0.03–0.06 ms; making the view, 0.04–0.07 ms, is unchanged).

### Pages, before → after (median of 3)

| Route | Profile | LCP | TBT | TTI | FCP | Transferred |
| --- | --- | --- | --- | --- | --- | --- |
| home | mobile | 2276 → 2252 ms | 96 → 44 ms | 6.50 → 6.37 s | 1308 → 1292 ms | 288.1 → 288.6 KB |
| home | desktop | 408 → 412 ms | 0 → 0 | 92 → 96 ms | 92 → 96 ms | 292.6 → 293.7 KB |

Nothing this round changes the first screen beyond one byte; these differences are noise
(home's mobile TBT ranged 47–157 ms before and 41–66 after).

Live, after deploying `1518ce4` (`perf:pages`, home on the mobile profile, seven runs at
17:35–17:38 +08:00 while other agents' headless browsers were running on this machine;
the site's TTFB from here 43–79 ms): LCP 2376, 2388, 2388, 2404, 2452, 2624, 2648 ms,
median 2404 (FCP 2032, TBT 160 ms, TTI 6.96 s). The round before measured 2.78–2.86 s
with the same first screen (it changed by one byte this round), so that was the network
or the machine at the time, not the page.

### Remaining

* Orbcraft gaps met, left to the library: culling for conic maps, transverse Mercator and
  Winkel Tripel (not Evo's maps); thinning of ring points on azimuthal maps under a clip
  circle; the per-frame cost of judging one long line stretch by stretch (cached stretches
  are the library's next step); culling of point geometry.
* The 65 Ma coastline (649 kB gzip) is still the end of the map's first loading on a
  phone; a lighter first coastline would be a change to the data release.
* The database stays as it is (Neon quota); the API answers from the snapshot.

## Ninth round, 2026-12-10 (Orbcraft 0.15.2, projections, guides, fossil records)

Measured locally with `perf:serve` (application data from the build's snapshot; the
database was not touched), alternating the build of the upgrade alone (`1da49dd`,
before) and of this round (after). Raw runs, still-frame differences, the interaction
checks and the drag frames: `docs/perf/round9-pages.json`; bundles:
`docs/perf/round9-before-bundle.json`, `docs/perf/round9-after-bundle.json`. What the
features are and how they are used: `docs/map-projections.md`.

### What changed

* **Orbcraft 0.15.2** (own commit, `1da49dd`): see Budgets. The content packs keep their
  SHA-256 and still frames of five routes on desktop and mobile equal 0.15.0's.
* **Six projections**, Equal Earth still the default: Mollweide and azimuthal equal-area
  (equal-area, for comparing the area of past continents and of fossil distributions; the
  azimuthal view centred on a pole for the polar continents of the Palaeozoic) come from
  `@dajiaohuang/orbcraft/projections`, loaded only when chosen, in the page and in each
  map worker. The choice is written to the URL (`projection=`) and read back from it.
* **Guides** (off by default; the layer panel's "Scale bar and graticule labels"): a scale
  bar at the view's centre on a sphere of WGS84's mean radius (6,371,008.8 m), noting
  "east–west" where the projection's scale differs by direction, and labels for the
  map's 30° graticule (10° when zoomed in) at its edges. The lines are the map's own.
* **Distance between reconstructed positions** (off by default; "Measure distance"):
  click, tap or add the view's centre with the keyboard, up to 20 positions; geodesic
  lengths on the WGS84 ellipsoid (Karney, `/geodesy`). The panel names the
  reconstruction (CAO2024 v2.4, Cao et al. 2024) and its frame, and says that PBDB's
  palaeocoordinates may come from another model.
* **The interval's fossil records as CSV**: PBDB occurrences (CC0) with modern and PBDB
  palaeocoordinates, ages, collection and reference identifiers, from the records the map
  already loaded. `readPointTable` of `/data/points` reads every row of the file back
  (800 of 800 in the Cretaceous, both coordinate pairs). PALEOMAP terrain and the
  reconstruction's coastlines are not exported (they are CC BY with their own citation,
  and the site has no per-point data of them).
* **Chunks**: the guides and the projection entry share Orbcraft's core with the map
  route, which split two of its chunks into four and made home's first map two requests
  longer. `vite.config.ts` now names those two chunks itself, so the map route keeps its
  chunks (tree 13, map 7, explorer 12); the workbench gains one (`fossilCsv`, 957 bytes),
  shared with the map's download.

### Sizes

| | before | after |
| --- | --- | --- |
| First screen | 17 requests, 121,915 B | 17 requests, 121,934 B |
| Map route | 114.9 KiB | 116.5 KiB |
| Map page chunk (`PaleoMap`) | 21,608 B | 22,869 B |
| Map vector worker | 24,700 B | 25,690 B |
| Terrain worker | 14,590 B | 15,593 B |
| Chinese interface text | 104,340 B | 105,594 B |
| All scripts | 1,057,321 B | 1,093,366 B |
| Loaded on demand | — | projections 6,967 B + 6,942 B (page), about 7 kB per worker; guides 2,797 + 6,165 + 2,676 B |

### Pages, before → after

| Route | Profile | LCP | TBT | FCP | Transferred | Runs |
| --- | --- | --- | --- | --- | --- | --- |
| home | mobile | 2346 → 2362 ms | 122 → 132 ms | 1358 → 1410 ms | 288.7 → 291.2 KB | 12 |
| home | desktop | 456 → 468 ms | 0 → 0 | 312 → 284 ms | 293.7 → 296.3 KB | 12 |
| info | mobile | 1996 → 1980 ms | 146 → 174 ms | 1296 → 1344 ms | 307.0 → 309.5 KB | 5 |
| info | desktop | 376 → 376 ms | 0 → 0 | 100 → 96 ms | 307.0 → 309.5 KB | 5 |

Medians. The first screen grows by 19 bytes and the requests are the same; the transfer
grows by the map route's 2.5 KB after the first screen. Home's mobile LCP ranged
2256–2672 ms before and 2256–2624 after (five rounds: 2568 → 2352, seven more: 2328 →
2380), so these differences are within the noise. Before the chunk fix home's mobile LCP
was 2408 → 2508 ms in all three rounds, with the two extra requests.

Dragging home's map with the guides on (scale bar, labels and two measured positions;
desktop, page at 4× CPU, four alternating rounds): median frame 16.7 ms, p90 16.8 ms, as
with them off.

Still frames of five routes on desktop and mobile, two loads each: 0 pixels differ from the
upgrade alone. The interaction checks (desktop in English, a phone in Chinese) pass: six
projections, the URL, the extended chunks fetched only on choice, terrain under Mollweide,
scale bar and labels, measuring by pointer and keyboard, the line following a drag,
clearing, the source lines, the CSV of 800 records; no console errors.

### Remaining

* Library requests: per-projection definitions instead of the whole catalogue (about
  7 kB gzip in each realm to use two projections); a registry write path that costs a
  realm nothing until it registers (about 1 kB now in every worker that may); a writer in
  `/data/points` (CSV, GeoJSON) to pair with `readPointTable`.
* Not adopted: illustrative climate and biomes (they would sit with fossil data);
  insolation (the orbital parameters of deep time are not established); the editor;
  `mvt`, `topojson` and terrain tiles (the site's data are packed geometry and its own
  grids); label keep-out (the site places no map labels); `drawPlaneRegions`.
* The database stays as it is (Neon quota); the API answers from the snapshot.

## Tenth round, 2026-12-10 (Orbcraft 0.15.3)

Measured locally with `perf:serve` (application data from each build's snapshot; the database was
not touched): 0.15.2 (`9776eda`, A), the upgrade alone (`936f03b`, B) and this round (D), runs
alternating. Other agents may have been measuring on the machine at the same time. Raw runs, worker
frames, still frames, the projection checks and the chunk variants: `docs/perf/round10-pages.json`;
bundles: `docs/perf/round10-before-bundle.json` (B), `docs/perf/round10-after-bundle.json` (D).

### What changed

* **Orbcraft 0.15.3** (own commit, `936f03b`): the map vector worker grows 25,690 → 26,731 bytes with
  the library alone (see Budgets); the content packs keep their SHA-256; the first screen stays 17
  requests (121,934 → 121,941 bytes); still frames of five routes on desktop and mobile differ from
  0.15.2 by 0–28 pixels where two loads of one build differ by 0–42, at the same scattered positions.
* **Each extended projection from its own entry**: Mollweide and the azimuthal equal-area map load from
  `@dajiaohuang/orbcraft/projections/mollweide` and `.../azimuthal-equal-area` (`register()`) instead
  of the whole catalogue, in the page and in both map workers, each only when that map is chosen.
  What the page and each worker fetch for them, gzip:

  | | 0.15.2 | 0.15.3, catalogue | 0.15.3, own entries |
  | --- | --- | --- | --- |
  | Page, first extended map | 7,078 B | 8,335 B | 1,349 B (Mollweide), 1,267 B (azimuthal) |
  | Page, both | 7,078 B | 8,335 B | 1,882 B |
  | Map vector worker, first / both | 6,962 B | 8,150 B | 1,231 / 1,778 B |
  | Terrain worker, first / both | 6,967 B | 8,151 B | 1,238 / 1,790 B |

  Code that only *may* register a projection no longer rides in the workers: built without the two
  maps at all, the vector worker is 25,625 bytes and the terrain worker 14,473; with them it is
  25,822 and 14,601 (+197 and +128 bytes, the dynamic imports and `registerProjection`, which shares
  Orbcraft's `core/projection` module with `createProjection`), where the catalogue cost each worker
  about 1 kB (+610 bytes of it go with the entries alone: 26,731 → 26,121 and 15,605 → 14,995).
* **`splitModules()`** (`@dajiaohuang/orbcraft/bundler`) in `plugins` and `worker.plugins`. The
  site had no d3 copy plugin to remove. The two Orbcraft groups that `vite.config.ts` names for the
  map route stay, measured with the plugin:

  | Variant | First screen | Map route (explorer and map, after the first screen) | Vector worker |
  | --- | --- | --- | --- |
  | 0.15.3 | 17 / 121,941 B | 15 requests / 67,058 B | 26,731 B |
  | own entries | 17 / 121,990 B | 15 / 66,467 B | 26,121 B |
  | + `splitModules()`, groups without d3 | 17 / 122,002 B | 16 / 66,046 B | 25,822 B |
  | + `splitModules()`, groups removed | 17 / 122,058 B | 17 / 66,238 B | 25,822 B |
  | + `splitModules()`, d3-geo's parts in the group (this round) | 17 / 121,982 B | 15 / 65,655 B | 25,822 B |

  Without the groups the map route takes two more requests, so they stay. Without d3-geo in the
  second group, the plugin leaves d3-geo's path code, which the map and the lazy guides share and the
  explorer does not use, in a 1.5 kB chunk of its own: one more request on the map route. With the
  parts (`d3-geo.mjs?orbcraft-split=N`) in the group the route keeps its 15 requests and is 1.4 kB
  smaller than 0.15.3 without the plugin. d3-array and d3-geo-projection are not grouped.
* **No d3 projection of the site's own**: every projection on the page and in both workers is made by
  `createProjection` (`src/utils/mapProjection.ts`), which registers its frame, so nothing calls
  `registerProjectionFrame`. The toolbar's projection names stay the site's own (they add "equal-area",
  "poles, hemispheres" and so on to `projectionNames`).

### Sizes

| | 0.15.2 | 0.15.3 | this round |
| --- | --- | --- | --- |
| First screen | 17 requests, 121,934 B | 17, 121,941 B | 17, 121,982 B |
| Map route (budget measure) | 119,272 B | 119,301 B | 117,914 B |
| Map vector worker | 25,690 B | 26,731 B | 25,822 B |
| Terrain worker | 15,593 B | 15,605 B | 14,601 B |
| All scripts (budget measure) | 1,093,366 B | 1,098,090 B | 1,076,362 B |

The first screen's +41 bytes are names: a Capacitor chunk it imports lazily is now called
`vendor~web~…~azimuthal-equal-area~mollweide` (2,676 bytes, unchanged content), and the import map
holds the longer name.

### Map vector worker frames

Home on a phone viewport (412×823, DPR 2), Equal Earth at 66 Ma centred on 0°, 0°, a 40-step drag;
six alternating rounds of A, B and D, CPU not throttled. The first drag frame is the first view of the
preview geometry, the second its second view, steady the median from the fourth on. Medians, ms:

| Zoom | | first | second | steady (geometry) | rest frame after the drag |
| --- | --- | --- | --- | --- | --- |
| 2 | 0.15.2 | 59.3 | 32.1 | 29.1 (27.5) | 77.1 |
| 2 | 0.15.3 | 60.2 | 31.2 | 27.7 (25.9) | 78.8 |
| 2 | this round | 56.9 | 31.6 | 27.6 (26.1) | 75.3 |
| 4 | 0.15.2 | 40.4 | 5.2 | 4.1 (2.6) | 4.1 |
| 4 | 0.15.3 | 38.0 | 5.5 | 4.2 (2.5) | 3.9 |
| 4 | this round | 39.0 | 5.3 | 4.0 (2.6) | 3.6 |
| 6 | 0.15.2 | 39.7 | 3.3 | 3.0 (1.2) | 1.2 |
| 6 | 0.15.3 | 41.4 | 3.8 | 3.2 (1.3) | 1.9 |
| 6 | this round | 41.2 | 4.2 | 3.1 (1.2) | 1.3 |

On the phone the view shows 45.7 % of the sphere at zoom 2 (`shownShare` of the worker's projection
on the 412×823 canvas; 4.8 % at zoom 4), so 0.15.3's 55 % rule does not apply there; the steady frame at
zoom 2 is 5 % faster (29.1 → 27.6 ms, 0.15.3 alone gives the same), zoom 4 and 6 and the first and
second frames are within the noise, and the second frame's extra grouping is not visible.

The rule applies on a desktop canvas (1440×900): zoom 2 shows all of the sphere, zoom 3 73 %. Same
drag, six alternating rounds, DPR 1, medians in ms:

| Zoom | | first | second | steady (geometry) | rest frame after the drag |
| --- | --- | --- | --- | --- | --- |
| 2 | 0.15.2 | 74.5 | 46.6 | 44.8 (43.0) | 195.4 |
| 2 | 0.15.3 | 71.8 | 44.5 | 44.1 (42.4) | 195.4 |
| 2 | this round | 72.6 | 44.8 | 44.1 (42.4) | 194.1 |
| 3 | 0.15.2 | 84.3 | 53.0 | 49.0 (47.4) | 104.2 |
| 3 | 0.15.3 | 83.9 | 50.6 | 48.5 (47.0) | 102.9 |
| 3 | this round | 83.8 | 50.6 | 48.6 (46.8) | 104.7 |

Lines given whole change nothing measurable here (−1 to −4 %, within the noise): at these views 0.15.2
already left almost nothing out, and the frame is d3 projecting and stroking the lines.

### Pages, before → after (B → D, six alternating rounds, medians)

| Route | Profile | LCP | TBT | FCP | TTI | Requests | Transferred |
| --- | --- | --- | --- | --- | --- | --- | --- |
| home | mobile | 2288 → 2308 ms | 52 → 48 ms | 1340 → 1332 ms | 6424 → 6394 ms | 52 → 52 | 291.2 → 290.0 KB |
| home | desktop | 424 → 428 ms | 0 → 0 | 92 → 92 ms | 92 → 92 ms | 60 → 59 | 296.3 → 294.4 KB |

Home's mobile LCP ranged 2272–2352 ms before and 2264–2824 after (one slow run), so the difference
is noise. Still frames of five routes on desktop and mobile, two loads each: B against D differ by
0–54 pixels where two loads of one build differ by 0–57. Choosing each of the six projections on home
(desktop) fetches the two maps' own entries only when chosen (page and vector worker; the terrain worker
only with terrain on), the URL follows, no console errors, and the map's canvas differs from 0.15.3 by
4–27 pixels.

### Remaining

* Library: `registerProjection` shares its module with `createProjection`, so 0.1–0.2 kB of it stays in
  each worker that may register; Orbcraft's `docs/bundling.md` names the same cost.
* `splitModules()` and a site's own chunk groups: the plugin's part ids are not documented as an
  interface. This site matches `d3-geo.mjs?orbcraft-split=N` to keep the map route at 15 requests; if
  the id form changes the route returns to 16 (the budgets would not catch one more request there).
* The database stays as it is (Neon quota); the API answers from the snapshot.

## Eleventh round, 2026-12-10 (Orbcraft 0.15.4)

Measured locally with `perf:serve` (application data from each build's snapshot; the database was
not touched): 0.15.3 (`97122fc`, A), the upgrade alone (`bdb4288`, B), the writer and `splitSource`
with the ledger's writer in its route (`3cc89e2`, C) and this round (`6aa9052`, D), runs alternating.
Other agents may have been measuring on the machine at the same time. Raw runs, worker frames, still
frames and the CSV comparison: `docs/perf/round11-pages.json`; bundles:
`docs/perf/round11-before-bundle.json` (A), `docs/perf/round11-after-bundle.json` (D).

### What changed

* **Orbcraft 0.15.4** (own commit, `bdb4288`): the map vector worker grows 25,822 → 26,311 bytes with
  the library alone (Winkel tripel's frame and the idle preparation of lines in `viewGeometry`); the
  terrain worker 14,601 → 14,570; the content packs keep their SHA-256; still frames of five routes on
  desktop and mobile differ from 0.15.3 by 0–36 pixels where two loads of one build differ by 0–46.
  Each projection's entry is now one chunk: choosing Mollweide fetches 830 bytes in 2 requests on the
  page (1,448 in 3 before) and 698 bytes in 1 in the vector worker (1,267 in 2); the azimuthal map 713 in
  2 and 570 in 1 (1,391 in 3 and 1,190 in 2).
* **CSV writers**: `src/services/fossilCsv.ts` and `ledgerCsv` in `src/components/extinctions/ledgerView.ts`
  write with `writeDelimited` from `@dajiaohuang/orbcraft/data/points` (`{formulaGuard: true, newline:
  '\n'}` and `{newline: '\n'}`); both `csvCell` functions are gone. Compared byte for byte with the old
  functions, under Node on the same records and in the browser on the downloaded files:

  | Export | Old | New |
  | --- | --- | --- |
  | Ledger, both packs (60 events) and the page's download | 34,840 B | identical |
  | Fossils, each of the twelve periods (13,600 records; Cretaceous 800) | e.g. Cretaceous 117,963 B | the old text plus a final line break (117,964 B) |

  The fossil file now ends its last record with a line break, as RFC 4180 and the ledger's file end
  theirs; `parseDelimited` and `readPointTable` read the same 800 records. Cases that are not in the data
  differ in two ways: a field holding a byte order mark is now quoted, and -0 is written as `-0` (the
  reader gives -0 back). Formula guards, quotes, commas, CR, LF, empty and missing fields are the same.
* **Where the writer loads**: imported by the ledger, the writer (548 bytes) became a chunk of the ledger
  route shared with the data lab and the fossil download, and the ledger's mobile LCP went 2,246 →
  2,524 ms (B 2,264; six alternating rounds). `ledgerCsv` now imports the writer when the download panel
  opens (2 requests, 733 bytes); the first-screen chunk group's `data-*` pattern no longer takes
  `data-points.js` (it had moved it to the first screen, +401 bytes, once it was imported lazily).
* **`splitSource`**: the map route's chunk group in `vite.config.ts` matches d3-geo's split parts by
  `splitSource(id)` instead of the `?orbcraft-split=N` pattern. The map route keeps its 15 requests.
* **Projection names**: the toolbar keeps the site's own names, which add what each map preserves
  ("equal-area" and so on); there was no name table to replace with the new constants.

### Sizes

| | 0.15.3 | 0.15.4 | this round |
| --- | --- | --- | --- |
| First screen | 17 requests, 121,982 B | 17, 121,999 B | 17, 122,021 B |
| Map route (explorer and map) | 15 requests, 65,655 B | 15, 65,656 B | 15, 65,681 B |
| Map route (budget measure) | 117,914 B | 117,903 B | 117,903 B |
| Ledger route (budget measure) | 65,759 B | 65,759 B | 65,930 B |
| Map vector worker | 25,822 B | 26,311 B | 26,311 B |
| Terrain worker | 14,601 B | 14,570 B | 14,570 B |
| All scripts (budget measure) | 1,076,362 B | 1,075,634 B | 1,076,487 B |

### Map vector worker frames

Home on a phone viewport (412×823, DPR 2), Equal Earth at 66 Ma centred on 0°, 0°, a 40-step drag; six
alternating rounds of A and C (the worker is the same in D), CPU not throttled; the machine was busier
than in the tenth round. Medians, ms:

| Zoom | | first | second | steady | rest frame after the drag |
| --- | --- | --- | --- | --- | --- |
| 2 | 0.15.3 | 69.2 | 37.7 | 41.8 | 137.1 |
| 2 | 0.15.4 | 61.8 | 30.6 | 38.5 | 136.0 |
| 4 | 0.15.3 | 44.3 | 6.5 | 7.5 | 8.2 |
| 4 | 0.15.4 | 50.1 | 6.6 | 7.0 | 8.5 |
| 6 | 0.15.3 | 49.7 | 6.8 | 5.2 | 3.6 |
| 6 | 0.15.4 | 55.5 | 3.9 | 5.1 | 3.2 |

All within the noise (first frames ranged 39–90 ms in both builds). The phone view at zoom 2 shows
45.7 % of the sphere, inside 0.15.4's 0.4–0.55 band, but the band's first-sight rule needs
`requestIdleCallback`, which a dedicated worker does not have, so the worker draws as with 0.15.3.

### Pages (medians of alternating rounds)

| Route | Profile | Rounds | LCP | TBT | FCP | TTI | Requests |
| --- | --- | --- | --- | --- | --- | --- | --- |
| home | mobile | 6 (A, C) | 2318 → 2316 ms | 117 → 46 ms | 1336 → 1354 ms | 6610 → 6558 ms | 52 → 52 |
| home | mobile | 4 (A, D) | 2306 → 2258 ms | 93 → 96 ms | 1334 → 1300 ms | 6464 → 6428 ms | 52 → 52 |
| home | desktop | 6 (A, C) | 428 → 430 ms | 0 → 0 | 92 → 88 ms | 92 → 88 ms | 60 → 60 |
| extinctions | mobile | 6 (A, B, C) | 2246 / 2264 / 2524 ms | | | | 56 / 56 / 57 |
| extinctions | mobile | 6 (A, B, D) | 2214 / 2226 / 2204 ms | 19 / 27 / 22 ms | 1224 / 1232 / 1232 ms | 7346 / 7346 / 7323 ms | 56 / 56 / 56 |
| extinctions | desktop | 6 (A, C) | 396 → 394 ms | 0 → 0 | 74 → 78 ms | 74 → 78 ms | 56 → 57 |

Home's TBT on mobile ranged 47–246 ms in A and 34–107 in C: noise. D's first screen and map route are C's
to within 25 bytes. Still frames of five routes on desktop and mobile, two loads each:
A against D differ by 0–52 pixels where two loads of one build differ by 0–43, no console errors. Choosing
each of the six projections on home (desktop) in D fetches only the chosen map's entry, the URL follows,
no console errors.

### Remaining

* The tenth round's note on the plugin's part ids is resolved: `splitSource` is a documented interface.
* Library: `registerProjection` still shares its module with `createProjection` (0.1–0.2 kB per worker).
* Library: Rolldown names a chunk by every entry that reaches it, so the data lab's fflate chunk is now
  called `vendor~WorkbenchPages~data-points~fossilCsv` although only the data lab imports it; contents
  and hash are unchanged.
* The database stays as it is (Neon quota); the API answers from the snapshot.

## Twelfth round, 2026-12-11 (Orbcraft 0.15.5)

Measured locally with `perf:serve` (application data from each build's snapshot; the database was
not touched): 0.15.4 (`e93fc28`, A), the upgrade alone (`60a4a93`, B), B with the idle scheduler in the map
vector worker (C, not kept) and this round (`434b081`, D), runs alternating. Other agents may have been
measuring on the machine at the same time. Raw runs, worker frames, still frames and the chunk check:
`docs/perf/round12-pages.json`; bundles: `docs/perf/round12-before-bundle.json` (A),
`docs/perf/round12-after-bundle.json` (D).

### What changed

* **Orbcraft 0.15.5** (own commit, `60a4a93`): the map vector worker grows 26,311 → 27,119 bytes with the
  library alone (`viewGeometry` +810, of which 549 are its culling fix); the terrain worker 14,570 → 14,604;
  the content packs keep their SHA-256; the first screen stays 17 requests (122,021 → 122,022 bytes), the map
  route 15. Still frames of five routes on desktop and mobile differ from 0.15.4 by 0–46 pixels where two loads
  of one build differ by 0–75 (two outliers between two loads of one build, colour difference at most 6).
* **Seam labels** (`6a43f5c`): `graticuleLabels(…, {projection, seamLabels: 'both'})` in `MapGuides.tsx`.
  Where both edges of the map show (zoom 1–1.5 on a phone, up to 2 on a desktop), the seam meridian, 180° on the
  default view, is labelled on both edges; the second label's text runs inwards from its edge. Over 5,040 views
  (six projections, three canvas sizes, zoom 1–6, 35 centres) every other label is 0.15.4's byte for byte and
  252 views gain one. The guides' chunk (loaded when a reader turns the scale bar on) is 2,817 → 2,926 bytes.
* **The first-screen chunk group names its entries** (`434b081`): `vendor~index~orbcraft` matched
  `data-(?!points)…`, so any Orbcraft data entry imported with `import()` would join the first screen, as
  `data-points.js` did in the eleventh round (Orbcraft's `docs/bundling.md`, "Chunk groups that match a file
  name"). It now names cache, concurrency, persistent, shards, stream and verified. The build is the same file
  for file. A build-time check of the chunks (`moduleIds` against the modules the entry reaches by static imports)
  finds no module reached only through `import()` in a first-screen chunk; `data-points.js` and the new
  `data/pointWriters.js` stay in the CSV downloads' chunk. The other groups test anchored paths (`src/i18n/`,
  `src/services/geology.ts`, Orbcraft's `dist/`), not bare file names.
* **Not kept: `setViewIdle(sliceIdle())` in the map vector worker.** It lets `viewGeometry` prepare lines in idle
  time and give lines first seen on views showing 40–55 % of the sphere to d3 whole (the phone view at zoom 2
  shows 45.7 %). Six alternating rounds, phone (412×823, DPR 2), Equal Earth at 66 Ma centred on 0°, 0°,
  medians in ms (worker `renderMs`; "load" is the first frame with geometry after the page loads, "first" the
  first frame of a 40-step drag):

  | Zoom | | load | first | second | steady | rest after the drag |
  | --- | --- | --- | --- | --- | --- | --- |
  | 2 | B | 98.5 | 57.2 | 29.8 | 25.1 | 82.8 |
  | 2 | C | 104.0 | 58.4 | 29.5 | 25.4 | 79.0 |
  | 4 | B | 20.9 | 39.7 | 5.3 | 3.9 | 3.9 |
  | 4 | C | 21.3 | 40.4 | 5.0 | 4.1 | 4.1 |
  | 6 | B | | 40.5 | 3.7 | 2.8 | 1.7 |
  | 6 | C | | 42.4 | 5.1 | 3.0 | 1.6 |

  No frame is measurably faster (zoom 2 load frames 95–100 ms in B, 99–108 in C), so the worker stays as it was
  (+78 bytes saved).

### What 0.15.5 offers, item by item

| Item | Here |
| --- | --- |
| `VectorEditor.pointerDown` result, still click | Not applicable: the site has no vector editor. |
| `graticuleLabels` `measure` | Not adopted: the library keeps the roundest values first, the site keeps parallels first; with the site's boxes (6 px a character) as `measure`, 967 of 5,040 views keep other labels. The site's dedupe stays (10 lines). |
| `graticuleLabels` `minSpacingPx: [x, y]` | Not adopted, for the same reason (the site spaces by text boxes). |
| `graticuleLabels` `seamLabels: 'both'` | Adopted (above). |
| `matchZoom` / `fitZoom` with definitions, closed-form azimuthal bounds | Not applicable: the site calls neither; changing projection keeps the camera through `normalizeCamera`. |
| `/projections/<id>` `register()` 0.5 kB smaller | Automatic: Mollweide and the azimuthal equal-area map load through `register()` of their entries (page and both workers). |
| `xxxLabel` constants | Not adopted: the toolbar shows each map with what it preserves ("Mollweide (equal-area)", "摩尔威德（等面积）") and nothing reads a bare name; the library's names differ in Chinese ("等积地球" for "Equal Earth（等面积）"). |
| Conic and transverse Mercator frames, transverse Mercator fix | Not applicable: none of the six maps is conic or transverse. |
| Azimuthal long lines judged as runs | Automatic for the azimuthal equal-area map (its clip circle is not a hemisphere); the default map's frames are above. |
| `setViewIdle(sliceIdle())` | Measured, not kept (above). |
| `viewGeometry` +810 B | In the map vector worker (budget reset below). |
| `writeKmlPoints`, `writeGpxWaypoints`, `quoteEntities`, −0 as 0 in KML/GPX | Not applicable: the site writes CSV only (`writeDelimited`, whose cells keep −0 as before). |
| `groundFrame`, `triaxialDistortion`, triaxial geodesics | Not applicable: Earth distances are WGS84 ellipsoid geodesics; the scale bar maps a sphere. |

### Sizes

| | 0.15.4 | 0.15.5 | this round |
| --- | --- | --- | --- |
| First screen | 17 requests, 122,021 B | 17, 122,022 B | 17, 122,021 B |
| Map route (budget measure) | 117,903 B | 117,935 B | 117,936 B |
| Map vector worker | 26,311 B | 27,119 B | 27,119 B |
| Terrain worker | 14,570 B | 14,604 B | 14,604 B |
| Map guides chunk | 2,817 B | 2,817 B | 2,926 B |
| All scripts (budget measure) | 1,076,487 B | 1,077,615 B | 1,077,731 B |

Budgets: the map vector worker 26.2 → 27.0 KiB (27,119 bytes plus 2 %); all scripts stay at 1072 KiB (1.9 %
above the measure), the terrain worker at 14.5 KiB (1.7 %).

### Pages (medians of alternating rounds)

| Route | Profile | Rounds | LCP | TBT | FCP | TTI | Requests |
| --- | --- | --- | --- | --- | --- | --- | --- |
| home | mobile | 6 (A, D) | 2322 → 2304 ms | 109 → 110 ms | 1356 → 1348 ms | 6520 → 6567 ms | 52 → 52 |

A ranged 2232–2668 ms, D 2260–2364. Still frames of five routes on desktop and mobile, two loads each: B against D
differ by 0–43 pixels where two loads of one build differ by 0–4,468 (one outlier of colour difference 6); no
console errors. Home with the scale bar on, phone and desktop at four views: the same labels as B plus 180° on the
right edge at zoom 1 (and the desktop's zoom 2).

Live, after deploying `173ae6c` (2026-12-10 19:13–19:17 UTC, `perf:pages` mobile profile, home): six runs
alternating with the local build D gave 2,678 ms (2,532–3,360) against D's 2,334 locally; six more once the CDN
had the new files gave 2,584 ms (2,404–2,844), TBT 144 ms, TTI 6,933 ms, 52 requests. FCP is about 2,000 ms live
against 1,350 locally in every run, and the assets transfer 217,576 bytes live against 198,490 locally (the CDN
compresses the scripts less than `perf:serve`'s Brotli level); the first screen's files are the same as in the
eleventh round to within a byte, so the 2.5 s target is missed by the live network and CDN, not by this round. The
previous deployment is behind Vercel Authentication and could not be measured alongside.

### Remaining

* Library: `graticuleLabels` has no way to give the site's order (parallels before meridians); with a priority
  option (`order: label => …`) the site's dedupe could be the library's `measure` with no label changed.
* Library: the 0.4–0.55 first-sight rule gives no measurable gain in this worker (above); the frames of a drag
  are d3 projecting and stroking.
* Library: `registerProjection` still shares its module with `createProjection` (0.1–0.2 kB per worker).
* The database stays as it is (Neon quota); the API answers from the snapshot.

## Thirteenth round, 2026-12-11 (home's mobile LCP on the live site)

The twelfth round measured home on a phone at 2,584 ms LCP live against 2,304 locally, with FCP about
2,000 ms live against 1,350. This round finds where the difference comes from and removes most of it. All
runs use the mobile profile of `perf:pages` (412×823, DPR 2, 4× CPU, 150 ms, 1.6 Mbps, cache disabled,
service workers blocked), home, one run per variant in turn; the LCP element is the map's projection summary
in every run. Application data comes from the snapshot (the database was not touched). Raw runs:
`docs/perf/round13-pages.json` (alternations) and `docs/perf/round13-live.json` (after the deployment).

### Where the live time went

Every first-screen file was a CDN hit with a TTFB of 160–430 ms (the 150 ms emulated latency included) and
the connection cost about 30 ms; neither explains 650 ms. Two things did:

* **HTTP/2 shares the bandwidth.** `perf:serve` speaks HTTP/1.1, where the browser's six connections sent the
  entry's chunks first and queued the map's early requests (`scripts/early-start.mjs`: 14 chunks, 2
  stylesheets, 5 documents). Over the CDN's HTTP/2 they all left at once and shared the 1.6 Mbps, so the entry's
  largest chunk (`vendor~index~SpeciesDetail~EvoTree`, 58 kB) finished at 1.87 s instead of 1.03 s. Behind a
  local HTTP/2 front for `perf:serve` the same build gave FCP 1,926 ms, as live: this, not the CDN, was most of
  the FCP gap.
* **The CDN's Brotli is weak.** Vercel compresses static files itself, at a level where Brotli is larger than
  its own gzip (the 58 kB chunk: 58,456 bytes br, 57,460 gzip, 49,311 at quality 11). The first screen and the
  map's chunks transferred 192 kB where quality 11 gives 161 kB, about 0.15 s at 1.6 Mbps. The application
  documents were not affected: `api/evo.js` already sends the build's quality-11 copies.

The hashed assets were also served `public, max-age=0, must-revalidate`, so every repeat visit revalidated
each file; this does not show in the cold-cache measurement.

### What changed

* **The map's early requests wait for the entry's files** (`e069463`, fixed in `e1fd5d9`). The inline script
  still requests the first screen's documents at once, and on the map route starts the map's chunks and
  documents when the modulepreload links and stylesheet that `index.html` lists have loaded or failed (4 s at
  most). The first version waited for every such link in the document, including those the application adds
  once it runs, so live the map waited until 1.9 s and its documents were requested twice; the set is now
  taken when the first of the entry's files loads.
* **Scripts and stylesheets at Brotli quality 11** (`a4429eb`). Vercel does not serve precompressed copies,
  and a rewrite does not apply where a file exists: a first preview that only set `Content-Encoding: br` on
  `/evo/assets/` sent the raw bytes labelled br. `scripts/precompress-assets.mjs`, run by Vercel's build command
  after the hosted build, moves `assets/` into `assets-identity/` (as built) and `assets-br/` (quality 11,
  each checked to decode to the original); `vercel.json` rewrites `/evo/assets/<file>` to the second with
  `Content-Encoding: br` for clients that accept Brotli (`br;q=0` excluded) and to the first for the rest,
  which the CDN compresses as before. The local build keeps `site/evo/assets/`, so `perf:check` and
  `perf:bundle` are unchanged; `perf:serve` now compresses `/evo/assets/` at quality 11 as well.
* **Hashed assets cached for a year** (`public, max-age=31536000, immutable`, `Vary: Accept-Encoding`).
* **Previews answer application documents** (`421f16c`). Behind Vercel Authentication the function's fetch of
  its own snapshot got the login page, sent as a 200 JSON answer, so previews painted nothing (the reason the
  twelfth round could not measure one). The fetch carries the automation bypass (the deployment's
  `VERCEL_AUTOMATION_BYPASS_SECRET` or the request's header); a request that reaches the function has already
  passed the protection. An HTML answer is no longer taken for a snapshot. Production is not protected and is
  unchanged.

Checked live after the deployment: for a script and a stylesheet, `br`, `gzip`, identity, no header and
`br;q=0, gzip` all decode to the built file's SHA-256, a gzip request after a Brotli one still gets gzip, and
404s stay 404s; the three content packs keep their SHA-256; with service workers allowed, four routes
(home, extinctions, events, home in Chinese) load with no console error or failed request, the worker
precaches 109 entries and the map draws.

### Pages (home, mobile)

| Where, when (UTC 2026-12-10) | Variant | Runs | LCP median (range) | FCP median |
| --- | --- | --- | --- | --- |
| Local, HTTP/2 front | `173ae6c` | 6 | 2,578 (2,340–3,076) | 1,926 |
| Local, HTTP/2 front | early start, first version | 6 | 2,420 (2,380–2,460) | 1,186 |
| Live 20:15 | production `173ae6c` | 8 | 2,652 (2,612–2,744) | 2,158 |
| Live 20:15 | preview `e1fd5d9` (early start) | 8 | 2,666 (2,624–2,676) | 1,420 |
| Live 20:24 | production `173ae6c` | 8 | 2,744 (2,692–2,768) | 2,180 |
| Live 20:24 | preview `e1fd5d9` (early start) | 8 | 2,716 (2,572–2,784) | 1,434 |
| Live 20:24 | preview, early start + quality 11 | 8 | 2,490 (2,472–2,548) | 1,318 |
| Live 20:35 | production `a4429eb`, `perf:pages` | 9 | **2,388** | 1,320 |

Live, the early start alone moves FCP by about 0.75 s and leaves LCP where it was: the map's bytes still end
at about 2.0–2.2 s either way, and LCP follows them by the time it takes to run the map's code. Quality 11
takes 37 kB off the bytes requested before LCP (295 → 257 kB) and LCP by about 0.23 s. Both are kept: the
first for FCP, the second for LCP. After the deployment `perf:pages` measured 2,388 ms LCP (target 2.5 s),
1,320 ms FCP, TBT 179 ms (144 in the twelfth round; with FCP 0.7 s earlier, more of the entry's long tasks
fall after it and count), TTI 6,856 ms, 52 requests, assets 179,940 bytes (217,576).

### Remaining

* LCP now follows the last of the map's bytes (`navigation/atlas-ontology.json`, read with top-level await by
  the map's chunks, at about 2.0 s) by about 0.5 s of running the map's code on the 4× CPU. The next steps are
  the map rendering its frame before the ontology arrives, or less work before its first paint.
* Previews must be measured with the automation bypass header; the service worker's registration additionally
  needs the bypass cookie (`x-vercel-set-bypass-cookie`).
* `br;q=0` clients get Brotli from the CDN's own compression, as before this round.
* The database stays as it is (Neon quota); the API answers from the snapshot.

## Fourteenth round, 2026-12-11 (Orbcraft 0.15.6, the map before the navigation tree)

Measured locally with `perf:serve` behind a local HTTP/2 front (`.local/r14/h2.mjs`, as the CDN speaks), mobile
profile of `perf:pages`, home, one run per variant in turn: 0.15.5 (`75e7c1a`, A), the upgrade alone (`7cfc070`,
B) and this round (D). Application data from each build's snapshot; the database was not touched. Other agents
may have been using the machine. Raw runs and still frames: `docs/perf/round14-pages.json`; bundles:
`docs/perf/round14-before-bundle.json` (A), `docs/perf/round14-after-bundle.json` (D).

### What changed

* **Orbcraft 0.15.6** (own commit, `7cfc070`): the map vector worker 27,119 → 27,220 bytes gzip with the library
  alone, the terrain worker 14,604 → 14,558; the first screen stays 17 requests; the three content packs keep
  their SHA-256; the production build holds no text of the development culling warning. Still frames of five
  routes on desktop and mobile differ from A by 0–25 pixels (colour difference at most 12) where two loads of
  one build differ by 0–47 (two outliers between two loads of B, 1,310 and 4,464 pixels of difference at most 8).
* **Graticule labels from the library** (`MapGuides.tsx`): the site's `seam` set, its `pixel[0] < width / 2`
  guess of the edge and its own parallels-first loop with a box test give way to
  `graticuleLabels(…, {projection, seamLabels: 'both', order: 'parallels-first', measure})`, the canvas test in
  the projection the library sees and the edge from `label.side`. Over the 5,040 views of the twelfth round
  (six maps, three canvas sizes, zoom 1–6, 35 centres; `.local/r14/labels.mjs`), with the edge given to the
  second label of a seam pair only, as before, the labels kept, their positions and their edges are the old
  code's in every view. Given to both labels of the pair, as now, 170 views change: the first 180° (at the left
  edge on the default view) runs inwards from its edge instead of hanging half off the map, and in 26 of them
  (desktop and phone at zoom 1–1.5) its inward box now meets its neighbour, so that edge's 180° is left out and
  the seam keeps its label on the other edge. Home with the scale bar on, phone and desktop at four views: the
  same labels as B but the phone's 180° at the left edge, now `start`. Guides chunk 2,914 → 2,839 bytes gzip.
* **`copySharedChunks()`: tried, deployed for a few minutes (`308f79f`) and taken back out (`2f84989`).** On the
  page it copied four small chunks shared by lazily loaded pages (`spatial`, `profileText`, `navigationTree`,
  `searchMapNavigation`, 267–419 bytes gzip each) into their importers, so each such page asked for 1–4 fewer
  files (workbench 11 → 7, tree 14 → 12, map 7 → 6; all scripts +2 KiB; the workers had nothing to copy). But it
  changes a chunk's content without changing its file name, and `/evo/assets/` is cached a year as immutable:
  `DiversityView-BQ3oL7lO.js`, `fossilCsv-CyNWYIWr.js`, `GlobalSearch-vaGOfI-M.js` and
  `WorkbenchPages-DoFjhUKQ.js` kept the names they had in the deployment before (`a4429eb`) with other content,
  so a reader holding the old file would ask for chunks the new deployment no longer has. Found after the first
  deployment, when the coordinator relayed the issue from Arda; the second deployment followed at once. Without
  the plugin no file shares a name with `a4429eb`'s and differs; the eleven files of `308f79f` that share a name
  with the final build and differ are the copies, and every file they import exists in the final build, so a
  reader who cached them in those minutes is not broken. Live, every one of the final build's 186 hashed assets
  is byte for byte the local build's (the entry differs by name only: its hash carries the commit).
* **`firstScreenGuard()`** on the page (`entries: /index\.html$/`) and in the workers: the build fails when a
  first-screen chunk holds a module only `import()` reaches. It replaces the twelfth round's one-off check
  (`.local/r12/chunks.mjs`): with the eleventh round's group pattern (`data-[a-z]+\.js`) put back, the build fails
  and names `data-points.js` and `data/pointWriters.js` in `vendor~index~orbcraft`. Rolldown's runtime, which
  no module imports, is allowed by name: the guard reports it in the SQL worker's entry chunk (a library gap).
* **The map no longer waits for the navigation tree.** `ExplorerWorkspace` read `navigation/atlas-ontology.json`
  (1.0 MB, 47.5 kB gzip) with a static import, whose top-level await held the whole workspace, map included,
  until the document had arrived and been parsed: the thirteenth round's LCP followed it by about 0.5 s. The
  workspace now reads it after its first render; the search, quick access and a route's `?taxon=` use it when it
  arrives, and the route waits for it only when it names a taxon (four routes with and without `?taxon=`, in
  English and Chinese, give the same hash, selection and heading as B). The early start in `index.html` no longer
  requests the tree; `App.tsx` still asks for it when the workspace's chunk is requested. The map's early
  requests go from 15 scripts and 5 documents to 14 and 4.

Still frames of five routes on desktop and mobile, B against D: 0–42 pixels (colour difference at most 12)
where two loads of one build differ by 0–36, but for home on a phone, where two loads of either build differ by
about 14,580 pixels (difference at most 7) and B against D by 15–31; no console errors.

### What 0.15.6 offers, item by item

| Item | Here |
| --- | --- |
| Graticule labels: no 180° outside a clipped azimuthal disc (#54) | Automatic; no label of the site changes with it over the 5,040 views above (the site's azimuthal map clips at 180°, and its canvas test already drops labels off the disc). |
| Touching boxes crowd under `measure` (#55) | Adopted with `measure` (above); over the 5,040 views no label touches another to the pixel. |
| `side` on both labels of a seam pair | Adopted: replaces the site's `seam` set and its `pixel[0] < width / 2` guess. |
| 180° at both ends of a plane frame (#56) | Not applicable: no plane frame. |
| `order: 'parallels-first'` | Adopted: replaces the site's hand loop and box test in `MapGuides.tsx`. |
| `step: [lon, lat]` | Not applicable: the site uses two fixed graticules (30° and 10°), each already a multiple of its own step. |
| `keepSelection` | Not applicable: the site has no vector editor. |
| Refined bounds (loximuthal, Bonne, polyconic) | Not applicable: none of the six maps. |
| `centreScale` / smaller `matchZoom` / `measureCentreScale` | Not applicable: the site calls neither `matchZoom` nor `fitZoom` and has no definition of its own. |
| `register()` apart from `registerProjection` | Automatic: Mollweide and the azimuthal equal-area map load through `register()`; the map vector worker grows 27,119 → 27,220 bytes gzip with the whole release. |
| `cullingState` | Checked, not shipped: the six maps as the worker creates them (zoom 1, 2, 4) are all `{mode: 'frame', reason: null}` (`.local/r14/culling.mjs`); the site has no test runner (removed on purpose) to hold it in. |
| Development warning when culling is off | Automatic in `vite dev`; the production build has no text of it (checked). The site does not wrap `projection.stream`. |
| No clip-circle probes for framed maps (#49) | Automatic in the map vector worker (all six maps have frames). |
| Sphere for `planeFrameProjection` | Not applicable. |
| `copySharedChunks()` | Not adopted: it keeps file names whose content it changes, which the year-long immutable cache here cannot take (above). |
| `firstScreenGuard({entries})` | Adopted on the page (index.html) and the workers; replaces the twelfth round's one-off chunk check (`.local/r12/chunks.mjs`). |
| Site recipe from Evo's thirteenth round (Brotli q11, early start) | Already here (thirteenth round). |

### Sizes

| | 0.15.5 (A) | 0.15.6 (B) | this round (D) |
| --- | --- | --- | --- |
| First screen | 17 requests, 119.4 KiB | 17, 119.3 KiB | 17, 119.1 KiB |
| Map route (budget measure) | 115.1 KiB | 115.1 KiB | 68.9 KiB (the tree loads after) |
| Map vector worker | 27,119 B | 27,220 B | 27,220 B |
| Terrain worker | 14,604 B | 14,558 B | 14,558 B |
| Map guides chunk | 2,914 B | 2,910 B | 2,839 B |
| All scripts (budget measure) | 1052.9 KiB¹ | 1052.9 KiB | 1053.0 KiB |

¹ As `perf:check` measures it on A's build. Budgets: the map route 120 → 72 KiB (see Budgets); the rest stay
(the map vector worker's 27.0 KiB is 1.6 % above its size).

### Pages (home, mobile, medians)

| Where, when (UTC) | Variant | Runs | LCP (range) | FCP | TBT | TTI | Requests |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Local HTTP/2 front, 2026-12-10 22:40 | B (upgrade alone) | 8 | 2,256 (2,188–2,304) | 1,118 | 113 | 6,449 | 52 |
| Local HTTP/2 front, 22:40 | D (with `copySharedChunks`) | 8 | 2,036 (2,008–2,092) | 1,152 | 196 | 6,425 | 50 |
| Live 23:15, before deploying | production `a4429eb` | 6 | 2,254 (2,176–3,804) | 1,202 | 157 | 6,536 | 52 |
| Local, 23:15, in turn with it | D | 6 | 1,996 (1,968–2,108) | 1,112 | 126 | 6,331 | 50 |
| Live 23:40, after deploying | production `2f84989` | 6 | **2,042** (2,024–2,472) | 1,184 | 103 | 6,381 | 53 |
| Local, 23:40, in turn with it | F (final, `2f84989`) | 6 | 2,020 (2,000–2,060) | 1,108 | 135 | 6,367 | 53 |
| Local, 23:40, in turn with it | B | 6 | 2,196 (2,160–2,284) | 1,092 | 61 | 6,450 | 52 |

Reading the navigation tree after the first render takes 176–220 ms off LCP locally (B against D and F) and
212 ms live (2,254 → 2,042 ms; the first live run before the deployment, 3,804 ms, was a cold CDN). The ranges do
not overlap. TBT rises by 20–80 ms locally: the tree's parse and flattening, which ran before the map's first
paint, now run after FCP as a task of their own. FCP is within the noise. The final build makes one request more
than B (53): the tree's document module is now reached through `import()`, which adds a 60-byte facade chunk.
Raw runs: `docs/perf/round14-pages.json`.

### Remaining

* Library: `copySharedChunks()` changes a chunk's content and keeps its file name, so a site that caches its
  hashed assets as immutable (this one, a year) breaks returning readers; it should give each changed chunk a new
  name (a hash of the rendered code). Until then the site does not use it (above).
* Library: `firstScreenGuard()` reports Rolldown's runtime (`\0rolldown/runtime.js`, which the bundler adds and no
  module imports) as a module only `import()` reaches, in a worker's entry chunk; the site allows it by name.
  The guard could skip modules that are not in the graph (`getModuleInfo` gives no importers).
* Library: `graticuleLabels` has no extent of its own; the canvas test lives in the projection the site passes,
  so a seam whose partner label is off the canvas gets no `side` (the old code ran it inwards when it was the
  second of the pair; over the 5,040 views no label changes for it).
* The tree's parse now runs after FCP (TBT +80 ms on the phone); moving `flattenTree` and the parse into idle
  time or a worker is the next step if TBT matters more than the map's LCP.
* The database stays as it is (Neon quota); the API answers from the snapshot.

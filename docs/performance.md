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

Tightened in the third round (Orbcraft 0.14.1) to its results with 5–10 % headroom
(15 % on the 2.6 KiB evidence chunk).
A route budget is the gzip size of the scripts a lazily loaded entry adds to the
first screen plus the application documents those scripts read.

| Budget | Limit | Now |
| --- | --- | --- |
| First-screen requests | 18 | 17 |
| First-screen gzip | 138 KiB | 130.1 KiB |
| Largest script (DuckDB SQL worker, data lab only) | 330 KiB | 316.5 KiB |
| Largest other chunk | 110 KiB | 101.9 KiB |
| All scripts (without the ledger's evidence chunks) | 1100 KiB | 1084.0 KiB |
| Content packs | 120 KiB | 112.8 KiB |
| Application data read at start (map and tree) | 105 KiB | 97.1 KiB |
| Map route (map, timeline and tree behind every page) | 128 KiB | 118.2 KiB |
| Events route (directory and headings) | 120 KiB | 109.2 KiB |
| Research route | 20 KiB | 13.0 KiB |
| Event evidence document (loaded when an event opens) | 255 KiB | 234.0 KiB |
| Extinction ledger route (cards without their evidence) | 70 KiB | 63.8 KiB |
| Largest ledger evidence chunk (one event's claims and sources) | 3 KiB | 2.6 KiB |
| All ledger evidence chunks | 96 KiB | 89.6 KiB |
| Snapshot documents | 27 | 27 |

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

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

Tightened in the second round (Orbcraft 0.14.0) to its results with 5–10 % headroom.
A route budget is the gzip size of the scripts a lazily loaded entry adds to the
first screen plus the application documents those scripts read.

| Budget | Limit | Now |
| --- | --- | --- |
| First-screen requests | 18 | 17 |
| First-screen gzip | 140 KiB | 129.4 KiB |
| Largest script (DuckDB SQL worker, data lab only) | 330 KiB | 316.5 KiB |
| Largest other chunk | 110 KiB | 101.9 KiB |
| All scripts | 1100 KiB | 1046.5 KiB |
| Content packs | 120 KiB | 112.8 KiB |
| Application data read at start (map and tree) | 320 KiB | 299.4 KiB |
| Map route (map, timeline and tree behind every page) | 345 KiB | 318.9 KiB |
| Events route (directory and headings) | 120 KiB | 109.2 KiB |
| Research route | 20 KiB | 13.0 KiB |
| Event evidence document (loaded when an event opens) | 255 KiB | 234.0 KiB |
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
  2,000 sampled ages).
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

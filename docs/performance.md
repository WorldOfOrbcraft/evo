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

| Budget | Limit | Now |
| --- | --- | --- |
| First-screen requests | 20 | 18 |
| First-screen gzip | 150 KiB | 129.5 KiB |
| Largest script (DuckDB SQL worker, data lab only) | 350 KiB | 316.5 KiB |
| Largest other chunk | 120 KiB | 101.9 KiB |
| All scripts | 1150 KiB | 1039.8 KiB |
| Content packs | 120 KiB | 112.8 KiB |
| Application data read at start (map and tree) | 330 KiB | 299.4 KiB |
| Snapshot documents | 26 | 24 |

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

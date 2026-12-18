# Vercel deployment

The Vercel project is `evo` in the `dajiaohuangdjh` scope. The public site
uses `/evo/`; the domain root redirects there. The current application opens
the paleomap and species tree. Original node, topic and guided-reading prose
is paused. GitHub Pages is a separate introduction only.

```sh
rtk proxy vercel link --project evo --scope dajiaohuangdjh
rtk bun run check
rtk proxy vercel deploy --prod --scope dajiaohuangdjh --build-env DEPLOYMENT_COMMIT_SHA=$(git rev-parse HEAD) --build-env BUILD_TIMESTAMP=$(git show -s --format=%cI HEAD)
```

Git-triggered deployments are disabled in `vercel.json`; deploy explicitly
after `bun run check` passes on the commit you push. Vercel installs with
`bun install --frozen-lockfile` and runs `bun scripts/build-hosted-app.mjs`, which writes `site/evo`:

- the application build (`vite build --mode hosted`);
- the content packs under `/evo/packs/` with their SHA-256 in `/evo/deployment.json`;
- `/evo/application-data-snapshot/`: the application documents of the pinned data
  release (`hosted-data.json`), checked against the release manifest checksums,
  with the start-up projections applied. The page and its early loader use these files exclusively.
  Full-web taxonomy browsing, name search, ancestors and taxon pages use the
  pinned COL shards from the static data origin. A failed static request does
  not trigger a database retry. The native client and legacy API are separate. `/api/evo` serves the same documents from
  Neon and falls back to this snapshot when the database is unavailable
  (`X-Evo-Source: snapshot`); `bun run data:snapshot:verify` compares the two.
  Every snapshot document has a Brotli copy beside it (`<path>.br`, quality 11),
  which the API sends as it is to clients that accept Brotli; the CDN's own
  compression is about a third larger on the larger documents.
- `/evo/map-start.json`: the release map manifest's frame entries for the
  timeline's start age, made from the manifest that the data origin's `current.json`
  names and checked against its SHA-256 (`scripts/map-start.mjs`), so the home map
  requests its first layers without waiting for the whole manifest. When the origin
  serves another release than `hosted-data.json`, the build writes no start document
  and the page reads the manifest first, as before.

`DEPLOYMENT_COMMIT_SHA` names the source commit (the upload has no `.git`) and
`BUILD_TIMESTAMP` keeps `release.json` identical to a local build of that commit.
`.vercelignore` keeps data, drafts, caches, documentation and native projects out
of the upload. The remaining paths (`/evo/data/*`, `/evo/node-map/*` and similar)
are rewrites to the release data origin.

After deploying, check `/evo/deployment.json` (source commit, content-pack
SHA-256, snapshot index, `mapStart` with the manifest SHA-256 that `/evo/data/current.json`
names), `/evo/release.json`, `/api/v1/health` and the main
routes; a successful upload alone is not acceptance. Performance is re-measured
with `bun run perf:pages` and `bun run perf:data` (see [performance](performance.md)).

The former [full reading publication](../archive/docs/full-reading-publication.md)
procedure is archived and does not authorize republishing the local corpus.
Current Turso drafts remain local. See [project scope](project-scope.md).

`deployment.json` also records the pinned data release (`hosted-data.json`: archive
URL, bytes and SHA-256). Change that descriptor only together with a new release
asset; never replace an existing asset with different bytes. `deployment-artifact.json`
is the descriptor of the former prebuilt-archive deployment and is kept as history.

## External reading

The hosted build verifies both digests of every COL shard, then stores reversible
source IDs and recomputes the compressed and decoded hashes. The atlas uses
the same codec. Keep the original inputs for rebuilds. The site contains only
links to the attributed Wikipedia revisions and redirect pages for old bookmarks.
An English source for a translated page keeps its English revision ID. Related
taxa, candidate status and Evo-authored supplements remain independent.

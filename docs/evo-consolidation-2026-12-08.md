# Evo copies consolidation, 2026-12-08

This records how every local Evo copy was compared with this repository's
`main`, what was brought over, what was left out and why. All other copies were
read only: no checkout, commit, stash, clean or deletion happened outside this
repository. Branch objects were fetched into `refs/import/*` here and compared
by file content (blob identity), not by commit ancestry, because `main` was
rebuilt on 2026-11-26 and shares no history with the older branches.

## Sources

| Location | Branch / state | Compared as |
| --- | --- | --- |
| `D:\repo\evo` | `main` at `a521e67` (2026-11-25) plus a large uncommitted working tree | `refs/import/old-main`, working-tree files read directly |
| `D:\repo\evo` branches | `migration/evo-integrated`, `migration/evo-science`, `migration/evo-confirmed-removals`, `migration/evo-worktree-snapshot` (all 2026-11-26), `codex/evo-vercel-auto-20261125`, `codex/repostew-perf-20261125`, `t3/pbdb-atlas-wikipedia-readers`, `feat/orbcraft-evo` | `refs/import/mig-*`, `vercel-auto`, `repostew-perf`, `t3-pbdb`, `feat-orbcraft-evo` |
| `D:\repo\evo` `origin/main` | `d4ed7bc` (2026-12-05) | `refs/import/old-origin-main` |
| `D:\repo\evo-orbcraft` | `feat/orbcraft-evo` at `6d007fa`, 9 modified `data/` files | branch ref, working tree read directly |
| `D:\repo\repostew\work-tmp\evo-orbcraft-clean-release-20261127` | detached `ade5689`, 9 modified `data/` files | `refs/import/clean-release-20261127` |
| `D:\repo\repostew\work-tmp\evo-perf-20261125` | `73550ba`, clean | same commit as `vercel-auto` |
| T3 worktree `t3-ab4c8d75…` | `t3/pbdb-atlas-wikipedia-readers`, 4 changed files | working tree read directly |
| Other refs in `D:\repo\evo` | 8 `refs/evo-audit/pr-*` (2026-09), T3 and Codex checkpoint refs | listed only; all predate `main` |

## Result

### Brought over

| Commit | What | Source |
| --- | --- | --- |
| `ec0f3b5` | `scripts/build-wikipedia-reading.mjs` and `scripts/merge-wikipedia-reading-zh.mjs` with their existing tests: authored atlas pages with related Wikipedia sources in `relatedAtlas` (the tree window already reads it), DOI links for bare citation DOIs, red links as plain text, translated tables and trees in the Chinese merge | `D:\repo\evo` working tree, edited 2026-12-01 and 2026-12-07, after `main` was rebuilt |

Their 18 tests pass, run against a borrowed `node_modules`: `main` no longer
lists `jsdom`, which these scripts import (it left with the test suites in
`b5a3b77`). See the decisions below.

### Already in `main`

* 8 working-tree files identical to `main`, 11 whose content is an earlier
  version in `main`'s history.
* `content/`: the old working tree shows ~477 000 modified entries, but they are
  deletions on disk; the index blobs equal `main`'s. Nothing is missing.
* The T3 worktree's PBDB Wikipedia links (`App.tsx`, `PbdbWikipediaLinks.tsx`,
  2026-11-30) are an earlier, smaller form of what `main` already ships.
* `migration/evo-science`, `migration/evo-confirmed-removals`, `clean-release-20261127`,
  `vercel-auto`, `repostew-perf`, `t3-pbdb`, `feat-orbcraft-evo`, `old-main` and
  `old-origin-main` contain no file version under `src/`, `scripts/`, `config/`,
  `api/`, `database/`, `docs/`, `public/` or `tools/` that `main`'s history lacks.

### Removed on purpose

* Test suites and e2e specs (11 files such as `src/i18n/index.test.tsx`,
  `tests/e2e/wikipedia-tree.spec.ts`): `main` removed test suites and CI in
  `b5a3b77`, and this round does not add them back.
* ~52 600 `data/` files: application data lives in Neon and the hosted data
  release; `main` does not track `data/`.

### Not brought over: needs a decision

1. **Local Turso authoring stack** (old working tree = `migration/evo-worktree-snapshot`):
   2 358 files absent from `main` (646 in `database/`, 1 710 in `scripts/`, mostly
   one-off `apply-*`, `activate-*`, `inspect-*`, `compare-*` migration tools) and
   37 files where the old tree edits the version `main` still has (e.g.
   `database/turso-*.mjs`, `scripts/data-lib.mjs`, `scripts/pbdb-reader.mjs`,
   `scripts/catalogue-dossier-store.mjs`, `docs/local-turso-authoring.md`). They
   depend on each other and on helpers `main` does not have
   (`ensure-col-registry.mjs`, `local-wikipedia-atlas.mjs`, `pinned-map-geometry.mjs`),
   and one of them empties `src/services/evidence.ts`. `main` took the Neon route
   instead, so none of this was merged piecemeal.
2. **Dossier `habit` facet and `quarantinedClaims`** (`scripts/catalogue-knowledge.mjs`,
   `docs/species-dossier-standard.md`, 2026-11-08): self-contained validator and
   standard text, part of the stack above but separable. Bring it over only if
   dossier records that use these fields will be published again.
3. **39 files where both sides changed** (e.g. `build-runtime-data.mjs`,
   `build-entity-registry.mjs`, `staticDataClient.ts`, `WikipediaWindow.tsx`,
   `vercel.json`, `vite.config.ts`): `main` moved on independently; the old
   versions are not newer. The same holds for `WikipediaWindow.tsx` on the
   2026-10-31 `ui-release-review-1` branch.
4. **127 `data/` files** in the old working tree (release `rc156` package
   manifests, ranges, references and locales) and 9 modified `data/` files in
   each of `evo-orbcraft` and the clean-release worktree. `main` does not track
   `data/`; publishing them means a new data release, not a commit here.
5. **`jsdom`**: the Wikipedia reading scripts need it but `main` does not list it.
   Re-adding it as a dev dependency would make them runnable here.

## Cleanup suggestions (not carried out)

* **Do this first:** this repository borrows objects from the old one
  (`.git/objects/info/alternates` → `D:/repo/evo/.git/objects`). Before removing
  `D:\repo\evo`, run `git repack -a -d` here and then delete that alternates
  file, otherwise this repository loses objects.
* After deciding items 1–4, `D:\repo\evo` can be archived (for example as a
  bundle of its branches plus a tarball of the uncommitted tree) and removed.
* `D:\repo\repostew\work-tmp\evo-perf-20261125` is clean and identical to
  `codex/evo-vercel-auto-20261125`: safe to remove with `git worktree remove`.
* `D:\repo\repostew\work-tmp\evo-orbcraft-clean-release-20261127` and
  `D:\repo\evo-orbcraft` only hold `data/` edits (item 4).
* The T3 worktree `t3-ab4c8d75…` holds nothing `main` lacks.
* `refs/evo-audit/pr-*` and the T3/Codex checkpoint refs are history only.
* The `refs/import/*` refs in this repository can be deleted once the decisions
  are made; they exist only for this comparison.

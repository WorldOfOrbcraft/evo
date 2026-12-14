# Library needs

## Orbcraft 0.20.0 (2026-12-12)
- Upgraded straight from 0.15.6; no site code was superseded (the map runs its own vector scene and workers, no sitekit, encoded topology or label workarounds).
- `scripts/build-site.mjs` still needs the local `data/` directory; the library has no build step that reads Evo's hosted data, so the hosted build (`build-hosted-app.mjs`) stays site code.

## Orbcraft 0.23.0 (2026-12-15)
- Adopted: `RpcEndpoint` as the worker type of `WorkerRpc.worker`; `ringArea`/`pointInRing` of `./geometry/planar` in scripts/shapefile-reader.mjs; `DEG` from the main entry (`wrapLongitude` already came from it).
- Still open: scripts/full-node-reader is a no-build static page with its own inflate and gzip test; a small standalone (no-bundler) build of `./data/bytes` would let it drop them.

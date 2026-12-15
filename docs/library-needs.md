# Library needs

## Orbcraft 0.20.0 (2026-12-12)
- Upgraded straight from 0.15.6; no site code was superseded (the map runs its own vector scene and workers, no sitekit, encoded topology or label workarounds).
- `scripts/build-site.mjs` still needs the local `data/` directory; the library has no build step that reads Evo's hosted data, so the hosted build (`build-hosted-app.mjs`) stays site code.

## Orbcraft 0.23.0 (2026-12-15)
- Adopted: `RpcEndpoint` as the worker type of `WorkerRpc.worker`; `ringArea`/`pointInRing` of `./geometry/planar` in scripts/shapefile-reader.mjs; `DEG` from the main entry (`wrapLongitude` already came from it).
- Resolved in 0.24.0 (see below): scripts/full-node-reader is a no-build static page with its own inflate and gzip test; a small standalone (no-bundler) build of `./data/bytes` would let it drop them.

## Orbcraft 0.24.0 (2026-12-15)
- Resolved: scripts/full-node-reader reads with `./data/bytes/standalone` (`isGzip`, `inflateBytes`); database/export-public-reading.mjs copies `dist/standalone/data-bytes.js` as `data-bytes.mjs` in place of fflate's browser build.
- Adopted: the PaleoDEM layer gets a display relief from `hillshadeGridInto` + `resolveHillshadeGrid` (once per verified slice in the worker, land only, ×8 vertical exaggeration, quantised to a byte); its palette is registered as `evo-paleodem` and drawn with `writeShadedElevationColor`. `stereographic` joins the map's projections (`./projections/stereographic`).
- New: `renderElevationPalette` takes no shade, so a shaded projected grid needs the site's own pixel loop over `RasterProjectionCache.visit` (`visitProjectedPixels` is not exported from `./terrain`); a `shade` grid option (or a public `visitProjectedPixels`) would remove it.
- New: `hillshadeGrid`/`shadeElevationGrid` carry the WASM kernel (~43 KB inline) even with `backend: 'ts'`, which a worker under a gzip budget cannot take; the site assembles the TS path from `hillshadeGridInto`.
- Not adopted this round: `createPointCloud` for CAO2024 and fossil points, `./labels` for MapGuides' graticule labels, `mountCameraView` gestures, `interrupted-mollweide` (raster inverse and picking in lobes not checked); each needs browser checks of the map at several views.

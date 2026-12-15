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

## Orbcraft 0.25.0 (2026-12-15)
- Closed (budgets): the WASM-free hillshade request above was about a worker's gzip budget; `scripts/perf/check.mjs` now only reports sizes, so it is closed.
- Resolved: `renderElevationPalette(grid, {..., shade}, 'evo-paleodem', cache, key)` replaces the site's pixel loop over `RasterProjectionCache.visit` (same RGBA bytes).
- Resolved: `./labels` `createMapLabels` (`graticule`, `marker`, `layout` with `keepOut`) lays out MapGuides' graticule labels; `edges: 'split'`, `lineCost: 0`, convergence and limb defaults.
- Resolved: `./overlays/cloud` `createPointCloud` + `fillCloudClasses` draw and pick the CAO2024 observations.
- Resolved: the 0.25 lobe-clip fix let `interrupted-mollweide` join the map.
- Not adopted: `mountCameraView` gestures (double tap, rotation). `ProjectedMap` relies on `mountMapView`'s per-frame `onCameraChange` publishing and its state-read wheel/keyboard options; moving to `mountCameraView` means re-implementing that. A `gestures` list (extra gestures such as `doubleTapZoom`) on `mountMapView` would let the site add them without leaving it. Rotation also needs a bearing in `fromLegacyView`/`toLegacyView`.
- Not adopted: `cloudClusters` for the PBDB node points — the node map already arrives aggregated (`nodeMap.count`) from the data build.

## Orbcraft 0.26.0 (2026-12-15)
- Resolved: `mountMapView` takes `gestures`, `inertia` and `reducedMotion` (0.26.0), so `ProjectedMap` keeps its per-frame `onCameraChange` publishing and state-read wheel and keyboard options and adds `doubleTapZoom()` (not while the distance tool takes clicks) and inertia after a flick, both off under `prefers-reduced-motion`. No move to `mountCameraView` was needed.
- Open, library: the map of every past age is one flat green since Orbcraft 0.23.0 (the screenshots of 0.24 and 0.25 show it as well). Cause: `sphericalMapCollection` (`./`), which colours the `coastlines` layer, winds a thin polygon at high latitude the wrong way, and d3 then fills its complement, the whole globe. 0.23.0 replaced the site's own rule (turn each ring to the side with `geoArea ≤ 2π`) by `windPolygonForD3` (`geodesy/sphereWinding`), whose `windingOf` takes the sign of the ring's planar (longitude, latitude) area; for a few-point sliver whose edges span several degrees of longitude at −80° the great-circle edges bulge past the sliver and the spherical orientation is the opposite of the planar one. Reproduce (needs `d3-geo`):
  ```js
  import {geoArea} from 'd3-geo'
  import {sphericalMapCollection} from '@dajiaohuang/orbcraft'
  const ring = [[-147.4009,-80.4936],[-149.6864,-80.4203],[-150.7962,-80.3802],[-147.4009,-80.4936]]
  const wound = sphericalMapCollection({type: 'FeatureCollection', features: [{type: 'Feature', properties: {}, geometry: {type: 'Polygon', coordinates: [ring]}}]}).features[0]
  geoArea(wound) / (4 * Math.PI)                                                   // 0.99999999: the complement
  geoArea({type: 'Polygon', coordinates: [ring.slice().reverse()]}) / (4 * Math.PI) // 6e-9: what it should be
  ```
  The ring is feature 95 (`cao2024-65-000ma-coastlines-0095`) of `maps/coastlines/ma-0065.000.json.gz`: of its 2,547 polygons 16 are read as complements raw and 15 are corrected, this one is not, and the union fill of the layer (`mapScene.ts`, `#3c815e`) covers the sea: the map at 66 Ma, the default screen, is one flat green. A fix belongs in `windingOf` (decide a small ring by its spherical area, or by `geoArea` as before) and should keep the 0.23 polar-band result. The site adds no workaround for it.
- Not adopted, would invent data: `cloudClusters` for the PBDB node points (the node map arrives aggregated from the data build; clustering it again would count counts as points).
- Resolved on the site's side: rotation. `rotateGesture` (two fingers that twist, Alt + drag, Shift + ←/→, Shift + ↑ north up) is the first of `mountMapView`'s `gestures`; the map's view carries `bearing` itself (`toMapCamera`/`toMapView` in src/utils/mapProjection.ts wrap `fromLegacyView`/`toLegacyView`), `mountMapView`'s state names `cameras: rotatingCameras(mapCameras(kind))`, and `createMapProjection` (the vector worker, the PaleoDEM raster, the points) projects through the same turned model; the route keeps `bearing` while the map is turned.
- Still open, library: `fromLegacyView`/`toLegacyView` with an optional bearing; the site's wrappers go when they have it.

## Orbcraft 0.27.0 (2026-12-15)
- Resolved, library: the flat green map of every past age (0.26.0 above). `windingOf` decides thin rings on the sphere in 0.27.0; the default screen at 66 Ma shows the sea again (screenshots checked, desktop and phone). The site never had a workaround, so nothing was removed for it.
- Adopted: `fromLegacyView`/`toLegacyView(…, {clearBearing: true})`/`updateLegacyView` of `./adapters` read and write the bearing; the site's `toMapCamera`/`toMapView` and the unused `panMapView`/`zoomMapView`/`invertMapPoint` in src/utils/mapProjection.ts are gone.
- Adopted styles: `styles/{tokens,base,components,ui}.css` and the `dark-scientific` preset; the site's `:root` sets `--oc-*` values (Evo's teal on near-black stays), all `--color-*`/`--font-*`/`--safe-area-*` uses read `--oc-*`. The site's universal reset now sits in an `evo-reset` layer ordered before the library's layers in index.html, because Vite loads the library's CSS chunk first and an unlayered `* {padding: 0}` beat the library's component padding.
- Adopted components: `ProjectionSelect` (grouped by `projectionGroupOf`), `ZoomControls`, `ScaleBar` (MapGuides), `Legend` (tectonic boundaries), `LanguageToggle`, `StateMessage` (route loading, diversity, search, info and workbench states, ledger loading/error/empty), `oc-skip-link`, `oc-sr-only`.
- EventLedger: `controls={false}`; `renderControls` is not used because the site's `LedgerToolbar` must stay above the evidence panel and remain visible when filters leave no events (the ledger is not rendered then). The `.oc-ledger-controls` hiding rules and the table and card rewrites of the library ledger were removed.
- Not converted: the catalogue's inline error lines (`catalogue-inline-error`, 11 places) are sentences inside text, not page states.

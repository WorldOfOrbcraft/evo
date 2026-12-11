# Library needs

## Orbcraft 0.20.0 (2026-12-12)
- Upgraded straight from 0.15.6; no site code was superseded (the map runs its own vector scene and workers, no sitekit, encoded topology or label workarounds).
- `scripts/build-site.mjs` still needs the local `data/` directory; the library has no build step that reads Evo's hosted data, so the hosted build (`build-hosted-app.mjs`) stays site code.

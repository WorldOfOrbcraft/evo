# Interactive map projections

The full Web, Android and iOS client offers six projections in the map toolbar: **Equal Earth (equal-area)**, the default, **Mollweide (equal-area)**, **Lambert azimuthal equal-area** (for polar and hemispheric views of past continents), the **orthographic globe**, **Natural Earth** (a compromise) and **Mercator**. Mollweide and the azimuthal equal-area map come from Orbcraft's projection catalogue, each from its own entry (`@dajiaohuang/orbcraft/projections/mollweide`, `.../azimuthal-equal-area`), which the page and each map worker load only when that map is chosen (about 1.2–1.4 kB gzip per map in each); until it has loaded the map keeps its projection, and a failed load says so and keeps it. Drag with a mouse or one finger to change the view centre; arrow keys pan, `+`/`-` zoom and `Home` resets. Hide map panels for an unobstructed view. The selected projection, centre and zoom survive view switching and are included in shared Explorer URLs.

Mercator remains north-up and clips display at ±85.05112878° latitude. Equal Earth preserves relative spherical areas, includes the poles and rotates the spherical projection centre in longitude and latitude. It distorts shapes and directions. Mollweide is equal-area too; the azimuthal equal-area map preserves areas about any centre, which a drag moves (an Explorer URL such as `projection=azimuthal-equal-area&lat=-60&lng=20` opens on a southern view); the orthographic globe shows one hemisphere; Natural Earth is neither equal-area nor conformal. No mode changes the underlying coordinates or establishes alignment between independent scientific models.

## Map guides

**Map guides** in the map toolbar are off by default and load their code only when turned on.

* **Scale bar and graticule labels**: a scale bar for the view centre (Orbcraft's `scaleBar`, taking the map to be of a sphere of WGS84's mean radius R1 = a(1 − f/3) = 6,371,008.8 m; where the scale differs by direction the bar states that it holds east–west at the centre) and labels of the 30° (zoomed in: 10°) meridians and parallels drawn by the map, placed where the map meets the bottom and left of the view.
* **Measure distance**: click or tap the map, or use **Add view centre** from the keyboard, to add up to 20 positions; the panel gives the total length and the number of legs, as geodesics on the WGS84 ellipsoid (Orbcraft's `Ellipsoid`, Karney's method). The map shows a reconstruction, so the panel is titled **Distance between reconstructed positions** and names its source: the CAO2024 v2.4 frame shown (Cao et al. 2024), or the requested age when no CAO2024 frame is shown. Under **Method and limits** it says that the lengths use today's ellipsoid (a reconstruction gives latitudes and longitudes, not the Earth's past shape) and that PBDB fossil palaeocoordinates come from PBDB's own model (`pbdb:gplates` in the bundled records) and are not co-registered with the map, or, in modern-coordinate mode, that the fossil points are modern collection coordinates not aligned to the reconstruction.

## Fossil records download

When the map's layer panel lists a period's fossil sample, **Download this interval's N fossil records (CSV)** writes the same CSV as the data lab (`src/services/fossilCsv.ts`: occurrence, taxon and age fields, modern and PBDB palaeocoordinates with the PBDB model, collection and reference identifiers). These are PBDB records, which PBDB marks CC0 (see `DATA_LICENSES.md`); the panel asks readers to cite the Paleobiology Database. CAO2024 observations keep their existing GeoJSON export (CC BY 4.0); PALEOMAP terrain and the CC BY-NC-SA HydroShare preview are not exported.

Every camera update projects coastlines, tectonic layers, observation points, fossils and sample-centroid paths from geographic coordinates. Fossil clustering uses the current screen projection. Antimeridian clipping follows the chosen centre. Mixed source polygon winding is normalized only in a cached display copy so spherical complements do not fill the world; source coordinates and file hashes are unchanged.

Exact seam/pole vertices are offset inward by 0.0001 degrees in the display copy to resolve coincident polar edges in D3's spherical clipper. This prevents an Antarctic fragment from filling the projected ocean; immutable source files retain their exact coordinates.

While dragging, a cached zoom-dependent geographic display copy reduces line vertices and omits the smallest islands. The current camera still reprojects this geometry on every animation frame; it does not translate a previous bitmap. Releasing the pointer restores full source detail. Point clipping shares one projection stream per frame, and pending pointer updates coalesce to the latest camera.

The terrain worker retains one checksum-verified grid and inverse-projects viewport pixels through the same camera transform as vectors. Dragging uses a freshly projected coarse display preview; releasing the pointer refines the viewport. Obsolete worker responses cannot cover a newer camera, and camera/projection changes do not download the grid again. Bilinear spatial colour sampling is retained; geological frames are not interpolated.

The map toolbar's **Rendering quality** setting chooses the canvas resolution and terrain preview and refinement budgets. **Balanced** is the default; **Performance** lowers those budgets and **High quality** raises them. The setting affects only display resolution.

The Web and native map builds use [Orbcraft 0.15.5](https://github.com/WorldOfOrbcraft/orbcraft/releases/tag/v0.15.5) for the viewport, camera gestures, coastal display geometry, terrain rendering, map markers, clustering, picking and tooltips. Evo supplies the scientific layers, styling and evidence labels. Run `npm ci` from this checkout. The lockfile verifies the release tarball stored in `vendor/` with its SHA-512 integrity value. The tarball's SHA-256 is `a3e35191f8620bca5bf888f1b2f3fad5d238619103817406abeee47c5216df44`.

The source manifest retains its original EPSG:3857 visualization defaults and polar-limit note. These describe the default Mercator presentation, not a restriction on the new Equal Earth renderer. Both source and delivery grids still contain the polar rows. Runtime projection state belongs to the application and does not alter the immutable scientific manifest.

The interactive Web application is hosted on Vercel. GitHub Pages is only the
project introduction. Native builds retain separate verification requirements.

## Validation

Tests cover forward/inverse centre agreement, local area ratios, spherical ring orientation and holes, antimeridian recutting, polar/corner clipping, terrain camera synchronization, stale-frame rejection, no extra grid download, and redraws before pointer release in Chromium, Firefox and WebKit.

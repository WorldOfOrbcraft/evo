// node --test scripts/paleo-relief-export.test.mjs
// The PaleoDEM SVG relief export: windows (visible, typed, wrap-around), the words the SVG states, the drawing itself on
// a synthetic grid, and, when the shipped preview grids are on this machine, on a real frame with both checksums.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { test } from 'node:test'
import release from '../hosted-data.json' with { type: 'json' }
import { buildPaleoReliefSvg } from '../src/utils/paleoReliefExport.ts'
import { ageText, degreeText, paleoReliefDocument, paleoReliefFilename, rangeText } from '../src/utils/paleoReliefDocument.ts'
import { chooseSvgWidth, cropCells, globalBounds, normalizeRange, snapWindow, spanExtent, visibleGeographicWindow } from '../src/utils/paleoReliefWindow.ts'

const near = (actual, expected, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not ${expected}`)

test('typed ranges wrap, cross the antimeridian and are checked', () => {
  assert.deepEqual(normalizeRange(10, -20, 50, 30), { ok: true, bounds: [10, -20, 50, 30] })
  assert.deepEqual(normalizeRange(170, 0, -170, 10), { ok: true, bounds: [170, 0, 190, 10] })
  assert.deepEqual(normalizeRange(190, 0, 200, 10), { ok: true, bounds: [-170, 0, -160, 10] })
  assert.deepEqual(normalizeRange(-90, 0, 270, 10), { ok: true, bounds: [-180, 0, 180, 10] })
  assert.equal(normalizeRange(0, 10, 10, 10).error, 'latitude-order')
  assert.equal(normalizeRange(0, -91, 10, 10).error, 'latitude-range')
  assert.equal(normalizeRange(5, 0, 5, 10).error, 'longitude-empty')
  assert.equal(normalizeRange(Number.NaN, 0, 5, 10).error, 'not-finite')
})

// An equirectangular view centred on `centre`, 40° wide and 20° tall in a 400 × 200 viewport.
const equirectangular = centre => (longitude, latitude) => {
  const offset = ((longitude - centre + 540) % 360) - 180
  return [(offset + 20) / 40 * 400, (10 - latitude) / 20 * 200]
}

test('the visible window is the longitude/latitude box of the view, across the antimeridian too', () => {
  const viewport = { width: 400, height: 200 }
  const plain = visibleGeographicWindow(equirectangular(30), viewport)
  assert.deepEqual(plain.poles, { north: false, south: false })
  near(plain.bounds[1], -11); near(plain.bounds[3], 11)
  assert.ok(plain.bounds[0] <= 10 && plain.bounds[0] >= 8 && plain.bounds[2] >= 50 && plain.bounds[2] <= 52, plain.bounds.join())
  const crossing = visibleGeographicWindow(equirectangular(180), viewport)
  assert.ok(crossing.bounds[0] >= 158 && crossing.bounds[0] <= 160 && crossing.bounds[2] > 200 && crossing.bounds[2] <= 202, crossing.bounds.join())
  const wrapped = normalizeRange(crossing.bounds[0], crossing.bounds[1], crossing.bounds[2], crossing.bounds[3])
  assert.ok(wrapped.ok && wrapped.bounds[2] > 180)
})

test('a view holding a pole spans every longitude; an empty view has no window', () => {
  // Azimuthal about the north pole, 100 px per 45° of colatitude: a disc showing latitudes above 45°.
  const polar = (longitude, latitude) => {
    const radius = (90 - latitude) / 45 * 100, angle = longitude * Math.PI / 180
    if (radius > 100) return null // the map is a disc: a real projection clips what lies beyond it
    return [200 + radius * Math.sin(angle), 100 - radius * Math.cos(angle)]
  }
  const view = visibleGeographicWindow(polar, { width: 400, height: 200 })
  assert.equal(view.poles.north, true)
  assert.deepEqual([view.bounds[0], view.bounds[2]], [-180, 180])
  assert.ok(view.bounds[3] === 90 && view.bounds[1] > 40 && view.bounds[1] < 60, view.bounds.join())
  assert.equal(visibleGeographicWindow(() => null, { width: 400, height: 200 }), null)
})

test('cells are cut on whole-cell edges with wrap-around and the raster is left alone', () => {
  // 12 × 6 cells of 30°: value = row * 100 + column.
  const values = Int16Array.from({ length: 72 }, (_, index) => Math.floor(index / 12) * 100 + index % 12)
  const frozen = values.slice()
  const whole = cropCells({ width: 12, height: 6, values }, globalBounds())
  assert.deepEqual(whole.bounds, [-180, -90, 180, 90])
  assert.equal(whole.width, 12); assert.equal(whole.height, 6)
  assert.deepEqual([...whole.heights], [...values])
  // 150°E to 210°E (−150°) is columns 11, 0... of a lattice starting at −180: 150 → column 11, 180 → column 0 (wrapped).
  const across = cropCells({ width: 12, height: 6, values }, [150, -30, 210, 30], { minCells: 2 })
  assert.deepEqual(across.bounds, [150, -30, 210, 30])
  assert.equal(across.wraps, true)
  assert.deepEqual([...across.heights.slice(0, 2)], [211, 200])
  assert.deepEqual([...values], [...frozen])
  // A request that falls inside a cell grows to the cell edges, never shrinks past the request.
  const snapped = snapWindow(12, 6, [-170, -20, -140, 20], { minCells: 1 })
  assert.deepEqual(snapped.bounds, [-180, -30, -120, 30])
  // A window below the minimum widens, symmetrically where it can.
  const tiny = snapWindow(1200, 600, [10, 20, 10.5, 20.4])
  assert.equal(tiny.width, 4); assert.equal(tiny.height, 4); assert.equal(tiny.widened, true)
  assert.ok(tiny.bounds[0] <= 10.0 + 1e-9 && tiny.bounds[2] >= 10.5 - 1e-9 && tiny.bounds[1] <= 20 && tiny.bounds[3] >= 20.4)
})

test('a window beyond the cell budget is point-sampled at the centre of every n-th cell', () => {
  const columns = 60, rows = 30, values = Float32Array.from({ length: columns * rows }, (_, index) => index)
  const cut = cropCells({ width: columns, height: rows, values }, globalBounds(), { maxCells: 450 })
  assert.equal(cut.step, 2)
  assert.deepEqual([cut.width, cut.height], [30, 15])
  assert.deepEqual(cut.bounds, [-180, -90, 180, 90])
  assert.equal(cut.heights[0], values[1 * columns + 1])
  assert.equal(cut.heights[1], values[1 * columns + 3])
})

test('a reduced window keeps its full bounds, its right and south edges, and never exceeds the budget', () => {
  // The 0.3° preview lattice (1200 × 600 cells) under odd budgets, globally and across the antimeridian.
  for (const [range, maxCells] of [[globalBounds(), 100_003], [globalBounds(), 7], [[150, -60, 231, 60], 9_999], [[179.7, -90, 180, 90], 5]]) {
    const snap = snapWindow(1200, 600, range, { maxCells, minCells: 1 })
    assert.ok(snap.width * snap.height <= maxCells, `${snap.width}×${snap.height} > ${maxCells}`)
    assert.deepEqual(snap.bounds, range)
    assert.ok((snap.first + snap.count - 1) % 1200 - snap.sourceColumns.at(-1) < snap.stride[0] || snap.count === 1)
    assert.ok(snap.top + snap.depth - 1 - snap.sourceRows.at(-1) < snap.stride[1])
    near(snap.outputCellDeg[0] * snap.width, range[2] - range[0], 1e-9)
  }
  // A one-cell-wide meridian strip stays one cell wide.
  const strip = snapWindow(1200, 600, [10.2, -90, 10.5, 90], { maxCells: 7, minCells: 1 })
  assert.deepEqual([strip.width, strip.height, strip.count], [1, 7, 1])
})

test('a reduced window never averages a narrow sill and states what it left out', () => {
  const columns = 1200, rows = 600, values = new Float32Array(columns * rows).fill(-3000)
  for (let row = 0; row < rows; row++) values[row * columns + 601] = 154.25
  const frozen = values.slice()
  const cut = cropCells({ width: columns, height: rows, values }, globalBounds(), { maxCells: 20_000 })
  assert.ok(cut.sampled && cut.stride[0] > 1)
  assert.ok([...new Set(cut.heights)].every(value => value === -3000 || value === 154.25))
  assert.deepEqual(spanExtent(values, columns, cut), { minimum: -3000, maximum: 154.25, missing: 0 })
  assert.deepEqual(values, frozen)
  const reduced = paleoReliefDocument(facts(100), {
    ...selection, bounds: globalBounds(), width: cut.width, height: cut.height, stride: cut.stride, outputCellDeg: cut.outputCellDeg,
    elevation: { minimum: -3000, maximum: 154.25 }, drawn: { minimum: -3000, maximum: -3000 },
  })
  const range = reduced.basis.find(line => line.startsWith('Range:'))
  assert.ok(range.includes(`${cut.width}×${cut.height} cells of`), range)
  assert.ok(range.includes('source cell at its centre') && range.includes('none averaged') && range.includes('不做平均'), range)
  assert.ok(range.includes('-3000 to 154.25 m') && range.includes('drawn cells -3000 to -3000 m') && range.includes('绘出格元'), range)
  assert.ok(!/every \d+th|每 \d+ 格/.test(range), range)
  // A fractional stride is written as it is, not rounded to a whole step.
  assert.ok(range.includes(`${+cut.stride[0].toFixed(4)} × ${+cut.stride[1].toFixed(4)}`), range)
})

test('an image width follows the shape of the window', () => {
  assert.equal(chooseSvgWidth([-180, -90, 180, 90]), 2400)
  assert.ok(chooseSvgWidth([0, -90, 2, 90]) < 2400)
  assert.ok(chooseSvgWidth([-180, 0, 180, 1]) > 2400)
})

const facts = (requestedAgeMa, extra = {}) => ({
  requestedAgeMa,
  source: { authors: ['Christopher R. Scotese', 'Nicky M. Wright'], publishedYear: 2018, recordVersion: 'v2', doi: '10.5281/zenodo.5460860', recordUrl: 'https://zenodo.org/records/5460860', license: 'CC-BY-4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },
  frame: {
    archiveNominalAgeMa: 100, internalDescriptionAgeMa: 102.6, internalDescription: 'PALEOMAP:Early_Cretaceous, 102.6 Ma',
    grid: { url: 'releases/x/grids/ma-0100.preview-03deg.i16.gz', sha256: 'ab'.repeat(32), width: 1201, height: 601, resolutionDegrees: 0.3, derivation: 'exact-decimation-every-third-source-row-and-column' },
  },
  ...extra,
})
const selection = { scope: 'visible', bounds: [165, 4.8, 195, 45], width: 100, height: 134, sourceCellDeg: [0.3, 0.3], step: 1, elevation: { minimum: -4120, maximum: 2210 }, pen: { tolerancePx: 0.2, precision: 2 } }

test('the SVG states model age, file, range, resolution, source, licence and simplifications, in both languages', () => {
  const text = paleoReliefDocument(facts(97.3), selection)
  const all = [text.title, text.credit, ...text.basis].join('\n')
  for (const needle of ['nominal 100 Ma', '97.3 Ma', 'Δ 2.7 Myr', 'not a reconstruction of 97.3 Ma', 'ma-0100.preview-03deg.i16.gz', 'abababababababab', '1201×601', '0.3°',
    '165°E–165°W, 4.8°N–45°N', '100×134', 'Scotese', 'doi:10.5281/zenodo.5460860', 'CC BY 4.0', 'creativecommons.org/licenses/by/4.0', 'PALEOMAP:Early_Cretaceous, 102.6 Ma',
    'mean of its four corner nodes', '0.2 px', 'No coastline, fossil or observation',
    '名义 100 Ma', '相差 2.7 Myr', '并非 97.3 Ma 本身的重建', '文件：', '范围：', '许可' === 'x' ? '' : '裁切', '未绘制']) assert.ok(all.includes(needle), `missing: ${needle}`)
  assert.ok(!/selected year|chose the year/i.test(all))
  // An exact frame says so and does not hedge.
  const exact = paleoReliefDocument(facts(100), selection)
  assert.ok(exact.basis[0].includes('the map age 100 Ma is that frame') && !exact.basis[0].includes('not a reconstruction'))
  // A size-limit step is recorded once it is known.
  assert.ok(paleoReliefDocument(facts(100), { ...selection, degraded: ['tolerance 0.5 px'] }).basis.at(-1).includes('tolerance 0.5 px'))
  assert.equal(text.filename, 'evo-paleodem-0100ma-visible-lon165_195-lat4.8_45.svg')
  assert.equal(paleoReliefFilename(5, 'frame', globalBounds()), 'evo-paleodem-0005ma-frame.svg')
  assert.deepEqual([ageText(97.30), degreeText(190, 'lon'), degreeText(-90, 'lat'), degreeText(0, 'lon'), rangeText([-180, -90, 180, 90])], ['97.3', '170°W', '90°S', '0°', '180°W–180°E, 90°S–90°N'])
})

// A synthetic 61 × 31 node grid (6° spacing): an island group around the antimeridian in a deep ocean, one inland lake basin.
function syntheticNodes() {
  const width = 61, height = 31, nodes = new Int16Array(width * height)
  for (let row = 0; row < height; row++) for (let column = 0; column < width; column++) {
    const lon = -180 + column * 6, lat = 90 - row * 6
    const distance = Math.hypot(((lon + 360) % 360 - 180) / 18, lat / 18) // centred on 180°E, 0°
    nodes[row * width + column] = Math.round(-3000 + 4200 * Math.exp(-distance * distance))
  }
  return { nodes, width, height }
}

test('a window across the antimeridian is drawn as one map, the grid is never modified, the SVG is inert', async () => {
  const { nodes, width, height } = syntheticNodes()
  const before = createHash('sha256').update(nodes).digest('hex')
  const range = normalizeRange(150, -30, -150, 30).bounds
  const result = await buildPaleoReliefSvg({ nodes, width, height, range, scope: 'custom', facts: facts(100) })
  assert.equal(createHash('sha256').update(nodes).digest('hex'), before)
  assert.deepEqual(result.bounds, [150, -30, 210, 30])
  assert.equal(result.filename, 'evo-paleodem-0100ma-custom-lon150_210-lat-30_30.svg')
  assert.equal(result.seam, null)
  assert.ok(result.elevation.maximum > 500 && result.elevation.minimum < -2500)
  const svg = result.svg
  assert.ok(svg.startsWith('<?xml'))
  for (const layer of ['background', 'sea', 'land', 'coastline', 'frame', 'credit', 'basis', 'title']) assert.ok(svg.includes(`<g id="${layer}"`), layer)
  assert.ok(svg.includes('170°W') || svg.includes('180°'), 'tick labels wrap over the antimeridian')
  assert.ok(svg.includes('nominal 100 Ma') && svg.includes('Scotese'))
  assert.ok(!/<script|<image|href=|<foreignObject|onload/i.test(svg))
  assert.equal(result.bytes, Buffer.byteLength(svg))
  assert.equal(result.overBudget, false)
})

test('the antimeridian seam is counted over the node rows the drawn cells read, and elevations are not rounded', async () => {
  const { nodes, width, height } = syntheticNodes()
  // Node rows 10 to 12 get a 180°E column that differs from 180°W.
  for (const row of [10, 11, 12]) nodes[row * width + width - 1] += 1
  const result = await buildPaleoReliefSvg({ nodes, width, height, range: normalizeRange(150, -30, -150, 30).bounds, scope: 'custom', facts: facts(100) })
  // Cells of 6°: rows 10 to 19 read node rows 10 to 20.
  assert.deepEqual(result.seam, { differing: 3, rows: 11 })
  assert.ok(result.svg.includes('differ in 3 of 11 rows') && result.svg.includes('3/11'))
  for (const value of [result.elevation.minimum, result.elevation.maximum]) assert.ok(Number.isInteger(value * 4), String(value))
  assert.deepEqual(result.drawn, result.elevation)
  assert.equal(result.cells.sampled, false)
  // A window away from the edge columns reads neither, so there is nothing to disclose.
  const inland = await buildPaleoReliefSvg({ nodes, width, height, range: [0, -30, 60, 30], scope: 'custom', facts: facts(100) })
  assert.equal(inland.seam, null)
})

test('a cancelled export stops before drawing', async () => {
  const { nodes, width, height } = syntheticNodes()
  const controller = new AbortController()
  controller.abort(new DOMException('cancelled', 'AbortError'))
  await assert.rejects(buildPaleoReliefSvg({ nodes, width, height, range: globalBounds(), scope: 'frame', facts: facts(100), signal: controller.signal }), { name: 'AbortError' })
  await assert.rejects(buildPaleoReliefSvg({ nodes: nodes.slice(1), width, height, range: globalBounds(), scope: 'frame', facts: facts(100) }), RangeError)
})

// This test reads a real release frame (the maps manifest and the 100 Ma preview grid), which is not in the repository:
// the release's data (hosted-data.json) is published separately and the checkout has no local data/. It is skipped
// without them, and runs once `bun scripts/fetch-paleo-test-grid.mjs` has fetched the two files (about 0.3 MB) into
// .local/paleo-test-data, or PALEO_DATA_ROOT names a release's maps/ directory.
const root = process.env.PALEO_DATA_ROOT ?? `.local/paleo-test-data/${release.datasetVersion}/maps`
test('a real shipped frame verifies both checksums and exports whole, polar and across the antimeridian', { skip: !existsSync(`${root}/manifest.json`) && 'the release\'s maps are not on this machine: run bun scripts/fetch-paleo-test-grid.mjs (or set PALEO_DATA_ROOT)' }, async () => {
  const manifest = JSON.parse(readFileSync(`${root}/manifest.json`, 'utf8')).paleotopography
  const frame = manifest.frames.find(candidate => candidate.archiveNominalAgeMa === 100)
  const stored = readFileSync(`${root}/${frame.grid.url.replace(/^.*?maps\//, '')}`)
  const sha = bytes => createHash('sha256').update(bytes).digest('hex')
  assert.equal(sha(stored), frame.grid.sha256)
  const decoded = gunzipSync(stored)
  assert.equal(sha(decoded), frame.grid.sourceSha256)
  const nodes = new Int16Array(decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.byteLength))
  const input = { nodes, width: frame.grid.width, height: frame.grid.height, facts: { source: manifest.source, frame, requestedAgeMa: 97.3 } }
  const whole = await buildPaleoReliefSvg({ ...input, range: globalBounds(), scope: 'frame' })
  assert.deepEqual(whole.bounds, [-180, -90, 180, 90])
  assert.deepEqual([whole.cells.width, whole.cells.height, whole.cells.step], [1200, 600, 1])
  assert.ok(whole.elevation.minimum < -4000 && whole.elevation.maximum > 1000)
  assert.ok(whole.svg.includes('PALEOMAP:Early_Cretaceous, 102.6 Ma') && whole.svg.includes('Δ 2.7 Myr'))
  assert.ok(!whole.warnings.some(warning => /basis is longer|credit is longer/.test(warning)), whole.warnings.join())
  const polar = await buildPaleoReliefSvg({ ...input, range: normalizeRange(-180, 70, 180, 90).bounds, scope: 'custom' })
  assert.equal(polar.bounds[3], 90)
  const crossing = await buildPaleoReliefSvg({ ...input, range: normalizeRange(165, 5, -165, 45).bounds, scope: 'visible' })
  assert.deepEqual([crossing.bounds[0], crossing.bounds[2]], [165, 195])
  // This frame's 180°E node column is not the 180°W column (it is 0 m in most rows): said, not smoothed away.
  assert.ok(crossing.seam && crossing.seam.differing > 100 && crossing.svg.includes('Antimeridian: source columns') && crossing.svg.includes('日界线'))
  const inland = await buildPaleoReliefSvg({ ...input, range: normalizeRange(10, 5, 40, 30).bounds, scope: 'custom' })
  assert.equal(inland.seam, null)
})

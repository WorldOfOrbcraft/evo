// One editable SVG relief map from a verified PaleoDEM grid. Used by the export worker and by the tests; Orbcraft does
// the cell derivation (terrainCells), the contouring and the SVG (reliefSvg), and loads only when an export runs.
import { chooseSvgWidth, cropCells, spanExtent, type ReliefBounds, type ReliefScope } from './paleoReliefWindow.ts'
import { paleoReliefDocument, type PaleoReliefFacts } from './paleoReliefDocument.ts'

export interface PaleoReliefBuildInput {
  /** The verified decoded grid: signed metres, north row first, nodes from -180 to 180 and 90 to -90. */
  nodes: Int16Array
  width: number
  height: number
  /** The window to cut, already normalised (`normalizeRange`, `visibleGeographicWindow` or the global bounds). */
  range: ReliefBounds
  scope: ReliefScope
  facts: PaleoReliefFacts
  /** Image width in pixels; default chosen from the window's shape. */
  imageWidth?: number
  maxBytes?: number
  signal?: AbortSignal
}

export interface PaleoReliefBuildResult {
  svg: string
  filename: string
  /** UTF-8 bytes of the SVG text. */
  bytes: number
  /** The window the SVG covers, on whole cell edges. */
  bounds: ReliefBounds
  /** Output cells; `stride` is source cells per output cell (fractional when the window does not divide evenly). */
  cells: { width: number; height: number; step: number; stride: readonly [number, number]; sampled: boolean; widened: boolean; outputCellDeg: readonly [number, number] }
  /** Extremes of every source cell in the window, as derived from the nodes (multiples of ¼ m, not rounded). */
  elevation: { minimum: number; maximum: number }
  /** Extremes of the cells drawn: the same unless the window was reduced to the cell budget. */
  drawn: { minimum: number; maximum: number }
  /** Size-limit steps `reliefSvg` took, and its own warnings. */
  degraded: string[]
  warnings: string[]
  /** Set when the window holds an edge column of the grid and the two edge columns differ in some of its rows. */
  seam: { differing: number; rows: number } | null
  overBudget: boolean
  imageWidth: number
  ms: number
}

/** The pen of the map: finer than Orbcraft's default tolerance would hide nothing at these cell sizes. */
const PEN = { tolerancePx: 0.2, precision: 2 }

export async function buildPaleoReliefSvg(input: PaleoReliefBuildInput): Promise<PaleoReliefBuildResult> {
  const started = performance.now()
  const { nodes, width, height, signal } = input
  if (nodes.length !== width * height || width < 2 || height < 2) throw new RangeError('PaleoDEM grid dimensions do not match its values')
  signal?.throwIfAborted()
  // Both modules load here, in the worker, on the first export: not in the page and not with the map.
  const [{ terrainCells }, { reliefSvg }] = await Promise.all([
    import('@dajiaohuang/orbcraft/terrain/epochs'),
    import('@dajiaohuang/orbcraft/production/relief-svg'),
  ])
  signal?.throwIfAborted()
  // Cell-centre values are the mean of the four corner nodes (the nodes themselves stay in the verified grid).
  const cells = terrainCells(nodes, nodes, 0, width, height, 0)
  signal?.throwIfAborted()
  const cut = cropCells({ width: cells.width, height: cells.height, values: cells.elevations }, input.range)
  // Every source cell of the window (what the data say there), and the cells the budget let through (what is drawn).
  const source = spanExtent(cells.elevations, cells.width, cut)
  let minimum = Infinity, maximum = -Infinity
  for (const value of cut.heights) { if (value < minimum) minimum = value; if (value > maximum) maximum = value }
  // The grid carries both the 180°W and the 180°E node column; a source file need not make them equal. Cell row r is
  // the mean of node rows r and r + 1, so the rows compared are exactly the node rows the drawn cells read.
  let seam: { differing: number; rows: number } | null = null
  if (cut.edges.west || cut.edges.east) {
    const nodeRows = new Set<number>()
    for (const row of cut.sourceRows) { nodeRows.add(row); nodeRows.add(row + 1) }
    let differing = 0
    for (const row of nodeRows) if (nodes[row * width] !== nodes[row * width + width - 1]) differing++
    seam = { differing, rows: nodeRows.size }
  }
  const selection = {
    scope: input.scope, bounds: cut.bounds, width: cut.width, height: cut.height,
    sourceCellDeg: cut.sourceCellDeg, outputCellDeg: cut.outputCellDeg, stride: cut.stride, step: cut.step,
    pen: PEN, seam: seam ?? undefined,
    elevation: { minimum: source.minimum, maximum: source.maximum },
    drawn: { minimum, maximum },
  }
  const imageWidth = input.imageWidth ?? chooseSvgWidth(cut.bounds)
  const draw = (degraded?: readonly string[]) => {
    const document = paleoReliefDocument(input.facts, { ...selection, degraded })
    const result = reliefSvg(
      { width: cut.width, height: cut.height, bounds: cut.bounds, heights: cut.heights },
      { title: document.title, credit: document.credit, basis: document.basis, width: imageWidth, maxBytes: input.maxBytes ?? 8e6, ...PEN },
    )
    return { document, result }
  }
  let { document, result } = draw()
  signal?.throwIfAborted()
  const degradedSteps = (result.details.degraded ?? []) as string[]
  // The basis must say what the size limit took away, and that is only known after the first drawing.
  if (degradedSteps.length) {
    signal?.throwIfAborted();
    ({ document, result } = draw(degradedSteps))
  }
  const details = result.details
  return {
    svg: result.bytes, filename: document.filename, bytes: Number(details.bytes), bounds: cut.bounds,
    cells: { width: cut.width, height: cut.height, step: cut.step, stride: cut.stride, sampled: cut.sampled, widened: cut.widened, outputCellDeg: cut.outputCellDeg },
    elevation: selection.elevation, drawn: selection.drawn,
    seam: seam && seam.differing > 0 ? seam : null,
    degraded: (details.degraded ?? []) as string[], warnings: (details.warnings ?? []) as string[],
    overBudget: Boolean(details.overBudget), imageWidth, ms: Math.round(performance.now() - started),
  }
}

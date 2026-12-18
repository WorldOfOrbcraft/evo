import { ByteCache } from '@dajiaohuang/orbcraft/data/cache'
import { serveWorkerRpc } from '@dajiaohuang/orbcraft/render/worker'
import { loadVerifiedPaleoGrid, type PaleoGridFile } from '../utils/paleoReliefGrid'
import { buildPaleoReliefSvg, type PaleoReliefBuildResult } from '../utils/paleoReliefExport'
import type { PaleoReliefFacts } from '../utils/paleoReliefDocument'
import type { ReliefBounds, ReliefScope } from '../utils/paleoReliefWindow'

/**
 * One export: the verified grid of the frame (the file the map shows; fetched through the page's own caches, never
 * from a new address), the window and the facts the SVG states. A `WorkerRpc` call answered with the SVG, with
 * `{ stage }` progress between. The drawing is synchronous, so the page cancels by terminating this worker.
 */
export interface PaleoReliefRequest {
  type: 'export'
  file: PaleoGridFile
  range: ReliefBounds
  scope: ReliefScope
  facts: PaleoReliefFacts
}
export interface PaleoReliefProgress { stage: 'download' | 'draw' }
export type PaleoReliefReply = PaleoReliefBuildResult

// The last frames exported keep their verified grids, so another window of the same frame skips download and checksums.
const grids = ByteCache.count<Int16Array, string>(2)

serveWorkerRpc<PaleoReliefRequest, PaleoReliefReply>(async (request, { signal, progress }) => {
  const { file } = request
  progress({ stage: 'download' } satisfies PaleoReliefProgress)
  const nodes = await grids.get(`${file.url}#${file.sha256}`, loadSignal => loadVerifiedPaleoGrid(file, loadSignal), { signal })
  signal.throwIfAborted()
  progress({ stage: 'draw' } satisfies PaleoReliefProgress)
  return buildPaleoReliefSvg({ nodes, width: file.width, height: file.height, range: request.range, scope: request.scope, facts: request.facts, signal })
})

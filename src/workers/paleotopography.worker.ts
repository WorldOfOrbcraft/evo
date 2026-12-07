import { ByteCache } from '@dajiaohuang/orbcraft/data/cache'
import { Generation, LatestRequestGate } from '@dajiaohuang/orbcraft/render/worker'
import { fetchVerified } from '@dajiaohuang/orbcraft/data/verified'
import { decodeInt16Grid, type ElevationGridView } from '@dajiaohuang/orbcraft/terrain'
import { renderProjectedGrid, type ProjectedGridRequest } from '../utils/paleotopographyRendering'

export interface PaleotopographyInitializeMessage {
  type: 'initialize'
  /** Checksum-addressed identity of the time slice. */
  slice: string
  url: string
  sha256: string
  decodedSha256: string
  decodedBytes: number
  width: number
  height: number
}
/** The id is the page's LatestFrameScheduler frame id. */
export type PaleotopographyRenderMessage = ProjectedGridRequest & { id: number; slice: string }
export type PaleotopographyReply =
  | { type: 'ready'; slice: string; grid: ElevationGridView }
  | { type: 'error'; slice: string; error: string }
  | { type: 'frame'; slice: string; id: number; width: number; height: number; rgba: ArrayBuffer }
  | { type: 'stale'; slice: string; id: number }
  | { type: 'render-error'; slice: string; id: number; error: string }

type RequestMessage = PaleotopographyInitializeMessage | PaleotopographyRenderMessage

// Verified grids of recently shown slices, least recently used first. Returning
// to one of them skips the download, both checksums and decompression.
const GRID_CACHE_LIMIT = 4
// Keyed by the checksum-addressed slice identity.
const grids = ByteCache.count<ElevationGridView, string>(GRID_CACHE_LIMIT)
// The slice being loaded owns the only grid download; a different slice aborts it.
const loads = new LatestRequestGate()
let loading: { slice: string; request: ReturnType<LatestRequestGate['begin']> } | undefined
// Only the newest initialize message is answered.
const initializations = new Generation()

async function initialize(message: PaleotopographyInitializeMessage, signal: AbortSignal): Promise<ElevationGridView> {
  // Some static hosts advertise .gz files with Content-Encoding: gzip, so
  // fetch() exposes the decoded body. Other hosts expose the stored gzip
  // bytes. Both transports must resolve to the same verified integer grid.
  // The byte limit is the advertised grid size plus room for gzip framing.
  const decoded = await fetchVerified({ url: message.url, sha256: message.sha256, sourceSha256: message.decodedSha256, sourceBytes: message.decodedBytes }, {
    maximumBytes: message.decodedBytes + 1024 * 1024, signal,
    // A body the host already decoded fails as the transferred grid, as it always did.
    createError: failure => new Error(failure.kind === 'http' ? `PaleoDEM grid request failed (${failure.status})`
      : 'decoded' in failure && failure.decoded ? 'PaleoDEM decoded grid checksum mismatch' : 'PaleoDEM grid checksum mismatch'),
  })
  signal.throwIfAborted()
  if (decoded.byteLength !== message.width * message.height * 2) throw new Error('PaleoDEM decoded grid dimensions mismatch')
  const values = decodeInt16Grid(decoded, message.width, message.height)
  return { values, width: message.width, height: message.height, bounds: [-180, -90, 180, 90] }
}

function gridFor(message: PaleotopographyInitializeMessage): Promise<ElevationGridView> {
  // A slice that was left before its grid arrived is abandoned, so scrubbing
  // through time never keeps more than one download and decode running.
  if (loading?.slice !== message.slice || !loads.isCurrent(loading.request)) loading = { slice: message.slice, request: loads.begin() }
  return grids.get(message.slice, (signal) => initialize(message, signal), { signal: loading.request.controller.signal })
}

function reply(message: PaleotopographyReply, transfer: Transferable[] = []) {
  self.postMessage(message, { transfer })
}

self.onmessage = async (event: MessageEvent<RequestMessage>) => {
  const message = event.data
  if (message.type === 'initialize') {
    const turn = initializations.bump()
    try {
      const grid = await gridFor(message)
      // Only the most recently requested slice is announced. The grid is
      // cloned, not transferred: the page needs a copy for synchronous
      // current-camera previews, and this worker keeps its own for
      // full-resolution refinement and for the slice cache above.
      if (initializations.isCurrent(turn)) reply({ type: 'ready', slice: message.slice, grid })
    } catch (error) {
      if (initializations.isCurrent(turn)) reply({ type: 'error', slice: message.slice, error: error instanceof Error ? error.message : String(error) })
    }
    return
  }
  const grid = grids.peek(message.slice)
  if (!grid) {
    reply({ type: 'stale', slice: message.slice, id: message.id })
    return
  }
  try {
    const rgba = renderProjectedGrid(grid, message)
    reply({ type: 'frame', slice: message.slice, id: message.id, width: message.width, height: message.height, rgba: rgba.buffer as ArrayBuffer }, [rgba.buffer])
  } catch (error) {
    reply({ type: 'render-error', slice: message.slice, id: message.id, error: error instanceof Error ? error.message : String(error) })
  }
}

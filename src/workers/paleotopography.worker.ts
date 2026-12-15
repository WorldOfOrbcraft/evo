import { ByteCache } from '@dajiaohuang/orbcraft/data/cache'
import { serveWorkerRpc } from '@dajiaohuang/orbcraft/render/worker'
import { fetchVerified } from '@dajiaohuang/orbcraft/data/verified'
import { decodeInt16Grid, hillshadeGridInto, resolveHillshadeGrid, type ElevationGridView } from '@dajiaohuang/orbcraft/terrain'
import { SHADE_SCALE, renderProjectedGrid, type ProjectedGridRequest, type ShadedElevationGrid } from '../utils/paleotopographyRendering'
import { loadMapProjection, mapProjectionLoaded } from '../utils/mapProjection'

/** A WorkerRpc call (`{id, ...message}`) answered `{id, data: grid}` or `{id, error}`. */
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
/** Replies to render messages, which the page's LatestFrameScheduler sends. */
export type PaleotopographyReply =
  | { type: 'frame'; slice: string; id: number; width: number; height: number; rgba: ArrayBuffer }
  | { type: 'stale'; slice: string; id: number }
  | { type: 'render-error'; slice: string; id: number; error: string }

/** Mean Earth radius (IUGG): the PaleoDEM grid is a sphere in degrees. */
const EARTH_RADIUS_M = 6_371_008.8
/** Vertical exaggeration of the display relief only; elevations and colours are not changed. */
const RELIEF_EXAGGERATION = 8

/**
 * The display relief of a decoded PaleoDEM grid: Orbcraft's grid hillshade (default relief light, slopes in metres on
 * the sphere, cos(latitude) per row, wrapped at the antimeridian), on land only, quantised to a byte. A derived display
 * layer: the verified grid values are not changed.
 */
function paleotopographyRelief(grid: ElevationGridView): Uint8Array {
  const { width, height, bounds, values } = grid
  const shades = new Float32Array(width * height)
  hillshadeGridInto(values, width, height, bounds, grid.noData, EARTH_RADIUS_M,
    resolveHillshadeGrid(grid, { radiusM: EARTH_RADIUS_M, exaggeration: RELIEF_EXAGGERATION }), shades)
  const shade = new Uint8Array(width * height)
  for (let index = 0; index < shade.length; index++) {
    const value = shades[index]
    shade[index] = values[index] >= 0 && Number.isFinite(value) ? Math.round(value * SHADE_SCALE) : SHADE_SCALE
  }
  return shade
}

type RequestMessage = (PaleotopographyInitializeMessage & { id: number }) | PaleotopographyRenderMessage | { id: number; cancel: true }

// Verified grids of recently shown slices, least recently used first. Returning
// to one of them skips the download, both checksums and decompression.
const GRID_CACHE_LIMIT = 4
// Keyed by the checksum-addressed slice identity.
const grids = ByteCache.count<ShadedElevationGrid, string>(GRID_CACHE_LIMIT)

async function initialize(message: PaleotopographyInitializeMessage, signal: AbortSignal): Promise<ShadedElevationGrid> {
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
  const grid: ShadedElevationGrid = { values, width: message.width, height: message.height, bounds: [-180, -90, 180, 90] }
  // Display relief, computed once per verified slice and cached with it (and cloned to the page for previews).
  grid.shade = paleotopographyRelief(grid)
  return grid
}

function reply(message: PaleotopographyReply, transfer: Transferable[] = []) {
  self.postMessage(message, { transfer })
}

// The page cancels the call for a slice it left, which abandons that download
// unless a newer call for the same slice already shares it. The grid is cloned,
// not transferred: the page needs a copy for synchronous current-camera previews,
// and this worker keeps its own for refinement and for the slice cache above.
serveWorkerRpc<PaleotopographyInitializeMessage, ShadedElevationGrid>((message, { signal }) =>
  grids.get(message.slice, (loadSignal) => initialize(message, loadSignal), { signal }), {
  decode(data) {
    const message = data as RequestMessage
    if ('cancel' in message) return { id: message.id, cancel: true }
    if (message.type === 'initialize') { const { id, ...request } = message; return { id, request } }
    // A projection of Orbcraft's catalogue is registered in this worker on its first frame.
    if (mapProjectionLoaded(message.projectionId)) render(message)
    else loadMapProjection(message.projectionId).then(() => render(message),
      error => reply({ type: 'render-error', slice: message.slice, id: message.id, error: String(error) }))
    return undefined
  },
})

function render(message: PaleotopographyRenderMessage) {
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

import type { ElevationGridView } from '@dajiaohuang/orbcraft/terrain'
import { gunzipSync } from 'fflate'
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
export type PaleotopographyRenderMessage = ProjectedGridRequest & { slice: string }
export type PaleotopographyReply =
  | { type: 'ready'; slice: string; grid: ElevationGridView }
  | { type: 'error'; slice: string; error: string }
  | { type: 'frame'; slice: string; id: number; width: number; height: number; rgba: ArrayBuffer }
  | { type: 'stale'; slice: string; id: number }
  | { type: 'render-error'; slice: string; id: number; error: string }

type RequestMessage = PaleotopographyInitializeMessage | PaleotopographyRenderMessage

interface GridEntry { promise: Promise<ElevationGridView>; settled: boolean; abort: AbortController }

// Verified grids of recently shown slices, least recently used first. Returning
// to one of them skips the download, both checksums and decompression.
const GRID_CACHE_LIMIT = 4
const grids = new Map<string, GridEntry>()
let initializeSequence = 0

async function sha256(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  const digest = await crypto.subtle.digest('SHA-256', view as Uint8Array<ArrayBuffer>)
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('')
}

async function initialize(message: PaleotopographyInitializeMessage, signal: AbortSignal): Promise<ElevationGridView> {
  const response = await fetch(message.url, { signal })
  if (!response.ok) throw new Error(`PaleoDEM grid request failed (${response.status})`)
  const wireBytes = new Uint8Array(await response.arrayBuffer())
  signal.throwIfAborted()
  const isGzip = wireBytes[0] === 0x1f && wireBytes[1] === 0x8b
  const expectedWireSha256 = isGzip ? message.sha256 : message.decodedSha256
  if (await sha256(wireBytes) !== expectedWireSha256) throw new Error('PaleoDEM grid checksum mismatch')
  signal.throwIfAborted()
  // Some static hosts advertise .gz files with Content-Encoding: gzip, so
  // fetch() exposes the decoded body. Other hosts expose the stored gzip
  // bytes. Both transports must resolve to the same verified integer grid.
  const decoded = isGzip ? gunzipSync(wireBytes) : wireBytes
  if (decoded.byteLength !== message.decodedBytes || await sha256(decoded) !== message.decodedSha256) {
    throw new Error('PaleoDEM decoded grid checksum mismatch')
  }
  if (decoded.byteLength !== message.width * message.height * 2) throw new Error('PaleoDEM decoded grid dimensions mismatch')
  const source = new DataView(decoded.buffer, decoded.byteOffset, decoded.byteLength)
  const values = new Int16Array(message.width * message.height)
  for (let index = 0; index < values.length; index += 1) values[index] = source.getInt16(index * 2, true)
  return { values, width: message.width, height: message.height, bounds: [-180, -90, 180, 90] }
}

function gridFor(message: PaleotopographyInitializeMessage): Promise<ElevationGridView> {
  // A slice that was left before its grid arrived is abandoned, so scrubbing
  // through time never keeps more than one download and decode running.
  for (const [slice, entry] of grids) {
    if (!entry.settled && slice !== message.slice) { entry.abort.abort(); grids.delete(slice) }
  }
  let entry = grids.get(message.slice)
  if (entry) grids.delete(message.slice)
  else {
    const abort = new AbortController()
    const created: GridEntry = {
      abort, settled: false,
      promise: initialize(message, abort.signal).then((grid) => {
        created.settled = true
        return grid
      }, (error) => {
        if (grids.get(message.slice) === created) grids.delete(message.slice)
        throw error
      }),
    }
    entry = created
  }
  grids.set(message.slice, entry)
  for (const slice of grids.keys()) {
    if (grids.size <= GRID_CACHE_LIMIT) break
    if (slice !== message.slice) grids.delete(slice)
  }
  return entry.promise
}

function reply(message: PaleotopographyReply, transfer: Transferable[] = []) {
  self.postMessage(message, { transfer })
}

self.onmessage = async (event: MessageEvent<RequestMessage>) => {
  const message = event.data
  if (message.type === 'initialize') {
    const turn = ++initializeSequence
    try {
      const grid = await gridFor(message)
      // Only the most recently requested slice is announced. The grid is
      // cloned, not transferred: the page needs a copy for synchronous
      // current-camera previews, and this worker keeps its own for
      // full-resolution refinement and for the slice cache above.
      if (turn === initializeSequence) reply({ type: 'ready', slice: message.slice, grid })
    } catch (error) {
      if (turn === initializeSequence) reply({ type: 'error', slice: message.slice, error: error instanceof Error ? error.message : String(error) })
    }
    return
  }
  const entry = grids.get(message.slice)
  if (!entry?.settled) {
    reply({ type: 'stale', slice: message.slice, id: message.id })
    return
  }
  try {
    const rgba = renderProjectedGrid(await entry.promise, message)
    reply({ type: 'frame', slice: message.slice, id: message.id, width: message.width, height: message.height, rgba: rgba.buffer as ArrayBuffer }, [rgba.buffer])
  } catch (error) {
    reply({ type: 'render-error', slice: message.slice, id: message.id, error: error instanceof Error ? error.message : String(error) })
  }
}

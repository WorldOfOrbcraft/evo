import { fetchVerified } from '@dajiaohuang/orbcraft/data/verified'
import { decodeInt16Grid } from '@dajiaohuang/orbcraft/terrain'

/** A PaleoDEM grid file as the runtime manifest describes it (`RuntimePaleotopographyFrame.grid`). */
export interface PaleoGridFile {
  url: string
  /** SHA-256 of the file as stored (gzip). */
  sha256: string
  /** SHA-256 and byte length of the decoded signed 16-bit grid. */
  decodedSha256: string
  decodedBytes: number
  width: number
  height: number
}

/**
 * The verified integer-metre grid of one PaleoDEM file, north row first, west column first. Some static hosts advertise
 * .gz files with Content-Encoding: gzip, so fetch() exposes the decoded body; others expose the stored gzip bytes. Both
 * transports must resolve to the same verified grid. The byte limit is the advertised grid size plus room for gzip framing.
 * Shared by the map's terrain worker and the relief export worker so one definition decides what counts as verified.
 */
export async function loadVerifiedPaleoGrid(file: PaleoGridFile, signal: AbortSignal): Promise<Int16Array> {
  const decoded = await fetchVerified({ url: file.url, sha256: file.sha256, sourceSha256: file.decodedSha256, sourceBytes: file.decodedBytes }, {
    maximumBytes: file.decodedBytes + 1024 * 1024, signal,
    // A body the host already decoded fails as the transferred grid, as it always did.
    createError: failure => new Error(failure.kind === 'http' ? `PaleoDEM grid request failed (${failure.status})`
      : 'decoded' in failure && failure.decoded ? 'PaleoDEM decoded grid checksum mismatch' : 'PaleoDEM grid checksum mismatch'),
  })
  signal.throwIfAborted()
  if (decoded.byteLength !== file.width * file.height * 2) throw new Error('PaleoDEM decoded grid dimensions mismatch')
  return decodeInt16Grid(decoded, file.width, file.height)
}

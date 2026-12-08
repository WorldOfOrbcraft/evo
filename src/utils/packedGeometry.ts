// GeoJSON with its coordinates in one Float64Array, for worker messages. A
// structured clone copies every coordinate pair as its own array; on the map's
// coastlines that took about 77 ms of the page's main thread at 4× CPU slowdown.
// Packed, a message clones the few objects around the coordinates and transfers
// two buffers. Unpacking gives back equal objects (the same numbers, exactly);
// shared references inside one value become separate copies.

export interface PackedValue {
  /** The value with every `coordinates` array replaced by its nesting depth. */
  skeleton: unknown
  coordinates: Float64Array
  /** Lengths of every array above the positions, in the order they were written. */
  lengths: Uint32Array
}

const PACKED = '__packedCoordinates'

/** A worker reply holding a GeoJSON FeatureCollection with its coordinates packed. */
export interface PackedReply { packedGeometry: PackedValue }

/** A FeatureCollection packed for a reply whose buffers are transferred; other values as they are. */
export function packReply(value: unknown): unknown {
  if (value === null || typeof value !== 'object' || (value as { type?: unknown }).type !== 'FeatureCollection') return value
  const packedGeometry = packGeometry(value)
  return packedGeometry ? { packedGeometry } satisfies PackedReply : value
}

export function replyTransfer(value: unknown): Transferable[] {
  const packed = (value as Partial<PackedReply> | null)?.packedGeometry
  return packed ? [packed.coordinates.buffer, packed.lengths.buffer] : []
}

export function unpackReply(value: unknown): unknown {
  const packed = (value as Partial<PackedReply> | null)?.packedGeometry
  return packed && packed.coordinates instanceof Float64Array ? unpackGeometry(packed) : value
}

/** Packs a GeoJSON value whose positions all have two numbers; undefined when one does not. */
export function packGeometry(value: unknown): PackedValue | undefined {
  const numbers: number[] = [], lengths: number[] = []
  const depthOf = (coordinates: unknown): number => {
    let depth = 0
    for (let item = coordinates; Array.isArray(item); item = item[0]) depth++
    return depth
  }
  const write = (array: unknown, depth: number): boolean => {
    if (!Array.isArray(array)) return false
    if (depth === 1) {
      if (array.length !== 2 || typeof array[0] !== 'number' || typeof array[1] !== 'number') return false
      numbers.push(array[0], array[1])
      return true
    }
    lengths.push(array.length)
    for (const item of array) if (!write(item, depth - 1)) return false
    return true
  }
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk)
    if (node === null || typeof node !== 'object') return node
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(node)) {
      if (key === 'coordinates' && Array.isArray(item)) {
        // An empty coordinates array has no positions to tell its depth; keep it as it is.
        const depth = depthOf(item)
        if (!item.length || depth === 0) { out[key] = item; continue }
        if (!write(item, depth)) throw new RangeError('unpackable position')
        out[key] = { [PACKED]: depth }
      } else out[key] = walk(item)
    }
    return out
  }
  try {
    const skeleton = walk(value)
    return { skeleton, coordinates: Float64Array.from(numbers), lengths: Uint32Array.from(lengths) }
  } catch {
    return undefined
  }
}

export function unpackGeometry({ skeleton, coordinates, lengths }: PackedValue): unknown {
  let position = 0, length = 0
  const read = (depth: number): unknown[] => {
    if (depth === 1) { const pair = [coordinates[position], coordinates[position + 1]]; position += 2; return pair }
    const count = lengths[length++]
    const out = new Array(count)
    for (let index = 0; index < count; index++) out[index] = read(depth - 1)
    return out
  }
  const walk = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(walk)
    if (node === null || typeof node !== 'object') return node
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(node)) {
      out[key] = key === 'coordinates' && item !== null && typeof item === 'object' && PACKED in item
        ? read((item as Record<string, number>)[PACKED]) : walk(item)
    }
    return out
  }
  return walk(skeleton)
}

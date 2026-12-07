import { ByteCache, type ByteCacheKey } from '@dajiaohuang/orbcraft/data/cache'
import { lazyOnce } from '@dajiaohuang/orbcraft/data/concurrency'
import { hashShardPrefix } from '@dajiaohuang/orbcraft/data/shards'
import { fetchVerifiedJson, isSha256Hex, safeRelativePath } from '@dajiaohuang/orbcraft/data/verified'
import type { NodeMapDataset, NodeMapManifest } from '../types/nodeMap'

const root = `${import.meta.env.BASE_URL}node-map/`
// Small entry-count LRUs that also share loads in flight; moving the time
// slider must not retain the entire reconstruction series. Each key names a
// file (or membership bucket), its version is the manifest revision plus the
// pinned checksums, and a frame's part is the node its membership was cut for.
const frames = ByteCache.count<NodeMapDataset, ByteCacheKey>(4)
const frameRecords = ByteCache.count<Omit<NodeMapDataset, 'members'>, ByteCacheKey>(2)
const memberBuckets = ByteCache.count<NodeMapDataset['members'], ByteCacheKey>(8)
const memberFiles = ByteCache.count<NodeMapDataset['members'], ByteCacheKey>(2)
const pinned = (manifest: NodeMapManifest, ...sha256: string[]) => [manifest.revision, ...sha256].join(':')
// Hard limit for one node map file. The largest published file (members.json)
// is about 2.3 MB; the limit only stops a runaway or hostile body.
const NODE_MAP_FILE_MAX_BYTES = 64 * 1024 * 1024

function validFile(file: { url: string; sha256: string }): boolean {
  return isSha256Hex(file.sha256) && safeRelativePath(file.url) && !file.url.includes('..')
    && /^[a-zA-Z0-9_./-]+\.json$/.test(file.url)
}

async function readVerifiedJson(file: { url: string; sha256: string }): Promise<unknown> {
  if (!validFile(file)) throw new Error('Invalid node map file')
  return fetchVerifiedJson({ url: `${root}${file.url}`, sha256: file.sha256 },
    { maximumBytes: NODE_MAP_FILE_MAX_BYTES, createError: failure => new Error(failure.kind === 'http' ? `Node map file: HTTP ${failure.status}` : 'Node map file checksum mismatch') })
}

async function loadMembers(manifest: NodeMapManifest, nodeId?: string): Promise<NodeMapDataset['members'] | undefined> {
  if (manifest.memberBuckets) {
    if (!nodeId) throw new Error('Node ID required for bucket membership')
    const bucket = await hashShardPrefix(nodeId)
    const files = manifest.memberBuckets[bucket]
    if (!files?.length) throw new Error('Missing node map membership bucket')
    const key = { resource: `members/${bucket}`, version: pinned(manifest, ...files.map(file => file.sha256)), part: '' }
    const members = await memberBuckets.get(key, async () => {
      const members: NodeMapDataset['members'] = Object.create(null)
      for (const file of files) {
        const part = await readVerifiedJson(file) as Pick<NodeMapDataset, 'revision' | 'treeRevision' | 'members'>
        if (part.revision !== manifest.revision || part.treeRevision !== manifest.treeRevision
          || !part.members || Array.isArray(part.members)) throw new Error('Node map membership version mismatch')
        for (const [id, values] of Object.entries(part.members)) {
          if (!Array.isArray(values) || values.some(value => typeof value !== 'string')) throw new Error('Invalid node map members')
          members[id] = (members[id] ?? []).concat(values)
        }
      }
      return members
    })
    if (!members[nodeId]?.includes(nodeId)) throw new Error('Missing node map self membership')
    return { [nodeId]: members[nodeId] }
  }
  if (!manifest.members) return Promise.resolve(undefined)
  const file = manifest.members
  return memberFiles.get({ resource: file.url, version: pinned(manifest, file.sha256), part: '' }, () => readVerifiedJson(file).then(data => {
    const value = data as Pick<NodeMapDataset, 'revision' | 'treeRevision' | 'members'>
    if (value.revision !== manifest.revision || value.treeRevision !== manifest.treeRevision || !value.members) {
      throw new Error('Node map membership version mismatch')
    }
    return value.members
  }))
}

// Loaded once; a failed load is retried by the next call.
export const loadNodeMapManifest = lazyOnce((): Promise<NodeMapManifest> => fetchVerifiedJson<NodeMapManifest>({ url: `${root}manifest.json` }, {
  maximumBytes: NODE_MAP_FILE_MAX_BYTES, init: { cache: 'no-cache' },
  createError: failure => new Error(failure.kind === 'http' ? `Node map manifest: HTTP ${failure.status}` : 'Node map manifest exceeds its size limit'),
}).then(value => {
  if (value.schemaVersion !== 1 || !value.revision || !value.treeRevision || !value.modelRevision
    || !value.referenceFrame || !Number.isInteger(value.anchorPlateId)
    || !Array.isArray(value.nodes) || !Array.isArray(value.frames)
    || !['bounded-sample', 'complete-snapshot'].includes(value.coverage)) throw new Error('Invalid node map manifest')
  const ids = new Set<string>()
  for (const node of value.nodes) {
    if (!node.id || !node.name || ids.has(node.id) || !Number.isInteger(node.recordCount) || node.recordCount < 0) {
      throw new Error('Invalid node map identity')
    }
    ids.add(node.id)
  }
  const ages = new Set<number>()
  if (value.members && !validFile(value.members)) throw new Error('Invalid node map membership file')
  if (value.memberBuckets) {
    if (Object.keys(value.memberBuckets).length !== 256 || Object.entries(value.memberBuckets).some(([key, files]) =>
      !/^[a-f0-9]{2}$/.test(key) || !Array.isArray(files) || !files.length || files.some(file => !validFile(file)))) {
      throw new Error('Invalid node map membership buckets')
    }
  }
  for (const frame of value.frames) {
    if (!Number.isFinite(frame.ageMa) || frame.ageMa < 0 || ages.has(frame.ageMa)
      || !isSha256Hex(frame.coastlineSha256) || !validFile(frame)) {
      throw new Error('Invalid node map frame')
    }
    ages.add(frame.ageMa)
    if (frame.parts && (!Array.isArray(frame.parts)
      || typeof frame.truncated !== 'boolean'
      || frame.parts.some(part => !validFile(part) || !Number.isInteger(part.records) || part.records < 0)
      || !Number.isInteger(frame.recordCount) || frame.parts.reduce((sum, part) => sum + part.records, 0) !== frame.recordCount)) {
      throw new Error('Invalid node map frame parts')
    }
  }
  if (value.frameWindowHalfWidthMa !== undefined && (!Number.isFinite(value.frameWindowHalfWidthMa) || value.frameWindowHalfWidthMa < 0)) {
    throw new Error('Invalid node map time window')
  }
  return value
}))

// The records of one frame, shared by every node's view of it.
function loadFrameRecords(manifest: NodeMapManifest, frame: NodeMapManifest['frames'][number]): Promise<Omit<NodeMapDataset, 'members'>> {
  return frameRecords.get({ resource: frame.url, version: pinned(manifest, frame.sha256), part: '' }, async () => {
    if (!frame.parts) return await readVerifiedJson(frame) as NodeMapDataset
    const records: NodeMapDataset['records'] = []
    const ids = new Set<string>()
    // Sequential parts bound simultaneous download/decode memory.
    for (const file of frame.parts) {
      const part = await readVerifiedJson(file) as NodeMapDataset
      if (part.revision !== manifest.revision || part.treeRevision !== manifest.treeRevision
        || part.coverage !== manifest.coverage || part.truncated !== frame.truncated
        || !Array.isArray(part.records) || part.records.length !== file.records) throw new Error('Node map part mismatch')
      for (const record of part.records) {
        if (ids.has(record.id)) throw new Error('Duplicate node map record')
        ids.add(record.id)
        records.push(record)
      }
    }
    if (records.length !== frame.recordCount) throw new Error('Node map frame count mismatch')
    return { revision: manifest.revision, treeRevision: manifest.treeRevision, coverage: manifest.coverage, truncated: frame.truncated!, records }
  })
}

// A frame's records joined with the membership of the selected node, validated once.
export function loadNodeMapFrame(manifest: NodeMapManifest, frame: NodeMapManifest['frames'][number], nodeId?: string): Promise<NodeMapDataset> {
  const key = { resource: frame.url, version: pinned(manifest, frame.sha256), part: manifest.memberBuckets ? String(nodeId) : '' }
  return frames.get(key, () => Promise.all([loadFrameRecords(manifest, frame), loadMembers(manifest, nodeId)]).then(([data, members]) => {
    const value = { ...data } as NodeMapDataset
    if (members) value.members = members
    if (value.revision !== manifest.revision || value.treeRevision !== manifest.treeRevision
      || value.coverage !== manifest.coverage || typeof value.truncated !== 'boolean'
      || !value.members || Array.isArray(value.members) || typeof value.members !== 'object' || !Array.isArray(value.records)) {
      throw new Error('Node map frame version mismatch')
    }
    for (const members of Object.values(value.members)) {
      if (!Array.isArray(members) || members.some(id => typeof id !== 'string')) throw new Error('Invalid node map members')
    }
    for (const record of value.records) {
      if (!record.id || !record.nodeId || !record.sourceId || record.kind !== 'fossil-occurrence'
        || (record.age !== null && (typeof record.age !== 'object' || !Number.isFinite(record.age?.olderMa) || !Number.isFinite(record.age?.youngerMa)))) {
        throw new Error('Invalid node map record')
      }
      if (record.reconstruction && (record.reconstruction.ageMa !== frame.ageMa
        || record.reconstruction.modelRevision !== manifest.modelRevision
        || record.reconstruction.referenceFrame !== manifest.referenceFrame
        || record.reconstruction.anchorPlateId !== manifest.anchorPlateId)) throw new Error('Node map reconstruction mismatch')
    }
    return value
  }))
}

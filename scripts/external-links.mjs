import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { gzipSync, gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { wikipediaReadingPath } from '../src/utils/wikipediaReadingPath.mjs'
import { compactSourceLink, expandSourceLink } from '../src/utils/sourceLink.ts'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const json = async path => JSON.parse(await readFile(path, 'utf8'))

export async function writeExternalLinks(output) {
  const dir = output + '/catalogue-wikipedia'
  await mkdir(dir, { recursive: true })
  const manifest = await json('public/catalogue-wikipedia/manifest.json')
  for (const [prefix, row] of Object.entries(manifest.shards)) {
    const bytes = await readFile('public/catalogue-wikipedia/' + row.path)
    const source = gunzipSync(bytes)
    if (digest(bytes) !== row.sha256 || digest(source) !== row.sourceSha256) throw Error(row.path)
    const shard = JSON.parse(source)
    for (const entry of Object.values(shard.entries)) {
      for (const record of [entry, ...(entry.options ?? [])]) {
        if (Array.isArray(record.ranks)) record.ranks = record.ranks.map(rank => {
          if (typeof rank !== 'string') return rank
          const compact = compactSourceLink(rank)
          if (expandSourceLink(compact) !== rank) throw Error('Non-reversible rank')
          return compact
        })
        for (const field of ['item', 'url']) {
          if (typeof record[field] !== 'string') continue
          const compact = compactSourceLink(record[field])
          if (expandSourceLink(compact) !== record[field]) throw Error('Non-reversible source link')
          record[field] = compact
        }
      }
    }
    const body = Buffer.from(JSON.stringify(shard))
    const packed = gzipSync(body, { level: 6 })
    row.sha256 = digest(packed)
    row.path = 'id-' + prefix + '-' + row.sha256.slice(0, 16) + '.json.gz'
    row.bytes = packed.length
    row.sourceBytes = body.length
    row.sourceSha256 = digest(body)
    await writeFile(dir + '/' + row.path, packed)
  }
  await writeFile(dir + '/manifest.json', JSON.stringify(manifest))
  const mapping = await json('public/wikipedia/mapping.json')
  for (const entry of Object.values(mapping.entries)) {
    if (entry.url) entry.url = compactSourceLink(entry.url)
  }
  await writeFile(dir + '/atlas.json', JSON.stringify(mapping))
  const reading = await json('public/wikipedia-reading/manifest.json')
  const out = output + '/wikipedia-reading'
  for (const [kind, entries] of Object.entries(reading.entries)) {
    for (const [id, locales] of Object.entries(entries)) {
      for (const lang of ['en','zh']) {
        if (locales?.[lang] !== true) continue
        const path = '/' + kind + '/' + wikipediaReadingPath(id) + '/' + lang
        const html = await readFile('public/wikipedia-reading' + path + '/index.html', 'utf8')
        // Some local translations cite an English revision. Follow the attribution.
        const match = html.match(/https:\/\/([a-z-]+)\.wikipedia\.org\/w\/index\.php\?oldid=(\d+)"/)
        if (!match) throw Error('Missing revision for ' + path)
        locales[lang] = { language: match[1], revision: match[2] }
        const url = match[0].slice(0,-1)
        await mkdir(out + path, {recursive:true})
        await writeFile(out + path + '/index.html', '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=' + url + '"><a href="' + url + '">Wikipedia</a>')
      }
    }
  }
  await writeFile(out + '/manifest.json', JSON.stringify(reading))
}

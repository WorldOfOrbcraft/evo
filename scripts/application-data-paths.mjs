import { storedDocumentPaths } from './document-projections.mjs'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'

// Every data/*.json document that src imports (statically, lazily or ?raw),
// plus the checksum-free manifest summary the hosted plugin substitutes for
// `data/manifest.json`. The hosted build, the Neon loader and the snapshot all
// use this one list.
export async function applicationDataPaths(root) {
  const data = join(root, 'data'), paths = new Set(['manifest-summary.json'])
  for (const source of await readdir(join(root, 'src'), { recursive: true })) {
    if (!/\.[jt]sx?$/.test(source)) continue
    const file = join(root, 'src', source)
    for (const [, path] of (await readFile(file, 'utf8')).matchAll(/['"](\.[^'"\n]+\.json)(?:\?raw)?['"]/g)) {
      const resolved = resolve(dirname(file), path)
      if (resolved.startsWith(data + sep)) paths.add(relative(data, resolved).split(sep).join('/'))
    }
  }
  return [...paths].sort()
}

/** Stored documents only: the ones Neon holds and the data origin publishes. */
export async function storedApplicationDataPaths(root) {
  return [...new Set((await applicationDataPaths(root)).flatMap(storedDocumentPaths))].sort()
}

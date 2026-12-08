import { validateEvoContent } from './content-packs.mjs'

const scope = process.argv[2] ?? 'all'
const failures = ['all', 'content-packs'].includes(scope) ? validateEvoContent() : []
if (['all', 'content-packs'].includes(scope)) {
  // Completeness report only (Orbcraft auditContentPack); it never fails the check.
  // Relations between the extinction and Earth-event packs, and PBDB participants,
  // point outside their own pack and are counted as dangling references.
  const { auditContentPack } = await import('@dajiaohuang/orbcraft/content')
  const { evoContentPacks } = await import('./content-packs.mjs')
  for (const pack of evoContentPacks) {
    const { issueCounts, coverage } = auditContentPack(pack)
    const gaps = coverage.filter(({ have, of }) => have < of).map(({ metric, have, of }) => `${metric} ${have}/${of}`)
    const issues = Object.entries(issueCounts).map(([code, count]) => `${code} ${count}`)
    console.log(`audit ${pack.id}: ${issues.join(', ') || 'no issues'}${gaps.length ? `; coverage ${gaps.join(', ')}` : ''}`)
  }
}
if (scope !== 'content-packs') {
  await import('./require-local-data.mjs')
  const { validatePlatform } = await import('./platform-validation-lib.mjs')
  failures.push(...validatePlatform(scope))
}
if (failures.length) {
  console.error(`${scope} validation failed with ${failures.length} issue(s):`)
  for (const failure of failures.slice(0, 150)) console.error(`- ${failure}`)
  if (failures.length > 150) console.error(`- …and ${failures.length - 150} more`)
  process.exitCode = 1
} else {
  console.log(`${scope} validation passed.`)
}

import { validateEvoContent } from './content-packs.mjs'

const scope = process.argv[2] ?? 'all'
const failures = ['all', 'content-packs'].includes(scope) ? validateEvoContent() : []
if (['all', 'content-packs'].includes(scope)) {
  // Completeness report (Orbcraft auditContentPack). Relations between the
  // extinction and Earth-event packs point at events of the other pack, and
  // participants at PBDB taxa (whose form validateEvoContent checks); both are
  // defined elsewhere on purpose and counted as external. A reference to an event
  // that none of the three packs defines stays a dangling reference and fails.
  const { auditContentPack, parseRef } = await import('@dajiaohuang/orbcraft/content')
  const { evoContentPacks } = await import('./content-packs.mjs')
  const defined = new Map(evoContentPacks.map(pack => [pack.id, new Set((pack.events ?? []).map(event => event.ref))]))
  for (const pack of evoContentPacks) {
    const elsewhere = new Set([...defined].filter(([id]) => id !== pack.id).flatMap(([, refs]) => [...refs]))
    const external = ref => elsewhere.has(ref) || parseRef(ref)?.type === 'pbdb'
    const { issueCounts, coverage, totals } = auditContentPack(pack, { external })
    const gaps = coverage.filter(({ have, of }) => have < of).map(({ metric, have, of }) => `${metric} ${have}/${of}`)
    const issues = Object.entries(issueCounts).map(([code, count]) => `${code} ${count}`)
    console.log(`audit ${pack.id}: ${issues.join(', ') || 'no issues'}; external references ${totals.externalRefs ?? 0}${gaps.length ? `; coverage ${gaps.join(', ')}` : ''}`)
    if (issueCounts['dangling-ref']) failures.push(`${pack.id}: ${issueCounts['dangling-ref']} reference(s) defined in no Evo pack`)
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

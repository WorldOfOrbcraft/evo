import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { rootDir } from './data-lib.mjs'

const MACHINE_SOURCE = 'https://raw.githubusercontent.com/i-c-stratigraphy/chart/main/chart.ttl'
const EXPECTED_VERSION = '2026-06'
const CHART_URL = 'https://stratigraphy.org/ICSchart/ChronostratChart2026-06.pdf'
const ranks = new Map([
  ['Eon', 'eon'], ['Era', 'era'], ['Period', 'period'],
  ['Sub-Period', 'subperiod'], ['Epoch', 'epoch'], ['Sub-Epoch', 'subepoch'], ['Age', 'age'],
])

const quaternaryRatification = 'https://quaternary.stratigraphy.org/major-divisions'
const neogeneRatification = 'https://doi.org/10.18814/epiiugs/2022/022008'
const subepochs = [
  ['Early Holocene', '早全新世', quaternaryRatification, ['greenlandian']],
  ['Middle Holocene', '中全新世', quaternaryRatification, ['northgrippian']],
  ['Late Holocene', '晚全新世', quaternaryRatification, ['meghalayan']],
  ['Early Pleistocene', '早更新世', quaternaryRatification, ['gelasian', 'calabrian']],
  ['Middle Pleistocene', '中更新世', quaternaryRatification, ['chibanian']],
  ['Late Pleistocene', '晚更新世', quaternaryRatification, ['upper-pleistocene']],
  ['Early Miocene', '早中新世', neogeneRatification, ['aquitanian', 'burdigalian']],
  ['Middle Miocene', '中中新世', neogeneRatification, ['langhian', 'serravallian']],
  ['Late Miocene', '晚中新世', neogeneRatification, ['tortonian', 'messinian']],
  ['Early Pliocene', '早上新世', neogeneRatification, ['zanclean']],
  ['Late Pliocene', '晚上新世', neogeneRatification, ['piacenzian']],
]

function argumentValue(name) {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : null
}

function conceptChunks(ttl) {
  return ttl
    .split(/(?=^gtsd:[A-Za-z0-9]+\r?$)/m)
    .flatMap((chunk) => {
      const match = chunk.match(/^gtsd:([A-Za-z0-9]+)\r?\n/)
      return match ? [{ id: match[1], body: chunk.slice(match[0].length) }] : []
    })
}

function lastLanguageLabel(body, language) {
  const section = body.match(/skos:prefLabel([\s\S]*?)(?=\r?\n\s*time:hasBeginning)/)?.[1] ?? ''
  const matches = [...section.matchAll(new RegExp('"([^"\\r\\n]+)"@' + language, 'g'))]
  return matches.at(-1)?.[1] ?? ''
}

function camelWords(value) {
  return value
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/(\d)([A-Za-z])/g, '$1 $2')
}

function slug(value) {
  return camelWords(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
}

function sectionBetween(body, start, next) {
  const startIndex = body.indexOf(start)
  if (startIndex < 0) return ''
  const remainder = body.slice(startIndex + start.length)
  const nextIndex = next ? remainder.indexOf(next) : -1
  return nextIndex >= 0 ? remainder.slice(0, nextIndex) : remainder
}

function numericValue(section) {
  const value = section.match(/gtsd:inMYA\s+([0-9.]+)/)?.[1]
  if (!value) throw new Error('ICS time boundary is missing gtsd:inMYA')
  return Number(value)
}

function uncertainty(section) {
  const value = section.match(/schema:marginOfError\s+([0-9.]+)/)?.[1]
  return value ? Number(value) : null
}

function derivedChineseName(id, parentId, rank, labelsById) {
  const directional = id.match(/^(Lower|Middle|Upper)(.+)$/)
  if (directional) {
    const prefix = { Lower: '下', Middle: '中', Upper: '上' }[directional[1]]
    const parent = labelsById.get(parentId)?.zh || camelWords(parentId)
    const stem = parent.replace(/(亚纪|纪|世|统|期)$/, '')
    return `${prefix}${stem}统`
  }
  return `未命名${rank === 'epoch' ? '世' : '期'}（${camelWords(id)}）`
}

function projectUnits(ttl, existingUnits) {
  const concepts = conceptChunks(ttl)
  const labelsById = new Map(concepts.map(({ id, body }) => [id, {
    en: lastLanguageLabel(body, 'en'),
    zh: lastLanguageLabel(body, 'zh'),
  }]))
  for (const unit of existingUnits) {
    const concept = concepts.find(({ id }) => slug(id) === unit.oid.split(':').at(-1))
    if (concept) labelsById.set(concept.id, { en: unit.nam, zh: unit.namZh })
  }
  labelsById.set('Mississippian', { en: 'Mississippian', zh: '密西西比亚纪' })
  labelsById.set('Pennsylvanian', { en: 'Pennsylvanian', zh: '宾夕法尼亚亚纪' })
  const conceptsById = new Map(concepts.map((concept) => [concept.id, concept]))
  const rankOf = (body) => [...(body.match(/gts:rank\s+([^;]+);/)?.[1] ?? '').matchAll(/rank:([\w-]+)/g)]
    .map((match) => ranks.get(match[1])).filter(Boolean)
  const legacyById = new Map(existingUnits.map((unit) => [unit.oid, unit]))

  const units = concepts.flatMap(({ id, body }) => {
    const conceptRanks = rankOf(body)
    if (!conceptRanks.length) return []
    const parentConceptId = body.match(/skos:broader\s+gtsd:([A-Za-z0-9]+)/)?.[1]
    const parentRank = parentConceptId ? rankOf(conceptsById.get(parentConceptId).body).at(-1) : null
    const beginning = sectionBetween(body, 'time:hasBeginning', 'time:hasEnd')
    const ending = sectionBetween(body, 'time:hasEnd', 'sh:order')
    const eag = numericValue(beginning)
    const lag = numericValue(ending)
    const labels = labelsById.get(id)
    const isDirectional = /^(Lower|Middle|Upper)/.test(id)
    return conceptRanks.map((rank) => {
      const oid = `${rank}:${slug(id)}`
      const legacy = legacyById.get(oid)
      const keepChartValues = legacy && ['eon', 'era', 'period'].includes(rank)
      const pid = id === 'Pridoli' && rank === 'age' ? 'epoch:pridoli' : parentRank ? `${parentRank}:${slug(parentConceptId)}` : null
      const definitionType = /gts:ratifiedGSSP\s+true/.test(body) ? 'GSSP'
        : /gts:ratifiedGSSA\s+true/.test(body) ? 'GSSA' : 'unratified'
      const mappedZh = rank === 'period' ? labels?.zh?.replace(/系$/, '纪') : labels?.zh
      return {
        oid,
        nam: labels?.en || camelWords(id),
        namZh: id === 'Pridoli' && rank === 'age' ? '普里道利阶' : legacy?.namZh ||
          (isDirectional ? derivedChineseName(id, parentConceptId, rank, labelsById) : mappedZh || derivedChineseName(id, parentConceptId, rank, labelsById)),
        itp: rank,
        lag: keepChartValues ? legacy.lag : lag,
        eag: keepChartValues ? legacy.eag : eag,
        col: legacy?.col ?? body.match(/schema:color\s+"(#[0-9A-Fa-f]{6})"/)?.[1] ?? '#71837b',
        pid,
        abr: legacy?.abr ?? body.match(/skos:notation\s+"([^"]+)"/)?.[1],
        sourceId: `gtsd:${id}`,
        sourceParentId: parentConceptId ? `gtsd:${parentConceptId}` : undefined,
        eagUncertaintyMa: uncertainty(beginning),
        lagUncertaintyMa: uncertainty(ending),
        eagApproximate: id === 'UpperPleistocene' || /skos:note\s+"uncertain"/.test(beginning),
        lagApproximate: /skos:note\s+"uncertain"/.test(ending),
        ratifiedGssp: definitionType === 'GSSP',
        definitionType,
      }
    })
  }).sort((left, right) => [...ranks.values()].indexOf(left.itp) - [...ranks.values()].indexOf(right.itp) || right.eag - left.eag)

  // The 2026/06 PDF places the base of Pridoli at 422.7 Ma. The current RDF
  // serializes Ludlow through 419.62 Ma, overlapping Pridoli, so keep the
  // official chart partition and retain an explicit note about the correction.
  const ludlow = units.find((unit) => unit.oid === 'epoch:ludlow')
  const pridoli = units.find((unit) => unit.oid === 'epoch:pridoli')
  if (ludlow && pridoli && ludlow.lag !== pridoli.eag) {
    ludlow.lag = pridoli.eag
    ludlow.lagUncertaintyMa = pridoli.eagUncertaintyMa
    ludlow.lagApproximate = pridoli.eagApproximate
    ludlow.sourceNote = 'End projected to the 422.7 Ma Pridoli base shown on the ICS 2026/06 chart; the RDF Ludlow end currently overlaps Pridoli.'
  }
  const miocene = units.find((unit) => unit.oid === 'epoch:miocene')
  const aquitanian = units.find((unit) => unit.oid === 'age:aquitanian')
  if (miocene && aquitanian && miocene.eag !== aquitanian.eag) {
    aquitanian.eag = miocene.eag
    aquitanian.eagUncertaintyMa = miocene.eagUncertaintyMa
    aquitanian.eagApproximate = miocene.eagApproximate
    aquitanian.sourceNote = 'Older boundary projected to the 23.04 Ma Miocene base shown on the ICS 2026/06 chart; the RDF Aquitanian value is rounded to 23.03 Ma.'
  }

  const ageById = new Map(units.filter((unit) => unit.itp === 'age').map((unit) => [unit.oid.slice(4), unit]))
  for (const [nam, namZh, ratificationUrl, ids] of subepochs) {
    const ages = ids.map((id) => ageById.get(id))
    const first = ages[0]
    const last = ages.at(-1)
    const oid = `subepoch:${slug(nam)}`
    units.push({
      ...first, oid, nam, namZh, itp: 'subepoch', lag: last.lag, abr: undefined,
      lagUncertaintyMa: last.lagUncertaintyMa, lagApproximate: last.lagApproximate,
      ratificationUrl,
    })
    for (const age of ages) age.pid = oid
  }

  const allById = new Map(units.map((unit) => [unit.oid, unit]))
  for (const unit of units) {
    if (!(unit.eag > unit.lag)) throw new Error(`${unit.oid} has an invalid ${unit.eag}–${unit.lag} Ma range`)
    if (!unit.pid) continue
    const parent = allById.get(unit.pid)
    if (!parent) throw new Error(`${unit.oid} maps to missing parent ${unit.pid}`)
    if (unit.eag > parent.eag + 0.001 || unit.lag < parent.lag - 0.001) {
      throw new Error(`${unit.oid} falls outside ${unit.pid}`)
    }
  }
  return units
}

const inputPath = argumentValue('--input')
const targetPath = resolve(rootDir, argumentValue('--target') ?? 'config/ics-time-scale.json')
const basePath = resolve(rootDir, argumentValue('--base') ?? targetPath)
const ttl = inputPath
  ? readFileSync(resolve(process.cwd(), inputPath), 'utf8')
  : await fetch(MACHINE_SOURCE).then((response) => {
    if (!response.ok) throw new Error(`ICS download failed: ${response.status} ${response.statusText}`)
    return response.text()
  })

if (!ttl.includes(`owl:versionInfo "${EXPECTED_VERSION}"`)) {
  throw new Error(`Expected ICS ${EXPECTED_VERSION} machine data`)
}

const timeScale = JSON.parse(readFileSync(basePath, 'utf8'))
if (timeScale.officialVersion !== '2026/06') throw new Error('Target timescale is not pinned to ICS 2026/06')
const units = projectUnits(ttl, timeScale.units)
const boundaries = new Map(timeScale.boundaries.filter((boundary) => !boundary.id.startsWith('ics:')).map((boundary) => [boundary.valueMa, boundary]))
for (const unit of units) {
  const existing = boundaries.get(unit.eag)
  const official = existing && !existing.id.startsWith('ics:') ? existing : null
  const boundary = {
    id: official?.id ?? `ics:${unit.oid}:base`,
    officialVersion: timeScale.officialVersion,
    valueMa: unit.eag,
    uncertaintyMa: official ? official.uncertaintyMa : unit.eagUncertaintyMa,
    approximate: official ? official.approximate : unit.eagApproximate,
    definitionType: official?.definitionType ?? unit.definitionType,
    sourceLocator: official?.sourceLocator ?? (unit.sourceNote ? `ICS 2026/06 chart: ${unit.nam} base` : `ICS 2026/06 chart.ttl: ${unit.sourceId} / time:hasBeginning`),
    sourceUrl: official || unit.sourceNote ? CHART_URL : MACHINE_SOURCE,
  }
  delete unit.definitionType
  if (!existing) boundaries.set(unit.eag, boundary)
  unit.baseBoundary = boundary
}
timeScale.source.machineReadableUrl = MACHINE_SOURCE
timeScale.source.license = 'https://creativecommons.org/licenses/by/4.0/'
timeScale.source.machineSha256 = createHash('sha256').update(ttl).digest('hex')
const precambrian = conceptChunks(ttl).find(({ id }) => id === 'Precambrian').body
timeScale.groups = [{
  id: 'precambrian', name: { en: 'Precambrian', zh: '前寒武纪' }, sourceId: 'gtsd:Precambrian',
  eag: numericValue(sectionBetween(precambrian, 'time:hasBeginning', 'time:hasEnd')),
  lag: numericValue(sectionBetween(precambrian, 'time:hasEnd', 'sh:order')),
  unitIds: units.filter((unit) => unit.itp === 'eon' && unit.sourceParentId === 'gtsd:Precambrian').map((unit) => unit.oid),
}]
timeScale.units = units
timeScale.boundaries = [...boundaries.values()].sort((a, b) => a.valueMa - b.valueMa)
writeFileSync(targetPath, `${JSON.stringify(timeScale, null, 2)}\n`)

console.log(`Synced ICS ${EXPECTED_VERSION}: ${units.length} units, ${boundaries.size} distinct base ages.`)

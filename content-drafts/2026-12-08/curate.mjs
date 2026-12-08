// Final review of the 2026-12-08 batch: applies the checkers' corrections and the
// editor's decisions to the Haiku drafts and writes the reviewed content to
// config/content/deep-time-events.json. Run from the repository root:
//   node content-drafts/2026-12-08/curate.mjs
// Drafts without a checker review are not merged. The log lists every drop.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const batch = 'content-drafts/2026-12-08'
const log = []
const clone = value => JSON.parse(JSON.stringify(value))
const EXISTING = new Set(['ediacaran-white-sea-kotlin', 'terminal-ediacaran-extinction', 'botomian-sinsk-extinction', 'spice-trilobite-turnover',
  'late-ordovician-mass-extinction', 'ireviken-extinction', 'mulde-extinction', 'lau-kozlowskii-extinction', 'kellwasser-extinction',
  'hangenberg-extinction', 'capitanian-extinction', 'end-permian-extinction', 'carnian-pluvial-turnover', 'end-triassic-extinction',
  'toarcian-oae-extinction', 'cenomanian-turonian-oae2', 'k-pg-extinction', 'petm-benthic-extinction', 'grande-coupure', 'quaternary-megafauna-extinction'])
const METRICS = new Map([['genus-loss', '%'], ['species-loss', '%'], ['family-loss', '%'], ['duration', 'kyr'], ['temperature-anomaly', '°C'],
  ['taxon-disappearance', '%'], ['pulse-count', 'count'], ['phase-gap', 'kyr'], ['recovery-time', 'kyr'], ['volume', 'km3'], ['diameter', 'km'],
  ['carbon-isotope-excursion', '‰'], ['sea-level-change', 'm'], ['diversity-increase', '%']])
const UNITS = new Set(readFileSync(join(batch, 'ics-units.txt'), 'utf8').split('\n').map(line => line.split(' ')[0]).filter(Boolean))

// Resolve "facts[1].cites[0]" style paths inside an entry.
function at(entry, path) {
  let value = entry
  for (const part of path.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean)) value = value?.[part]
  return value
}
const level = text => /95/.test(text) ? '95%' : /2\s?s|2σ|2sigma/i.test(text) ? '2sigma' : /1\s?s|1σ|1sigma/i.test(text) ? '1sigma' : null

/** Mechanical corrections: quote, locator and uncertainty level, with the checker's evidence. */
function applyReview(entry, review) {
  for (const item of review.items.filter(item => item.entryId === entry.id && item.verdict === 'corrected' && item.correction)) {
    const { field, to } = item.correction
    const target = at(entry, item.path)
    const quoted = field === 'quote' ? target : /.quote$/.test(field) ? at(entry, field.replace(/.quote$/, '')) : null
    if (quoted?.quote !== undefined) { quoted.quote = to; continue }
    if (/locator$/.test(field) && typeof to === 'string' && to.length < 120) {
      const cite = field.includes('.') && field !== 'locator' ? at(entry, field.replace(/\.locator$/, '')) : target
      if (cite?.locator !== undefined) { cite.locator = to; continue }
    }
    if (/uncertaintyLevel$/.test(field) && entry.time && level(String(to))) { entry.time.uncertaintyLevel = level(String(to)); continue }
    log.push(`${decisions[entry.id] ? 'editor ' : 'manual '} ${entry.id} ${item.path} ${field}`)
  }
}

// Editor decisions per entry, applied after the mechanical corrections.
const decisions = {
  // P7
  'chicxulub-impact': entry => {
    entry.facts.find(fact => fact.id === 'age').zh = '与希克苏鲁伯撞击相关的玻璃质微玻璃陨石的 Ar–Ar 测年给出 66.052 ± 0.031 Ma（2σ）。'
    for (const measure of entry.measures) if (measure.factId === 'synchrony') { measure.high = measure.value; delete measure.value } // "within 32 kyr" is an upper bound
  },
  'deccan-traps': entry => {
    // "approximately 66 Ma" is the rounded K–Pg age, not a Deccan eruption date.
    entry.time = { olderMa: 66, youngerMa: 66, basis: 'editorial-window', uncertaintyLevel: 'unstated' }
    drop(entry, 'measures', measure => measure.metric === 'volume', '75% is a share of the volume, not a volume in km3')
    drop(entry, 'measures', measure => measure.factId === 'co2-lead', 'the 300 kyr CO2 lead is not the eruption duration')
  },
  'emeishan-lip': entry => {
    Object.assign(entry.facts.find(fact => fact.id === 'dyke-age'), {
      en: 'Huang et al. note that their ages are consistent with weighted mean zircon U–Pb ages of 259.04 ± 0.25 Ma from the Emeishan dyke, syenite and granite in the Baima area, a result they cite from Shellnutt et al. (2012).',
      zh: 'Huang 等指出，其年龄与 Shellnutt 等（2012）报告的 Baima 地区峨眉山岩脉、正长岩和花岗岩锆石 U–Pb 加权平均年龄 259.04 ± 0.25 Ma 一致。' })
    Object.assign(entry.causes[0], { status: 'contributing', en: 'Emeishan volcanism is commonly linked to the end-Guadalupian extinction.', zh: '峨眉山火山活动通常被认为与瓜德鲁普世末灭绝有关。' })
  },
  'manicouagan-impact': entry => {
    Object.assign(entry.time, { olderMa: 215.56, youngerMa: 215.56, olderUncertaintyMa: 0.05, youngerUncertaintyMa: 0.05, uncertaintyLevel: 'unstated' })
    Object.assign(entry.time.cite, { locator: 'Table 1', quote: '(ID-TIMS, melt-grown zircon) 215.56 ± 0.05' })
    entry.facts.find(fact => fact.id === 'age-summary').removed = true
    log.push('drop    manicouagan-impact facts age-summary: restates the superseded ~214 Myr multiple-impact idea as the authors\' age')
    Object.assign(entry.facts.find(fact => fact.id === 'ejecta-age'), {
      en: 'The Schmieder and Kring table attributes Late Triassic (Norian) glauconite spherules in the United Kingdom to the Manicouagan impact and lists the same 215.56 ± 0.05 Ma as for the structure itself (U–Pb on melt-grown zircon).',
      zh: 'Schmieder 与 Kring 的表中将英国晚三叠世（诺利期）的海绿石球粒归于马尼夸甘撞击，所列年龄与撞击构造本身相同，为 215.56 ± 0.05 Ma（撞击熔岩中生长锆石的 U–Pb 年龄）。' })
    drop(entry, 'measures', measure => measure.factId === 'predates', 'the 14 Myr lead is not a duration of the event')
  },
  // P8
  'dinosaur-radiation': entry => {
    entry.time.basis = 'editorial-window' // 234–232 Ma dates the Carnian Pluvial Episode, not the diversification itself
    for (const measure of entry.measures) if (measure.factId === 'shift-3-4-myr') delete measure.value
  },
  'mid-eocene-climatic-optimum': entry => {
    Object.assign(entry.facts.find(fact => fact.id === 'site-172kyr'), {
      en: 'At IODP Site U1511 (Tasman abyssal plain, Southern Ocean), a sedimentation rate of 10 m/Myr gives 172 kyr for the MECO interval, against about 500 kyr in most records; the authors attribute the shorter value to a poorly constrained sedimentation rate.',
      zh: '在 IODP U1511 站（塔斯曼深海平原，南大洋），按 10 m/Myr 的沉积速率估算 MECO 层段约 172 千年，多数记录约为 500 千年；作者认为较短的数值源于沉积速率约束不佳。' })
    drop(entry, 'measures', measure => measure.factId === 'site-172kyr', 'the authors call the 172 kyr value an artefact of the sedimentation rate')
    Object.assign(entry.causes[0], { status: 'contributing',
      en: 'A minimum in both the 400 kyr and 2.4 Myr eccentricity cycles shortly before the MECO is read by the authors as a possible cause of its carbon-cycle instability.',
      zh: 'MECO 前不久 400 千年与 240 万年偏心率周期同时处于极小值，作者认为这可能是其碳循环不稳定的原因之一。' })
  },
  'mid-pleistocene-transition': entry => {
    entry.time.basis = 'editorial-window' // the conventional 1200–650 ka window, not an age-model output
    Object.assign(entry.facts.find(fact => fact.id === 'dominant-100kyr-after-700ka'), {
      en: 'The authors attribute the establishment of dominant 100,000-year glacial cycles after about 700 ka to insolation-driven increases in precipitation at ice-sheet margins together with hysteresis-induced stability, which amplified ice-sheet growth.',
      zh: '作者将约 700 ka 之后 10 万年冰期旋回占主导，归因于日照驱动的冰盖边缘降水增加，以及滞后效应带来的稳定性，二者共同放大了冰盖增长。' })
  },
  // P1
  'sturtian-glaciation': entry => {
    const set = (id, en, zh) => Object.assign(entry.facts.find(fact => fact.id === id), { en, zh })
    set('onset-review', 'A 2025 review gives a slightly different onset window for the early Cryogenian glaciation in NW Canada, 717.4 ± 0.2 to 716.9 ± 0.4 Ma.',
      '2025 年的一篇综述给出加拿大西北部成冰纪早期冰期略有不同的开始时限：717.4 ± 0.2 至 716.9 ± 0.4 Ma。')
    set('term-variants', 'Other termination constraints include a maximum-age constraint of 663.03 ± 0.11 Ma in South Australia, and indicate that the glaciation probably ended before 659 Ma in South China.',
      '其他终止约束包括南澳大利亚 663.03 ± 0.11 Ma 的最大年龄约束，并表明华南的冰期可能在 659 Ma 之前结束。')
    Object.assign(entry.causes[0], { en: 'Rooney et al. (2014) propose that enhanced global weatherability initiated the glaciation; their preglacial isotope signals are consistent with this.',
      zh: 'Rooney 等（2014）提出全球风化能力增强启动了冰期，其冰期前的同位素信号与此一致。' })
    Object.assign(entry.causes[1], { en: 'Rodinia rifting, low-latitude large igneous provinces and the Sturtian onset together have been cited as suggesting a tectonic forcing of the glaciation.',
      zh: '罗迪尼亚裂解、低纬度大火成岩省与斯图特冰期的开始被一并引用，用以说明冰期可能受构造驱动。' })
  },
  'shuram-excursion': entry => Object.assign(entry.facts.find(fact => fact.id === 'older-models'), {
    en: 'Two age models for the Shuram excursion, both presuming termination around 550 Ma, have been proposed.',
    zh: '此前提出过两种舒拉姆漂移的年龄模型，二者都假定漂移在约 550 Ma 结束。' }),
  'kalkarindji-lip': entry => {
    const set = (id, en, zh) => Object.assign(entry.facts.find(fact => fact.id === id), { en, zh })
    set('antrim', 'Antrim Plateau Volcanics give 40Ar/39Ar ages of 513 to 498 Ma in one cited statement; plagioclase 40Ar/39Ar ages from the same suite are given as 512.8 ± 1.6 to 508.7 ± 4.3 Ma.',
      '一处引述给出安特里姆高原火山岩的 40Ar/39Ar 年龄为 513–498 Ma；同一岩系的斜长石 40Ar/39Ar 年龄为 512.8 ± 1.6 至 508.7 ± 4.3 Ma。')
    set('lip-init', 'The overlap of geochronologic ages places LIP initiation at 514 to 513 Ma; the authors say this strongly supports their tectonic-trigger hypothesis, after noting that LIP-activity dates fall within the range possible for the Sinsk event.',
      '年代学数据的重叠把大火成岩省的开始置于 514–513 Ma；作者指出其活动年代落在辛斯克事件的可能范围内，并认为这有力支持其构造触发假说。')
    Object.assign(entry.causes[0], { en: 'One possible link is that volcanic release of volatiles warmed the oceans, reduced circulation and produced bottom-water anoxia, which may have contributed to extinction.',
      zh: '一种可能的联系是：火山释放的挥发分使海洋变暖、环流减弱并造成底层水缺氧，这可能促成了灭绝。' })
  },
  'roece-extinction': entry => {
    Object.assign(entry.causes[0], { en: 'ROECE is one of two carbon-cycle perturbations cited as support for climate change at this time.',
      zh: 'ROECE 是被引用来支持这一时期气候变化的两次碳循环扰动之一。', contradicts: [] })
    log.push('drop    roece-extinction causes[0].contradicts[0]: concerns the LIP–extinction link, not the carbon-cycle claim')
  },
  'botomian-sinsk-extinction': entry => Object.assign(entry.facts.find(fact => fact.id === 'sinsk-bracket'), {
    en: 'The Sinsk event and the associated deformation, together with the base of Stage 4, are placed between about 514 and 512 Ma. The base of Stage 4 is younger than 514.45 ± 0.36 Ma, and a tuff dated at 511.87 ± 0.14 Ma gives an upper limit.',
    zh: '辛斯克事件及相关变形与第 4 期底界被置于约 514–512 Ma 之间。第 4 期底界年轻于 514.45 ± 0.36 Ma，一层年龄为 511.87 ± 0.14 Ma 的凝灰岩给出其上限。' }),
  'spice-trilobite-turnover': entry => {
    Object.assign(entry.facts.find(fact => fact.id === 'spice-bayes'), {
      en: 'A Bayesian estimate cited by Wang et al. (2026) from Farrell et al. gives a SPICE duration of 2.6 Myr (+0.9/−0.8).',
      zh: 'Wang 等（2026）引用 Farrell 等的贝叶斯估计，给出 SPICE 时长为 2.6 百万年（+0.9/−0.8）。' })
    const bayes = entry.measures.find(measure => measure.factId === 'spice-bayes')
    bayes.scope = { en: 'SPICE, Bayesian age model, global (Farrell et al. as cited by Wang et al. 2026)', zh: 'SPICE，贝叶斯年龄模型，全球（Wang 等 2026 引用 Farrell 等）' }
  },
  'ediacaran-white-sea-kotlin': entry => { for (const measure of entry.measures) { measure.scope.en = measure.scope.en.replace('; marine; global', ''); measure.scope.zh = measure.scope.zh.replace('；海洋；全球', '') } },
  'terminal-ediacaran-extinction': entry => { for (const measure of entry.measures) { measure.scope.en = measure.scope.en.replace('; marine; global', ''); measure.scope.zh = measure.scope.zh.replace('；海洋；全球', '') } },
  // P2
  'gobe-radiation': entry => {
    delete entry.time.cite // the Volkhovian sentence dates the onset relative to the breakup, not the window
    drop(entry, 'measures', measure => measure.metric === 'duration', 'the ~30 Myr span is the GOBE concept, not a measured duration')
  },
  'ordovician-meteor-event': entry => {
    entry.time.uncertaintyLevel = '95%' // Lindskog et al. 2017, Methods
    entry.related = (entry.related ?? []).filter(related => related.factId !== 'unrelated')
    log.push('drop    relation ordovician-meteor-event -> gobe-radiation: the source argues the two are unrelated')
  },
  'gice-excursion': entry => { delete entry.time.cite },
  'hirnantian-glaciation': entry => {
    delete entry.time.cite // the Harper sentence dates the LOME, not the glaciation
    const fact = entry.facts.find(fact => fact.id === 'causal-link')
    fact.en = 'Harper (2024) describes the extinctions as coincident with and causally linked to this icehouse interval, which earlier work proposed to be very short.'
    fact.zh = 'Harper（2024）认为这些灭绝与这一冰室期同时发生并存在因果联系；此前研究提出这一冰室期非常短暂。'
  },
  'late-ordovician-mass-extinction': entry => {
    const fact = entry.facts.find(fact => fact.id === 'hirnantian-phase')
    fact.en = 'Harper (2024) gives the main Hirnantian extinction phase as only about 200 kyr; new data suggest a possible third phase in the early Katian that would stretch the extinction window to about 10 Myr.'
    drop(entry, 'measures', measure => measure.metric === 'pulse-count', 'the ledger already carries the two-pulse count')
    fact.zh = 'Harper（2024）指出赫南特期主灭绝阶段仅约 200 千年；新数据提示凯迪期早期可能存在第三幕，使灭绝时间窗延长至约 1000 万年。'
  },
  // P3
  'kacak-event': entry => {
    entry.time.youngerMa = entry.time.olderMa
    for (const measure of entry.measures) if (measure.metric === 'temperature-anomaly') { measure.low = measure.value; delete measure.value }
  },
  'kellwasser-extinction': entry => {
    const fact = entry.facts.find(fact => fact.id === 'kw-stanley-genus-loss')
    fact.en = 'Stanley’s best estimate for generic losses in the Frasnian crisis is 16–20% of marine genera.'
    fact.zh = 'Stanley 对弗拉斯期危机海洋属损失的最佳估计为 16%–20%。'
  },
  'devonian-forest-expansion': entry => {
    entry.facts[0].en = 'The Givetian Cairo and Gilboa forests in New York are among the earliest known Devonian forests.'
    entry.facts[0].zh = '纽约州吉维特期的开罗（Cairo）与吉尔博阿（Gilboa）森林是已知最早的泥盆纪森林之一。'
    entry.facts[1].zh = '晚泥盆世记录了两处石松类乔木森林：挪威斯瓦尔巴的弗拉斯期森林和中国的法门期新杭森林。'
  },
  'carboniferous-rainforest-collapse': entry => {
    entry.time.basis = 'stratigraphic'
    drop(entry, 'measures', measure => measure.metric === 'family-loss', 'family count change is not a loss percentage')
  },
  // P4
  'siberian-traps': entry => {
    entry.facts.find(fact => /two-thirds|before and during/i.test(fact.en))
    drop(entry, 'causes', () => true, 'LIP-to-extinction link is carried by the relation')
  },
  'camp-lip': entry => drop(entry, 'causes', () => true, 'LIP-to-extinction link is carried by the relation'),
  'wrangellia-lip': entry => drop(entry, 'causes', () => true, 'LIP-to-extinction link is carried by the relation'),
  'carnian-pluvial-turnover': entry => drop(entry, 'measures', measure => measure.metric === 'genus-loss', 'the ledger already carries the 33% figure (its scope is corrected in extinction-content.mjs)'),
  // P5
  'oae1a-selli': entry => {
    entry.time.youngerMa = 118.301
    delete entry.time.youngerUncertaintyMa
    entry.measures[0].scope = { en: 'OAE1a from the base of C3 to the top of C7 (carbon-isotope definition), Hokkaido tuff-dated sections, Bayesian age model',
      zh: 'OAE1a，C3 底至 C7 顶（碳同位素定义），北海道凝灰岩定年剖面，贝叶斯年龄模型' }
  },
  'cenomanian-turonian-oae2': entry => { delete entry.time },
  'karoo-ferrar-lip': entry => {
    entry.time.uncertaintyLevel = '95%'
    entry.measures[0].scope = { en: 'Karoo dolerite sills and dykes (Eastern Cape transect and central Karoo Basin borehole), emplacement span (U–Pb ID-TIMS)',
      zh: '卡鲁辉绿岩岩床与岩墙（东开普剖面与卡鲁盆地中部钻孔）侵位时间跨度（U–Pb ID-TIMS）' }
    const fact = entry.facts[5]
    fact.en = 'Late Pliensbachian disturbances, dated by De Lena et al. (2019) at about 186.74 to 185.94 Ma, precede the Karoo LIP by about 2 Myr, which De Lena et al. take to preclude a causal link. Muedi et al. note that their own maximum depositional age does not rule out a temporal link.'
    fact.zh = '据 De Lena 等（2019），晚普林斯巴期扰动约发生于 1.8674 亿至 1.8594 亿年前，比卡鲁大火成岩省早约 200 万年，该文据此排除因果联系。Muedi 等指出，他们测得的最大沉积年龄并不排除二者在时间上的关联。'
    fact.cites[0].locator = 'Introduction, para 1'
    drop(entry, 'causes', () => true, 'LIP-to-OAE link is carried by the relation')
  },
  // P6
  petm: entry => {
    entry.icsUnit = 'age:ypresian'
    const cause = entry.causes[1]
    cause.en = 'Methane released from Norwegian Sea vent complexes is proposed as the likely main carbon source of the PETM.'
    cause.zh = '挪威海热液喷口杂岩释放的甲烷被认为可能是 PETM 的主要碳源。'
  },
  'columbia-river-basalt': entry => drop(entry, 'causes', () => true, 'the MMCO link is carried by the relation'),
  'middle-miocene-climatic-optimum': entry => {
    entry.icsUnit = 'epoch:miocene'
    const cause = entry.causes[0]
    cause.en = 'Columbia River basalt eruptions are proposed to be connected to MMCO environmental perturbations, but this is not established.'
    cause.zh = '有研究认为哥伦比亚河玄武岩喷发与中中新世气候适宜期的环境扰动有关，但尚未确立。'
  },
  'quaternary-megafauna-extinction': entry => {
    drop(entry, 'measures', () => true, 'the ledger already carries the 81% figure; the 50 kyr window is editorial')
  },
  'mammal-radiation-paleogene': entry => {
    entry.time.basis = 'stratigraphic'
    entry.facts[3].en = 'Most intraordinal placental mammal diversification occurred during the earliest Palaeocene, after a likely Late Cretaceous origin of Placentalia.'
    entry.facts[3].zh = '胎盘类的大部分目内分化发生在古新世最早期，而胎盘类很可能起源于晚白垩世。'
  },
}

function drop(entry, field, predicate, reason) {
  const kept = []
  for (const item of entry[field] ?? []) {
    if (predicate(item)) log.push(`drop    ${entry.id} ${field} ${item.id ?? item.metric ?? ''}: ${reason}`)
    else kept.push(item)
  }
  entry[field] = kept
}

/** Structural checks every merged entry must pass. */
function check(entry) {
  const problems = []
  const facts = new Set((entry.facts ?? []).map(fact => fact.id))
  for (const fact of entry.facts ?? []) {
    if (!fact.en || !fact.zh || !fact.cites?.length) problems.push(`fact ${fact.id} lacks text or citation`)
    for (const cite of fact.cites ?? []) if (!cite.doi || !cite.locator || !cite.quote) problems.push(`fact ${fact.id} citation lacks DOI, locator or quote`)
  }
  entry.measures = (entry.measures ?? []).filter(measure => {
    const unit = METRICS.get(measure.metric)
    const values = [measure.low, measure.value, measure.high].filter(value => value !== undefined)
    const ok = unit === measure.unit && facts.has(measure.factId) && values.length && values.every(Number.isFinite)
      && values.every((value, index) => index === 0 || value >= values[index - 1]) && measure.scope?.en && measure.scope?.zh && measure.method
    if (!ok) log.push(`drop    ${entry.id} measure ${measure.metric} ${measure.value ?? ''}: unit, fact, range or scope invalid`)
    return ok
  })
  for (const cause of entry.causes ?? []) if (!cause.supports?.length && !cause.contradicts?.length) problems.push(`cause ${cause.id} has no citation`)
  if (!EXISTING.has(entry.id)) {
    if (!UNITS.has(entry.icsUnit)) problems.push(`unknown ICS unit ${entry.icsUnit}`)
    if (!entry.time?.cite && entry.time?.basis !== 'editorial-window') problems.push('time lacks a citation')
  }
  return problems
}

const entries = [], additions = [], relations = []
for (const file of readdirSync(join(batch, 'drafts')).sort()) {
  const name = file.replace(/\.json$/, '')
  const reviewFile = join(batch, 'reviews', `${name}.review.json`)
  if (!existsSync(reviewFile)) { log.push(`skip    ${name}: no checker review yet`); continue }
  const draft = JSON.parse(readFileSync(join(batch, 'drafts', file), 'utf8'))
  const review = JSON.parse(readFileSync(reviewFile, 'utf8'))
  const dropped = new Set(review.entryVerdicts.filter(verdict => verdict.verdict === 'drop').map(verdict => verdict.entryId))
  for (const original of draft.entries) {
    if (dropped.has(original.id)) { log.push(`drop    ${original.id}: checker verdict drop`); continue }
    const entry = clone(original)
    // Statements the checker could not find in the source are removed.
    for (const item of review.items.filter(item => item.entryId === entry.id && ['unverifiable', 'wrong'].includes(item.verdict))) {
      const match = item.path.match(/^(facts|causes)\[(\d+)\]/)
      if (match) { entry[match[1]][Number(match[2])].removed = true; log.push(`drop    ${entry.id} ${item.path}: checker ${item.verdict}`) }
    }
    applyReview(entry, review)
    decisions[entry.id]?.(entry)
    entry.facts = (entry.facts ?? []).filter(fact => !fact.removed)
    entry.causes = (entry.causes ?? []).filter(cause => !cause.removed)
    const problems = check(entry)
    if (problems.length) { log.push(`reject  ${entry.id}: ${problems.join('; ')}`); continue }
    for (const related of entry.related ?? []) relations.push({ from: entry.id, to: related.eventId, type: related.type, factId: related.factId })
    const clean = { id: entry.id, kind: entry.kind, title: entry.title, icsUnit: entry.icsUnit, regions: entry.regions, time: entry.time,
      facts: entry.facts, measures: entry.measures, causes: entry.causes, package: draft.package }
    ;(EXISTING.has(entry.id) ? additions : entries).push(clean)
  }
}
// A relation is kept once per pair, and only between events that exist.
const known = new Set([...EXISTING, ...entries.map(entry => entry.id)])
const seen = new Set()
const keptRelations = relations.filter(relation => {
  const key = [relation.from, relation.to].sort().join('|')
  if (!known.has(relation.to) || !known.has(relation.from)) { log.push(`drop    relation ${relation.from} -> ${relation.to}: unknown event`); return false }
  if (seen.has(key)) return false
  seen.add(key)
  return true
})
writeFileSync('config/content/deep-time-events.json', JSON.stringify({ batch: '2026-12-08', entries, additions, relations: keptRelations }, null, 1) + '\n')
writeFileSync(join(batch, 'curation-log.txt'), log.join('\n') + '\n')
console.log(`entries ${entries.length} · additions ${additions.length} · relations ${keptRelations.length}`)
console.log(log.join('\n'))

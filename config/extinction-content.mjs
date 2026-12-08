import scale from './ics-time-scale.json' with { type: 'json' }
import { fromMa, makeRef } from '@dajiaohuang/orbcraft/content'
import { icsSource, scaleId } from './chrono-scale.mjs'

const units = new Map(scale.units.map(unit => [unit.oid, unit]))
const localized = (en, zh) => ({ en, zh })

export const extinctionSources = [
  icsSource,
  ...[
    ['evans', 'Evans et al., Environmental drivers of the first major animal extinction', '10.1073/pnas.2207475119'],
    ['darroch', 'Darroch et al., Causes and consequences of end-Ediacaran extinction', '10.1017/ext.2023.12'],
    ['zhuravlev', 'Zhuravlev & Wood, Anoxia as the cause of the mid-Early Cambrian (Botomian) extinction event', '10.1130/0091-7613(1996)024<0311:AATCOT>2.3.CO;2'],
    ['wood', 'Wood et al., Increases in reef size, habitat and metacommunity complexity associated with Cambrian radiation oxygenation pulses', '10.1038/s41467-022-35283-5'],
    ['saltzman', 'Saltzman et al., A global carbon isotope excursion (SPICE) during the Late Cambrian', '10.1016/S0031-0182(00)00128-0'],
    ['spiceraq', 'Pulsipher et al., A meta-analysis of the Steptoean Positive Carbon Isotope Excursion', '10.1016/j.earscirev.2020.103442'],
    ['harper', 'Harper, Late Ordovician Mass Extinction: Earth, fire and ice', '10.1093/nsr/nwad319'],
    ['bond-ordovician', 'Bond & Grasby, Late Ordovician mass extinction caused by volcanism, warming, and anoxia', '10.1130/G47377.1'],
    ['stockey', 'Stockey et al., Persistent global marine euxinia in the early Silurian', '10.1038/s41467-020-15400-y'],
    ['bond-review', 'Bond & Grasby, On the causes of mass extinctions', '10.1016/j.palaeo.2016.11.005'],
    ['ireviken', 'Munnecke et al., The Ireviken Event in the lower Silurian of Gotland, Sweden', '10.1016/S0031-0182(03)00304-3'],
    ['ireviken-survival', 'The role of temporal abundance structure and habitat preferences in the survival of conodonts', '10.1371/journal.pone.0124146'],
    ['mulde', 'Jeppsson & Calner, The Silurian Mulde Event and a scenario for secundo–secundo events', '10.1017/S0263593300000377'],
    ['bowman', 'Bowman et al., Linking the progressive expansion of reducing conditions to a stepwise mass extinction', '10.1130/G46571.1'],
    ['kellwasser', 'Bond & Wignall, The role of sea-level change and marine anoxia in the Frasnian–Famennian mass extinction', '10.1016/j.palaeo.2008.02.015'],
    ['hohmann', 'Hohmann et al., Nonparametric estimation of age–depth models from sedimentological and stratigraphic information', '10.5194/gchron-7-427-2025'],
    ['hangenberg', 'Kaiser et al., The global Hangenberg Crisis (Devonian–Carboniferous transition)', '10.1144/SP423.9'],
    ['bond-capitanian', 'Bond et al., An abrupt extinction in the Middle Permian of the Boreal Realm', '10.1130/B31216.1'],
    ['stanley', 'Stanley, Estimates of the magnitudes of major marine mass extinctions', '10.1073/pnas.1613094113'],
    ['burgess-dates', 'Burgess et al., High-precision timeline for Earth’s most severe extinction', '10.1073/pnas.1317692111'],
    ['burgess-sills', 'Burgess et al., Initial pulse of Siberian Traps sills as the trigger of the end-Permian mass extinction', '10.1038/s41467-017-00083-9'],
    ['chen-benton', 'Chen & Benton, The timing and pattern of biotic recovery following the end-Permian mass extinction', '10.1038/ngeo1475'],
    ['dal-corso', 'Dal Corso et al., Extinction and dawn of the modern world in the Carnian', '10.1126/sciadv.aba0099'],
    ['blackburn', 'Blackburn et al., Zircon U-Pb geochronology links the end-Triassic extinction with CAMP', '10.1126/science.1234204'],
    ['toarcian', 'Remírez et al., Carbonate uranium isotopes record global expansion of marine anoxia during the T-OAE', '10.1073/pnas.2406032121'],
    ['kaiho', 'Kaiho & Hasegawa, End-Cenomanian benthic foraminiferal extinctions and oceanic dysoxic events', '10.1016/0031-0182(94)90346-8'],
    ['oae2-shelves', 'Biotic and Isotopic Vestiges of Oligotrophy on Continental Shelves During Oceanic Anoxic Event 2', '10.1029/2020GB006831'],
    ['schulte', 'Schulte et al., The Chicxulub asteroid impact and mass extinction at the Cretaceous–Paleogene boundary', '10.1126/science.1177265'],
    ['renne', 'Renne et al., Time scales of critical events around the Cretaceous–Paleogene boundary', '10.1126/science.1233948'],
    ['hull', 'Hull et al., On impact and volcanism across the Cretaceous–Paleogene boundary', '10.1126/science.aay5055'],
    ['lyson', 'Lyson et al., Exceptional continental record of biotic recovery after the Cretaceous–Paleogene mass extinction', '10.1126/science.aay2268'],
    ['thomas', 'Thomas, Cenozoic mass extinctions in the deep sea', '10.1130/2007.2424(01)'],
    ['weppe', 'Weppe et al., Drivers of the artiodactyl turnover in insular western Europe at the Eocene–Oligocene Transition', '10.1073/pnas.2309945120'],
    ['svenning', 'Svenning et al., The late-Quaternary megafauna extinctions', '10.1017/ext.2024.4'],
  ].map(([id, title, doi]) => ({ id, title, doi, url: 'https://doi.org/' + encodeURI(doi) })),
]

const cite = (sourceId, locator, relation = 'supports') => {
  const table = locator.match(/^Table (.+)$/)
  const figure = locator.match(/^Fig\. ([\dA-Z]+)$/)
  return { sourceId, relation, ...(table ? { table: table[1] } : figure ? { figure: figure[1] } : { pages: locator.replace(/^pp?\. /, '') }) }
}
const ics = (unitId) => cite(scaleId, units.get(unitId).baseBoundary.sourceLocator, 'contextualizes')
const ma = (older, younger, basis, olderUncertainty, youngerUncertainty, uncertaintyLevel = 'unstated') => fromMa(older, younger, basis, {
  ...(olderUncertainty === undefined ? {} : { olderUncertainty: fromMa(olderUncertainty).older, uncertaintyLevel }),
  ...(youngerUncertainty === undefined ? {} : { youngerUncertainty: fromMa(youngerUncertainty).older, uncertaintyLevel }),
})
const window = (unitId) => {
  const { eag, lag } = units.get(unitId)
  return ma(eag, lag, 'editorial-window')
}
const atBase = (unitId) => {
  const { eag, baseBoundary } = units.get(unitId)
  return ma(eag, eag, 'stratigraphic', baseBoundary.uncertaintyMa ?? undefined, baseBoundary.uncertaintyMa ?? undefined)
}
const phase = (id, en, zh, time) => ({ id, label: localized(en, zh), time })
const fact = (id, en, zh, ...links) => ({ id, statement: localized(en, zh), links, nature: 'scientific', confidence: 'medium' })
const cause = (id, en, zh, status, ...claims) => ({ id, label: localized(en, zh), status, claims })
// These are PBDB taxon IDs checked against the same record endpoint the atlas links to.
const participantNames = {
  146770: localized('Archaeocyaths', '古杯动物'),
  19100: localized('Trilobites', '三叶虫'),
  33534: localized('Graptolites', '笔石'),
  26322: localized('Brachiopods', '腕足动物'),
  33816: localized('Conodonts', '牙形石'),
  14505: localized('Ammonoids', '菊石类'),
  71228: localized('Foraminifera', '有孔虫'),
  84931: localized('Ammonites', '菊石目'),
  36651: localized('Mammals', '哺乳动物'),
  87634: localized('Artiodactyls', '偶蹄类'),
  43263: localized('Elephants', '象类'),
  43187: localized('Rhinoceroses', '犀牛'),
  77338: localized('Common hippopotamus', '普通河马'),
}
const participant = (id, role = 'affected') => ({ ref: makeRef('evo', 'pbdb', String(id)), label: participantNames[id], role })
const measure = (metric, en, zh, unit, localClaimId, values, method) =>
  ({ metric, scope: localized(en, zh), ...values, unit, method, claimId: localClaimId })
const marineGenera = value => measure('genus-loss', 'Marine genera (Sepkoski 1996 compilation)', '海洋属（Sepkoski 1996 汇编）', '%', 'sepkoski', { value }, 'Sepkoski (1996), as tabulated by Bond & Grasby (2017), Table 2, column a')
const sepkoski = event => fact('sepkoski', `The Sepkoski compilation records marine genus loss for ${event}. The table gives no interval estimate.`, `Sepkoski 海洋属汇编收录了${event === 'the whole Late Ordovician crisis' ? '奥陶纪末整场危机的' : '该事件的'}损失估计，表中未给出不确定度区间。`, cite('bond-review', 'Table 2, column a'))

export const extinctionEvents = []
export const extinctionClaims = []
export const extinctionContextUnits = {}

function event(id, en, zh, unitId, time, facts, { bound = false, ...details } = {}) {
  const ref = makeRef('evo', 'event', id)
  const key = local => `claim:event:${id}:${local}`
  extinctionContextUnits[id] = unitId
  const hypotheses = (details.causes ?? []).map(hypothesis => ({
    ...fact('cause-' + hypothesis.id, hypothesis.label.en, hypothesis.label.zh, ...hypothesis.claims),
    confidence: hypothesis.status === 'contested' ? 'contested' : 'medium',
  }))
  const allFacts = [...facts, ...hypotheses]
  if (time.basis === 'editorial-window') allFacts.push({
    ...fact('placement', 'The time window locates the event in the atlas. It does not estimate the duration of extinctions.',
      '时间窗口用于在图集中定位事件，灭绝时长由单独的研究量度给出。',
      ...facts[0].links.map(link => ({ ...link, relation: 'contextualizes' }))),
    nature: 'editorial',
  })
  extinctionClaims.push(...allFacts.map(item => ({ ...item, id: key(item.id), subject: ref })))
  const bind = values => values?.map(value => ({ ...value, claimId: key(value.claimId) }))
  extinctionEvents.push({
    id, ref, title: localized(en, zh), summary: facts[0].statement, kind: 'extinction', time,
    ...details,
    ...(bound ? { boundary: { scale: scaleId, unitId } } : {}),
    ...(details.measures ? { measures: bind(details.measures) } : {}),
    ...(details.recovery ? { recovery: bind(details.recovery) } : {}),
    claims: allFacts.map(item => key(item.id)),
  })
}

event('ediacaran-white-sea-kotlin', 'White Sea–Nama turnover and the Kotlin crisis', '白海—纳马生物更替与科特林危机', 'period:ediacaran', ma(550, 550, 'stratigraphic'), [
  fact('turnover', 'White Sea assemblages lose many soft-bodied forms near the Nama transition, approximately 550 Ma. The Kotlinian crisis may correlate with this turnover.', '白海组合在约 5.50 亿年前向纳马组合过渡时失去多种软体生物。科特林危机可能与这次更替对应。', cite('darroch', 'Summary of end-Ediacaran extinction events, p. 3')),
  fact('absence', 'About four-fifths of White Sea taxa in the compilation are absent from Nama strata. The estimate measures observed disappearance across assemblages.', '汇编中约八成白海组合类群未见于纳马地层。这是跨化石组合观察到的消失比例。', cite('evans', 'Abstract; Results; Fig. 2')),
], {
  measures: [measure('taxon-disappearance', 'White Sea taxa absent from Nama (Evans et al. compilation)', '纳马组合中缺失的白海组合类群（Evans 等汇编）', '%', 'absence', { value: 80 }, 'Approximate observed absence from successor assemblage')],
  causes: [cause('deoxygenation', 'Environmental change and reduced oxygen availability', '环境变化与氧供应下降', 'contributing', cite('evans', 'Significance and Discussion'))],
})

event('terminal-ediacaran-extinction', 'Terminal Ediacaran turnover', '埃迪卡拉纪最末期生物更替', 'age:fortunian', atBase('age:fortunian'), [
  fact('turnover', 'Turnover near the Ediacaran–Cambrian transition removed characteristic Nama soft-bodied forms. Preservation and correlation limit the precision and interpretation of the decline.', '埃迪卡拉纪—寒武纪过渡期，纳马组合中具有代表性的软体生物消失。化石保存条件和地层对比限制了对下降幅度及时间的判断。', cite('darroch', 'Fig. 1 and Summary of end-Ediacaran extinction events'), ics('age:fortunian')),
], { bound: true,
  causes: [cause('biotic-replacement', 'Biotic replacement and changing preservation', '生物替代与保存条件变化', 'contested', cite('darroch', 'Potential causes of extinction pulses'))],
})

event('botomian-sinsk-extinction', 'Botomian–Sinsk reef crisis', '博托姆期辛斯克礁体危机', 'age:cambrian-stage-4', window('age:cambrian-stage-4'), [
  fact('reef-loss', 'On the Siberian Platform, archaeocyath reefs disappeared near the beginning of Cambrian Stage 4 and briefly returned near its end.', '西伯利亚台地的古杯动物礁在寒武纪第 4 期初附近消失，并于该期末附近短暂重现。', cite('wood', 'Marine environments and reef distribution; Fig. 3'), ics('age:cambrian-stage-4')),
], {
  regions: ['Siberian Platform'],
  participants: [participant(146770)],
  causes: [cause('anoxia', 'Expansion of oxygen-poor waters', '低氧水体扩张', 'leading', cite('zhuravlev', 'pp. 311–314'), cite('wood', 'Fig. 3'))],
})

event('spice-trilobite-turnover', 'SPICE-associated trilobite turnover', 'SPICE 正碳同位素漂移伴随的三叶虫更替', 'age:paibian', atBase('age:paibian'), [
  fact('turnover', 'Correlated trilobite turnover occurs around the onset of SPICE. Correlation among regional sections constrains timing, and the carbon excursion records a broader perturbation.', '可跨区对比的三叶虫更替位于 SPICE 开始附近。区域剖面对比约束相对时间，碳同位素漂移则记录了更广泛的扰动。', cite('saltzman', 'Abstract and stratigraphic correlations'), ics('age:paibian')),
], { bound: true,
  participants: [participant(19100)],
  causes: [cause('carbon-cycle', 'Environmental stress accompanying carbon-cycle disturbance', '碳循环扰动伴随的环境压力', 'contested', cite('saltzman', 'Discussion', 'contextualizes'), cite('spiceraq', 'Introduction: causal versus temporal linkage', 'contextualizes'))],
})

event('late-ordovician-mass-extinction', 'Late Ordovician mass extinction (LOME)', '奥陶纪末大灭绝（LOME）', 'age:rhuddanian', window('age:hirnantian'), [
  fact('pulses', 'The conventional two-pulse interpretation places the first near the Katian–Hirnantian boundary and the second in the late Hirnantian. Graptolites and brachiopods show substantial turnover.', '常用的两幕划分把第一幕置于凯迪期—赫南特期界线附近，第二幕置于赫南特期晚期。笔石与腕足动物发生显著更替。', cite('harper', 'Fig. 2 and discussion of extinction pulses'), cite('stockey', 'Fig. 3'), ics('age:hirnantian'), ics('age:rhuddanian')),
  sepkoski('the whole Late Ordovician crisis'),
], { bound: true,
  participants: [participant(33534), participant(26322)],
  phases: [
    phase('lome-1', 'First pulse near the Katian–Hirnantian boundary', '第一幕 · 凯迪期—赫南特期界线附近', atBase('age:hirnantian')),
    phase('lome-2', 'Second pulse, placed at the younger edge of the Hirnantian', '第二幕 · 以赫南特期的年轻端定位', ma(units.get('age:hirnantian').lag, units.get('age:hirnantian').lag, 'editorial-window')),
  ],
  measures: [marineGenera(49), measure('pulse-count', 'Conventional LOME interpretation', 'LOME 常用的脉冲划分', 'count', 'pulses', { value: 2 }, 'Correlated fossil turnover horizons')],
  causes: [
    cause('first-pulse-cooling', 'First pulse: cooling and loss of shelf habitat', '第一幕：降温和陆棚栖息地缩减', 'contested', cite('harper', 'Discussion of the first pulse'), cite('bond-ordovician', 'pp. 777–780, Dob’s Linn geochemical record', 'contradicts')),
    cause('second-pulse-euxinia', 'Second pulse: expansion of sulfidic anoxia', '第二幕：含硫缺氧水体扩张', 'leading', cite('stockey', 'Fig. 3 and Discussion')),
  ],
})

event('ireviken-extinction', 'Ireviken event', '伊雷维肯事件', 'age:sheinwoodian', atBase('age:sheinwoodian'), [
  fact('gotland', 'The Gotland succession records stepwise losses of conodonts and trilobites around the Llandovery–Wenlock transition.', '哥特兰岛地层记录了兰多维列世—温洛克世过渡期牙形石和三叶虫的阶梯式损失。', cite('ireviken', 'Introduction'), ics('age:sheinwoodian')),
  fact('survival', 'In the analysed conodont records, taxa associated with shoreline carbonate environments had a higher probability of surviving.', '在研究所分析的牙形石记录中，常见于近岸碳酸盐环境的物种更可能幸存。', cite('ireviken-survival', 'Results and Fig. 2')),
], { bound: true,
  regions: ['Gotland'],
  participants: [participant(33816), participant(19100)],
  measures: [
    measure('species-loss', 'Conodont species (Gotland event synthesis)', '牙形石物种（哥特兰事件综述）', '%', 'gotland', { value: 80 }, 'Published taxon-range compilation'),
    measure('species-loss', 'Trilobite species (Gotland event synthesis)', '三叶虫物种（哥特兰事件综述）', '%', 'gotland', { value: 50 }, 'Published taxon-range compilation'),
  ],
})

event('mulde-extinction', 'Mulde event', '穆尔德事件', 'age:homerian', window('age:homerian'), [
  fact('turnover', 'Late Homerian graptolite and conodont ranges document a stepped pelagic turnover.', '霍默期晚期的笔石和牙形石延限记录了阶梯式的浮游生物更替。', cite('mulde', 'Abstract and graphic correlation'), ics('age:homerian')),
], {
  participants: [participant(33534), participant(33816)],
  causes: [cause('productivity', 'Productivity decline and planktonic food limitation', '生产力下降与浮游生物食物短缺', 'contested', cite('mulde', 'Secundo–secundo event scenario', 'contextualizes'))],
})

event('lau-kozlowskii-extinction', 'Lau–Kozłowskii crisis', '劳—科兹沃夫斯基危机', 'age:ludfordian', window('age:ludfordian'), [
  fact('turnover', 'Baltic sections record a sequence of losses among brachiopods, fish, conodonts and graptolites. The onset of biotic changes predates the Lau carbon-isotope excursion.', '波罗的海地层记录了腕足动物、鱼类、牙形石和笔石的先后损失。生物变化开始早于劳碳同位素漂移。', cite('bowman', 'Fig. 4'), ics('age:ludfordian')),
], {
  regions: ['Baltic Basin'],
  participants: [participant(26322), participant(33816), participant(33534)],
  causes: [cause('redox', 'Early oxygen depletion followed by sulfidic conditions', '早期氧亏损，随后出现硫化环境', 'leading', cite('bowman', 'Fig. 4 and Discussion'))],
})

event('kellwasser-extinction', 'Late Devonian mass extinction (Kellwasser)', '晚泥盆世大灭绝（凯尔瓦瑟事件）', 'age:famennian', ma(units.get('age:frasnian').eag, 371.834, 'editorial-window'), [
  fact('pulses', 'The Lower and Upper Kellwasser horizons are stratigraphically distinct. Deep-water conodonts suffered losses during the later horizon.', '下、上凯尔瓦瑟层位在地层上彼此分离。较晚层位记录了深水牙形石的显著损失。', cite('kellwasser', 'Abstract and extinction discussion'), ics('age:frasnian')),
  fact('duration', 'The Steinbruch Schmidt age–depth model estimates the duration of the Upper Kellwasser black shale and the interval between the two shale beds. The bounds are interquartile ranges.', 'Steinbruch Schmidt 剖面的年龄—深度模型估算了上凯尔瓦瑟黑色页岩的沉积时长及两层页岩之间的间隔。上下界为四分位区间。', cite('hohmann', 'Section 3.1 and Fig. 3')),
  sepkoski('the Frasnian–Famennian crisis'),
], { bound: true,
  participants: [participant(33816)],
  phases: [
    phase('lower-kellwasser', 'Lower Kellwasser, placement within the Frasnian', '下凯尔瓦瑟 · 弗拉斯期内的定位窗口', window('age:frasnian')),
    phase('upper-kellwasser', 'Upper Kellwasser, local F–F boundary age', '上凯尔瓦瑟 · 当地弗拉斯—法门界线年龄', ma(371.834, 371.834, 'modelled', 0.101, 0.101, '2sigma')),
  ],
  measures: [
    marineGenera(35),
    measure('duration', 'Upper Kellwasser black shale, Steinbruch Schmidt', 'Steinbruch Schmidt 剖面的上凯尔瓦瑟黑色页岩', 'kyr', 'duration', { value: 90, low: 84, high: 97 }, 'Nonparametric age–depth model; mean and interquartile range'),
    measure('phase-gap', 'Top of Lower to base of Upper Kellwasser, Steinbruch Schmidt', 'Steinbruch Schmidt 剖面下凯尔瓦瑟顶部到上凯尔瓦瑟底部', 'kyr', 'duration', { value: 513, low: 489, high: 542 }, 'Nonparametric age–depth model; median and interquartile range'),
    measure('pulse-count', 'Lower and Upper Kellwasser horizons', '下、上凯尔瓦瑟层位', 'count', 'pulses', { value: 2 }, 'Correlated fossil turnover horizons'),
  ],
  causes: [cause('anoxia', 'Sea-level change and marine oxygen depletion', '海平面变化与海洋氧亏损', 'leading', cite('kellwasser', 'Facies analysis and discussion'))],
})

event('hangenberg-extinction', 'Hangenberg crisis', '汉根堡危机', 'age:tournaisian', atBase('age:tournaisian'), [
  fact('turnover', 'The Hangenberg crisis is a distinct latest Famennian to earliest Carboniferous succession of biotic and environmental changes, affecting marine and vertebrate faunas.', '汉根堡危机是法门期末至石炭纪最早期的一系列独立的生物和环境变化，影响海洋动物及脊椎动物群。', cite('hangenberg', 'Abstract and review of extinction patterns'), ics('age:tournaisian')),
  sepkoski('the end-Devonian crisis'),
], { bound: true, measures: [marineGenera(28)],
  causes: [cause('anoxia-regression', 'Anoxia and later regression during a multiphase crisis', '多阶段危机中的缺氧与随后海退', 'contributing', cite('hangenberg', 'Crisis phases and extinction mechanisms'))],
})

event('capitanian-extinction', 'Capitanian extinction', '卡皮坦期灭绝', 'age:capitanian', window('age:capitanian'), [
  fact('extent', 'Spitsbergen records abrupt marine losses, including brachiopods. The extent and synchrony of losses across regions remain debated.', '斯匹次卑尔根记录了包括腕足动物在内的海洋动物骤减。各区域损失的范围及同步性仍有争议。', cite('bond-capitanian', 'Abstract and Discussion'), ics('age:capitanian')),
  sepkoski('the Capitanian crisis'),
], { measures: [marineGenera(47)],
  participants: [participant(26322)],
  causes: [cause('oxygen-ph', 'Anoxia and acidification in the Boreal record', '北方古海域地层记录的缺氧与酸化', 'contributing', cite('bond-capitanian', 'Geochemical evidence and Discussion'))],
})

event('end-permian-extinction', 'End-Permian mass extinction', '二叠纪末大灭绝', 'age:induan', ma(251.941, 251.880, 'radiometric', 0.037, 0.031), [
  fact('timing', 'Meishan ash-bed ages bracket a short marine loss interval. The chronology is specific to that section.', '梅山火山灰层测年限定了当地短暂的海洋生物损失时段。该时序适用于这条剖面。', cite('burgess-dates', 'Abstract and Fig. 1')),
  fact('species', 'A rarefaction estimate accounts for background extinction and clustering among marine genera.', '稀释法估计对背景灭绝和海洋属之间的聚集损失作了校正。', cite('stanley', 'Abstract; Terminal Permian mass extinction')),
  fact('recovery', 'Recovery times differ by indicator. Ammonoids diversified early, while marine ecosystem recovery took substantially longer.', '恢复用时随指标变化。菊石类较早再次多样化，海洋生态系统恢复则持续更久。', cite('chen-benton', 'pp. 379–381 and Figs. 1, 3')),
  sepkoski('the end-Permian crisis'),
], { bound: true, regions: ['Global', 'Meishan'],
  participants: [participant(14505, 'radiated')],
  measures: [
    marineGenera(58),
    measure('species-loss', 'Marine species (Stanley 2016 model)', '海洋物种（Stanley 2016 模型）', '%', 'species', { value: 81 }, 'Background-extinction correction and clustered rarefaction'),
    measure('duration', 'Main marine extinction interval at Meishan', '梅山剖面的主要海洋灭绝时段', 'kyr', 'timing', { value: 60, low: 12, high: 108 }, 'U–Pb ash-bed brackets; published 60 ± 48 ka'),
  ],
  recovery: [measure('recovery-time', 'Marine ecosystem recovery in the Chen–Benton synthesis', 'Chen 与 Benton 综合研究中的海洋生态系统恢复', 'kyr', 'recovery', { low: 8000, high: 9000 }, 'Review synthesis of trophic complexity and diversity')],
  causes: [cause('siberian-traps', 'Siberian Traps sill emplacement and volatile release', '西伯利亚大火成岩省岩床侵入与挥发物释放', 'leading', cite('burgess-sills', 'Fig. 1 and Discussion'))],
})

event('carnian-pluvial-turnover', 'Carnian Pluvial Episode turnover', '卡尼期洪积事件生物更替', 'age:carnian', ma(234, 232, 'stratigraphic'), [
  fact('turnover', 'The review correlates an approximate Carnian climatic window with losses among marine genera and subsequent originations, including ammonoids. The best-correlated environmental changes and biological turnovers differ by group.', '综述把卡尼期的一个近似气候窗口与海洋属损失及其后的新生类群联系起来，其中包括菊石类。环境变化与生物更替的对比精度随类群而异。', cite('dal-corso', 'Introduction and Figs. 1, 3–4')),
], {
  participants: [participant(14505, 'radiated')],
  measures: [measure('genus-loss', 'Marine genera (Dal Corso et al. Carnian compilation)', '海洋属（Dal Corso 等卡尼期汇编）', '%', 'turnover', { value: 33 }, 'Fossil-data meta-analysis; abstract and Fig. 4')],
  causes: [cause('wrangellia', 'Wrangellia volcanism and carbon-cycle disruption', '兰格利亚火山活动与碳循环扰动', 'contributing', cite('dal-corso', 'Fig. 1 and causes of the CPE', 'contextualizes'))],
})

event('end-triassic-extinction', 'End-Triassic mass extinction', '三叠纪末大灭绝', 'age:hettangian', ma(201.564, 201.564, 'astrochronologic', 0.222, 0.222), [
  fact('timing', 'The Newark–Fundy age model places an extinction horizon associated with turnover of pollen, spores and vertebrates. The age uncertainty includes isotope decay constants.', '纽瓦克—芬迪年龄模型定位了与花粉、孢子和脊椎动物更替有关的灭绝层位。年龄不确定度包含同位素衰变常数。', cite('blackburn', 'Fig. 3B and supplementary Table S2')),
  sepkoski('the end-Triassic crisis'),
], { bound: true, measures: [marineGenera(40)],
  causes: [cause('camp', 'Central Atlantic Magmatic Province eruptions', '中大西洋大火成岩省喷发', 'leading', cite('blackburn', 'Fig. 3B and pp. 943–944'))],
})

event('toarcian-oae-extinction', 'Toarcian oceanic anoxic event and marine losses', '托阿尔期大洋缺氧事件与海洋生物损失', 'age:toarcian', ma(183, 183, 'stratigraphic'), [
  fact('timing', 'The Toarcian OAE is dated approximately to 183 Ma. It tracks a carbon-cycle and oxygenation perturbation linked to marine faunal losses.', '托阿尔期大洋缺氧事件约发生于 1.83 亿年前，记录了与海洋动物损失有关的碳循环和氧化状态扰动。', cite('toarcian', 'Abstract and Introduction')),
], {
  causes: [cause('anoxia', 'Expanded marine anoxia during carbon-cycle disruption', '碳循环扰动期间海洋缺氧扩张', 'leading', cite('toarcian', 'Results: carbonate uranium isotopes'))],
})

event('cenomanian-turonian-oae2', 'OAE2 and Cenomanian–Turonian marine turnover', 'OAE2 与赛诺曼期—土伦期海洋生物更替', 'age:turonian', atBase('age:turonian'), [
  fact('benthic-loss', 'The northwestern Pacific record at Hokkaido shows latest Cenomanian benthic foraminiferal losses. The published timespan is local.', '北海道的西北太平洋地层记录了赛诺曼期末底栖有孔虫的损失。文献给出的时长适用于当地剖面。', cite('kaiho', 'Abstract and Hokkaido section'), ics('age:turonian')),
], { bound: true,
  participants: [participant(71228)],
  measures: [measure('duration', 'Latest Cenomanian upper bathyal turnover, central Hokkaido', '北海道中部上部半深海赛诺曼期末更替', 'kyr', 'benthic-loss', { value: 200 }, 'Approximate section-level biostratigraphic duration')],
  causes: [cause('low-oxygen', 'Low oxygen as a driver of benthic losses', '低氧驱动底栖生物损失', 'contributing', cite('kaiho', 'Abstract and Discussion'), cite('oae2-shelves', 'Abstract and discussion of oligotrophy', 'contextualizes'))],
})

event('k-pg-extinction', 'Cretaceous–Paleogene mass extinction', '白垩纪—古近纪大灭绝（K–Pg）', 'age:danian', ma(66.043, 66.043, 'radiometric', 0.043, 0.043), [
  fact('timing', 'Radiometric chronology constrains the boundary age. Impact and extinction are synchronous within the study’s dating resolution.', '放射性测年约束了界线年龄。在该研究的测年分辨率内，撞击与灭绝同步。', cite('renne', 'Abstract and p. 685')),
  fact('biotic', 'Boundary turnover includes the loss of non-avian dinosaurs and ammonites. The Corral Bluffs record documents surviving mammals and early terrestrial recovery.', '界线更替包括非鸟恐龙和菊石消失。科勒尔布拉夫斯剖面记录了幸存哺乳动物以及陆地生态系统的早期恢复。', cite('schulte', 'pp. 1214–1218'), cite('lyson', 'Abstract and Fig. 3')),
  sepkoski('the end-Cretaceous crisis'),
], { bound: true, measures: [marineGenera(39)],
  participants: [participant(84931), participant(36651, 'survivor')],
  recovery: [measure('recovery-time', 'Local mammal taxonomic richness doubled, Corral Bluffs', '科勒尔布拉夫斯当地哺乳动物分类丰富度翻倍', 'kyr', 'biotic', { high: 100 }, 'Faunal series against a dated, regional stratigraphic record')],
  causes: [
    cause('impact', 'Chicxulub impact and ejecta at the boundary', '希克苏鲁伯撞击与界线喷出物', 'leading', cite('schulte', 'pp. 1214–1218'), cite('renne', 'Abstract')),
    cause('deccan-primary', 'Deccan volcanism as the primary trigger', '德干火山活动为主要触发因素', 'contested', cite('hull', 'Abstract and Figs. 1–3', 'contradicts')),
  ],
})

event('petm-benthic-extinction', 'PETM deep-sea benthic foraminiferal extinction', '古新世—始新世极热事件深海底栖有孔虫灭绝', 'age:ypresian', atBase('age:ypresian'), [
  fact('benthic-foraminifera', 'Deep-sea benthic foraminifera suffered substantial species losses at the PETM onset. The estimate applies to deep-sea assemblages.', 'PETM 开始时深海底栖有孔虫经历了显著的物种损失。该估计针对深海化石组合。', cite('thomas', 'p. 1 and PETM discussion'), ics('age:ypresian')),
], { bound: true,
  participants: [participant(71228)],
  measures: [measure('species-loss', 'Deep-sea benthic foraminifera (Thomas synthesis)', '深海底栖有孔虫（Thomas 综合研究）', '%', 'benthic-foraminifera', { low: 30, high: 50 }, 'Published range across deep-sea assemblages')],
  causes: [cause('multiple-stressors', 'Warming, oxygen and food-supply changes at the sea floor', '海底升温、含氧量与食物供应变化', 'contested', cite('thomas', 'PETM discussion', 'contextualizes'))],
})

event('grande-coupure', 'Grande Coupure in western Europe', '西欧哺乳动物大更替（Grande Coupure）', 'age:rupelian', ma(34.1, 33.55, 'stratigraphic'), [
  fact('turnover', 'Western European endemic mammals declined as crown clades arrived from Asia around the Eocene–Oligocene transition. The modelled analysis focuses on artiodactyls.', '始新世—渐新世过渡期，西欧特有哺乳动物减少，亚洲的冠群类群迁入。模型分析聚焦于偶蹄类。', cite('weppe', 'Abstract and Figs. 1–3')),
], { bound: true, regions: ['Western Europe'],
  participants: [participant(87634)],
  causes: [cause('environment', 'Environmental disruption accompanying the transition', '过渡期的环境扰动', 'leading', cite('weppe', 'Abstract and Discussion'))],
})

event('quaternary-megafauna-extinction', 'Late Quaternary megafaunal extinctions', '晚第四纪巨型动物灭绝', 'age:greenlandian', { older: 50000, younger: 0, basis: 'editorial-window', display: 'ka' }, [
  fact('pattern', 'Losses cluster in different periods by region, with most in the late Pleistocene and early to middle Holocene. The display window follows the review’s approximate lookback.', '各地区损失集中于不同年代，多数发生于晚更新世至全新世早中期。显示窗口沿用综述的近似回溯范围。', cite('svenning', 'Abstract and Fig. 1')),
  fact('megaherbivores', 'The compilation counts 11 of 57 large herbivore species surviving through 1000 CE. Survivors include elephants, rhinoceroses and the common hippopotamus.', '汇编统计的 57 种巨型植食哺乳动物中，有 11 种延续至公元 1000 年。幸存者包括象类、犀牛和普通河马。', cite('svenning', 'Extinction patterns, Table 1')),
], {
  participants: [participant(43263, 'survivor'), participant(43187, 'survivor'), participant(77338, 'survivor')],
  measures: [measure('species-loss', 'Terrestrial mammalian herbivores ≥1,000 kg through 1000 CE', '截至公元 1000 年、体重至少 1,000 公斤的陆地植食哺乳动物', '%', 'megaherbivores', { value: 81 }, 'Taxon inventory summarized in Svenning et al., Table 1')],
  causes: [cause('human-expansion', 'Human expansion and pressure on large animals', '人类扩张与大型动物承受的压力', 'leading', cite('svenning', 'Causes of the late-Quaternary megafauna extinctions'))],
})

// ---------------------------------------------------------------------------
// Reviewed 2026-12 additions (config/content/deep-time-events.json): new facts,
// measures, hypotheses and published datings for ledger events, new extinction
// events, Earth-system events (radiations, climate, volcanism, impacts, anoxia)
// and the relations between events.
import { deepTimeAdditions, deepTimeEntries, deepTimeRelations, entryContent, linkFor, registerSources, reviewedSources, sourceById, timeOf } from './deep-time-content.mjs'

registerSources(extinctionSources)

const placementClaim = (id, subject, links) => ({ id: `claim:event:${id}:placement`, subject, nature: 'editorial', confidence: 'medium', links,
  statement: localized('The time window locates the event in the atlas. It does not estimate the duration of the event.',
    '时间窗口用于在图集中定位事件，事件时长由单独的研究量度给出。') })
const formatMa = value => String(Number(value.toFixed(3)))

/** A published dating from a reviewed entry, kept beside the ledger's placement. */
function datingFor(entry, subject) {
  const { time } = entry
  if (!time?.cite || time.basis === 'editorial-window') return null
  const span = time.youngerMa !== undefined && time.youngerMa !== time.olderMa ? `${formatMa(time.olderMa)}–${formatMa(time.youngerMa)}` : formatMa(time.olderMa)
  const author = time.cite.authors ?? 'The cited study'
  const claim = { id: `claim:event:${entry.id}:dating-${slugOf(time.cite)}`, subject, nature: 'scientific', confidence: 'medium', links: [linkFor(time.cite)],
    statement: localized(`${author} (${time.cite.year}) date this interval to ${span} Ma.`, `${author}（${time.cite.year}）将这一时段定年为 ${span} Ma。`) }
  return { claim, dating: { id: `dating-${slugOf(time.cite)}`, label: localized(`${author} ${time.cite.year}`, `${author} ${time.cite.year}`), time: timeOf(time), claims: [claim.id] } }
}
const slugOf = cite => `${(cite.authors ?? 'source').split(/[ ,&]/)[0]}-${cite.year}`.toLowerCase().replace(/[^a-z0-9-]+/g, '')

// The Carnian 33% figure is Sepkoski's data as read by Dal Corso et al. (text and
// Fig. 4); the 2026-12 check corrected the scope and method that named it otherwise.
for (const measure of extinctionEvents.find(event => event.id === 'carnian-pluvial-turnover').measures) {
  if (measure.metric === 'genus-loss') {
    measure.scope = localized('Marine genera (Sepkoski data, Julian–Tuvalian interval, as cited by Dal Corso et al.)', '海洋属（Sepkoski 数据，朱利安—图瓦尔界线时段，Dal Corso 等引用）')
    measure.method = 'Sepkoski compilation as cited by Dal Corso et al. (2020), text and Fig. 4'
  }
}

for (const addition of deepTimeAdditions) {
  const event = extinctionEvents.find(item => item.id === addition.id)
  if (!event) throw new Error(`Reviewed addition for unknown ledger event ${addition.id}`)
  const { claims, measures, recovery, causes } = entryContent(addition, event.ref)
  const dating = datingFor(addition, event.ref)
  if (dating) claims.push(dating.claim)
  // A reviewed fact that restates an existing claim replaces its citation with
  // the re-read quote and locator instead of adding a second claim.
  const fresh = claims.filter(claim => {
    const existing = extinctionClaims.find(item => item.id === claim.id)
    if (existing) existing.links = claim.links
    return !existing
  })
  extinctionClaims.push(...fresh)
  event.claims.push(...fresh.map(claim => claim.id))
  if (measures.length) event.measures = [...(event.measures ?? []), ...measures]
  if (recovery.length) event.recovery = [...(event.recovery ?? []), ...recovery]
  if (causes.length) event.causes = [...(event.causes ?? []), ...causes]
  if (dating) event.datings = [...(event.datings ?? []), dating.dating]
}

/** Earth-system events (every reviewed kind other than extinction). */
export const earthEvents = []
export const earthClaims = []
export const earthContextUnits = {}

for (const entry of deepTimeEntries) {
  const ref = makeRef('evo', 'event', entry.id)
  const { claims, measures, recovery, causes } = entryContent(entry, ref)
  const time = timeOf(entry.time)
  if (entry.time.basis === 'editorial-window') claims.push(placementClaim(entry.id, ref, claims[0].links.map(link => ({ ...link, relation: 'contextualizes' }))))
  else {
    const dating = datingFor(entry, ref)
    if (dating) claims.push(dating.claim)
  }
  const event = { id: entry.id, ref, kind: entry.kind, title: entry.title, summary: claims[0].statement, time,
    ...(entry.regions?.length ? { regions: entry.regions } : {}),
    ...(measures.length ? { measures } : {}), ...(recovery.length ? { recovery } : {}), ...(causes.length ? { causes } : {}),
    claims: claims.map(claim => claim.id) }
  if (entry.kind === 'extinction') {
    extinctionContextUnits[entry.id] = entry.icsUnit
    extinctionEvents.push(event)
    extinctionClaims.push(...claims)
  } else {
    earthContextUnits[entry.id] = entry.icsUnit
    earthEvents.push(event)
    earthClaims.push(...claims)
  }
}
extinctionEvents.sort((a, b) => b.time.older - a.time.older)
earthEvents.sort((a, b) => b.time.older - a.time.older)

const ledgerIds = new Set(extinctionEvents.map(event => event.id))
/** Relations live in the pack that holds their evidence claim (the `from` event's). */
export const extinctionRelations = []
export const earthRelations = []
for (const relation of deepTimeRelations) {
  const item = { id: `relation:${relation.from}:${relation.type}:${relation.to}`, type: relation.type,
    from: makeRef('evo', 'event', relation.from), to: makeRef('evo', 'event', relation.to),
    claims: [[relation.factId, 'cause-' + relation.factId].map(local => `claim:event:${relation.from}:${local}`)
      .find(id => extinctionClaims.some(claim => claim.id === id) || earthClaims.some(claim => claim.id === id)) ?? `claim:event:${relation.from}:${relation.factId}`] }
  ;(ledgerIds.has(relation.from) ? extinctionRelations : earthRelations).push(item)
}

const reviewed = reviewedSources()
const known = new Set(extinctionSources.map(source => source.id))
const used = sourceIds => new Set([...sourceIds].flatMap(claim => claim.links.map(link => link.sourceId)))
const ledgerSourceIds = used(extinctionClaims)
extinctionSources.push(...reviewed.filter(source => ledgerSourceIds.has(source.id) && !known.has(source.id)))
const earthSourceIds = used(earthClaims)
export const earthSources = [...earthSourceIds].map(id => extinctionSources.find(source => source.id === id) ?? sourceById(id)).filter(Boolean)
  .map(({ existing, ...source }) => source)

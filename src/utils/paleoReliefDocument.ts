// The words of an exported PaleoDEM relief map: title, credit, basis and file name. Pure text, English and Chinese
// together because the SVG leaves the page and travels without the reader's language setting. Everything stated here
// comes from the verified manifest entry or from the export itself; nothing is rounded into a claim the data do not make.
import type { RuntimePaleotopographyCollection, RuntimePaleotopographyFrame } from '../data-client/types'
import type { ReliefBounds, ReliefScope } from './paleoReliefWindow.ts'

/** The joiner of the English and Chinese halves of one line. */
const BOTH = ' ‖ '

export interface PaleoReliefFacts {
  source: Pick<RuntimePaleotopographyCollection['source'], 'authors' | 'publishedYear' | 'recordVersion' | 'doi' | 'recordUrl' | 'license' | 'licenseUrl'>
  frame: Pick<RuntimePaleotopographyFrame, 'archiveNominalAgeMa' | 'internalDescriptionAgeMa' | 'internalDescription' | 'grid'>
  /** The map's age when the export was made; only used to say how far the nominal frame is from it. */
  requestedAgeMa: number
}

export interface PaleoReliefSelection {
  scope: ReliefScope
  /** The window the cells cover (whole-cell edges). */
  bounds: ReliefBounds
  width: number
  height: number
  /** Source grid cell size, degrees [east–west, north–south]. */
  sourceCellDeg: readonly [number, number]
  /** Exported cell size and source cells per exported cell, east–west and north–south; default the source cell, 1 × 1. */
  outputCellDeg?: readonly [number, number]
  stride?: readonly [number, number]
  /** Older callers: one stride for both axes. */
  step?: number
  /** Extremes of every source cell in the window, and of the cells drawn when the cell budget left some out. */
  elevation: { minimum: number; maximum: number }
  drawn?: { minimum: number; maximum: number }
  /** Image pen settings and any size-limit steps `reliefSvg` took, once known. */
  pen: { tolerancePx: number; precision: number }
  degraded?: readonly string[]
  /** Rows of the window where the grid's 180°W and 180°E node columns differ (the source file is not periodic there). */
  seam?: { differing: number; rows: number }
}

export interface PaleoReliefDocument {
  title: string
  credit: string
  basis: string[]
  filename: string
}

const trimmed = (value: number, digits: number) => String(+value.toFixed(digits))
/** A cell size: exact to a millionth of a degree, so a fractional reduction is not rounded into a round claim. */
const degreesText = (value: number) => trimmed(value, 6)

export function ageText(ageMa: number): string {
  return trimmed(ageMa, 2)
}

/** 170°W, 0°, 12.3°E (longitudes wrapped to ±180; 180 itself reads 180°). */
export function degreeText(value: number, axis: 'lon' | 'lat'): string {
  let shown = value
  if (axis === 'lon') {
    shown = ((((value + 180) % 360) + 360) % 360) - 180
    if (Math.abs(value - 180) < 1e-9 || (Math.abs(shown + 180) < 1e-9 && value > 0)) shown = 180
  }
  const magnitude = trimmed(Math.abs(shown), 2)
  if (Math.abs(shown) < 1e-9) return '0°'
  if (axis === 'lon') return `${magnitude}°${shown < 0 ? 'W' : 'E'}`
  return `${magnitude}°${shown < 0 ? 'S' : 'N'}`
}

export function samplingStrideText(stride: readonly [number, number]): string {
  return `${trimmed(stride[0], 4)} × ${trimmed(stride[1], 4)}`
}

export function rangeText(bounds: ReliefBounds): string {
  const [west, south, east, north] = bounds
  const lon = east - west >= 360 - 1e-9 ? '180°W–180°E' : `${degreeText(west, 'lon')}–${degreeText(east, 'lon')}`
  return `${lon}, ${degreeText(south, 'lat')}–${degreeText(north, 'lat')}`
}

function fileNameOf(url: string): string {
  const path = url.split(/[?#]/, 1)[0]
  return path.slice(path.lastIndexOf('/') + 1)
}

const DERIVATIONS: Record<string, { en: string; zh: string }> = {
  'exact-decimation-every-third-source-row-and-column': {
    en: 'every third row and column of the 0.1° source grid, integer metres unchanged',
    zh: '0.1° 源网格每隔两行两列取一，整数米值不变',
  },
  'lossless-full-source-grid': {
    en: 'the lossless 0.1° source grid, integer metres unchanged',
    zh: '无损的 0.1° 源网格，整数米值不变',
  },
}

const SCOPES: Record<ReliefScope, { en: string; zh: string }> = {
  frame: { en: 'the whole frame', zh: '整帧全球' },
  visible: { en: 'bounding box of the map window shown at export, snapped outward to cell edges', zh: '导出时地图窗口的经纬外包框，向外对齐到格元边' },
  custom: { en: 'range typed by the reader, snapped outward to cell edges', zh: '读者输入的范围，向外对齐到格元边' },
}

/** Credit, basis and title. English and Chinese halves of a line are joined by ‖; `reliefSvg` writes them as given. */
export function paleoReliefDocument(facts: PaleoReliefFacts, selection: PaleoReliefSelection): PaleoReliefDocument {
  const { source, frame, requestedAgeMa } = facts
  const nominal = frame.archiveNominalAgeMa
  const delta = Math.abs(nominal - requestedAgeMa)
  const authors = source.authors.join(' & ')
  const licenseName = source.license.replace(/^(CC)-(BY)-/, '$1 $2 ')
  const [dx, dy] = selection.sourceCellDeg
  const stride = selection.stride ?? [selection.step ?? 1, selection.step ?? 1]
  const [ox, oy] = selection.outputCellDeg ?? [dx * stride[0], dy * stride[1]]
  const sampled = stride[0] > 1 || stride[1] > 1
  const cell = degreesText(ox) === degreesText(oy) ? `${degreesText(ox)}°` : `${degreesText(ox)}° × ${degreesText(oy)}°`
  const derivation = DERIVATIONS[frame.grid.derivation] ?? { en: frame.grid.derivation, zh: frame.grid.derivation }
  const internal = frame.internalDescriptionAgeMa

  const credit = [
    `Elevation: ${authors} (${source.publishedYear}), PALEOMAP PaleoDEM ${source.recordVersion}, doi:${source.doi}, ${licenseName} ${source.licenseUrl}. `
    + 'Changes: cropped to the window, cell values averaged from grid nodes, contoured and simplified. Drawn by Evo with Orbcraft reliefSvg.',
    `高程：${authors}（${source.publishedYear}），PALEOMAP PaleoDEM ${source.recordVersion}，doi:${source.doi}，${licenseName}。`
    + '改动：裁切窗口、由网格节点取格元均值、绘制等值线并简化。由 Evo 使用 Orbcraft reliefSvg 绘制。',
  ].join(BOTH)

  const ageEn = delta < 1e-9
    ? `Model: PALEOMAP PaleoDEM, nominal ${ageText(nominal)} Ma archive frame; the map age ${ageText(requestedAgeMa)} Ma is that frame.`
    : `Model: PALEOMAP PaleoDEM, nominal ${ageText(nominal)} Ma archive frame, the nearest to the map age ${ageText(requestedAgeMa)} Ma (Δ ${ageText(delta)} Myr); no temporal interpolation, so this is not a reconstruction of ${ageText(requestedAgeMa)} Ma itself.`
  const ageZh = delta < 1e-9
    ? `模型：PALEOMAP PaleoDEM，名义 ${ageText(nominal)} Ma 档案帧；地图年龄 ${ageText(requestedAgeMa)} Ma 即该帧。`
    : `模型：PALEOMAP PaleoDEM，名义 ${ageText(nominal)} Ma 档案帧，最接近地图年龄 ${ageText(requestedAgeMa)} Ma（相差 ${ageText(delta)} Myr）；无时间插值，并非 ${ageText(requestedAgeMa)} Ma 本身的重建。`
  const internalEn = internal === null ? '' : ` The file says "${frame.internalDescription}".`
  const internalZh = internal === null ? '' : ` 文件自述“${frame.internalDescription}”。`

  // A reduced window: each exported cell takes the one source cell holding its centre, nothing averaged.
  const strideText = samplingStrideText(stride)
  const sourceCell = degreesText(dx) === degreesText(dy) ? `${degreesText(dx)}°` : `${degreesText(dx)}° × ${degreesText(dy)}°`
  const stepEn = sampled ? ` (cell budget: each takes the ${sourceCell} source cell at its centre, ${strideText} source cells per cell, none averaged)` : ''
  const stepZh = sampled ? `（格元上限：每格取其中心所在的 ${sourceCell} 源格元，每格 ${strideText} 个源格元，不做平均）` : ''
  const { minimum, maximum } = selection.elevation
  const drawn = sampled && selection.drawn && (selection.drawn.minimum !== minimum || selection.drawn.maximum !== maximum) ? selection.drawn : null
  const drawnEn = drawn ? `; drawn cells ${trimmed(drawn.minimum, 2)} to ${trimmed(drawn.maximum, 2)} m` : ''
  const drawnZh = drawn ? `；绘出格元 ${trimmed(drawn.minimum, 2)} 至 ${trimmed(drawn.maximum, 2)} 米` : ''
  const basis = [
    ageEn + internalEn + BOTH + ageZh + internalZh,
    `File: ${fileNameOf(frame.grid.url)}, sha256 ${frame.grid.sha256.slice(0, 16)}…, ${frame.grid.width}×${frame.grid.height} nodes at ${trimmed(frame.grid.resolutionDegrees, 3)}°: ${derivation.en}.`
    + BOTH + `文件：${fileNameOf(frame.grid.url)}，sha256 ${frame.grid.sha256.slice(0, 16)}…，${frame.grid.width}×${frame.grid.height} 个节点，${trimmed(frame.grid.resolutionDegrees, 3)}°：${derivation.zh}。`,
    `Range: ${rangeText(selection.bounds)}, ${SCOPES[selection.scope].en}; ${selection.width}×${selection.height} cells of ${cell}${stepEn}; cell elevations in the window ${trimmed(minimum, 2)} to ${trimmed(maximum, 2)} m${drawnEn}.`
    + BOTH + `范围：${rangeText(selection.bounds)}，${SCOPES[selection.scope].zh}；${selection.width}×${selection.height} 个 ${cell} 格元${stepZh}；窗口内格元高程 ${trimmed(minimum, 2)} 至 ${trimmed(maximum, 2)} 米${drawnZh}。`,
    `Method: cell = mean of its four corner nodes; sea and land meet at the model's 0 m; equirectangular; outlines simplified to ${selection.pen.tolerancePx} px, coordinates ${selection.pen.precision} decimals. Modelled, not measured. No coastline, fossil or observation from CAO2024, PBDB or today is drawn.`
    + BOTH + `方法：格元取四角节点均值；以模型 0 米分海陆；等距圆柱；轮廓简化至 ${selection.pen.tolerancePx} 像素，坐标 ${selection.pen.precision} 位小数。模型值而非实测；未绘制 CAO2024、PBDB 或现代的海岸线、化石与观测。`,
  ]
  if (selection.seam && selection.seam.differing > 0) {
    const { differing, rows } = selection.seam
    basis.push(`Antimeridian: source columns 180°W and 180°E differ in ${differing} of ${rows} rows; used as given, so a strip at 180° may not be terrain.`
      + BOTH + `日界线：源网格 180°W 与 180°E 两列有 ${differing}/${rows} 行不同，按原值使用，180° 处条带未必是地形。`)
  }
  if (selection.degraded?.length) {
    basis.push(`Size limit: ${selection.degraded.join('; ')}.` + BOTH + `体积限制：${selection.degraded.join('；')}。`)
  }

  return {
    title: `PALEOMAP PaleoDEM · nominal ${ageText(nominal)} Ma · 名义 ${ageText(nominal)} Ma · ${rangeText(selection.bounds)}`,
    credit, basis, filename: paleoReliefFilename(nominal, selection.scope, selection.bounds),
  }
}

/** evo-paleodem-0100ma-frame.svg, evo-paleodem-0100ma-visible-lon-170_-160-lat10_30.svg */
export function paleoReliefFilename(nominalAgeMa: number, scope: ReliefScope, bounds: ReliefBounds): string {
  const age = String(Math.round(nominalAgeMa)).padStart(4, '0')
  if (scope === 'frame') return `evo-paleodem-${age}ma-frame.svg`
  const [west, south, east, north] = bounds, plain = (value: number) => trimmed(value, 2)
  return `evo-paleodem-${age}ma-${scope}-lon${plain(west)}_${plain(east)}-lat${plain(south)}_${plain(north)}.svg`
}

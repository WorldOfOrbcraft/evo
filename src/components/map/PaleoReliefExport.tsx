import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { WorkerRpc } from '@dajiaohuang/orbcraft/render/worker'
import { runtimeDataUrl } from '../../data-client/staticDataClient'
import type { RuntimePaleotopographyCollection, RuntimePaleotopographyFrame } from '../../data-client/types'
import { useI18n } from '../../i18n'
import type { MapViewState } from '../../types'
import { createMapProjection, visiblePointProjector, type MapProjectionId, type MapViewport } from '../../utils/mapProjection'
import { ageText, rangeText, samplingStrideText } from '../../utils/paleoReliefDocument'
import {
  globalBounds, normalizeRange, snapWindow, visibleGeographicWindow,
  type GeographicWindow, type ReliefBounds, type ReliefRangeError, type ReliefScope,
} from '../../utils/paleoReliefWindow'
import type { PaleoReliefProgress, PaleoReliefReply, PaleoReliefRequest } from '../../workers/paleoRelief.worker'

interface Props {
  collection: RuntimePaleotopographyCollection
  frame: RuntimePaleotopographyFrame
  /** The map's age: the export says how far the nominal frame is from it and never claims to be that age. */
  requestedAgeMa: number
  projectionId: MapProjectionId
  camera: MapViewState
  viewport: MapViewport
  interacting: boolean
}

type Lang = 'en' | 'zh'
const COPY = {
  summary: { en: 'Export editable SVG relief', zh: '导出可编辑 SVG 地形图' },
  intro: {
    en: 'Draws only the PALEOMAP PaleoDEM elevations of the frame shown: height and depth bands, contours and the 0 m coastline of the model, on a flat equirectangular map with layers for Inkscape, Figma or Illustrator. It does not draw coastlines, plate boundaries, fossils or observations from other models, and the model age is the nominal age of the file, not a chosen year.',
    zh: '只绘制当前所示帧的 PALEOMAP PaleoDEM 高程：高程与水深色带、等值线和模型 0 米海岸线，输出为带图层的等距圆柱平面图，可用 Inkscape、Figma 或 Illustrator 编辑。不绘制其他模型的海岸线、板块边界、化石或观测；模型年龄是文件的名义年龄，而非选定年份。',
  },
  scope: { en: 'Range', zh: '范围' },
  frame: { en: 'Whole frame', zh: '整帧（全球）' },
  visible: { en: 'Map window', zh: '当前地图窗口' },
  custom: { en: 'Typed range', zh: '输入范围' },
  west: { en: 'West °', zh: '西经界 °' },
  south: { en: 'South °', zh: '南纬界 °' },
  east: { en: 'East °', zh: '东经界 °' },
  north: { en: 'North °', zh: '北纬界 °' },
  customHint: { en: 'East-positive longitude, north-positive latitude. An east value west of the west value crosses the antimeridian (170 to -170).', zh: '东经为正、北纬为正。东界小于西界表示跨越日界线（170 到 -170）。' },
  visibleHint: { en: 'The bounding box of what the map shows, widened by about 1°; an oblique or polar view shows less than its box.', zh: '当前地图所示区域的经纬外包框，外扩约 1°；斜向或极区视图实际显示的区域小于外包框。' },
  button: { en: 'Export SVG', zh: '导出 SVG' },
  cancel: { en: 'Cancel', zh: '取消' },
  download: { en: 'Reading the verified grid…', zh: '读取已校验的网格…' },
  draw: { en: 'Tracing bands and contours…', zh: '正在绘制色带与等值线…' },
  cancelled: { en: 'Export cancelled.', zh: '已取消导出。' },
  none: { en: 'The map window is not available yet.', zh: '地图窗口尚不可用。' },
} satisfies Record<string, Record<Lang, string>>

const RANGE_ERRORS: Record<ReliefRangeError, Record<Lang, string>> = {
  'not-finite': { en: 'Enter four numbers.', zh: '请填写四个数字。' },
  'latitude-order': { en: 'South must be less than north.', zh: '南界必须小于北界。' },
  'latitude-range': { en: 'Latitude must lie between -90 and 90.', zh: '纬度须在 -90 到 90 之间。' },
  'longitude-empty': { en: 'West and east must differ.', zh: '西界与东界不能相同。' },
}

function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MiB` : `${Math.max(1, Math.round(bytes / 1024))} KiB`
}

function saveSvg(filename: string, svg: string) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function samplingNote({ sampled, stride }: { sampled: boolean; stride: readonly [number, number] }, lang: Lang) {
  if (!sampled) return ''
  const span = samplingStrideText(stride)
  return lang === 'zh'
    ? ` · 每格覆盖 ${span} 个源格，取中心所在格的值`
    : ` · ${span} source cells per output cell, sampled at the centre`
}

interface Outcome { filename: string; bytes: number; bounds: ReliefBounds; cells: string; degraded: string[]; warnings: string[]; overBudget: boolean; seam: { differing: number; rows: number } | null }

/**
 * The export of the PaleoDEM frame the map shows, as an editable SVG: the whole frame, the map's visible window or a
 * typed range. Mounted only while a PaleoDEM grid is loaded and shown, so there is no button without data. The drawing
 * runs in its own worker (Orbcraft's terrainCells and reliefSvg load there on the first export), reads the file the
 * map shows, checks its checksums again and never touches the map's own worker or raster.
 */
export default function PaleoReliefExport({ collection, frame, requestedAgeMa, projectionId, camera, viewport, interacting }: Props) {
  const { language, number } = useI18n()
  const lang: Lang = language === 'zh' ? 'zh' : 'en'
  const text = (key: keyof typeof COPY) => COPY[key][lang]
  const [open, setOpen] = useState(false)
  const [scope, setScope] = useState<ReliefScope>('frame')
  const [fields, setFields] = useState({ west: '-180', south: '-90', east: '180', north: '90' })
  const [visible, setVisible] = useState<GeographicWindow | null>(null)
  const [stage, setStage] = useState<PaleoReliefProgress['stage'] | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const rpc = useRef<WorkerRpc<PaleoReliefRequest, PaleoReliefReply> | null>(null)
  const running = useRef<AbortController | null>(null)

  const cancel = useCallback(() => { running.current?.abort(new DOMException('Relief export cancelled', 'AbortError')) }, [])
  // A new frame, or leaving the map, ends the export of the old one; the worker is let go with the panel.
  useEffect(() => { setOutcome(null); setFailure(null); return cancel }, [frame.id, cancel])
  useEffect(() => () => { rpc.current?.fail(new DOMException('Relief export disposed', 'AbortError')); rpc.current = null }, [])

  // The window of the view, recomputed when the camera rests and the panel is open and asks for it.
  useEffect(() => {
    if (!open || scope !== 'visible' || interacting || viewport.width < 2 || viewport.height < 2) return
    const timer = setTimeout(() => {
      const project = visiblePointProjector(createMapProjection(projectionId, camera, viewport))
      setVisible(visibleGeographicWindow((longitude, latitude) => project([longitude, latitude]), viewport, 1))
    }, 120)
    return () => clearTimeout(timer)
  }, [open, scope, interacting, projectionId, camera, viewport])

  const typed = useMemo(() => normalizeRange(Number(fields.west), Number(fields.south), Number(fields.east), Number(fields.north)), [fields])
  const blank = Object.values(fields).some(value => value.trim() === '')
  const range: ReliefBounds | null = scope === 'frame' ? globalBounds() : scope === 'visible' ? visible?.bounds ?? null : typed.ok && !blank ? typed.bounds : null
  const snap = useMemo(() => range ? snapWindow(frame.grid.width - 1, frame.grid.height - 1, range) : null, [range, frame.grid.width, frame.grid.height])
  const rangeError = scope === 'custom' ? (blank ? RANGE_ERRORS['not-finite'][lang] : typed.ok ? null : RANGE_ERRORS[typed.error][lang]) : null
  const busy = stage !== null

  function chooseScope(next: ReliefScope) {
    if (next === 'custom' && scope !== 'custom') {
      const from = (scope === 'visible' && visible?.bounds) || globalBounds()
      const edge = (value: number) => String(+value.toFixed(2))
      setFields({ west: edge(from[0]), south: edge(from[1]), east: edge(from[2] > 180 + 1e-9 ? from[2] - 360 : from[2]), north: edge(from[3]) })
    }
    setScope(next)
    setOutcome(null)
    setFailure(null)
  }

  async function run() {
    if (!range || busy) return
    const { grid } = frame
    const request: PaleoReliefRequest = {
      type: 'export', range, scope,
      file: {
        url: new URL(runtimeDataUrl(grid.url), document.baseURI).href, sha256: grid.sha256,
        decodedSha256: grid.sourceSha256, decodedBytes: grid.sourceBytes, width: grid.width, height: grid.height,
      },
      facts: {
        source: collection.source, requestedAgeMa,
        frame: { archiveNominalAgeMa: frame.archiveNominalAgeMa, internalDescriptionAgeMa: frame.internalDescriptionAgeMa, internalDescription: frame.internalDescription, grid },
      },
    }
    const controller = new AbortController()
    running.current = controller
    setOutcome(null)
    setFailure(null)
    setStage('download')
    try {
      rpc.current ??= new WorkerRpc<PaleoReliefRequest, PaleoReliefReply>({
        create: () => new Worker(new URL('../../workers/paleoRelief.worker.ts', import.meta.url), { type: 'module' }),
      })
      // The drawing is synchronous in the worker: cancelling ends the worker and the next export starts a new one.
      const result = await rpc.current.call(request, {
        signal: controller.signal, terminateOnAbort: true, timeoutMs: Infinity,
        onProgress: progress => setStage((progress as PaleoReliefProgress).stage),
      })
      if (controller.signal.aborted) return
      saveSvg(result.filename, result.svg)
      setOutcome({
        filename: result.filename, bytes: result.bytes, bounds: result.bounds, degraded: result.degraded, warnings: result.warnings, overBudget: result.overBudget, seam: result.seam,
        cells: `${result.cells.width}×${result.cells.height}${samplingNote(result.cells, lang)}`,
      })
    } catch (error) {
      if (controller.signal.aborted) setFailure(text('cancelled'))
      else setFailure(`${lang === 'zh' ? '无法生成 SVG：' : 'The SVG could not be made: '}${error instanceof Error ? error.message : String(error)}`)
    } finally {
      if (running.current === controller) { running.current = null; setStage(null) }
    }
  }

  const cellDeg = +(360 / (frame.grid.width - 1)).toFixed(3)
  return <details className="paleo-relief-export" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{text('summary')}</summary>
    <p>{text('intro')}</p>
    <p className="paleo-relief-export__frame">{lang === 'zh'
      ? `名义 ${ageText(frame.archiveNominalAgeMa)} Ma 帧（地图年龄 ${number(requestedAgeMa)} Ma，无时间插值）· ${frame.grid.width}×${frame.grid.height} 个节点，${cellDeg}° · ${collection.source.license}`
      : `Nominal ${ageText(frame.archiveNominalAgeMa)} Ma frame (map age ${number(requestedAgeMa)} Ma, no temporal interpolation) · ${frame.grid.width}×${frame.grid.height} nodes, ${cellDeg}° · ${collection.source.license}`}</p>
    <fieldset disabled={busy}>
      <legend>{text('scope')}</legend>
      {(['frame', 'visible', 'custom'] as const).map(option => <label key={option} className="paleo-relief-export__choice">
        <input type="radio" name="paleo-relief-scope" value={option} checked={scope === option} onChange={() => chooseScope(option)} /> {text(option)}
      </label>)}
      {scope === 'visible' && <p>{text('visibleHint')}</p>}
      {scope === 'custom' && <>
        <div className="paleo-relief-export__fields">
          {(['west', 'south', 'east', 'north'] as const).map(key => <label key={key}>{text(key)}
            <input type="number" inputMode="decimal" step="any" value={fields[key]} onChange={event => setFields(current => ({ ...current, [key]: event.target.value }))} />
          </label>)}
        </div>
        <p>{text('customHint')}</p>
        {rangeError && <p role="alert">{rangeError}</p>}
      </>}
    </fieldset>
    {snap && <p className="paleo-relief-export__range">{lang === 'zh'
      ? `将覆盖 ${rangeText(snap.bounds)} · ${number(snap.width)}×${number(snap.height)} 个格元${samplingNote(snap, lang)}（对齐到格元边，向外取整）`
      : `Covers ${rangeText(snap.bounds)} · ${number(snap.width)}×${number(snap.height)} cells${samplingNote(snap, lang)}, snapped outward to cell edges`}</p>}
    {scope === 'visible' && !visible && <p>{text('none')}</p>}
    <div className="paleo-relief-export__actions">
      <button type="button" onClick={() => void run()} disabled={busy || !range}>{text('button')}</button>
      {busy && <button type="button" onClick={cancel}>{text('cancel')}</button>}
    </div>
    {busy && <p role="status">{stage === 'draw' ? text('draw') : text('download')}</p>}
    {failure && <p role="alert">{failure}</p>}
    {outcome && <div role="status" className="paleo-relief-export__done">
      <p>{lang === 'zh'
        ? `已保存 ${outcome.filename} · ${formatBytes(outcome.bytes)} · ${rangeText(outcome.bounds)} · ${outcome.cells} 个格元`
        : `Saved ${outcome.filename} · ${formatBytes(outcome.bytes)} · ${rangeText(outcome.bounds)} · ${outcome.cells} cells`}</p>
      {outcome.degraded.length > 0 && <p>{lang === 'zh' ? '为不超过体积上限已简化：' : 'Simplified to fit the size limit: '}{outcome.degraded.join('; ')}</p>}
      {outcome.overBudget && <p>{lang === 'zh' ? '即使最简形式也超过了体积上限。' : 'Even the simplest form exceeds the size limit.'}</p>}
      {outcome.seam && <p>{lang === 'zh'
        ? `源网格 180°W 与 180°E 两列在 ${outcome.seam.rows} 行中有 ${outcome.seam.differing} 行不同，已按原值使用；沿 180° 的条带可能是这一差异而非地形。`
        : `The source grid's 180°W and 180°E columns differ in ${outcome.seam.differing} of ${outcome.seam.rows} rows and are used as given; a strip along 180° may show that difference, not terrain.`}</p>}
      {outcome.warnings.length > 0 && <p>{lang === 'zh' ? '绘图器提示：' : 'Writer notes: '}{outcome.warnings.join('; ')}</p>}
    </div>}
    <p className="paleo-relief-export__note">{lang === 'zh'
      ? `来源 ${collection.source.authors.join('、')}（${collection.source.publishedYear}），${collection.source.license}；SVG 内含中英双语署名、年龄、文件、范围、分辨率与简化说明。`
      : `Source ${collection.source.authors.join(' & ')} (${collection.source.publishedYear}), ${collection.source.license}; the SVG carries bilingual credit, age, file, range, resolution and simplification notes.`}</p>
  </details>
}

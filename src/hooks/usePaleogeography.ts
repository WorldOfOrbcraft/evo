import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import {
  loadMapManifest,
  loadMapStart,
  loadPaleogeographyFrame,
  resolvePaleogeographyFrame,
  type RuntimeMapStart,
} from '../data-client/staticDataClient'
import type { PaleogeographyLayerId, PaleogeographyLayers } from '../types'
import type { RuntimeMapFrameSelection, RuntimeMapManifest } from '../data-client/types'
import { throttle } from '@dajiaohuang/orbcraft/data/concurrency'
import { Generation } from '@dajiaohuang/orbcraft/render/worker'

interface PaleogeographyState {
  settledAgeMa: number | null
  layers: PaleogeographyLayers
  selections: Partial<Record<PaleogeographyLayerId, RuntimeMapFrameSelection>>
  manifest: RuntimeMapManifest | null
  // The deploy-time start document: the start age's frames, until the manifest is read.
  start: RuntimeMapStart | null
  loading: boolean
  error: string | null
  loadingLayers: Partial<Record<PaleogeographyLayerId, boolean>>
  layerErrors: Partial<Record<PaleogeographyLayerId, string>>
}

const EMPTY_STATE: PaleogeographyState = {
  settledAgeMa: null,
  layers: {},
  selections: {},
  manifest: null,
  start: null,
  loading: true,
  error: null,
  loadingLayers: {},
  layerErrors: {},
}

function sameLayers(left: PaleogeographyLayers, right: PaleogeographyLayers): boolean {
  const keys = Object.keys(left) as PaleogeographyLayerId[]
  return keys.length === Object.keys(right).length && keys.every(key => left[key] === right[key])
}

export function usePaleogeography(ageMa: number | null, requestedLayers: readonly PaleogeographyLayerId[]) {
  const [settledAgeMa, setSettledAgeMa] = useState(ageMa)
  const [state, setState] = useState<PaleogeographyState>(EMPTY_STATE)
  const generation = useRef(new Generation())
  // The whole manifest (895 kB) is read once the start age's frames have arrived, or at
  // once when the start document is unusable or another age is asked for: read first, it
  // held the first frame's layers back by its whole transfer (1.4 s on slow 4G).
  const [manifestWanted, setManifestWanted] = useState(false)

  useEffect(() => {
    let active = true
    loadMapStart().then((start) => {
      if (active) setState((current) => current.manifest ? current : ({ ...current, start, loading: false }))
    }, () => {
      if (active) setManifestWanted(true)
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!manifestWanted) return
    let active = true
    loadMapManifest().then((manifest) => {
      if (active) setState((current) => ({ ...current, manifest, loading: false, error: null }))
    }, (error) => {
      if (active) setState((current) => ({ ...current, loading: false, error: error instanceof Error ? error.message : String(error) }))
    })
    return () => { active = false }
  }, [manifestWanted])

  // A data clock has a deadline even while the interaction clock keeps moving.
  // Debouncing every cursor change can starve frame loading during playback.
  // The deadline starts with the first uncommitted change and is not extended
  // by later ones; no timer runs while the cursor rests on the settled age.
  const commitAge = useEffectEvent(() => setSettledAgeMa(ageMa))
  // Trailing-only: the first change starts the 120 ms deadline, later ones join it.
  const [commit] = useState(() => throttle(() => commitAge(), 120, { leading: false }))
  useEffect(() => {
    if (ageMa !== settledAgeMa) commit()
  }, [commit, ageMa, settledAgeMa])
  useEffect(() => () => commit.cancel(), [commit])

  const startUsable = !state.manifest && state.start !== null && settledAgeMa === state.start.ageMa
  const selectionSource = state.manifest ?? (startUsable ? state.start : null)
  useEffect(() => {
    if (state.start && !state.manifest && settledAgeMa !== state.start.ageMa) setManifestWanted(true)
  }, [settledAgeMa, state.manifest, state.start])
  const requestedKey = [...new Set(requestedLayers)].sort().join('|')
  const targetSelections = useMemo(() => {
    if (!selectionSource || settledAgeMa === null) return []
    return requestedKey.split('|').filter(Boolean).map((layerId) => (
      resolvePaleogeographyFrame(selectionSource, settledAgeMa, layerId as PaleogeographyLayerId)
    )).filter((selection): selection is RuntimeMapFrameSelection => Boolean(selection))
  }, [requestedKey, settledAgeMa, selectionSource])
  const hasSource = selectionSource !== null
  const targetKey = targetSelections.map((selection) => `${selection.layerId}:${selection.frame.url}#${selection.frame.sha256 ?? ''}`).join('|')

  useEffect(() => {
    const currentGeneration = generation.current.bump()
    if (!hasSource) return
    const wantedIds = requestedKey.split('|').filter(Boolean) as PaleogeographyLayerId[]
    const selectionByLayer = new Map(targetSelections.map((selection) => [selection.layerId, selection]))
    queueMicrotask(() => {
      if (!generation.current.isCurrent(currentGeneration)) return
      setState((current) => {
      const layers: PaleogeographyLayers = {}
      const selections: Partial<Record<PaleogeographyLayerId, RuntimeMapFrameSelection>> = {}
      const loadingLayers: Partial<Record<PaleogeographyLayerId, boolean>> = {}
      const layerErrors: Partial<Record<PaleogeographyLayerId, string>> = {}
      for (const layerId of wantedIds) {
        const target = selectionByLayer.get(layerId)
        const prior = current.selections[layerId]
        if (target && prior?.frame.url === target.frame.url && prior.frame.sha256 === target.frame.sha256 && current.layers[layerId]) {
          layers[layerId] = current.layers[layerId]
          selections[layerId] = target
        } else if (target) {
          // Keep the last verified geometry and its actual frame label until
          // the replacement is ready; never interpolate scientific geometry.
          if (prior && current.layers[layerId]) {
            layers[layerId] = current.layers[layerId]
            selections[layerId] = prior
          }
          loadingLayers[layerId] = true
        } else {
          layerErrors[layerId] = 'No published CAO2024 frame is available at this age.'
        }
      }
        return { ...current, settledAgeMa, layers: sameLayers(layers, current.layers) ? current.layers : layers, selections, loadingLayers, layerErrors }
      })
    })

    // Commit one coherent visible frame, instead of repainting the full globe
    // separately for coastline, plate polygons, and each boundary response.
    void Promise.allSettled(targetSelections.map(loadPaleogeographyFrame)).then(results => {
      setManifestWanted(true)
      if (!generation.current.isCurrent(currentGeneration)) return
      setState(current => {
        const layers = { ...current.layers }
        const selections = { ...current.selections }
        const loadingLayers = { ...current.loadingLayers }
        const layerErrors = { ...current.layerErrors }
        results.forEach((result, index) => {
          const id = targetSelections[index].layerId
          loadingLayers[id] = false
          if (result.status === 'fulfilled') {
            layers[id] = result.value.collection
            selections[id] = result.value.selection
            delete layerErrors[id]
          } else if (result.status === 'rejected') {
            layerErrors[id] = result.reason instanceof Error ? result.reason.message : String(result.reason)
          }
        })
        return { ...current, layers: sameLayers(layers, current.layers) ? current.layers : layers, selections, loadingLayers, layerErrors }
      })
    })
    return () => { generation.current.bump() }
  // targetKey is the stable checksum-addressed generation identity for every requested layer.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedKey, hasSource, targetKey])

  const range = (state.manifest ?? state.start)?.ageRangeMa
  const available = ageMa !== null && Boolean(range && ageMa >= range.youngest && ageMa <= range.oldest)
  const selections = Object.fromEntries(Object.entries(state.selections).map(([id, selection]) => [id, {
    ...selection,
    requestedAgeMa: settledAgeMa ?? selection.requestedAgeMa,
    deltaMa: settledAgeMa === null ? 0 : Math.abs(selection.selectedAgeMa - settledAgeMa),
  }])) as PaleogeographyState['selections']
  // The source record is the same in the start document and the manifest.
  const source = (state.manifest ?? state.start)?.source ?? null
  return { ...state, selections, settledAgeMa, requestedAgeMa: ageMa, available, source }
}

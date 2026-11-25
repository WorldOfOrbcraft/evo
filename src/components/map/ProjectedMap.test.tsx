import { fireEvent, render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { RuntimePaleotopographyCollection, RuntimePaleotopographyFrame } from '../../data-client/types'
import { I18nProvider } from '../../i18n'
import { paintMapGeometry } from '../../utils/mapVectorRendering'
import { ProjectedMap } from './ProjectedMap'

vi.mock('./PaleotopographyLayer', () => ({ PaleotopographyLayer: () => null }))
vi.mock('../../utils/mapVectorRendering', () => ({
  paintMapGeometry: vi.fn(() => ({ hits: [], gridMs: 0, shapeMs: 0, geometryMs: 0, drawingMs: 0 })),
}))

it('leaves vectors intact across terrain frames but redraws when the ocean background changes', () => {
  class ViewportObserver extends ResizeObserver {
    constructor(callback: ResizeObserverCallback) {
      super(callback)
      callback([{ contentRect: { width: 800, height: 500 } } as ResizeObserverEntry], this)
    }
  }
  vi.stubGlobal('ResizeObserver', ViewportObserver)
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as CanvasRenderingContext2D)
  try {
    const props = {
      projectionId: 'equal-earth' as const, view: { center: [0, 0] as [number, number], zoom: 2 },
      onViewChange: vi.fn(), onProjectionChange: vi.fn(), panelsVisible: false, onTogglePanels: vi.fn(),
      shapes: [], fossils: [], observations: [], markerMode: 'clusters' as const, onSelect: vi.fn(), onTerrainStatus: vi.fn(),
    }
    const collection = {} as RuntimePaleotopographyCollection
    const frame = {} as RuntimePaleotopographyFrame
    const { rerender, unmount, getByLabelText } = render(<ProjectedMap {...props} terrain={{ collection, frame }} />, { wrapper: I18nProvider })
    expect(paintMapGeometry).toHaveBeenCalledTimes(1)
    for (let update = 0; update < 60; update++) {
      rerender(<ProjectedMap {...props} terrain={{ collection, frame: { ...frame } }} />)
    }
    expect(paintMapGeometry).toHaveBeenCalledTimes(1)
    rerender(<ProjectedMap {...props} />)
    expect(paintMapGeometry).toHaveBeenCalledTimes(2)
    expect(paintMapGeometry).toHaveBeenLastCalledWith(expect.anything(), props.shapes, expect.anything(), expect.anything(), expect.anything(), null, false)
    vi.stubGlobal('devicePixelRatio', 3)
    const select = getByLabelText('Rendering quality')
    fireEvent.change(select, { target: { value: 'performance' } })
    expect(vi.mocked(paintMapGeometry).mock.lastCall?.[4]).toBe(1)
    fireEvent.change(select, { target: { value: 'quality' } })
    expect(vi.mocked(paintMapGeometry).mock.lastCall?.[4]).toBe(2.5)
    unmount()
  } finally {
    context.mockRestore()
    vi.unstubAllGlobals()
  }
})

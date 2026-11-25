import { act, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { I18nProvider } from '../../i18n'
import { useAppStore } from '../../store'
import { GeoTimeline } from './GeoTimeline'

it('keeps the timeline drag with its captured pointer until that pointer ends it', () => {
  const previousAge = useAppStore.getState().currentAge
  const { container, unmount } = render(<GeoTimeline />, { wrapper: I18nProvider })
  const track = container.querySelector('svg')!
  track.setPointerCapture = vi.fn()
  const bounds = vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 800 } as DOMRect)
  const send = (target: EventTarget, type: string, id: number, x: number) => {
    const event = new MouseEvent(type, { clientX: x, bubbles: true })
    Object.defineProperties(event, { pointerId: { value: id }, isPrimary: { value: id === 1 } })
    act(() => { target.dispatchEvent(event) })
  }
  try {
    send(track, 'pointerdown', 1, 700)
    expect(track.setPointerCapture).toHaveBeenCalledWith(1)
    const input = screen.getByRole('spinbutton') as HTMLInputElement
    const draggedAge = input.valueAsNumber
    expect(useAppStore.getState().timelineInteracting).toBe(true)
    send(window, 'pointerup', 2, 200)
    expect(input.valueAsNumber).toBe(draggedAge)
    expect(useAppStore.getState().timelineInteracting).toBe(true)
    send(window, 'pointerup', 1, 400)
    expect(input.valueAsNumber).toBeGreaterThan(draggedAge)
    expect(useAppStore.getState().timelineInteracting).toBe(false)
  } finally {
    bounds.mockRestore()
    unmount()
    useAppStore.getState().setTime(previousAge)
  }
})

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../i18n'
import { chooseOrbClimateScenario, launchOrbClimateLab } from './orbClimateLab'
import { OrbClimateLabLauncher } from './OrbClimateLabLauncher'

afterEach(() => {
  cleanup()
  delete window.openOrbClimateLab
})

describe('chooseOrbClimateScenario', () => {
  it.each([
    [4300, 'lava'], [4000, 'lava'], [2300, 'huronian'], [2400, 'huronian'], [2100, 'huronian'],
    [680, 'cryogenian'], [720, 'cryogenian'], [635, 'cryogenian'], [66, 'earth'], [0, 'earth'], [3000, 'earth'], [Number.NaN, 'earth'],
  ])('maps %s Ma to %s', (age, scenario) => {
    expect(chooseOrbClimateScenario(age)).toBe(scenario)
  })
})

describe('launchOrbClimateLab', () => {
  it('loads the bundle, then opens the lab with the scenario and host', async () => {
    const open = vi.fn()
    const load = vi.fn(async () => { window.openOrbClimateLab = open })
    await launchOrbClimateLab('cryogenian', load)
    expect(load).toHaveBeenCalledOnce()
    expect(open).toHaveBeenCalledWith({ scenario: 'cryogenian', host: 'Evo' })
  })

  it('fails when the bundle does not register the entry point', async () => {
    await expect(launchOrbClimateLab('earth', async () => undefined)).rejects.toThrow('openOrbClimateLab')
  })
})

describe('OrbClimateLabLauncher', () => {
  it('launches the timeline-matched scenario and labels it illustrative', async () => {
    const open = vi.fn()
    const load = vi.fn(async () => { window.openOrbClimateLab = open })
    render(<OrbClimateLabLauncher ageMa={680} load={load} />, { wrapper: I18nProvider })
    const button = screen.getByRole('button', { name: /illustrative|示意/ })
    expect(button.getAttribute('aria-describedby')).toBeTruthy()
    expect(document.getElementById(button.getAttribute('aria-describedby')!)?.textContent).toMatch(/no claim|不代表/)
    fireEvent.click(button)
    await waitFor(() => expect(open).toHaveBeenCalledWith({ scenario: 'cryogenian', host: 'Evo' }))
    await waitFor(() => expect(button.getAttribute('aria-busy')).toBe('false'))
  })

  it('ignores repeat clicks while loading and reports a failed load', async () => {
    let reject!: (error: Error) => void
    const load = vi.fn(() => new Promise<unknown>((_, fail) => { reject = fail }))
    render(<OrbClimateLabLauncher ageMa={66} load={load} />, { wrapper: I18nProvider })
    const button = screen.getByRole('button')
    fireEvent.click(button)
    fireEvent.click(button)
    expect(load).toHaveBeenCalledOnce()
    reject(new Error('offline'))
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/could not be loaded|无法载入/))
    fireEvent.click(button)
    expect(load).toHaveBeenCalledTimes(2)
  })
})

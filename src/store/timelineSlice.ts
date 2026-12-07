import type { GeoInterval } from '../types'
import type { AppState } from './index'
import { EARTH_HISTORY_TOTAL_MA } from '../constants'
import { resolveTimeUnit, timeScaleUnits } from '../services/geology'

export interface TimelineSlice {
  allIntervals: GeoInterval[]
  currentAge: number
  timelineInteracting: boolean
  setTimelineInteracting: (active: boolean) => void
  currentPeriod: string | null
  currentSubperiod: string | null
  currentEpoch: string | null
  currentSubepoch: string | null
  currentAgeUnit: string | null
  currentSubage: string | null
  currentEra: string | null
  currentEon: string | null
  intervalsLoading: boolean
  intervalsError: string | null
  setTime: (age: number) => void
  loadIntervals: () => Promise<void>
}

function resolveContext(age: number) {
  const name = (rank: GeoInterval['itp']) => resolveTimeUnit(age, rank)?.nam ?? null
  return {
    currentEon: name('eon'),
    currentEra: name('era'),
    currentPeriod: name('period'),
    currentSubperiod: name('subperiod'),
    currentEpoch: name('epoch'),
    currentSubepoch: name('subepoch'),
    currentAgeUnit: name('age'),
    currentSubage: name('subage'),
  }
}

export const createTimelineSlice = (
  set: (partial: Partial<AppState>) => void,
  get: () => AppState
): TimelineSlice => ({
  allIntervals: [],
  currentAge: 66,
  timelineInteracting: false,
  setTimelineInteracting: (timelineInteracting) => set({ timelineInteracting }),
  ...resolveContext(66),
  intervalsLoading: false,
  intervalsError: null,

  setTime: (age: number) => {
    const clamped = Math.max(0, Math.min(EARTH_HISTORY_TOTAL_MA, age))
    set({ currentAge: clamped, ...resolveContext(clamped) })
  },

  loadIntervals: async () => {
    const { allIntervals } = get()
    if (allIntervals.length > 0) return
    set({ allIntervals: timeScaleUnits, intervalsLoading: false, intervalsError: null })
  },
})

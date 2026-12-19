import type { GeoInterval } from '../types'

export function resolvePeriod(intervals: GeoInterval[], age: number): GeoInterval | null {
  return intervals.find(
    (i) => i.itp === 'period' && age >= i.lag && age < i.eag
  ) ?? null
}

export function resolveEra(period: GeoInterval | null, intervals: GeoInterval[]): GeoInterval | null {
  if (!period?.pid) return null
  return intervals.find((i) => i.oid === period.pid) ?? null
}

export function formatAge(age: number): string {
  if (age >= 1) return `${age.toFixed(1)} Ma`
  return `${(age * 1000).toFixed(0)} ka`
}

export function getAgeRangeLabel(eag: number, lag: number): string {
  if (lag === 0) return `${eag.toFixed(1)} Ma – Present`
  return `${eag.toFixed(1)} – ${lag.toFixed(1)} Ma`
}

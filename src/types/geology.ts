export interface ChronostratigraphicBoundary {
  id: string;
  officialVersion: string;
  valueMa: number;
  uncertaintyMa: number | null;
  approximate: boolean;
  definitionType: 'GSSP' | 'GSSA' | 'chronometric boundary' | 'Earth-age reference' | 'present' | 'unratified';
  sourceLocator: string;
  sourceUrl?: string;
}

export interface GeoInterval {
  oid: string;
  nam: string;
  namZh?: string;
  itp: 'eon' | 'era' | 'period' | 'subperiod' | 'epoch' | 'subepoch' | 'age' | 'subage';
  lag: number;
  eag: number;
  col: string;
  pid: string | null;
  abr?: string;
  sourceId?: string;
  sourceParentId?: string;
  eagUncertaintyMa?: number | null;
  lagUncertaintyMa?: number | null;
  eagApproximate?: boolean;
  lagApproximate?: boolean;
  ratifiedGssp?: boolean;
  baseBoundary?: ChronostratigraphicBoundary;
  ratificationUrl?: string;
  sourceNote?: string;
}

export interface PeriodInfo {
  name: string;
  nameZh: string;
  abr: string;
  era: string;
  eraZh: string;
  eon: string;
  eonZh: string;
  lag: number;
  eag: number;
  olderBoundary: ChronostratigraphicBoundary;
  youngerBoundary: ChronostratigraphicBoundary;
  officialVersion: string;
  color: string;
  keyContinentalConfig: string;
  mapLayerStatus: 'available' | 'withheld-pending-provenance';
  description: string;
  descriptionZh: string;
}

export const PHANEROZOIC_START = 538.8;
export const PRESENT = 0;

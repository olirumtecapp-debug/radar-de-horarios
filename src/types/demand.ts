export type DemandLevel = 'alta' | 'moderada' | 'baixa';

export type DayScenario =
  | 'dia_util'
  | 'sexta'
  | 'sabado'
  | 'domingo'
  | 'feriado'
  | 'vespera_festividade';

export interface RegionTarget {
  id: string;
  uf: string;
  city: string;
  neighborhood: string; // pode ser igual à cidade se for cidade inteira
}

export interface RealPolesCounts {
  hospitals: number;
  commerce: number;
  nightlife: number;
  education: number;
  transit: number;
  sampleNames: string[];
}

export interface HourlySlot {
  hour: number; // 0..23
  label: string; // e.g. "06h"
  level: DemandLevel;
  score: number; // 0..100
  reason: string;
  tip: string;
  weatherNote?: string;
  fromRealHistory?: boolean;
}

export interface TimeWindowBlock {
  range: string; // e.g. "06h–09h"
  level: DemandLevel;
  reason: string;
  positioningTip: string;
}

export interface NeighborhoodInsight {
  neighborhood: string;
  bestPeriod: 'Manhã / Tarde' | 'Noite / Madrugada' | 'Dia todo (Picos)' | 'Apoio / Retorno';
  profile: string;
  tip: string;
}

export interface DemandAnalysisInput {
  city: string;
  neighborhoods: string[];
  scenario: DayScenario;
  lowDemandSeason: boolean;
  localEvent?: string;
}

export interface DemandAnalysisResult {
  city: string;
  neighborhoods: string[];
  scenario: DayScenario;
  lowDemandSeason: boolean;
  periodLabel?: string;
  realPolesSummary?: string;
  realPoles?: RealPolesCounts;
  source: 'ia_gemini' | 'motor_local';
  weatherSummary?: string;
  generatedAt: string;
  goldenSummary: string;
  windows: TimeWindowBlock[];
  hourly: HourlySlot[];
  neighborhoodInsights: NeighborhoodInsight[];
}

export interface RegionTargetResult {
  target: RegionTarget;
  analysis: DemandAnalysisResult;
  nowSlot: HourlySlot;
  nextBetterHourLabel?: string;
  nextBetterLevel?: DemandLevel;
}

export interface MultiRegionComparison {
  hourLabel: string;
  bestNow: RegionTargetResult[];
  moderateNow: RegionTargetResult[];
  avoidNow: RegionTargetResult[];
  results: RegionTargetResult[];
}

export interface SavedRegion {
  id: string;
  city: string;
  neighborhoods: string[];
  targets?: RegionTarget[];
  createdAt: string;
}

export interface RegionHistoryEntry {
  id: string;
  regionKey: string;
  city: string;
  neighborhoods: string[];
  scenario: DayScenario;
  lowDemandSeason: boolean;
  hour: number;
  actualLevel: DemandLevel;
  note?: string;
  recordedAt: string;
}

export interface AnalysisHistoryItem {
  id: string;
  city: string;
  neighborhoods: string[];
  scenario: DayScenario;
  lowDemandSeason: boolean;
  bestWindows: string[];
  weatherSummary?: string;
  savedAt: string;
  result: DemandAnalysisResult;
}

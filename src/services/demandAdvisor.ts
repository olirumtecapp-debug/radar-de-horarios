import {
  AnalysisHistoryItem,
  DayScenario,
  DemandAnalysisInput,
  DemandAnalysisResult,
  DemandLevel,
  HourlySlot,
  MultiRegionComparison,
  NeighborhoodInsight,
  RealPolesCounts,
  RegionHistoryEntry,
  RegionTarget,
  RegionTargetResult,
  SavedRegion,
  TimeWindowBlock,
} from '../types/demand';

const CACHE_PREFIX = 'tc_cache_v2_';
const SAVED_REGIONS_KEY = 'tc_saved_regions_v1';
const REAL_HISTORY_KEY = 'tc_real_history_v1';
const ANALYSIS_HISTORY_KEY = 'tc_analysis_history_v1';

export const SCENARIO_LABELS: Record<DayScenario, string> = {
  dia_util: 'Dia útil comum',
  sexta: 'Sexta-feira / Pré-fim de semana',
  sabado: 'Sábado',
  domingo: 'Domingo',
  feriado: 'Feriado',
  vespera_festividade: 'Véspera de feriado / Festividade',
};

export interface AutoPeriodContext {
  scenario: DayScenario;
  lowDemandSeason: boolean;
  isSchoolBreak: boolean;
  periodLabel: string;
}

export function detectCurrentBrazilPeriod(now = new Date()): AutoPeriodContext {
  const day = now.getDay(); // 0=Dom .. 6=Sab
  const month = now.getMonth() + 1; // 1..12
  const date = now.getDate();

  let scenario: DayScenario = 'dia_util';
  if (day === 5) scenario = 'sexta';
  else if (day === 6) scenario = 'sabado';
  else if (day === 0) scenario = 'domingo';

  // Feriados nacionais fixos principais
  const mmdd = `${month.toString().padStart(2, '0')}-${date.toString().padStart(2, '0')}`;
  if (['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'].includes(mmdd)) {
    scenario = 'feriado';
  } else if (['12-24', '12-31'].includes(mmdd)) {
    scenario = 'vespera_festividade';
  }

  const isPostHoliday = month === 1 && date <= 15;
  const isSchoolBreak = (month === 1 && date <= 25) || month === 7 || (month === 12 && date >= 18);
  const isPaydayWeek = date >= 4 && date <= 10;

  let periodLabel = SCENARIO_LABELS[scenario];
  if (isPostHoliday) {
    periodLabel = `${SCENARIO_LABELS[scenario]} • Pós-festas / Férias escolares`;
  } else if (isSchoolBreak) {
    periodLabel = `${SCENARIO_LABELS[scenario]} • Férias escolares`;
  } else if (isPaydayWeek) {
    periodLabel = `${SCENARIO_LABELS[scenario]} • Semana de pagamento`;
  }

  return {
    scenario,
    lowDemandSeason: isPostHoliday,
    isSchoolBreak,
    periodLabel,
  };
}

export function normalizeRegionKey(city: string, neighborhoods: string[]): string {
  const c = city.trim().toLowerCase();
  const b = [...neighborhoods].map((n) => n.trim().toLowerCase()).filter(Boolean).sort().join('|');
  return `${c}::${b}`;
}

function scoreToLevel(score: number): DemandLevel {
  if (score >= 68) return 'alta';
  if (score >= 42) return 'moderada';
  return 'baixa';
}

function levelToScore(level: DemandLevel): number {
  if (level === 'alta') return 82;
  if (level === 'moderada') return 55;
  return 26;
}

function summarizeRealPoles(poles?: RealPolesCounts | null, isSchoolBreak = false): string | undefined {
  if (!poles) return undefined;
  const parts: string[] = [];
  if (poles.hospitals > 0) parts.push(`${poles.hospitals} hospitais/clínicas`);
  if (poles.commerce > 0) parts.push(`${poles.commerce} mercados/shoppings`);
  if (poles.nightlife > 0) parts.push(`${poles.nightlife} bares/restaurantes`);
  if (poles.transit > 0) parts.push(`${poles.transit} terminais`);
  if (poles.education > 0) {
    parts.push(`${poles.education} escolas/faculdades${isSchoolBreak ? ' (em férias)' : ''}`);
  }
  if (parts.length === 0) return undefined;
  const sample = poles.sampleNames.length > 0 ? ` (${poles.sampleNames.slice(0, 3).join(', ')})` : '';
  return `Mapa real num raio de 2 km: ${parts.join(', ')}${sample}.`;
}

function classifyNeighborhood(name: string): {
  tag: 'centro_comercio' | 'noturno_gastro' | 'residencial' | 'faculdade_industria' | 'hub_transporte';
  bestPeriod: NeighborhoodInsight['bestPeriod'];
  profile: string;
  tip: string;
} {
  const n = name.toLowerCase();
  if (/centro|calçad|comérc|shopping|baeta|paulic|itaim|pinheir|moema|tatuap|consola|augusta|gonzaga/.test(n)) {
    if (/augusta|vila madalena|boqueirão|itaim|pinheir|bares|lapa/.test(n)) {
      return {
        tag: 'noturno_gastro',
        bestPeriod: 'Noite / Madrugada',
        profile: 'Polo gastronômico e vida noturna',
        tip: 'Posicione-se perto de restaurantes e saída de bares a partir das 19h30.',
      };
    }
    return {
      tag: 'centro_comercio',
      bestPeriod: 'Manhã / Tarde',
      profile: 'Centro comercial, serviços e shoppings',
      tip: 'Rende melhor na entrada/saída comercial (08h–10h e 17h–20h) e fechamento de shopping.',
    };
  }
  if (/rudge|campus|univ|usp|ufabc|fei|mauá|fatec|industr|distrit|pólo|taboão|demarchi/.test(n)) {
    return {
      tag: 'faculdade_industria',
      bestPeriod: 'Dia todo (Picos)',
      profile: 'Corredor estudantil / industrial',
      tip: 'Foque nas trocas de turno (06h30–08h30, 12h–13h30 e saída noturna 21h30–23h).',
    };
  }
  if (/terminal|estação|rodov|aerop|congonhas|guarulhos|barra funda|jabaquara|santo andré/.test(n)) {
    return {
      tag: 'hub_transporte',
      bestPeriod: 'Dia todo (Picos)',
      profile: 'Terminal / ponto de conexão',
      tip: 'Ótimo ponto de resgate em horários de baixa demanda para não ficar parado no vazio.',
    };
  }
  if (/jardim|jd\.?|vila|parque|planalto|assunção|nova petrópolis|campestre|santa paula|petroni/.test(n)) {
    return {
      tag: 'residencial',
      bestPeriod: 'Manhã / Tarde',
      profile: 'Bairro residencial / misto',
      tip: 'Bom para primeiras corridas da manhã (06h–08h30) e retorno fim de tarde.',
    };
  }
  return {
    tag: 'centro_comercio',
    bestPeriod: 'Dia todo (Picos)',
    profile: 'Região mista urbana',
    tip: 'Priorize avenidas principais, supermercados e cruzamentos com fluxo de ônibus.',
  };
}

interface HourlyRainMap {
  [hour: number]: { rainMm: number; temp: number };
}

async function fetchCityWeather(city: string): Promise<{ summary?: string; rainByHour: HourlyRainMap }> {
  const rainByHour: HourlyRainMap = {};
  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city.split(',')[0].split('-')[0].trim())}&count=1&language=pt&format=json`
    );
    if (!geoRes.ok) return { rainByHour };
    const geo = await geoRes.json();
    const loc = geo?.results?.[0];
    if (!loc) return { rainByHour };

    const wxRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&hourly=precipitation,temperature_2m&forecast_days=1&timezone=America%2FSao_Paulo`
    );
    if (!wxRes.ok) return { rainByHour };
    const wx = await wxRes.json();
    const times: string[] = wx?.hourly?.time ?? [];
    const precs: number[] = wx?.hourly?.precipitation ?? [];
    const temps: number[] = wx?.hourly?.temperature_2m ?? [];

    let rainyHours = 0;
    let maxRain = 0;
    times.forEach((t, idx) => {
      const hour = Number(t.slice(11, 13));
      const rainMm = Number(precs[idx] ?? 0);
      const temp = Number(temps[idx] ?? 24);
      rainByHour[hour] = { rainMm, temp };
      if (rainMm >= 0.4) rainyHours++;
      if (rainMm > maxRain) maxRain = rainMm;
    });

    const summary =
      rainyHours > 0
        ? `Chuva prevista hoje em ${loc.name} (${rainyHours}h com precipitação, pico ${maxRain.toFixed(1)} mm/h) — tende a elevar chamados.`
        : `Tempo firme hoje em ${loc.name} — demanda segue padrão normal dos horários.`;

    return { summary, rainByHour };
  } catch {
    return { rainByHour };
  }
}

function getBaseCurve(scenario: DayScenario): number[] {
  switch (scenario) {
    case 'dia_util':
      return [22, 16, 14, 15, 25, 48, 76, 88, 82, 56, 42, 54, 62, 48, 34, 38, 60, 86, 90, 78, 62, 52, 40, 28];
    case 'sexta':
      return [26, 20, 16, 15, 24, 46, 74, 86, 80, 58, 46, 58, 64, 50, 42, 52, 72, 90, 94, 92, 86, 82, 76, 62];
    case 'sabado':
      return [48, 38, 28, 20, 18, 24, 34, 44, 56, 66, 72, 74, 68, 56, 48, 54, 66, 78, 86, 92, 90, 86, 80, 68];
    case 'domingo':
      return [52, 42, 30, 20, 15, 18, 24, 30, 38, 46, 54, 62, 66, 56, 44, 46, 58, 72, 78, 74, 64, 48, 34, 24];
    case 'feriado':
      return [38, 28, 20, 15, 14, 18, 26, 34, 44, 52, 58, 62, 60, 48, 40, 44, 56, 68, 74, 70, 58, 44, 32, 22];
    case 'vespera_festividade':
      return [28, 22, 16, 16, 24, 42, 64, 76, 78, 74, 76, 80, 76, 68, 66, 72, 82, 88, 90, 84, 78, 74, 70, 62];
  }
}

function buildLocalReasonAndTip(
  hour: number,
  level: DemandLevel,
  scenario: DayScenario,
  lowDemandSeason: boolean,
  rainMm: number,
  mainArea: string,
  poles?: RealPolesCounts | null
): { reason: string; tip: string } {
  const rainBoost = rainMm >= 0.4 ? ' Chuva prevista reforça os chamados.' : '';
  const hasCommerce = (poles?.commerce ?? 0) > 0;
  const hasNight = (poles?.nightlife ?? 0) >= 4;
  const hasHosp = (poles?.hospitals ?? 0) > 0;

  if (hour >= 6 && hour <= 9) {
    if (scenario === 'domingo' || scenario === 'feriado') {
      return {
        reason: `Manhã mais lenta de ${SCENARIO_LABELS[scenario].toLowerCase()}.${rainBoost}`,
        tip: hasHosp
          ? 'Fique próximo a hospitais/UPAs, padarias ou terminais em vez de rodar vazio.'
          : 'Evite rodar vazio; aguarde próximo a padarias ou pontos de ônibus.',
      };
    }
    return {
      reason: lowDemandSeason
        ? `Saída para trabalho reduzida pelas férias escolares em ${mainArea}.${rainBoost}`
        : `Saída residencial para trabalho, escolas e conexões.${rainBoost}`,
      tip: `Foque nos pontos residenciais de ${mainArea} puxando corridas para centros e estações.`,
    };
  }
  if (hour >= 10 && hour <= 15) {
    if (level === 'baixa') {
      return {
        reason: lowDemandSeason
          ? `Vale forte de baixa demanda pós-festas no meio do dia.${rainBoost}`
          : `Horário entre-picos com maior oferta de carros na rua.${rainBoost}`,
        tip: hasCommerce
          ? 'Fique parado perto de supermercados/shoppings ou faça pausa para almoço.'
          : 'Melhor pausar para almoço/descanso para não gastar combustível à toa.',
      };
    }
    return {
      reason: hasCommerce
        ? `Movimento de compras, mercados e almoço na região.${rainBoost}`
        : `Movimento de almoço e deslocamentos curtos.${rainBoost}`,
      tip: 'Priorize corredores comerciais e supermercados para evitar deslocamento vazio.',
    };
  }
  if (hour >= 16 && hour <= 21) {
    return {
      reason:
        scenario === 'sabado' || scenario === 'sexta'
          ? `Saída para lazer, restaurantes e compras de fim de tarde.${rainBoost}`
          : `Pico de retorno do trabalho e movimento comercial de fim de tarde.${rainBoost}`,
      tip: `Melhor janela da região: posicione-se nas avenidas principais de ${mainArea}.`,
    };
  }
  if (hour >= 22 || hour <= 3) {
    if (scenario === 'sexta' || scenario === 'sabado' || scenario === 'vespera_festividade' || hasNight) {
      return {
        reason: `Saída de bares, restaurantes e retorno noturno.${rainBoost}`,
        tip: 'Fique próximo aos polos de alimentação/bares e evite ruas isoladas.',
      };
    }
    return {
      reason: `Madrugada com baixa demanda fora de polos de lazer.${rainBoost}`,
      tip: 'Só vale rodar se houver evento local ou perto de hospital/terminal.',
    };
  }
  return {
    reason: `Transição de madrugada para as primeiras viagens do dia.${rainBoost}`,
    tip: 'Comece perto de áreas residenciais ou estação para pegar os primeiros embarques.',
  };
}

export function buildLocalAnalysis(
  input: DemandAnalysisInput,
  rainByHour: HourlyRainMap = {},
  weatherSummary?: string,
  realPoles?: RealPolesCounts | null,
  periodCtx?: AutoPeriodContext
): DemandAnalysisResult {
  const ctx = periodCtx ?? detectCurrentBrazilPeriod();
  const base = getBaseCurve(input.scenario);
  const neighborhoods = input.neighborhoods.length > 0 ? input.neighborhoods : [input.city.split(',')[0].trim()];
  const classified = neighborhoods.map((n) => ({ name: n, ...classifyNeighborhood(n) }));

  const hasNight = classified.some((c) => c.tag === 'noturno_gastro') || (realPoles?.nightlife ?? 0) >= 5;
  const hasCenter = classified.some((c) => c.tag === 'centro_comercio') || (realPoles?.commerce ?? 0) >= 3;
  const isMostlyResidential =
    realPoles != null &&
    realPoles.commerce <= 2 &&
    realPoles.nightlife <= 2 &&
    (classified.some((c) => c.tag === 'residencial') || realPoles.education >= 1);
  const hasUni = classified.some((c) => c.tag === 'faculdade_industria') || (realPoles?.education ?? 0) >= 2;
  const hasHub = classified.some((c) => c.tag === 'hub_transporte') || (realPoles?.transit ?? 0) >= 1;
  const hasHosp = (realPoles?.hospitals ?? 0) >= 1;
  const eventBoost = input.localEvent && input.localEvent.trim().length > 2 ? 12 : 0;

  const historyMap = getRealHistoryForRegion(input.city, neighborhoods, input.scenario);

  const hourly: HourlySlot[] = base.map((raw, hour) => {
    let score = raw;

    if (input.lowDemandSeason) {
      if (raw < 65) score -= 14;
      else score -= 5;
    }

    if (isMostlyResidential) {
      if (hour >= 6 && hour <= 8) score += 6;
      if (hour >= 10 && hour <= 15) score -= 8;
    }
    if (hasCenter && hour >= 10 && hour <= 19) score += 6;
    if (hasNight && (hour >= 19 || hour <= 1)) score += 9;
    if (hasHosp && hour >= 7 && hour <= 20) score += 4;
    if (hasUni && !ctx.isSchoolBreak && ((hour >= 6 && hour <= 8) || (hour >= 21 && hour <= 23))) score += 8;
    if (hasHub && hour >= 5 && hour <= 22) score += 5;
    if (eventBoost && hour >= 17 && hour <= 23) score += eventBoost;

    const rain = rainByHour[hour]?.rainMm ?? 0;
    if (rain >= 0.4) score += Math.min(18, Math.round(rain * 6) + 6);

    const realEntry = historyMap.get(hour);
    let fromRealHistory = false;
    if (realEntry) {
      const realScore = levelToScore(realEntry.actualLevel);
      score = Math.round(score * 0.4 + realScore * 0.6);
      fromRealHistory = true;
    }

    score = Math.max(5, Math.min(98, Math.round(score)));
    const level = scoreToLevel(score);
    const { reason, tip } = buildLocalReasonAndTip(
      hour,
      level,
      input.scenario,
      input.lowDemandSeason,
      rain,
      neighborhoods[0],
      realPoles
    );

    return {
      hour,
      label: `${hour.toString().padStart(2, '0')}h`,
      level,
      score,
      reason: fromRealHistory ? `[Seu histórico real] ${reason}` : reason,
      tip,
      weatherNote: rain >= 0.4 ? `Chuva (${rain.toFixed(1)} mm/h)` : undefined,
      fromRealHistory,
    };
  });

  const windowDefs: Array<{ range: string; hours: number[] }> = [
    { range: '06h–09h', hours: [6, 7, 8, 9] },
    { range: '10h–16h', hours: [10, 11, 12, 13, 14, 15, 16] },
    { range: '17h–22h', hours: [17, 18, 19, 20, 21, 22] },
    { range: '23h–04h', hours: [23, 0, 1, 2, 3, 4] },
  ];

  const windows: TimeWindowBlock[] = windowDefs.map((w) => {
    const slots = w.hours.map((h) => hourly[h]);
    const avg = slots.reduce((acc, s) => acc + s.score, 0) / slots.length;
    const peak = [...slots].sort((a, b) => b.score - a.score)[0];
    return {
      range: w.range,
      level: scoreToLevel(avg),
      reason: peak.reason,
      positioningTip: peak.tip,
    };
  });

  const bestHours = [...hourly]
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .sort((a, b) => a.hour - b.hour)
    .map((h) => h.label)
    .join(', ');

  const goldenSummary = input.lowDemandSeason
    ? `Período de baixa demanda: concentre suas horas em ${bestHours} e evite rodar vazio nos vales.`
    : `Melhores horários previstos para hoje: ${bestHours}.`;

  const neighborhoodInsights: NeighborhoodInsight[] = classified.map((c) => ({
    neighborhood: c.name,
    bestPeriod: c.bestPeriod,
    profile: c.profile,
    tip: c.tip,
  }));

  return {
    city: input.city.trim(),
    neighborhoods,
    scenario: input.scenario,
    lowDemandSeason: input.lowDemandSeason,
    periodLabel: ctx.periodLabel,
    realPolesSummary: summarizeRealPoles(realPoles, ctx.isSchoolBreak),
    realPoles: realPoles ?? undefined,
    source: 'motor_local',
    weatherSummary,
    generatedAt: new Date().toISOString(),
    goldenSummary,
    windows,
    hourly,
    neighborhoodInsights,
  };
}

export async function analyzeDemand(
  input: DemandAnalysisInput,
  forceRefresh = false
): Promise<DemandAnalysisResult> {
  const ctx = detectCurrentBrazilPeriod();
  const key = `${CACHE_PREFIX}${normalizeRegionKey(input.city, input.neighborhoods)}_${input.scenario}_${input.lowDemandSeason ? 'low' : 'norm'}_${(input.localEvent ?? '').trim().toLowerCase()}`;

  if (!forceRefresh) {
    try {
      const cached = localStorage.getItem(key);
      if (cached) {
        const parsed = JSON.parse(cached) as DemandAnalysisResult;
        if (parsed?.hourly?.length === 24) return parsed;
      }
    } catch {
      // ignore storage errors
    }
  }

  let result: DemandAnalysisResult | null = null;
  let contextRain: HourlyRainMap = {};
  let contextWeather: string | undefined;
  let contextPoles: RealPolesCounts | null = null;

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...input, periodLabel: ctx.periodLabel }),
    });
    if (res.ok && res.status === 200) {
      const data = await res.json();
      if (data?.mode === 'context_only') {
        contextRain = data.rainByHour || {};
        contextWeather = data.weatherSummary;
        contextPoles = data.realPoles || null;
      } else if (data?.hourly?.length === 24 && data?.windows?.length >= 3) {
        result = {
          ...data,
          periodLabel: data.periodLabel || ctx.periodLabel,
          realPolesSummary: summarizeRealPoles(data.realPoles, ctx.isSchoolBreak),
        } as DemandAnalysisResult;
      }
    }
  } catch {
    // Fallback local
  }

  if (!result) {
    if (!contextWeather) {
      const wx = await fetchCityWeather(input.city);
      contextRain = wx.rainByHour;
      contextWeather = wx.summary;
    }
    result = buildLocalAnalysis(input, contextRain, contextWeather, contextPoles, ctx);
  }

  try {
    localStorage.setItem(key, JSON.stringify(result));
  } catch {
    // ignore quota
  }
  saveAnalysisToHistory(result);
  return result;
}

export async function analyzeMultiRegions(
  targets: RegionTarget[],
  options: {
    scenario: DayScenario;
    lowDemandSeason: boolean;
    localEvent?: string;
  },
  forceRefresh = false
): Promise<MultiRegionComparison> {
  const currentHour = new Date().getHours();
  const hourLabel = `${currentHour.toString().padStart(2, '0')}h`;

  const results: RegionTargetResult[] = await Promise.all(
    targets.map(async (target) => {
      const cityLabel = target.uf ? `${target.city} - ${target.uf}` : target.city;
      const analysis = await analyzeDemand(
        {
          city: cityLabel,
          neighborhoods: [target.neighborhood],
          scenario: options.scenario,
          lowDemandSeason: options.lowDemandSeason,
          localEvent: options.localEvent,
        },
        forceRefresh
      );

      const nowSlot = analysis.hourly[currentHour] ?? analysis.hourly[0];
      let nextBetterHourLabel: string | undefined;
      let nextBetterLevel: DemandLevel | undefined;

      if (nowSlot.level !== 'alta') {
        for (let offset = 1; offset <= 18; offset++) {
          const candidate = analysis.hourly[(currentHour + offset) % 24];
          if (candidate.level === 'alta') {
            nextBetterHourLabel = candidate.label;
            nextBetterLevel = candidate.level;
            break;
          }
        }
        if (!nextBetterHourLabel && nowSlot.level === 'baixa') {
          for (let offset = 1; offset <= 18; offset++) {
            const candidate = analysis.hourly[(currentHour + offset) % 24];
            if (candidate.level === 'moderada') {
              nextBetterHourLabel = candidate.label;
              nextBetterLevel = candidate.level;
              break;
            }
          }
        }
      }

      return {
        target,
        analysis,
        nowSlot,
        nextBetterHourLabel,
        nextBetterLevel,
      };
    })
  );

  const sorted = [...results].sort((a, b) => b.nowSlot.score - a.nowSlot.score);
  return {
    hourLabel,
    bestNow: sorted.filter((r) => r.nowSlot.level === 'alta'),
    moderateNow: sorted.filter((r) => r.nowSlot.level === 'moderada'),
    avoidNow: sorted.filter((r) => r.nowSlot.level === 'baixa'),
    results: sorted,
  };
}

export function getSavedRegions(): SavedRegion[] {
  try {
    const raw = localStorage.getItem(SAVED_REGIONS_KEY);
    return raw ? (JSON.parse(raw) as SavedRegion[]) : [];
  } catch {
    return [];
  }
}

export function saveRegionFavorite(
  city: string,
  neighborhoods: string[],
  targets?: RegionTarget[]
): SavedRegion[] {
  const list = getSavedRegions();
  const key = targets && targets.length > 0
    ? targets.map((t) => `${t.city.toLowerCase()}::${t.neighborhood.toLowerCase()}`).sort().join('|')
    : normalizeRegionKey(city, neighborhoods);
  const filtered = list.filter((r) => {
    const rKey = r.targets && r.targets.length > 0
      ? r.targets.map((t) => `${t.city.toLowerCase()}::${t.neighborhood.toLowerCase()}`).sort().join('|')
      : normalizeRegionKey(r.city, r.neighborhoods);
    return rKey !== key;
  });
  const updated: SavedRegion[] = [
    {
      id: Date.now().toString(),
      city: city.trim(),
      neighborhoods,
      targets,
      createdAt: new Date().toISOString(),
    },
    ...filtered,
  ].slice(0, 15);
  localStorage.setItem(SAVED_REGIONS_KEY, JSON.stringify(updated));
  return updated;
}

export function removeSavedRegion(id: string): SavedRegion[] {
  const updated = getSavedRegions().filter((r) => r.id !== id);
  localStorage.setItem(SAVED_REGIONS_KEY, JSON.stringify(updated));
  return updated;
}

export function getRealHistoryEntries(): RegionHistoryEntry[] {
  try {
    const raw = localStorage.getItem(REAL_HISTORY_KEY);
    return raw ? (JSON.parse(raw) as RegionHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function getRealHistoryForRegion(
  city: string,
  neighborhoods: string[],
  scenario: DayScenario
): Map<number, RegionHistoryEntry> {
  const regionKey = normalizeRegionKey(city, neighborhoods);
  const map = new Map<number, RegionHistoryEntry>();
  for (const item of getRealHistoryEntries()) {
    if (item.regionKey === regionKey && item.scenario === scenario && !map.has(item.hour)) {
      map.set(item.hour, item);
    }
  }
  return map;
}

export function recordRealHourFeedback(params: {
  city: string;
  neighborhoods: string[];
  scenario: DayScenario;
  lowDemandSeason: boolean;
  hour: number;
  actualLevel: DemandLevel;
  note?: string;
}): RegionHistoryEntry[] {
  const list = getRealHistoryEntries();
  const regionKey = normalizeRegionKey(params.city, params.neighborhoods);
  const entry: RegionHistoryEntry = {
    id: `${Date.now()}_${params.hour}`,
    regionKey,
    city: params.city.trim(),
    neighborhoods: params.neighborhoods,
    scenario: params.scenario,
    lowDemandSeason: params.lowDemandSeason,
    hour: params.hour,
    actualLevel: params.actualLevel,
    note: params.note?.trim() || undefined,
    recordedAt: new Date().toISOString(),
  };
  const updated = [entry, ...list].slice(0, 120);
  localStorage.setItem(REAL_HISTORY_KEY, JSON.stringify(updated));
  return updated;
}

export function getAnalysisHistory(): AnalysisHistoryItem[] {
  try {
    const raw = localStorage.getItem(ANALYSIS_HISTORY_KEY);
    return raw ? (JSON.parse(raw) as AnalysisHistoryItem[]) : [];
  } catch {
    return [];
  }
}

export function saveAnalysisToHistory(result: DemandAnalysisResult): void {
  try {
    const list = getAnalysisHistory();
    const key = `${normalizeRegionKey(result.city, result.neighborhoods)}_${result.scenario}_${result.lowDemandSeason}`;
    const filtered = list.filter(
      (i) => `${normalizeRegionKey(i.city, i.neighborhoods)}_${i.scenario}_${i.lowDemandSeason}` !== key
    );
    const bestWindows = result.windows
      .filter((w) => w.level === 'alta')
      .map((w) => w.range);
    const item: AnalysisHistoryItem = {
      id: Date.now().toString(),
      city: result.city,
      neighborhoods: result.neighborhoods,
      scenario: result.scenario,
      lowDemandSeason: result.lowDemandSeason,
      bestWindows: bestWindows.length > 0 ? bestWindows : [result.windows[0]?.range ?? '17h–22h'],
      weatherSummary: result.weatherSummary,
      savedAt: new Date().toISOString(),
      result,
    };
    localStorage.setItem(ANALYSIS_HISTORY_KEY, JSON.stringify([item, ...filtered].slice(0, 25)));
  } catch {
    // ignore
  }
}

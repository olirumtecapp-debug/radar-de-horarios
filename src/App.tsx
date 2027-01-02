import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudRain,
  Compass,
  History,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  TrendingDown,
  Zap,
  X,
} from 'lucide-react';
import {
  analyzeDemand,
  detectCurrentBrazilPeriod,
  getAnalysisHistory,
  getRealHistoryEntries,
  getSavedRegions,
  recordRealHourFeedback,
  removeSavedRegion,
  saveRegionFavorite,
  SCENARIO_LABELS,
} from './services/demandAdvisor';
import {
  BrazilCity,
  BrazilState,
  fetchBrazilStates,
  fetchCitiesByState,
  fetchDistrictsAndNeighborhoods,
} from './services/ibgeService';
import {
  AnalysisHistoryItem,
  DayScenario,
  DemandAnalysisResult,
  DemandLevel,
  HourlySlot,
  RegionHistoryEntry,
  SavedRegion,
} from './types/demand';

const LEVEL_STYLES: Record<
  DemandLevel,
  { label: string; badge: string; bar: string; border: string; nowBg: string }
> = {
  alta: {
    label: 'Alta',
    badge: 'bg-[#00C86B]/15 text-[#0E9F6E] border-[#00C86B]/40',
    bar: 'bg-[#00C86B]',
    border: 'border-[#00C86B]/35',
    nowBg: 'border-[#00C86B]/40 bg-emerald-50/70',
  },
  moderada: {
    label: 'Moderada',
    badge: 'bg-[#FFA000]/15 text-[#B45309] border-[#FFA000]/45',
    bar: 'bg-[#FFA000]',
    border: 'border-[#FFA000]/40',
    nowBg: 'border-[#FFA000]/40 bg-amber-50/70',
  },
  baixa: {
    label: 'Baixa',
    badge: 'bg-slate-100 text-[#5A6B7C] border-slate-300',
    bar: 'bg-slate-300',
    border: 'border-slate-200',
    nowBg: 'border-slate-200 bg-slate-50',
  },
};

function buildNowGuidance(hourly: HourlySlot[]): {
  nowSlot: HourlySlot;
  headline: string;
  subline: string;
} {
  const currentHour = new Date().getHours();
  const nowSlot = hourly[currentHour] ?? hourly[0];

  if (nowSlot.level === 'alta') {
    let endHigh = currentHour;
    for (let offset = 1; offset <= 6; offset++) {
      const next = hourly[(currentHour + offset) % 24];
      if (next.level === 'alta') endHigh = (currentHour + offset) % 24;
      else break;
    }
    return {
      nowSlot,
      headline: `Agora (${nowSlot.label}): Demanda Alta na região!`,
      subline:
        endHigh !== currentHour
          ? `Bom momento para rodar — pico segue forte até por volta das ${endHigh
              .toString()
              .padStart(2, '0')}h.`
          : `Aproveite esta hora com demanda alta.`,
    };
  }

  let nextBetter: HourlySlot | null = null;
  for (let offset = 1; offset <= 18; offset++) {
    const candidate = hourly[(currentHour + offset) % 24];
    if (candidate.level === 'alta') {
      nextBetter = candidate;
      break;
    }
  }
  if (!nextBetter && nowSlot.level === 'baixa') {
    for (let offset = 1; offset <= 18; offset++) {
      const candidate = hourly[(currentHour + offset) % 24];
      if (candidate.level === 'moderada') {
        nextBetter = candidate;
        break;
      }
    }
  }

  const labelText = nowSlot.level === 'baixa' ? 'Pouca demanda' : 'Demanda moderada';
  return {
    nowSlot,
    headline: `Agora (${nowSlot.label}): ${labelText}`,
    subline: nextBetter
      ? `Melhora a partir das ${nextBetter.label} (${LEVEL_STYLES[nextBetter.level].label}). ${nowSlot.tip}`
      : nowSlot.tip,
  };
}

export default function App() {
  const autoPeriod = useMemo(() => detectCurrentBrazilPeriod(), []);
  const [tab, setTab] = useState<'radar' | 'historico'>('radar');

  // Estados e cidades completas (IBGE) — inicia vazio sem fixar endereço do usuário
  const [states, setStates] = useState<BrazilState[]>([]);
  const [selectedUf, setSelectedUf] = useState<string>('');
  const [cities, setCities] = useState<BrazilCity[]>([]);
  const [selectedCity, setSelectedCity] = useState<string>('');
  const [loadingCities, setLoadingCities] = useState(false);

  const [neighborhoodInput, setNeighborhoodInput] = useState('');
  const [neighborhoodSuggestions, setNeighborhoodSuggestions] = useState<string[]>([]);
  const [showNeighborhoodDropdown, setShowNeighborhoodDropdown] = useState(false);
  const [neighborhoods, setNeighborhoods] = useState<string[]>([]);

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [scenario, setScenario] = useState<DayScenario>(autoPeriod.scenario);
  const [lowDemandSeason, setLowDemandSeason] = useState<boolean>(autoPeriod.lowDemandSeason);
  const [localEvent, setLocalEvent] = useState('');

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<DemandAnalysisResult | null>(null);
  const [selectedHour, setSelectedHour] = useState<HourlySlot | null>(null);

  const [savedRegions, setSavedRegions] = useState<SavedRegion[]>(() => getSavedRegions());
  const [analysisHistory, setAnalysisHistory] = useState<AnalysisHistoryItem[]>(() =>
    getAnalysisHistory()
  );
  const [realHistory, setRealHistory] = useState<RegionHistoryEntry[]>(() =>
    getRealHistoryEntries()
  );
  const [historyFilter, setHistoryFilter] = useState('');
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);

  useEffect(() => {
    fetchBrazilStates().then(setStates).catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedUf) {
      setCities([]);
      return;
    }
    setLoadingCities(true);
    fetchCitiesByState(selectedUf)
      .then((list) => setCities(list))
      .finally(() => setLoadingCities(false));
  }, [selectedUf]);

  useEffect(() => {
    if (!selectedCity) {
      setNeighborhoodSuggestions([]);
      return;
    }
    const cityObj = cities.find((c) => c.nome.toLowerCase() === selectedCity.toLowerCase());
    const timer = setTimeout(() => {
      fetchDistrictsAndNeighborhoods(
        cityObj?.id ?? null,
        selectedCity,
        selectedUf,
        neighborhoodInput
      ).then(setNeighborhoodSuggestions);
    }, 300);
    return () => clearTimeout(timer);
  }, [selectedCity, selectedUf, cities, neighborhoodInput]);

  function addNeighborhood(custom?: string) {
    const clean = (custom ?? neighborhoodInput).trim();
    if (!clean) return;
    if (!neighborhoods.some((b) => b.toLowerCase() === clean.toLowerCase())) {
      setNeighborhoods((prev) => [...prev, clean]);
    }
    setNeighborhoodInput('');
  }

  function removeNeighborhood(name: string) {
    setNeighborhoods((prev) => prev.filter((b) => b !== name));
  }

  function buildFinalList(): { cityLabel: string; list: string[] } {
    const cityLabel = selectedUf ? `${selectedCity} - ${selectedUf}` : selectedCity.trim();
    const typed = neighborhoodInput.trim();
    const list =
      neighborhoods.length > 0
        ? neighborhoods
        : typed
          ? [typed]
          : [selectedCity.trim()];
    return { cityLabel, list };
  }

  async function handleAnalyze(e?: React.FormEvent, forceRefresh = false) {
    e?.preventDefault();
    if (!selectedCity.trim()) {
      showToast('Selecione ou digite uma cidade primeiro.');
      return;
    }
    setLoading(true);
    try {
      const { cityLabel, list } = buildFinalList();
      const data = await analyzeDemand(
        {
          city: cityLabel,
          neighborhoods: list,
          scenario,
          lowDemandSeason,
          localEvent: localEvent.trim() || undefined,
        },
        forceRefresh
      );
      setResult(data);
      const currentHour = new Date().getHours();
      setSelectedHour(data.hourly[currentHour] ?? data.hourly[17]);
      setAnalysisHistory(getAnalysisHistory());
    } finally {
      setLoading(false);
    }
  }

  function handleSaveRegion() {
    if (!selectedCity.trim()) {
      showToast('Escolha uma cidade antes de salvar.');
      return;
    }
    const { cityLabel, list } = buildFinalList();
    const updated = saveRegionFavorite(cityLabel, list);
    setSavedRegions(updated);
    showToast('Região salva nos favoritos!');
  }

  function handleLoadRegion(reg: SavedRegion) {
    const parts = reg.city.split(' - ');
    if (parts.length === 2 && parts[1].length === 2) {
      setSelectedUf(parts[1]);
      setSelectedCity(parts[0]);
    } else {
      setSelectedCity(reg.city);
    }
    setNeighborhoods(reg.neighborhoods);
    setTab('radar');
    showToast(`Região "${reg.city}" carregada.`);
  }

  async function handleRecordRealHour(hour: number, actualLevel: DemandLevel) {
    if (!result) return;
    const updated = recordRealHourFeedback({
      city: result.city,
      neighborhoods: result.neighborhoods,
      scenario: result.scenario,
      lowDemandSeason: result.lowDemandSeason,
      hour,
      actualLevel,
    });
    setRealHistory(updated);
    showToast(
      `Horário ${hour.toString().padStart(2, '0')}h calibrado como "${LEVEL_STYLES[actualLevel].label}"!`
    );
    const refreshed = await analyzeDemand(
      {
        city: result.city,
        neighborhoods: result.neighborhoods,
        scenario: result.scenario,
        lowDemandSeason: result.lowDemandSeason,
        localEvent: localEvent.trim() || undefined,
      },
      true
    );
    setResult(refreshed);
    setSelectedHour(refreshed.hourly[hour]);
    setAnalysisHistory(getAnalysisHistory());
  }

  function showToast(msg: string) {
    setFeedbackToast(msg);
    setTimeout(() => setFeedbackToast(null), 3000);
  }

  const nowGuidance = useMemo(
    () => (result ? buildNowGuidance(result.hourly) : null),
    [result]
  );

  const filteredAnalysisHistory = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    if (!q) return analysisHistory;
    return analysisHistory.filter(
      (item) =>
        item.city.toLowerCase().includes(q) ||
        item.neighborhoods.some((b) => b.toLowerCase().includes(q)) ||
        SCENARIO_LABELS[item.scenario].toLowerCase().includes(q)
    );
  }, [analysisHistory, historyFilter]);

  const filteredRealHistory = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    if (!q) return realHistory;
    return realHistory.filter(
      (item) =>
        item.city.toLowerCase().includes(q) ||
        item.neighborhoods.some((b) => b.toLowerCase().includes(q))
    );
  }, [realHistory, historyFilter]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0A192F] pb-14">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-2.5">
          <img
            src="/logo-turnocerto.png"
            alt="TurnoCerto — Radar de Horários"
            className="h-10 sm:h-11 w-auto object-contain"
          />

          <nav className="flex rounded-2xl bg-slate-100 p-1 border border-slate-200/70">
            <button
              type="button"
              onClick={() => setTab('radar')}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                tab === 'radar'
                  ? 'bg-[#00C86B] text-white shadow-sm'
                  : 'text-[#5A6B7C] hover:text-[#0A192F]'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              Radar
            </button>
            <button
              type="button"
              onClick={() => setTab('historico')}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                tab === 'historico'
                  ? 'bg-[#00C86B] text-white shadow-sm'
                  : 'text-[#5A6B7C] hover:text-[#0A192F]'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Histórico
            </button>
          </nav>
        </div>
      </header>

      {feedbackToast && (
        <div className="fixed bottom-4 right-4 z-50 rounded-2xl border border-[#00C86B]/30 bg-[#0A192F] px-4 py-2.5 text-sm font-semibold text-[#00C86B] shadow-xl">
          {feedbackToast}
        </div>
      )}

      <main className="mx-auto max-w-4xl px-4 pt-5 space-y-5">
        {tab === 'radar' ? (
          <>
            {savedRegions.length > 0 && (
              <section className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#5A6B7C]">
                  Regiões Salvas
                </p>
                <div className="flex flex-wrap gap-2">
                  {savedRegions.map((reg) => (
                    <div
                      key={reg.id}
                      className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadRegion(reg)}
                        className="font-semibold text-[#0A192F] hover:text-[#0E9F6E]"
                      >
                        {reg.neighborhoods.join(', ')} • {reg.city}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSavedRegions(removeSavedRegion(reg.id))}
                        className="text-[#5A6B7C] hover:text-rose-500"
                        title="Remover favorito"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Filtro Rápido com Estado, Cidade completa (IBGE) e Bairros */}
            <form
              onSubmit={(e) => handleAnalyze(e, false)}
              className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-6 space-y-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h1 className="text-lg sm:text-xl font-extrabold text-[#0A192F] flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#00C86B]/15 text-[#0E9F6E]">
                      <MapPin className="h-4 w-4" />
                    </span>
                    Escolha a Região para Analisar
                  </h1>
                  <p className="text-xs font-semibold text-[#0E9F6E] mt-1">
                    Período detectado hoje: {autoPeriod.periodLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSaveRegion}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-bold text-[#0A192F] hover:border-[#00C86B] hover:text-[#0E9F6E] transition"
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  Salvar Região
                </button>
              </div>

              {/* Estado + Cidade (lista completa IBGE) */}
              <div className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-xs font-bold text-[#5A6B7C]">Estado (UF)</label>
                  <select
                    value={selectedUf}
                    onChange={(e) => {
                      setSelectedUf(e.target.value);
                      setSelectedCity('');
                      setNeighborhoods([]);
                    }}
                    className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-3 text-sm font-medium text-[#0A192F] focus:border-[#00C86B] focus:bg-white focus:outline-none"
                  >
                    <option value="">Selecione o estado...</option>
                    {states.map((st) => (
                      <option key={st.id} value={st.sigla}>
                        {st.sigla} — {st.nome}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-8">
                  <label className="mb-1 block text-xs font-bold text-[#5A6B7C]">
                    Cidade {loadingCities ? '(carregando lista...)' : ''}
                  </label>
                  <input
                    type="text"
                    list="ibge-cities-list"
                    value={selectedCity}
                    onChange={(e) => setSelectedCity(e.target.value)}
                    placeholder={
                      selectedUf
                        ? 'Digite ou selecione a cidade na lista...'
                        : 'Escolha o estado ou digite sua cidade...'
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 text-sm font-medium text-[#0A192F] placeholder-[#5A6B7C]/70 focus:border-[#00C86B] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00C86B]/20"
                    required
                  />
                  <datalist id="ibge-cities-list">
                    {cities.map((c) => (
                      <option key={c.id} value={c.nome} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Bairro + botão principal */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#5A6B7C]">
                  Bairro(s) da região (opcional — deixe em branco para cidade toda)
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex flex-1 gap-2">
                    <input
                      type="text"
                      value={neighborhoodInput}
                      onFocus={() => setShowNeighborhoodDropdown(true)}
                      onBlur={() => setTimeout(() => setShowNeighborhoodDropdown(false), 180)}
                      onChange={(e) => {
                        setNeighborhoodInput(e.target.value);
                        setShowNeighborhoodDropdown(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addNeighborhood();
                          setShowNeighborhoodDropdown(false);
                        }
                      }}
                      placeholder="Digite um bairro (ex: Vila São Pedro, Centro...)"
                      className="flex-1 rounded-2xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 text-sm font-medium text-[#0A192F] placeholder-[#5A6B7C]/70 focus:border-[#00C86B] focus:bg-white focus:outline-none"
                    />
                    {showNeighborhoodDropdown && neighborhoodSuggestions.length > 0 && (
                      <div className="absolute left-0 right-14 top-full z-40 mt-1 max-h-52 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lg">
                        {neighborhoodSuggestions
                          .filter(
                            (s) =>
                              !neighborhoodInput.trim() ||
                              s.toLowerCase().includes(neighborhoodInput.trim().toLowerCase())
                          )
                          .slice(0, 12)
                          .map((s) => (
                            <button
                              key={s}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                addNeighborhood(s);
                                setShowNeighborhoodDropdown(false);
                              }}
                              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#0A192F] hover:bg-emerald-50 hover:text-[#0E9F6E]"
                            >
                              <span>{s}</span>
                              <Plus className="h-3.5 w-3.5 text-[#0E9F6E]" />
                            </button>
                          ))}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        addNeighborhood();
                        setShowNeighborhoodDropdown(false);
                      }}
                      className="flex items-center justify-center rounded-2xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 text-[#0E9F6E] font-bold hover:border-[#00C86B] hover:bg-emerald-50 transition"
                      title="Adicionar bairro à lista"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="flex items-center justify-center gap-2 rounded-2xl bg-[#00C86B] px-6 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-[#0E9F6E] transition disabled:opacity-60 shrink-0"
                  >
                    <Sparkles className="h-4 w-4" />
                    {loading ? 'Analisando...' : 'Ver Melhores Horários'}
                  </button>
                </div>

                {neighborhoods.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {neighborhoods.map((b) => (
                      <span
                        key={b}
                        className="inline-flex items-center gap-1 rounded-full border border-[#00C86B]/30 bg-emerald-50 px-3 py-1 text-xs font-semibold text-[#0E9F6E]"
                      >
                        {b}
                        <button type="button" onClick={() => removeNeighborhood(b)}>
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-[#5A6B7C] hover:text-[#0A192F] transition"
                >
                  {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  {showAdvanced
                    ? 'Ocultar ajustes do dia'
                    : 'Ajustar cenário do dia, baixa demanda ou evento (opcional)'}
                </button>

                {showAdvanced && (
                  <div className="mt-3.5 pt-3.5 border-t border-slate-100 space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-bold text-[#5A6B7C]">
                          Cenário do dia
                        </label>
                        <select
                          value={scenario}
                          onChange={(e) => setScenario(e.target.value as DayScenario)}
                          className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2.5 text-sm font-medium text-[#0A192F] focus:border-[#00C86B] focus:outline-none"
                        >
                          {Object.entries(SCENARIO_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        type="button"
                        onClick={() => setLowDemandSeason((v) => !v)}
                        className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                          lowDemandSeason
                            ? 'border-[#FFA000]/50 bg-amber-50 text-[#B45309]'
                            : 'border-slate-200 bg-[#F8FAFC] text-[#5A6B7C]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <TrendingDown className="h-4 w-4 shrink-0" />
                          <div>
                            <p className="text-xs font-bold">Modo Baixa Demanda</p>
                            <p className="text-[11px] opacity-80">Pós-festas / férias</p>
                          </div>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                            lowDemandSeason ? 'bg-[#FFA000] text-white' : 'bg-slate-200 text-[#5A6B7C]'
                          }`}
                        >
                          {lowDemandSeason ? 'Ativo' : 'Off'}
                        </span>
                      </button>
                    </div>

                    <input
                      type="text"
                      value={localEvent}
                      onChange={(e) => setLocalEvent(e.target.value)}
                      placeholder="Evento ou observação local (ex: show, chuva forte, comércio fecha cedo)"
                      className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2.5 text-sm text-[#0A192F] placeholder-[#5A6B7C]/70 focus:border-[#00C86B] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </form>

            {result && nowGuidance && (
              <div className="space-y-5">
                {/* NOVO CARD: Como está AGORA + A partir de que horas melhora */}
                <section className={`rounded-3xl border p-5 shadow-sm space-y-2 ${LEVEL_STYLES[nowGuidance.nowSlot.level].nowBg}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0A192F]">
                      <Zap className="h-4 w-4 text-[#00C86B]" />
                      Leitura do Momento
                    </span>
                    <span className={`rounded-full border px-3 py-0.5 text-xs font-extrabold ${LEVEL_STYLES[nowGuidance.nowSlot.level].badge}`}>
                      {LEVEL_STYLES[nowGuidance.nowSlot.level].label} agora
                    </span>
                  </div>
                  <p className="text-lg sm:text-xl font-extrabold text-[#0A192F]">
                    {nowGuidance.headline}
                  </p>
                  <p className="text-xs sm:text-sm font-semibold text-[#5A6B7C]">
                    {nowGuidance.subline}
                  </p>
                </section>

                <div className="flex items-start gap-2.5 rounded-2xl border border-[#FFA000]/35 bg-amber-50/80 p-3.5 text-xs text-[#92400E]">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#FFA000] mt-0.5" />
                  <p>
                    Expectativa estimada com base em padrões regionais, calendário do período,
                    clima e seu histórico. Não representa dados oficiais em tempo real de 99 ou
                    Uber.
                  </p>
                </div>

                {/* Resumo Principal */}
                <section className="rounded-3xl border border-[#00C86B]/30 bg-white p-5 space-y-2.5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#0E9F6E]">
                      {result.neighborhoods.join(', ')} • {result.city}
                    </span>
                    <span className="rounded-full bg-[#F8FAFC] px-3 py-0.5 text-[11px] font-semibold text-[#5A6B7C] border border-slate-200">
                      {result.source === 'ia_gemini' ? 'IA + Clima Real' : 'Motor Regional + Clima'}
                    </span>
                  </div>
                  <p className="text-base sm:text-lg font-extrabold text-[#0A192F]">
                    {result.goldenSummary}
                  </p>
                  {result.realPolesSummary && (
                    <p className="flex items-start gap-1.5 text-xs font-medium text-[#0E9F6E]">
                      <Compass className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{result.realPolesSummary}</span>
                    </p>
                  )}
                  {result.weatherSummary && (
                    <p className="flex items-center gap-1.5 text-xs font-medium text-sky-700">
                      <CloudRain className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                      {result.weatherSummary}
                    </p>
                  )}
                </section>

                {/* Grade Hora a Hora */}
                <section className="rounded-3xl border border-slate-200/90 bg-white p-5 space-y-3.5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-extrabold text-[#0A192F]">
                      Previsão Hora a Hora (toque na hora para detalhes)
                    </h2>
                    <div className="flex items-center gap-3 text-[11px] font-semibold text-[#5A6B7C]">
                      <span className="flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#00C86B]" /> Alta
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#FFA000]" /> Moderada
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-full bg-slate-300" /> Baixa
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
                    {result.hourly.map((slot) => {
                      const st = LEVEL_STYLES[slot.level];
                      const isSel = selectedHour?.hour === slot.hour;
                      return (
                        <button
                          key={slot.hour}
                          type="button"
                          onClick={() => setSelectedHour(slot)}
                          className={`flex flex-col items-center rounded-xl border p-1.5 transition ${
                            isSel
                              ? 'border-[#0A192F] bg-slate-50 ring-2 ring-[#0A192F]/15'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <span className="text-[11px] font-bold text-[#0A192F]">{slot.label}</span>
                          <span className={`mt-1 h-2 w-full rounded-full ${st.bar}`} />
                          {slot.fromRealHistory && (
                            <span className="mt-0.5 text-[9px] text-[#0E9F6E] font-extrabold">REAL</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {selectedHour && (
                    <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-extrabold text-[#0A192F]">
                            {selectedHour.label}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                              LEVEL_STYLES[selectedHour.level].badge
                            }`}
                          >
                            Demanda {LEVEL_STYLES[selectedHour.level].label}
                          </span>
                          {selectedHour.weatherNote && (
                            <span className="text-xs font-semibold text-sky-700">
                              • {selectedHour.weatherNote}
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-semibold text-[#5A6B7C]">
                          Score {selectedHour.score}/100
                        </span>
                      </div>

                      <p className="text-xs sm:text-sm text-[#0A192F]">{selectedHour.reason}</p>
                      <p className="text-xs font-bold text-[#0E9F6E]">Dica: {selectedHour.tip}</p>

                      <div className="pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[#5A6B7C]">
                          Como foi esse horário na prática? (salva no histórico):
                        </span>
                        <div className="flex gap-1.5">
                          {(['alta', 'moderada', 'baixa'] as DemandLevel[]).map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => handleRecordRealHour(selectedHour.hour, lvl)}
                              className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition hover:opacity-85 ${LEVEL_STYLES[lvl].badge}`}
                            >
                              Foi {LEVEL_STYLES[lvl].label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </section>

                {/* Janelas */}
                <section className="grid gap-3 sm:grid-cols-2">
                  {result.windows.map((w) => {
                    const st = LEVEL_STYLES[w.level];
                    return (
                      <div
                        key={w.range}
                        className={`rounded-2xl border bg-white p-4 space-y-2 shadow-sm ${st.border}`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-base font-extrabold text-[#0A192F]">{w.range}</span>
                          <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${st.badge}`}>
                            {st.label}
                          </span>
                        </div>
                        <p className="text-xs text-[#5A6B7C]">{w.reason}</p>
                        <p className="text-xs font-bold text-[#0E9F6E]">
                          Posicionamento: {w.positioningTip}
                        </p>
                      </div>
                    );
                  })}
                </section>

                {/* Resumo estratégico dos bairros */}
                <section className="rounded-3xl border border-slate-200/90 bg-white p-5 space-y-3 shadow-sm">
                  <h2 className="text-sm font-extrabold text-[#0A192F]">Estratégia por Bairro</h2>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {result.neighborhoodInsights.map((b) => (
                      <div
                        key={b.neighborhood}
                        className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-extrabold text-[#0A192F]">
                            {b.neighborhood}
                          </span>
                          <span className="rounded-full bg-[#00C86B]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#0E9F6E]">
                            {b.bestPeriod}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#5A6B7C] font-semibold">{b.profile}</p>
                        <p className="text-xs text-[#0A192F]">{b.tip}</p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}
          </>
        ) : (
          <div className="space-y-5">
            <section className="rounded-3xl border border-slate-200/90 bg-white p-5 space-y-3 shadow-sm">
              <h2 className="text-base font-extrabold text-[#0A192F] flex items-center gap-2">
                <History className="h-5 w-5 text-[#0E9F6E]" />
                Histórico de Melhores Horários por Região
              </h2>
              <div className="relative">
                <Search className="absolute left-3.5 top-3 h-4 w-4 text-[#5A6B7C]" />
                <input
                  type="text"
                  value={historyFilter}
                  onChange={(e) => setHistoryFilter(e.target.value)}
                  placeholder="Filtrar por cidade, bairro ou cenário..."
                  className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] pl-10 pr-4 py-2.5 text-sm text-[#0A192F] placeholder-[#5A6B7C]/70 focus:border-[#00C86B] focus:bg-white focus:outline-none"
                />
              </div>
            </section>

            <section className="rounded-3xl border border-slate-200/90 bg-white p-5 space-y-3 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-[#0A192F]">
                  Registros Reais na Prática ({filteredRealHistory.length})
                </h3>
                {realHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      localStorage.removeItem('tc_real_history_v1');
                      setRealHistory([]);
                    }}
                    className="flex items-center gap-1 text-xs font-semibold text-rose-500 hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Limpar registros
                  </button>
                )}
              </div>

              {filteredRealHistory.length === 0 ? (
                <p className="text-xs text-[#5A6B7C]">
                  Nenhum registro real ainda. Na aba Radar, toque em qualquer hora e marque se foi
                  Alta, Moderada ou Baixa para ensinar o sistema sobre sua região.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {filteredRealHistory.map((item) => {
                    const st = LEVEL_STYLES[item.actualLevel];
                    return (
                      <div
                        key={item.id}
                        className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-xs font-extrabold text-[#0A192F]">
                            {item.city} • {item.hour.toString().padStart(2, '0')}h
                          </p>
                          <p className="text-[11px] text-[#5A6B7C]">
                            {SCENARIO_LABELS[item.scenario]}
                            {item.lowDemandSeason ? ' • Baixa Demanda' : ''}
                          </p>
                          <p className="text-[11px] text-[#5A6B7C]">
                            {item.neighborhoods.join(', ')}
                          </p>
                        </div>
                        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${st.badge}`}>
                          {st.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="rounded-3xl border border-slate-200/90 bg-white p-5 space-y-3 shadow-sm">
              <h3 className="text-sm font-extrabold text-[#0A192F] flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#0E9F6E]" />
                Regiões Estudadas Recentemente ({filteredAnalysisHistory.length})
              </h3>
              {filteredAnalysisHistory.length === 0 ? (
                <p className="text-xs text-[#5A6B7C]">
                  Suas consultas de regiões aparecerão aqui automaticamente.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {filteredAnalysisHistory.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <p className="text-sm font-extrabold text-[#0A192F]">
                          {item.neighborhoods.join(', ')}{' '}
                          <span className="text-xs font-medium text-[#5A6B7C]">
                            ({item.city} • {SCENARIO_LABELS[item.scenario]})
                          </span>
                        </p>
                        <p className="text-xs font-bold text-[#0E9F6E]">
                          Melhores janelas: {item.bestWindows.join(' • ')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const parts = item.city.split(' - ');
                          if (parts.length === 2 && parts[1].length === 2) {
                            setSelectedUf(parts[1]);
                            setSelectedCity(parts[0]);
                          } else {
                            setSelectedCity(item.city);
                          }
                          setNeighborhoods(item.neighborhoods);
                          setScenario(item.scenario);
                          setLowDemandSeason(item.lowDemandSeason);
                          setResult(item.result);
                          setTab('radar');
                        }}
                        className="rounded-xl border border-[#00C86B]/40 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-[#0E9F6E] hover:bg-[#00C86B] hover:text-white transition"
                      >
                        Abrir Análise
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

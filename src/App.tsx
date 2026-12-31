import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Calendar,
  Clock,
  CloudRain,
  History,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  TrendingDown,
  X,
} from 'lucide-react';
import {
  analyzeDemand,
  getAnalysisHistory,
  getRealHistoryEntries,
  getSavedRegions,
  recordRealHourFeedback,
  removeSavedRegion,
  saveRegionFavorite,
  SCENARIO_LABELS,
} from './services/demandAdvisor';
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
  { label: string; badge: string; bar: string; border: string; text: string }
> = {
  alta: {
    label: 'Alta',
    badge: 'bg-[#00C86B]/20 text-[#00C86B] border-[#00C86B]/40',
    bar: 'bg-[#00C86B]',
    border: 'border-[#00C86B]/40',
    text: 'text-[#00C86B]',
  },
  moderada: {
    label: 'Moderada',
    badge: 'bg-[#FFA000]/20 text-[#FFA000] border-[#FFA000]/40',
    bar: 'bg-[#FFA000]',
    border: 'border-[#FFA000]/40',
    text: 'text-[#FFA000]',
  },
  baixa: {
    label: 'Baixa',
    badge: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
    bar: 'bg-slate-600',
    border: 'border-slate-700',
    text: 'text-rose-400',
  },
};

export default function App() {
  const [tab, setTab] = useState<'radar' | 'historico'>('radar');

  const [city, setCity] = useState('São Bernardo do Campo - ABC');
  const [neighborhoodInput, setNeighborhoodInput] = useState('');
  const [neighborhoods, setNeighborhoods] = useState<string[]>([
    'Centro',
    'Baeta Neves',
    'Jardim do Mar',
    'Rudge Ramos',
  ]);
  const [scenario, setScenario] = useState<DayScenario>('dia_util');
  const [lowDemandSeason, setLowDemandSeason] = useState<boolean>(true);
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

  function addNeighborhood() {
    const clean = neighborhoodInput.trim();
    if (!clean) return;
    if (!neighborhoods.some((b) => b.toLowerCase() === clean.toLowerCase())) {
      setNeighborhoods((prev) => [...prev, clean]);
    }
    setNeighborhoodInput('');
  }

  function removeNeighborhood(name: string) {
    setNeighborhoods((prev) => prev.filter((b) => b !== name));
  }

  async function handleAnalyze(e?: React.FormEvent, forceRefresh = false) {
    e?.preventDefault();
    if (!city.trim()) return;
    setLoading(true);
    try {
      const data = await analyzeDemand(
        {
          city: city.trim(),
          neighborhoods,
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
    if (!city.trim()) return;
    const updated = saveRegionFavorite(city, neighborhoods);
    setSavedRegions(updated);
    showToast('Região salva nos favoritos!');
  }

  function handleLoadRegion(reg: SavedRegion) {
    setCity(reg.city);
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
    // Re-analisa usando o histórico real recém-salvo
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
    <div className="min-h-screen bg-[#0F172A] text-slate-100 pb-14">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0A192F]/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-white px-2.5 py-1 shadow-sm">
              <img
                src="/logo-turnocerto.png"
                alt="TurnoCerto — Radar de Horários"
                className="h-9 w-auto object-contain"
              />
            </div>
          </div>

          <nav className="flex rounded-xl bg-[#1E293B] p-1 border border-slate-700/70">
            <button
              type="button"
              onClick={() => setTab('radar')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'radar'
                  ? 'bg-[#00C86B] text-[#0A192F]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              Radar
            </button>
            <button
              type="button"
              onClick={() => setTab('historico')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'historico'
                  ? 'bg-[#00C86B] text-[#0A192F]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Histórico
            </button>
          </nav>
        </div>
      </header>

      {feedbackToast && (
        <div className="fixed bottom-4 right-4 z-50 rounded-xl border border-[#00C86B]/50 bg-[#0A192F] px-4 py-2.5 text-sm font-medium text-[#00C86B] shadow-xl">
          {feedbackToast}
        </div>
      )}

      <main className="mx-auto max-w-4xl px-4 pt-5 space-y-5">
        {tab === 'radar' ? (
          <>
            {/* Favoritos rápidos */}
            {savedRegions.length > 0 && (
              <section className="rounded-2xl border border-slate-800 bg-[#1E293B]/70 p-3.5">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#5A6B7C]">
                  Regiões Salvas
                </p>
                <div className="flex flex-wrap gap-2">
                  {savedRegions.map((reg) => (
                    <div
                      key={reg.id}
                      className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0F172A] px-2.5 py-1.5 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadRegion(reg)}
                        className="font-medium text-slate-200 hover:text-[#00C86B]"
                      >
                        {reg.city} ({reg.neighborhoods.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setSavedRegions(removeSavedRegion(reg.id))}
                        className="text-slate-500 hover:text-rose-400"
                        title="Remover favorito"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Formulário de Pesquisa */}
            <form
              onSubmit={(e) => handleAnalyze(e, false)}
              className="rounded-2xl border border-slate-800 bg-[#1E293B] p-4 sm:p-5 space-y-4 shadow-lg"
            >
              <div className="flex items-center justify-between gap-2">
                <h1 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                  <MapPin className="h-5 w-5 text-[#00C86B]" />
                  Estudar Região e Melhores Horários
                </h1>
                <button
                  type="button"
                  onClick={handleSaveRegion}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-[#00C86B] hover:text-[#00C86B] transition"
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  Salvar Região
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Cidade / Região principal
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Ex: São Bernardo do Campo - ABC"
                    className="w-full rounded-xl border border-slate-700 bg-[#0F172A] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-[#00C86B] focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Cenário do dia
                  </label>
                  <select
                    value={scenario}
                    onChange={(e) => setScenario(e.target.value as DayScenario)}
                    className="w-full rounded-xl border border-slate-700 bg-[#0F172A] px-3.5 py-2.5 text-sm text-white focus:border-[#00C86B] focus:outline-none"
                  >
                    {Object.entries(SCENARIO_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Bairros chips */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Bairros ao redor (digite e aperte Enter ou "+")
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={neighborhoodInput}
                    onChange={(e) => setNeighborhoodInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addNeighborhood();
                      }
                    }}
                    placeholder="Ex: Baeta Neves, Centro, Rudge Ramos..."
                    className="flex-1 rounded-xl border border-slate-700 bg-[#0F172A] px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-[#00C86B] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addNeighborhood}
                    className="flex items-center justify-center rounded-xl bg-[#0E9F6E] px-3.5 py-2 text-white hover:bg-[#00C86B] hover:text-[#0A192F] transition"
                    aria-label="Adicionar bairro"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                {neighborhoods.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {neighborhoods.map((b) => (
                      <span
                        key={b}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#00C86B]/30 bg-[#00C86B]/10 px-3 py-1 text-xs font-medium text-[#00C86B]"
                      >
                        {b}
                        <button
                          type="button"
                          onClick={() => removeNeighborhood(b)}
                          className="hover:text-white"
                          aria-label={`Remover ${b}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Modo Baixa Demanda + Evento */}
              <div className="grid gap-3 sm:grid-cols-2 items-center">
                <button
                  type="button"
                  onClick={() => setLowDemandSeason((v) => !v)}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                    lowDemandSeason
                      ? 'border-[#FFA000]/60 bg-[#FFA000]/10 text-[#FFA000]'
                      : 'border-slate-700 bg-[#0F172A] text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <TrendingDown className="h-4 w-4 shrink-0" />
                    <div>
                      <p className="text-xs font-bold">Período de Baixa Demanda</p>
                      <p className="text-[11px] opacity-80">
                        Semana fraca / pós-festas (evita rodar vazio)
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      lowDemandSeason ? 'bg-[#FFA000] text-[#0A192F]' : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {lowDemandSeason ? 'Ativo' : 'Off'}
                  </span>
                </button>

                <div>
                  <input
                    type="text"
                    value={localEvent}
                    onChange={(e) => setLocalEvent(e.target.value)}
                    placeholder="Evento ou obs. local (ex: show, chuva, comércio fecha cedo)"
                    className="w-full rounded-xl border border-slate-700 bg-[#0F172A] px-3.5 py-3 text-sm text-white placeholder-slate-500 focus:border-[#00C86B] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#00C86B] px-5 py-3 text-sm font-bold text-[#0A192F] hover:bg-[#0E9F6E] hover:text-white transition disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                {loading ? 'Analisando região e clima...' : 'Analisar Melhores Horários'}
              </button>
            </form>

            {/* Resultados */}
            {result && (
              <div className="space-y-5">
                {/* Aviso de transparência fixo */}
                <div className="flex items-start gap-2.5 rounded-2xl border border-[#FFA000]/30 bg-[#FFA000]/10 p-3.5 text-xs text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#FFA000] mt-0.5" />
                  <p>
                    Expectativa estimada com base em padrões regionais e perfil do dia. Não
                    representa dados em tempo real nem garantia oficial de aplicativos como 99 ou
                    Uber.
                  </p>
                </div>

                {/* Resumo de Ouro + Clima */}
                <section className="rounded-2xl border border-[#00C86B]/30 bg-[#1E293B] p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#00C86B]">
                      {result.city} • {SCENARIO_LABELS[result.scenario]}
                    </span>
                    <span className="rounded-full bg-[#0F172A] px-2.5 py-0.5 text-[11px] text-slate-300 border border-slate-700">
                      {result.source === 'ia_gemini' ? 'IA Gemini + Clima' : 'Motor Local + Clima'}
                    </span>
                  </div>
                  <p className="text-sm sm:text-base font-bold text-white">{result.goldenSummary}</p>
                  {result.weatherSummary && (
                    <p className="flex items-center gap-1.5 text-xs text-sky-300">
                      <CloudRain className="h-3.5 w-3.5 shrink-0" />
                      {result.weatherSummary}
                    </p>
                  )}
                </section>

                {/* Grade Hora a Hora (00h–23h) */}
                <section className="rounded-2xl border border-slate-800 bg-[#1E293B] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-white">
                      Previsão Hora a Hora (toque na hora para detalhes e calibração)
                    </h2>
                    <div className="flex items-center gap-3 text-[11px] text-slate-300">
                      <span className="flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#00C86B]" /> Alta
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#FFA000]" /> Moderada
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="h-2.5 w-2.5 rounded-full bg-slate-600" /> Baixa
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
                              ? 'border-white bg-[#0A192F] ring-1 ring-white/40'
                              : 'border-slate-700/80 bg-[#0F172A] hover:border-slate-500'
                          }`}
                        >
                          <span className="text-[11px] font-bold text-slate-200">{slot.label}</span>
                          <span className={`mt-1 h-2 w-full rounded-full ${st.bar}`} />
                          {slot.fromRealHistory && (
                            <span className="mt-0.5 text-[9px] text-[#00C86B] font-bold">REAL</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {selectedHour && (
                    <div className="rounded-xl border border-slate-700 bg-[#0F172A] p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-base font-extrabold text-white">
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
                            <span className="text-xs text-sky-300">• {selectedHour.weatherNote}</span>
                          )}
                        </div>
                        <span className="text-xs text-[#5A6B7C]">Score {selectedHour.score}/100</span>
                      </div>

                      <p className="text-xs sm:text-sm text-slate-200">{selectedHour.reason}</p>
                      <p className="text-xs text-[#00C86B] font-medium">
                        Dica: {selectedHour.tip}
                      </p>

                      {/* Calibração rápida pelo motorista */}
                      <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-400">
                          Como foi esse horário na prática? (salva no seu histórico da região):
                        </span>
                        <div className="flex gap-1.5">
                          {(['alta', 'moderada', 'baixa'] as DemandLevel[]).map((lvl) => (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() => handleRecordRealHour(selectedHour.hour, lvl)}
                              className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition hover:opacity-90 ${LEVEL_STYLES[lvl].badge}`}
                            >
                              Foi {LEVEL_STYLES[lvl].label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </section>

                {/* Linha do tempo por janelas */}
                <section className="grid gap-3 sm:grid-cols-2">
                  {result.windows.map((w) => {
                    const st = LEVEL_STYLES[w.level];
                    return (
                      <div
                        key={w.range}
                        className={`rounded-2xl border bg-[#1E293B] p-4 space-y-2 ${st.border}`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-base font-extrabold text-white">{w.range}</span>
                          <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${st.badge}`}>
                            {st.label}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300">{w.reason}</p>
                        <p className="text-xs font-medium text-[#00C86B]">
                          Posicionamento: {w.positioningTip}
                        </p>
                      </div>
                    );
                  })}
                </section>

                {/* Resumo estratégico dos bairros */}
                <section className="rounded-2xl border border-slate-800 bg-[#1E293B] p-4 space-y-3">
                  <h2 className="text-sm font-bold text-white">
                    Estratégia por Bairro Informado
                  </h2>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {result.neighborhoodInsights.map((b) => (
                      <div
                        key={b.neighborhood}
                        className="rounded-xl border border-slate-700/80 bg-[#0F172A] p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-white">{b.neighborhood}</span>
                          <span className="rounded-full bg-[#0E9F6E]/20 px-2 py-0.5 text-[10px] font-bold text-[#00C86B]">
                            {b.bestPeriod}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#5A6B7C] font-medium">{b.profile}</p>
                        <p className="text-xs text-slate-300">{b.tip}</p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}
          </>
        ) : (
          /* Aba Histórico por Região */
          <div className="space-y-5">
            <section className="rounded-2xl border border-slate-800 bg-[#1E293B] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <History className="h-5 w-5 text-[#00C86B]" />
                  Histórico de Melhores Horários por Região
                </h2>
              </div>
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={historyFilter}
                  onChange={(e) => setHistoryFilter(e.target.value)}
                  placeholder="Filtrar por cidade, bairro ou cenário..."
                  className="w-full rounded-xl border border-slate-700 bg-[#0F172A] pl-9 pr-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-[#00C86B] focus:outline-none"
                />
              </div>
            </section>

            {/* Calibrações reais por hora */}
            <section className="rounded-2xl border border-slate-800 bg-[#1E293B] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">
                  Registros Reais na Prática ({filteredRealHistory.length})
                </h3>
                {realHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      localStorage.removeItem('tc_real_history_v1');
                      setRealHistory([]);
                    }}
                    className="flex items-center gap-1 text-xs text-rose-400 hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Limpar registros
                  </button>
                )}
              </div>

              {filteredRealHistory.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Nenhum registro real ainda. Na aba Radar, toque em qualquer hora (ex: 18h) e
                  marque se foi Alta, Moderada ou Baixa para ensinar o sistema sobre sua região.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {filteredRealHistory.map((item) => {
                    const st = LEVEL_STYLES[item.actualLevel];
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-slate-700 bg-[#0F172A] p-3 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-xs font-bold text-white">
                            {item.city} • {item.hour.toString().padStart(2, '0')}h
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {SCENARIO_LABELS[item.scenario]}
                            {item.lowDemandSeason ? ' • Baixa Demanda' : ''}
                          </p>
                          <p className="text-[11px] text-slate-500">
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

            {/* Análises consultadas */}
            <section className="rounded-2xl border border-slate-800 bg-[#1E293B] p-4 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#00C86B]" />
                Regiões Estudadas Recentemente ({filteredAnalysisHistory.length})
              </h3>
              {filteredAnalysisHistory.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Suas consultas de regiões aparecerão aqui automaticamente.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {filteredAnalysisHistory.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-700 bg-[#0F172A] p-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-white">
                          {item.city}{' '}
                          <span className="text-xs font-normal text-slate-400">
                            ({SCENARIO_LABELS[item.scenario]})
                          </span>
                        </p>
                        <p className="text-xs text-slate-400">{item.neighborhoods.join(', ')}</p>
                        <p className="text-xs text-[#00C86B] font-semibold">
                          Melhores janelas: {item.bestWindows.join(' • ')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCity(item.city);
                          setNeighborhoods(item.neighborhoods);
                          setScenario(item.scenario);
                          setLowDemandSeason(item.lowDemandSeason);
                          setResult(item.result);
                          setTab('radar');
                        }}
                        className="rounded-xl border border-[#00C86B]/40 bg-[#00C86B]/10 px-3 py-1.5 text-xs font-bold text-[#00C86B] hover:bg-[#00C86B] hover:text-[#0A192F] transition"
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

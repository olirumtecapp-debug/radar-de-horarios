import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudRain,
  Compass,
  Download,
  History,
  Layers,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  TrendingDown,
  X,
  Zap,
} from 'lucide-react';
import {
  analyzeMultiRegions,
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
  DemandLevel,
  HourlySlot,
  MultiRegionComparison,
  RegionHistoryEntry,
  RegionTarget,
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

function formatTargetLabel(t: RegionTarget): string {
  const cityShort = t.uf ? `${t.city} (${t.uf})` : t.city;
  if (t.neighborhood.toLowerCase() === t.city.toLowerCase()) {
    return `${t.city}${t.uf ? ` - ${t.uf}` : ''}`;
  }
  return `${t.neighborhood} • ${cityShort}`;
}

export default function App() {
  const autoPeriod = useMemo(() => detectCurrentBrazilPeriod(), []);
  const [tab, setTab] = useState<'radar' | 'historico'>('radar');

  const [states, setStates] = useState<BrazilState[]>([]);
  const [selectedUf, setSelectedUf] = useState<string>('');
  const [cities, setCities] = useState<BrazilCity[]>([]);
  const [selectedCity, setSelectedCity] = useState<string>('');
  const [loadingCities, setLoadingCities] = useState(false);

  const [neighborhoodInput, setNeighborhoodInput] = useState('');
  const [neighborhoodSuggestions, setNeighborhoodSuggestions] = useState<string[]>([]);
  const [showNeighborhoodDropdown, setShowNeighborhoodDropdown] = useState(false);

  // Lista multi-município e multi-bairro
  const [targets, setTargets] = useState<RegionTarget[]>([]);

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [scenario, setScenario] = useState<DayScenario>(autoPeriod.scenario);
  const [lowDemandSeason, setLowDemandSeason] = useState<boolean>(autoPeriod.lowDemandSeason);
  const [localEvent, setLocalEvent] = useState('');

  const [loading, setLoading] = useState(false);
  const [comparison, setComparison] = useState<MultiRegionComparison | null>(null);
  const [activeTargetId, setActiveTargetId] = useState<string | null>(null);
  const [showComparisonModal, setShowComparisonModal] = useState(false);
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
  const [installPromptEvent, setInstallPromptEvent] = useState<any>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [showInstallHelp, setShowInstallHelp] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true;
    setIsStandalone(standalone);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    const onAppInstalled = () => {
      setInstallPromptEvent(null);
      setIsStandalone(true);
      showToast('TurnoCerto instalado no seu celular!');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  async function handleInstallClick() {
    if (installPromptEvent) {
      installPromptEvent.prompt();
      const choice = await installPromptEvent.userChoice;
      if (choice?.outcome === 'accepted') {
        setInstallPromptEvent(null);
      }
      return;
    }
    setShowInstallHelp(true);
  }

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

  function addTarget(customNeighborhood?: string) {
    const city = selectedCity.trim();
    if (!city) {
      showToast('Selecione ou digite uma cidade primeiro.');
      return;
    }
    const neighborhood = (customNeighborhood ?? neighborhoodInput).trim() || city;
    const key = `${selectedUf.toUpperCase()}::${city.toLowerCase()}::${neighborhood.toLowerCase()}`;
    if (
      targets.some(
        (t) => `${t.uf.toUpperCase()}::${t.city.toLowerCase()}::${t.neighborhood.toLowerCase()}` === key
      )
    ) {
      setNeighborhoodInput('');
      return;
    }
    const next: RegionTarget = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      uf: selectedUf.trim(),
      city,
      neighborhood,
    };
    setTargets((prev) => [...prev, next]);
    setNeighborhoodInput('');
  }

  function removeTarget(id: string) {
    setTargets((prev) => prev.filter((t) => t.id !== id));
  }

  function getEffectiveTargets(): RegionTarget[] {
    const city = selectedCity.trim();
    const typed = neighborhoodInput.trim();
    const list = [...targets];
    if (city && (typed || list.length === 0)) {
      const neighborhood = typed || city;
      const key = `${selectedUf.toUpperCase()}::${city.toLowerCase()}::${neighborhood.toLowerCase()}`;
      if (
        !list.some(
          (t) =>
            `${t.uf.toUpperCase()}::${t.city.toLowerCase()}::${t.neighborhood.toLowerCase()}` === key
        )
      ) {
        list.push({
          id: `inline_${Date.now()}`,
          uf: selectedUf.trim(),
          city,
          neighborhood,
        });
      }
    }
    return list;
  }

  async function runAnalysis(targetList: RegionTarget[], forceRefresh = false) {
    if (targetList.length === 0) {
      showToast('Adicione pelo menos uma cidade ou bairro.');
      return;
    }
    setLoading(true);
    try {
      const comp = await analyzeMultiRegions(
        targetList,
        {
          scenario,
          lowDemandSeason,
          localEvent: localEvent.trim() || undefined,
        },
        forceRefresh
      );
      setComparison(comp);
      const top = comp.results[0];
      setActiveTargetId(top?.target.id ?? null);
      const currentHour = new Date().getHours();
      setSelectedHour(top?.analysis.hourly[currentHour] ?? top?.analysis.hourly[17] ?? null);
      if (comp.results.length >= 2) {
        setShowComparisonModal(true);
      }
      setAnalysisHistory(getAnalysisHistory());
    } finally {
      setLoading(false);
    }
  }

  async function handleAnalyze(e?: React.FormEvent) {
    e?.preventDefault();
    const effective = getEffectiveTargets();
    if (effective.length === 0) {
      showToast('Selecione uma cidade ou adicione bairros primeiro.');
      return;
    }
    if (targets.length === 0 && effective.length > 0) {
      setTargets(effective);
      setNeighborhoodInput('');
    }
    await runAnalysis(effective, false);
  }

  function handleSaveRegion() {
    const effective = getEffectiveTargets();
    if (effective.length === 0) {
      showToast('Adicione pelo menos uma região antes de salvar.');
      return;
    }
    const uniqueCities = Array.from(new Set(effective.map((t) => `${t.city}${t.uf ? ` - ${t.uf}` : ''}`)));
    const updated = saveRegionFavorite(
      uniqueCities.join(' + '),
      effective.map((t) => t.neighborhood),
      effective
    );
    setSavedRegions(updated);
    showToast('Combo de regiões salvo nos favoritos!');
  }

  function handleLoadRegion(reg: SavedRegion) {
    if (reg.targets && reg.targets.length > 0) {
      setTargets(reg.targets);
      setSelectedUf(reg.targets[0].uf);
      setSelectedCity(reg.targets[0].city);
    } else {
      const parts = reg.city.split(' - ');
      const uf = parts.length === 2 && parts[1].length === 2 ? parts[1] : '';
      const city = uf ? parts[0] : reg.city;
      setSelectedUf(uf);
      setSelectedCity(city);
      setTargets(
        reg.neighborhoods.map((n, i) => ({
          id: `${Date.now()}_${i}`,
          uf,
          city,
          neighborhood: n,
        }))
      );
    }
    setTab('radar');
    showToast('Regiões carregadas!');
  }

  const activeResult = useMemo(() => {
    if (!comparison || comparison.results.length === 0) return null;
    return (
      comparison.results.find((r) => r.target.id === activeTargetId) ?? comparison.results[0]
    );
  }, [comparison, activeTargetId]);

  async function handleRecordRealHour(hour: number, actualLevel: DemandLevel) {
    if (!activeResult || !comparison) return;
    const updated = recordRealHourFeedback({
      city: activeResult.analysis.city,
      neighborhoods: activeResult.analysis.neighborhoods,
      scenario: activeResult.analysis.scenario,
      lowDemandSeason: activeResult.analysis.lowDemandSeason,
      hour,
      actualLevel,
    });
    setRealHistory(updated);
    showToast(
      `Horário ${hour.toString().padStart(2, '0')}h calibrado como "${LEVEL_STYLES[actualLevel].label}"!`
    );
    await runAnalysis(
      comparison.results.map((r) => r.target),
      true
    );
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
    <div className="min-h-screen w-full overflow-x-hidden bg-[#F8FAFC] text-[#0A192F] pb-14">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl flex-row items-center justify-between gap-1.5 sm:gap-3 px-2.5 sm:px-4 py-2.5">
          <img
            src="/logo-turnocerto.png"
            alt="TurnoCerto — Radar de Horários"
            className="h-8 sm:h-16 md:h-20 w-auto object-contain shrink-0"
          />

          <div className="flex items-center justify-end gap-1 sm:gap-2 shrink-0">
            {!isStandalone && (
              <button
                type="button"
                onClick={handleInstallClick}
                className="flex items-center gap-1 rounded-xl border border-[#00C86B]/40 bg-emerald-50 px-2 sm:px-3 py-1 sm:py-1.5 text-[10px] sm:text-xs font-extrabold text-[#0E9F6E] hover:bg-[#00C86B] hover:text-white transition"
                title="Instalar TurnoCerto no celular"
              >
                <Download className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                <span className="hidden sm:inline">Instalar App</span>
                <span className="sm:hidden">Instalar</span>
              </button>
            )}

            <nav className="flex rounded-xl sm:rounded-2xl bg-slate-100 p-0.5 sm:p-1 border border-slate-200/70">
              <button
                type="button"
                onClick={() => setTab('radar')}
                className={`flex items-center gap-1 rounded-lg sm:rounded-xl px-2 sm:px-3.5 py-1 sm:py-1.5 text-[11px] sm:text-xs font-bold transition ${
                  tab === 'radar'
                    ? 'bg-[#00C86B] text-white shadow-sm'
                    : 'text-[#5A6B7C] hover:text-[#0A192F]'
                }`}
              >
                <Clock className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                Radar
              </button>
              <button
                type="button"
                onClick={() => setTab('historico')}
                className={`flex items-center gap-1 rounded-lg sm:rounded-xl px-2 sm:px-3.5 py-1 sm:py-1.5 text-[11px] sm:text-xs font-bold transition ${
                  tab === 'historico'
                    ? 'bg-[#00C86B] text-white shadow-sm'
                    : 'text-[#5A6B7C] hover:text-[#0A192F]'
                }`}
              >
                <History className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                Histórico
              </button>
            </nav>
          </div>
        </div>
      </header>

      {feedbackToast && (
        <div className="fixed bottom-4 right-4 z-50 rounded-2xl border border-[#00C86B]/30 bg-[#0A192F] px-4 py-2.5 text-sm font-semibold text-[#00C86B] shadow-xl">
          {feedbackToast}
        </div>
      )}

      {showInstallHelp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A192F]/50 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img src="/icon-192.png" alt="Ícone TurnoCerto" className="h-10 w-10 rounded-xl border border-slate-200" />
                <div>
                  <h3 className="text-sm font-extrabold text-[#0A192F]">Instalar TurnoCerto</h3>
                  <p className="text-[11px] text-[#5A6B7C]">Abre em tela cheia como app</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallHelp(false)}
                className="rounded-xl bg-slate-100 p-1.5 text-[#5A6B7C]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200 p-3.5 text-xs text-[#0A192F] space-y-2">
              <p><strong>No Android (Chrome):</strong> toque nos <strong>3 pontinhos (⋮)</strong> no canto superior e escolha <strong>"Adicionar à tela inicial"</strong> ou <strong>"Instalar app"</strong>.</p>
              <p><strong>No iPhone (Safari):</strong> toque em <strong>Compartilhar (□↑)</strong> e depois em <strong>"Adicionar à Tela de Início"</strong>.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowInstallHelp(false)}
              className="w-full rounded-2xl bg-[#00C86B] py-2.5 text-xs font-extrabold text-white"
            >
              Entendi
            </button>
          </div>
        </div>
      )}

      {/* POPUP COMPARATIVO MULTI-REGIÃO */}
      {showComparisonModal && comparison && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0A192F]/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white p-5 sm:p-6 shadow-2xl border border-slate-200 max-h-[88vh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0E9F6E]">
                  <Zap className="h-4 w-4 text-[#00C86B]" />
                  Comparativo Agora ({comparison.hourLabel})
                </span>
                <h2 className="text-lg font-extrabold text-[#0A192F] mt-0.5">
                  Onde vale mais a pena rodar agora
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowComparisonModal(false)}
                className="rounded-xl bg-slate-100 p-2 text-[#5A6B7C] hover:text-[#0A192F]"
                aria-label="Fechar popup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {comparison.bestNow.length > 0 && (
              <div className="rounded-2xl border border-[#00C86B]/40 bg-emerald-50/70 p-4 space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#0E9F6E] flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" />
                  Melhor região para rodar AGORA
                </p>
                {comparison.bestNow.map((item) => (
                  <button
                    key={item.target.id}
                    type="button"
                    onClick={() => {
                      setActiveTargetId(item.target.id);
                      setSelectedHour(item.nowSlot);
                      setShowComparisonModal(false);
                    }}
                    className="w-full text-left rounded-xl bg-white/90 border border-[#00C86B]/30 px-3.5 py-2.5 hover:border-[#00C86B] transition"
                  >
                    <p className="text-sm font-extrabold text-[#0A192F]">
                      {formatTargetLabel(item.target)}
                    </p>
                    <p className="text-xs text-[#5A6B7C] mt-0.5">{item.nowSlot.tip}</p>
                  </button>
                ))}
              </div>
            )}

            {comparison.moderateNow.length > 0 && (
              <div className="rounded-2xl border border-[#FFA000]/40 bg-amber-50/70 p-4 space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#B45309]">
                  {comparison.bestNow.length === 0
                    ? 'Melhores opções agora (Demanda Moderada)'
                    : 'Movimento moderado agora'}
                </p>
                {comparison.moderateNow.map((item) => (
                  <button
                    key={item.target.id}
                    type="button"
                    onClick={() => {
                      setActiveTargetId(item.target.id);
                      setSelectedHour(item.nowSlot);
                      setShowComparisonModal(false);
                    }}
                    className="w-full text-left rounded-xl bg-white/90 border border-[#FFA000]/30 px-3.5 py-2.5 hover:border-[#FFA000] transition"
                  >
                    <p className="text-sm font-extrabold text-[#0A192F]">
                      {formatTargetLabel(item.target)}
                    </p>
                    <p className="text-xs text-[#5A6B7C] mt-0.5">
                      {item.nextBetterHourLabel
                        ? `Fica Alta a partir das ${item.nextBetterHourLabel}. `
                        : ''}
                      {item.nowSlot.tip}
                    </p>
                  </button>
                ))}
              </div>
            )}

            {comparison.avoidNow.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#5A6B7C]">
                  Não está tão bom agora (pouca demanda)
                </p>
                {comparison.avoidNow.map((item) => (
                  <button
                    key={item.target.id}
                    type="button"
                    onClick={() => {
                      setActiveTargetId(item.target.id);
                      setSelectedHour(item.nowSlot);
                      setShowComparisonModal(false);
                    }}
                    className="w-full text-left rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 hover:border-slate-300 transition"
                  >
                    <p className="text-sm font-bold text-[#0A192F]">
                      {formatTargetLabel(item.target)}
                    </p>
                    <p className="text-xs text-[#5A6B7C] mt-0.5">
                      {item.nextBetterHourLabel
                        ? `Melhora a partir das ${item.nextBetterHourLabel} (${LEVEL_STYLES[item.nextBetterLevel || 'moderada'].label}).`
                        : 'Sem pico forte previsto nas próximas horas.'}
                    </p>
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowComparisonModal(false)}
              className="w-full rounded-2xl bg-[#0A192F] py-3 text-sm font-extrabold text-white hover:bg-[#0E9F6E] transition"
            >
              Fechar e ver detalhes por região
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-4xl px-3 sm:px-4 pt-4 sm:pt-5 space-y-4 sm:space-y-5 overflow-x-hidden">
        {tab === 'radar' ? (
          <>
            {savedRegions.length > 0 && (
              <section className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#5A6B7C]">
                  Combos e Regiões Salvas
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

            {/* Formulário Multi-Município e Multi-Bairro */}
            <form
              onSubmit={handleAnalyze}
              className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-6 space-y-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h1 className="text-lg sm:text-xl font-extrabold text-[#0A192F] flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#00C86B]/15 text-[#0E9F6E]">
                      <MapPin className="h-4 w-4" />
                    </span>
                    Monte sua Região (pode misturar cidades!)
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
                  Salvar Combo
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-12">
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-xs font-bold text-[#5A6B7C]">Estado (UF)</label>
                  <select
                    value={selectedUf}
                    onChange={(e) => {
                      setSelectedUf(e.target.value);
                      setSelectedCity('');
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
                        : 'Escolha o estado ou digite a cidade...'
                    }
                    className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 text-sm font-medium text-[#0A192F] placeholder-[#5A6B7C]/70 focus:border-[#00C86B] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00C86B]/20"
                  />
                  <datalist id="ibge-cities-list">
                    {cities.map((c) => (
                      <option key={c.id} value={c.nome} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-[#5A6B7C]">
                  Bairro (toque em "+" para ir somando bairros de várias cidades)
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex flex-1 min-w-0 gap-2">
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
                          addTarget();
                          setShowNeighborhoodDropdown(false);
                        }
                      }}
                      placeholder="Digite um bairro (ex: Vila São Pedro, Centro...)"
                      className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 sm:px-4 py-3 text-sm font-medium text-[#0A192F] placeholder-[#5A6B7C]/70 focus:border-[#00C86B] focus:bg-white focus:outline-none"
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
                                addTarget(s);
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
                        addTarget();
                        setShowNeighborhoodDropdown(false);
                      }}
                      className="flex items-center justify-center gap-1 rounded-2xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 text-xs font-extrabold text-[#0E9F6E] hover:border-[#00C86B] hover:bg-emerald-50 transition shrink-0"
                      title="Adicionar bairro/cidade à análise"
                    >
                      <Plus className="h-4 w-4" />
                      Add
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

                {targets.length > 0 && (
                  <div className="pt-2 space-y-1.5">
                    <p className="text-[11px] font-bold text-[#5A6B7C]">
                      Regiões na sua análise ({targets.length}):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {targets.map((t) => (
                        <span
                          key={t.id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#00C86B]/30 bg-emerald-50 px-3 py-1 text-xs font-bold text-[#0E9F6E]"
                        >
                          {formatTargetLabel(t)}
                          <button type="button" onClick={() => removeTarget(t.id)}>
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      ))}
                    </div>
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

            {comparison && activeResult && (
              <div className="space-y-5">
                {/* Barra de Comparativo + Seletor de Região Individual */}
                {comparison.results.length >= 2 && (
                  <section className="rounded-3xl border border-[#00C86B]/30 bg-white p-4 shadow-sm space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-[#0E9F6E] flex items-center gap-1.5">
                        <Layers className="h-4 w-4" />
                        Comparando {comparison.results.length} regiões ({comparison.hourLabel})
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowComparisonModal(true)}
                        className="rounded-xl bg-[#00C86B] px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-[#0E9F6E] transition"
                      >
                        Abrir Popup Comparativo
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {comparison.results.map((item) => {
                        const isSel = item.target.id === activeResult.target.id;
                        const st = LEVEL_STYLES[item.nowSlot.level];
                        return (
                          <button
                            key={item.target.id}
                            type="button"
                            onClick={() => {
                              setActiveTargetId(item.target.id);
                              setSelectedHour(item.nowSlot);
                            }}
                            className={`flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-bold transition ${
                              isSel
                                ? 'border-[#0A192F] bg-[#0A192F] text-white'
                                : 'border-slate-200 bg-[#F8FAFC] text-[#0A192F] hover:border-slate-300'
                            }`}
                          >
                            <span className={`h-2.5 w-2.5 rounded-full ${st.bar}`} />
                            <span>{formatTargetLabel(item.target)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Leitura do Momento da região selecionada */}
                <section
                  className={`rounded-3xl border p-5 shadow-sm space-y-2 ${
                    LEVEL_STYLES[activeResult.nowSlot.level].nowBg
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0A192F]">
                      <Zap className="h-4 w-4 text-[#00C86B]" />
                      Agora em {formatTargetLabel(activeResult.target)}
                    </span>
                    <span
                      className={`rounded-full border px-3 py-0.5 text-xs font-extrabold ${
                        LEVEL_STYLES[activeResult.nowSlot.level].badge
                      }`}
                    >
                      {LEVEL_STYLES[activeResult.nowSlot.level].label} agora
                    </span>
                  </div>
                  <p className="text-lg sm:text-xl font-extrabold text-[#0A192F]">
                    Agora ({activeResult.nowSlot.label}):{' '}
                    {activeResult.nowSlot.level === 'alta'
                      ? 'Demanda Alta!'
                      : activeResult.nowSlot.level === 'moderada'
                        ? 'Demanda Moderada'
                        : 'Pouca demanda'}
                  </p>
                  <p className="text-xs sm:text-sm font-semibold text-[#5A6B7C]">
                    {activeResult.nextBetterHourLabel
                      ? `Melhora a partir das ${activeResult.nextBetterHourLabel} (${LEVEL_STYLES[activeResult.nextBetterLevel || 'moderada'].label}). `
                      : ''}
                    {activeResult.nowSlot.tip}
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
                      {formatTargetLabel(activeResult.target)} •{' '}
                      {activeResult.analysis.periodLabel || SCENARIO_LABELS[activeResult.analysis.scenario]}
                    </span>
                    <span className="rounded-full bg-[#F8FAFC] px-3 py-0.5 text-[11px] font-semibold text-[#5A6B7C] border border-slate-200">
                      {activeResult.analysis.source === 'ia_gemini'
                        ? 'IA + Clima Real'
                        : 'Motor Regional + Clima'}
                    </span>
                  </div>
                  <p className="text-base sm:text-lg font-extrabold text-[#0A192F]">
                    {activeResult.analysis.goldenSummary}
                  </p>
                  {activeResult.analysis.realPolesSummary && (
                    <p className="flex items-start gap-1.5 text-xs font-medium text-[#0E9F6E]">
                      <Compass className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{activeResult.analysis.realPolesSummary}</span>
                    </p>
                  )}
                  {activeResult.analysis.weatherSummary && (
                    <p className="flex items-center gap-1.5 text-xs font-medium text-sky-700">
                      <CloudRain className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                      {activeResult.analysis.weatherSummary}
                    </p>
                  )}
                </section>

                {/* Grade Hora a Hora */}
                <section className="rounded-3xl border border-slate-200/90 bg-white p-5 space-y-3.5 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-extrabold text-[#0A192F]">
                      Previsão Hora a Hora — {activeResult.target.neighborhood}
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
                    {activeResult.analysis.hourly.map((slot) => {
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
                          Como foi esse horário em {activeResult.target.neighborhood}?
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
                  {activeResult.analysis.windows.map((w) => {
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
                          const uf = parts.length === 2 && parts[1].length === 2 ? parts[1] : '';
                          const city = uf ? parts[0] : item.city;
                          const loadedTargets: RegionTarget[] = item.neighborhoods.map((n, idx) => ({
                            id: `${Date.now()}_${idx}`,
                            uf,
                            city,
                            neighborhood: n,
                          }));
                          setTargets(loadedTargets);
                          setSelectedUf(uf);
                          setSelectedCity(city);
                          setScenario(item.scenario);
                          setLowDemandSeason(item.lowDemandSeason);
                          setTab('radar');
                          runAnalysis(loadedTargets, false);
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

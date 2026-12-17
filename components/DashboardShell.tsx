"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  Bot,
  Database,
  Info,
  X,
} from "lucide-react";
import { DATASET_META } from "@/lib/data";
import {
  getDailyHealth,
  getDataGaps,
  getDefaultFilters,
  getPatterns,
  getSummary,
  getTimeseries,
  listIncidents,
} from "@/lib/metrics";
import type {
  DashboardFilters,
  Granularity,
  IncidentRecord,
} from "@/lib/types";
import { FilterBar } from "./FilterBar";
import { KpiCards } from "./KpiCards";
import { AvailabilityChart } from "./AvailabilityChart";
import { IntradayProfileChart } from "./IntradayProfileChart";
import { DailyDeviationChart } from "./DailyDeviationChart";
import { AvailabilityHeatmap } from "./AvailabilityHeatmap";
import { IncidentTable } from "./IncidentTable";
import { IncidentZoomModal } from "./IncidentZoomModal";
import { ChatPanel } from "./ChatPanel";
import {
  ActiveChartNavigatorBar,
  ALL_CHART_IDS,
  ChartSelectorMenu,
  type ChartViewId,
} from "./ChartSelectorMenu";

export function DashboardShell() {
  const [filters, setFilters] = useState<DashboardFilters>(() =>
    getDefaultFilters()
  );
  const [granularityMode, setGranularityMode] = useState<Granularity | "auto">(
    "auto"
  );
  const [heatmapGroupBy, setHeatmapGroupBy] = useState<
    "date_hour" | "weekday_hour"
  >("date_hour");
  const [zoomIncident, setZoomIncident] = useState<IncidentRecord | null>(null);
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [visibleCharts, setVisibleCharts] =
    useState<ChartViewId[]>(ALL_CHART_IDS);

  const handleToggleChart = (id: ChartViewId) => {
    setVisibleCharts((prev) => {
      if (prev.includes(id)) {
        // Always keep at least one chart visible
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== id);
      }
      // Preserve canonical chart order
      return ALL_CHART_IDS.filter((cid) => cid === id || prev.includes(cid));
    });
  };

  // Pick a crisp automatic chart granularity based on span days
  const effectiveGranularity: Granularity = useMemo(() => {
    if (granularityMode !== "auto") return granularityMode;
    const d1 = Date.parse(`${filters.from.slice(0, 10)}T00:00:00Z`);
    const d2 = Date.parse(`${filters.to.slice(0, 10)}T00:00:00Z`);
    const days = Math.max(1, Math.round((d2 - d1) / 86_400_000) + 1);
    if (days <= 1) return "1m";
    if (days <= 3) return "5m";
    return "15m";
  }, [filters.from, filters.to, granularityMode]);

  const summary = useMemo(() => getSummary(filters), [filters]);
  const incidents = useMemo(() => listIncidents(filters), [filters]);
  const series = useMemo(
    () => getTimeseries(filters, effectiveGranularity),
    [filters, effectiveGranularity]
  );
  const daily = useMemo(() => getDailyHealth(filters), [filters]);
  const patterns = useMemo(
    () => getPatterns(filters, heatmapGroupBy),
    [filters, heatmapGroupBy]
  );
  const gaps = useMemo(() => getDataGaps(filters), [filters]);
  const exportGaps = useMemo(
    () => gaps.filter((g) => g.type !== "overnight"),
    [gaps]
  );

  const selectedSingleDate =
    filters.from.slice(0, 10) === filters.to.slice(0, 10)
      ? filters.from.slice(0, 10)
      : null;

  const handleSelectDate = (date: string) => {
    if (selectedSingleDate === date) {
      setFilters((prev) => ({
        ...prev,
        from: DATASET_META.minDate,
        to: DATASET_META.maxDate,
      }));
    } else {
      setFilters((prev) => ({
        ...prev,
        from: date,
        to: date,
        hourStart: 6,
        hourEnd: 23,
      }));
    }
  };

  const handleApplyChatFilters = (patch: Partial<DashboardFilters>) => {
    setFilters((prev) => ({
      ...prev,
      ...patch,
    }));
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-[1640px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <ChartSelectorMenu
              visibleCharts={visibleCharts}
              onSelectSingle={(id) => setVisibleCharts([id])}
              onToggleChart={handleToggleChart}
              onShowAll={() => setVisibleCharts(ALL_CHART_IDS)}
            />
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#ff441f] text-white shadow-xs">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                Observatorio de Disponibilidad de Tiendas
              </h1>
              <p className="text-xs text-slate-500">
                <span className="font-mono-num">
                  {DATASET_META.metricName}
                </span>{" "}
                · {DATASET_META.minDate} a {DATASET_META.maxDate} (COT / GMT-5)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAuditModal(true)}
              className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 sm:inline-flex"
            >
              <Database className="h-3.5 w-3.5 text-slate-500" />
              <span>
                {DATASET_META.filesProcessed} CSVs ·{" "}
                {DATASET_META.uniqueTicks.toLocaleString("es-MX")} registros
              </span>
              <Info className="h-3.5 w-3.5 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={() => setMobileChatOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-slate-800 lg:hidden"
            >
              <Bot className="h-4 w-4 text-[#ff441f]" />
              Asistente IA
            </button>
          </div>
        </div>
      </header>

      {/* Main Responsive Split Layout */}
      <div className="mx-auto grid max-w-[1640px] grid-cols-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-12">
        {/* Analytics Canvas */}
        <main className="space-y-5 lg:col-span-8 xl:col-span-8">
          <FilterBar
            filters={filters}
            onChange={setFilters}
            onReset={() => {
              setFilters(getDefaultFilters());
              setGranularityMode("auto");
            }}
          />

          <KpiCards summary={summary} />

          <ActiveChartNavigatorBar
            visibleCharts={visibleCharts}
            onSelectSingle={(id) => setVisibleCharts([id])}
            onShowAll={() => setVisibleCharts(ALL_CHART_IDS)}
          />

          {visibleCharts.includes("timeseries") && (
            <AvailabilityChart
              filters={filters}
              series={series}
              granularity={effectiveGranularity}
              granularityMode={granularityMode}
              onGranularityChange={setGranularityMode}
              incidents={incidents}
              exportGaps={exportGaps}
            />
          )}

          {visibleCharts.includes("intraday") && (
            <IntradayProfileChart
              filters={filters}
              selectedDate={selectedSingleDate}
              onSelectDate={handleSelectDate}
            />
          )}

          {visibleCharts.includes("daily") && (
            <DailyDeviationChart
              daily={daily}
              thresholdPct={filters.thresholdPct}
              selectedDate={selectedSingleDate}
              onSelectDate={handleSelectDate}
            />
          )}

          {visibleCharts.includes("heatmap") && (
            <AvailabilityHeatmap
              groupBy={heatmapGroupBy}
              onGroupByChange={setHeatmapGroupBy}
              rows={patterns.rows}
              hours={patterns.hours}
              cells={patterns.cells}
              onSelectDate={handleSelectDate}
            />
          )}

          {visibleCharts.includes("incidents") && (
            <IncidentTable
              incidents={incidents}
              onZoomIncident={setZoomIncident}
              onFocusDate={handleSelectDate}
            />
          )}

          {/* Data Gaps & Scope Notice Footer */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 shadow-xs">
            <h3 className="font-semibold text-slate-900">
              Brechas de datos y transparencia de alcance ({gaps.length} brechas en el
              rango actual)
            </h3>
            <p className="mt-1">
              Este conjunto de datos contiene únicamente agregados de monitoreo sintético
              a nivel de plataforma (sin dimensiones individuales de{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono-num">
                store_id
              </code>
              , ciudad ni país). Las ventanas nocturnas programadas (
              <code>00:06–06:11</code> COT) y las brechas de exportación se excluyen del
              cálculo de disponibilidad SLA y se muestran como cortes en la gráfica.
            </p>
            {exportGaps.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {exportGaps.map((g) => (
                  <span
                    key={g.id}
                    className={`rounded-md border px-2 py-0.5 font-mono-num text-[11px] ${
                      g.type === "export_missing_hour"
                        ? "border-amber-300 bg-amber-50 text-amber-900"
                        : "border-slate-200 bg-slate-50 text-slate-600"
                    }`}
                  >
                    {g.startDate} {g.startTs.slice(11, 16)}→
                    {g.endTs.slice(11, 16)} ({g.missingMinutes.toFixed(1)}m)
                  </span>
                ))}
              </div>
            )}
          </section>
        </main>

        {/* Desktop Sticky AI Chat Column */}
        <aside className="hidden lg:col-span-4 lg:block xl:col-span-4">
          <div className="sticky top-[73px] h-[calc(100vh-93px)]">
            <ChatPanel
              filters={filters}
              onApplyFilters={handleApplyChatFilters}
            />
          </div>
        </aside>
      </div>

      {/* Mobile Chat Slide-Over */}
      {mobileChatOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs lg:hidden">
          <div className="relative h-full w-full max-w-md bg-white p-3 shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileChatOpen(false)}
              className="absolute right-5 top-5 z-10 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Cerrar Asistente IA"
            >
              <X className="h-5 w-5" />
            </button>
            <ChatPanel
              filters={filters}
              onApplyFilters={(patch) => {
                handleApplyChatFilters(patch);
                setMobileChatOpen(false);
              }}
            />
          </div>
        </div>
      )}

      {/* 10-Second Incident Zoom Modal */}
      <IncidentZoomModal
        incident={zoomIncident}
        onClose={() => setZoomIncident(null)}
      />

      {/* Data Audit Modal */}
      {showAuditModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => setShowAuditModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                Auditoría de ingesta y calidad de datos
              </h3>
              <button
                type="button"
                onClick={() => setShowAuditModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
              {[
                ["Archivos CSV consolidados", `${DATASET_META.filesProcessed} (${DATASET_META.macosxIgnored} __MACOSX ignorados)`],
                ["Métrica", DATASET_META.metricName],
                ["Observaciones brutas", DATASET_META.rawCells.toLocaleString("es-MX")],
                ["Registros únicos (10s)", DATASET_META.uniqueTicks.toLocaleString("es-MX")],
                ["Solapamientos deduplicados", `${DATASET_META.duplicateTicks.toLocaleString("es-MX")} (${DATASET_META.conflictingDuplicates} conflictos)`],
                ["Nulos / Ceros en borde", `${DATASET_META.nullCells} nulos · ${DATASET_META.zeroCells} ceros`],
                ["Rango temporal (COT)", `${DATASET_META.spanHours}h (${DATASET_META.coveragePct}% del rango total)`],
                ["Brechas detectadas", `${DATASET_META.gapCount} (${DATASET_META.overnightGaps} nocturnas · ${DATASET_META.exportMissingHourGaps} hora faltante · ${DATASET_META.exportClippingGaps} recortes)`],
              ].map(([k, v]) => (
                <div
                  key={k}
                  className="rounded-lg border border-slate-100 bg-slate-50 p-2.5"
                >
                  <dt className="text-[11px] text-slate-500">{k}</dt>
                  <dd className="mt-0.5 font-mono-num font-semibold text-slate-900">
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}

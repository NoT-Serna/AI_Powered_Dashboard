"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutGrid,
  Menu,
  TrendingUp,
  X,
} from "lucide-react";

export type ChartViewId =
  | "timeseries"
  | "intraday"
  | "daily"
  | "heatmap"
  | "incidents";

export interface ChartDefinition {
  id: ChartViewId;
  title: string;
  shortTitle: string;
  description: string;
  badge?: string;
  icon: typeof TrendingUp;
}

export const DASHBOARD_CHARTS: ChartDefinition[] = [
  {
    id: "timeseries",
    title: "Serie de tiempo vs. Línea base",
    shortTitle: "Serie de tiempo",
    description: "Evolución cronológica, brechas y bandas de incidentes",
    icon: TrendingUp,
  },
  {
    id: "intraday",
    title: "Perfil intradía P10–P90 y estacionalidad",
    shortTitle: "Perfil intradía",
    description: "Reloj de 24h (5m), pico Jue–Sáb y olas de cierre 23:00",
    badge: "Nuevo",
    icon: Clock,
  },
  {
    id: "daily",
    title: "Índice diario de disponibilidad",
    shortTitle: "Índice diario",
    description: "Comparativa de barras por fecha frente al umbral SLA",
    icon: BarChart3,
  },
  {
    id: "heatmap",
    title: "Mapa de calor horario",
    shortTitle: "Mapa de calor",
    description: "Matriz de desviación % por Fecha × Hora o Día × Hora",
    icon: Calendar,
  },
  {
    id: "incidents",
    title: "Explorador de incidentes (Zoom 10s)",
    shortTitle: "Incidentes",
    description: "Tabla ordenable de episodios y telemetría cada 10s",
    icon: AlertTriangle,
  },
];

export const ALL_CHART_IDS: ChartViewId[] = DASHBOARD_CHARTS.map((c) => c.id);

interface ChartSelectorMenuProps {
  visibleCharts: ChartViewId[];
  onSelectSingle: (id: ChartViewId) => void;
  onToggleChart: (id: ChartViewId) => void;
  onShowAll: () => void;
}

export function ChartSelectorMenu({
  visibleCharts,
  onSelectSingle,
  onToggleChart,
  onShowAll,
}: ChartSelectorMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const isAllVisible = visibleCharts.length === DASHBOARD_CHARTS.length;
  const singleActive =
    visibleCharts.length === 1
      ? DASHBOARD_CHARTS.find((c) => c.id === visibleCharts[0]) ?? null
      : null;

  const buttonLabel = isAllVisible
    ? "Gráficas (Todas)"
    : singleActive
      ? singleActive.shortTitle
      : `Gráficas (${visibleCharts.length}/${DASHBOARD_CHARTS.length})`;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Menú de selección de gráficas"
        className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs font-medium shadow-2xs transition ${
          open || !isAllVisible
            ? "border-[#ff441f]/40 bg-[#fff1ee] text-slate-900"
            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900"
        }`}
      >
        {open ? (
          <X className="h-4 w-4 text-[#ff441f]" />
        ) : (
          <Menu className="h-4 w-4 text-[#ff441f]" />
        )}
        <span className="hidden sm:inline">{buttonLabel}</span>
        <span className="rounded-md bg-slate-900/10 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-slate-800 sm:hidden">
          {visibleCharts.length}/{DASHBOARD_CHARTS.length}
        </span>
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl sm:w-96">
          <div className="flex items-center justify-between border-b border-slate-100 px-2.5 py-2">
            <div>
              <p className="text-xs font-bold text-slate-900">
                Visualizaciones del tablero
              </p>
              <p className="text-[11px] text-slate-500">
                Haz clic para enfocar una gráfica o marca varias con la casilla
              </p>
            </div>
          </div>

          <div className="mt-1.5 space-y-1">
            {/* Show All Option */}
            <button
              type="button"
              onClick={() => {
                onShowAll();
                setOpen(false);
              }}
              className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition ${
                isAllVisible
                  ? "bg-slate-900 text-white"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                    isAllVisible
                      ? "bg-white/15 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" />
                </span>
                <span>
                  <span className="block font-semibold">
                    Ver todas las gráficas
                  </span>
                  <span
                    className={`block text-[11px] ${
                      isAllVisible ? "text-slate-300" : "text-slate-500"
                    }`}
                  >
                    Vista completa con los {DASHBOARD_CHARTS.length} paneles
                  </span>
                </span>
              </span>
              <span className="rounded-md bg-white/15 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold">
                {DASHBOARD_CHARTS.length}/{DASHBOARD_CHARTS.length}
              </span>
            </button>

            <div className="my-1 border-t border-slate-100" />

            {/* Individual Charts */}
            {DASHBOARD_CHARTS.map((chart, idx) => {
              const Icon = chart.icon;
              const isChecked = visibleCharts.includes(chart.id);
              const isFocusedSingle =
                visibleCharts.length === 1 && visibleCharts[0] === chart.id;

              return (
                <div
                  key={chart.id}
                  className={`flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 transition ${
                    isFocusedSingle
                      ? "border border-[#ff441f]/30 bg-[#fff1ee]/70"
                      : "hover:bg-slate-50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSingle(chart.id);
                      setOpen(false);
                    }}
                    className="flex flex-1 items-center gap-2.5 text-left"
                  >
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                        isFocusedSingle
                          ? "border-[#ff441f]/30 bg-[#ff441f] text-white"
                          : isChecked
                            ? "border-slate-200 bg-white text-slate-800"
                            : "border-slate-200 bg-slate-50 text-slate-400"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-slate-900">
                          {idx + 1}. {chart.title}
                        </span>
                        {chart.badge && (
                          <span className="shrink-0 rounded-full bg-[#ff441f] px-1.5 py-0.2 text-[9px] font-bold uppercase text-white">
                            {chart.badge}
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-[11px] text-slate-500">
                        {chart.description}
                      </span>
                    </span>
                  </button>

                  {/* Multi-select visibility checkbox */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleChart(chart.id);
                    }}
                    title={
                      isChecked
                        ? "Ocultar de la vista personalizada"
                        : "Incluir en la vista personalizada"
                    }
                    aria-label={`Alternar visibilidad de ${chart.title}`}
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition ${
                      isChecked
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-300 bg-white text-transparent hover:border-slate-400"
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

interface ActiveChartNavigatorBarProps {
  visibleCharts: ChartViewId[];
  onSelectSingle: (id: ChartViewId) => void;
  onShowAll: () => void;
}

export function ActiveChartNavigatorBar({
  visibleCharts,
  onSelectSingle,
  onShowAll,
}: ActiveChartNavigatorBarProps) {
  if (visibleCharts.length === DASHBOARD_CHARTS.length) return null;

  const singleIdx =
    visibleCharts.length === 1
      ? DASHBOARD_CHARTS.findIndex((c) => c.id === visibleCharts[0])
      : -1;
  const singleChart = singleIdx >= 0 ? DASHBOARD_CHARTS[singleIdx] : null;

  const stepChart = (delta: number) => {
    if (singleIdx < 0) return;
    const nextIdx =
      (singleIdx + delta + DASHBOARD_CHARTS.length) % DASHBOARD_CHARTS.length;
    onSelectSingle(DASHBOARD_CHARTS[nextIdx].id);
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#ff441f]/25 bg-[#fff1ee]/60 px-3.5 py-2 text-xs">
      {singleChart ? (
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => stepChart(-1)}
              title="Gráfica anterior"
              aria-label="Gráfica anterior"
              className="rounded-md p-1 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 font-mono-num text-[11px] font-semibold text-slate-700">
              {singleIdx + 1} / {DASHBOARD_CHARTS.length}
            </span>
            <button
              type="button"
              onClick={() => stepChart(1)}
              title="Siguiente gráfica"
              aria-label="Siguiente gráfica"
              className="rounded-md p-1 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <span className="font-semibold text-slate-900">
            Modo enfoque: {singleChart.title}
          </span>
        </div>
      ) : (
        <span className="font-medium text-slate-800">
          Mostrando <strong>{visibleCharts.length}</strong> de{" "}
          <strong>{DASHBOARD_CHARTS.length}</strong> visualizaciones
          seleccionadas
        </span>
      )}

      <button
        type="button"
        onClick={onShowAll}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-2xs transition hover:border-slate-300 hover:text-slate-900"
      >
        <LayoutGrid className="h-3.5 w-3.5 text-[#ff441f]" />
        Ver todas ({DASHBOARD_CHARTS.length})
      </button>
    </div>
  );
}

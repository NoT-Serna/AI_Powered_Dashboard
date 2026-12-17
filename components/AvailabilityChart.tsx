"use client";

import { useMemo, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  DashboardFilters,
  GapRecord,
  Granularity,
  IncidentRecord,
  TimeseriesPoint,
} from "@/lib/types";
import {
  formatCompactStores,
  formatExactStores,
  formatIsoTime,
} from "@/lib/format";

interface AvailabilityChartProps {
  filters: DashboardFilters;
  series: TimeseriesPoint[];
  granularity: Granularity;
  onGranularityChange: (g: Granularity | "auto") => void;
  granularityMode: Granularity | "auto";
  incidents: IncidentRecord[];
  exportGaps: GapRecord[];
}

export function AvailabilityChart({
  filters,
  series,
  granularity,
  onGranularityChange,
  granularityMode,
  incidents,
  exportGaps,
}: AvailabilityChartProps) {
  const [showBaseline, setShowBaseline] = useState(true);
  const isPct = filters.viewMode === "pct";

  // Map incident & export gap intervals onto chart x-axis labels (epoch-nearest)
  const { incidentBands, gapBands } = useMemo(() => {
    if (series.length === 0) {
      return { incidentBands: [], gapBands: [] };
    }
    const validPts = series.filter((p) => !p.isGapBreak);
    if (validPts.length === 0) return { incidentBands: [], gapBands: [] };

    const findNearestIndex = (targetEpoch: number) => {
      let bestIdx = 0;
      let bestDiff = Number.POSITIVE_INFINITY;
      for (let i = 0; i < series.length; i++) {
        const diff = Math.abs(series[i].epoch - targetEpoch);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      return bestIdx;
    };

    const iBands = incidents
      .filter((inc) => inc.severity !== "minor")
      .slice(0, 8)
      .map((inc) => {
        const x1 = series[findNearestIndex(inc.startEpoch)]?.label;
        const x2 = series[findNearestIndex(inc.endEpoch)]?.label;
        return { id: inc.id, x1, x2, severity: inc.severity };
      })
      .filter((b) => b.x1 && b.x2 && b.x1 !== b.x2);

    const gBands = exportGaps
      .filter((g) => g.type === "export_missing_hour")
      .map((g) => {
        const x1 = series[findNearestIndex(g.startEpoch)]?.label;
        const x2 = series[findNearestIndex(g.endEpoch)]?.label;
        return { id: g.id, x1, x2 };
      })
      .filter((b) => b.x1 && b.x2 && b.x1 !== b.x2);

    return { incidentBands: iBands, gapBands: gBands };
  }, [series, incidents, exportGaps]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            {isPct
              ? "Índice de disponibilidad en el tiempo (% de la línea base esperada)"
              : "Tiendas visibles en el tiempo vs. línea base esperada"}
          </h2>
          <p className="text-xs text-slate-500">
            Los cortes en la línea marcan ventanas nocturnas sin monitoreo (00:06–06:11) y
            brechas de exportación faltantes · Todas las horas en COT (GMT-5)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {!isPct && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-50">
              <input
                type="checkbox"
                checked={showBaseline}
                onChange={(e) => setShowBaseline(e.target.checked)}
                className="accent-[#ff441f]"
              />
              Mostrar línea base
            </label>
          )}

          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            {(["auto", "1m", "5m", "15m", "1h"] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => onGranularityChange(g)}
                className={`rounded-md px-2 py-0.5 font-mono-num text-[11px] font-medium transition ${
                  granularityMode === g
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {g === "auto" ? `Auto (${granularity})` : g}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Legend pills */}
      <div className="mb-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ff441f]" />
          {isPct ? "% observado de línea base" : "Tiendas visibles observadas"}
        </span>
        {!isPct && showBaseline && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-400" />
            Mediana esperada por minuto del día
          </span>
        )}
        {isPct && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-t-2 border-dashed border-rose-500" />
            Umbral SLA ({filters.thresholdPct}%)
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-xs bg-rose-200/70" />
          Incidente crítico/mayor
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-xs border border-dashed border-slate-400 bg-slate-200/60" />
          Brecha de exportación faltante
        </span>
      </div>

      <div className="h-[320px] w-full">
        {series.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            No hay observaciones en la ventana de filtros seleccionada.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={series}
              margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
            >
              <defs>
                <linearGradient id="obsGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#ff441f" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#ff441f" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#e2e8f0"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: "#64748b" }}
                minTickGap={42}
                tickLine={false}
                axisLine={{ stroke: "#cbd5e1" }}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#64748b" }}
                tickLine={false}
                axisLine={false}
                width={56}
                domain={isPct ? [0, 130] : [0, "auto"]}
                tickFormatter={(v: number) =>
                  isPct ? `${v}%` : formatCompactStores(v)
                }
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0]?.payload as TimeseriesPoint | undefined;
                  if (!pt || pt.observed === null) return null;
                  const delta =
                    pt.baseline !== null ? pt.observed - pt.baseline : 0;
                  return (
                    <div className="rounded-lg border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur-xs">
                      <p className="font-semibold text-slate-900">
                        {formatIsoTime(pt.ts)}
                      </p>
                      <div className="mt-1.5 space-y-1 font-mono-num">
                        <div className="flex justify-between gap-5">
                          <span className="text-slate-500">Observado:</span>
                          <span className="font-semibold text-slate-900">
                            {formatExactStores(pt.observed)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-5">
                          <span className="text-slate-500">Esperado:</span>
                          <span className="text-slate-700">
                            {formatExactStores(pt.baseline)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-5">
                          <span className="text-slate-500">vs. Línea base:</span>
                          <span
                            className={`font-semibold ${
                              (pt.pct ?? 100) < filters.thresholdPct
                                ? "text-rose-600"
                                : "text-emerald-600"
                            }`}
                          >
                            {pt.pct?.toFixed(1)}% ({delta >= 0 ? "+" : ""}
                            {formatCompactStores(delta)})
                          </span>
                        </div>
                        {pt.min !== null && pt.min !== pt.observed && (
                          <div className="flex justify-between gap-5 border-t border-slate-100 pt-1 text-[11px]">
                            <span className="text-slate-400">Mín. del bloque:</span>
                            <span className="text-slate-600">
                              {formatExactStores(pt.min)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }}
              />

              {incidentBands.map((b) => (
                <ReferenceArea
                  key={b.id}
                  x1={b.x1}
                  x2={b.x2}
                  fill={b.severity === "critical" ? "#fda4af" : "#fde68a"}
                  fillOpacity={0.28}
                />
              ))}

              {gapBands.map((g) => (
                <ReferenceArea
                  key={g.id}
                  x1={g.x1}
                  x2={g.x2}
                  fill="#94a3b8"
                  fillOpacity={0.22}
                  stroke="#64748b"
                  strokeDasharray="4 4"
                />
              ))}

              {isPct ? (
                <>
                  <ReferenceLine
                    y={100}
                    stroke="#94a3b8"
                    strokeDasharray="4 4"
                  />
                  <ReferenceLine
                    y={filters.thresholdPct}
                    stroke="#e11d48"
                    strokeDasharray="5 3"
                    strokeWidth={1.5}
                  />
                  <Area
                    type="monotone"
                    dataKey="pct"
                    stroke="#ff441f"
                    strokeWidth={2}
                    fill="url(#obsGrad)"
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </>
              ) : (
                <>
                  <Area
                    type="monotone"
                    dataKey="observed"
                    stroke="#ff441f"
                    strokeWidth={2}
                    fill="url(#obsGrad)"
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  {showBaseline && (
                    <Line
                      type="monotone"
                      dataKey="baseline"
                      stroke="#64748b"
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                      dot={false}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  )}
                </>
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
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
import { CalendarSearch, Clock, Layers, TrendingDown, TrendingUp } from "lucide-react";
import { getIntradayProfile } from "@/lib/metrics";
import type {
  DashboardFilters,
  IntradayCompareMode,
  IntradaySlotPoint,
} from "@/lib/types";
import {
  formatCompactStores,
  formatDuration,
  formatExactStores,
} from "@/lib/format";

interface IntradayProfileChartProps {
  filters: DashboardFilters;
  selectedDate: string | null;
  onSelectDate: (date: string) => void;
}

const QUICK_COMPARE_DAYS: Array<{
  date: string;
  shortLabel: string;
  tag: string;
}> = [
  { date: "2026-02-10", shortLabel: "Mar 10", tag: "−72%" },
  { date: "2026-02-02", shortLabel: "Lun 02", tag: "Festivo" },
  { date: "2026-02-08", shortLabel: "Dom 08", tag: "Caída+Brecha" },
  { date: "2026-02-05", shortLabel: "Jue 05", tag: "−39%" },
  { date: "2026-02-06", shortLabel: "Vie 06", tag: "Pico" },
];

export function IntradayProfileChart({
  filters,
  selectedDate,
  onSelectDate,
}: IntradayProfileChartProps) {
  const [mode, setMode] = useState<IntradayCompareMode>("day");
  const [focusDate, setFocusDate] = useState<string>(
    selectedDate ?? "2026-02-10"
  );

  // Sync focus day whenever user isolates a single date elsewhere on the dashboard
  useEffect(() => {
    if (selectedDate) {
      setFocusDate(selectedDate);
    }
  }, [selectedDate]);

  const profile = useMemo(
    () =>
      getIntradayProfile(filters, {
        focusDate,
        slotMinutes: 5,
      }),
    [filters, focusDate]
  );

  const isPct = filters.viewMode === "pct";

  // Keep only slots where dataset monitoring exists (trims 06:00–06:05 overnight tail)
  // and normalize range tuples so Recharts Area always receives 2-element arrays.
  const chartData = useMemo(() => {
    return profile.slots
      .filter((s) => s.sampleDays > 0)
      .map((s) => ({
        ...s,
        bandOuterSafe: s.bandOuter ?? ([null, null] as [null, null]),
        bandInnerSafe: s.bandInner ?? ([null, null] as [null, null]),
        bandOuterPctSafe: s.bandOuterPct ?? ([null, null] as [null, null]),
      }));
  }, [profile.slots]);

  const yMaxRaw = useMemo(() => {
    let maxVal = 100_000;
    for (const s of chartData) {
      if (s.p90 && s.p90 > maxVal) maxVal = s.p90;
      if (s.thuSatMean && s.thuSatMean > maxVal) maxVal = s.thuSatMean;
      if (s.focusMean && s.focusMean > maxVal) maxVal = s.focusMean;
    }
    return Math.ceil((maxVal * 1.06) / 250_000) * 250_000;
  }, [chartData]);

  const hasPeakWindow = useMemo(
    () =>
      chartData.some((s) => s.slot === "15:00") &&
      chartData.some((s) => s.slot === "17:00"),
    [chartData]
  );
  const has2300Slot = useMemo(
    () => chartData.some((s) => s.slot === "23:00"),
    [chartData]
  );
  const has2330Slot = useMemo(
    () => chartData.some((s) => s.slot === "23:30"),
    [chartData]
  );

  const isIsolatedOnDashboard = selectedDate === profile.focusDate;
  const { insights } = profile;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      {/* Header & Mode Controls */}
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Perfil intradía, banda operativa P10–P90 y estacionalidad (06:10–23:55 COT)
            </h2>
            <span className="rounded-full bg-[#fff1ee] px-2 py-0.5 text-[10px] font-semibold text-[#ff441f]">
              Reloj de 24h · Bloques de 5m
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Superpone los 11 días en un mismo eje horario para separar caídas reales de la
            estacionalidad semanal y las olas programadas de cierre (23:00 y 23:30 COT)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setMode("day")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                mode === "day"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <CalendarSearch className="h-3.5 w-3.5 text-[#ff441f]" />
              Día vs. Banda P10–P90
            </button>
            <button
              type="button"
              onClick={() => setMode("seasonality")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                mode === "seasonality"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Layers className="h-3.5 w-3.5 text-emerald-600" />
              Estacionalidad semanal
            </button>
          </div>
        </div>
      </div>

      {/* Focus Day Selector Bar (visible in "day" mode) */}
      {mode === "day" && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/80 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 font-medium text-slate-600">
              Día comparado:
            </span>
            {QUICK_COMPARE_DAYS.map((qd) => {
              const active = profile.focusDate === qd.date;
              return (
                <button
                  key={qd.date}
                  type="button"
                  onClick={() => setFocusDate(qd.date)}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                    active
                      ? "bg-slate-900 text-white shadow-2xs"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <span>{qd.shortLabel}</span>
                  <span
                    className={`rounded px-1 text-[10px] ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {qd.tag}
                  </span>
                </button>
              );
            })}

            <select
              value={profile.focusDate ?? ""}
              onChange={(e) => setFocusDate(e.target.value)}
              aria-label="Seleccionar fecha a comparar"
              className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono-num text-[11px] font-medium text-slate-800 focus:border-[#ff441f] focus:outline-none"
            >
              {profile.availableDates.map((d) => (
                <option key={d.date} value={d.date}>
                  {d.label} ({d.date}){d.isPartial ? " · Parcial" : ""}
                </option>
              ))}
            </select>
          </div>

          {profile.focusDate && (
            <button
              type="button"
              onClick={() => onSelectDate(profile.focusDate!)}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                isIsolatedOnDashboard
                  ? "border-[#ff441f]/30 bg-[#fff1ee] text-[#ff441f] hover:bg-[#ffe4de]"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900"
              }`}
            >
              {isIsolatedOnDashboard
                ? "Día aislado en tablero (clic para ver 10 días)"
                : "Aislar este día en todo el tablero"}
            </button>
          )}
        </div>
      )}

      {/* Quantified Insight Strip */}
      <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Meseta pico diurna</span>
            <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <p className="mt-0.5 font-mono-num text-xs font-semibold text-slate-900">
            {formatCompactStores(insights.peakMedianStores)} mediana @{" "}
            {insights.peakSlot}
          </p>
          <p className="text-[11px] text-slate-500">
            Máxima actividad comercial 15:00–17:00 COT
          </p>
        </div>

        <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Estacionalidad Jue–Sáb vs. Lun–Mié</span>
            <Layers className="h-3.5 w-3.5 text-indigo-600" />
          </div>
          <p className="mt-0.5 font-mono-num text-xs font-semibold text-emerald-700">
            +{insights.thuSatVsMonWedPct.toFixed(1)}% (
            {formatCompactStores(insights.thuSatPeakStores)} vs.{" "}
            {formatCompactStores(insights.monWedPeakStores)})
          </p>
          <p className="text-[11px] text-slate-500">
            Pico comercial de fin de semana vs. inicio de semana
          </p>
        </div>

        <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>Olas de cierre programadas</span>
            <Clock className="h-3.5 w-3.5 text-amber-600" />
          </div>
          <p className="mt-0.5 font-mono-num text-xs font-semibold text-slate-900">
            23:00 ({insights.closingWave2300DropPct.toFixed(1)}%) · 23:30 (
            {insights.closingWave2330DropPct.toFixed(1)}%)
          </p>
          <p className="text-[11px] text-slate-500">
            Cierres normales de tiendas, no incidentes SLA
          </p>
        </div>

        <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>
              {mode === "day" && profile.focusDateLabel
                ? `Diagnóstico · ${profile.focusDateLabel}`
                : "Perfil dominical (Dom)"}
            </span>
            <TrendingDown className="h-3.5 w-3.5 text-rose-500" />
          </div>
          {mode === "day" && profile.focusDateLabel ? (
            <>
              <p
                className={`mt-0.5 font-mono-num text-xs font-semibold ${
                  (insights.focusBelowP10Minutes ?? 0) >= 45
                    ? "text-rose-600"
                    : (insights.focusBelowP10Minutes ?? 0) > 0
                      ? "text-amber-700"
                      : "text-emerald-700"
                }`}
              >
                {formatDuration(insights.focusBelowP10Minutes ?? 0)} bajo banda
                P10
              </p>
              <p className="text-[11px] text-slate-500">
                {insights.focusWorstSlot
                  ? `Mín. relativo: ${insights.focusWorstSlot.pctOfMedian.toFixed(1)}% @ ${insights.focusWorstSlot.slot}`
                  : "Dentro del rango histórico normal"}
              </p>
            </>
          ) : (
            <>
              <p className="mt-0.5 font-mono-num text-xs font-semibold text-amber-700">
                Pico {formatCompactStores(insights.sunPeakStores)}
              </p>
              <p className="text-[11px] text-slate-500">
                Arranque matutino más lento y cierre anticipado
              </p>
            </>
          )}
        </div>
      </div>

      {/* Legend Pills */}
      <div className="mb-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-xs border border-slate-300 bg-slate-200/80" />
          Banda normal P10–P90
        </span>
        {!isPct && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded-xs bg-indigo-200/70" />
            Rango intercuartil P25–P75
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-500" />
          {isPct ? "Mediana esperada (100%)" : "Mediana histórica"}
        </span>

        {mode === "day" ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-900">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ff441f]" />
            {profile.focusDateLabel ?? "Día seleccionado"}
          </span>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-800">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
              Pico comercial (Jue–Sáb)
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-blue-800">
              <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
              Entre semana (Lun–Mié)
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-amber-800">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
              Domingo (Dom)
            </span>
          </>
        )}

        {has2300Slot && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-0.5 border-l-2 border-dotted border-amber-600" />
            Olas de cierre (23:00 / 23:30)
          </span>
        )}
      </div>

      {/* Chart Canvas */}
      <div className="h-[320px] w-full">
        {chartData.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            No hay observaciones intradía en la ventana horaria seleccionada.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={chartData}
              margin={{ top: 10, right: 14, left: 4, bottom: 4 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#e2e8f0"
                vertical={false}
              />
              <XAxis
                dataKey="slot"
                tick={{ fontSize: 11, fill: "#64748b" }}
                minTickGap={34}
                tickLine={false}
                axisLine={{ stroke: "#cbd5e1" }}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#64748b" }}
                tickLine={false}
                axisLine={false}
                width={56}
                domain={isPct ? [0, 140] : [0, yMaxRaw]}
                tickFormatter={(v: number) =>
                  isPct ? `${v}%` : formatCompactStores(v)
                }
              />

              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0]?.payload as
                    | IntradaySlotPoint
                    | undefined;
                  if (!pt || pt.median === null) return null;

                  const belowP10 =
                    mode === "day" &&
                    pt.focusMean !== null &&
                    pt.p10 !== null &&
                    pt.focusMean < pt.p10;

                  return (
                    <div className="rounded-lg border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur-xs">
                      <div className="flex items-center justify-between gap-4">
                        <p className="font-semibold text-slate-900">
                          Bloque {pt.slot} COT
                        </p>
                        <span className="font-mono-num text-[10px] text-slate-400">
                          {pt.sampleDays} días base
                        </span>
                      </div>

                      <div className="mt-1.5 space-y-1 font-mono-num">
                        {mode === "day" ? (
                          <>
                            <div className="flex justify-between gap-5">
                              <span className="text-slate-500">
                                {profile.focusDateLabel ?? "Día"}:
                              </span>
                              {pt.focusMean !== null ? (
                                <span
                                  className={`font-semibold ${
                                    belowP10
                                      ? "text-rose-600"
                                      : "text-[#ff441f]"
                                  }`}
                                >
                                  {formatExactStores(pt.focusMean)} (
                                  {pt.focusPct?.toFixed(1)}%)
                                </span>
                              ) : (
                                <span className="italic text-amber-700">
                                  Sin monitoreo / Brecha CSV
                                </span>
                              )}
                            </div>
                            {pt.focusMin !== null &&
                              pt.focusMean !== null &&
                              pt.focusMin !== pt.focusMean && (
                                <div className="flex justify-between gap-5 text-[11px]">
                                  <span className="text-slate-400">
                                    Mín. 10s del bloque:
                                  </span>
                                  <span className="text-slate-600">
                                    {formatExactStores(pt.focusMin)}
                                  </span>
                                </div>
                              )}
                          </>
                        ) : (
                          <>
                            <div className="flex justify-between gap-5">
                              <span className="text-emerald-700">
                                Jue–Sáb (Pico):
                              </span>
                              <span className="font-semibold text-emerald-700">
                                {formatExactStores(pt.thuSatMean)} (
                                {pt.thuSatPct?.toFixed(1)}%)
                              </span>
                            </div>
                            <div className="flex justify-between gap-5">
                              <span className="text-blue-700">
                                Lun–Mié (Estándar):
                              </span>
                              <span className="font-semibold text-blue-700">
                                {formatExactStores(pt.monWedMean)} (
                                {pt.monWedPct?.toFixed(1)}%)
                              </span>
                            </div>
                            <div className="flex justify-between gap-5">
                              <span className="text-amber-700">
                                Domingo (Dom):
                              </span>
                              <span className="font-semibold text-amber-700">
                                {formatExactStores(pt.sunMean)} (
                                {pt.sunPct?.toFixed(1)}%)
                              </span>
                            </div>
                          </>
                        )}

                        <div className="border-t border-slate-100 pt-1">
                          <div className="flex justify-between gap-5">
                            <span className="text-slate-500">
                              Mediana histórica:
                            </span>
                            <span className="text-slate-800">
                              {formatExactStores(pt.median)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-5 text-[11px]">
                            <span className="text-slate-400">
                              Banda P10–P90:
                            </span>
                            <span className="text-slate-600">
                              {formatCompactStores(pt.p10)} –{" "}
                              {formatCompactStores(pt.p90)}
                            </span>
                          </div>
                        </div>

                        {belowP10 && (
                          <div className="mt-1 rounded bg-rose-50 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-rose-700">
                            Por debajo del percentil 10 histórico
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }}
              />

              {/* Subtle peak commercial plateau shading (15:00-17:00 COT) */}
              {hasPeakWindow && (
                <ReferenceArea
                  x1="15:00"
                  x2="17:00"
                  fill="#10b981"
                  fillOpacity={0.05}
                />
              )}

              {/* Outer P10-P90 historical envelope */}
              <Area
                type="monotone"
                dataKey={isPct ? "bandOuterPctSafe" : "bandOuterSafe"}
                stroke="#cbd5e1"
                strokeWidth={1}
                fill="#cbd5e1"
                fillOpacity={0.35}
                connectNulls={false}
                isAnimationActive={false}
              />

              {/* Inner P25-P75 interquartile envelope (raw stores mode) */}
              {!isPct && (
                <Area
                  type="monotone"
                  dataKey="bandInnerSafe"
                  stroke="none"
                  fill="#a5b4fc"
                  fillOpacity={0.28}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              )}

              {/* Historical median baseline */}
              {isPct ? (
                <>
                  <ReferenceLine
                    y={100}
                    stroke="#64748b"
                    strokeDasharray="4 4"
                    strokeWidth={1.3}
                  />
                  <ReferenceLine
                    y={filters.thresholdPct}
                    stroke="#e11d48"
                    strokeDasharray="5 3"
                    strokeWidth={1.4}
                  />
                </>
              ) : (
                <Line
                  type="monotone"
                  dataKey="median"
                  stroke="#64748b"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              )}

              {/* Scheduled 23:00 and 23:30 closing-wave markers */}
              {has2300Slot && (
                <ReferenceLine
                  x="23:00"
                  stroke="#d97706"
                  strokeDasharray="3 3"
                  strokeWidth={1.2}
                />
              )}
              {has2330Slot && (
                <ReferenceLine
                  x="23:30"
                  stroke="#d97706"
                  strokeDasharray="3 3"
                  strokeWidth={1.2}
                />
              )}

              {/* Foreground comparison series */}
              {mode === "day" ? (
                <Line
                  type="monotone"
                  dataKey={isPct ? "focusPct" : "focusMean"}
                  stroke="#ff441f"
                  strokeWidth={2.2}
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ) : (
                <>
                  <Line
                    type="monotone"
                    dataKey={isPct ? "thuSatPct" : "thuSatMean"}
                    stroke="#059669"
                    strokeWidth={2.1}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey={isPct ? "monWedPct" : "monWedMean"}
                    stroke="#2563eb"
                    strokeWidth={1.9}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey={isPct ? "sunPct" : "sunMean"}
                    stroke="#d97706"
                    strokeWidth={1.8}
                    dot={false}
                    connectNulls={false}
                    isAnimationActive={false}
                  />
                </>
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}

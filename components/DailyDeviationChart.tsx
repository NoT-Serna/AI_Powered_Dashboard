"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DailyHealthRecord } from "@/lib/types";
import { formatCompactStores, formatDuration } from "@/lib/format";

interface DailyDeviationChartProps {
  daily: DailyHealthRecord[];
  thresholdPct: number;
  selectedDate?: string | null;
  onSelectDate: (date: string) => void;
}

export function DailyDeviationChart({
  daily,
  thresholdPct,
  selectedDate,
  onSelectDate,
}: DailyDeviationChartProps) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Índice diario de disponibilidad vs. línea base
          </h2>
          <p className="text-xs text-slate-500">
            Haz clic en cualquier barra para aislar ese día · Destaca la caída por
            festivo del Lun 02 Feb y el impacto del incidente del Mar 10 Feb
          </p>
        </div>
      </div>

      <div className="h-[250px] w-full">
        {daily.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            No hay registros diarios en el rango filtrado.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={daily}
              margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#e2e8f0"
                vertical={false}
              />
              <XAxis
                dataKey="dayLabel"
                tick={{ fontSize: 11, fill: "#64748b" }}
                tickLine={false}
                axisLine={{ stroke: "#cbd5e1" }}
              />
              <YAxis
                domain={[65, 118]}
                tick={{ fontSize: 11, fill: "#64748b" }}
                tickLine={false}
                axisLine={false}
                width={42}
                tickFormatter={(v: number) => `${v}%`}
              />
              <ReferenceLine
                y={100}
                stroke="#64748b"
                strokeDasharray="4 4"
                strokeWidth={1.2}
              />
              <ReferenceLine
                y={thresholdPct}
                stroke="#e11d48"
                strokeDasharray="4 4"
                strokeWidth={1.2}
              />
              <Tooltip
                cursor={{ fill: "#f1f5f9" }}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const d = payload[0].payload as DailyHealthRecord;
                  return (
                    <div className="rounded-lg border border-slate-200 bg-white/95 p-3 text-xs shadow-lg">
                      <p className="font-semibold text-slate-900">
                        {d.date} ({d.dayLabel})
                        {d.isPartialDay ? " · Día parcial" : ""}
                      </p>
                      <div className="mt-1.5 space-y-1 font-mono-num">
                        <div className="flex justify-between gap-4">
                          <span className="text-slate-500">Índice prom.:</span>
                          <span className="font-semibold text-slate-900">
                            {d.avgAvailabilityIndex.toFixed(1)}%
                          </span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-slate-500">Uptime SLA:</span>
                          <span className="font-semibold text-slate-900">
                            {d.slaUptimePct.toFixed(2)}%
                          </span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-slate-500">Pico de tiendas:</span>
                          <span>{formatCompactStores(d.peakStores)}</span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-slate-500">Degradado:</span>
                          <span
                            className={
                              d.degradedMinutes > 0
                                ? "font-semibold text-rose-600"
                                : "text-emerald-600"
                            }
                          >
                            {formatDuration(d.degradedMinutes)} (
                            {d.incidentCount} inc.)
                          </span>
                        </div>
                        {d.missingExportMinutes > 0 && (
                          <div className="flex justify-between gap-4 text-amber-700">
                            <span>Brecha de exportación:</span>
                            <span>{d.missingExportMinutes.toFixed(1)}m</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="avgAvailabilityIndex"
                radius={[6, 6, 0, 0]}
                cursor="pointer"
                isAnimationActive={false}
                onClick={(entry) => {
                  if (entry?.date) onSelectDate(String(entry.date));
                }}
              >
                {daily.map((d) => {
                  const isSelected = selectedDate === d.date;
                  let fill = "#10b981"; // emerald healthy
                  if (d.degradedMinutes >= 60 || d.avgAvailabilityIndex < 88) {
                    fill = "#f43f5e"; // rose
                  } else if (
                    d.degradedMinutes > 0 ||
                    d.avgAvailabilityIndex < 96
                  ) {
                    fill = "#f59e0b"; // amber
                  }
                  return (
                    <Cell
                      key={d.date}
                      fill={fill}
                      fillOpacity={isSelected ? 1 : 0.85}
                      stroke={isSelected ? "#0f172a" : "none"}
                      strokeWidth={isSelected ? 2 : 0}
                    />
                  );
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}

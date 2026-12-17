"use client";

import { useState } from "react";
import type { HeatmapCell } from "@/lib/types";
import { formatCompactStores, formatExactStores } from "@/lib/format";

interface AvailabilityHeatmapProps {
  groupBy: "date_hour" | "weekday_hour";
  onGroupByChange: (g: "date_hour" | "weekday_hour") => void;
  rows: Array<{ key: string; label: string }>;
  hours: number[];
  cells: HeatmapCell[];
  onSelectDate?: (date: string) => void;
}

function getDeviationCellStyle(cell: HeatmapCell): string {
  if (cell.status === "missing" || cell.deviationPct === null) {
    return "bg-hatched-gap text-slate-400 border border-slate-200/80";
  }
  const dev = cell.deviationPct;
  if (dev <= -35) return "bg-rose-600 text-white font-semibold";
  if (dev <= -20) return "bg-rose-400 text-white font-medium";
  if (dev <= -12) return "bg-amber-300 text-amber-950 font-medium";
  if (dev <= -5) return "bg-amber-100 text-amber-900";
  if (dev < 5) return "bg-slate-100 text-slate-700";
  if (dev < 12) return "bg-emerald-100 text-emerald-900";
  return "bg-emerald-300 text-emerald-950 font-medium";
}

function getRawCellStyle(cell: HeatmapCell): string {
  if (cell.status === "missing" || cell.meanStores === null) {
    return "bg-hatched-gap text-slate-400 border border-slate-200/80";
  }
  const m = cell.meanStores / 1_000_000;
  if (m >= 5.5) return "bg-emerald-600 text-white font-semibold";
  if (m >= 4.5) return "bg-emerald-500 text-white";
  if (m >= 3.5) return "bg-emerald-300 text-emerald-950";
  if (m >= 2.0) return "bg-emerald-100 text-emerald-900";
  if (m >= 0.5) return "bg-slate-100 text-slate-700";
  return "bg-slate-50 text-slate-500";
}

export function AvailabilityHeatmap({
  groupBy,
  onGroupByChange,
  rows,
  hours,
  cells,
  onSelectDate,
}: AvailabilityHeatmapProps) {
  const [colorMode, setColorMode] = useState<"deviation" | "raw">("deviation");
  const [hovered, setHovered] = useState<HeatmapCell | null>(null);

  const cellMap = new Map<string, HeatmapCell>();
  for (const c of cells) cellMap.set(`${c.rowKey}|${c.hour}`, c);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Mapa de calor de disponibilidad ({groupBy === "date_hour" ? "Fecha × Hora" : "Día de semana × Hora"})
          </h2>
          <p className="text-xs text-slate-500">
            Las celdas rayadas indican horas sin datos/monitoreo (ej. Dom 08 Feb h19) · Horas 06:00–23:59 COT
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => onGroupByChange("date_hour")}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                groupBy === "date_hour"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Por fecha
            </button>
            <button
              type="button"
              onClick={() => onGroupByChange("weekday_hour")}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                groupBy === "weekday_hour"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Por día de semana
            </button>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setColorMode("deviation")}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                colorMode === "deviation"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              % vs. Línea base
            </button>
            <button
              type="button"
              onClick={() => setColorMode("raw")}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                colorMode === "raw"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Promedio tiendas
            </button>
          </div>
        </div>
      </div>

      {/* Live hover readout bar */}
      <div className="mb-2.5 flex min-h-[28px] flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1 text-xs">
        {hovered ? (
          hovered.status === "missing" ? (
            <span className="text-slate-600">
              <strong className="text-slate-900">
                {hovered.rowLabel} · {String(hovered.hour).padStart(2, "0")}:00
              </strong>{" "}
              — Sin monitoreo / Datos de exportación faltantes (excluido del SLA)
            </span>
          ) : (
            <span className="font-mono-num text-slate-700">
              <strong className="font-sans text-slate-900">
                {hovered.rowLabel} · {String(hovered.hour).padStart(2, "0")}:00–
                {String(hovered.hour).padStart(2, "0")}:59
              </strong>{" "}
              | Promedio: <strong>{formatExactStores(hovered.meanStores)}</strong> |
              Esperado: {formatExactStores(hovered.baselineStores)} | Desviación:{" "}
              <strong
                className={
                  (hovered.deviationPct ?? 0) <= -15
                    ? "text-rose-600"
                    : (hovered.deviationPct ?? 0) >= 0
                      ? "text-emerald-600"
                      : "text-amber-700"
                }
              >
                {(hovered.deviationPct ?? 0) >= 0 ? "+" : ""}
                {hovered.deviationPct?.toFixed(1)}%
              </strong>{" "}
              | Mín.: {formatExactStores(hovered.minStores)} ({hovered.sampleMinutes}m)
            </span>
          )
        ) : (
          <span className="text-slate-400">
            Pasa el cursor sobre cualquier celda para ver cifras exactas por hora · Haz clic en una fila de fecha para filtrar ese día
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1 text-[11px]">
          <thead>
            <tr>
              <th className="w-24 text-left font-medium text-slate-500">
                {groupBy === "date_hour" ? "Fecha" : "Día"}
              </th>
              {hours.map((h) => (
                <th
                  key={h}
                  className="min-w-[34px] text-center font-mono-num font-medium text-slate-500"
                >
                  {String(h).padStart(2, "0")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="whitespace-nowrap pr-2 font-mono-num text-xs font-medium text-slate-700">
                  {r.label}
                </td>
                {hours.map((h) => {
                  const cell = cellMap.get(`${r.key}|${h}`);
                  if (!cell) return <td key={h} />;
                  const styleClass =
                    colorMode === "deviation"
                      ? getDeviationCellStyle(cell)
                      : getRawCellStyle(cell);
                  const display =
                    cell.status === "missing"
                      ? "—"
                      : colorMode === "deviation"
                        ? `${(cell.deviationPct ?? 0) > 0 ? "+" : ""}${Math.round(
                            cell.deviationPct ?? 0
                          )}%`
                        : formatCompactStores(cell.meanStores).replace("M", "");

                  return (
                    <td key={h} className="p-0">
                      <button
                        type="button"
                        onMouseEnter={() => setHovered(cell)}
                        onMouseLeave={() => setHovered(null)}
                        onClick={() => {
                          if (groupBy === "date_hour" && onSelectDate) {
                            onSelectDate(r.key);
                          }
                        }}
                        className={`flex h-7 w-full items-center justify-center rounded-md font-mono-num text-[10px] transition hover:ring-2 hover:ring-slate-900/50 ${styleClass}`}
                      >
                        {display}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Legend */}
      <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
        {colorMode === "deviation" ? (
          <>
            <span className="inline-flex items-center gap-1">
              <span className="h-3 w-3 rounded-xs bg-rose-600" /> ≤ −35% (Crítico)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-3 w-3 rounded-xs bg-rose-400" /> −35% a −20%
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-3 w-3 rounded-xs bg-amber-300" /> −20% a −12%
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-3 w-3 rounded-xs bg-slate-100 border border-slate-200" /> Normal (±5%)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-3 w-3 rounded-xs bg-emerald-200" /> Sobre línea base
            </span>
          </>
        ) : (
          <span>Los valores muestran el promedio de tiendas visibles (en millones cuando ≥ 1M)</span>
        )}
        <span className="inline-flex items-center gap-1">
          <span className="h-3 w-3 rounded-xs border border-slate-300 bg-hatched-gap" />{" "}
          Faltante / Sin monitoreo
        </span>
      </div>
    </section>
  );
}

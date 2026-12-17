"use client";

import { useMemo, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpDown,
  Info,
  Search,
  ZoomIn,
} from "lucide-react";
import type { IncidentRecord } from "@/lib/types";
import {
  formatCompactStores,
  formatDuration,
  formatExactStores,
} from "@/lib/format";

interface IncidentTableProps {
  incidents: IncidentRecord[];
  onZoomIncident: (incident: IncidentRecord) => void;
  onFocusDate: (date: string) => void;
}

type SortKey = "severity" | "startEpoch" | "durationMin" | "dropVsPreEventPct" | "peakStoresLost";

export function IncidentTable({
  incidents,
  onZoomIncident,
  onFocusDate,
}: IncidentTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>("peakStoresLost");
  const [sortAsc, setSortAsc] = useState(false);

  const sorted = useMemo(() => {
    const sevRank = { critical: 3, major: 2, minor: 1 };
    return [...incidents].sort((a, b) => {
      let diff = 0;
      if (sortKey === "severity") {
        diff = sevRank[a.severity] - sevRank[b.severity];
      } else if (sortKey === "dropVsPreEventPct") {
        // More negative is worse -> flip sign for descending
        diff = b.dropVsPreEventPct - a.dropVsPreEventPct;
      } else {
        diff = a[sortKey] - b[sortKey];
      }
      return sortAsc ? diff : -diff;
    });
  }, [incidents, sortKey, sortAsc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Explorador de incidentes y ventanas degradadas
          </h2>
          <p className="text-xs text-slate-500">
            Caídas de disponibilidad por debajo del umbral SLA o desplomes ≥15% en 5 min · Haz clic en{" "}
            <strong>Zoom 10s</strong> para inspeccionar telemetría cruda cada 10 segundos
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono-num text-xs font-medium text-slate-700">
          {incidents.length} episodio{incidents.length === 1 ? "" : "s"}
        </span>
      </div>

      {sorted.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">
          <Search className="mb-2 h-5 w-5 text-slate-400" />
          No se detectaron incidentes para el rango de fechas y umbral SLA actuales.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("severity")}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Severidad <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("startEpoch")}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Ventana (COT) <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("durationMin")}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Duración <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right">Previo → Mínimo</th>
                <th className="py-2 pr-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("dropVsPreEventPct")}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Caída % <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 pr-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort("peakStoresLost")}
                    className="inline-flex items-center gap-1 hover:text-slate-900"
                  >
                    Pico perdido <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-2 text-right">Inspeccionar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sorted.map((inc) => {
                const badge =
                  inc.severity === "critical"
                    ? {
                        cls: "bg-rose-100 text-rose-700 border-rose-200",
                        icon: AlertOctagon,
                        text: "Crítico",
                      }
                    : inc.severity === "major"
                      ? {
                          cls: "bg-amber-100 text-amber-800 border-amber-200",
                          icon: AlertTriangle,
                          text: "Mayor",
                        }
                      : {
                          cls: "bg-slate-100 text-slate-700 border-slate-200",
                          icon: Info,
                          text: "Menor",
                        };
                const Icon = badge.icon;

                return (
                  <tr
                    key={inc.id}
                    className="transition hover:bg-slate-50/80"
                  >
                    <td className="py-2.5 pr-3">
                      <div className="flex flex-col items-start gap-1">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                        >
                          <Icon className="h-3 w-3" />
                          {badge.text}
                        </span>
                        {inc.category === "sustained_depression" && (
                          <span className="text-[10px] font-medium text-indigo-600">
                            Depresión sostenida
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <button
                        type="button"
                        onClick={() => onFocusDate(inc.date)}
                        className="text-left hover:underline"
                      >
                        <div className="font-semibold text-slate-900">
                          {inc.dayOfWeek.slice(0, 3)}, {inc.date}
                        </div>
                        <div className="font-mono-num text-[11px] text-slate-500">
                          {inc.startTs.slice(11, 16)} – {inc.endTs.slice(11, 16)}
                        </div>
                      </button>
                      {inc.adjacentGap && (
                        <span className="mt-1 inline-block rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                          Brecha de exportación adyacente +{inc.adjacentGap.missingMinutes.toFixed(0)}m
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-num font-medium text-slate-800">
                      {formatDuration(inc.durationMin)}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-num text-slate-700">
                      <div>
                        {formatCompactStores(inc.preEventStores)} →{" "}
                        <strong className="text-slate-900">
                          {formatCompactStores(inc.troughStores)}
                        </strong>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {inc.pctOfBaseline.toFixed(1)}% de base @{" "}
                        {inc.troughTs.slice(11, 19)}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-num font-semibold">
                      <span
                        className={
                          inc.dropVsPreEventPct <= -40
                            ? "text-rose-600"
                            : inc.dropVsPreEventPct <= -20
                              ? "text-amber-600"
                              : "text-slate-700"
                        }
                      >
                        {inc.dropVsPreEventPct.toFixed(1)}%
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-num text-slate-700">
                      <span title={formatExactStores(inc.peakStoresLost)}>
                        −{formatCompactStores(inc.peakStoresLost)}
                      </span>
                    </td>
                    <td className="py-2.5 text-right">
                      {inc.has10sZoom ? (
                        <button
                          type="button"
                          onClick={() => onZoomIncident(inc)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 shadow-2xs transition hover:border-[#ff441f] hover:text-[#ff441f]"
                        >
                          <ZoomIn className="h-3.5 w-3.5" />
                          Zoom 10s
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onFocusDate(inc.date)}
                          className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                        >
                          Ver día
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

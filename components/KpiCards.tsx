"use client";

import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  TrendingUp,
} from "lucide-react";
import type { SummaryResult } from "@/lib/types";
import {
  formatCompactStores,
  formatDuration,
  formatIsoTime,
} from "@/lib/format";

interface KpiCardsProps {
  summary: SummaryResult;
}

export function KpiCards({ summary }: KpiCardsProps) {
  const uptimeTone =
    summary.slaUptimePct >= 97
      ? "text-emerald-700 bg-emerald-50 border-emerald-200"
      : summary.slaUptimePct >= 90
        ? "text-amber-700 bg-amber-50 border-amber-200"
        : "text-rose-700 bg-rose-50 border-rose-200";

  const indexTone =
    summary.avgAvailabilityIndex >= 98
      ? "text-emerald-600"
      : summary.avgAvailabilityIndex >= 90
        ? "text-amber-600"
        : "text-rose-600";

  const cards = [
    {
      label: "Disponibilidad SLA operativa",
      value: `${summary.slaUptimePct.toFixed(2)}%`,
      sub: `Minutos activos ≥ ${summary.thresholdPct}% de línea base`,
      icon: CheckCircle2,
      badge: `${summary.activeMonitoredMinutes.toLocaleString("es-MX")}m monitoreados`,
      toneClass: uptimeTone,
    },
    {
      label: "Índice prom. de disponibilidad",
      value: `${summary.avgAvailabilityIndex.toFixed(1)}%`,
      sub: "Observado vs. mediana por minuto del día",
      icon: Activity,
      badge: `Activo 07:00–23:45 COT`,
      valueClass: indexTone,
    },
    {
      label: "Pico / Prom. tiendas visibles",
      value: formatCompactStores(summary.peakVisibleStores),
      sub: `Prom. ${formatCompactStores(summary.avgVisibleStores)} · Pico ${formatIsoTime(
        summary.peakTimestamp
      )}`,
      icon: TrendingUp,
      badge: `Med. ${formatCompactStores(summary.medianVisibleStores)}`,
    },
    {
      label: "Incidentes detectados",
      value: String(summary.incidentCount),
      sub: `${summary.criticalIncidentCount} críticos · ${summary.majorIncidentCount} mayores`,
      icon: AlertTriangle,
      valueClass:
        summary.criticalIncidentCount > 0
          ? "text-rose-600"
          : summary.incidentCount > 0
            ? "text-amber-600"
            : "text-emerald-600",
    },
    {
      label: "Tiempo total degradado",
      value: formatDuration(summary.totalDegradedMinutes),
      sub: `${summary.totalDegradedMinutes.toLocaleString("es-MX")} min activos por debajo de ${
        summary.thresholdPct
      }%`,
      icon: Clock,
      valueClass:
        summary.totalDegradedMinutes > 120
          ? "text-rose-600"
          : summary.totalDegradedMinutes > 0
            ? "text-amber-600"
            : "text-emerald-600",
    },
    {
      label: "Cobertura de telemetría",
      value: `${summary.coveragePct.toFixed(2)}%`,
      sub: `${summary.exportGapCount} brecha${
        summary.exportGapCount === 1 ? "" : "s"
      } de exportación (${summary.missingExportMinutes.toFixed(1)}m) · ${
        summary.overnightGapCount
      } ventanas nocturnas`,
      icon: Database,
      badge: "Brechas excluidas del SLA",
    },
  ];

  return (
    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-slate-300"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">
                {card.label}
              </span>
              <span
                className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border ${
                  card.toneClass ??
                  "border-slate-200 bg-slate-50 text-slate-600"
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span
                className={`font-mono-num text-2xl font-bold tracking-tight ${
                  card.valueClass ?? "text-slate-900"
                }`}
              >
                {card.value}
              </span>
              {card.badge && (
                <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono-num text-[11px] font-medium text-slate-600">
                  {card.badge}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">{card.sub}</p>
          </div>
        );
      })}
    </section>
  );
}

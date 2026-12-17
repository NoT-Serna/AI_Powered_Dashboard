import { tool } from "ai";
import { z } from "zod";
import { DATASET_META } from "./data";
import {
  getDailyHealth,
  getDataGaps,
  getIntradayProfile,
  getPatterns,
  getSummary,
  getTimeseries,
  listIncidents,
} from "./metrics";
import type { DashboardFilters } from "./types";

const dateParam = z
  .string()
  .optional()
  .describe(
    `Fecha o marca de tiempo ISO de inicio/fin en COT (GMT-5), entre ${DATASET_META.minDate} y ${DATASET_META.maxDate}, ej. "2026-02-10" o "2026-02-10T15:00:00-05:00". Omitir para usar el filtro activo del tablero.`
  );

export function buildAvailabilityTools(activeFilters: DashboardFilters) {
  return {
    get_summary: tool({
      description:
        "Calcula los KPI principales (% de disponibilidad SLA operativa, índice promedio de disponibilidad % vs línea base, promedio/mediana/pico de tiendas visibles, conteo de incidentes, minutos degradados y % de cobertura de datos) para un rango de fechas y umbral SLA opcional.",
      inputSchema: z.object({
        from: dateParam,
        to: dateParam,
        hourStart: z.number().int().min(0).max(23).optional(),
        hourEnd: z.number().int().min(0).max(23).optional(),
        thresholdPct: z
          .number()
          .min(50)
          .max(98)
          .optional()
          .describe("Porcentaje de umbral SLA respecto a la línea base (por defecto 85)."),
      }),
      execute: async (args) => {
        const merged: Partial<DashboardFilters> = {
          ...activeFilters,
          ...(args.from ? { from: args.from } : {}),
          ...(args.to ? { to: args.to } : {}),
          ...(args.hourStart !== undefined ? { hourStart: args.hourStart } : {}),
          ...(args.hourEnd !== undefined ? { hourEnd: args.hourEnd } : {}),
          ...(args.thresholdPct !== undefined
            ? { thresholdPct: args.thresholdPct }
            : {}),
        };
        return {
          summary: getSummary(merged),
          dailyHealth: getDailyHealth(merged),
        };
      },
    }),

    list_incidents: tool({
      description:
        "Lista y ordena los incidentes/caídas de disponibilidad de tiendas detectados (hora de inicio/fin en COT, duración, tiendas previas al evento, mínimo exacto de 10s, % de caída, pico de tiendas perdidas, severidad, categoría y brechas de datos adyacentes).",
      inputSchema: z.object({
        from: dateParam,
        to: dateParam,
        thresholdPct: z.number().min(50).max(98).optional(),
        limit: z
          .number()
          .int()
          .min(1)
          .max(10)
          .optional()
          .describe("Número máximo de incidentes a devolver (por defecto 6)."),
      }),
      execute: async (args) => {
        const merged: Partial<DashboardFilters> = {
          ...activeFilters,
          ...(args.from ? { from: args.from } : {}),
          ...(args.to ? { to: args.to } : {}),
          ...(args.thresholdPct !== undefined
            ? { thresholdPct: args.thresholdPct }
            : {}),
        };
        const incidents = listIncidents(merged, args.limit ?? 6);
        return {
          dateRange: {
            from: merged.from,
            to: merged.to,
            timezone: DATASET_META.timezone,
          },
          thresholdPct: merged.thresholdPct,
          totalFound: incidents.length,
          incidents: incidents.map((i) => ({
            date: i.date,
            day: i.dayOfWeek,
            start: i.startTs,
            end: i.endTs,
            durationMin: i.durationMin,
            preEvent: i.preEventStores,
            trough: i.troughStores,
            troughAt: i.troughTs,
            pctOfBase: i.pctOfBaseline,
            dropPct: i.dropVsPreEventPct,
            peakLost: i.peakStoresLost,
            severity: i.severity,
            category: i.category,
            adjacentGap: i.adjacentGap
              ? `${i.adjacentGap.type} ${i.adjacentGap.startTs.slice(11, 16)}-${i.adjacentGap.endTs.slice(11, 16)} (${i.adjacentGap.missingMinutes}m)`
              : null,
          })),
        };
      },
    }),

    get_timeseries: tool({
      description:
        "Obtiene tiendas visibles observadas frente a la línea base esperada por minuto del día a lo largo del tiempo con granularidad de 1h, 15m, 5m, 1m o 10s (usa 1m o 10s solo para ventanas cortas de incidentes <=2h).",
      inputSchema: z.object({
        from: dateParam,
        to: dateParam,
        granularity: z.enum(["10s", "1m", "5m", "15m", "1h"]).default("1h"),
      }),
      execute: async (args) => {
        const merged: Partial<DashboardFilters> = {
          ...activeFilters,
          ...(args.from ? { from: args.from } : {}),
          ...(args.to ? { to: args.to } : {}),
        };
        const pts = getTimeseries(merged, args.granularity, 60);
        return {
          dateRange: {
            from: merged.from,
            to: merged.to,
            timezone: DATASET_META.timezone,
          },
          granularity: args.granularity,
          pointCount: pts.length,
          points: pts.map((p) => ({
            ts: p.ts,
            observed: p.observed,
            baseline: p.baseline,
            pctOfBaseline: p.pct,
            min: p.min,
            isGapBreak: Boolean(p.isGapBreak),
          })),
        };
      },
    }),

    get_patterns: tool({
      description:
        "Inspecciona patrones horarios de disponibilidad agrupados por fecha × hora o por día de la semana × hora, devolviendo promedio de tiendas, línea base esperada, % de desviación y celdas sin datos.",
      inputSchema: z.object({
        from: dateParam,
        to: dateParam,
        groupBy: z.enum(["date_hour", "weekday_hour"]).default("weekday_hour"),
      }),
      execute: async (args) => {
        const merged: Partial<DashboardFilters> = {
          ...activeFilters,
          ...(args.from ? { from: args.from } : {}),
          ...(args.to ? { to: args.to } : {}),
        };
        const pat = getPatterns(merged, args.groupBy);
        // Summarize compactly per row plus highlight worst/missing cells
        const rowSummaries = pat.rows.map((r) => {
          const rowCells = pat.cells.filter((c) => c.rowKey === r.key);
          const valid = rowCells.filter(
            (c) => c.status !== "missing" && c.meanStores !== null
          );
          const peak = valid.reduce<(typeof valid)[number] | null>(
            (best, cur) =>
              !best || (cur.meanStores ?? 0) > (best.meanStores ?? 0)
                ? cur
                : best,
            null
          );
          const worstDev = valid
            .filter((c) => c.hour >= 7)
            .reduce<(typeof valid)[number] | null>(
              (worst, cur) =>
                !worst || (cur.deviationPct ?? 0) < (worst.deviationPct ?? 0)
                  ? cur
                  : worst,
              null
            );
          const missingHours = rowCells
            .filter((c) => c.status === "missing")
            .map((c) => c.hour);

          return {
            rowKey: r.key,
            label: r.label,
            avgStores:
              valid.length > 0
                ? Math.round(
                    valid.reduce((s, c) => s + (c.meanStores ?? 0), 0) /
                      valid.length
                  )
                : null,
            avgDeviationPct:
              valid.length > 0
                ? Math.round(
                    (valid.reduce((s, c) => s + (c.deviationPct ?? 0), 0) /
                      valid.length) *
                      10
                  ) / 10
                : null,
            peakHour: peak
              ? { hour: peak.hour, meanStores: peak.meanStores }
              : null,
            worstHour: worstDev
              ? {
                  hour: worstDev.hour,
                  meanStores: worstDev.meanStores,
                  deviationPct: worstDev.deviationPct,
                }
              : null,
            missingHours,
          };
        });

        return {
          groupBy: args.groupBy,
          dateRange: {
            from: merged.from,
            to: merged.to,
            timezone: DATASET_META.timezone,
          },
          rows: rowSummaries,
        };
      },
    }),

    get_intraday_profile: tool({
      description:
        "Obtiene el perfil diurno intradía (06:00–23:59 COT en bloques de 15 min) con la banda histórica de percentiles P10–P90 y mediana, la estacionalidad semanal (pico comercial Jue–Sáb vs. Lun–Mié vs. Dom), las olas de cierre programadas (23:00 y 23:30 COT) y la comparación opcional de un día específico frente a la banda P10–P90.",
      inputSchema: z.object({
        focusDate: z
          .string()
          .optional()
          .describe(
            "Fecha opcional YYYY-MM-DD (entre 2026-02-01 y 2026-02-11) para comparar contra la banda intradía P10–P90."
          ),
        hourStart: z.number().int().min(6).max(23).optional(),
        hourEnd: z.number().int().min(6).max(23).optional(),
      }),
      execute: async (args) => {
        const merged: Partial<DashboardFilters> = {
          ...activeFilters,
          ...(args.hourStart !== undefined ? { hourStart: args.hourStart } : {}),
          ...(args.hourEnd !== undefined ? { hourEnd: args.hourEnd } : {}),
        };
        const prof = getIntradayProfile(merged, {
          focusDate: args.focusDate,
          slotMinutes: 15,
        });
        return {
          timezone: DATASET_META.timezone,
          slotMinutes: prof.slotMinutes,
          hourWindow: {
            hourStart: prof.hourStart,
            hourEnd: prof.hourEnd,
          },
          focusDate: prof.focusDate,
          focusDateLabel: prof.focusDateLabel,
          insights: prof.insights,
          slots: prof.slots
            .filter((s) => s.sampleDays > 0)
            .map((s) => ({
              slot: s.slot,
              p10: s.p10,
              median: s.median,
              p90: s.p90,
              thuSatMean: s.thuSatMean,
              monWedMean: s.monWedMean,
              sunMean: s.sunMean,
              focusObserved: s.focusMean,
              focusPctOfMedian: s.focusPct,
            })),
        };
      },
    }),

    get_data_gaps: tool({
      description:
        "Inspecciona ventanas nocturnas programadas sin monitoreo (00:06–06:11 COT) y brechas de exportación CSV faltantes (como el dom 08 feb 19:00–19:59) para no confundir brechas con caídas reales.",
      inputSchema: z.object({
        from: dateParam,
        to: dateParam,
      }),
      execute: async (args) => {
        const merged: Partial<DashboardFilters> = {
          ...activeFilters,
          ...(args.from ? { from: args.from } : {}),
          ...(args.to ? { to: args.to } : {}),
        };
        const gaps = getDataGaps(merged);
        return {
          dateRange: {
            from: merged.from,
            to: merged.to,
            timezone: DATASET_META.timezone,
          },
          totalGaps: gaps.length,
          overnightGaps: gaps.filter((g) => g.type === "overnight").length,
          exportGaps: gaps.filter((g) => g.type !== "overnight"),
          allGaps: gaps.map((g) => ({
            type: g.type,
            startTs: g.startTs,
            endTs: g.endTs,
            missingMinutes: g.missingMinutes,
            description: g.description,
          })),
        };
      },
    }),

    update_dashboard_filters: tool({
      description:
        "Propone actualizar el rango de fechas activo, el umbral SLA o la vista de métrica del tablero cuando el usuario pide enfocar, hacer zoom o filtrar el tablero.",
      inputSchema: z.object({
        from: z
          .string()
          .optional()
          .describe("Fecha de inicio en formato YYYY-MM-DD (entre 2026-02-01 y 2026-02-11)"),
        to: z
          .string()
          .optional()
          .describe("Fecha de fin en formato YYYY-MM-DD (entre 2026-02-01 y 2026-02-11)"),
        thresholdPct: z.number().min(50).max(98).optional(),
        viewMode: z.enum(["raw", "pct"]).optional(),
        reason: z
          .string()
          .describe("Breve explicación del cambio de filtro propuesto"),
      }),
      execute: async (args) => {
        return {
          applied: false,
          proposedFilters: {
            ...(args.from ? { from: args.from } : {}),
            ...(args.to ? { to: args.to } : {}),
            ...(args.thresholdPct !== undefined
              ? { thresholdPct: args.thresholdPct }
              : {}),
            ...(args.viewMode ? { viewMode: args.viewMode } : {}),
          },
          reason: args.reason,
        };
      },
    }),
  };
}

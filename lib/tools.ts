import { tool } from "ai";
import { z } from "zod";
import { DATASET_META } from "./data";
import {
  getDailyHealth,
  getDataGaps,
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
    `Start/end date or ISO timestamp in COT (GMT-5), between ${DATASET_META.minDate} and ${DATASET_META.maxDate}, e.g. "2026-02-10" or "2026-02-10T15:00:00-05:00". Omit to use the active dashboard filter.`
  );

export function buildAvailabilityTools(activeFilters: DashboardFilters) {
  return {
    get_summary: tool({
      description:
        "Compute main KPIs (Operational SLA Uptime %, average availability index % vs baseline, average/median/peak visible stores, incident count, degraded minutes, and data coverage %) for a date range and optional SLA threshold.",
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
          .describe("SLA threshold percentage of baseline (default 85)."),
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
        "List and rank detected store-availability incidents/outages (start/end time in COT, duration, pre-event stores, exact 10s trough, % drop, peak stores lost, severity, category, and adjacent data gaps).",
      inputSchema: z.object({
        from: dateParam,
        to: dateParam,
        thresholdPct: z.number().min(50).max(98).optional(),
        limit: z
          .number()
          .int()
          .min(1)
          .max(25)
          .optional()
          .describe("Maximum number of incidents to return (default 10)."),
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
        const incidents = listIncidents(merged, args.limit ?? 10);
        return {
          dateRange: {
            from: merged.from,
            to: merged.to,
            timezone: DATASET_META.timezone,
          },
          thresholdPct: merged.thresholdPct,
          totalFound: incidents.length,
          incidents: incidents.map((i) => ({
            id: i.id,
            date: i.date,
            dayOfWeek: i.dayOfWeek,
            startTs: i.startTs,
            endTs: i.endTs,
            durationMin: i.durationMin,
            preEventStores: i.preEventStores,
            troughStores: i.troughStores,
            troughTs: i.troughTs,
            baselineAtTrough: i.baselineAtTrough,
            pctOfBaseline: i.pctOfBaseline,
            dropVsPreEventPct: i.dropVsPreEventPct,
            peakStoresLost: i.peakStoresLost,
            severity: i.severity,
            category: i.category,
            adjacentGap: i.adjacentGap
              ? {
                  type: i.adjacentGap.type,
                  startTs: i.adjacentGap.startTs,
                  endTs: i.adjacentGap.endTs,
                  missingMinutes: i.adjacentGap.missingMinutes,
                }
              : null,
          })),
        };
      },
    }),

    get_timeseries: tool({
      description:
        "Fetch observed visible stores vs. expected minute-of-day baseline over time at 1h, 15m, 5m, 1m, or 10s granularity (use 1m or 10s only for short <=2h incident windows).",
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
        "Inspect hourly availability patterns grouped either by date × hour or by weekday × hour, returning mean stores, expected baseline, % deviation, and missing-data cells.",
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

    get_data_gaps: tool({
      description:
        "Inspect scheduled overnight unmonitored windows (00:06–06:11 COT) and missing CSV export gaps (such as Sun Feb 08 19:00–19:59) so gaps are never confused with real outages.",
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
        "Propose updating the dashboard's active date range, hour window, SLA threshold, or metric view when the user asks to focus, zoom, or filter the dashboard.",
      inputSchema: z.object({
        from: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe("Start date YYYY-MM-DD (2026-02-01 to 2026-02-11)"),
        to: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional()
          .describe("End date YYYY-MM-DD (2026-02-01 to 2026-02-11)"),
        thresholdPct: z.number().min(50).max(98).optional(),
        viewMode: z.enum(["raw", "pct"]).optional(),
        reason: z
          .string()
          .describe("Brief explanation of the proposed filter change"),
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

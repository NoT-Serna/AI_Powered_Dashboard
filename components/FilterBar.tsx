"use client";

import { Calendar, RotateCcw, SlidersHorizontal } from "lucide-react";
import type { DashboardFilters, ViewMode } from "@/lib/types";
import { DATASET_META } from "@/lib/data";

interface FilterBarProps {
  filters: DashboardFilters;
  onChange: (next: DashboardFilters) => void;
  onReset: () => void;
}

const PRESETS: Array<{
  label: string;
  badge?: string;
  patch: Partial<DashboardFilters>;
}> = [
  {
    label: "Los 10 días",
    patch: {
      from: DATASET_META.minDate,
      to: DATASET_META.maxDate,
      hourStart: 0,
      hourEnd: 23,
    },
  },
  {
    label: "Mar 10 Feb",
    badge: "−72%",
    patch: {
      from: "2026-02-10",
      to: "2026-02-10",
      hourStart: 6,
      hourEnd: 23,
    },
  },
  {
    label: "Dom 08 Feb",
    badge: "Caída+Brecha",
    patch: {
      from: "2026-02-08",
      to: "2026-02-08",
      hourStart: 6,
      hourEnd: 23,
    },
  },
  {
    label: "Jue 05 Feb",
    badge: "−39%",
    patch: {
      from: "2026-02-05",
      to: "2026-02-05",
      hourStart: 6,
      hourEnd: 23,
    },
  },
  {
    label: "Lun 02 Feb",
    badge: "Festivo",
    patch: {
      from: "2026-02-02",
      to: "2026-02-02",
      hourStart: 6,
      hourEnd: 23,
    },
  },
];

const THRESHOLDS = [80, 85, 90];

export function FilterBar({ filters, onChange, onReset }: FilterBarProps) {
  const fromDateOnly = filters.from.slice(0, 10);
  const toDateOnly = filters.to.slice(0, 10);

  const isPresetActive = (p: Partial<DashboardFilters>) =>
    p.from === fromDateOnly && p.to === toDateOnly;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
      <div className="flex flex-col gap-3">
        {/* Top row: quick presets + reset */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-xs font-medium text-slate-500">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Enfoque rápido:
            </span>
            {PRESETS.map((preset) => {
              const active = isPresetActive(preset.patch);
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onChange({ ...filters, ...preset.patch })}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? "bg-[#ff441f] text-white shadow-xs"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  <span>{preset.label}</span>
                  {preset.badge && (
                    <span
                      className={`rounded px-1 py-0.5 text-[10px] font-semibold ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-white text-slate-600"
                      }`}
                    >
                      {preset.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restablecer
          </button>
        </div>

        {/* Bottom row: date range, hours, threshold, view mode */}
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-2.5 text-xs">
          {/* Date range */}
          <div className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-slate-400" />
            <label className="font-medium text-slate-600">Desde</label>
            <input
              type="date"
              min={DATASET_META.minDate}
              max={DATASET_META.maxDate}
              value={fromDateOnly}
              onChange={(e) => {
                if (!e.target.value) return;
                const nextFrom = e.target.value;
                onChange({
                  ...filters,
                  from: nextFrom,
                  to: nextFrom > toDateOnly ? nextFrom : toDateOnly,
                });
              }}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono-num text-xs text-slate-800 focus:border-[#ff441f] focus:bg-white focus:outline-none"
            />
            <label className="font-medium text-slate-600">Hasta</label>
            <input
              type="date"
              min={DATASET_META.minDate}
              max={DATASET_META.maxDate}
              value={toDateOnly}
              onChange={(e) => {
                if (!e.target.value) return;
                const nextTo = e.target.value;
                onChange({
                  ...filters,
                  from: nextTo < fromDateOnly ? nextTo : fromDateOnly,
                  to: nextTo,
                });
              }}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono-num text-xs text-slate-800 focus:border-[#ff441f] focus:bg-white focus:outline-none"
            />
          </div>

          {/* Hour window */}
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-slate-600">Horas (COT)</span>
            <select
              value={filters.hourStart}
              onChange={(e) => {
                const h = Number(e.target.value);
                onChange({
                  ...filters,
                  hourStart: h,
                  hourEnd: Math.max(h, filters.hourEnd),
                });
              }}
              className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono-num text-xs text-slate-800"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, "0")}:00
                </option>
              ))}
            </select>
            <span className="text-slate-400">–</span>
            <select
              value={filters.hourEnd}
              onChange={(e) => {
                const h = Number(e.target.value);
                onChange({
                  ...filters,
                  hourStart: Math.min(filters.hourStart, h),
                  hourEnd: h,
                });
              }}
              className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-1 font-mono-num text-xs text-slate-800"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {String(h).padStart(2, "0")}:59
                </option>
              ))}
            </select>
          </div>

          {/* SLA Threshold */}
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-slate-600">Umbral SLA</span>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {THRESHOLDS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onChange({ ...filters, thresholdPct: t })}
                  className={`rounded-md px-2 py-0.5 font-mono-num text-xs font-medium transition ${
                    filters.thresholdPct === t
                      ? "bg-slate-900 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {t}%
                </button>
              ))}
            </div>
          </div>

          {/* View Mode */}
          <div className="ml-auto flex items-center gap-1.5">
            <span className="font-medium text-slate-600">Vista de métrica</span>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {(
                [
                  { id: "raw", label: "Tiendas visibles" },
                  { id: "pct", label: "% de línea base" },
                ] as Array<{ id: ViewMode; label: string }>
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onChange({ ...filters, viewMode: mode.id })}
                  className={`rounded-md px-2.5 py-0.5 text-xs font-medium transition ${
                    filters.viewMode === mode.id
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

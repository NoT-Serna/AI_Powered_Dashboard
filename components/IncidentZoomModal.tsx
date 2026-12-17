"use client";

import { X } from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { IncidentRecord } from "@/lib/types";
import { getIncident10sSlice } from "@/lib/metrics";
import {
  formatCompactStores,
  formatDuration,
  formatExactStores,
} from "@/lib/format";

interface IncidentZoomModalProps {
  incident: IncidentRecord | null;
  onClose: () => void;
}

export function IncidentZoomModal({
  incident,
  onClose,
}: IncidentZoomModalProps) {
  if (!incident || !incident.slice10sId) return null;
  const slice = getIncident10sSlice(incident.slice10sId);
  if (!slice) return null;

  const data = slice.ticks.map((tk) => ({
    ts: tk.ts,
    time: tk.ts.slice(11, 19),
    val: tk.val,
    baseline: tk.baseline,
    pct: tk.pct,
  }));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-rose-700">
                {incident.severity} · 10-Second Resolution
              </span>
              <span className="font-mono-num text-xs text-slate-500">
                {slice.ticks.length} raw ticks
              </span>
            </div>
            <h3 className="mt-1 text-base font-bold text-slate-900">
              {incident.dayOfWeek}, {incident.date} ({incident.startTs.slice(11, 16)} –{" "}
              {incident.endTs.slice(11, 16)} COT)
            </h3>
            <p className="text-xs text-slate-500">
              Showing ±15 min around incident · Exact trough{" "}
              <strong className="font-mono-num text-slate-800">
                {formatExactStores(incident.troughStores)}
              </strong>{" "}
              at {incident.troughTs.slice(11, 19)} COT ({incident.dropVsPreEventPct.toFixed(1)}%
              vs pre-event · duration {formatDuration(incident.durationMin)})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {incident.adjacentGap && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <strong>Data Gap Note:</strong> Immediately adjacent to{" "}
            {incident.adjacentGap.description} (
            {incident.adjacentGap.missingMinutes.toFixed(1)} min missing). Gaps
            are unmonitored and excluded from outage duration.
          </div>
        )}

        <div className="mt-4 h-[340px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={data}
              margin={{ top: 10, right: 12, left: 4, bottom: 4 }}
            >
              <defs>
                <linearGradient id="zoomGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#e11d48" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#e11d48" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#e2e8f0"
                vertical={false}
              />
              <XAxis
                dataKey="time"
                tick={{ fontSize: 11, fill: "#64748b" }}
                minTickGap={40}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#64748b" }}
                tickLine={false}
                axisLine={false}
                width={56}
                tickFormatter={(v: number) => formatCompactStores(v)}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const pt = payload[0].payload as (typeof data)[number];
                  return (
                    <div className="rounded-lg border border-slate-200 bg-white/95 p-2.5 text-xs shadow-lg font-mono-num">
                      <p className="font-semibold text-slate-900">
                        {pt.ts.slice(0, 10)} {pt.time} COT
                      </p>
                      <p className="mt-1 text-slate-700">
                        Observed: <strong>{formatExactStores(pt.val)}</strong>
                      </p>
                      <p className="text-slate-500">
                        Baseline: {formatExactStores(pt.baseline)} (
                        {pt.pct.toFixed(1)}%)
                      </p>
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="val"
                stroke="#e11d48"
                strokeWidth={2}
                fill="url(#zoomGrad)"
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="baseline"
                stroke="#64748b"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={false}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

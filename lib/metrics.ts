import { DATASET_META, GAPS, INCIDENTS_10S, SERIES_1M } from "./data";
import type {
  DailyHealthRecord,
  DashboardFilters,
  GapRecord,
  Granularity,
  HeatmapCell,
  Incident10sSlice,
  IncidentCategory,
  IncidentRecord,
  IncidentSeverity,
  IntradayProfileResult,
  IntradaySlotPoint,
  MinutePoint,
  SummaryResult,
  TimeseriesPoint,
} from "./types";

const DOW_NAMES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"] as const;
const FULL_DOW_NAMES = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
] as const;

export function getDefaultFilters(): DashboardFilters {
  return {
    from: DATASET_META.minDate,
    to: DATASET_META.maxDate,
    hourStart: 0,
    hourEnd: 23,
    thresholdPct: 85,
    viewMode: "raw",
  };
}

export function parseCotBound(input: string, isEnd: boolean): number {
  const trimmed = input.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const suffix = isEnd ? "T23:59:59-05:00" : "T00:00:00-05:00";
    return Math.floor(Date.parse(`${trimmed}${suffix}`) / 1000);
  }
  // ISO without timezone -> assume COT (-05:00)
  if (
    /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(trimmed)
  ) {
    const normalized = trimmed.replace(" ", "T");
    const withSec =
      normalized.length === 16 ? `${normalized}:00` : normalized;
    return Math.floor(Date.parse(`${withSec}-05:00`) / 1000);
  }
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) {
    return isEnd
      ? Math.floor(Date.parse(DATASET_META.endTs) / 1000)
      : Math.floor(Date.parse(DATASET_META.startTs) / 1000);
  }
  return Math.floor(ms / 1000);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export function formatCotShort(iso: string): string {
  // "2026-02-10T15:21:00-05:00" -> "10 Feb 15:21"
  const months = [
    "Ene",
    "Feb",
    "Mar",
    "Abr",
    "May",
    "Jun",
    "Jul",
    "Ago",
    "Sep",
    "Oct",
    "Nov",
    "Dic",
  ];
  const m = Number(iso.slice(5, 7)) - 1;
  const d = Number(iso.slice(8, 10));
  const hm = iso.slice(11, 16);
  return `${pad2(d)} ${months[m] ?? ""} ${hm}`;
}

export function normalizeFilters(
  partial?: Partial<DashboardFilters>
): DashboardFilters {
  const def = getDefaultFilters();
  const threshold = Number(partial?.thresholdPct ?? def.thresholdPct);
  const clampedThreshold = Number.isFinite(threshold)
    ? Math.min(98, Math.max(50, threshold))
    : def.thresholdPct;
  const hourStart = Math.min(
    23,
    Math.max(0, Math.floor(partial?.hourStart ?? def.hourStart))
  );
  const hourEnd = Math.min(
    23,
    Math.max(hourStart, Math.floor(partial?.hourEnd ?? def.hourEnd))
  );
  return {
    from: partial?.from || def.from,
    to: partial?.to || def.to,
    hourStart,
    hourEnd,
    thresholdPct: clampedThreshold,
    viewMode: partial?.viewMode === "pct" ? "pct" : "raw",
    daysOfWeek:
      partial?.daysOfWeek && partial.daysOfWeek.length > 0
        ? partial.daysOfWeek
        : undefined,
  };
}

export function filterMinutes(partial?: Partial<DashboardFilters>): MinutePoint[] {
  const f = normalizeFilters(partial);
  const fromEpoch = parseCotBound(f.from, false);
  const toEpoch = parseCotBound(f.to, true);
  const dowSet = f.daysOfWeek ? new Set(f.daysOfWeek) : null;

  return SERIES_1M.filter((p) => {
    if (p.epoch < fromEpoch || p.epoch > toEpoch) return false;
    if (p.hour < f.hourStart || p.hour > f.hourEnd) return false;
    if (dowSet && !dowSet.has(p.dow)) return false;
    return true;
  });
}

export function getDataGaps(partial?: Partial<DashboardFilters>): GapRecord[] {
  const f = normalizeFilters(partial);
  const fromEpoch = parseCotBound(f.from, false);
  const toEpoch = parseCotBound(f.to, true);

  return GAPS.filter(
    (g) => g.endEpoch >= fromEpoch && g.startEpoch <= toEpoch
  );
}

export function getIncident10sSlice(sliceId: string): Incident10sSlice | null {
  return INCIDENTS_10S.find((s) => s.id === sliceId) ?? null;
}

export function listIncidents(
  partial?: Partial<DashboardFilters>,
  limit?: number
): IncidentRecord[] {
  const f = normalizeFilters(partial);
  const pts = filterMinutes(f);
  if (pts.length === 0) return [];

  // Index global SERIES_1M by epoch for accurate pre-event lookbacks
  const globalByEpoch = new Map<number, MinutePoint>();
  for (const p of SERIES_1M) globalByEpoch.set(p.epoch, p);

  // Flag each minute that is degraded (< thresholdPct) OR part of a sharp 5-min drop (>= 15% outside 22:00+ closing)
  const flaggedIndices: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (!p.active || p.baseline < 50_000) continue;

    let isDegraded = p.pct < f.thresholdPct;
    if (!isDegraded && p.hour < 22) {
      const prev5 = globalByEpoch.get(p.epoch - 5 * 60);
      if (prev5 && prev5.mean >= 100_000) {
        const drop5m = ((p.mean - prev5.mean) / prev5.mean) * 100;
        if (drop5m <= -15) isDegraded = true;
      }
    }
    if (isDegraded) flaggedIndices.push(i);
  }

  // Group contiguous or near-contiguous (<= 5 min bridge on same day, no >10m gap) flagged minutes
  const groups: Array<{ startIdx: number; endIdx: number }> = [];
  for (const idx of flaggedIndices) {
    if (groups.length === 0) {
      groups.push({ startIdx: idx, endIdx: idx });
      continue;
    }
    const last = groups[groups.length - 1];
    const prevPt = pts[last.endIdx];
    const curPt = pts[idx];
    const epochDiff = curPt.epoch - prevPt.epoch;
    if (curPt.date === prevPt.date && epochDiff <= 5 * 60) {
      last.endIdx = idx;
    } else {
      groups.push({ startIdx: idx, endIdx: idx });
    }
  }

  const exportGaps = GAPS.filter((g) => g.type !== "overnight");
  const incidents: IncidentRecord[] = [];

  for (const g of groups) {
    const slice = pts.slice(g.startIdx, g.endIdx + 1);
    const first = slice[0];
    const last = slice[slice.length - 1];
    const durationMin = Math.max(
      1,
      Math.round((last.epoch - first.epoch) / 60) + 1
    );

    // Pre-event level: peak 1-minute mean in the 10 minutes immediately before incident start
    // (avoids understating the drop when a ramp-down begins a few minutes before crossing threshold)
    const preVals: number[] = [];
    for (let k = 1; k <= 10; k++) {
      const prev = globalByEpoch.get(first.epoch - k * 60);
      if (prev && prev.active) preVals.push(prev.mean);
    }
    const preEventStores =
      preVals.length > 0 ? Math.max(...preVals) : first.baseline;

    // Find worst minute by lowest % of baseline (avoiding morning ramp bias on long depressions)
    let worstPctPt = slice[0];
    for (const p of slice) {
      if (p.pct < worstPctPt.pct) worstPctPt = p;
    }

    // Refine exact trough timestamp if covered by a 10s slice
    const matchingSlice =
      INCIDENTS_10S.find(
        (s) => s.startEpoch <= last.epoch && s.endEpoch >= first.epoch
      ) ?? null;

    let troughStores = worstPctPt.min;
    let troughTs = worstPctPt.ts;
    let baselineAtTrough = worstPctPt.baseline;

    if (matchingSlice) {
      const windowTicks = matchingSlice.ticks.filter(
        (tk) => tk.epoch >= first.epoch && tk.epoch <= last.epoch + 59
      );
      if (windowTicks.length > 0) {
        let worstTick = windowTicks[0];
        for (const tk of windowTicks) {
          if (tk.pct < worstTick.pct) worstTick = tk;
        }
        troughStores = worstTick.val;
        troughTs = worstTick.ts;
        baselineAtTrough = worstTick.baseline;
      }
    }

    const dropVsPreEventPct =
      preEventStores > 0
        ? round1(((troughStores - preEventStores) / preEventStores) * 100)
        : 0;
    const pctOfBaseline = round1(worstPctPt.pct);
    const peakStoresLost = Math.max(
      0,
      Math.round(baselineAtTrough - troughStores)
    );

    // Filter out ultra-brief 1-min minor threshold grazes (<3% below threshold and not a sharp drop)
    if (
      durationMin < 2 &&
      pctOfBaseline > f.thresholdPct - 3 &&
      dropVsPreEventPct > -10
    ) {
      continue;
    }

    const category: IncidentCategory =
      durationMin >= 180 && dropVsPreEventPct > -25
        ? "sustained_depression"
        : "acute_outage";

    let severity: IncidentSeverity;
    if (pctOfBaseline < 50 || dropVsPreEventPct <= -40) {
      severity = "critical";
    } else if (pctOfBaseline < 75 || dropVsPreEventPct <= -20) {
      severity = "major";
    } else {
      severity = "minor";
    }

    // Check for adjacent export gap within 25 minutes of incident boundary
    const adjacentGap =
      exportGaps.find(
        (gap) =>
          Math.abs(gap.startEpoch - last.epoch) <= 25 * 60 ||
          Math.abs(first.epoch - gap.endEpoch) <= 25 * 60
      ) ?? null;

    incidents.push({
      id: `inc-${first.date}-${first.ts.slice(11, 16).replace(":", "")}`,
      date: first.date,
      dayOfWeek: FULL_DOW_NAMES[first.dow],
      startTs: first.ts,
      endTs: last.ts,
      startEpoch: first.epoch,
      endEpoch: last.epoch,
      durationMin,
      preEventStores,
      troughStores,
      troughTs,
      baselineAtTrough,
      pctOfBaseline,
      dropVsPreEventPct,
      peakStoresLost,
      severity,
      category,
      adjacentGap,
      has10sZoom: matchingSlice !== null,
      slice10sId: matchingSlice?.id ?? null,
    });
  }

  // Sort by severity rank then peak stores lost descending
  const sevRank: Record<IncidentSeverity, number> = {
    critical: 3,
    major: 2,
    minor: 1,
  };
  incidents.sort((a, b) => {
    if (sevRank[b.severity] !== sevRank[a.severity]) {
      return sevRank[b.severity] - sevRank[a.severity];
    }
    return b.peakStoresLost - a.peakStoresLost;
  });

  return typeof limit === "number" && limit > 0
    ? incidents.slice(0, limit)
    : incidents;
}

export function getSummary(partial?: Partial<DashboardFilters>): SummaryResult {
  const f = normalizeFilters(partial);
  const pts = filterMinutes(f);
  const activePts = pts.filter((p) => p.active && p.baseline >= 50_000);
  const incidents = listIncidents(f);
  const gaps = getDataGaps(f);

  const exportGaps = gaps.filter((g) => g.type !== "overnight");
  const overnightGaps = gaps.filter((g) => g.type === "overnight");
  const missingExportMinutes = round1(
    exportGaps.reduce((acc, g) => acc + g.missingMinutes, 0)
  );

  if (pts.length === 0) {
    return {
      dateRange: {
        from: f.from,
        to: f.to,
        hourStart: f.hourStart,
        hourEnd: f.hourEnd,
        timezone: DATASET_META.timezone,
      },
      thresholdPct: f.thresholdPct,
      slaUptimePct: 100,
      avgAvailabilityIndex: 0,
      avgVisibleStores: 0,
      medianVisibleStores: 0,
      peakVisibleStores: 0,
      peakTimestamp: null,
      minActiveVisibleStores: 0,
      minActiveTimestamp: null,
      incidentCount: 0,
      criticalIncidentCount: 0,
      majorIncidentCount: 0,
      totalDegradedMinutes: 0,
      activeMonitoredMinutes: 0,
      totalMonitoredMinutes: 0,
      monitoredHours: 0,
      expectedActiveHours: 0,
      coveragePct: 0,
      exportGapCount: exportGaps.length,
      overnightGapCount: overnightGaps.length,
      missingExportMinutes,
    };
  }

  const allMeans = pts.map((p) => p.mean);
  const avgVisibleStores = Math.round(
    allMeans.reduce((a, b) => a + b, 0) / allMeans.length
  );
  const medianVisibleStores = Math.round(median(allMeans));

  let peakVal = -1;
  let peakTs: string | null = null;
  for (const p of pts) {
    if (p.max > peakVal) {
      peakVal = p.max;
      peakTs = p.ts;
    }
  }

  let minActiveVal = Number.POSITIVE_INFINITY;
  let minActiveTs: string | null = null;
  let healthyActive = 0;
  let pctSum = 0;
  for (const p of activePts) {
    pctSum += p.pct;
    if (p.pct >= f.thresholdPct) healthyActive++;
    if (p.min < minActiveVal) {
      minActiveVal = p.min;
      minActiveTs = p.ts;
    }
  }

  const activeMonitoredMinutes = activePts.length;
  const totalDegradedMinutes = activeMonitoredMinutes - healthyActive;
  const slaUptimePct =
    activeMonitoredMinutes > 0
      ? round2((healthyActive / activeMonitoredMinutes) * 100)
      : 100;
  const avgAvailabilityIndex =
    activeMonitoredMinutes > 0 ? round2(pctSum / activeMonitoredMinutes) : 100;

  const totalMonitoredMinutes = pts.length;
  const monitoredHours = round2(totalMonitoredMinutes / 60);
  // Coverage vs monitored + missing export minutes (excluding scheduled overnight off-hours)
  const expectedActiveMin = totalMonitoredMinutes + missingExportMinutes;
  const coveragePct =
    expectedActiveMin > 0
      ? round2((totalMonitoredMinutes / expectedActiveMin) * 100)
      : 100;

  return {
    dateRange: {
      from: f.from,
      to: f.to,
      hourStart: f.hourStart,
      hourEnd: f.hourEnd,
      timezone: DATASET_META.timezone,
    },
    thresholdPct: f.thresholdPct,
    slaUptimePct,
    avgAvailabilityIndex,
    avgVisibleStores,
    medianVisibleStores,
    peakVisibleStores: peakVal >= 0 ? peakVal : 0,
    peakTimestamp: peakTs,
    minActiveVisibleStores: Number.isFinite(minActiveVal) ? minActiveVal : 0,
    minActiveTimestamp: minActiveTs,
    incidentCount: incidents.length,
    criticalIncidentCount: incidents.filter((i) => i.severity === "critical")
      .length,
    majorIncidentCount: incidents.filter((i) => i.severity === "major").length,
    totalDegradedMinutes,
    activeMonitoredMinutes,
    totalMonitoredMinutes,
    monitoredHours,
    expectedActiveHours: round2(expectedActiveMin / 60),
    coveragePct,
    exportGapCount: exportGaps.length,
    overnightGapCount: overnightGaps.length,
    missingExportMinutes,
  };
}

export function getTimeseries(
  partial?: Partial<DashboardFilters>,
  granularity: Granularity = "15m",
  maxPoints?: number
): TimeseriesPoint[] {
  const f = normalizeFilters(partial);

  if (granularity === "10s") {
    const fromEpoch = parseCotBound(f.from, false);
    const toEpoch = parseCotBound(f.to, true);
    const ticks = INCIDENTS_10S.flatMap((s) => s.ticks)
      .filter((tk) => tk.epoch >= fromEpoch && tk.epoch <= toEpoch)
      .sort((a, b) => a.epoch - b.epoch);

    const out: TimeseriesPoint[] = [];
    for (let i = 0; i < ticks.length; i++) {
      const tk = ticks[i];
      if (i > 0 && tk.epoch - ticks[i - 1].epoch > 20) {
        out.push({
          ts: tk.ts,
          epoch: ticks[i - 1].epoch + 10,
          label: tk.ts.slice(11, 19),
          observed: null,
          baseline: null,
          pct: null,
          min: null,
          max: null,
          isGapBreak: true,
        });
      }
      out.push({
        ts: tk.ts,
        epoch: tk.epoch,
        label: tk.ts.slice(11, 19),
        observed: tk.val,
        baseline: tk.baseline,
        pct: tk.pct,
        min: tk.val,
        max: tk.val,
        isDegraded: tk.pct < f.thresholdPct,
      });
    }
    return maxPoints && out.length > maxPoints ? downsampleEvenly(out, maxPoints) : out;
  }

  const pts = filterMinutes(f);
  if (pts.length === 0) return [];

  const bucketSec =
    granularity === "1m"
      ? 60
      : granularity === "5m"
        ? 300
        : granularity === "15m"
          ? 900
          : 3600;

  // Group into buckets
  const buckets = new Map<number, MinutePoint[]>();
  for (const p of pts) {
    const bEpoch = Math.floor(p.epoch / bucketSec) * bucketSec;
    let arr = buckets.get(bEpoch);
    if (!arr) {
      arr = [];
      buckets.set(bEpoch, arr);
    }
    arr.push(p);
  }

  const orderedKeys = Array.from(buckets.keys()).sort((a, b) => a - b);
  const out: TimeseriesPoint[] = [];

  for (let i = 0; i < orderedKeys.length; i++) {
    const k = orderedKeys[i];
    const arr = buckets.get(k)!;

    // Insert an explicit null break point whenever there's a gap larger than 1.5 buckets
    if (i > 0 && k - orderedKeys[i - 1] > bucketSec * 1.5) {
      const breakEpoch = orderedKeys[i - 1] + bucketSec;
      out.push({
        ts: arr[0].ts,
        epoch: breakEpoch,
        label: formatCotShort(arr[0].ts),
        observed: null,
        baseline: null,
        pct: null,
        min: null,
        max: null,
        isGapBreak: true,
      });
    }

    const meanObs = Math.round(
      arr.reduce((s, p) => s + p.mean, 0) / arr.length
    );
    const meanBase = Math.round(
      arr.reduce((s, p) => s + p.baseline, 0) / arr.length
    );
    const minObs = Math.min(...arr.map((p) => p.min));
    const maxObs = Math.max(...arr.map((p) => p.max));
    const pct = meanBase > 0 ? round1((meanObs / meanBase) * 100) : 100;
    const anyActive = arr.some((p) => p.active && p.baseline >= 50_000);

    out.push({
      ts: arr[0].ts,
      epoch: k,
      label: formatCotShort(arr[0].ts),
      observed: meanObs,
      baseline: meanBase,
      pct,
      min: minObs,
      max: maxObs,
      isDegraded: anyActive && pct < f.thresholdPct,
    });
  }

  return maxPoints && out.length > maxPoints ? downsampleEvenly(out, maxPoints) : out;
}

function downsampleEvenly<T>(arr: T[], maxPoints: number): T[] {
  if (arr.length <= maxPoints) return arr;
  const step = arr.length / maxPoints;
  const res: T[] = [];
  for (let i = 0; i < maxPoints; i++) {
    res.push(arr[Math.min(arr.length - 1, Math.floor(i * step))]);
  }
  return res;
}

export function getPatterns(
  partial?: Partial<DashboardFilters>,
  groupBy: "date_hour" | "weekday_hour" = "date_hour"
): { rows: Array<{ key: string; label: string }>; hours: number[]; cells: HeatmapCell[] } {
  const f = normalizeFilters(partial);
  const pts = filterMinutes({ ...f, hourStart: 0, hourEnd: 23 });

  // Display active operational hours 06..23 plus 00 tail
  const hours = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];

  const rows: Array<{ key: string; label: string }> = [];
  if (groupBy === "date_hour") {
    const dateSet = new Map<string, number>();
    for (const p of pts) {
      if (!dateSet.has(p.date)) dateSet.set(p.date, p.dow);
    }
    const sortedDates = Array.from(dateSet.keys()).sort();
    for (const d of sortedDates) {
      const dow = dateSet.get(d)!;
      rows.push({ key: d, label: `${d.slice(5)} (${DOW_NAMES[dow]})` });
    }
  } else {
    // Mon..Sun order
    const order = [1, 2, 3, 4, 5, 6, 0];
    for (const dow of order) {
      rows.push({ key: String(dow), label: FULL_DOW_NAMES[dow] });
    }
  }

  const cellBuckets = new Map<string, MinutePoint[]>();
  for (const p of pts) {
    const rowKey = groupBy === "date_hour" ? p.date : String(p.dow);
    const k = `${rowKey}|${p.hour}`;
    let arr = cellBuckets.get(k);
    if (!arr) {
      arr = [];
      cellBuckets.set(k, arr);
    }
    arr.push(p);
  }

  const cells: HeatmapCell[] = [];
  for (const r of rows) {
    for (const h of hours) {
      const arr = cellBuckets.get(`${r.key}|${h}`);
      const minRequiredMinutes = groupBy === "date_hour" ? 10 : 10;
      if (!arr || arr.length < minRequiredMinutes) {
        cells.push({
          rowKey: r.key,
          rowLabel: r.label,
          hour: h,
          meanStores: null,
          baselineStores: null,
          deviationPct: null,
          minStores: null,
          sampleMinutes: arr ? arr.length : 0,
          status: "missing",
        });
        continue;
      }

      const meanStores = Math.round(
        arr.reduce((s, p) => s + p.mean, 0) / arr.length
      );
      const baselineStores = Math.round(
        arr.reduce((s, p) => s + p.baseline, 0) / arr.length
      );
      const minStores = Math.min(...arr.map((p) => p.min));
      const deviationPct =
        baselineStores > 0
          ? round1(((meanStores - baselineStores) / baselineStores) * 100)
          : 0;

      const pctOfBase =
        baselineStores > 0 ? (meanStores / baselineStores) * 100 : 100;
      let status: HeatmapCell["status"] = "normal";
      if (h >= 7 && pctOfBase < 75) {
        status = "critical";
      } else if (h >= 7 && pctOfBase < f.thresholdPct) {
        status = "degraded";
      }

      cells.push({
        rowKey: r.key,
        rowLabel: r.label,
        hour: h,
        meanStores,
        baselineStores,
        deviationPct,
        minStores,
        sampleMinutes: arr.length,
        status,
      });
    }
  }

  return { rows, hours, cells };
}

export function getDailyHealth(
  partial?: Partial<DashboardFilters>
): DailyHealthRecord[] {
  const f = normalizeFilters(partial);
  const pts = filterMinutes(f);
  const incidents = listIncidents(f);
  const exportGaps = getDataGaps(f).filter((g) => g.type !== "overnight");

  const byDate = new Map<string, MinutePoint[]>();
  for (const p of pts) {
    let arr = byDate.get(p.date);
    if (!arr) {
      arr = [];
      byDate.set(p.date, arr);
    }
    arr.push(p);
  }

  const dates = Array.from(byDate.keys()).sort();
  return dates.map((date) => {
    const arr = byDate.get(date)!;
    const dow = arr[0].dow;
    const active = arr.filter((p) => p.active && p.baseline >= 50_000);
    const healthy = active.filter((p) => p.pct >= f.thresholdPct).length;
    const meanStores = Math.round(
      arr.reduce((s, p) => s + p.mean, 0) / arr.length
    );
    const peakStores = Math.max(...arr.map((p) => p.max));
    const avgAvailabilityIndex =
      active.length > 0
        ? round1(active.reduce((s, p) => s + p.pct, 0) / active.length)
        : 100;
    const slaUptimePct =
      active.length > 0 ? round2((healthy / active.length) * 100) : 100;
    const degradedMinutes = active.length - healthy;
    const dayIncidents = incidents.filter((i) => i.date === date).length;
    const dayMissingMin = round1(
      exportGaps
        .filter((g) => g.startDate === date)
        .reduce((s, g) => s + g.missingMinutes, 0)
    );

    return {
      date,
      dayLabel: `${DOW_NAMES[dow]} ${date.slice(8)}`,
      dow,
      meanStores,
      peakStores,
      avgAvailabilityIndex,
      slaUptimePct,
      degradedMinutes,
      activeMinutes: active.length,
      incidentCount: dayIncidents,
      missingExportMinutes: dayMissingMin,
      isPartialDay: date === DATASET_META.maxDate,
    };
  });
}

function quantileSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  const weight = pos - lo;
  return sorted[lo] * (1 - weight) + sorted[hi] * weight;
}

function medianAtExactMinute(hour: number, minute: number): number {
  const vals = SERIES_1M.filter((p) => p.hour === hour && p.minute === minute)
    .map((p) => p.mean)
    .sort((a, b) => a - b);
  return vals.length > 0 ? quantileSorted(vals, 0.5) : 0;
}

export function getIntradayProfile(
  partial?: Partial<DashboardFilters>,
  options?: { focusDate?: string | null; slotMinutes?: 5 | 15 }
): IntradayProfileResult {
  const f = normalizeFilters(partial);
  const slotMinutes: 5 | 15 = options?.slotMinutes === 15 ? 15 : 5;

  // Clamp start hour to >= 06:00 COT since 00:07–06:10 is scheduled unmonitored overnight off-time
  const effectiveHourStart = Math.min(23, Math.max(6, f.hourStart));
  const effectiveHourEnd = Math.min(
    23,
    Math.max(effectiveHourStart, f.hourEnd)
  );

  // Discover all available dates in dataset
  const dateDowMap = new Map<string, number>();
  for (const p of SERIES_1M) {
    if (!dateDowMap.has(p.date)) dateDowMap.set(p.date, p.dow);
  }
  const availableDates = Array.from(dateDowMap.keys())
    .sort()
    .map((date) => {
      const dow = dateDowMap.get(date)!;
      return {
        date,
        label: `${DOW_NAMES[dow]} ${date.slice(8)} Feb`,
        isPartial: date === DATASET_META.maxDate,
      };
    });

  const singleFilterDate =
    f.from.slice(0, 10) === f.to.slice(0, 10) ? f.from.slice(0, 10) : null;
  const candidateFocus =
    options?.focusDate !== undefined ? options.focusDate : singleFilterDate;
  const resolvedFocusDate =
    candidateFocus && dateDowMap.has(candidateFocus)
      ? candidateFocus
      : candidateFocus === null && options?.focusDate === null
        ? null
        : dateDowMap.has("2026-02-10")
          ? "2026-02-10"
          : availableDates[0]?.date ?? null;

  const focusDateLabel =
    availableDates.find((d) => d.date === resolvedFocusDate)?.label ?? null;

  // Bucket observations by slotStartMinute -> date -> MinutePoint[]
  const slotDateBuckets = new Map<number, Map<string, MinutePoint[]>>();
  for (const p of SERIES_1M) {
    if (p.hour < effectiveHourStart || p.hour > effectiveHourEnd) continue;
    const mod = p.hour * 60 + p.minute;
    const slotMod = Math.floor(mod / slotMinutes) * slotMinutes;
    let byDate = slotDateBuckets.get(slotMod);
    if (!byDate) {
      byDate = new Map();
      slotDateBuckets.set(slotMod, byDate);
    }
    let arr = byDate.get(p.date);
    if (!arr) {
      arr = [];
      byDate.set(p.date, arr);
    }
    arr.push(p);
  }

  const slots: IntradaySlotPoint[] = [];
  for (
    let slotMod = effectiveHourStart * 60;
    slotMod <= effectiveHourEnd * 60 + (60 - slotMinutes);
    slotMod += slotMinutes
  ) {
    const h = Math.floor(slotMod / 60);
    const m = slotMod % 60;
    const slotLabel = `${pad2(h)}:${pad2(m)}`;
    const byDate = slotDateBuckets.get(slotMod);

    if (!byDate || byDate.size === 0) {
      slots.push({
        slot: slotLabel,
        minuteOfDay: slotMod,
        hour: h,
        p10: null,
        p25: null,
        median: null,
        p75: null,
        p90: null,
        bandOuter: null,
        bandInner: null,
        bandOuterPct: null,
        thuSatMean: null,
        monWedMean: null,
        sunMean: null,
        thuSatPct: null,
        monWedPct: null,
        sunPct: null,
        focusMean: null,
        focusMin: null,
        focusPct: null,
        sampleDays: 0,
      });
      continue;
    }

    const minRequiredMinutes = Math.max(2, Math.ceil(slotMinutes * 0.4));
    const dayEntries: Array<{
      date: string;
      dow: number;
      mean: number;
      min: number;
    }> = [];
    for (const [date, pts] of byDate.entries()) {
      if (pts.length < minRequiredMinutes) continue;
      const meanVal = Math.round(
        pts.reduce((s, pt) => s + pt.mean, 0) / pts.length
      );
      const minVal = Math.min(...pts.map((pt) => pt.min));
      dayEntries.push({ date, dow: pts[0].dow, mean: meanVal, min: minVal });
    }

    if (dayEntries.length === 0) {
      slots.push({
        slot: slotLabel,
        minuteOfDay: slotMod,
        hour: h,
        p10: null,
        p25: null,
        median: null,
        p75: null,
        p90: null,
        bandOuter: null,
        bandInner: null,
        bandOuterPct: null,
        thuSatMean: null,
        monWedMean: null,
        sunMean: null,
        thuSatPct: null,
        monWedPct: null,
        sunPct: null,
        focusMean: null,
        focusMin: null,
        focusPct: null,
        sampleDays: 0,
      });
      continue;
    }

    const sortedMeans = dayEntries.map((e) => e.mean).sort((a, b) => a - b);
    const p10 = Math.round(quantileSorted(sortedMeans, 0.1));
    const p25 = Math.round(quantileSorted(sortedMeans, 0.25));
    const med = Math.round(quantileSorted(sortedMeans, 0.5));
    const p75 = Math.round(quantileSorted(sortedMeans, 0.75));
    const p90 = Math.round(quantileSorted(sortedMeans, 0.9));

    const thuSat = dayEntries.filter((e) => e.dow >= 4 && e.dow <= 6);
    const monWed = dayEntries.filter((e) => e.dow >= 1 && e.dow <= 3);
    const sun = dayEntries.filter((e) => e.dow === 0);

    const avgOrNull = (arr: typeof dayEntries) =>
      arr.length > 0
        ? Math.round(arr.reduce((s, e) => s + e.mean, 0) / arr.length)
        : null;

    const thuSatMean = avgOrNull(thuSat);
    const monWedMean = avgOrNull(monWed);
    const sunMean = avgOrNull(sun);

    const toPct = (val: number | null) =>
      val !== null && med > 0 ? round1((val / med) * 100) : null;

    const p10Pct = toPct(p10);
    const p90Pct = toPct(p90);

    const focusEntry = resolvedFocusDate
      ? dayEntries.find((e) => e.date === resolvedFocusDate) ?? null
      : null;
    const focusMean = focusEntry ? focusEntry.mean : null;
    const focusMin = focusEntry ? focusEntry.min : null;
    const focusPct = toPct(focusMean);

    slots.push({
      slot: slotLabel,
      minuteOfDay: slotMod,
      hour: h,
      p10,
      p25,
      median: med,
      p75,
      p90,
      bandOuter: [p10, p90],
      bandInner: [p25, p75],
      bandOuterPct:
        p10Pct !== null && p90Pct !== null ? [p10Pct, p90Pct] : null,
      thuSatMean,
      monWedMean,
      sunMean,
      thuSatPct: toPct(thuSatMean),
      monWedPct: toPct(monWedMean),
      sunPct: toPct(sunMean),
      focusMean,
      focusMin,
      focusPct,
      sampleDays: dayEntries.length,
    });
  }

  // Derive quantified diurnal & seasonality insights
  let peakSlot = "15:30";
  let peakMedianStores = 0;
  let thuSatPeakStores = 0;
  let monWedPeakStores = 0;
  let sunPeakStores = 0;

  let belowP10Count = 0;
  let hasFocusActiveObs = false;
  let worstFocus: {
    slot: string;
    observed: number;
    median: number;
    pctOfMedian: number;
  } | null = null;

  for (const s of slots) {
    if ((s.median ?? 0) > peakMedianStores) {
      peakMedianStores = s.median ?? 0;
      peakSlot = s.slot;
    }
    if ((s.thuSatMean ?? 0) > thuSatPeakStores) {
      thuSatPeakStores = s.thuSatMean ?? 0;
    }
    if ((s.monWedMean ?? 0) > monWedPeakStores) {
      monWedPeakStores = s.monWedMean ?? 0;
    }
    if ((s.sunMean ?? 0) > sunPeakStores) {
      sunPeakStores = s.sunMean ?? 0;
    }

    const isActiveWindow =
      s.minuteOfDay >= 7 * 60 &&
      s.minuteOfDay <= 23 * 60 + 45 &&
      (s.median ?? 0) >= 50_000;

    if (isActiveWindow && s.focusMean !== null && s.median !== null) {
      hasFocusActiveObs = true;
      if (s.p10 !== null && s.focusMean < s.p10) {
        belowP10Count++;
      }
      const pct = s.focusPct ?? round1((s.focusMean / s.median) * 100);
      if (!worstFocus || pct < worstFocus.pctOfMedian) {
        worstFocus = {
          slot: s.slot,
          observed: s.focusMean,
          median: s.median,
          pctOfMedian: pct,
        };
      }
    }
  }

  const thuSatVsMonWedPct =
    monWedPeakStores > 0
      ? round1(((thuSatPeakStores - monWedPeakStores) / monWedPeakStores) * 100)
      : 0;

  // Quantify recurring scheduled closing waves at 23:00 and 23:30 COT
  const pre2300 = medianAtExactMinute(22, 55);
  const post2300 = medianAtExactMinute(23, 5);
  const closingWave2300DropPct =
    pre2300 > 0 ? round1(((post2300 - pre2300) / pre2300) * 100) : 0;

  const pre2330 = medianAtExactMinute(23, 25);
  const post2330 = medianAtExactMinute(23, 35);
  const closingWave2330DropPct =
    pre2330 > 0 ? round1(((post2330 - pre2330) / pre2330) * 100) : 0;

  return {
    slotMinutes,
    hourStart: effectiveHourStart,
    hourEnd: effectiveHourEnd,
    focusDate: resolvedFocusDate,
    focusDateLabel,
    availableDates,
    slots,
    insights: {
      peakSlot,
      peakMedianStores,
      thuSatPeakStores,
      monWedPeakStores,
      sunPeakStores,
      thuSatVsMonWedPct,
      closingWave2300DropPct,
      closingWave2330DropPct,
      focusBelowP10Minutes:
        resolvedFocusDate && hasFocusActiveObs
          ? belowP10Count * slotMinutes
          : null,
      focusWorstSlot: worstFocus,
    },
  };
}

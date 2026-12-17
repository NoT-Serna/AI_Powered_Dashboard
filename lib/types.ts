export type GapType = "overnight" | "export_missing_hour" | "export_clipping";

export interface MinutePoint {
  ts: string;       // ISO-8601 in COT, e.g. "2026-02-10T15:21:00-05:00"
  epoch: number;    // Unix timestamp in seconds (minute start)
  date: string;     // "YYYY-MM-DD" in COT
  dow: number;      // 0 = Sun, 1 = Mon, ..., 6 = Sat
  hour: number;     // 0..23 in COT
  minute: number;   // 0..59 in COT
  mean: number;     // rounded mean visible stores in this minute
  min: number;      // minimum 10s tick in this minute
  max: number;      // maximum 10s tick in this minute
  samples: number;  // 1..6 observed 10s ticks
  baseline: number; // minute-of-day median visible stores across dataset
  pct: number;      // round(mean / baseline * 100, 2)
  active: boolean;  // true for active monitoring hours 07:00..23:45 COT
}

export interface Tick10s {
  ts: string;
  epoch: number;
  val: number;
  baseline: number;
  pct: number;
}

export interface Incident10sSlice {
  id: string;
  label: string;
  startTs: string;
  endTs: string;
  startEpoch: number;
  endEpoch: number;
  ticks: Tick10s[];
}

export interface GapRecord {
  id: string;
  type: GapType;
  startTs: string;
  endTs: string;
  startEpoch: number;
  endEpoch: number;
  missingMinutes: number;
  missingTicks: number;
  startDate: string;
  endDate: string;
  description: string;
}

export interface DatasetMeta {
  filesProcessed: number;
  macosxIgnored: number;
  rawCells: number;
  uniqueTicks: number;
  duplicateTicks: number;
  conflictingDuplicates: number;
  zeroCells: number;
  nullCells: number;
  startTs: string;
  endTs: string;
  minDate: string;
  maxDate: string;
  spanHours: number;
  coveragePct: number;
  timezone: string;
  metricName: string;
  plotName: string;
  samplingSeconds: number;
  gapCount: number;
  overnightGaps: number;
  exportMissingHourGaps: number;
  exportClippingGaps: number;
  generatedAt: string;
}

export type ViewMode = "raw" | "pct";
export type Granularity = "10s" | "1m" | "5m" | "15m" | "1h";
export type IncidentSeverity = "critical" | "major" | "minor";
export type IncidentCategory = "acute_outage" | "sustained_depression";

export interface DashboardFilters {
  from: string;          // "YYYY-MM-DD" or ISO timestamp in COT
  to: string;            // "YYYY-MM-DD" or ISO timestamp in COT
  hourStart: number;     // 0..23
  hourEnd: number;       // 0..23
  thresholdPct: number;  // e.g. 80 | 85 | 90
  viewMode: ViewMode;
  daysOfWeek?: number[]; // optional 0..6 filter
}

export interface SummaryResult {
  dateRange: {
    from: string;
    to: string;
    hourStart: number;
    hourEnd: number;
    timezone: string;
  };
  thresholdPct: number;
  slaUptimePct: number;
  avgAvailabilityIndex: number;
  avgVisibleStores: number;
  medianVisibleStores: number;
  peakVisibleStores: number;
  peakTimestamp: string | null;
  minActiveVisibleStores: number;
  minActiveTimestamp: string | null;
  incidentCount: number;
  criticalIncidentCount: number;
  majorIncidentCount: number;
  totalDegradedMinutes: number;
  activeMonitoredMinutes: number;
  totalMonitoredMinutes: number;
  monitoredHours: number;
  expectedActiveHours: number;
  coveragePct: number;
  exportGapCount: number;
  overnightGapCount: number;
  missingExportMinutes: number;
}

export interface IncidentRecord {
  id: string;
  date: string;
  dayOfWeek: string;
  startTs: string;
  endTs: string;
  startEpoch: number;
  endEpoch: number;
  durationMin: number;
  preEventStores: number;
  troughStores: number;
  troughTs: string;
  baselineAtTrough: number;
  pctOfBaseline: number;
  dropVsPreEventPct: number;
  peakStoresLost: number;
  severity: IncidentSeverity;
  category: IncidentCategory;
  adjacentGap: GapRecord | null;
  has10sZoom: boolean;
  slice10sId: string | null;
}

export interface TimeseriesPoint {
  ts: string;
  epoch: number;
  label: string;
  observed: number | null;
  baseline: number | null;
  pct: number | null;
  min: number | null;
  max: number | null;
  isGapBreak?: boolean;
  isDegraded?: boolean;
}

export interface HeatmapCell {
  rowKey: string;
  rowLabel: string;
  hour: number;
  meanStores: number | null;
  baselineStores: number | null;
  deviationPct: number | null;
  minStores: number | null;
  sampleMinutes: number;
  status: "normal" | "degraded" | "critical" | "missing";
}

export interface DailyHealthRecord {
  date: string;
  dayLabel: string;
  dow: number;
  meanStores: number;
  peakStores: number;
  avgAvailabilityIndex: number;
  slaUptimePct: number;
  degradedMinutes: number;
  activeMinutes: number;
  incidentCount: number;
  missingExportMinutes: number;
  isPartialDay: boolean;
}

export type IntradayCompareMode = "day" | "seasonality";

export interface IntradaySlotPoint {
  slot: string;                       // "06:00" .. "23:55"
  minuteOfDay: number;                // 360 .. 1435
  hour: number;
  p10: number | null;
  p25: number | null;
  median: number | null;
  p75: number | null;
  p90: number | null;
  bandOuter: [number, number] | null; // [p10, p90] range tuple for Recharts Area
  bandInner: [number, number] | null; // [p25, p75] range tuple for Recharts Area
  bandOuterPct: [number, number] | null;
  thuSatMean: number | null;
  monWedMean: number | null;
  sunMean: number | null;
  thuSatPct: number | null;
  monWedPct: number | null;
  sunPct: number | null;
  focusMean: number | null;
  focusMin: number | null;
  focusPct: number | null;
  sampleDays: number;
}

export interface IntradayProfileInsights {
  peakSlot: string;
  peakMedianStores: number;
  thuSatPeakStores: number;
  monWedPeakStores: number;
  sunPeakStores: number;
  thuSatVsMonWedPct: number;
  closingWave2300DropPct: number;
  closingWave2330DropPct: number;
  focusBelowP10Minutes: number | null;
  focusWorstSlot: {
    slot: string;
    observed: number;
    median: number;
    pctOfMedian: number;
  } | null;
}

export interface IntradayProfileResult {
  slotMinutes: 5 | 15;
  hourStart: number;
  hourEnd: number;
  focusDate: string | null;
  focusDateLabel: string | null;
  availableDates: Array<{ date: string; label: string; isPartial: boolean }>;
  slots: IntradaySlotPoint[];
  insights: IntradayProfileInsights;
}

import fs from "node:fs";
import path from "node:path";
import Papa from "papaparse";
import type {
  DatasetMeta,
  GapRecord,
  GapType,
  Incident10sSlice,
  MinutePoint,
  Tick10s,
} from "../lib/types";

const PROJECT_ROOT = process.cwd();
const RAW_DIR = path.join(PROJECT_ROOT, "raw_data");
const OUT_DIR = path.join(PROJECT_ROOT, "data");

const MONTHS: Record<string, number> = {
  Jan: 1,
  Feb: 2,
  Mar: 3,
  Apr: 4,
  May: 5,
  Jun: 6,
  Jul: 7,
  Aug: 8,
  Sep: 9,
  Oct: 10,
  Nov: 11,
  Dec: 12,
};

const TS_REGEX =
  /^[A-Za-z]{3}\s+([A-Za-z]{3})\s+(\d{2})\s+(\d{4})\s+(\d{2}):(\d{2}):(\d{2})\s+GMT([+-])(\d{2})(\d{2})/;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function parseSignalFxTimestamp(header: string): {
  epoch: number;
  isoCot: string;
  date: string;
  dow: number;
  hour: number;
  minute: number;
} {
  const m = TS_REGEX.exec(header.trim());
  if (!m) {
    throw new Error(`Unrecognized timestamp header: "${header}"`);
  }
  const month = MONTHS[m[1]];
  if (!month) {
    throw new Error(`Unknown month "${m[1]}" in header "${header}"`);
  }
  const day = Number(m[2]);
  const year = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6]);
  const sign = m[7];
  const offH = Number(m[8]);
  const offM = Number(m[9]);

  const iso = `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(
    minute
  )}:${pad2(second)}${sign}${pad2(offH)}:${pad2(offM)}`;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    throw new Error(`Invalid parsed ISO timestamp: ${iso}`);
  }
  const epoch = Math.floor(ms / 1000);

  // Compute day-of-week in local COT calendar date
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const date = `${year}-${pad2(month)}-${pad2(day)}`;
  return { epoch, isoCot: iso, date, dow, hour, minute };
}

function epochToCotParts(epoch: number): {
  iso: string;
  date: string;
  dow: number;
  hour: number;
  minute: number;
  second: number;
} {
  // Shift by -5 hours (Colombia Standard Time, no DST)
  const d = new Date((epoch - 5 * 3600) * 1000);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const hour = d.getUTCHours();
  const minute = d.getUTCMinutes();
  const second = d.getUTCSeconds();
  const dow = d.getUTCDay();
  const date = `${year}-${pad2(month)}-${pad2(day)}`;
  const iso = `${date}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}-05:00`;
  return { iso, date, dow, hour, minute, second };
}

function median(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function isActiveHour(hour: number, minute: number): boolean {
  const mod = hour * 60 + minute;
  // 07:00 (420) through 23:45 (1425) COT
  return mod >= 7 * 60 && mod <= 23 * 60 + 45;
}

function main() {
  if (!fs.existsSync(RAW_DIR)) {
    throw new Error(`raw_data directory not found at ${RAW_DIR}`);
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const entries = fs.readdirSync(RAW_DIR, { withFileTypes: true });
  const csvFiles = entries
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith(".csv"))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));

  const macosxDir = path.join(RAW_DIR, "__MACOSX");
  const macosxIgnored = fs.existsSync(macosxDir)
    ? fs.readdirSync(macosxDir).length
    : 0;

  console.log(
    `Found ${csvFiles.length} top-level CSV files (ignoring ${macosxIgnored} files in __MACOSX/).`
  );

  // Map unix epoch (s) -> value + occurrence tracking
  const tickMap = new Map<number, number>();
  const tickCounts = new Map<number, number>();
  let rawCells = 0;
  let conflictingDuplicates = 0;
  let zeroCells = 0;
  let nullCells = 0;
  let metricName = "";
  let plotName = "";

  for (const filename of csvFiles) {
    const content = fs.readFileSync(path.join(RAW_DIR, filename), "utf8");
    const parsed = Papa.parse<string[]>(content, {
      skipEmptyLines: true,
    });
    if (parsed.errors.length > 0) {
      throw new Error(
        `Papa Parse error in ${filename}: ${parsed.errors[0].message}`
      );
    }
    if (parsed.data.length < 2) {
      throw new Error(`Expected >= 2 rows in ${filename}`);
    }
    const headers = parsed.data[0];
    const row = parsed.data[1];

    if (!plotName) plotName = (row[0] ?? "").trim();
    if (!metricName) metricName = (row[1] ?? "").trim();

    for (let i = 4; i < headers.length; i++) {
      rawCells++;
      const parsedTs = parseSignalFxTimestamp(headers[i]);
      const rawVal = (row[i] ?? "").trim();
      if (rawVal === "" || rawVal === "null" || rawVal === "NaN") {
        nullCells++;
        continue;
      }
      const val = Number(rawVal);
      if (!Number.isFinite(val)) {
        throw new Error(`Non-numeric value "${rawVal}" in ${filename} col ${i}`);
      }
      if (val === 0) zeroCells++;

      const prevCount = tickCounts.get(parsedTs.epoch) ?? 0;
      tickCounts.set(parsedTs.epoch, prevCount + 1);

      if (tickMap.has(parsedTs.epoch)) {
        if (tickMap.get(parsedTs.epoch) !== val) {
          conflictingDuplicates++;
        }
      } else {
        tickMap.set(parsedTs.epoch, val);
      }
    }
  }

  let duplicateTicks = 0;
  for (const cnt of tickCounts.values()) {
    if (cnt > 1) duplicateTicks++;
  }

  const orderedEpochs = Array.from(tickMap.keys()).sort((a, b) => a - b);
  if (orderedEpochs.length === 0) {
    throw new Error("No valid observations parsed from raw_data/");
  }

  // 1. Detect all gaps > 10 seconds
  const gaps: GapRecord[] = [];
  for (let i = 1; i < orderedEpochs.length; i++) {
    const prevE = orderedEpochs[i - 1];
    const curE = orderedEpochs[i];
    const delta = curE - prevE;
    if (delta > 10) {
      const startParts = epochToCotParts(prevE);
      const endParts = epochToCotParts(curE);
      const missingSeconds = delta - 10;
      const missingMinutes = Math.round((missingSeconds / 60) * 100) / 100;
      const missingTicks = Math.floor(missingSeconds / 10);

      let type: GapType;
      let description: string;
      if (startParts.hour === 0 && endParts.hour === 6 && missingMinutes >= 300) {
        type = "overnight";
        description = `Ventana nocturna programada sin monitoreo (${startParts.iso.slice(
          11,
          19
        )} → ${endParts.iso.slice(11, 19)} COT)`;
      } else if (missingMinutes >= 30) {
        type = "export_missing_hour";
        description = `Exportación CSV de SignalFx faltante de hora completa (${startParts.date} ${startParts.iso.slice(
          11,
          16
        )} → ${endParts.iso.slice(11, 16)} COT)`;
      } else {
        type = "export_clipping";
        description = `Brecha corta de recorte al inicio de hora (${missingMinutes.toFixed(
          1
        )} min después de ${startParts.iso.slice(11, 16)} COT)`;
      }

      gaps.push({
        id: `gap-${gaps.length + 1}`,
        type,
        startTs: startParts.iso,
        endTs: endParts.iso,
        startEpoch: prevE,
        endEpoch: curE,
        missingMinutes,
        missingTicks,
        startDate: startParts.date,
        endDate: endParts.date,
        description,
      });
    }
  }

  // 2. Compute minute-of-day baseline (median across all days for each 0..1439)
  const modBuckets = new Map<number, number[]>();
  for (const e of orderedEpochs) {
    const parts = epochToCotParts(e);
    const mod = parts.hour * 60 + parts.minute;
    let arr = modBuckets.get(mod);
    if (!arr) {
      arr = [];
      modBuckets.set(mod, arr);
    }
    arr.push(tickMap.get(e)!);
  }

  const modBaseline = new Map<number, number>();
  for (const [mod, arr] of modBuckets.entries()) {
    arr.sort((a, b) => a - b);
    modBaseline.set(mod, Math.round(median(arr)));
  }

  // 3. Aggregate into 1-minute buckets
  const minuteGroups = new Map<number, number[]>();
  for (const e of orderedEpochs) {
    const minEpoch = Math.floor(e / 60) * 60;
    let arr = minuteGroups.get(minEpoch);
    if (!arr) {
      arr = [];
      minuteGroups.set(minEpoch, arr);
    }
    arr.push(tickMap.get(e)!);
  }

  const orderedMinEpochs = Array.from(minuteGroups.keys()).sort((a, b) => a - b);
  const series1m: MinutePoint[] = orderedMinEpochs.map((minEpoch) => {
    const vals = minuteGroups.get(minEpoch)!;
    const parts = epochToCotParts(minEpoch);
    const sum = vals.reduce((acc, v) => acc + v, 0);
    const meanVal = Math.round(sum / vals.length);
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const mod = parts.hour * 60 + parts.minute;
    const baseline = modBaseline.get(mod) ?? meanVal;
    const pct =
      baseline > 0 ? Math.round((meanVal / baseline) * 10000) / 100 : 100;

    return {
      ts: parts.iso,
      epoch: minEpoch,
      date: parts.date,
      dow: parts.dow,
      hour: parts.hour,
      minute: parts.minute,
      mean: meanVal,
      min: minVal,
      max: maxVal,
      samples: vals.length,
      baseline,
      pct,
      active: isActiveHour(parts.hour, parts.minute),
    };
  });

  // 4. Extract 10-second high-res slices around acute incident windows
  // Find active minutes with sharp 5-min drops >= 10% (outside 22:55+ closing) OR pct < 75%
  const flaggedEpochs: number[] = [];
  for (let i = 0; i < series1m.length; i++) {
    const cur = series1m[i];
    if (!cur.active) continue;
    let isAcute = cur.pct < 75;
    if (!isAcute && i >= 5 && cur.hour < 22) {
      const prev = series1m[i - 5];
      if (cur.epoch - prev.epoch <= 360 && prev.mean >= 100_000) {
        const dropPct = ((cur.mean - prev.mean) / prev.mean) * 100;
        if (dropPct <= -10) isAcute = true;
      }
    }
    if (isAcute) flaggedEpochs.push(cur.epoch);
  }

  // Merge flagged windows within 20 minutes of each other and pad ±15 min
  const mergedWindows: Array<{ start: number; end: number }> = [];
  for (const ep of flaggedEpochs) {
    if (
      mergedWindows.length === 0 ||
      ep - mergedWindows[mergedWindows.length - 1].end > 20 * 60
    ) {
      mergedWindows.push({ start: ep, end: ep });
    } else {
      mergedWindows[mergedWindows.length - 1].end = ep;
    }
  }

  const incidents10s: Incident10sSlice[] = mergedWindows.map((w, idx) => {
    const padStart = w.start - 15 * 60;
    const padEnd = w.end + 15 * 60;
    const ticks: Tick10s[] = [];
    for (const e of orderedEpochs) {
      if (e < padStart) continue;
      if (e > padEnd) break;
      const parts = epochToCotParts(e);
      const val = tickMap.get(e)!;
      const base = modBaseline.get(parts.hour * 60 + parts.minute) ?? val;
      const pct = base > 0 ? Math.round((val / base) * 10000) / 100 : 100;
      ticks.push({
        ts: parts.iso,
        epoch: e,
        val,
        baseline: base,
        pct,
      });
    }
    const sParts = epochToCotParts(ticks[0]?.epoch ?? w.start);
    const eParts = epochToCotParts(
      ticks[ticks.length - 1]?.epoch ?? w.end
    );
    return {
      id: `slice-${idx + 1}`,
      label: `${sParts.date} ${sParts.iso.slice(11, 16)}–${eParts.iso.slice(
        11,
        16
      )} COT`,
      startTs: sParts.iso,
      endTs: eParts.iso,
      startEpoch: ticks[0]?.epoch ?? w.start,
      endEpoch: ticks[ticks.length - 1]?.epoch ?? w.end,
      ticks,
    };
  });

  // 5. Build DatasetMeta
  const startEpoch = orderedEpochs[0];
  const endEpoch = orderedEpochs[orderedEpochs.length - 1];
  const startParts = epochToCotParts(startEpoch);
  const endParts = epochToCotParts(endEpoch);
  const spanHours = Math.round(((endEpoch - startEpoch) / 3600) * 100) / 100;
  const expectedTicks = Math.floor((endEpoch - startEpoch) / 10) + 1;
  const coveragePct =
    Math.round((orderedEpochs.length / expectedTicks) * 10000) / 100;

  const meta: DatasetMeta = {
    filesProcessed: csvFiles.length,
    macosxIgnored,
    rawCells,
    uniqueTicks: orderedEpochs.length,
    duplicateTicks,
    conflictingDuplicates,
    zeroCells,
    nullCells,
    startTs: startParts.iso,
    endTs: endParts.iso,
    minDate: startParts.date,
    maxDate: endParts.date,
    spanHours,
    coveragePct,
    timezone: "America/Bogota (GMT-0500)",
    metricName,
    plotName,
    samplingSeconds: 10,
    gapCount: gaps.length,
    overnightGaps: gaps.filter((g) => g.type === "overnight").length,
    exportMissingHourGaps: gaps.filter((g) => g.type === "export_missing_hour")
      .length,
    exportClippingGaps: gaps.filter((g) => g.type === "export_clipping").length,
    generatedAt: new Date().toISOString(),
  };

  // Write compact JSON outputs
  fs.writeFileSync(
    path.join(OUT_DIR, "series_1m.json"),
    JSON.stringify(series1m)
  );
  fs.writeFileSync(
    path.join(OUT_DIR, "gaps.json"),
    JSON.stringify(gaps, null, 2)
  );
  fs.writeFileSync(
    path.join(OUT_DIR, "incidents_10s.json"),
    JSON.stringify(incidents10s)
  );
  fs.writeFileSync(
    path.join(OUT_DIR, "meta.json"),
    JSON.stringify(meta, null, 2)
  );

  console.log("=== DATA PREPARATION COMPLETE ===");
  console.log(
    `Files: ${meta.filesProcessed} | Raw cells: ${meta.rawCells} | Unique 10s ticks: ${meta.uniqueTicks}`
  );
  console.log(
    `Overlaps: ${meta.duplicateTicks} | Conflicts: ${meta.conflictingDuplicates} | Nulls: ${meta.nullCells} | Zeros: ${meta.zeroCells}`
  );
  console.log(
    `Range: ${meta.startTs} -> ${meta.endTs} (${meta.spanHours}h, ${meta.coveragePct}% coverage)`
  );
  console.log(
    `Gaps: ${meta.gapCount} (${meta.overnightGaps} overnight, ${meta.exportMissingHourGaps} missing hour, ${meta.exportClippingGaps} clipping)`
  );
  console.log(
    `Output: ${series1m.length} 1-min rows | ${incidents10s.length} 10s zoom slices`
  );
  for (const s of incidents10s) {
    console.log(`  10s slice ${s.id}: ${s.label} (${s.ticks.length} ticks)`);
  }
}

main();

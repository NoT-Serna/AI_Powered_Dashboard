import test from "node:test";
import assert from "node:assert/strict";
import { DATASET_META } from "./data";
import {
  getDailyHealth,
  getDataGaps,
  getDefaultFilters,
  getIncident10sSlice,
  getPatterns,
  getSummary,
  getTimeseries,
  listIncidents,
} from "./metrics";

test("Dataset metadata matches verified EDA ingestion counts", () => {
  assert.equal(DATASET_META.filesProcessed, 201);
  assert.equal(DATASET_META.rawCells, 69128);
  assert.equal(DATASET_META.uniqueTicks, 67141);
  assert.equal(DATASET_META.duplicateTicks, 1963);
  assert.equal(DATASET_META.conflictingDuplicates, 0);
  assert.equal(DATASET_META.nullCells, 0);
  assert.equal(DATASET_META.zeroCells, 6);
  assert.equal(DATASET_META.gapCount, 17);
  assert.equal(DATASET_META.overnightGaps, 10);
  assert.equal(DATASET_META.exportMissingHourGaps, 1);
  assert.equal(DATASET_META.exportClippingGaps, 6);
});

test("listIncidents detects Tue Feb 10 critical outage as #1 with exact trough", () => {
  const incidents = listIncidents(getDefaultFilters());
  assert.ok(incidents.length >= 3, "Expected at least 3 major/critical incidents");

  const feb10 = incidents.find((i) => i.date === "2026-02-10");
  assert.ok(feb10, "Expected Tue Feb 10 incident");
  assert.equal(feb10.severity, "critical");
  assert.equal(feb10.troughStores, 1600223);
  assert.ok(
    feb10.dropVsPreEventPct <= -70,
    `Expected <= -70% drop, got ${feb10.dropVsPreEventPct}`
  );
  assert.ok(feb10.durationMin >= 70 && feb10.durationMin <= 95);
  assert.ok(feb10.has10sZoom && feb10.slice10sId);

  const slice = getIncident10sSlice(feb10.slice10sId!);
  assert.ok(slice && slice.ticks.length > 400);
});

test("listIncidents detects Sun Feb 08 evening drop linked to 19:00 missing hour gap", () => {
  const incidents = listIncidents({ from: "2026-02-08", to: "2026-02-08" });
  const feb08 = incidents.find(
    (i) => i.troughTs.includes("T18:") && i.severity === "critical"
  );
  assert.ok(feb08, "Expected Sun Feb 08 18:xx critical drop");
  assert.equal(feb08.troughStores, 2277694);
  assert.ok(feb08.adjacentGap, "Expected adjacent gap link to 19:00 missing hour");
  assert.equal(feb08.adjacentGap.type, "export_missing_hour");
  assert.ok(feb08.adjacentGap.missingMinutes >= 59);
});

test("listIncidents detects Thu Feb 05 evening drop (21:01-21:16)", () => {
  const incidents = listIncidents({ from: "2026-02-05", to: "2026-02-05" });
  const feb05 = incidents.find((i) => i.startTs.includes("T21:"));
  assert.ok(feb05, "Expected Thu Feb 05 21:xx evening drop");
  assert.equal(feb05.troughStores, 2980349);
  assert.ok(feb05.dropVsPreEventPct <= -35);
});

test("getDataGaps distinguishes overnight windows from export gaps and never marks gaps as outages", () => {
  const gaps = getDataGaps(getDefaultFilters());
  assert.equal(gaps.length, 17);
  const missingHour = gaps.find((g) => g.type === "export_missing_hour");
  assert.ok(missingHour);
  assert.equal(missingHour.startDate, "2026-02-08");

  // Timeseries must insert explicit null break points across gaps
  const ts = getTimeseries({ from: "2026-02-08", to: "2026-02-08" }, "5m");
  const breaks = ts.filter((p) => p.isGapBreak && p.observed === null);
  assert.ok(breaks.length >= 2, "Expected gap breaks for overnight + 19:00 missing hour");
});

test("getSummary and getDailyHealth stay consistent across filters", () => {
  const summary = getSummary(getDefaultFilters());
  assert.equal(summary.peakVisibleStores, 6198472);
  assert.ok(summary.slaUptimePct > 80 && summary.slaUptimePct < 99);
  assert.equal(summary.exportGapCount, 7);
  assert.equal(summary.overnightGapCount, 10);

  const daily = getDailyHealth(getDefaultFilters());
  assert.equal(daily.length, 11);
  const feb10 = daily.find((d) => d.date === "2026-02-10");
  assert.ok(feb10 && feb10.degradedMinutes >= 70);

  const patterns = getPatterns(getDefaultFilters(), "date_hour");
  const feb08h19 = patterns.cells.find(
    (c) => c.rowKey === "2026-02-08" && c.hour === 19
  );
  assert.ok(feb08h19 && feb08h19.status === "missing");
});

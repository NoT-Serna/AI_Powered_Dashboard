import test from "node:test";
import assert from "node:assert/strict";
import { DATASET_META } from "./data";
import {
  getDailyHealth,
  getDataGaps,
  getDefaultFilters,
  getIncident10sSlice,
  getIntradayProfile,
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

test("getIntradayProfile computes P10-P90 envelope, weekday seasonality, closing waves, and gap-safe focus days", () => {
  const feb10Profile = getIntradayProfile(getDefaultFilters(), {
    focusDate: "2026-02-10",
    slotMinutes: 5,
  });

  const observedSlots = feb10Profile.slots.filter((s) => s.sampleDays > 0);
  assert.ok(observedSlots.length > 200, "Expected >200 5-min slots across 06:10-23:55");

  for (const s of observedSlots) {
    assert.ok(
      s.p10 !== null &&
        s.p25 !== null &&
        s.median !== null &&
        s.p75 !== null &&
        s.p90 !== null
    );
    assert.ok(s.p10 <= s.p25 && s.p25 <= s.median);
    assert.ok(s.median <= s.p75 && s.p75 <= s.p90);
  }

  // Verify commercial Thu-Sat peak significantly exceeds Mon-Wed peak (~+698k / +13.2%)
  assert.ok(
    feb10Profile.insights.thuSatPeakStores -
      feb10Profile.insights.monWedPeakStores >
      650_000,
    "Expected Thu-Sat peak to exceed Mon-Wed peak by >650k stores"
  );
  assert.ok(feb10Profile.insights.thuSatVsMonWedPct >= 12);

  // Verify scheduled closing waves at 23:00 and 23:30 COT are negative step-downs
  assert.ok(feb10Profile.insights.closingWave2300DropPct <= -15);
  assert.ok(feb10Profile.insights.closingWave2330DropPct <= -15);

  // Verify Tue Feb 10 outage registers >= 70 min below P10 with afternoon trough
  assert.ok(
    (feb10Profile.insights.focusBelowP10Minutes ?? 0) >= 70,
    `Expected >= 70m below P10 on Feb 10, got ${feb10Profile.insights.focusBelowP10Minutes}`
  );
  assert.ok(feb10Profile.insights.focusWorstSlot);
  assert.ok(
    feb10Profile.insights.focusWorstSlot.slot.startsWith("15:") ||
      feb10Profile.insights.focusWorstSlot.slot.startsWith("16:")
  );

  // Verify Sun Feb 08 19:00-19:55 missing export hour remains null (never 0)
  const feb08Profile = getIntradayProfile(getDefaultFilters(), {
    focusDate: "2026-02-08",
    slotMinutes: 15,
  });
  const h19Slots = feb08Profile.slots.filter((s) => s.hour === 19);
  assert.equal(h19Slots.length, 4);
  for (const s of h19Slots) {
    assert.equal(s.focusMean, null, `Expected null focusMean at ${s.slot} on Feb 08`);
    assert.ok((s.median ?? 0) > 3_000_000, "Reference median must remain populated");
  }
});

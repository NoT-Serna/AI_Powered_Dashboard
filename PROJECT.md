# Store Availability Dashboard + AI Chatbot

Rappi AI Interns technical test (2026). Individual work, 2.5 hours.

## 1. Problem

Store availability affects both user experience and operations. Platform-wide visible store availability is logged every 10 seconds by synthetic monitoring (`synthetic_monitoring_visible_stores`). The goal is to turn 201 exported CSV slices of that history into a clear web app where people can **see** availability trends, baselines, and outages, and **ask questions** about them.

## 2. Deliverables

- [ ] Deployed web app (Vercel, Netlify or Railway)
- [ ] GitHub repository
- [ ] Presentation: which AI tools were used, how, and why
- [ ] Email to andrey.vargas@rappi.com and lorena.alvarado@rappi.com, subject `AI Interns Prueba`

Rule: be able to explain everything in the project and why it is there.

## 3. Data

**Schema confirmed via EDA on `raw_data/`.** The dataset is **not** per-store `online`/`offline` event logs (`store_id`, `timestamp`, `status`). It is an **aggregated platform-wide synthetic monitoring time series** exported in wide format from Splunk Observability / SignalFx.

### Confirmed shape & inventory

| Property | Confirmed Value |
|---|---|
| Files | **201 top-level CSV files** (4.68 MB total) + 201 AppleDouble files in `__MACOSX/` (ignore) |
| Structure | **2 lines per file** (1 header + 1 data row); wide horizontal timestamps |
| Fixed metadata columns | `Plot name` (`NOW`), `metric (sf_metric)` (`synthetic_monitoring_visible_stores`), `Value Prefix` (empty), `Value Suffix` (empty) |
| Timestamp columns | **41–363 columns per file**, fixed **10-second** sampling interval (100% consistent) |
| Time zone | **100% `GMT-0500` (hora estándar de Colombia, COT)** |
| Date range | **`2026-02-01 06:11:20 -05:00` (Sun)** to **`2026-02-11 15:00:00 -05:00` (Wed)** — **248.81 hours (10.37 days)** |
| Observations | **69,128 raw cells** → **67,141 unique 10-second timestamps** (`74.96%` coverage of total span) |
| Value range & quality | Non-negative integers `0` to `6,198,472` (median `3,542,039`, mean `3,208,767`); **0 nulls, 0 negatives, 0 floats, 0 parse errors**; **6 exact zeros** occur only on overnight shutdown/startup boundaries (`00:06:30` / `06:11:20`) |
| Duplicates / overlaps | **1,963 overlapping timestamps** (standard 3-tick `:59:40/:59:50/:00:00` boundary overlaps + 4 exact-duplicate hourly exports) with **0 value conflicts** |
| Missing dimensions | **No `store_id`, no binary `online`/`offline` status, and no city/country/vertical breakdown** |

### Gaps & data quality caveats (17 gaps, 62.31 hours missing)

- **10 scheduled overnight off-windows** (`~00:06:20/30 → 06:11:20/30` COT, ~6h 5m each; `Feb 05` omits the 6.5m midnight tail file). Values decay to ~0 right after midnight and monitoring resumes at `06:11:20`.
- **1 missing full-hour export:** **`Sun Feb 08, 19:00:10–19:59:30`** (`59.5 min`), immediately following an evening outage.
- **6 short start-of-hour export clipping gaps** (`1.17–8.67 min` right after `:00:00`: `Feb 02 23:00`, `Feb 03 07:00`, `Feb 06 08:00`, `Feb 09 08:00`, `Feb 09 19:00`, `Feb 10 08:00`).
- **Consecutive repeated values:** 194 adjacent 10s pairs (`0.29%`); longest run is 2.8 min (`18,920` on `Feb 03 06:57–07:00`), all in early-morning low-volume hours.

### Data processing & metric definitions

Because `synthetic_monitoring_visible_stores` aggregates counts across synthetic probes with a strong diurnal curve (`~13k` at 06:00 → `5.5M–6.2M` peak at 15:00–17:00), weekly seasonality (Thu–Sat highest, Mon–Sun lowest), and recurring scheduled closing waves (`-15%` to `-18%` at `23:00` and `23:30`), availability must be measured **relative to an expected time-of-day baseline**:

- **Ingestion:** Merge all 201 top-level CSVs (skip `__MACOSX/`), parse `GMT-0500` headers, sort chronologically, deduplicate overlapping timestamps.
- **Granularity:** Pre-aggregate into **1-minute buckets** (~11,200 points) for fast dashboard rendering and chatbot queries, while saving **10-second slices** around detected incidents for drill-down zoom.
- **Gap handling:** Treat scheduled overnight windows (`00:06–06:11`) and the 7 export gaps as **unknown / unmonitored**, never as `0` or offline. Exclude gaps from KPI denominators and break chart lines across them.
- **Expected baseline:** Minute-of-day median across the dataset during active monitoring hours (`07:00–23:45` COT).
- **Availability Index (%):** `observed / expected_baseline × 100%`.
- **Operational SLA Uptime %:** Percentage of monitored active minutes where `Availability Index >= threshold` (default `85%`, configurable in UI).
- **Incident / Outage detection:** Contiguous active-hour windows below the threshold and/or rapid drops (`>= 15%` within 5 min outside scheduled `23:00`/`23:30` closing waves). Key real incidents confirmed in the raw data:
  - **Tue Feb 10, `15:21–16:45`** (~84 min, **−72.2%** drop: `5.76M → 1.60M`, two troughs, sharp recovery)
  - **Sun Feb 08, `18:27–18:44`** (~17 min, **−46.6%** drop: `4.26M → 2.28M`, followed by `19:00–19:59` missing export)
  - **Thu Feb 05, `21:01–21:16`** (~15 min, **−38.7%** drop: `4.86M → 2.98M`)
  - **Thu Feb 05, `10:00–10:06`** (~6 min, **−18.1%** dip) and **Mon Feb 09, `20:39–20:46`** (~7 min, **−14.6%** dip + spike)
  - **Mon Feb 02** (full-day **−13% to −22%** depression vs. normal Monday, consistent with Mexico's *Día de la Constitución* holiday)

## 4. Features

### Must have
- KPIs: Operational SLA uptime %, average availability index (% of baseline), average & peak visible stores, detected incidents count, total degraded minutes, and data coverage %
- Availability over time (line/area chart: observed visible stores vs. expected baseline, shaded incident windows, broken lines across data gaps)
- Worst incidents & worst days/hours vs. baseline (daily deviation bar chart + sortable Incident Explorer table — replaces per-store ranking)
- Availability & anomalies by hour and day/weekday (heatmap toggleable between mean visible stores and % deviation from baseline)
- Filters: date range, day-of-week / hour window, anomaly threshold % (e.g., `80%` / `85%` / `90%`), and view mode (Raw Stores vs. % of Baseline)
- Chatbot that answers questions about the filtered data

### Nice to have
- Incident detail zoom timeline at 10-second resolution
- Suggested questions in the chat
- Chat answers that update the dashboard filters

## 5. Stack

| Layer | Choice | Why |
|---|---|---|
| App | Next.js + TypeScript | UI and API in one deploy |
| Styling | Tailwind CSS | Fast to build |
| Charts | Recharts | Simple React charts |
| CSV | Papa Parse | Reliable parsing |
| AI | Vercel AI SDK + an LLM with tool calling | Streaming and typed tools |
| Hosting | Vercel | Direct deploy from GitHub |

## 6. Architecture

```
201 CSVs (raw_data/) → merge, dedupe & baseline (prepare-data.ts)
                               │
         data/series_1m.json + incidents.json + gaps.json (+ incidents_10s.json)
                               │
                 metric functions (lib/metrics.ts)
                  │                            │
              Dashboard                Chat tools (/api/chat) → LLM
```

The dashboard and the chatbot use **the same metric functions**, so their numbers always match.

### Chatbot design

The LLM never computes numbers from raw rows. It picks a tool, the code computes the result, and the LLM explains it. For tabular time-series data this is more reliable than embedding-based RAG, which retrieves similar text but does not aggregate.

| Tool | Returns |
|---|---|
| `get_summary(from, to, thresholdPct?)` | Main KPIs (SLA uptime %, availability index, avg/peak stores, incidents, degraded minutes, coverage %) |
| `list_incidents(from, to, thresholdPct?, limit?)` | Ranked outage/degradation episodes (start, end, duration, pre-event vs. trough, % drop) |
| `get_timeseries(metric, granularity, from, to)` | Observed vs. baseline trend (`1m`, `5m`, `1h`, or `10s` for incident zoom) |
| `get_patterns(metric, groupBy, from, to)` | Hour × weekday or date × hour breakdown |
| `get_data_gaps(from, to)` | Scheduled overnight off-windows and missing export gaps |

System prompt rules:
- Answer only from tool results.
- State the date range (and timezone, COT / GMT-5) and threshold used.
- Distinguish missing data gaps (e.g. `Sun Feb 08 19:00–19:59` and `00:06–06:11` overnight windows) from real outages.
- Say clearly when the data cannot answer a question (e.g. per-store `store_id`, city, country, or root-cause questions — only platform-wide `synthetic_monitoring_visible_stores` aggregates exist).
- Reply in the user's language.

## 7. Structure

```
app/
  page.tsx
  api/chat/route.ts
components/        # KPI cards, charts, heatmap, incident table, filters, chat
lib/
  data.ts          # load precomputed JSON datasets
  metrics.ts       # shared calculations (KPIs, baselines, incident filtering, heatmap)
  tools.ts         # chatbot tools backed by lib/metrics.ts
scripts/prepare-data.ts
data/              # series_1m.json, incidents.json, gaps.json, incidents_10s.json
raw_data/          # 201 original SignalFx CSV exports (gitignored or kept out of bundle)
```

## 8. Time plan (150 min)

| Minutes | Task |
|---|---|
| 0–20 | ~~Explore the CSV and confirm metric definitions~~ (Done) |
| 20–35 | Scaffold and deploy an empty app |
| 35–60 | Build `prepare-data.ts` (merge 201 CSVs, dedupe, baselines, gaps) and `lib/metrics.ts` |
| 60–95 | Dashboard (KPIs, baseline chart, incident explorer, heatmap) and filters |
| 95–120 | Chatbot and tools |
| 120–135 | Test, fix and redeploy |
| 135–150 | README, presentation and email |

## 9. Verification

- Check the `Tue Feb 10 15:21–16:45` (−72.2%, `1.60M` trough) and `Thu Feb 05 21:01–21:16` (−38.7%) incidents against raw CSV values.
- Confirm `Sun Feb 08 19:00–19:59` and overnight `00:06–06:11` windows appear as unmonitored gaps, never as `0` or outages.
- Ask the chatbot five questions and compare each answer with the dashboard.
- Ask something outside the data (e.g., worst `store_id` or city breakdown) and confirm it explains the dataset limitation.
- Test the deployed link in a private window.

## 10. Security

- Keep API keys in environment variables; add `.env*` to `.gitignore`.
- Do not commit any password from the test document.
- Limit chat message length and set a spending cap on the API key.

## 11. Presentation outline

1. Problem and data findings
2. Short demo
3. Architecture and why tool calling
4. AI tools used: tool, task, reason, and how the output was checked
5. Limitations and next steps

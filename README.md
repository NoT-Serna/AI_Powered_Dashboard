# Store Availability Observatory + AI Chatbot

Interactive platform-wide store availability monitoring dashboard and streaming AI assistant powered by **Groq** (`openai/gpt-oss-120b`) with typed tool calling.

## Presentation

Located in /presentation in a index.html, download and click to view in a browser

## Architecture

```
201 SignalFx CSVs (raw_data/)
   └─▶ scripts/prepare-data.ts (Papa Parse: merge, dedupe, minute-of-day baseline, gaps, 10s zoom slices)
         └─▶ data/*.json (series_1m, gaps, incidents_10s, meta)
               └─▶ lib/metrics.ts (single deterministic metric engine)
                     ├─▶ Dashboard UI (Next.js App Router + Tailwind CSS + Recharts)
                     └─▶ Chatbot Tools (lib/tools.ts → app/api/chat/route.ts → @ai-sdk/groq)
```

Both the dashboard and the chatbot call the **exact same functions** in `lib/metrics.ts`, guaranteeing consistent numbers and eliminating LLM arithmetic hallucinations.

## Key Data Findings (EDA)

- **Source:** 201 wide-format SignalFx exports (`synthetic_monitoring_visible_stores`, `Plot name = NOW`, fixed 10-second sampling, 100% `GMT-0500` / COT).
- **Span:** `2026-02-01 06:11:20` to `2026-02-11 15:00:00` COT (248.81 hours / 10.37 days).
- **Quality:** 69,128 raw cells → 67,141 unique 10s ticks, 1,963 overlapping timestamps with **0 value conflicts**, 0 nulls, 0 negatives.
- **Gaps (17 total, excluded from SLA):** 10 scheduled overnight windows (`00:06–06:11`), 1 missing full-hour export (`Sun Feb 08 19:00–19:59`, 59.5 min), and 6 short start-of-hour clipping gaps (`1.2–8.7 min`).
- **Notable Incidents:**
  - **Tue Feb 10, `15:21–16:45`:** Critical −72.2% outage (`5.76M → 1.60M` trough, ~84 min).
  - **Sun Feb 08, `18:27–18:44`:** −46.6% evening plunge (`4.26M → 2.28M`), immediately followed by the 59.5m missing export.
  - **Thu Feb 05, `21:01–21:16`:** −38.7% drop (`4.86M → 2.98M`).
  - **Mon Feb 02:** Full-day −13% to −22% depression (consistent with Mexico's *Día de la Constitución* holiday).

## Setup & Running Locally

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure Groq API key**
   Copy `.env.example` to `.env.local` and set your key:
   ```env
   GROQ_API_KEY=gsk_your_api_key_here
   GROQ_MODEL=openai/gpt-oss-120b
   ```

3. **(Optional) Re-run data preparation from `raw_data/`**
   Precomputed `data/*.json` files are already included; to regenerate from `raw_data/`:
   ```bash
   npm run prepare-data
   ```

4. **Run unit tests**
   ```bash
   npm test
   ```

5. **Start development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Deploying to Vercel

1. Push the repository to GitHub (`.env*` and `raw_data/` are gitignored; compact `data/*.json` is committed).
2. Import the repository in Vercel.
3. Add `GROQ_API_KEY` (and optionally `GROQ_MODEL`) in Vercel Project Settings → Environment Variables.
4. Deploy.

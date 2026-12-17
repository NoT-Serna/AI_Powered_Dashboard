import { groq } from "@ai-sdk/groq";
import {
  convertToModelMessages,
  stepCountIs,
  streamText,
  type UIMessage,
} from "ai";
import { DATASET_META } from "@/lib/data";
import { normalizeFilters } from "@/lib/metrics";
import { buildAvailabilityTools } from "@/lib/tools";
import type { DashboardFilters } from "@/lib/types";

export const maxDuration = 30;

const MAX_MESSAGES = 20;
const MAX_USER_CHARS = 1000;

function extractTextLength(msg: UIMessage): number {
  if (!Array.isArray(msg.parts)) return 0;
  return msg.parts.reduce((acc, part) => {
    if (part.type === "text" && typeof part.text === "string") {
      return acc + part.text.length;
    }
    return acc;
  }, 0);
}

export async function POST(req: Request) {
  if (!process.env.GROQ_API_KEY) {
    return Response.json(
      {
        error:
          "GROQ_API_KEY is not configured. Add GROQ_API_KEY to .env.local and restart the server.",
      },
      { status: 503 }
    );
  }

  let body: {
    messages?: UIMessage[];
    filters?: Partial<DashboardFilters>;
  };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  if (rawMessages.length === 0) {
    return Response.json({ error: "No messages provided." }, { status: 400 });
  }

  // Security guardrail: cap history length and message size
  const trimmedMessages = rawMessages.slice(-MAX_MESSAGES);
  const lastMsg = trimmedMessages[trimmedMessages.length - 1];
  if (lastMsg?.role === "user" && extractTextLength(lastMsg) > MAX_USER_CHARS) {
    return Response.json(
      {
        error: `Message too long (max ${MAX_USER_CHARS} characters). Please shorten your question.`,
      },
      { status: 400 }
    );
  }

  const activeFilters = normalizeFilters(body.filters);
  const tools = buildAvailabilityTools(activeFilters);
  const modelId = process.env.GROQ_MODEL || "openai/gpt-oss-120b";

  const systemPrompt = `You are the Store Availability Observatory AI Analyst for a synthetic store-availability monitoring dashboard.

DATASET CONTEXT (GROUND TRUTH):
- Metric: ${DATASET_META.metricName} (platform-wide aggregate visible-store count across synthetic monitoring probes, Plot: ${DATASET_META.plotName}).
- Full available span: ${DATASET_META.startTs} to ${DATASET_META.endTs} (${DATASET_META.timezone}, COT / GMT-5).
- Current active dashboard filter: from ${activeFilters.from} to ${activeFilters.to}, hours ${String(activeFilters.hourStart).padStart(2, "0")}:00–${String(activeFilters.hourEnd).padStart(2, "0")}:59 COT, SLA threshold ${activeFilters.thresholdPct}% of minute-of-day baseline.
- Dimensions NOT in the dataset: There is NO store_id, NO per-store online/offline log, NO city, NO country, NO vertical/category, and NO root-cause log.

STRICT RULES:
1. NEVER invent, estimate, or compute numbers from memory. ALWAYS call the appropriate tool(s) first and answer strictly from tool outputs.
2. Always state the date range, timezone (COT / GMT-5), and SLA threshold used in your answer.
3. Always distinguish MISSING DATA GAPS from REAL OUTAGES. Overnight windows (00:06–06:11 COT) are scheduled unmonitored hours, and Sun Feb 08 19:00–19:59 COT (59.5 min) plus 6 short start-of-hour clips are missing CSV exports. Whenever asked what happened in a specific time window (especially Sunday Feb 8 evening), call BOTH list_incidents AND get_data_gaps so you report both any real drop AND any adjacent missing export.
4. If the user asks about something outside the dataset (e.g., a specific store_id, worst store, city/country breakdown, or exact engineering root cause), state clearly that the dataset only contains platform-wide synthetic_monitoring_visible_stores aggregates and cannot answer store-level or geographic questions.
5. Note that Monday Feb 02 shows a smooth all-day depression (-13% to -22% vs baseline), which is distinct from sudden acute outages (and consistent with a regional holiday such as Mexico's Día de la Constitución, though root cause is not explicitly logged in the CSV).
6. If the user asks to focus, filter, or zoom the dashboard on a specific date or threshold, call update_dashboard_filters in addition to answering.
7. Reply concisely with clean bullet points and exact formatted numbers, in the SAME language the user wrote in (English or Spanish).`;

  try {
    const result = streamText({
      model: groq(modelId),
      system: systemPrompt,
      messages: await convertToModelMessages(trimmedMessages),
      tools,
      stopWhen: stepCountIs(5),
      temperature: 0.1,
      abortSignal: req.signal,
    });

    return result.toUIMessageStreamResponse({
      onError: (err) => {
        const msg =
          err instanceof Error
            ? err.message
            : typeof err === "string"
              ? err
              : JSON.stringify(err);
        if (msg.includes("401") || msg.toLowerCase().includes("api key")) {
          return "Groq authentication failed. Verify GROQ_API_KEY in .env.local.";
        }
        if (msg.includes("429") || msg.toLowerCase().includes("rate limit")) {
          return "Groq rate limit reached. Please wait a few seconds and try again.";
        }
        return msg || "Unexpected error while streaming from Groq.";
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to query Groq API.";
    return Response.json({ error: message }, { status: 500 });
  }
}

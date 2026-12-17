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
          "GROQ_API_KEY no está configurada. Agrega GROQ_API_KEY en .env.local y reinicia el servidor.",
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
    return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
  }

  const rawMessages = Array.isArray(body.messages) ? body.messages : [];
  if (rawMessages.length === 0) {
    return Response.json({ error: "No se enviaron mensajes." }, { status: 400 });
  }

  // Security guardrail: cap history length and message size
  const trimmedMessages = rawMessages.slice(-MAX_MESSAGES);
  const lastMsg = trimmedMessages[trimmedMessages.length - 1];
  if (lastMsg?.role === "user" && extractTextLength(lastMsg) > MAX_USER_CHARS) {
    return Response.json(
      {
        error: `El mensaje es demasiado largo (máximo ${MAX_USER_CHARS} caracteres). Por favor acorta tu pregunta.`,
      },
      { status: 400 }
    );
  }

  const activeFilters = normalizeFilters(body.filters);
  const tools = buildAvailabilityTools(activeFilters);
  const modelId = process.env.GROQ_MODEL || "openai/gpt-oss-120b";

  const systemPrompt = `Eres el Analista IA del Observatorio de Disponibilidad de Tiendas para un tablero de monitoreo sintético de disponibilidad de tiendas.

CONTEXTO DEL CONJUNTO DE DATOS (VERDAD BASE):
- Métrica: ${DATASET_META.metricName} (conteo agregado de tiendas visibles a nivel de plataforma en sondas de monitoreo sintético, Plot: ${DATASET_META.plotName}).
- Rango completo disponible: ${DATASET_META.startTs} a ${DATASET_META.endTs} (${DATASET_META.timezone}, COT / GMT-5).
- Filtro activo actual en el tablero: del ${activeFilters.from} al ${activeFilters.to}, horas ${String(activeFilters.hourStart).padStart(2, "0")}:00–${String(activeFilters.hourEnd).padStart(2, "0")}:59 COT, umbral SLA ${activeFilters.thresholdPct}% de la línea base por minuto del día.
- Dimensiones QUE NO ESTÁN en el conjunto de datos: NO existe store_id, NO hay registro por tienda en línea/fuera de línea, NO hay ciudad, NO hay país, NO hay vertical/categoría y NO hay registro de causa raíz.

REGLAS ESTRICTAS:
1. NUNCA inventes, estimes ni calcules números de memoria. SIEMPRE llama primero a la(s) herramienta(s) adecuada(s) y responde estrictamente con los resultados devueltos por las herramientas.
2. Indica siempre el rango de fechas, la zona horaria (COT / GMT-5) y el umbral SLA utilizado en tu respuesta.
3. Distingue siempre entre BRECHAS DE DATOS FALTANTES y CAÍDAS REALES. Las ventanas nocturnas (00:06–06:11 COT) son horas programadas sin monitoreo, y el dom 08 feb 19:00–19:59 COT (59.5 min) más 6 recortes breves al inicio de hora son exportaciones CSV faltantes. Siempre que te pregunten qué ocurrió en una ventana específica (especialmente la tarde/noche del domingo 8 de febrero), llama TANTO a list_incidents COMO a get_data_gaps para informar cualquier caída real Y cualquier brecha de exportación adyacente.
4. Si el usuario pregunta algo fuera del conjunto de datos (por ejemplo, un store_id específico, la peor tienda, desglose por ciudad/país o la causa raíz exacta de ingeniería), indica claramente que el conjunto de datos solo contiene agregados a nivel de plataforma de synthetic_monitoring_visible_stores y no puede responder preguntas por tienda o por geografía.
5. Ten en cuenta que el lunes 2 de febrero muestra una depresión suave durante todo el día (-13% a -22% frente a la línea base), distinta a las caídas agudas repentinas (y consistente con un día festivo regional como el Día de la Constitución en México, aunque la causa raíz no está registrada explícitamente en el CSV).
6. Cuando te pregunten sobre la curva diurna intradía, horarios pico, banda normal P10–P90, estacionalidad semanal (Jue–Sáb vs. Lun–Mié vs. Dom) o las olas de cierre programadas de las 23:00 y 23:30 COT, llama a get_intraday_profile y distingue esos cierres programados de incidentes reales.
7. Si el usuario pide enfocar, filtrar o hacer zoom en el tablero sobre una fecha o umbral específico, llama a update_dashboard_filters además de responder.
8. Responde siempre en español (salvo que el usuario pida explícitamente otro idioma), de forma concisa, con viñetas claras y cifras exactas formateadas.`;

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
          return "Error de autenticación con Groq. Verifica GROQ_API_KEY en .env.local.";
        }
        if (msg.includes("429") || msg.toLowerCase().includes("rate limit")) {
          return "Se alcanzó el límite de solicitudes de Groq. Espera unos segundos e intenta de nuevo.";
        }
        return msg || "Error inesperado al transmitir la respuesta desde Groq.";
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Error al consultar la API de Groq.";
    return Response.json({ error: message }, { status: 500 });
  }
}

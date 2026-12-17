"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  AlertCircle,
  Bot,
  Check,
  Loader2,
  Send,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wrench,
} from "lucide-react";
import type { DashboardFilters } from "@/lib/types";

interface ChatPanelProps {
  filters: DashboardFilters;
  onApplyFilters: (patch: Partial<DashboardFilters>) => void;
}

const SUGGESTED_QUESTIONS = [
  "¿Cuál fue la peor caída en el conjunto de datos?",
  "¿Por qué faltan datos el domingo 8 de febrero a las 19:00?",
  "Compara el lunes 2 de febrero contra el lunes 9 de febrero.",
  "¿Cómo varía el perfil intradía entre Jue–Sáb y Lun–Mié, y qué pasa a las 23:00?",
  "¿Qué store_id tuvo más horas fuera de línea?",
  "¿Cuál fue el uptime SLA y cuántos incidentes hubo?",
  "Enfoca el tablero en el martes 10 de febrero.",
];

const TOOL_LABELS: Record<string, string> = {
  get_summary: "Resumen de KPIs",
  list_incidents: "Explorador de incidentes",
  get_timeseries: "Serie de tiempo",
  get_patterns: "Patrones horarios",
  get_intraday_profile: "Perfil intradía y estacionalidad",
  get_data_gaps: "Auditoría de brechas",
  update_dashboard_filters: "Filtro del tablero",
};

interface GenericToolPart {
  type: string;
  toolCallId?: string;
  toolName?: string;
  state?: string;
  output?: {
    proposedFilters?: Partial<DashboardFilters>;
    reason?: string;
  };
}

function getToolNameFromPart(part: GenericToolPart): string | null {
  if (part.type === "dynamic-tool" && part.toolName) return part.toolName;
  if (part.type.startsWith("tool-")) return part.type.slice(5);
  return null;
}

export function ChatPanel({ filters, onApplyFilters }: ChatPanelProps) {
  const [input, setInput] = useState("");
  const [appliedToolIds, setAppliedToolIds] = useState<Record<string, boolean>>(
    {}
  );
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
      }),
    []
  );

  const { messages, sendMessage, status, error, setMessages } = useChat({
    transport,
  });

  const isBusy = status === "submitted" || status === "streaming";

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, status]);

  const submitQuestion = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isBusy) return;
    setInput("");
    await sendMessage(
      { text: trimmed },
      {
        body: { filters },
      }
    );
  };

  return (
    <section className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-900 px-4 py-3 text-white">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#ff441f]">
            <Bot className="h-4 w-4 text-white" />
          </div>
          <div>
            <h2 className="text-sm font-semibold leading-tight">
              Analista IA de Disponibilidad
            </h2>
            <p className="text-[11px] text-slate-300">
              Groq Tool Calling · Basado en{" "}
              <span className="font-mono-num">lib/metrics.ts</span>
            </p>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => setMessages([])}
            title="Limpiar chat"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Active filter context bar */}
      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3.5 py-1.5 text-[11px] text-slate-600">
        <span className="font-mono-num">
          Contexto: <strong>{filters.from.slice(0, 10)}</strong> →{" "}
          <strong>{filters.to.slice(0, 10)}</strong> · SLA ≥{" "}
          <strong>{filters.thresholdPct}%</strong>
        </span>
        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
          COT
        </span>
      </div>

      {/* Messages area */}
      <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3.5">
        {messages.length === 0 ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs text-slate-600">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <Sparkles className="h-3.5 w-3.5 text-[#ff441f]" />
                Pregunta cualquier cosa sobre los datos de disponibilidad
              </div>
              <p className="mt-1 leading-relaxed">
                Cada cifra se calcula directamente con las mismas funciones de
                métricas que impulsan el tablero.
              </p>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Preguntas sugeridas
              </p>
              <div className="flex flex-col gap-1.5">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void submitQuestion(q)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs text-slate-700 transition hover:border-[#ff441f] hover:bg-[#fff1ee]/40 hover:text-slate-900"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((m) => {
            const isUser = m.role === "user";
            const parts = (m.parts ?? []) as GenericToolPart[];
            const toolParts = parts.filter(
              (p) => getToolNameFromPart(p) !== null
            );
            const textParts = parts.filter((p) => p.type === "text") as Array<{
              type: "text";
              text: string;
            }>;

            return (
              <div
                key={m.id}
                className={`flex flex-col gap-1.5 ${
                  isUser ? "items-end" : "items-start"
                }`}
              >
                {/* Tool invocation pills */}
                {!isUser && toolParts.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {toolParts.map((tp, idx) => {
                      const tName = getToolNameFromPart(tp) ?? "tool";
                      const done = tp.state === "output-available";
                      const isFilterTool =
                        tName === "update_dashboard_filters" &&
                        done &&
                        tp.output?.proposedFilters;
                      const callKey = tp.toolCallId ?? `${m.id}-${idx}`;
                      const alreadyApplied = Boolean(appliedToolIds[callKey]);

                      return (
                        <div
                          key={callKey}
                          className="flex flex-wrap items-center gap-1.5"
                        >
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                              done
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : "border-slate-200 bg-slate-100 text-slate-600"
                            }`}
                          >
                            {done ? (
                              <Wrench className="h-2.5 w-2.5" />
                            ) : (
                              <Loader2 className="h-2.5 w-2.5 animate-spin" />
                            )}
                            {TOOL_LABELS[tName] ?? tName}
                          </span>

                          {isFilterTool && tp.output?.proposedFilters && (
                            <button
                              type="button"
                              onClick={() => {
                                onApplyFilters(tp.output!.proposedFilters!);
                                setAppliedToolIds((prev) => ({
                                  ...prev,
                                  [callKey]: true,
                                }));
                              }}
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition ${
                                alreadyApplied
                                  ? "bg-emerald-600 text-white"
                                  : "bg-[#ff441f] text-white hover:bg-[#e63814]"
                              }`}
                            >
                              {alreadyApplied ? (
                                <>
                                  <Check className="h-2.5 w-2.5" /> Aplicado
                                </>
                              ) : (
                                <>
                                  <SlidersHorizontal className="h-2.5 w-2.5" />{" "}
                                  Aplicar al tablero
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Message bubble */}
                {textParts.length > 0 && (
                  <div
                    className={`max-w-[92%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      isUser
                        ? "bg-slate-900 text-white"
                        : "border border-slate-200 bg-slate-50 text-slate-800"
                    }`}
                  >
                    {textParts.map((tp, i) => (
                      <span key={i}>{tp.text}</span>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}

        {isBusy && (
          <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#ff441f]" />
            Consultando métricas con Groq…
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <p className="font-semibold">Error en la solicitud del chat</p>
              <p className="mt-0.5 text-[11px]">{error.message}</p>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitQuestion(input);
        }}
        className="border-t border-slate-200 bg-white p-3"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            maxLength={1000}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Pregunta sobre caídas, brechas, tendencias…"
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#ff441f] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={isBusy || !input.trim()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#ff441f] text-white shadow-xs transition hover:bg-[#e63814] disabled:cursor-not-allowed disabled:opacity-40"
            aria-label="Enviar mensaje"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </section>
  );
}

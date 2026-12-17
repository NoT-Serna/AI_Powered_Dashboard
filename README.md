# Observatorio de Disponibilidad de Tiendas + Chatbot con IA

Dashboard interactivo para monitorear la disponibilidad de tiendas en toda la plataforma, con un asistente de IA con respuestas en streaming, impulsado por **Groq** (`openai/gpt-oss-120b`) y llamadas a herramientas tipadas (tool calling).

## Presentación

Está en `/presentation`, en el archivo `index.html`. Descárgalo y haz clic para verlo en el navegador.

## Arquitectura

```
201 CSVs de SignalFx (raw_data/)
   └─▶ scripts/prepare-data.ts (Papa Parse: unión, deduplicación, línea base por minuto del día, brechas, cortes de zoom a 10s)
         └─▶ data/*.json (series_1m, gaps, incidents_10s, meta)
               └─▶ lib/metrics.ts (motor único y determinístico de métricas)
                     ├─▶ Interfaz del dashboard (Next.js App Router + Tailwind CSS + Recharts)
                     └─▶ Herramientas del chatbot (lib/tools.ts → app/api/chat/route.ts → @ai-sdk/groq)
```

El dashboard y el chatbot llaman **exactamente las mismas funciones** de `lib/metrics.ts`, lo que garantiza cifras consistentes y elimina las alucinaciones aritméticas del LLM.

## Principales hallazgos de los datos (EDA)

- **Fuente:** 201 exportaciones de SignalFx en formato ancho (`synthetic_monitoring_visible_stores`, `Plot name = NOW`, muestreo fijo cada 10 segundos, 100% `GMT-0500` / COT).
- **Periodo:** del `2026-02-01 06:11:20` al `2026-02-11 15:00:00` COT (248.81 horas / 10.37 días).
- **Calidad:** 69,128 celdas brutas → 67,141 registros únicos de 10s, 1,963 marcas de tiempo solapadas con **0 conflictos de valor**, 0 nulos, 0 negativos.
- **Brechas (17 en total, excluidas del SLA):** 10 ventanas nocturnas programadas (`00:06–06:11`), 1 exportación faltante de una hora completa (`Dom 08 feb 19:00–19:59`, 59.5 min) y 6 recortes cortos al inicio de hora (`1.2–8.7 min`).
- **Incidentes destacados:**
  - **Mar 10 feb, `15:21–16:45`:** caída crítica de −72.2% (mínimo `5.76M → 1.60M`, ~84 min).
  - **Dom 08 feb, `18:27–18:44`:** desplome nocturno de −46.6% (`4.26M → 2.28M`), seguido inmediatamente por la exportación faltante de 59.5 min.
  - **Jue 05 feb, `21:01–21:16`:** caída de −38.7% (`4.86M → 2.98M`).
  - **Lun 02 feb:** depresión de −13% a −22% durante todo el día (consistente con el festivo mexicano del *Día de la Constitución*).

## Instalación y ejecución local

1. **Instalar las dependencias**
   ```bash
   npm install
   ```

2. **Configurar la API key de Groq**
   Copia `.env.example` a `.env.local` y agrega tu clave:
   ```env
   GROQ_API_KEY=gsk_your_api_key_here
   GROQ_MODEL=openai/gpt-oss-120b
   ```

3. **(Opcional) Volver a preparar los datos desde `raw_data/`**
   Los archivos `data/*.json` ya vienen precalculados; para regenerarlos desde `raw_data/`:
   ```bash
   npm run prepare-data
   ```

4. **Ejecutar las pruebas unitarias**
   ```bash
   npm test
   ```

5. **Iniciar el servidor de desarrollo**
   ```bash
   npm run dev
   ```
   Abre [http://localhost:3000](http://localhost:3000).

## Despliegue en Vercel

1. Sube el repositorio a GitHub (`.env*` y `raw_data/` están en `.gitignore`; los archivos compactos `data/*.json` sí se incluyen en el repositorio).
2. Importa el repositorio en Vercel.
3. Agrega `GROQ_API_KEY` (y opcionalmente `GROQ_MODEL`) en Vercel Project Settings → Environment Variables.
4. Despliega.

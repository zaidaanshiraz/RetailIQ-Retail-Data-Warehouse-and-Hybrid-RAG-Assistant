# RetailIQ — Frontend & Hybrid RAG API

**Author:** Mohammed Zaidaan Shiraz

Next.js 16 presentation and Hybrid RAG API layer for the PostgreSQL 16 + `pgvector` Retail Data Warehouse.

## Architecture

```text
PostgreSQL 16 (marts.* Star Schema + pgvector HNSW/GIN)
        -> Next.js App Router APIs (/api/overview..time, /api/ai/copilot, /api/ai/insights)
        -> React 19 Executive Command Center UI
        -> Docker Standalone / Vercel
```

The browser never connects to PostgreSQL directly. Analytical routes query `marts.*`, and AI Copilot queries pass through a read-only SQL sanitizer plus `BEGIN TRANSACTION READ ONLY` with a 5-second timeout.

## Pages

- `/dashboard` — Executive overview with live Year & Market filters
- `/dashboard/copilot` — Hybrid Agentic RAG Workbench (Text-to-SQL + `pgvector` RRF + SQL Inspector)
- `/dashboard/insights` — Live AI Insights & Margin-Bleed Anomaly Radar
- `/dashboard/sales` — Sales trends, market mix, order priority
- `/dashboard/customers` — Top customers, segment mix, regional performance
- `/dashboard/products` — Category, sub-category, margin, and flagship SKUs
- `/dashboard/time` — Annual, quarterly, monthly, and seasonality heatmap

## API Routes

- `/api/health`
- `/api/overview`
- `/api/sales`
- `/api/customers`
- `/api/products`
- `/api/time`
- `/api/categories`
- `/api/regions`
- `/api/ai/copilot` (`POST` & `GET`)
- `/api/ai/insights`

## Local Development

Create `.env.local`:

```bash
DATABASE_URL=your_postgres_connection_string
# Add any 1 or more AI providers (automatic failover: Gemini -> Groq -> OpenRouter/OpenAI -> Ollama)
GEMINI_API_KEY=your_gemini_api_key
GROQ_API_KEY=your_groq_api_key
OPENROUTER_API_KEY=your_openrouter_api_key
OLLAMA_BASE_URL=http://localhost:11434
```

Install dependencies and run:

```bash
npm install
npm run dev
```

Open `http://localhost:3000/dashboard`.

## Verification

```bash
npm run lint
npm run build
```

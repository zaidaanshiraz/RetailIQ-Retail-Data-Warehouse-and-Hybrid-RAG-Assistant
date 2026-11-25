# RetailIQ — Retail Data Warehouse & Hybrid RAG Analytics Platform

**Author:** Mohammed Zaidaan Shiraz

An end-to-end **Retail Data Warehouse + Hybrid Agentic RAG** platform built on the Global Superstore dataset (**51,290 order lines**, **$12.64M reconciled revenue**, 2011–2014).

It combines a Kimball **PostgreSQL 16 star schema**, **pgvector HNSW + Full-Text Reciprocal Rank Fusion (RRF)** semantic retrieval, a **guardrailed read-only Text-to-SQL** engine backed by a **Multi-Provider AI Fail-Safe Router (Gemini → Groq → OpenRouter / OpenAI-Compatible → Local Ollama → Deterministic SQL+RRF)**, a redesigned **Next.js 16 Executive Command Center**, and one-command **Docker Compose** orchestration.

---

## System Architecture

```mermaid
flowchart LR
    CSV["Global Superstore CSV\n(51,290 Order Lines)"] --> ETL["Containerized Python ETL\n(raw → staging → marts → pgvector)"]
    ETL --> PG[("PostgreSQL 16 + pgvector\nmarts.* Star Schema\n+ knowledge_documents (HNSW + GIN)")]

    User["Executive / Analyst\n(Next.js 16 Command Center)"] --> API["Next.js App Router APIs\n(/api/overview..time, /api/ai/*)"]

    API --> Failover["Multi-Provider AI Fail-Safe Router\n1. Gemini 2.5 Flash\n2. Groq (Llama 3.3 70B)\n3. OpenRouter / OpenAI-Compatible\n4. Local Ollama → SQL+RRF Fallback"]

    Failover -->|"Exact KPIs & SQL Math"| Guard["Read-Only SQL Guardrail\n(marts.* allowlist + BEGIN READ ONLY\n+ 5s timeout + 1x self-correction)"]
    Failover -->|"Semantic Narratives"| RRF["Hybrid RRF Retrieval\n(pgvector HNSW Cosine +\nPostgreSQL FTS tsvector)"]

    Guard --> PG
    RRF --> PG

    PG --> Synth["Grounded Answer Synthesizer\n(Narrative + Citations + Failover Trace\n+ Auto-Rendered Recharts Spec)"]
    Synth --> User
```

---

## Key Capabilities & Upgrades

### 1. Hybrid Agentic RAG Copilot (`/dashboard/copilot` + Global Slide-Over Drawer)
- **Why Hybrid RAG instead of pure Vector RAG?** Standard vector embeddings fail on exact arithmetic (*"What was APAC's 2014 profit margin?"*). RetailIQ pairs **Guardrailed Text-to-SQL** for exact aggregations with **PostgreSQL `pgvector` HNSW + Full-Text Search (RRF)** over 100+ warehouse entity profiles (product margin diagnostics, regional briefs, VIP customer cohorts, and KPI glossary).
- **Multi-Provider Fail-Safe AI Engine (`lib/rag/llm-router.ts`):**
  1. **Tier 1 — Google Gemini** (`gemini-2.5-flash`)
  2. **Tier 2 — Groq Cloud** (`llama-3.3-70b-versatile`) — automatic failover if Gemini credits/quota (`429`) run out
  3. **Tier 3 — OpenRouter / OpenAI-Compatible API** (`OPENROUTER_API_KEY` or `OPENAI_API_KEY` / custom `OPENAI_BASE_URL`)
  4. **Tier 4 — Local Ollama** (`OLLAMA_BASE_URL`, e.g. `llama3.2` / `qwen2.5`) for 100% offline/free inference
  5. **Tier 5 — Zero-Crash Deterministic Fallback** — still executes real SQL + `pgvector` RRF search even if all cloud/local LLMs are offline!
  - Every response includes a live **`providerUsed`** badge and **`failoverTrace`** panel so interviewers can inspect failover behavior transparently.
- **Defense-in-Depth SQL Security:**
  1. Static sanitizer blocks DDL/DML (`INSERT`, `UPDATE`, `DELETE`, `DROP`, `COPY`, `PG_SLEEP`), stacked queries, comments, and any schema outside `marts.*`.
  2. Executes inside `BEGIN TRANSACTION READ ONLY` with `SET LOCAL statement_timeout = '5000ms'`.
  3. Automatic `LIMIT 50` clamp + **1-shot LLM self-correction loop** if a PostgreSQL syntax/column error occurs.
- **Full Auditability:** Every Copilot query logs its route, provider/model used, executed SQL, row count, vector doc count, and latency into `marts.ai_query_logs`.

### 2. Live AI Insights & Margin-Bleed Radar (`/dashboard/insights`)
- Queries `marts.fact_sales` live to detect **negative-margin sub-categories**, the **discount elasticity cliff** (showing profit collapsing past 20% discount), **worst loss-making SKUs**, and **4-year market growth leaders**, synthesized via the same multi-provider fail-safe router.

### 3. Redesigned Executive Command Center UI
- Modern dark/obsidian BI interface built with **Next.js 16, React 19, TypeScript, Tailwind CSS v4, Lucide Icons, and Recharts**.
- **Live Slice Filters** on Executive Overview (Year `2011–2014` & Global Market `APAC / EU / US / LATAM / Africa / EMEA / Canada`).
- **Contextual "Explain" AI Buttons** on every chart card across all pages to open the AI Copilot drawer pre-loaded with that chart's analytical context.

### 4. Reproducible Medallion Star Schema (`raw` → `staging` → `marts`)
- Preserves the full SQL data warehouse pipeline (`sql/schema`, `sql/staging`, `sql/marts`, `sql/validation`, `sql/dashboard`) plus `sql/rag/11_pgvector_knowledge.sql`.
- Automated data quality assertions verify **51,290 fact rows**, **$12,642,905 reconciled revenue**, and **0 orphan surrogate keys**.

---

## One-Command Docker Deployment

```bash
# 1. Copy environment template and add any combination of AI keys (Gemini, Groq, OpenRouter, or Ollama)
cp .env.example .env

# 2. Launch PostgreSQL+pgvector, automated ETL + embeddings, and Next.js production server
docker compose up --build
```

What happens automatically:
1. **`retailiq-postgres`** boots `pgvector/pgvector:pg16` and passes `pg_isready` healthchecks.
2. **`retailiq-etl`** idempotently loads all 51,290 CSV rows via `COPY`, runs `sql/01..11`, verifies data quality checks, and populates `marts.knowledge_documents` with 768-dim embeddings + HNSW & GIN indexes.
3. **`retailiq-web`** starts the multi-stage Next.js `standalone` production server at **[http://localhost:3000](http://localhost:3000)**.

---

## Local Development (Without Docker)

```bash
# 1. Run ETL + pgvector indexing against any PostgreSQL 16+ database (e.g., Neon with pgvector)
pip install -r etl/requirements.txt
python etl/run_pipeline.py

# 2. Start Next.js frontend
cd app/frontend
npm install
npm run dev
```

---

## API Reference

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/health` | `GET` | Warehouse row count, `pgvector` doc count, and active AI failover chain |
| `/api/overview?year=&market=` | `GET` | Executive KPIs, revenue/profit trends, regions, and categories with live slicing |
| `/api/sales` | `GET` | Monthly/annual trends, market mix, and order-priority breakdown |
| `/api/customers` | `GET` | Top 15 customers, segment share, and margin quality |
| `/api/products` | `GET` | Category/sub-category revenue, margins, and top 10 products |
| `/api/time` | `GET` | Annual, quarterly, monthly trends, and seasonality heatmap |
| `/api/ai/copilot` | `POST` | Hybrid RAG query (Text-to-SQL + `pgvector` RRF + failover trace + chart spec + citations) |
| `/api/ai/copilot` | `GET` | RAG index telemetry, active AI providers, & recent `marts.ai_query_logs` |
| `/api/ai/insights` | `GET` | Live margin-bleed alerts, discount elasticity cliff, and multi-provider AI executive brief |

---

## Cloud Deployment (Neon + Vercel / Render)

1. Provision a free **Neon PostgreSQL 16** database (supports `pgvector` out of the box).
2. Run `DATABASE_URL=<neon-url> GEMINI_API_KEY=<key> python etl/run_pipeline.py` once to populate the star schema and `pgvector` knowledge index.
3. Deploy `app/frontend` to **Vercel** (or deploy `app/frontend/Dockerfile` on **Render**), setting `DATABASE_URL` plus any combination of `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `OPENAI_API_KEY`.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Warehouse & Vector DB | PostgreSQL 16 + `pgvector` (HNSW Cosine + GIN Full-Text RRF) |
| ETL & Data Quality | Python 3.11, `psycopg2`, SQL Star Schema (`raw` → `staging` → `marts`) |
| Generative AI / Fail-Safe RAG | Multi-Provider Router: Google Gemini (`@google/genai`), Groq (Llama 3.3), OpenRouter / OpenAI-Compatible, Local Ollama |
| Web & API Layer | Next.js 16 (App Router, Standalone), React 19, TypeScript |
| UI & Visualization | Tailwind CSS v4, Recharts 3, Lucide React |
| Containerization | Multi-stage Dockerfiles + Docker Compose |

---

## Author

**Mohammed Zaidaan Shiraz**  
Retail Data Engineering, Applied AI & Hybrid RAG Analytics

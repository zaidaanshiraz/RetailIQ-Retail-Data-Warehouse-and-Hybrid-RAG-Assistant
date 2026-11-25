-- RAG & SEMANTIC KNOWLEDGE LAYER (PostgreSQL + pgvector)
-- Enables vector similarity search + PostgreSQL full-text search (Hybrid RRF)
-- directly inside the existing Retail Data Warehouse database.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE SCHEMA IF NOT EXISTS marts;

CREATE TABLE IF NOT EXISTS marts.knowledge_documents (
    doc_id TEXT PRIMARY KEY,
    doc_type TEXT NOT NULL,           -- kpi_glossary | annual_summary | region_brief | subcategory_summary | product_profile | customer_rfm
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    embedding vector(768),
    search_tsv tsvector GENERATED ALWAYS AS (
        to_tsvector('english', COALESCE(title, '') || ' ' || COALESCE(content, ''))
    ) STORED,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- HNSW cosine distance index for fast approximate nearest neighbor search
CREATE INDEX IF NOT EXISTS idx_knowledge_docs_embedding_hnsw
    ON marts.knowledge_documents
    USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

-- GIN index for lexical BM25-style full-text ranking (used in Hybrid RRF)
CREATE INDEX IF NOT EXISTS idx_knowledge_docs_tsv
    ON marts.knowledge_documents
    USING GIN (search_tsv);

-- Metadata index for filtered RAG retrieval (e.g., by doc_type)
CREATE INDEX IF NOT EXISTS idx_knowledge_docs_type
    ON marts.knowledge_documents (doc_type);

-- Audit table to track AI Copilot queries, generated SQL, latency, and retrieval path
CREATE TABLE IF NOT EXISTS marts.ai_query_logs (
    id SERIAL PRIMARY KEY,
    question TEXT NOT NULL,
    route TEXT NOT NULL,              -- HYBRID | TEXT_TO_SQL | VECTOR_RAG | FALLBACK
    generated_sql TEXT,
    sql_row_count INTEGER DEFAULT 0,
    vector_doc_count INTEGER DEFAULT 0,
    latency_ms DOUBLE PRECISION NOT NULL,
    model_used TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

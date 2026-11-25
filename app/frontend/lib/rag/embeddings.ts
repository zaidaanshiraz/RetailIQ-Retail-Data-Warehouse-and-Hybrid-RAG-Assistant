import crypto from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { pool } from "@/lib/db";

const EMBEDDING_DIM = 768;

export type RetrievedDoc = {
  doc_id: string;
  doc_type: string;
  title: string;
  content: string;
  metadata: Record<string, unknown>;
  vector_score: number;
  lexical_score: number;
  rrf_score: number;
};

/**
 * Deterministic 768-dim token hash embedding (matches etl/run_pipeline.py).
 * Ensures pgvector cosine retrieval never breaks when GEMINI_API_KEY is absent.
 */
export function localHashEmbedding(text: string): number[] {
  const vec = new Float64Array(EMBEDDING_DIM);
  const tokens = text.toLowerCase().match(/[a-z0-9_]+/g) ?? [];
  if (tokens.length === 0) return Array.from(vec);

  for (const tok of tokens) {
    const digest = crypto.createHash("sha256").update(tok, "utf8").digest();
    for (let i = 0; i < 4; i++) {
      const idx = digest.readUInt16LE(i * 4) % EMBEDDING_DIM;
      const sign = (digest[i * 4 + 2] & 1) === 0 ? 1 : -1;
      vec[idx] += sign;
    }
  }

  let norm = 0;
  for (let i = 0; i < EMBEDDING_DIM; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;

  return Array.from(vec, (v) => Number((v / norm).toFixed(6)));
}

export async function embedQueryText(text: string): Promise<{ vector: number[]; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    return { vector: localHashEmbedding(text), model: "local-hash-768" };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const preferredModel = process.env.GEMINI_EMBEDDING_MODEL || "text-embedding-004";
    try {
      const resp = await ai.models.embedContent({
        model: preferredModel,
        contents: text,
        config: { outputDimensionality: EMBEDDING_DIM },
      });
      const values = resp.embeddings?.[0]?.values;
      if (values && values.length === EMBEDDING_DIM) {
        return { vector: values, model: preferredModel };
      }
    } catch {
      const resp = await ai.models.embedContent({
        model: "gemini-embedding-001",
        contents: text,
        config: { outputDimensionality: EMBEDDING_DIM },
      });
      const values = resp.embeddings?.[0]?.values;
      if (values && values.length === EMBEDDING_DIM) {
        return { vector: values, model: "gemini-embedding-001" };
      }
    }
  } catch (err) {
    console.warn("[RAG] Gemini embedding fallback triggered:", err);
  }

  return { vector: localHashEmbedding(text), model: "local-hash-768" };
}

/**
 * Hybrid Reciprocal Rank Fusion (RRF) inside PostgreSQL:
 * Combines pgvector HNSW cosine similarity + PostgreSQL full-text search (GIN tsvector).
 */
export async function retrieveKnowledgeDocs(
  query: string,
  topK = 5,
): Promise<{ docs: RetrievedDoc[]; embeddingModel: string }> {
  const { vector, model } = await embedQueryText(query);
  const vecLiteral = `[${vector.join(",")}]`;

  try {
    const result = await pool.query<RetrievedDoc>(
      `
      WITH vec_rank AS (
        SELECT
          doc_id,
          1 - (embedding <=> $1::vector) AS vector_score,
          ROW_NUMBER() OVER (ORDER BY embedding <=> $1::vector ASC) AS v_rank
        FROM marts.knowledge_documents
        WHERE embedding IS NOT NULL
        ORDER BY embedding <=> $1::vector ASC
        LIMIT 15
      ),
      fts_rank AS (
        SELECT
          doc_id,
          ts_rank_cd(search_tsv, websearch_to_tsquery('english', $2)) AS lexical_score,
          ROW_NUMBER() OVER (
            ORDER BY ts_rank_cd(search_tsv, websearch_to_tsquery('english', $2)) DESC
          ) AS f_rank
        FROM marts.knowledge_documents
        WHERE search_tsv @@ websearch_to_tsquery('english', $2)
        LIMIT 15
      ),
      fused AS (
        SELECT
          COALESCE(v.doc_id, f.doc_id) AS doc_id,
          COALESCE(v.vector_score, 0)::float AS vector_score,
          COALESCE(f.lexical_score, 0)::float AS lexical_score,
          (
            COALESCE(1.0 / (60 + v.v_rank), 0) +
            COALESCE(1.0 / (60 + f.f_rank), 0)
          )::float AS rrf_score
        FROM vec_rank v
        FULL OUTER JOIN fts_rank f ON v.doc_id = f.doc_id
      )
      SELECT
        kd.doc_id,
        kd.doc_type,
        kd.title,
        kd.content,
        kd.metadata,
        fused.vector_score,
        fused.lexical_score,
        fused.rrf_score
      FROM fused
      JOIN marts.knowledge_documents kd ON kd.doc_id = fused.doc_id
      ORDER BY fused.rrf_score DESC
      LIMIT $3;
      `,
      [vecLiteral, query, topK],
    );

    return { docs: result.rows, embeddingModel: model };
  } catch (err) {
    console.warn("[RAG] Vector knowledge table unavailable or empty:", err);
    return { docs: [], embeddingModel: model };
  }
}

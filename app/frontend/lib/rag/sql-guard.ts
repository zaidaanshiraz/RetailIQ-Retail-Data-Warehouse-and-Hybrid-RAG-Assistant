import { pool } from "@/lib/db";

const FORBIDDEN_KEYWORDS = [
  "INSERT",
  "UPDATE",
  "DELETE",
  "DROP",
  "ALTER",
  "TRUNCATE",
  "CREATE",
  "GRANT",
  "REVOKE",
  "COPY",
  "EXECUTE",
  "CALL",
  "VACUUM",
  "ANALYZE",
  "SET",
  "PG_SLEEP",
  "PG_READ_FILE",
  "PG_TERMINATE_BACKEND",
  "INFORMATION_SCHEMA",
  "PG_CATALOG",
];

const FORBIDDEN_SCHEMAS = /\b(raw|staging|pg_catalog|information_schema)\s*\./i;

export type SafeSqlResult = {
  sql: string;
  rows: Record<string, unknown>[];
  columns: string[];
  rowCount: number;
  executionMs: number;
};

/**
 * Validates LLM-generated SQL before execution (Defense Layer 1).
 * Only single read-only SELECT / WITH queries against `marts.*` are permitted.
 */
export function validateAndSanitizeSql(rawSql: string): string {
  let cleaned = rawSql
    .trim()
    .replace(/^```(?:sql)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  // Strip a single trailing semicolon if present
  cleaned = cleaned.replace(/;\s*$/, "").trim();

  if (!cleaned) {
    throw new Error("Empty SQL query generated.");
  }

  // Reject stacked statements or SQL comments that might mask payloads
  if (cleaned.includes(";")) {
    throw new Error("Guardrail blocked query: multiple SQL statements are not allowed.");
  }

  if (/(--|\/\*|\*\/)/.test(cleaned)) {
    throw new Error("Guardrail blocked query: inline SQL comments are not permitted.");
  }

  // Must begin with SELECT or WITH
  if (!/^(SELECT|WITH)\b/i.test(cleaned)) {
    throw new Error("Guardrail blocked query: only SELECT / CTE queries are allowed.");
  }

  // Reject any forbidden DDL/DML/system keyword as a whole word
  const upper = cleaned.toUpperCase();
  for (const kw of FORBIDDEN_KEYWORDS) {
    const pattern = new RegExp(`\\b${kw}\\b`, "i");
    if (pattern.test(upper)) {
      throw new Error(`Guardrail blocked query: forbidden keyword '${kw}' detected.`);
    }
  }

  // Enforce marts schema boundary (never expose raw/staging/system tables)
  if (FORBIDDEN_SCHEMAS.test(cleaned)) {
    throw new Error("Guardrail blocked query: only the `marts` analytical schema is accessible.");
  }

  if (!/\bmarts\./i.test(cleaned)) {
    throw new Error("Guardrail blocked query: query must target qualified `marts.*` views or tables.");
  }

  // Clamp result size to protect API memory and UI rendering
  if (!/\bLIMIT\s+\d+\b/i.test(cleaned)) {
    cleaned = `${cleaned}\nLIMIT 50`;
  }

  return cleaned;
}

/**
 * Executes a validated SQL query inside a PostgreSQL READ ONLY transaction
 * with a strict 5-second statement timeout (Defense Layer 2).
 */
export async function executeReadOnlySql(rawSql: string): Promise<SafeSqlResult> {
  const safeSql = validateAndSanitizeSql(rawSql);
  const client = await pool.connect();
  const start = performance.now();

  try {
    await client.query("BEGIN TRANSACTION READ ONLY");
    await client.query("SET LOCAL statement_timeout = '5000ms'");
    const result = await client.query(safeSql);
    await client.query("COMMIT");

    const executionMs = Math.round(performance.now() - start);
    const columns = result.fields.map((f) => f.name);
    return {
      sql: safeSql,
      rows: result.rows as Record<string, unknown>[],
      columns,
      rowCount: result.rows.length,
      executionMs,
    };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

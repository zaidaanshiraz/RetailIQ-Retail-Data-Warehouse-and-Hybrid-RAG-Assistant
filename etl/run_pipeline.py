"""
Automated, Idempotent Retail Data Warehouse + pgvector RAG ETL Pipeline.

Stages:
  1. Wait for PostgreSQL + pgvector readiness
  2. Build schemas & load 51,290 Superstore rows into raw.orders (fast COPY)
  3. Execute SQL transformations: staging -> star schema -> dashboard views
  4. Run data quality reconciliation assertions
  5. Initialize pgvector knowledge_documents table & generate grounded warehouse
     documents + 768-dim Gemini embeddings (with deterministic local fallback)

Usage:
  python etl/run_pipeline.py            # idempotent (skips warehouse rebuild if already loaded)
  python etl/run_pipeline.py --force    # full rebuild + re-embed
  python etl/run_pipeline.py --rag-only # refresh pgvector embeddings only
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import sys
import time
from pathlib import Path
from typing import Any

import psycopg2
from psycopg2.extras import Json
from dotenv import load_dotenv

load_dotenv()

ROOT_DIR = Path(__file__).resolve().parent.parent
CSV_PATH = ROOT_DIR / "data" / "raw" / "SuperStoreOrders - SuperStoreOrders.csv"
SQL_DIR = ROOT_DIR / "sql"

EMBEDDING_DIM = 768


def get_db_connection(retries: int = 30, delay: float = 2.0):
    db_url = os.getenv("DATABASE_URL")
    if not db_url:
        raise RuntimeError("DATABASE_URL environment variable is required.")

    for attempt in range(1, retries + 1):
        try:
            conn = psycopg2.connect(db_url)
            conn.autocommit = False
            return conn
        except Exception as exc:
            print(f"[ETL] Waiting for PostgreSQL ({attempt}/{retries}): {exc}")
            time.sleep(delay)
    raise RuntimeError("Could not connect to PostgreSQL after retries.")


def exec_sql_file(cur, path: Path) -> None:
    sql_text = path.read_text(encoding="utf-8")
    cur.execute(sql_text)
    print(f"[ETL] Executed {path.relative_to(ROOT_DIR)}")


def warehouse_already_loaded(cur) -> bool:
    cur.execute(
        """
        SELECT EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'marts' AND table_name = 'fact_sales'
        );
        """
    )
    if not cur.fetchone()[0]:
        return False
    cur.execute("SELECT COUNT(*) FROM marts.fact_sales;")
    count = cur.fetchone()[0]
    return count >= 50000


def load_warehouse(conn, force: bool = False) -> None:
    with conn.cursor() as cur:
        if not force and warehouse_already_loaded(cur):
            print("[ETL] Warehouse already loaded (>= 50k rows in marts.fact_sales). Skipping core ETL.")
            return

        print("[ETL] Starting full Retail Data Warehouse build...")
        cur.execute("DROP SCHEMA IF EXISTS raw CASCADE;")
        cur.execute("DROP SCHEMA IF EXISTS staging CASCADE;")
        cur.execute("DROP SCHEMA IF EXISTS marts CASCADE;")
        cur.execute("CREATE SCHEMA raw;")
        cur.execute("CREATE SCHEMA staging;")
        cur.execute("CREATE SCHEMA marts;")

        exec_sql_file(cur, SQL_DIR / "schema" / "01_raw_schema.sql")
        exec_sql_file(cur, SQL_DIR / "schema" / "02_staging_schema.sql")

        if not CSV_PATH.exists():
            raise FileNotFoundError(f"Source CSV not found at {CSV_PATH}")

        print(f"[ETL] Bulk loading {CSV_PATH.name} into raw.orders via COPY...")
        with CSV_PATH.open("r", encoding="utf-8-sig") as f:
            cur.copy_expert(
                "COPY raw.orders FROM STDIN WITH (FORMAT csv, HEADER true)",
                f,
            )

        exec_sql_file(cur, SQL_DIR / "staging" / "03_raw_to_staging.sql")
        exec_sql_file(cur, SQL_DIR / "staging" / "04_duplicate_removal.sql")
        exec_sql_file(cur, SQL_DIR / "marts" / "06_star_schema.sql")
        exec_sql_file(cur, SQL_DIR / "marts" / "07_load_dimensions.sql")
        exec_sql_file(cur, SQL_DIR / "marts" / "08_load_fact_sales.sql")
        exec_sql_file(cur, SQL_DIR / "dashboard" / "10_dashboard_views.sql")

        # Data quality assertions (mirrors sql/validation/09_data_quality_checks.sql)
        cur.execute("SELECT COUNT(*) FROM staging.orders_clean;")
        staging_count = cur.fetchone()[0]
        cur.execute("SELECT COUNT(*), ROUND(SUM(revenue)::numeric, 2) FROM marts.fact_sales;")
        fact_count, fact_rev = cur.fetchone()
        cur.execute(
            """
            SELECT COUNT(*) FROM marts.fact_sales
            WHERE customer_key IS NULL OR product_key IS NULL
               OR geography_key IS NULL OR date_id IS NULL;
            """
        )
        orphans = cur.fetchone()[0]

        if staging_count != fact_count or orphans != 0:
            raise RuntimeError(
                f"DQ validation failed: staging={staging_count}, fact={fact_count}, orphans={orphans}"
            )
        print(
            f"[ETL] Data quality checks PASSED: {fact_count:,} fact rows | "
            f"${fact_rev:,.2f} reconciled revenue | 0 orphan keys"
        )
    conn.commit()


# ---------------------------------------------------------------------------
# RAG Knowledge Document Builder + Embeddings
# ---------------------------------------------------------------------------

def deterministic_fallback_embedding(text: str, dim: int = EMBEDDING_DIM) -> list[float]:
    """
    Deterministic token-hashed projection into R^768 (unit normalized).
    Used seamlessly when GEMINI_API_KEY is absent or rate-limited so pgvector
    HNSW search works offline while Lexical RRF ensures high recall.
    """
    vec = [0.0] * dim
    tokens = re.findall(r"[a-z0-9_]+", text.lower())
    if not tokens:
        return vec
    for tok in tokens:
        digest = hashlib.sha256(tok.encode("utf-8")).digest()
        for i in range(4):
            idx = int.from_bytes(digest[i * 4 : i * 4 + 2], "little") % dim
            sign = 1.0 if (digest[i * 4 + 2] & 1) == 0 else -1.0
            vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 6) for v in vec]


def generate_embeddings(texts: list[str]) -> tuple[list[list[float]], str]:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "your_gemini_api_key_here":
        print("[RAG] GEMINI_API_KEY not set — using deterministic local 768-d fallback embeddings.")
        return [deterministic_fallback_embedding(t) for t in texts], "local-hash-768"

    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=api_key)
        model_name = os.getenv("GEMINI_EMBEDDING_MODEL", "text-embedding-004")
        embeddings: list[list[float]] = []
        batch_size = 50

        for start in range(0, len(texts), batch_size):
            batch = texts[start : start + batch_size]
            try:
                resp = client.models.embed_content(
                    model=model_name,
                    contents=batch,
                    config=types.EmbedContentConfig(output_dimensionality=EMBEDDING_DIM),
                )
            except Exception:
                # Fallback to gemini-embedding-001 if text-embedding-004 is unavailable
                model_name = "gemini-embedding-001"
                resp = client.models.embed_content(
                    model=model_name,
                    contents=batch,
                    config=types.EmbedContentConfig(output_dimensionality=EMBEDDING_DIM),
                )
            for emb in resp.embeddings:
                embeddings.append(list(emb.values))

        print(f"[RAG] Generated {len(embeddings)} embeddings via Gemini ({model_name}).")
        return embeddings, model_name
    except Exception as exc:
        print(f"[RAG] Gemini embedding error ({exc}) — falling back to local 768-d embeddings.")
        return [deterministic_fallback_embedding(t) for t in texts], "local-hash-768"


def build_knowledge_documents(cur) -> list[dict[str, Any]]:
    docs: list[dict[str, Any]] = []

    # 1. Business & Schema Glossary documents (helps RAG understand retail KPI definitions)
    glossary = [
        (
            "glossary-kpi-definitions",
            "Retail Warehouse KPI & Profit Margin Definitions",
            (
                "The Retail Data Warehouse tracks 51,290 Global Superstore order lines from 2011 to 2014 "
                "across 7 global markets (APAC, EU, US, LATAM, Africa, EMEA, Canada). "
                "Profit Margin is defined as SUM(profit) / NULLIF(SUM(revenue), 0) * 100. "
                "Average Order Value (AOV) in dashboard views is SUM(revenue) / COUNT(order lines). "
                "Discount is stored as a decimal ratio (e.g., 0.20 = 20% discount). "
                "Heavy discounting (>20%) is a primary driver of negative profit / margin erosion in Furniture (especially Tables) and certain Office Supplies."
            ),
            {"domain": "glossary", "tables": ["marts.fact_sales", "marts.vw_sales_overview"]},
        ),
        (
            "glossary-star-schema",
            "Star Schema Architecture & Analytical Views",
            (
                "Dimensional model in schema `marts`: fact_sales (grain: one row per order line) joins 1:1 "
                "to dim_customers (customer_name, segment), dim_products (product_id, product_name, category, sub_category), "
                "dim_geography (state, country, region, market), and dim_date (full_date, day, month, year, quarter). "
                "Pre-aggregated views: vw_sales_overview, vw_customer_analytics, vw_product_analytics, vw_time_analysis."
            ),
            {"domain": "architecture"},
        ),
    ]
    for doc_id, title, content, meta in glossary:
        docs.append({"doc_id": doc_id, "doc_type": "kpi_glossary", "title": title, "content": content, "metadata": meta})

    # 2. Annual & Seasonality Summaries
    cur.execute(
        """
        SELECT year,
               ROUND(SUM(total_revenue)::numeric, 2) AS rev,
               ROUND(SUM(total_profit)::numeric, 2) AS prof,
               SUM(total_orders) AS orders,
               ROUND((SUM(total_profit) / NULLIF(SUM(total_revenue), 0) * 100)::numeric, 2) AS margin
        FROM marts.vw_time_analysis
        GROUP BY year
        ORDER BY year;
        """
    )
    for year, rev, prof, orders, margin in cur.fetchall():
        docs.append(
            {
                "doc_id": f"annual-{year}",
                "doc_type": "annual_summary",
                "title": f"Annual Performance Summary — {year}",
                "content": (
                    f"In {year}, global retail revenue reached ${rev:,.2f} with total profit of ${prof:,.2f} "
                    f"(profit margin {margin}%) across {orders:,} order lines."
                ),
                "metadata": {"year": int(year), "revenue": float(rev), "profit": float(prof), "margin_pct": float(margin)},
            }
        )

    # 3. Market & Region Performance Briefs
    cur.execute(
        """
        SELECT dg.market, dg.region,
               ROUND(SUM(fs.revenue)::numeric, 2) AS rev,
               ROUND(SUM(fs.profit)::numeric, 2) AS prof,
               ROUND((SUM(fs.profit) / NULLIF(SUM(fs.revenue), 0) * 100)::numeric, 2) AS margin,
               ROUND((AVG(fs.discount) * 100)::numeric, 2) AS avg_disc,
               COUNT(*) AS orders
        FROM marts.fact_sales fs
        JOIN marts.dim_geography dg ON fs.geography_key = dg.geography_key
        GROUP BY dg.market, dg.region
        ORDER BY rev DESC;
        """
    )
    for market, region, rev, prof, margin, avg_disc, orders in cur.fetchall():
        risk_note = (
            "This region shows thin or negative profitability driven by elevated average discounting."
            if float(margin) < 8.0
            else "This region maintains healthy profit margins and strong order volume."
        )
        slug = re.sub(r"[^a-z0-9]+", "-", f"{market}-{region}".lower()).strip("-")
        docs.append(
            {
                "doc_id": f"region-{slug}",
                "doc_type": "region_brief",
                "title": f"Regional Brief: {region} ({market} Market)",
                "content": (
                    f"Region {region} in the {market} market generated ${rev:,.2f} in revenue and ${prof:,.2f} in profit "
                    f"({margin}% margin) across {orders:,} order lines, with an average discount of {avg_disc}%. {risk_note}"
                ),
                "metadata": {
                    "market": market,
                    "region": region,
                    "revenue": float(rev),
                    "profit": float(prof),
                    "margin_pct": float(margin),
                    "avg_discount_pct": float(avg_disc),
                },
            }
        )

    # 4. Sub-Category Margin & Discount Diagnostics
    cur.execute(
        """
        SELECT dp.category, dp.sub_category,
               ROUND(SUM(fs.revenue)::numeric, 2) AS rev,
               ROUND(SUM(fs.profit)::numeric, 2) AS prof,
               ROUND((SUM(fs.profit) / NULLIF(SUM(fs.revenue), 0) * 100)::numeric, 2) AS margin,
               ROUND((AVG(fs.discount) * 100)::numeric, 2) AS avg_disc,
               SUM(fs.quantity) AS units
        FROM marts.fact_sales fs
        JOIN marts.dim_products dp ON fs.product_key = dp.product_key
        GROUP BY dp.category, dp.sub_category
        ORDER BY rev DESC;
        """
    )
    for cat, subcat, rev, prof, margin, avg_disc, units in cur.fetchall():
        status = (
            "LOSS-MAKING / MARGIN BLEED ALERT"
            if float(prof) < 0
            else ("THIN MARGIN WATCH" if float(margin) < 8 else "HIGH-PERFORMING MARGIN")
        )
        slug = re.sub(r"[^a-z0-9]+", "-", f"{cat}-{subcat}".lower()).strip("-")
        docs.append(
            {
                "doc_id": f"subcat-{slug}",
                "doc_type": "subcategory_summary",
                "title": f"Sub-Category Diagnostics: {subcat} ({cat})",
                "content": (
                    f"[{status}] Sub-category {subcat} under {cat} delivered ${rev:,.2f} revenue, ${prof:,.2f} profit "
                    f"({margin}% profit margin), {units:,} units sold, and {avg_disc}% average discount."
                ),
                "metadata": {
                    "category": cat,
                    "sub_category": subcat,
                    "revenue": float(rev),
                    "profit": float(prof),
                    "margin_pct": float(margin),
                    "avg_discount_pct": float(avg_disc),
                    "status": status,
                },
            }
        )

    # 5. Top 40 Products by Revenue + Bottom 25 Loss-Making Products (for semantic root-cause RAG)
    cur.execute(
        """
        WITH prod_stats AS (
            SELECT dp.product_id, dp.product_name, dp.category, dp.sub_category,
                   ROUND(SUM(fs.revenue)::numeric, 2) AS rev,
                   ROUND(SUM(fs.profit)::numeric, 2) AS prof,
                   ROUND((SUM(fs.profit) / NULLIF(SUM(fs.revenue), 0) * 100)::numeric, 2) AS margin,
                   ROUND((AVG(fs.discount) * 100)::numeric, 2) AS avg_disc,
                   SUM(fs.quantity) AS units
            FROM marts.fact_sales fs
            JOIN marts.dim_products dp ON fs.product_key = dp.product_key
            GROUP BY dp.product_id, dp.product_name, dp.category, dp.sub_category
        ),
        top_rev AS (SELECT *, 'top_revenue' AS cohort FROM prod_stats ORDER BY rev DESC LIMIT 40),
        worst_prof AS (SELECT *, 'loss_leader' AS cohort FROM prod_stats ORDER BY prof ASC LIMIT 25)
        SELECT DISTINCT ON (product_id) product_id, product_name, category, sub_category,
               rev, prof, margin, avg_disc, units, cohort
        FROM (SELECT * FROM top_rev UNION ALL SELECT * FROM worst_prof) t;
        """
    )
    for pid, pname, cat, subcat, rev, prof, margin, avg_disc, units, cohort in cur.fetchall():
        label = "Margin Erosion / Loss-Making Product" if float(prof) < 0 else "Top Revenue Flagship Product"
        docs.append(
            {
                "doc_id": f"prod-{pid}",
                "doc_type": "product_profile",
                "title": f"{label}: {pname}",
                "content": (
                    f"Product '{pname}' (ID: {pid}, {cat} > {subcat}) recorded ${rev:,.2f} in total revenue, "
                    f"${prof:,.2f} in profit ({margin}% margin), {units:,} units sold, and an average discount of {avg_disc}%. "
                    f"Cohort classification: {cohort}."
                ),
                "metadata": {
                    "product_id": pid,
                    "category": cat,
                    "sub_category": subcat,
                    "revenue": float(rev),
                    "profit": float(prof),
                    "margin_pct": float(margin),
                    "avg_discount_pct": float(avg_disc),
                    "cohort": cohort,
                },
            }
        )

    # 6. Top 30 VIP Customer Profiles
    cur.execute(
        """
        SELECT dc.customer_name, dc.segment,
               ROUND(SUM(fs.revenue)::numeric, 2) AS rev,
               ROUND(SUM(fs.profit)::numeric, 2) AS prof,
               COUNT(*) AS orders,
               ROUND((AVG(fs.discount) * 100)::numeric, 2) AS avg_disc
        FROM marts.fact_sales fs
        JOIN marts.dim_customers dc ON fs.customer_key = dc.customer_key
        GROUP BY dc.customer_name, dc.segment
        ORDER BY rev DESC
        LIMIT 30;
        """
    )
    for cname, seg, rev, prof, orders, avg_disc in cur.fetchall():
        slug = re.sub(r"[^a-z0-9]+", "-", f"{cname}-{seg}".lower()).strip("-")
        docs.append(
            {
                "doc_id": f"cust-{slug}",
                "doc_type": "customer_rfm",
                "title": f"VIP Customer Profile: {cname} ({seg})",
                "content": (
                    f"Customer {cname} in the {seg} segment generated ${rev:,.2f} revenue and ${prof:,.2f} profit "
                    f"across {orders:,} order lines (average discount {avg_disc}%)."
                ),
                "metadata": {
                    "customer_name": cname,
                    "segment": seg,
                    "revenue": float(rev),
                    "profit": float(prof),
                    "orders": int(orders),
                },
            }
        )

    return docs


def build_rag_index(conn, force: bool = False) -> None:
    with conn.cursor() as cur:
        exec_sql_file(cur, SQL_DIR / "rag" / "11_pgvector_knowledge.sql")
        conn.commit()

        if not force:
            cur.execute("SELECT COUNT(*) FROM marts.knowledge_documents;")
            existing = cur.fetchone()[0]
            if existing >= 50:
                print(f"[RAG] Knowledge index already populated ({existing} documents). Skipping re-embedding.")
                return

        docs = build_knowledge_documents(cur)
        texts = [f"{d['title']}\n{d['content']}" for d in docs]
        embeddings, model_used = generate_embeddings(texts)

        for doc, emb in zip(docs, embeddings):
            vec_literal = "[" + ",".join(f"{x:.6f}" for x in emb) + "]"
            cur.execute(
                """
                INSERT INTO marts.knowledge_documents
                    (doc_id, doc_type, title, content, metadata, embedding, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s::vector, NOW())
                ON CONFLICT (doc_id) DO UPDATE SET
                    doc_type = EXCLUDED.doc_type,
                    title = EXCLUDED.title,
                    content = EXCLUDED.content,
                    metadata = EXCLUDED.metadata,
                    embedding = EXCLUDED.embedding,
                    updated_at = NOW();
                """,
                (
                    doc["doc_id"],
                    doc["doc_type"],
                    doc["title"],
                    doc["content"],
                    Json({**doc["metadata"], "embedding_model": model_used}),
                    vec_literal,
                ),
            )
        conn.commit()
        print(f"[RAG] Upserted {len(docs)} warehouse knowledge documents into marts.knowledge_documents.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Retail Data Warehouse + pgvector RAG ETL")
    parser.add_argument("--force", action="store_true", help="Force full warehouse rebuild and re-embedding")
    parser.add_argument("--rag-only", action="store_true", help="Only refresh pgvector knowledge index")
    args = parser.parse_args()

    conn = get_db_connection()
    try:
        if not args.rag_only:
            load_warehouse(conn, force=args.force)
        build_rag_index(conn, force=args.force or args.rag_only)
        print("[ETL] Pipeline completed successfully.")
    finally:
        conn.close()


if __name__ == "__main__":
    main()

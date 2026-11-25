import { cachedJson, databaseErrorResponse } from "@/lib/api";
import { financialKpis } from "@/lib/queries";
import { pool } from "@/lib/db";

export const runtime = "nodejs";

const VALID_YEARS = new Set(["2011", "2012", "2013", "2014"]);
const VALID_MARKETS = new Set(["APAC", "EU", "US", "LATAM", "Africa", "EMEA", "Canada"]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const yearParam = searchParams.get("year");
    const marketParam = searchParams.get("market");

    const year = yearParam && VALID_YEARS.has(yearParam) ? Number(yearParam) : null;
    const market = marketParam && VALID_MARKETS.has(marketParam) ? marketParam : null;

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (year !== null) {
      params.push(year);
      conditions.push(`dd.year = $${params.length}`);
    }
    if (market !== null) {
      params.push(market);
      conditions.push(`dg.market = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const [overviewRes, salesTrendRes, regionsRes, categoriesRes] = await Promise.all([
      pool.query<{
        total_sales: number;
        total_profit: number;
        total_orders: number;
        avg_order_value: number;
        profit_margin: number;
      }>(
        `
        SELECT
          COALESCE(SUM(fs.revenue), 0)::float AS total_sales,
          COALESCE(SUM(fs.profit), 0)::float AS total_profit,
          COUNT(*)::int AS total_orders,
          COALESCE(ROUND((SUM(fs.revenue) / NULLIF(COUNT(*), 0))::numeric, 2), 0)::float AS avg_order_value,
          COALESCE(ROUND((SUM(fs.profit) / NULLIF(SUM(fs.revenue), 0) * 100)::numeric, 2), 0)::float AS profit_margin
        FROM marts.fact_sales fs
        JOIN marts.dim_date dd ON fs.date_id = dd.date_id
        JOIN marts.dim_geography dg ON fs.geography_key = dg.geography_key
        ${whereClause};
        `,
        params,
      ),
      pool.query<{ period: string; sales: number; profit: number }>(
        year !== null
          ? `
            SELECT
              TO_CHAR(MAKE_DATE(dd.year, dd.month, 1), 'Mon') AS period,
              SUM(fs.revenue)::float AS sales,
              SUM(fs.profit)::float AS profit
            FROM marts.fact_sales fs
            JOIN marts.dim_date dd ON fs.date_id = dd.date_id
            JOIN marts.dim_geography dg ON fs.geography_key = dg.geography_key
            ${whereClause}
            GROUP BY dd.year, dd.month
            ORDER BY dd.month;
          `
          : `
            SELECT
              dd.year::text AS period,
              SUM(fs.revenue)::float AS sales,
              SUM(fs.profit)::float AS profit
            FROM marts.fact_sales fs
            JOIN marts.dim_date dd ON fs.date_id = dd.date_id
            JOIN marts.dim_geography dg ON fs.geography_key = dg.geography_key
            ${whereClause}
            GROUP BY dd.year
            ORDER BY dd.year;
          `,
        params,
      ),
      pool.query<{ name: string; value: number; secondary: number }>(
        `
        SELECT
          COALESCE(dg.region, 'Unassigned') AS name,
          SUM(fs.revenue)::float AS value,
          SUM(fs.profit)::float AS secondary
        FROM marts.fact_sales fs
        JOIN marts.dim_date dd ON fs.date_id = dd.date_id
        JOIN marts.dim_geography dg ON fs.geography_key = dg.geography_key
        ${whereClause}
        GROUP BY dg.region
        ORDER BY value DESC;
        `,
        params,
      ),
      pool.query<{ name: string; value: number; secondary: number }>(
        `
        SELECT
          dp.category AS name,
          SUM(fs.revenue)::float AS value,
          SUM(fs.profit)::float AS secondary
        FROM marts.fact_sales fs
        JOIN marts.dim_date dd ON fs.date_id = dd.date_id
        JOIN marts.dim_geography dg ON fs.geography_key = dg.geography_key
        JOIN marts.dim_products dp ON fs.product_key = dp.product_key
        ${whereClause}
        GROUP BY dp.category
        ORDER BY value DESC;
        `,
        params,
      ),
    ]);

    return cachedJson({
      kpis: financialKpis(overviewRes.rows[0]),
      salesTrend: salesTrendRes.rows,
      regions: regionsRes.rows,
      categories: categoriesRes.rows,
      activeFilters: { year, market },
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

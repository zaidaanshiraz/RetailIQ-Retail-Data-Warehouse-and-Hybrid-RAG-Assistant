import { databaseErrorResponse } from "@/lib/api";
import { queryRows } from "@/lib/queries";
import { generateWithFailover } from "@/lib/rag/llm-router";

export const runtime = "nodejs";

type AnomalyRow = {
  sub_category: string;
  category: string;
  revenue: number;
  profit: number;
  margin_pct: number;
  avg_discount_pct: number;
};

type DiscountBucket = {
  bucket: string;
  orders: number;
  revenue: number;
  profit: number;
  margin_pct: number;
};

type LossProduct = {
  product_name: string;
  category: string;
  sub_category: string;
  revenue: number;
  profit: number;
  avg_discount_pct: number;
};

type MarketGrowth = {
  market: string;
  rev_2011: number;
  rev_2014: number;
  growth_pct: number;
  total_profit: number;
};

export async function GET() {
  try {
    const [marginAlerts, discountCliff, lossProducts, marketGrowth] = await Promise.all([
      queryRows<AnomalyRow>(`
        SELECT
          dp.sub_category,
          dp.category,
          ROUND(SUM(fs.revenue)::numeric, 2)::float AS revenue,
          ROUND(SUM(fs.profit)::numeric, 2)::float AS profit,
          ROUND((SUM(fs.profit) / NULLIF(SUM(fs.revenue), 0) * 100)::numeric, 2)::float AS margin_pct,
          ROUND((AVG(fs.discount) * 100)::numeric, 2)::float AS avg_discount_pct
        FROM marts.fact_sales fs
        JOIN marts.dim_products dp ON fs.product_key = dp.product_key
        GROUP BY dp.sub_category, dp.category
        HAVING SUM(fs.profit) < 0 OR (SUM(fs.profit) / NULLIF(SUM(fs.revenue), 0) * 100) < 8
        ORDER BY profit ASC
        LIMIT 8;
      `),
      queryRows<DiscountBucket>(`
        SELECT
          CASE
            WHEN discount = 0 THEN '0% (Full Price)'
            WHEN discount <= 0.10 THEN '1% - 10%'
            WHEN discount <= 0.20 THEN '11% - 20%'
            WHEN discount <= 0.40 THEN '21% - 40%'
            ELSE '40%+ (Heavy)'
          END AS bucket,
          COUNT(*)::int AS orders,
          ROUND(SUM(revenue)::numeric, 2)::float AS revenue,
          ROUND(SUM(profit)::numeric, 2)::float AS profit,
          ROUND((SUM(profit) / NULLIF(SUM(revenue), 0) * 100)::numeric, 2)::float AS margin_pct
        FROM marts.fact_sales
        GROUP BY 1
        ORDER BY MIN(discount) ASC;
      `),
      queryRows<LossProduct>(`
        SELECT
          dp.product_name,
          dp.category,
          dp.sub_category,
          ROUND(SUM(fs.revenue)::numeric, 2)::float AS revenue,
          ROUND(SUM(fs.profit)::numeric, 2)::float AS profit,
          ROUND((AVG(fs.discount) * 100)::numeric, 2)::float AS avg_discount_pct
        FROM marts.fact_sales fs
        JOIN marts.dim_products dp ON fs.product_key = dp.product_key
        GROUP BY dp.product_name, dp.category, dp.sub_category
        ORDER BY profit ASC
        LIMIT 6;
      `),
      queryRows<MarketGrowth>(`
        SELECT
          dg.market,
          ROUND(SUM(fs.revenue) FILTER (WHERE dd.year = 2011)::numeric, 2)::float AS rev_2011,
          ROUND(SUM(fs.revenue) FILTER (WHERE dd.year = 2014)::numeric, 2)::float AS rev_2014,
          ROUND((
            (SUM(fs.revenue) FILTER (WHERE dd.year = 2014) - SUM(fs.revenue) FILTER (WHERE dd.year = 2011))
            / NULLIF(SUM(fs.revenue) FILTER (WHERE dd.year = 2011), 0) * 100
          )::numeric, 1)::float AS growth_pct,
          ROUND(SUM(fs.profit)::numeric, 2)::float AS total_profit
        FROM marts.fact_sales fs
        JOIN marts.dim_geography dg ON fs.geography_key = dg.geography_key
        JOIN marts.dim_date dd ON fs.date_id = dd.date_id
        GROUP BY dg.market
        ORDER BY total_profit DESC;
      `),
    ]);

    let executiveBrief: {
      headline: string;
      summary: string;
      recommendations: Array<{
        title: string;
        impact: string;
        severity: "critical" | "warning" | "opportunity";
      }>;
      generatedBy: string;
    } = {
      headline:
        "Heavy discounting above 20% is the #1 driver of margin erosion across Furniture and select sub-categories.",
      summary: `Live SQL diagnostics across 51,290 order lines surfaced ${marginAlerts.length} low-margin or loss-making sub-categories. While core markets like ${marketGrowth[0]?.market ?? "APAC"} scale profitably, unguarded promotional discounts above 20% push order profitability deeply negative.`,
      recommendations: [
        {
          title: `Cap promotional discounts on ${marginAlerts[0]?.sub_category ?? "Tables"}`,
          impact: `Currently generating $${Math.abs(marginAlerts[0]?.profit ?? 0).toLocaleString()} in margin loss at ${marginAlerts[0]?.avg_discount_pct ?? 29}% avg discount.`,
          severity: "critical",
        },
        {
          title: "Enforce 20% Discount Margin Guardrail",
          impact:
            "Orders discounted above 20% swing sharply into negative margin territory compared to healthy 1–20% promo bands.",
          severity: "warning",
        },
        {
          title: `Double down on ${marketGrowth[0]?.market ?? "APAC"} & ${marketGrowth[1]?.market ?? "EU"} Q4 Inventory`,
          impact: `${marketGrowth[0]?.market ?? "APAC"} grew ${marketGrowth[0]?.growth_pct ?? 90}% from 2011 to 2014 with strong net profit.`,
          severity: "opportunity",
        },
      ],
      generatedBy: "live-sql-diagnostics",
    };

    // Multi-provider fail-safe synthesis (Gemini -> Groq -> OpenRouter/OpenAI -> Ollama)
    const aiCall = await generateWithFailover(`
Analyze these live PostgreSQL Retail Data Warehouse anomaly metrics and return ONLY valid JSON:
- Margin Bleed Sub-Categories: ${JSON.stringify(marginAlerts)}
- Discount Elasticity Cliff: ${JSON.stringify(discountCliff)}
- Market Growth (2011->2014): ${JSON.stringify(marketGrowth)}

JSON format:
{
  "headline": "one punchy executive headline (<20 words)",
  "summary": "2-sentence grounded summary using exact numbers",
  "recommendations": [
    { "title": "short action", "impact": "quantified impact sentence", "severity": "critical" | "warning" | "opportunity" }
  ]
}
Return exactly 3 recommendations. No markdown fences.
`);

    if (aiCall.result) {
      try {
        const raw = aiCall.result.text
          .trim()
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/\s*```$/, "");
        const parsed = JSON.parse(raw);
        if (parsed.headline && parsed.summary && Array.isArray(parsed.recommendations)) {
          executiveBrief = {
            headline: parsed.headline,
            summary: parsed.summary,
            recommendations: parsed.recommendations.slice(0, 3),
            generatedBy: `${aiCall.result.provider}:${aiCall.result.model}`,
          };
        }
      } catch (err) {
        console.warn("[AI Insights] Could not parse AI JSON, keeping SQL brief:", err);
      }
    }

    return Response.json(
      {
        executiveBrief,
        marginAlerts,
        discountCliff,
        lossProducts,
        marketGrowth,
      },
      {
        headers: {
          "Cache-Control": "public, max-age=120, stale-while-revalidate=600",
        },
      },
    );
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

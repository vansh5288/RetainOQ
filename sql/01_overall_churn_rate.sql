-- 01_overall_churn_rate.sql
-- Purpose: Compute baseline churn KPIs across the complete historical Telco customer dataset
--          and compare with the held-out model evaluation split.

WITH historical_totals AS (
    SELECT
        COUNT(*) AS total_customers,
        SUM(churn_flag) AS churned_customers,
        SUM(CASE WHEN churn_flag = 0 THEN 1 ELSE 0 END) AS retained_customers,
        ROUND(AVG(churn_flag) * 100.0, 2) AS churn_rate_pct,
        ROUND(AVG(monthly_charges), 2) AS avg_monthly_charges,
        ROUND(SUM(CASE WHEN churn_flag = 1 THEN monthly_charges ELSE 0 END), 2) AS churned_mrr
    FROM customers
),
heldout_totals AS (
    SELECT
        COUNT(*) AS heldout_customers,
        SUM(historical_churn) AS heldout_churned,
        ROUND(AVG(historical_churn) * 100.0, 2) AS heldout_churn_rate_pct,
        ROUND(AVG(risk_score) * 100.0, 2) AS avg_predicted_risk_pct
    FROM heldout_predictions
)
SELECT
    h.total_customers,
    h.churned_customers,
    h.retained_customers,
    h.churn_rate_pct,
    h.avg_monthly_charges,
    h.churned_mrr,
    t.heldout_customers,
    t.heldout_churned,
    t.heldout_churn_rate_pct,
    t.avg_predicted_risk_pct
FROM historical_totals h
CROSS JOIN heldout_totals t;

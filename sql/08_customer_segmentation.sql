-- 08_customer_segmentation.sql
-- Purpose: Segment held-out customers by value tier and predicted risk tier to prioritize
--          retention outreach capacity.

WITH customer_tiers AS (
    SELECT
        hp.customer_id,
        hp.monthly_charges,
        hp.tenure,
        hp.risk_score,
        hp.historical_churn,
        CASE
            WHEN hp.risk_score >= 0.70 THEN 'High Risk (>=70%)'
            WHEN hp.risk_score >= 0.40 THEN 'Medium Risk (40-69%)'
            ELSE 'Low Risk (<40%)'
        END AS risk_tier,
        CASE
            WHEN hp.monthly_charges >= 80 THEN 'High Value ($80+/mo)'
            WHEN hp.monthly_charges >= 50 THEN 'Mid Value ($50-79/mo)'
            ELSE 'Core Value (<$50/mo)'
        END AS value_tier
    FROM heldout_predictions hp
)
SELECT
    risk_tier,
    value_tier,
    COUNT(*) AS customer_count,
    SUM(historical_churn) AS historical_churners,
    ROUND(AVG(historical_churn) * 100.0, 2) AS observed_churn_rate_pct,
    ROUND(AVG(risk_score) * 100.0, 2) AS avg_predicted_risk_pct,
    ROUND(SUM(monthly_charges), 2) AS monthly_revenue_exposure
FROM customer_tiers
GROUP BY risk_tier, value_tier
ORDER BY avg_predicted_risk_pct DESC, monthly_revenue_exposure DESC;

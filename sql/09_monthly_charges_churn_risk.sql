-- 09_monthly_charges_churn_risk.sql
-- Purpose: Analyze how monthly billing brackets relate to observed historical churn and
--          model-predicted risk in the held-out evaluation split.

WITH charge_bands AS (
    SELECT
        hp.customer_id,
        hp.monthly_charges,
        hp.risk_score,
        hp.historical_churn,
        hp.tenure,
        CASE
            WHEN hp.monthly_charges < 35 THEN '1. Under $35'
            WHEN hp.monthly_charges < 65 THEN '2. $35 - $64.99'
            WHEN hp.monthly_charges < 90 THEN '3. $65 - $89.99'
            ELSE '4. $90+'
        END AS charge_band
    FROM heldout_predictions hp
)
SELECT
    charge_band,
    COUNT(*) AS heldout_customers,
    SUM(historical_churn) AS historical_churners,
    ROUND(AVG(historical_churn) * 100.0, 2) AS observed_churn_rate_pct,
    ROUND(AVG(risk_score) * 100.0, 2) AS avg_predicted_risk_pct,
    ROUND(AVG(tenure), 1) AS avg_tenure_months,
    ROUND(SUM(monthly_charges), 2) AS total_band_mrr
FROM charge_bands
GROUP BY charge_band
ORDER BY charge_band ASC;

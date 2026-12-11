-- 07_high_risk_customer_ranking.sql
-- Purpose: Rank held-out test customers by model-predicted churn probability, joining full
--          customer attributes for retention triage.

WITH ranked_heldout AS (
    SELECT
        hp.customer_id,
        hp.contract,
        hp.tenure,
        hp.monthly_charges,
        ROUND(hp.risk_score * 100.0, 2) AS predicted_risk_pct,
        hp.historical_churn,
        c.internet_service,
        c.payment_method,
        c.tech_support,
        c.online_security,
        ROW_NUMBER() OVER (ORDER BY hp.risk_score DESC, hp.customer_id ASC) AS risk_rank,
        NTILE(10) OVER (ORDER BY hp.risk_score DESC, hp.customer_id ASC) AS risk_decile
    FROM heldout_predictions hp
    INNER JOIN customers c
        ON hp.customer_id = c.customer_id
)
SELECT
    risk_rank,
    risk_decile,
    customer_id,
    contract,
    tenure,
    monthly_charges,
    predicted_risk_pct,
    historical_churn,
    internet_service,
    payment_method,
    tech_support,
    online_security
FROM ranked_heldout
WHERE risk_rank <= 50
ORDER BY risk_rank ASC;

-- 04_churn_by_payment_method.sql
-- Purpose: Compare churn rates, paperless billing prevalence, and average charges across payment methods.

WITH payment_stats AS (
    SELECT
        payment_method,
        COUNT(*) AS customer_count,
        SUM(churn_flag) AS churned_customers,
        ROUND(AVG(churn_flag) * 100.0, 2) AS churn_rate_pct,
        ROUND(AVG(CASE WHEN paperless_billing = 'Yes' THEN 1.0 ELSE 0.0 END) * 100.0, 2) AS paperless_pct,
        ROUND(AVG(monthly_charges), 2) AS avg_monthly_charges,
        ROUND(AVG(tenure), 1) AS avg_tenure_months
    FROM customers
    GROUP BY payment_method
)
SELECT
    payment_method,
    customer_count,
    churned_customers,
    churn_rate_pct,
    paperless_pct,
    avg_monthly_charges,
    avg_tenure_months,
    RANK() OVER (ORDER BY churn_rate_pct DESC) AS churn_risk_rank
FROM payment_stats
ORDER BY churn_rate_pct DESC;

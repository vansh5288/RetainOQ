-- 05_monthly_charges_by_segment.sql
-- Purpose: Summarize monthly charge distribution (min, avg, max) and churn rate across
--          Contract x InternetService customer segments.

SELECT
    contract,
    internet_service,
    COUNT(*) AS customer_count,
    SUM(churn_flag) AS churned_customers,
    ROUND(AVG(churn_flag) * 100.0, 2) AS churn_rate_pct,
    ROUND(MIN(monthly_charges), 2) AS min_monthly_charges,
    ROUND(AVG(monthly_charges), 2) AS avg_monthly_charges,
    ROUND(MAX(monthly_charges), 2) AS max_monthly_charges,
    ROUND(SUM(monthly_charges), 2) AS total_segment_mrr
FROM customers
GROUP BY contract, internet_service
ORDER BY churn_rate_pct DESC, customer_count DESC;

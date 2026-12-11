-- 02_churn_by_contract.sql
-- Purpose: Analyze customer volume, churn concentration, and share of total churn by contract type
--          using CTEs and window functions.

WITH contract_summary AS (
    SELECT
        contract,
        COUNT(*) AS customer_count,
        SUM(churn_flag) AS churned_customers,
        ROUND(AVG(churn_flag) * 100.0, 2) AS churn_rate_pct,
        ROUND(AVG(tenure), 1) AS avg_tenure_months,
        ROUND(AVG(monthly_charges), 2) AS avg_monthly_charges,
        ROUND(SUM(CASE WHEN churn_flag = 1 THEN monthly_charges ELSE 0 END), 2) AS monthly_revenue_lost
    FROM customers
    GROUP BY contract
)
SELECT
    contract,
    customer_count,
    ROUND(customer_count * 100.0 / SUM(customer_count) OVER (), 2) AS customer_share_pct,
    churned_customers,
    ROUND(churned_customers * 100.0 / SUM(churned_customers) OVER (), 2) AS share_of_total_churn_pct,
    churn_rate_pct,
    avg_tenure_months,
    avg_monthly_charges,
    monthly_revenue_lost
FROM contract_summary
ORDER BY churn_rate_pct DESC;

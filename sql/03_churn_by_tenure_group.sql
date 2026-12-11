-- 03_churn_by_tenure_group.sql
-- Purpose: Segment customers into lifecycle tenure cohorts via CASE statements and evaluate
--          churn rate, average monthly charges, and cumulative customer share.

WITH tenure_cohorts AS (
    SELECT
        customer_id,
        churn_flag,
        monthly_charges,
        tenure,
        CASE
            WHEN tenure <= 6 THEN '0-6 months'
            WHEN tenure <= 12 THEN '7-12 months'
            WHEN tenure <= 24 THEN '13-24 months'
            WHEN tenure <= 48 THEN '25-48 months'
            ELSE '49+ months'
        END AS tenure_group,
        CASE
            WHEN tenure <= 6 THEN 1
            WHEN tenure <= 12 THEN 2
            WHEN tenure <= 24 THEN 3
            WHEN tenure <= 48 THEN 4
            ELSE 5
        END AS sort_order
    FROM customers
),
cohort_agg AS (
    SELECT
        tenure_group,
        sort_order,
        COUNT(*) AS customer_count,
        SUM(churn_flag) AS churned_customers,
        ROUND(AVG(churn_flag) * 100.0, 2) AS churn_rate_pct,
        ROUND(AVG(monthly_charges), 2) AS avg_monthly_charges
    FROM tenure_cohorts
    GROUP BY tenure_group, sort_order
)
SELECT
    tenure_group,
    customer_count,
    churned_customers,
    churn_rate_pct,
    avg_monthly_charges,
    ROUND(SUM(churned_customers) OVER (ORDER BY sort_order) * 100.0 / SUM(churned_customers) OVER (), 2) AS cumulative_churn_share_pct
FROM cohort_agg
ORDER BY sort_order;

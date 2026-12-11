-- 06_internet_service_analysis.sql
-- Purpose: Evaluate churn association across internet service tiers and add-on security/support bundles.

WITH internet_addons AS (
    SELECT
        internet_service,
        CASE
            WHEN internet_service = 'No' THEN 'No internet'
            WHEN online_security = 'Yes' AND tech_support = 'Yes' THEN 'Security + TechSupport'
            WHEN online_security = 'Yes' OR tech_support = 'Yes' THEN 'Partial protection'
            ELSE 'No security or support'
        END AS protection_tier,
        churn_flag,
        monthly_charges,
        tenure
    FROM customers
)
SELECT
    internet_service,
    protection_tier,
    COUNT(*) AS customer_count,
    SUM(churn_flag) AS churned_customers,
    ROUND(AVG(churn_flag) * 100.0, 2) AS churn_rate_pct,
    ROUND(AVG(monthly_charges), 2) AS avg_monthly_charges,
    ROUND(AVG(tenure), 1) AS avg_tenure_months
FROM internet_addons
GROUP BY internet_service, protection_tier
ORDER BY internet_service, churn_rate_pct DESC;

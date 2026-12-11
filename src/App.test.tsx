import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { parseCSVString } from './data/datasets';
import { applyDatasetCleaning, computeDataQualitySummary, parseJSONRecordsString, parseDelimitedString } from './utils/tabular';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mockRetainIqBackend({ failInitial = false }: { failInitial?: boolean } = {}) {
  let shouldFail = failInitial;

  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (shouldFail) {
      throw new Error('Connection refused');
    }

    const url = String(input);

    if (url.includes('/api/health')) {
      return new Response(
        JSON.stringify({
          api_ready: true,
          model_ready: true,
          database_ready: true,
          shap_ready: true,
          ready: true,
          model_version: 'churn-model-v2',
          detail: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/api/overview')) {
      return new Response(
        JSON.stringify({
          dataset: 'full telco_churn.csv',
          dataset_scope: 'complete historical CSV; all customers',
          total_customers: 7043,
          historical_churn_count: 1869,
          historical_churn_rate: 0.2654,
          by_contract: [
            {
              contract: 'Month-to-month',
              customer_count: 3875,
              historical_churn_count: 1655,
              historical_churn_rate: 0.4271,
            },
            {
              contract: 'One year',
              customer_count: 1473,
              historical_churn_count: 166,
              historical_churn_rate: 0.1127,
            },
            {
              contract: 'Two year',
              customer_count: 1695,
              historical_churn_count: 48,
              historical_churn_rate: 0.0283,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/api/model/metrics')) {
      return new Response(
        JSON.stringify({
          model_version: 'churn-model-v2',
          winner: 'xgboost_classifier',
          cross_validation_average_precision: {
            contract_tenure_logistic_baseline: 0.5158,
            broad_logistic_regression: 0.6616,
            broad_random_forest: 0.6591,
            xgboost_classifier: 0.6706,
            lightgbm_classifier: 0.6646,
          },
          test_average_precision: 0.6598,
          test_size: 1409,
          overall_churn_rate: 0.2654,
          precision_at_50: 0.8,
          precision_at_100: 0.8,
          lift_at_100: 3.01,
          top_100_count: 100,
          winner_test_metrics: {
            sample_count: 1409,
            churn_rate: 0.2654,
            accuracy: 0.8091,
            precision: 0.6733,
            recall: 0.5455,
            f1_score: 0.6027,
            roc_auc: 0.8471,
            average_precision: 0.6598,
            precision_at_50: 0.8,
            precision_at_100: 0.8,
            lift_at_100: 3.0139,
            calibration_error: 0.0185,
            brier_score: 0.135,
            confusion_matrix: { tp: 204, fp: 99, fn: 170, tn: 936 },
            roc_curve: [{ fpr: 0, tpr: 0 }, { fpr: 1, tpr: 1 }],
            pr_curve: [{ recall: 0, precision: 1 }, { recall: 1, precision: 0.2654 }],
            calibration_curve: [
              { bin_label: '0-10%', mean_predicted: 0.05, fraction_positive: 0.04, count: 400 },
            ],
          },
          model_comparisons: [
            {
              name: 'xgboost_classifier',
              label: 'XGBoost Classifier',
              feature_count: 19,
              cv_average_precision: 0.6706,
              cv_average_precision_std: 0.012,
              cv_fold_aps: [0.67],
              best_params: { max_depth: 3 },
              cv_oof_metrics: {
                sample_count: 5634,
                churn_rate: 0.2654,
                accuracy: 0.8,
                precision: 0.65,
                recall: 0.55,
                f1_score: 0.59,
                roc_auc: 0.84,
                average_precision: 0.67,
                precision_at_50: 0.8,
                precision_at_100: 0.8,
                lift_at_100: 3.01,
                calibration_error: 0.02,
                brier_score: 0.13,
                confusion_matrix: { tp: 800, fp: 400, fn: 695, tn: 3739 },
                roc_curve: [{ fpr: 0, tpr: 0 }, { fpr: 1, tpr: 1 }],
                pr_curve: [{ recall: 0, precision: 1 }, { recall: 1, precision: 0.265 }],
                calibration_curve: [],
              },
              test_metrics: {
                sample_count: 1409,
                churn_rate: 0.2654,
                accuracy: 0.8091,
                precision: 0.6733,
                recall: 0.5455,
                f1_score: 0.6027,
                roc_auc: 0.8471,
                average_precision: 0.6598,
                precision_at_50: 0.8,
                precision_at_100: 0.8,
                lift_at_100: 3.0139,
                calibration_error: 0.0185,
                brier_score: 0.135,
                confusion_matrix: { tp: 204, fp: 99, fn: 170, tn: 936 },
                roc_curve: [{ fpr: 0, tpr: 0 }, { fpr: 1, tpr: 1 }],
                pr_curve: [{ recall: 0, precision: 1 }, { recall: 1, precision: 0.2654 }],
                calibration_curve: [],
              },
            },
          ],
          features_used: ['tenure', 'MonthlyCharges', 'Contract', 'InternetService'],
          dataset: 'full data/telco_churn.csv',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/api/explain/global')) {
      return new Response(
        JSON.stringify({
          method: 'SHAP (LinearExplainer / TreeExplainer)',
          model_name: 'xgboost_classifier',
          model_version: 'churn-model-v2',
          sample_size: 400,
          base_value_log_odds: -1.03,
          global_importance: [
            {
              feature: 'Contract',
              mean_abs_shap: 0.798,
              relative_importance_pct: 28.2,
              mean_signed_shap: -0.11,
              max_positive_shap: 0.82,
              max_negative_shap: -1.56,
            },
          ],
          non_causal_note: 'SHAP attributions indicate predictive model associations, not proven causal effects.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/api/explain/')) {
      const cid = decodeURIComponent(url.split('/api/explain/')[1]);
      return new Response(
        JSON.stringify({
          customerID: cid,
          modelVersion: 'churn-model-v2',
          modelName: 'xgboost_classifier',
          riskScore: 0.88,
          historicalChurn: true,
          inHeldoutSet: true,
          attributes: {
            gender: 'Female',
            SeniorCitizen: 0,
            Partner: 'No',
            Dependents: 'No',
            tenure: 2,
            PhoneService: 'Yes',
            MultipleLines: 'No',
            InternetService: 'Fiber optic',
            OnlineSecurity: 'No',
            OnlineBackup: 'No',
            DeviceProtection: 'No',
            TechSupport: 'No',
            StreamingTV: 'Yes',
            StreamingMovies: 'Yes',
            Contract: 'Month-to-month',
            PaperlessBilling: 'Yes',
            PaymentMethod: 'Electronic check',
            MonthlyCharges: 95.5,
            TotalCharges: 191.0,
          },
          base_value_log_odds: -1.03,
          predicted_log_odds: 1.99,
          top_increasing_factors: [
            {
              feature: 'Contract',
              value: 'Month-to-month',
              display_value: 'Month-to-month',
              shap_value: 0.82,
              abs_shap: 0.82,
              direction: 'increases_risk',
              description: 'Month-to-month contract (associated with higher churn risk)',
            },
          ],
          top_decreasing_factors: [],
          all_contributions: [
            {
              feature: 'Contract',
              value: 'Month-to-month',
              display_value: 'Month-to-month',
              shap_value: 0.82,
              abs_shap: 0.82,
              direction: 'increases_risk',
              description: 'Month-to-month contract (associated with higher churn risk)',
            },
          ],
          non_causal_note: 'SHAP attributions indicate predictive associations, not proven causal mechanisms.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/api/predict') && init?.method === 'POST') {
      return new Response(
        JSON.stringify({ riskScore: 0.84, riskTier: 'High', modelVersion: 'churn-model-v2' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/api/customers?')) {
      return new Response(
        JSON.stringify({
          total: 1,
          limit: 20,
          offset: 0,
          customers: [
            {
              customerID: 'MTM-10',
              contract: 'Month-to-month',
              tenure: 2,
              internetService: 'Fiber optic',
              monthlyCharges: 95.5,
              historicalChurn: true,
              inHeldoutSet: true,
              riskScore: 0.88,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/api/customers/')) {
      const id = decodeURIComponent(url.split('/api/customers/')[1]);
      return new Response(
        JSON.stringify({
          customerID: id,
          contract: 'Month-to-month',
          tenure: 2,
          monthlyCharges: 95.5,
          riskScore: 0.88,
          historicalChurn: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/api/retention')) {
      const isMonth = url.includes('contract=Month-to-month');
      const isBudget10 = url.includes('budget=10');
      const count = isBudget10 ? 10 : 3;
      const customers = Array.from({ length: count }, (_, idx) => ({
        customerID: isMonth ? `MTM-${10 - idx}` : `CUST-${100 - idx}`,
        contract: isMonth ? 'Month-to-month' : idx === 0 ? 'Month-to-month' : 'One year',
        tenure: 1 + idx,
        monthlyCharges: 90 - idx,
        riskScore: (92 - idx * 3) / 100,
      }));

      return new Response(
        JSON.stringify({
          contract: isMonth ? 'Month-to-month' : 'all',
          budget: isBudget10 ? 10 : 2000,
          returned_count: customers.length,
          segment_size: isMonth ? 773 : 1409,
          segment_historical_churn_count: isMonth ? 329 : 374,
          segment_historical_churn_rate: isMonth ? 0.4256 : 0.2654,
          historical_churn_count: customers.length,
          historical_churn_rate: 0.8,
          customers,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/api/sql/queries')) {
      return new Response(
        JSON.stringify({
          queries: [
            {
              id: '01_overall_churn_rate',
              filename: '01_overall_churn_rate.sql',
              title: 'Overall Churn Rate & Held-Out Summary',
              description: 'Baseline churn KPIs',
              sql: 'SELECT COUNT(*) AS total_customers FROM customers;',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/api/sql/run/')) {
      return new Response(
        JSON.stringify({
          id: '01_overall_churn_rate',
          filename: '01_overall_churn_rate.sql',
          title: 'Overall Churn Rate & Held-Out Summary',
          description: 'Baseline churn KPIs',
          sql: 'SELECT COUNT(*) AS total_customers FROM customers;',
          columns: ['total_customers', 'churn_rate_pct'],
          rows: [{ total_customers: 7043, churn_rate_pct: 26.54 }],
          row_count: 1,
          execution_ms: 1.2,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    throw new Error(`Unexpected URL in test: ${url}`);
  });

  return {
    spy,
    setShouldFail: (val: boolean) => {
      shouldFail = val;
    },
  };
}

describe('RetainIQ integrated application', () => {
  it('connects Overview to live FastAPI data and displays real Telco counts', async () => {
    mockRetainIqBackend();
    render(<App />);

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Live API'));
    const main = screen.getByRole('main');
    expect(within(main).getByText('telco_churn.csv')).toBeTruthy();
    expect(within(main).getByText(/7,043 historical rows/)).toBeTruthy();
    expect(within(main).getByText('3,875')).toBeTruthy();
  });

  it('shows offline fallback alert on backend failure and recovers on Retry', async () => {
    const mock = mockRetainIqBackend({ failInitial: true });
    render(<App />);

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(/Live FastAPI backend unreachable/)).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Demo data (API offline)');

    mock.setShouldFail(false);
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Live API'));
    expect(within(screen.getByRole('main')).getByText('telco_churn.csv')).toBeTruthy();
  });

  it('supports Churn Predictions filtering, budget control, SHAP inspection, and live /api/predict scoring', async () => {
    const { spy } = mockRetainIqBackend();
    render(<App />);

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Live API'));

    fireEvent.click(screen.getByRole('button', { name: 'Churn Predictions' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Churn predictions' })).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Month-to-month' }));
    const budgetSlider = await screen.findByRole('slider', { name: 'Customers to contact' });
    fireEvent.change(budgetSlider, { target: { value: '10' } });

    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('/api/retention?contract=Month-to-month&budget=10'),
        expect.objectContaining({ cache: 'no-store' })
      )
    );

    await waitFor(() => {
      expect(screen.getAllByText('MTM-10').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('MTM-1')).toBeTruthy();
    });

    await waitFor(() => expect(screen.getByText('Churned')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Score' }));
    fireEvent.click(screen.getByRole('button', { name: 'Score with live model' }));

    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('/api/predict'),
        expect.objectContaining({ method: 'POST' })
      )
    );
    expect(await screen.findByText('84%')).toBeTruthy();
    expect(screen.getByText('churn-model-v2')).toBeTruthy();
  });

  it('displays measured backend metrics on Model Performance tab and shows unavailable message for unlabeled datasets', async () => {
    mockRetainIqBackend();
    render(<App />);

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Live API'));

    fireEvent.click(screen.getByRole('button', { name: 'Model Performance' }));
    expect(await screen.findByText('Cross-validation model comparison')).toBeTruthy();
    expect(screen.getByText('0.660')).toBeTruthy();
    expect(screen.getByText('80.0%')).toBeTruthy();
    expect(screen.getAllByText('3.01×').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Winner')).toBeTruthy();

    // Switch to retail sales sample dataset and verify ML integrity guard
    fireEvent.click(screen.getByRole('button', { name: 'Import & Analyze' }));
    fireEvent.click(await screen.findByRole('button', { name: /retail_sales_2025\.csv/ }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Local CSV / sample'));

    fireEvent.click(screen.getByRole('button', { name: 'Model Performance' }));
    expect(await screen.findByText('Evaluation unavailable — actual outcomes required.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Churn Predictions' }));
    expect(await screen.findByText('Telecom churn scoring unavailable for this dataset schema')).toBeTruthy();
  });

  it('supports Business Insights SQL explorer, Explainable AI, and Reports preview', async () => {
    mockRetainIqBackend();
    render(<App />);

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Live API'));

    fireEvent.click(screen.getByRole('button', { name: 'Business Insights' }));
    expect(await screen.findByText('SQL business analytics explorer')).toBeTruthy();
    expect(await screen.findByText('7043')).toBeTruthy();
    expect(screen.getByText('Scenario simulation — not proven causal impact')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Explainable AI' }));
    expect(await screen.findByText('Global SHAP feature importance')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Reports' }));
    expect(await screen.findByText('PDF Analysis Report')).toBeTruthy();
  });

  it('parses CSV/TSV/JSON, preserves leading-zero IDs, detects duplicates/outliers, and applies explicit cleaning', () => {
    const tsv = 'Customer_ID\tRegion\tSales\n00123\tNorth\t100\n00123\tNorth\t100\n00456\tEast\t';
    const parsedTsv = parseDelimitedString(tsv, 'sales.tsv', '\t');
    expect(parsedTsv.rows[0].Customer_ID).toBe('00123');
    expect(parsedTsv.columns.find((c) => c.name === 'Customer_ID')?.type).toBe('identifier');

    const quality = computeDataQualitySummary(parsedTsv);
    expect(quality.duplicateRowCount).toBe(1);
    expect(quality.missingCells).toBe(1);

    const deduped = applyDatasetCleaning(parsedTsv, 'deduplicate');
    expect(deduped.rows).toHaveLength(2);
    const imputed = applyDatasetCleaning(deduped, 'impute_numeric_median');
    expect(computeDataQualitySummary(imputed).missingCells).toBe(0);

    const restored = applyDatasetCleaning(imputed, 'reset');
    expect(restored.rows).toHaveLength(3);

    const jsonDs = parseJSONRecordsString(
      JSON.stringify([{ id: '0099', amount: 42 }, { id: '0100', amount: 88 }]),
      'records.json'
    );
    expect(jsonDs.rows[0].id).toBe('0099');

    const csvDs = parseCSVString('Customer_ID,Region,Sales,Order_Date\nC-1,North,450,2025-01-10', 'custom.csv');
    expect(csvDs.rows).toHaveLength(1);
  });
});

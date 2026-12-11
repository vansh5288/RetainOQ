import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { parseCSVString } from './data/datasets';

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
          ready: true,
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
          model_version: 'churn-model-v1',
          winner: 'broad_logistic_regression',
          cross_validation_average_precision: {
            contract_tenure_logistic_baseline: 0.516,
            broad_logistic_regression: 0.661,
            broad_random_forest: 0.61,
          },
          test_average_precision: 0.633,
          test_size: 1409,
          overall_churn_rate: 0.265,
          precision_at_100: 0.73,
          lift_at_100: 2.75,
          top_100_count: 100,
          features_used: ['tenure', 'MonthlyCharges', 'Contract', 'InternetService'],
          dataset: 'full data/telco_churn.csv',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/api/predict') && init?.method === 'POST') {
      return new Response(
        JSON.stringify({ riskScore: 0.84, modelVersion: 'churn-model-v1' }),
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
    expect(screen.getByText('telco_churn.csv')).toBeTruthy();
    expect(screen.getByText(/7,043 historical rows/)).toBeTruthy();
    expect(screen.getByText('3,875')).toBeTruthy();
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
    expect(screen.getByText('telco_churn.csv')).toBeTruthy();
  });

  it('supports Churn Predictions filtering, budget control, detail inspection, and live /api/predict scoring', async () => {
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

    // Switch right panel to live POST /api/predict scorer
    fireEvent.click(screen.getByRole('button', { name: 'Score' }));
    fireEvent.click(screen.getByRole('button', { name: 'Score with live model' }));

    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith(
        expect.stringContaining('/api/predict'),
        expect.objectContaining({ method: 'POST' })
      )
    );
    expect(await screen.findByText('84%')).toBeTruthy();
    expect(screen.getByText('churn-model-v1')).toBeTruthy();
  });

  it('displays live backend metrics on Model Performance tab', async () => {
    mockRetainIqBackend();
    render(<App />);

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Live API'));

    fireEvent.click(screen.getByRole('button', { name: 'Model Performance' }));
    expect(await screen.findByText('Cross-validation model comparison')).toBeTruthy();
    expect(screen.getByText('0.633')).toBeTruthy();
    expect(screen.getByText('73.0%')).toBeTruthy();
    expect(screen.getByText('2.75×')).toBeTruthy();
    expect(screen.getByText('Selected')).toBeTruthy();
  });

  it('supports switching to local sample datasets on Import & Analyze and parsing CSVs', async () => {
    mockRetainIqBackend();
    render(<App />);

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Live API'));

    fireEvent.click(screen.getByRole('button', { name: 'Import & Analyze' }));
    expect(await screen.findByRole('heading', { name: 'Import & analyze' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /retail_sales_2025\.csv/ }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Local CSV / sample'));

    const parsed = parseCSVString(
      'Customer_ID,Region,Sales,Order_Date\nC-1,North,450,2025-01-10\nC-2,East,220,2025-02-14',
      'custom.csv'
    );
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.idColumn).toBe('Customer_ID');
    expect(parsed.segmentColumn).toBe('Region');
  });
});

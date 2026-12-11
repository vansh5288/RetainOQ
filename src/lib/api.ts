import type { AccentTone, DataRow, Dataset } from '../types/dataset';

export const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || 'http://127.0.0.1:8000';

export interface HealthResponse {
  api_ready: boolean;
  model_ready: boolean;
  database_ready: boolean;
  ready: boolean;
  detail: string | null;
}

export interface ContractOverviewStat {
  contract: 'Month-to-month' | 'One year' | 'Two year';
  customer_count: number;
  historical_churn_count: number;
  historical_churn_rate: number;
}

export interface OverviewResponse {
  dataset: string;
  dataset_scope: string;
  total_customers: number;
  historical_churn_count: number;
  historical_churn_rate: number;
  by_contract: ContractOverviewStat[];
}

export interface RetentionCustomer {
  customerID: string;
  contract: 'Month-to-month' | 'One year' | 'Two year';
  tenure: number;
  monthlyCharges: number;
  riskScore: number;
}

export interface RetentionResponse {
  contract: string;
  budget: number;
  returned_count: number;
  segment_size: number;
  segment_historical_churn_count: number;
  segment_historical_churn_rate: number;
  historical_churn_count: number;
  historical_churn_rate: number;
  customers: RetentionCustomer[];
}

export interface CustomerDetailResponse {
  customerID: string;
  contract: 'Month-to-month' | 'One year' | 'Two year';
  tenure: number;
  monthlyCharges: number;
  riskScore: number;
  historicalChurn: boolean;
}

export interface ModelMetricsResponse {
  model_version: string;
  winner: string;
  cross_validation_average_precision: Record<string, number>;
  test_average_precision: number;
  test_size: number;
  overall_churn_rate: number;
  precision_at_100: number;
  lift_at_100: number;
  top_100_count: number;
  features_used: string[];
  dataset: string;
}

export interface PredictionRequestPayload {
  gender: 'Female' | 'Male';
  SeniorCitizen: 0 | 1;
  Partner: 'Yes' | 'No';
  Dependents: 'Yes' | 'No';
  tenure: number;
  PhoneService: 'Yes' | 'No';
  MultipleLines: 'No' | 'No phone service' | 'Yes';
  InternetService: 'DSL' | 'Fiber optic' | 'No';
  OnlineSecurity: 'No' | 'Yes' | 'No internet service';
  OnlineBackup: 'No' | 'Yes' | 'No internet service';
  DeviceProtection: 'No' | 'Yes' | 'No internet service';
  TechSupport: 'No' | 'Yes' | 'No internet service';
  StreamingTV: 'No' | 'Yes' | 'No internet service';
  StreamingMovies: 'No' | 'Yes' | 'No internet service';
  Contract: 'Month-to-month' | 'One year' | 'Two year';
  PaperlessBilling: 'Yes' | 'No';
  PaymentMethod:
    | 'Electronic check'
    | 'Mailed check'
    | 'Bank transfer (automatic)'
    | 'Credit card (automatic)';
  MonthlyCharges: number;
  TotalCharges: number;
}

export interface PredictionResponse {
  riskScore: number;
  modelVersion: string;
}

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    cache: 'no-store',
    ...init,
  });
  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const errBody = (await response.json()) as { detail?: string };
      if (errBody?.detail) {
        detail = `${detail}: ${errBody.detail}`;
      }
    } catch {
      // Keep status message
    }
    throw new Error(detail);
  }
  return (await response.json()) as T;
}

export function fetchHealth(): Promise<HealthResponse> {
  return fetchJson<HealthResponse>('/api/health');
}

export function fetchOverview(): Promise<OverviewResponse> {
  return fetchJson<OverviewResponse>('/api/overview');
}

export function fetchRetention(contract: string, budget: number): Promise<RetentionResponse> {
  const safeBudget = Math.max(1, Math.round(budget));
  return fetchJson<RetentionResponse>(
    `/api/retention?contract=${encodeURIComponent(contract)}&budget=${safeBudget}`
  );
}

export function fetchCustomerDetail(customerId: string): Promise<CustomerDetailResponse> {
  return fetchJson<CustomerDetailResponse>(`/api/customers/${encodeURIComponent(customerId)}`);
}

export function fetchModelMetrics(): Promise<ModelMetricsResponse> {
  return fetchJson<ModelMetricsResponse>('/api/model/metrics');
}

export function postPredict(payload: PredictionRequestPayload): Promise<PredictionResponse> {
  return fetchJson<PredictionResponse>('/api/predict', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function buildLiveTelcoDataset(
  overview: OverviewResponse,
  retention: RetentionResponse
): Dataset {
  const rows: DataRow[] = retention.customers.map((c) => ({
    CustomerID: c.customerID,
    Contract: c.contract,
    Tenure: c.tenure,
    MonthlyCharges: c.monthlyCharges,
    RiskScore: Number((c.riskScore * 100).toFixed(1)),
  }));

  return {
    id: 'telco_churn_live',
    fileName: 'telco_churn.csv',
    description: `${overview.dataset_scope} (${overview.total_customers.toLocaleString()} historical accounts · ${retention.segment_size.toLocaleString()} held-out scored records).`,
    columns: [
      { name: 'MonthlyCharges', type: 'numeric', tone: 'teal' as AccentTone },
      { name: 'Tenure', type: 'numeric', tone: 'coral' as AccentTone },
      { name: 'RiskScore', type: 'numeric', tone: 'amber' as AccentTone },
      { name: 'Contract', type: 'categorical', tone: 'sage' as AccentTone },
      { name: 'CustomerID', type: 'identifier', tone: 'sage' as AccentTone },
    ],
    rows,
    segmentColumn: 'Contract',
    primaryMetricColumn: 'MonthlyCharges',
    idColumn: 'CustomerID',
  };
}

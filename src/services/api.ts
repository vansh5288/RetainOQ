import type { AccentTone, DataRow, Dataset } from '../types/dataset';

export const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || 'http://127.0.0.1:8000';

export interface HealthResponse {
  api_ready: boolean;
  model_ready: boolean;
  database_ready: boolean;
  shap_ready?: boolean;
  ready: boolean;
  model_version?: string | null;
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

export interface CustomerDirectoryItem {
  customerID: string;
  gender?: string;
  seniorCitizen?: number;
  partner?: string;
  dependents?: string;
  contract: 'Month-to-month' | 'One year' | 'Two year';
  tenure: number;
  internetService?: string;
  onlineSecurity?: string;
  techSupport?: string;
  paymentMethod?: string;
  paperlessBilling?: string;
  monthlyCharges: number;
  totalCharges?: number | null;
  historicalChurn: boolean;
  inHeldoutSet: boolean;
  riskScore: number | null;
}

export interface CustomerDirectoryResponse {
  total: number;
  limit: number;
  offset: number;
  customers: CustomerDirectoryItem[];
}

export interface CustomerDetailResponse {
  customerID: string;
  contract: 'Month-to-month' | 'One year' | 'Two year';
  tenure: number;
  monthlyCharges: number;
  riskScore: number | null;
  historicalChurn: boolean;
  inHeldoutSet?: boolean;
  attributes?: PredictionRequestPayload;
}

export interface ClassificationMetricsBlock {
  sample_count: number;
  churn_rate: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1_score: number;
  roc_auc: number;
  average_precision: number;
  precision_at_50: number;
  precision_at_100: number;
  lift_at_100: number;
  calibration_error: number;
  brier_score: number;
  confusion_matrix: { tp: number; fp: number; fn: number; tn: number };
  roc_curve: Array<{ fpr: number; tpr: number }>;
  pr_curve: Array<{ recall: number; precision: number }>;
  calibration_curve: Array<{
    bin_label: string;
    mean_predicted: number;
    fraction_positive: number;
    count: number;
  }>;
}

export interface CandidateModelComparison {
  name: string;
  label: string;
  feature_count: number;
  cv_average_precision: number;
  cv_average_precision_std: number;
  cv_fold_aps: number[];
  best_params: Record<string, unknown>;
  cv_oof_metrics: ClassificationMetricsBlock;
  test_metrics: ClassificationMetricsBlock;
}

export interface ModelMetricsResponse {
  model_version: string;
  trained_at_utc?: string;
  winner: string;
  selection_criterion?: string;
  selection_reason?: string;
  cross_validation_average_precision: Record<string, number>;
  test_average_precision: number;
  test_size: number;
  train_size?: number;
  overall_churn_rate: number;
  precision_at_50?: number;
  precision_at_100: number;
  lift_at_100: number;
  top_100_count: number;
  winner_test_metrics?: ClassificationMetricsBlock;
  winner_cv_oof_metrics?: ClassificationMetricsBlock;
  model_comparisons?: CandidateModelComparison[];
  class_imbalance?: {
    total_records: number;
    positive_churn_count: number;
    negative_retained_count: number;
    positive_rate: number;
    imbalance_ratio: number;
  };
  previous_benchmark?: {
    model_version: string;
    winner: string;
    cross_validation_average_precision: Record<string, number>;
    test_average_precision: number;
    test_size: number;
    overall_churn_rate: number;
    precision_at_100: number;
    lift_at_100: number;
  };
  split_governance?: {
    train_size: number;
    test_size: number;
    random_state: number;
    stratified: boolean;
    test_set_reused_from_v1: boolean;
    validation_note: string;
  };
  features_used: string[];
  dataset: string;
}

export interface ShapContribution {
  feature: string;
  value: unknown;
  display_value: string;
  shap_value: number;
  abs_shap: number;
  direction: 'increases_risk' | 'decreases_risk' | 'neutral';
  description: string;
}

export interface GlobalShapSummary {
  method: string;
  model_name: string;
  model_version: string;
  sample_size: number;
  base_value_log_odds: number;
  global_importance: Array<{
    feature: string;
    mean_abs_shap: number;
    relative_importance_pct: number;
    mean_signed_shap: number;
    max_positive_shap: number;
    max_negative_shap: number;
  }>;
  non_causal_note: string;
}

export interface CustomerShapExplanation {
  customerID: string;
  modelVersion: string;
  modelName: string;
  riskScore: number;
  historicalChurn: boolean;
  inHeldoutSet: boolean;
  attributes: PredictionRequestPayload;
  base_value_log_odds: number;
  predicted_log_odds: number;
  top_increasing_factors: ShapContribution[];
  top_decreasing_factors: ShapContribution[];
  all_contributions: ShapContribution[];
  non_causal_note: string;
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
  riskTier?: 'High' | 'Medium' | 'Low';
  modelVersion: string;
  explanation?: {
    base_value_log_odds: number;
    predicted_log_odds: number;
    top_increasing_factors: ShapContribution[];
    top_decreasing_factors: ShapContribution[];
    all_contributions: ShapContribution[];
    non_causal_note: string;
  };
}

export interface BatchPredictionResponse {
  modelVersion: string;
  modelName: string;
  total_rows: number;
  valid_count: number;
  invalid_count: number;
  predictions: Array<{
    row_number: number;
    customerID: string;
    contract: string;
    tenure: number;
    monthlyCharges: number;
    riskScore: number;
    riskTier: 'High' | 'Medium' | 'Low';
  }>;
  invalid_rows: Array<{
    row_number: number;
    customerID: string;
    reasons: string[];
  }>;
}

export interface SqlQueryMeta {
  id: string;
  filename: string;
  title: string;
  description: string;
  sql: string;
}

export interface SqlQueryResult extends SqlQueryMeta {
  columns: string[];
  rows: Array<Record<string, string | number | null>>;
  row_count: number;
  execution_ms: number;
}

async function fetchWithRetry(url: string, init: RequestInit, retries = 1): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, { cache: 'no-store', ...init });
      if (response.status >= 500 && attempt < retries && (!init.method || init.method === 'GET')) {
        await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
        continue;
      }
      return response;
    } catch (err) {
      lastError = err;
      if (attempt < retries && (!init.method || init.method === 'GET')) {
        await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
        continue;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Network request failed');
}

async function fetchJson<T>(path: string, init: RequestInit = {}, retries = 1): Promise<T> {
  const response = await fetchWithRetry(`${API_BASE}${path}`, init, retries);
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

export function fetchCustomers(params: {
  search?: string;
  contract?: string;
  internet_service?: string;
  scope?: 'heldout' | 'all';
  limit?: number;
  offset?: number;
}): Promise<CustomerDirectoryResponse> {
  const qs = new URLSearchParams();
  if (params.search) qs.set('search', params.search);
  if (params.contract) qs.set('contract', params.contract);
  if (params.internet_service) qs.set('internet_service', params.internet_service);
  if (params.scope) qs.set('scope', params.scope);
  if (params.limit !== undefined) qs.set('limit', String(params.limit));
  if (params.offset !== undefined) qs.set('offset', String(params.offset));
  return fetchJson<CustomerDirectoryResponse>(`/api/customers?${qs.toString()}`);
}

export function fetchCustomerDetail(customerId: string): Promise<CustomerDetailResponse> {
  return fetchJson<CustomerDetailResponse>(`/api/customers/${encodeURIComponent(customerId)}`);
}

export function fetchModelMetrics(): Promise<ModelMetricsResponse> {
  return fetchJson<ModelMetricsResponse>('/api/model/metrics');
}

export function fetchGlobalShap(): Promise<GlobalShapSummary> {
  return fetchJson<GlobalShapSummary>('/api/explain/global');
}

export function fetchCustomerExplanation(customerId: string): Promise<CustomerShapExplanation> {
  return fetchJson<CustomerShapExplanation>(`/api/explain/${encodeURIComponent(customerId)}`);
}

export function postPredict(payload: PredictionRequestPayload): Promise<PredictionResponse> {
  return fetchJson<PredictionResponse>(
    '/api/predict',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    0
  );
}

export function postBatchPredict(payload: {
  rows: DataRow[];
  column_mapping: Record<string, string>;
  id_column?: string;
}): Promise<BatchPredictionResponse> {
  return fetchJson<BatchPredictionResponse>(
    '/api/predict/batch',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    0
  );
}

export async function inspectExcelSheets(file: File): Promise<{ filename: string; sheet_names: string[] }> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetchWithRetry(`${API_BASE}/api/datasets/excel-sheets`, { method: 'POST', body: form }, 0);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { detail?: string };
    throw new Error(body.detail || `Failed to inspect Excel workbook (${res.status})`);
  }
  return (await res.json()) as { filename: string; sheet_names: string[] };
}

export async function parseExcelSheetRemote(
  file: File,
  sheetName?: string
): Promise<{
  filename: string;
  sheet_name: string;
  available_sheets: string[];
  columns: string[];
  rows: Array<Record<string, unknown>>;
  row_count: number;
}> {
  const form = new FormData();
  form.append('file', file);
  if (sheetName) form.append('sheet_name', sheetName);
  const res = await fetchWithRetry(`${API_BASE}/api/datasets/parse-excel`, { method: 'POST', body: form }, 0);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { detail?: string };
    throw new Error(body.detail || `Failed to parse Excel sheet (${res.status})`);
  }
  return (await res.json()) as {
    filename: string;
    sheet_name: string;
    available_sheets: string[];
    columns: string[];
    rows: Array<Record<string, unknown>>;
    row_count: number;
  };
}

export function fetchSqlQueries(): Promise<{ queries: SqlQueryMeta[] }> {
  return fetchJson<{ queries: SqlQueryMeta[] }>('/api/sql/queries');
}

export function runSqlQuery(queryId: string): Promise<SqlQueryResult> {
  return fetchJson<SqlQueryResult>(`/api/sql/run/${encodeURIComponent(queryId)}`);
}

export async function downloadReport(
  format: 'pdf' | 'excel' | 'csv',
  payload: Record<string, unknown>
): Promise<Blob> {
  const res = await fetchWithRetry(
    `${API_BASE}/api/reports/${format}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    0
  );
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { detail?: string };
    throw new Error(body.detail || `Report generation failed (${res.status})`);
  }
  return await res.blob();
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
    sourceKind: 'live_telco_api',
    columns: [
      { name: 'MonthlyCharges', type: 'numeric', tone: 'teal' as AccentTone },
      { name: 'Tenure', type: 'numeric', tone: 'coral' as AccentTone },
      { name: 'RiskScore', type: 'numeric', tone: 'amber' as AccentTone },
      { name: 'Contract', type: 'categorical', tone: 'sage' as AccentTone },
      { name: 'CustomerID', type: 'identifier', tone: 'sage' as AccentTone },
    ],
    rows,
    originalRows: rows.map((r) => ({ ...r })),
    segmentColumn: 'Contract',
    primaryMetricColumn: 'MonthlyCharges',
    idColumn: 'CustomerID',
    cleaningHistory: [],
  };
}

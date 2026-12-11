import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { computeSegmentCounts } from '../data/datasets';
import {
  fetchCustomerDetail,
  fetchCustomerExplanation,
  fetchRetention,
  postPredict,
  type CustomerDetailResponse,
  type CustomerShapExplanation,
  type PredictionRequestPayload,
  type PredictionResponse,
  type RetentionResponse,
} from '../services/api';
import type { ChurnPredictionRow, Dataset } from '../types/dataset';

interface ChurnPredictionsViewProps {
  dataset: Dataset;
  activeSegment: string;
  onSegmentChange: (segment: string) => void;
  liveDataset?: Dataset | null;
  onSelectDataset?: (dataset: Dataset) => void;
  onOpenImport?: () => void;
}

type RiskFilter = 'All' | 'High' | 'Medium' | 'Low';
type PanelMode = 'inspect' | 'scorer';

function mapLiveRetentionToRows(retention: RetentionResponse): ChurnPredictionRow[] {
  return retention.customers.map((c, index) => {
    const prob = Number(c.riskScore.toFixed(4));
    const riskTier: 'High' | 'Medium' | 'Low' =
      prob >= 0.7 ? 'High' : prob >= 0.4 ? 'Medium' : 'Low';
    const topDriver =
      c.contract === 'Month-to-month' && c.tenure <= 6
        ? `Month-to-month · ${c.tenure} mo tenure`
        : c.monthlyCharges >= 85
          ? `Monthly charges: $${c.monthlyCharges.toFixed(2)}`
          : `${c.contract} · ${c.tenure} mo tenure`;
    const recommendedAction =
      c.contract === 'Month-to-month'
        ? 'Evaluate annual plan migration offer'
        : 'Schedule proactive account review';
    return {
      rowId: `${c.customerID}-${index}`,
      customerId: c.customerID,
      segment: c.contract,
      salesValue: c.monthlyCharges,
      quantityValue: c.tenure,
      churnProbability: prob,
      riskTier,
      topDriver,
      recommendedAction,
    };
  });
}

function mapBatchScoredDatasetToRows(dataset: Dataset, activeSegment: string): ChurnPredictionRow[] {
  return dataset.rows
    .filter((r) => activeSegment === 'All' || String(r[dataset.segmentColumn] ?? '') === activeSegment)
    .map((r, idx) => {
      const scorePct = Number(r['RiskScore'] ?? 0);
      const prob = Math.min(1, Math.max(0, scorePct / 100));
      const riskTier: 'High' | 'Medium' | 'Low' =
        prob >= 0.7 ? 'High' : prob >= 0.4 ? 'Medium' : 'Low';
      const contract = String(r['Contract'] ?? '');
      const tenure = Number(r['Tenure'] ?? 0);
      const charges = Number(r['MonthlyCharges'] ?? 0);
      return {
        rowId: `${String(r['CustomerID'] ?? idx)}-${idx}`,
        customerId: String(r['CustomerID'] ?? `ROW-${idx + 1}`),
        segment: contract,
        salesValue: charges,
        quantityValue: tenure,
        churnProbability: prob,
        riskTier,
        topDriver: `${contract} · ${tenure} mo tenure`,
        recommendedAction:
          contract === 'Month-to-month'
            ? 'Evaluate annual plan migration offer'
            : 'Schedule proactive account review',
      };
    });
}

export function ChurnPredictionsView({
  dataset,
  activeSegment,
  onSegmentChange,
  liveDataset = null,
  onSelectDataset,
  onOpenImport,
}: ChurnPredictionsViewProps) {
  const isLiveTelco = dataset.id === 'telco_churn_live';
  const isScoredBatch = dataset.sourceKind === 'uploaded_telco_scored';
  const isCompatible = isLiveTelco || isScoredBatch;

  const [riskFilter, setRiskFilter] = useState<RiskFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRow, setSelectedRow] = useState<ChurnPredictionRow | null>(null);

  const [budget, setBudget] = useState(50);
  const [liveRetention, setLiveRetention] = useState<RetentionResponse | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [customerDetail, setCustomerDetail] = useState<CustomerDetailResponse | null>(null);
  const [customerShap, setCustomerShap] = useState<CustomerShapExplanation | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const retentionReqId = useRef(0);

  const [panelMode, setPanelMode] = useState<PanelMode>('inspect');
  const [predictForm, setPredictForm] = useState<PredictionRequestPayload>({
    gender: 'Female',
    SeniorCitizen: 0,
    Partner: 'No',
    Dependents: 'No',
    tenure: 3,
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
    MonthlyCharges: 89.5,
    TotalCharges: 268.5,
  });
  const [predictResult, setPredictResult] = useState<PredictionResponse | null>(null);
  const [predictError, setPredictError] = useState<string | null>(null);
  const [predictPending, setPredictPending] = useState(false);

  const segmentCounts = useMemo(() => computeSegmentCounts(dataset), [dataset]);
  const segmentOptions = useMemo(() => ['All', ...segmentCounts.map((s) => s.label)], [segmentCounts]);

  useEffect(() => {
    if (!isLiveTelco) return;
    const reqId = ++retentionReqId.current;
    const contractParam = activeSegment === 'All' ? 'all' : activeSegment;

    async function loadRetention() {
      try {
        const res = await fetchRetention(contractParam, budget);
        if (reqId !== retentionReqId.current) return;
        setLiveRetention(res);
        setLiveError(null);
      } catch (err) {
        if (reqId !== retentionReqId.current) return;
        setLiveError(err instanceof Error ? err.message : 'Unable to fetch retention ranking');
      }
    }

    void loadRetention();
  }, [isLiveTelco, activeSegment, budget, retryTick]);

  const predictions = useMemo(() => {
    if (isLiveTelco && liveRetention) {
      return mapLiveRetentionToRows(liveRetention);
    }
    if (isScoredBatch) {
      return mapBatchScoredDatasetToRows(dataset, activeSegment);
    }
    return [];
  }, [isLiveTelco, isScoredBatch, liveRetention, dataset, activeSegment]);

  const summary = useMemo(() => {
    const highRisk = predictions.filter((p) => p.riskTier === 'High');
    const medRisk = predictions.filter((p) => p.riskTier === 'Medium');
    const avgProb =
      predictions.length > 0
        ? (predictions.reduce((sum, p) => sum + p.churnProbability, 0) / predictions.length) * 100
        : 0;
    const revenueAtRisk = highRisk.reduce((sum, p) => sum + p.salesValue, 0);

    return {
      highCount: highRisk.length,
      medCount: medRisk.length,
      avgProb: avgProb.toFixed(1),
      revenueAtRisk: Math.round(revenueAtRisk),
    };
  }, [predictions]);

  const filteredPredictions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return predictions
      .filter((p) => riskFilter === 'All' || p.riskTier === riskFilter)
      .filter(
        (p) =>
          !q ||
          p.customerId.toLowerCase().includes(q) ||
          p.segment.toLowerCase().includes(q) ||
          p.topDriver.toLowerCase().includes(q)
      )
      .sort((a, b) => b.churnProbability - a.churnProbability || a.customerId.localeCompare(b.customerId));
  }, [predictions, riskFilter, searchQuery]);

  const activeTarget = selectedRow ?? filteredPredictions[0] ?? null;

  useEffect(() => {
    if (!isLiveTelco || !activeTarget) {
      setCustomerDetail(null);
      setCustomerShap(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    Promise.all([
      fetchCustomerDetail(activeTarget.customerId),
      fetchCustomerExplanation(activeTarget.customerId).catch(() => null),
    ])
      .then(([detail, shapExp]) => {
        if (!cancelled) {
          setCustomerDetail(detail);
          setCustomerShap(shapExp);
          if (detail.attributes) {
            setPredictForm(detail.attributes);
          } else {
            setPredictForm((prev) => ({
              ...prev,
              Contract: detail.contract,
              tenure: detail.tenure,
              MonthlyCharges: Number(detail.monthlyCharges.toFixed(2)),
              TotalCharges: Number((detail.monthlyCharges * Math.max(1, detail.tenure)).toFixed(2)),
            }));
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCustomerDetail(null);
          setCustomerShap(null);
        }
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isLiveTelco, activeTarget?.customerId]);

  const handlePredictSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setPredictError(null);
    setPredictPending(true);
    try {
      const result = await postPredict(predictForm);
      setPredictResult(result);
    } catch (err) {
      setPredictError(err instanceof Error ? err.message : 'Live prediction failed');
    } finally {
      setPredictPending(false);
    }
  };

  const handleExportCsv = () => {
    const headers = ['Customer_ID', 'Contract', 'Churn_Probability', 'Risk_Tier', 'Primary_Note'];
    const rows = filteredPredictions.slice(0, 500).map((r) =>
      [r.customerId, r.segment, r.churnProbability.toFixed(4), r.riskTier, `"${r.topDriver}"`].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${dataset.id}_churn_predictions.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Prevent unrelated datasets from receiving telecom churn predictions
  if (!isCompatible) {
    return (
      <div className="mx-auto max-w-[1440px] px-6 py-7 lg:px-8">
        <h1 className="text-[28px] font-bold tracking-tight text-[#17212B] leading-tight">
          Churn predictions
        </h1>
        <p className="mt-1.5 text-sm text-[#64748B]">
          Active dataset: <span className="font-semibold text-[#17212B]">{dataset.fileName}</span>
        </p>

        <div className="mt-6 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-6">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#F59E0B]" />
            <div>
              <h2 className="text-base font-bold text-[#17212B]">
                Telecom churn scoring unavailable for this dataset schema
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#64748B]">
                The trained churn model requires telecom customer attributes (<span className="font-mono text-[#17212B]">Contract</span>, <span className="font-mono text-[#17212B]">tenure</span>, <span className="font-mono text-[#17212B]">MonthlyCharges</span>, <span className="font-mono text-[#17212B]">InternetService</span>, etc.). To preserve ML integrity, RetainIQ will not generate fabricated churn scores for unrelated domains such as <span className="font-semibold text-[#17212B]">{dataset.fileName}</span>.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                {liveDataset && onSelectDataset && (
                  <button
                    type="button"
                    onClick={() => onSelectDataset(liveDataset)}
                    className="rounded-lg bg-[#006D70] px-4 py-2 text-xs font-semibold text-white hover:bg-[#00575A]"
                  >
                    Switch to live Telco dataset
                  </button>
                )}
                {onOpenImport && (
                  <button
                    type="button"
                    onClick={onOpenImport}
                    className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#17212B] hover:bg-[#F7F9FA]"
                  >
                    Map compatible telecom columns
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const maxBudget = isLiveTelco ? Math.max(1, liveRetention?.segment_size ?? 1409) : predictions.length;
  const clampedBudget = Math.min(budget, Math.max(1, maxBudget));

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-7 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#17212B] leading-tight">
            Churn predictions
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-sm text-[#64748B]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#17212B]">
              <FileText className="h-4 w-4 text-[#64748B]" />
              {dataset.fileName}
            </span>
            <span className="text-[#CBD5E1]">|</span>
            <span className="tabular-nums text-[#64748B]">
              {isLiveTelco && liveRetention
                ? `${liveRetention.returned_count.toLocaleString()} of ${liveRetention.segment_size.toLocaleString()} ranked held-out accounts`
                : `${predictions.length.toLocaleString()} batch-scored uploaded accounts`}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#006D70] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#00575A] whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" />
          Export predictions
        </button>
      </div>

      {liveError && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-xs text-[#92400E]"
        >
          <span>Live retention request failed: {liveError}</span>
          <button
            type="button"
            onClick={() => setRetryTick((t) => t + 1)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#FDE68A] bg-white px-2.5 py-1 font-semibold text-[#92400E] hover:bg-[#FEF3C7]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      <hr className="my-5 border-[#E2E8F0]" />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="text-xs font-medium text-[#64748B]">High-risk accounts (≥70%)</div>
          <div className="mt-1.5 text-2xl font-bold text-[#DC2626] tabular-nums">
            {summary.highCount.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-[#64748B] tabular-nums">
            {summary.medCount.toLocaleString()} medium-risk (40–69%)
          </div>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="text-xs font-medium text-[#64748B]">Mean predicted risk</div>
          <div className="mt-1.5 text-2xl font-bold text-[#17212B] tabular-nums">
            {summary.avgProb}%
          </div>
          <div className="mt-1 text-xs text-[#64748B]">Across active outreach window</div>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="text-xs font-medium text-[#64748B]">Monthly charges at high risk</div>
          <div className="mt-1.5 text-2xl font-bold text-[#17212B] tabular-nums">
            ${summary.revenueAtRisk.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-[#64748B]">Recurring billing exposure</div>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="text-xs font-medium text-[#64748B]">
            {isLiveTelco ? 'Segment historical churn' : 'Batch scoring mode'}
          </div>
          <div className="mt-1.5 text-2xl font-bold text-[#006D70] tabular-nums">
            {isLiveTelco && liveRetention
              ? `${(liveRetention.segment_historical_churn_rate * 100).toFixed(1)}%`
              : `${predictions.length.toLocaleString()}`}
          </div>
          <div className="mt-1 text-xs text-[#64748B] tabular-nums">
            {isLiveTelco && liveRetention
              ? `${liveRetention.segment_historical_churn_count.toLocaleString()} churned in held-out segment`
              : 'Uploaded accounts without ground-truth labels'}
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-sm font-bold text-[#17212B]">Contract:</span>
          {segmentOptions.map((reg) => {
            const active = activeSegment === reg;
            return (
              <button
                key={reg}
                type="button"
                onClick={() => {
                  setSelectedRow(null);
                  onSegmentChange(reg);
                }}
                aria-pressed={active}
                className={`whitespace-nowrap shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                  active
                    ? 'bg-[#006D70] font-semibold text-white'
                    : 'border border-[#E2E8F0] bg-white text-[#17212B] hover:bg-[#F1F5F9]'
                }`}
              >
                {reg}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isLiveTelco && (
            <label className="flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs">
              <span className="font-medium text-[#64748B] whitespace-nowrap">Contact budget</span>
              <input
                type="range"
                aria-label="Customers to contact"
                min={1}
                max={maxBudget}
                value={clampedBudget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="w-28 accent-[#006D70]"
              />
              <span className="font-bold text-[#17212B] tabular-nums w-8 text-right">{clampedBudget}</span>
            </label>
          )}

          <div className="flex items-center gap-1 rounded-lg bg-[#E2E8F0]/60 p-1">
            {(['All', 'High', 'Medium', 'Low'] as RiskFilter[]).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setRiskFilter(tier)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  riskFilter === tier
                    ? 'bg-white font-semibold text-[#17212B] shadow-xs'
                    : 'text-[#64748B] hover:text-[#17212B]'
                }`}
              >
                {tier === 'All' ? 'All tiers' : `${tier} risk`}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-52">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter ID or segment..."
              className="h-9 w-full rounded-lg border border-[#E2E8F0] bg-white pr-3 pl-9 text-sm text-[#17212B] placeholder:text-[#94A3B8] focus:border-[#006D70] focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-3 items-start">
        <section className="lg:col-span-2 rounded-xl border border-[#E2E8F0] bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-bold text-[#17212B]">Account risk rankings</h2>
            <span className="text-xs text-[#64748B] tabular-nums">
              Showing {Math.min(isLiveTelco ? clampedBudget : 100, filteredPredictions.length)} of{' '}
              {filteredPredictions.length.toLocaleString()}
            </span>
          </div>

          <div className="mt-4 overflow-x-auto max-h-[540px]">
            <table className="w-full border-collapse text-left text-[13.5px]">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                  <th className="py-2.5 pr-3">Account</th>
                  <th className="px-3 py-2.5">Contract</th>
                  <th className="px-3 py-2.5">Risk level</th>
                  <th className="px-3 py-2.5">Churn prob.</th>
                  <th className="py-2.5 pl-3">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredPredictions.slice(0, isLiveTelco ? clampedBudget : 100).map((row) => {
                  const isSelected = activeTarget?.rowId === row.rowId;
                  return (
                    <tr
                      key={row.rowId}
                      onClick={() => setSelectedRow(row)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#E6F4F4]/50' : 'hover:bg-[#F7F9FA]'
                      }`}
                    >
                      <td className="py-3 pr-3 font-semibold text-[#17212B] tabular-nums">
                        {row.customerId}
                      </td>
                      <td className="px-3 py-3 text-[#64748B]">{row.segment}</td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                            row.riskTier === 'High'
                              ? 'text-[#DC2626]'
                              : row.riskTier === 'Medium'
                                ? 'text-[#F59E0B]'
                                : 'text-[#16A34A]'
                          }`}
                        >
                          {row.riskTier === 'High' && <ShieldAlert className="h-3.5 w-3.5" />}
                          {row.riskTier === 'Medium' && <AlertTriangle className="h-3.5 w-3.5" />}
                          {row.riskTier === 'Low' && <CheckCircle2 className="h-3.5 w-3.5" />}
                          {row.riskTier}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="h-2 w-20 overflow-hidden rounded-full bg-[#F1F5F9]">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.round(row.churnProbability * 100)}%`,
                                backgroundColor:
                                  row.riskTier === 'High'
                                    ? '#DC2626'
                                    : row.riskTier === 'Medium'
                                      ? '#F59E0B'
                                      : '#16A34A',
                              }}
                            />
                          </div>
                          <span className="font-semibold tabular-nums text-[#17212B]">
                            {(row.churnProbability * 100).toFixed(1)}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 pl-3 text-[#64748B]">{row.topDriver}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right Side: SHAP Customer Inspector + Live /api/predict Scorer */}
        <aside className="rounded-xl border border-[#E2E8F0] bg-white p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-bold text-[#17212B]">
              {panelMode === 'inspect' ? 'SHAP risk breakdown' : 'Live model scorer'}
            </h2>
            {isLiveTelco && (
              <div className="flex rounded-lg bg-[#F1F5F9] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPanelMode('inspect')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    panelMode === 'inspect' ? 'bg-white text-[#17212B] shadow-xs' : 'text-[#64748B]'
                  }`}
                >
                  Inspect
                </button>
                <button
                  type="button"
                  onClick={() => setPanelMode('scorer')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                    panelMode === 'scorer' ? 'bg-white text-[#17212B] shadow-xs' : 'text-[#64748B]'
                  }`}
                >
                  <Sparkles className="h-3 w-3 text-[#006D70]" />
                  Score
                </button>
              </div>
            )}
          </div>

          {panelMode === 'inspect' ? (
            activeTarget ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-[#17212B] tabular-nums">
                      {activeTarget.customerId}
                    </span>
                    <span className="text-sm font-bold text-[#006D70] tabular-nums">
                      {(activeTarget.churnProbability * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-[#64748B] tabular-nums">
                    <div>
                      Monthly:{' '}
                      <span className="font-semibold text-[#17212B]">
                        ${activeTarget.salesValue.toFixed(2)}
                      </span>
                    </div>
                    <div>
                      Tenure:{' '}
                      <span className="font-semibold text-[#17212B]">
                        {activeTarget.quantityValue} mo
                      </span>
                    </div>
                  </div>
                  {isLiveTelco && (
                    <div className="mt-2 border-t border-[#E2E8F0] pt-2 text-xs text-[#64748B]">
                      Historical outcome:{' '}
                      <span className="font-semibold text-[#17212B]">
                        {detailLoading
                          ? 'Loading…'
                          : customerDetail
                            ? customerDetail.historicalChurn
                              ? 'Churned'
                              : 'Retained'
                            : 'Held-out record'}
                      </span>
                    </div>
                  )}
                </div>

                {customerShap ? (
                  <div className="space-y-3">
                    <div>
                      <div className="text-xs font-semibold text-[#DC2626]">
                        Factors increasing predicted risk
                      </div>
                      <ul className="mt-1.5 space-y-1.5 text-xs">
                        {customerShap.top_increasing_factors.slice(0, 3).map((f) => (
                          <li
                            key={f.feature}
                            className="flex items-start justify-between gap-2 rounded-md bg-[#FEF2F2] px-2.5 py-1.5 text-[#17212B]"
                          >
                            <span className="leading-snug">{f.description}</span>
                            <span className="shrink-0 font-mono font-semibold text-[#DC2626] tabular-nums">
                              +{f.shap_value.toFixed(2)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {customerShap.top_decreasing_factors.length > 0 && (
                      <div>
                        <div className="text-xs font-semibold text-[#16A34A]">
                          Factors decreasing predicted risk
                        </div>
                        <ul className="mt-1.5 space-y-1.5 text-xs">
                          {customerShap.top_decreasing_factors.slice(0, 3).map((f) => (
                            <li
                              key={f.feature}
                              className="flex items-start justify-between gap-2 rounded-md bg-[#F0FDF4] px-2.5 py-1.5 text-[#17212B]"
                            >
                              <span className="leading-snug">{f.description}</span>
                              <span className="shrink-0 font-mono font-semibold text-[#16A34A] tabular-nums">
                                {f.shap_value.toFixed(2)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <p className="text-[11px] leading-relaxed text-[#64748B]">
                      SHAP values reflect model feature attributions (log-odds shift), not proven causal drivers.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-[#64748B]">
                    {isLiveTelco
                      ? 'Select a held-out customer to view SHAP attributions.'
                      : 'Batch-scored predictions do not have stored database SHAP context; use the Live Scorer or Explainable AI tab for individual explanations.'}
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-3 text-sm text-[#64748B]">Select an account row to inspect predictions.</p>
            )
          ) : (
            <form onSubmit={handlePredictSubmit} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="font-medium text-[#64748B]">Contract</span>
                  <select
                    value={predictForm.Contract}
                    onChange={(e) =>
                      setPredictForm((p) => ({
                        ...p,
                        Contract: e.target.value as PredictionRequestPayload['Contract'],
                      }))
                    }
                    className="h-8 w-full rounded-md border border-[#E2E8F0] bg-white px-2 text-[#17212B]"
                  >
                    <option value="Month-to-month">Month-to-month</option>
                    <option value="One year">One year</option>
                    <option value="Two year">Two year</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-[#64748B]">Tenure (mo)</span>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={predictForm.tenure}
                    onChange={(e) =>
                      setPredictForm((p) => ({ ...p, tenure: Math.max(0, Number(e.target.value)) }))
                    }
                    className="h-8 w-full rounded-md border border-[#E2E8F0] bg-white px-2 text-[#17212B] tabular-nums"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-[#64748B]">Monthly ($)</span>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={predictForm.MonthlyCharges}
                    onChange={(e) =>
                      setPredictForm((p) => ({ ...p, MonthlyCharges: Math.max(0, Number(e.target.value)) }))
                    }
                    className="h-8 w-full rounded-md border border-[#E2E8F0] bg-white px-2 text-[#17212B] tabular-nums"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-[#64748B]">Internet</span>
                  <select
                    value={predictForm.InternetService}
                    onChange={(e) => {
                      const internet = e.target.value as PredictionRequestPayload['InternetService'];
                      setPredictForm((p) => ({
                        ...p,
                        InternetService: internet,
                        OnlineSecurity: internet === 'No' ? 'No internet service' : 'No',
                        OnlineBackup: internet === 'No' ? 'No internet service' : 'No',
                        DeviceProtection: internet === 'No' ? 'No internet service' : 'No',
                        TechSupport: internet === 'No' ? 'No internet service' : 'No',
                        StreamingTV: internet === 'No' ? 'No internet service' : 'Yes',
                        StreamingMovies: internet === 'No' ? 'No internet service' : 'Yes',
                      }));
                    }}
                    className="h-8 w-full rounded-md border border-[#E2E8F0] bg-white px-2 text-[#17212B]"
                  >
                    <option value="Fiber optic">Fiber optic</option>
                    <option value="DSL">DSL</option>
                    <option value="No">No</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-medium text-[#64748B]">Payment method</span>
                <select
                  value={predictForm.PaymentMethod}
                  onChange={(e) =>
                    setPredictForm((p) => ({
                      ...p,
                      PaymentMethod: e.target.value as PredictionRequestPayload['PaymentMethod'],
                    }))
                  }
                  className="h-8 w-full rounded-md border border-[#E2E8F0] bg-white px-2 text-[#17212B]"
                >
                  <option value="Electronic check">Electronic check</option>
                  <option value="Mailed check">Mailed check</option>
                  <option value="Bank transfer (automatic)">Bank transfer (automatic)</option>
                  <option value="Credit card (automatic)">Credit card (automatic)</option>
                </select>
              </label>

              <button
                type="submit"
                disabled={predictPending}
                className="inline-flex h-9 w-full items-center justify-center rounded-lg bg-[#006D70] px-3 font-semibold text-white hover:bg-[#00575A] disabled:opacity-50"
              >
                {predictPending ? 'Scoring…' : 'Score with live model'}
              </button>

              {predictError && (
                <p className="rounded-md bg-[#FEF2F2] px-2.5 py-2 text-[#DC2626]">{predictError}</p>
              )}

              {predictResult && (
                <div className="space-y-2 rounded-lg border border-[#006D70]/30 bg-[#E6F4F4]/50 p-3">
                  <div className="flex items-baseline justify-between">
                    <span className="font-medium text-[#17212B]">Predicted churn risk</span>
                    <span className="text-lg font-bold text-[#006D70] tabular-nums">
                      {Math.round(predictResult.riskScore * 100)}%
                    </span>
                  </div>
                  <div className="text-[11px] text-[#64748B]">
                    Model: <span className="font-mono">{predictResult.modelVersion}</span>
                  </div>
                  {predictResult.explanation && (
                    <div className="border-t border-[#E2E8F0] pt-2 text-[11px] text-[#17212B]">
                      <span className="font-semibold">Top risk drivers:</span>{' '}
                      {predictResult.explanation.top_increasing_factors
                        .slice(0, 3)
                        .map((f) => f.description)
                        .join(' · ') || 'None positive'}
                    </div>
                  )}
                </div>
              )}
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}

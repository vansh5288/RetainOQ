import { AlertTriangle, CheckCircle2, Download, FileText, RotateCcw, Search, ShieldAlert, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { computeChurnPredictions, computeSegmentCounts } from '../data/datasets';
import {
  fetchCustomerDetail,
  fetchRetention,
  postPredict,
  type CustomerDetailResponse,
  type PredictionRequestPayload,
  type PredictionResponse,
  type RetentionResponse,
} from '../lib/api';
import type { ChurnPredictionRow, Dataset } from '../types/dataset';

interface ChurnPredictionsViewProps {
  dataset: Dataset;
  activeSegment: string;
  onSegmentChange: (segment: string) => void;
}

type RiskFilter = 'All' | 'High' | 'Medium' | 'Low';
type PanelMode = 'simulator' | 'scorer';

function mapLiveRetentionToRows(retention: RetentionResponse): ChurnPredictionRow[] {
  return retention.customers.map((c, index) => {
    const prob = Number(c.riskScore.toFixed(4));
    const riskTier: 'High' | 'Medium' | 'Low' =
      prob >= 0.75 ? 'High' : prob >= 0.45 ? 'Medium' : 'Low';
    const topDriver =
      c.contract === 'Month-to-month' && c.tenure <= 6
        ? `Month-to-month · ${c.tenure} mo tenure`
        : c.monthlyCharges >= 85
          ? `High monthly charge ($${c.monthlyCharges.toFixed(2)})`
          : `${c.contract} · ${c.tenure} mo tenure`;
    const recommendedAction =
      c.contract === 'Month-to-month'
        ? 'Offer 1-year loyalty migration credit'
        : 'Schedule proactive account health check-in';
    return {
      rowId: `${c.customerID}-${index}`,
      customerId: c.customerID,
      segment: c.contract,
      salesValue: c.monthlyCharges,
      quantityValue: c.tenure,
      discountValue: 0,
      churnProbability: prob,
      riskTier,
      topDriver,
      recommendedAction,
      retentionLiftPotential: Math.round(c.monthlyCharges * 12 * prob * 0.45),
    };
  });
}

export function ChurnPredictionsView({
  dataset,
  activeSegment,
  onSegmentChange,
}: ChurnPredictionsViewProps) {
  const isLiveTelco = dataset.id === 'telco_churn_live';
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRow, setSelectedRow] = useState<ChurnPredictionRow | null>(null);
  const [discountAdjustment, setDiscountAdjustment] = useState(0);
  const [engagementBoost, setEngagementBoost] = useState(15);

  // Live backend controls & state
  const [budget, setBudget] = useState(50);
  const [liveRetention, setLiveRetention] = useState<RetentionResponse | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [customerDetail, setCustomerDetail] = useState<CustomerDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const retentionReqId = useRef(0);

  // Live POST /api/predict scorer state
  const [panelMode, setPanelMode] = useState<PanelMode>('simulator');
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
  const regionOptions = useMemo(() => ['All', ...segmentCounts.map((s) => s.label)], [segmentCounts]);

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
    return computeChurnPredictions(dataset, activeSegment);
  }, [isLiveTelco, liveRetention, dataset, activeSegment]);

  const summary = useMemo(() => {
    const highRisk = predictions.filter((p) => p.riskTier === 'High');
    const medRisk = predictions.filter((p) => p.riskTier === 'Medium');
    const avgProb =
      predictions.length > 0
        ? (predictions.reduce((sum, p) => sum + p.churnProbability, 0) / predictions.length) * 100
        : 0;
    const revenueAtRisk = highRisk.reduce((sum, p) => sum + p.salesValue, 0);
    const totalLift = predictions.reduce((sum, p) => sum + p.retentionLiftPotential, 0);

    return {
      highCount: highRisk.length,
      medCount: medRisk.length,
      avgProb: avgProb.toFixed(1),
      revenueAtRisk: Math.round(revenueAtRisk),
      totalLift: Math.round(totalLift),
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
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    fetchCustomerDetail(activeTarget.customerId)
      .then((detail) => {
        if (!cancelled) {
          setCustomerDetail(detail);
          setPredictForm((prev) => ({
            ...prev,
            Contract: detail.contract,
            tenure: detail.tenure,
            MonthlyCharges: Number(detail.monthlyCharges.toFixed(2)),
            TotalCharges: Number((detail.monthlyCharges * Math.max(1, detail.tenure)).toFixed(2)),
          }));
        }
      })
      .catch(() => {
        if (!cancelled) setCustomerDetail(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isLiveTelco, activeTarget?.customerId]);

  const simulatedProbability = useMemo(() => {
    if (!activeTarget) return 0;
    const discEffect = discountAdjustment * 0.008;
    const engEffect = engagementBoost * 0.0045;
    return Number(
      Math.min(0.95, Math.max(0.04, activeTarget.churnProbability - discEffect - engEffect)).toFixed(2)
    );
  }, [activeTarget, discountAdjustment, engagementBoost]);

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
    const headers = ['Customer_ID', 'Segment', 'Churn_Probability', 'Risk_Tier', 'Top_Driver', 'Recommended_Action'];
    const rows = filteredPredictions.slice(0, 500).map((r) =>
      [
        r.customerId,
        r.segment,
        r.churnProbability.toFixed(4),
        r.riskTier,
        `"${r.topDriver}"`,
        `"${r.recommendedAction}"`,
      ].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${dataset.id}_churn_predictions.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const maxBudget = isLiveTelco ? Math.max(1, liveRetention?.segment_size ?? 1409) : predictions.length;
  const clampedBudget = Math.min(budget, maxBudget);

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-7 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-gray-900 leading-tight">
            Churn predictions
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-sm text-gray-600">
            <span className="inline-flex items-center gap-1.5 font-semibold text-gray-900">
              <FileText className="h-4 w-4 text-gray-500" />
              {dataset.fileName}
            </span>
            <span className="text-gray-300">|</span>
            <span className="tabular-nums text-gray-500">
              {isLiveTelco && liveRetention
                ? `${liveRetention.returned_count.toLocaleString()} of ${liveRetention.segment_size.toLocaleString()} ranked from live model`
                : `${predictions.length.toLocaleString()} scored records`}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0D7A74] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0A645F] whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" />
          Export predictions
        </button>
      </div>

      {liveError && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900"
        >
          <span>Live retention request failed: {liveError}</span>
          <button
            type="button"
            onClick={() => setRetryTick((t) => t + 1)}
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      <hr className="my-5 border-gray-200" />

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="text-xs font-medium text-gray-500">High-risk accounts</div>
          <div className="mt-1.5 text-2xl font-bold text-[#E86452] tabular-nums">
            {summary.highCount.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-gray-500 tabular-nums">
            {summary.medCount.toLocaleString()} medium-risk watchlist
          </div>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="text-xs font-medium text-gray-500">Average churn probability</div>
          <div className="mt-1.5 text-2xl font-bold text-gray-900 tabular-nums">
            {summary.avgProb}%
          </div>
          <div className="mt-1 text-xs text-gray-500">Across active filter scope</div>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="text-xs font-medium text-gray-500">
            {isLiveTelco ? 'Monthly charges at high risk' : 'Value at high risk'}
          </div>
          <div className="mt-1.5 text-2xl font-bold text-gray-900 tabular-nums">
            ${summary.revenueAtRisk.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-gray-500">Based on {dataset.primaryMetricColumn}</div>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="text-xs font-medium text-gray-500">
            {isLiveTelco ? 'Segment historical churn' : 'Estimated retention lift'}
          </div>
          <div className="mt-1.5 text-2xl font-bold text-[#0D7A74] tabular-nums">
            {isLiveTelco && liveRetention
              ? `${(liveRetention.segment_historical_churn_rate * 100).toFixed(1)}%`
              : `$${summary.totalLift.toLocaleString()}`}
          </div>
          <div className="mt-1 text-xs text-gray-500 tabular-nums">
            {isLiveTelco && liveRetention
              ? `${liveRetention.segment_historical_churn_count.toLocaleString()} churned in segment`
              : 'Recoverable with targeted outreach'}
          </div>
        </div>
      </div>

      {/* Filter Row */}
      <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-sm font-bold text-gray-900">
            {dataset.segmentColumn || 'Region'}:
          </span>
          {regionOptions.map((reg) => {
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
                    ? 'bg-[#0D7A74] font-semibold text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200/80'
                }`}
              >
                {reg}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isLiveTelco && (
            <label className="flex items-center gap-2.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs">
              <span className="font-medium text-gray-600 whitespace-nowrap">Contact budget</span>
              <input
                type="range"
                aria-label="Customers to contact"
                min={1}
                max={maxBudget}
                value={clampedBudget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="w-28 accent-[#0D7A74]"
              />
              <span className="font-bold text-gray-900 tabular-nums w-8 text-right">{clampedBudget}</span>
            </label>
          )}

          <div className="flex items-center gap-1 rounded-lg bg-gray-100 p-1">
            {(['All', 'High', 'Medium', 'Low'] as RiskFilter[]).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setRiskFilter(tier)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  riskFilter === tier
                    ? 'bg-white font-semibold text-gray-900 shadow-xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {tier === 'All' ? 'All tiers' : `${tier} risk`}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-52">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter ID or driver..."
              className="h-9 w-full rounded-lg border border-gray-200 bg-white pr-3 pl-9 text-sm text-gray-800 placeholder:text-gray-400 focus:border-[#0D7A74] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Main Split: Scored Accounts Table + Retention Simulator / Live Scorer */}
      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-3 items-start">
        {/* Table (2 columns) */}
        <section className="lg:col-span-2 rounded-xl border border-gray-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-bold text-gray-900">Account risk rankings</h2>
            <span className="text-xs text-gray-500 tabular-nums">
              Showing {Math.min(isLiveTelco ? clampedBudget : 25, filteredPredictions.length)} of{' '}
              {filteredPredictions.length.toLocaleString()}
            </span>
          </div>

          <div className="mt-4 overflow-x-auto max-h-[540px]">
            <table className="w-full border-collapse text-left text-[13.5px]">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-gray-200 text-xs font-medium text-gray-600">
                  <th className="py-2.5 pr-3">Account</th>
                  <th className="px-3 py-2.5">{dataset.segmentColumn || 'Region'}</th>
                  <th className="px-3 py-2.5">Risk level</th>
                  <th className="px-3 py-2.5">Churn prob.</th>
                  <th className="py-2.5 pl-3">Primary driver</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200/80">
                {filteredPredictions.slice(0, isLiveTelco ? clampedBudget : 25).map((row) => {
                  const isSelected = activeTarget?.rowId === row.rowId;
                  return (
                    <tr
                      key={row.rowId}
                      onClick={() => setSelectedRow(row)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#F0FAF7]' : 'hover:bg-gray-50/80'
                      }`}
                    >
                      <td className="py-3 pr-3 font-semibold text-gray-900 tabular-nums">
                        {row.customerId}
                      </td>
                      <td className="px-3 py-3 text-gray-600">{row.segment}</td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                            row.riskTier === 'High'
                              ? 'text-[#E86452]'
                              : row.riskTier === 'Medium'
                                ? 'text-[#D98218]'
                                : 'text-[#0D7A74]'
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
                          <div className="h-2 w-20 overflow-hidden rounded-full bg-gray-100">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.round(row.churnProbability * 100)}%`,
                                backgroundColor:
                                  row.riskTier === 'High'
                                    ? '#FA7F6F'
                                    : row.riskTier === 'Medium'
                                      ? '#FBBF42'
                                      : '#0D7A74',
                              }}
                            />
                          </div>
                          <span className="font-semibold tabular-nums text-gray-800">
                            {Math.round(row.churnProbability * 100)}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 pl-3 text-gray-600">{row.topDriver}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right Side: Retention Simulator + Live /api/predict Scorer */}
        <aside className="rounded-xl border border-gray-200 bg-white p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-bold text-gray-900">
              {panelMode === 'simulator' ? 'Retention simulator' : 'Live model scorer'}
            </h2>
            {isLiveTelco && (
              <div className="flex rounded-lg bg-gray-100 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPanelMode('simulator')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    panelMode === 'simulator' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-600'
                  }`}
                >
                  Inspect
                </button>
                <button
                  type="button"
                  onClick={() => setPanelMode('scorer')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                    panelMode === 'scorer' ? 'bg-white text-gray-900 shadow-xs' : 'text-gray-600'
                  }`}
                >
                  <Sparkles className="h-3 w-3 text-[#0D7A74]" />
                  Score
                </button>
              </div>
            )}
          </div>

          {panelMode === 'simulator' ? (
            activeTarget ? (
              <div className="mt-4 space-y-5">
                <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-gray-900 tabular-nums">
                      {activeTarget.customerId}
                    </span>
                    <span className="text-xs font-medium text-gray-500">{activeTarget.segment}</span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-gray-600 tabular-nums">
                    <div>
                      {dataset.primaryMetricColumn}:{' '}
                      <span className="font-semibold text-gray-900">
                        ${activeTarget.salesValue.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      {isLiveTelco ? 'Tenure:' : 'Discount:'}{' '}
                      <span className="font-semibold text-gray-900">
                        {isLiveTelco
                          ? `${activeTarget.quantityValue} mo`
                          : `${Math.round(activeTarget.discountValue * 100)}%`}
                      </span>
                    </div>
                  </div>
                  {isLiveTelco && (
                    <div className="mt-2 border-t border-gray-200/80 pt-2 text-xs text-gray-600">
                      Historical outcome:{' '}
                      <span className="font-semibold text-gray-900">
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

                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between text-xs font-medium text-gray-700">
                      <span>Loyalty credit / bundle offer</span>
                      <span className="font-semibold text-[#0D7A74] tabular-nums">
                        +{discountAdjustment}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={25}
                      value={discountAdjustment}
                      onChange={(e) => setDiscountAdjustment(Number(e.target.value))}
                      className="mt-2 w-full accent-[#0D7A74]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-medium text-gray-700">
                      <span>Outreach cadence boost</span>
                      <span className="font-semibold text-[#0D7A74] tabular-nums">
                        +{engagementBoost}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={40}
                      value={engagementBoost}
                      onChange={(e) => setEngagementBoost(Number(e.target.value))}
                      className="mt-2 w-full accent-[#0D7A74]"
                    />
                  </div>
                </div>

                <div className="border-t border-gray-200 pt-4">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-medium text-gray-500">Baseline churn risk</span>
                    <span className="text-sm font-semibold text-gray-700 tabular-nums">
                      {Math.round(activeTarget.churnProbability * 100)}%
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between">
                    <span className="text-xs font-semibold text-gray-900">Simulated churn risk</span>
                    <span className="text-xl font-bold text-[#0D7A74] tabular-nums">
                      {Math.round(simulatedProbability * 100)}%
                    </span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-gray-600">
                    <span className="font-semibold text-gray-900">Recommended action:</span>{' '}
                    {activeTarget.recommendedAction}
                  </p>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-gray-500">Select an account row to simulate retention actions.</p>
            )
          ) : (
            <form onSubmit={handlePredictSubmit} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="font-medium text-gray-600">Contract</span>
                  <select
                    value={predictForm.Contract}
                    onChange={(e) =>
                      setPredictForm((p) => ({
                        ...p,
                        Contract: e.target.value as PredictionRequestPayload['Contract'],
                      }))
                    }
                    className="h-8 w-full rounded-md border border-gray-200 bg-white px-2 text-gray-900"
                  >
                    <option value="Month-to-month">Month-to-month</option>
                    <option value="One year">One year</option>
                    <option value="Two year">Two year</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-gray-600">Tenure (mo)</span>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={predictForm.tenure}
                    onChange={(e) =>
                      setPredictForm((p) => ({ ...p, tenure: Math.max(0, Number(e.target.value)) }))
                    }
                    className="h-8 w-full rounded-md border border-gray-200 bg-white px-2 text-gray-900 tabular-nums"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-gray-600">Monthly ($)</span>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={predictForm.MonthlyCharges}
                    onChange={(e) =>
                      setPredictForm((p) => ({ ...p, MonthlyCharges: Math.max(0, Number(e.target.value)) }))
                    }
                    className="h-8 w-full rounded-md border border-gray-200 bg-white px-2 text-gray-900 tabular-nums"
                  />
                </label>

                <label className="space-y-1">
                  <span className="font-medium text-gray-600">Internet</span>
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
                    className="h-8 w-full rounded-md border border-gray-200 bg-white px-2 text-gray-900"
                  >
                    <option value="Fiber optic">Fiber optic</option>
                    <option value="DSL">DSL</option>
                    <option value="No">No</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-medium text-gray-600">Payment method</span>
                <select
                  value={predictForm.PaymentMethod}
                  onChange={(e) =>
                    setPredictForm((p) => ({
                      ...p,
                      PaymentMethod: e.target.value as PredictionRequestPayload['PaymentMethod'],
                    }))
                  }
                  className="h-8 w-full rounded-md border border-gray-200 bg-white px-2 text-gray-900"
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
                className="inline-flex h-9 w-full items-center justify-center rounded-lg bg-[#0D7A74] px-3 font-semibold text-white hover:bg-[#0A645F] disabled:opacity-50"
              >
                {predictPending ? 'Scoring…' : 'Score with live model'}
              </button>

              {predictError && (
                <p className="rounded-md bg-red-50 px-2.5 py-2 text-red-700">{predictError}</p>
              )}

              {predictResult && (
                <div className="rounded-lg border border-[#0D7A74]/30 bg-[#F0FAF7] p-3">
                  <div className="flex items-baseline justify-between">
                    <span className="font-medium text-gray-700">Predicted churn risk</span>
                    <span className="text-lg font-bold text-[#0D7A74] tabular-nums">
                      {Math.round(predictResult.riskScore * 100)}%
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-gray-600">
                    Model: <span className="font-mono">{predictResult.modelVersion}</span>
                  </div>
                </div>
              )}
            </form>
          )}
        </aside>
      </div>
    </div>
  );
}

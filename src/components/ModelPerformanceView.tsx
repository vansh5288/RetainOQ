import { AlertCircle, CheckCircle2, FileText, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { CandidateModelComparison, ModelMetricsResponse } from '../services/api';
import type { Dataset } from '../types/dataset';

interface ModelPerformanceViewProps {
  dataset: Dataset;
  onOpenImportModal: () => void;
  liveMetrics?: ModelMetricsResponse | null;
  liveDataset?: Dataset | null;
  onSelectDataset?: (dataset: Dataset) => void;
}

export function ModelPerformanceView({
  dataset,
  onOpenImportModal,
  liveMetrics = null,
  liveDataset = null,
  onSelectDataset,
}: ModelPerformanceViewProps) {
  const isLiveTelco = dataset.id === 'telco_churn_live' && liveMetrics !== null;
  const [selectedModelName, setSelectedModelName] = useState<string | null>(null);
  const [hoveredRocIndex, setHoveredRocIndex] = useState<number | null>(null);

  const comparisons: CandidateModelComparison[] = useMemo(() => {
    if (!liveMetrics?.model_comparisons) return [];
    return [...liveMetrics.model_comparisons].sort(
      (a, b) => b.cv_average_precision - a.cv_average_precision
    );
  }, [liveMetrics]);

  const activeCandidate = useMemo(() => {
    if (!comparisons.length) return null;
    if (selectedModelName) {
      return comparisons.find((c) => c.name === selectedModelName) ?? comparisons[0];
    }
    return comparisons.find((c) => c.name === liveMetrics?.winner) ?? comparisons[0];
  }, [comparisons, selectedModelName, liveMetrics?.winner]);

  const activeMetricsBlock = activeCandidate?.test_metrics ?? liveMetrics?.winner_test_metrics ?? null;

  const rocPath = useMemo(() => {
    const curve = activeMetricsBlock?.roc_curve ?? [];
    const w = 320;
    const h = 210;
    const padL = 36;
    const padB = 28;
    const padT = 12;
    const padR = 14;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const points = curve.map((pt) => ({
      x: padL + pt.fpr * plotW,
      y: padT + (1 - pt.tpr) * plotH,
      ...pt,
    }));

    const d = points
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(' ');
    const areaD =
      points.length > 0
        ? `${d} L ${(padL + plotW).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${padL.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
        : '';

    return { w, h, padL, padB, padT, padR, plotW, plotH, points, d, areaD };
  }, [activeMetricsBlock]);

  const MODEL_DISPLAY_LABELS: Record<string, string> = {
    xgboost_classifier: 'XGBoost Classifier',
    lightgbm_classifier: 'LightGBM Classifier',
    broad_logistic_regression: 'Full-Feature Logistic Regression',
    broad_random_forest: 'Random Forest Classifier',
    contract_tenure_logistic_baseline: 'Contract & Tenure Logistic Baseline',
  };

  const cvEntries = useMemo(() => {
    if (!liveMetrics) return [];
    const palette = ['#006D70', '#139D91', '#F59E0B', '#16A34A', '#64748B'];
    return Object.entries(liveMetrics.cross_validation_average_precision)
      .sort((a, b) => b[1] - a[1])
      .map(([name, score], idx) => ({
        name,
        label: MODEL_DISPLAY_LABELS[name] ?? name.replace(/_/g, ' '),
        score,
        isWinner: name === liveMetrics.winner,
        color: palette[idx % palette.length],
      }));
  }, [liveMetrics]);

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-7 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#17212B] leading-tight">
            Model performance
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-sm text-[#64748B]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#17212B]">
              <FileText className="h-4 w-4 text-[#64748B]" />
              {dataset.fileName}
            </span>
            <span className="text-[#CBD5E1]">|</span>
            <span className="text-[#64748B]">
              {isLiveTelco && liveMetrics
                ? `${liveMetrics.winner.replace(/_/g, ' ')} (${liveMetrics.model_version})`
                : 'No ground-truth churn outcomes in active dataset'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenImportModal}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#006D70] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#00575A] whitespace-nowrap shrink-0"
        >
          <Upload className="h-4 w-4" />
          Import dataset
        </button>
      </div>

      <hr className="my-5 border-[#E2E8F0]" />

      {!isLiveTelco || !liveMetrics ? (
        <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-6">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#F59E0B]" />
            <div>
              <h2 className="text-base font-bold text-[#17212B]">
                Evaluation unavailable — actual outcomes required.
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#64748B]">
                The active dataset (<span className="font-semibold text-[#17212B]">{dataset.fileName}</span>) does not carry held-out ground-truth churn labels evaluated against a trained model. RetainIQ never fabricates confusion matrices, ROC curves, accuracy, or F1 scores.
              </p>
              {liveDataset && onSelectDataset && (
                <button
                  type="button"
                  onClick={() => onSelectDataset(liveDataset)}
                  className="mt-4 rounded-lg bg-[#006D70] px-4 py-2 text-xs font-semibold text-white hover:bg-[#00575A]"
                >
                  View measured Telco model evaluation
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Top 4 Measured KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#006D70] bg-[#E6F4F4]/50 p-4">
              <div className="text-xs font-medium text-[#64748B]">Test Average Precision</div>
              <div className="mt-1.5 text-2xl font-bold text-[#006D70] tabular-nums">
                {liveMetrics.test_average_precision.toFixed(3)}
              </div>
              <div className="mt-1 text-xs text-[#64748B]">
                PR-AUC on {liveMetrics.test_size.toLocaleString()} held-out accounts
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="text-xs font-medium text-[#64748B]">
                Precision@{liveMetrics.top_100_count}
              </div>
              <div className="mt-1.5 text-2xl font-bold text-[#17212B] tabular-nums">
                {(liveMetrics.precision_at_100 * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-[#64748B] tabular-nums">
                {liveMetrics.precision_at_50 !== undefined
                  ? `Precision@50: ${(liveMetrics.precision_at_50 * 100).toFixed(1)}%`
                  : `Top ${liveMetrics.top_100_count} outreach capture`}
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="text-xs font-medium text-[#64748B]">Lift@{liveMetrics.top_100_count}</div>
              <div className="mt-1.5 text-2xl font-bold text-[#17212B] tabular-nums">
                {liveMetrics.lift_at_100.toFixed(2)}×
              </div>
              <div className="mt-1 text-xs text-[#64748B] tabular-nums">
                vs. {(liveMetrics.overall_churn_rate * 100).toFixed(2)}% baseline churn
              </div>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
              <div className="text-xs font-medium text-[#64748B]">ROC-AUC &amp; Calibration</div>
              <div className="mt-1.5 text-2xl font-bold text-[#17212B] tabular-nums">
                {activeMetricsBlock ? activeMetricsBlock.roc_auc.toFixed(3) : '—'}
              </div>
              <div className="mt-1 text-xs text-[#64748B] tabular-nums">
                {activeMetricsBlock
                  ? `ECE: ${activeMetricsBlock.calibration_error.toFixed(4)} · F1: ${activeMetricsBlock.f1_score.toFixed(3)}`
                  : `${liveMetrics.features_used.length} features`}
              </div>
            </div>
          </div>

          {/* 5-Model Comparison Table */}
          {comparisons.length > 0 && (
            <section className="mt-6 rounded-xl border border-[#E2E8F0] bg-white p-6">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-[16px] font-bold text-[#17212B]">
                    Measured model comparison (5-fold CV &amp; held-out test)
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Selected by 5-fold stratified CV Average Precision on training data only. Click a row to inspect its curves and confusion matrix.
                  </p>
                </div>
                {liveMetrics.class_imbalance && (
                  <span className="rounded-full border border-[#E2E8F0] bg-[#F7F9FA] px-3 py-1 text-xs font-medium text-[#64748B] tabular-nums">
                    Class balance: {(liveMetrics.class_imbalance.positive_rate * 100).toFixed(2)}% churn ({liveMetrics.class_imbalance.imbalance_ratio}:1)
                  </span>
                )}
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                      <th className="py-2.5 pr-3">Model</th>
                      <th className="px-2.5 py-2.5 text-right">CV AP</th>
                      <th className="px-2.5 py-2.5 text-right">Test AP</th>
                      <th className="px-2.5 py-2.5 text-right">ROC-AUC</th>
                      <th className="px-2.5 py-2.5 text-right">Accuracy</th>
                      <th className="px-2.5 py-2.5 text-right">Precision</th>
                      <th className="px-2.5 py-2.5 text-right">Recall</th>
                      <th className="px-2.5 py-2.5 text-right">F1</th>
                      <th className="px-2.5 py-2.5 text-right">P@100</th>
                      <th className="px-2.5 py-2.5 text-right">Lift@100</th>
                      <th className="py-2.5 pl-2.5 text-right">ECE</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                    {comparisons.map((c) => {
                      const isWinner = c.name === liveMetrics.winner;
                      const isSelected = activeCandidate?.name === c.name;
                      return (
                        <tr
                          key={c.name}
                          onClick={() => setSelectedModelName(c.name)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-[#E6F4F4]/50' : 'hover:bg-[#F7F9FA]'
                          }`}
                        >
                          <td className="py-3 pr-3 font-semibold text-[#17212B]">
                            <div className="flex items-center gap-2">
                              <span>{c.label}</span>
                              {isWinner && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10.5px] font-semibold text-[#15803D]">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Winner
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-2.5 py-3 text-right font-bold text-[#006D70]">
                            {c.cv_average_precision.toFixed(4)}
                          </td>
                          <td className="px-2.5 py-3 text-right">{c.test_metrics.average_precision.toFixed(4)}</td>
                          <td className="px-2.5 py-3 text-right">{c.test_metrics.roc_auc.toFixed(4)}</td>
                          <td className="px-2.5 py-3 text-right">{(c.test_metrics.accuracy * 100).toFixed(1)}%</td>
                          <td className="px-2.5 py-3 text-right">{(c.test_metrics.precision * 100).toFixed(1)}%</td>
                          <td className="px-2.5 py-3 text-right">{(c.test_metrics.recall * 100).toFixed(1)}%</td>
                          <td className="px-2.5 py-3 text-right">{c.test_metrics.f1_score.toFixed(4)}</td>
                          <td className="px-2.5 py-3 text-right">{(c.test_metrics.precision_at_100 * 100).toFixed(0)}%</td>
                          <td className="px-2.5 py-3 text-right">{c.test_metrics.lift_at_100.toFixed(2)}×</td>
                          <td className="py-3 pl-2.5 text-right">{c.test_metrics.calibration_error.toFixed(4)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Cross-Validation Bar Comparison + ROC/Confusion Matrix */}
          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch">
            <section className="flex flex-col rounded-xl border border-[#E2E8F0] bg-white p-6">
              <h2 className="text-[16px] font-bold text-[#17212B]">
                Cross-validation model comparison
              </h2>
              <p className="mt-1 text-xs text-[#64748B]">
                5-fold stratified CV Average Precision across candidate models trained on{' '}
                {liveMetrics.dataset}.
              </p>

              <div className="mt-6 space-y-4 flex-1">
                {cvEntries.map((entry) => (
                  <div key={entry.name} className="space-y-1.5">
                    <div className="flex items-center justify-between text-[13.5px]">
                      <span className="font-semibold text-[#17212B]">
                        {entry.label}
                        {entry.isWinner && (
                          <span className="ml-2 rounded-full bg-[#E6F4F4] px-2 py-0.5 text-[11px] font-semibold text-[#006D70]">
                            Selected
                          </span>
                        )}
                      </span>
                      <span className="font-bold text-[#17212B] tabular-nums">
                        {entry.score.toFixed(3)}
                      </span>
                    </div>
                    <div className="h-4 w-full rounded-[4px] bg-[#F1F5F9]">
                      <div
                        className="h-4 rounded-[4px] transition-all duration-300"
                        style={{
                          width: `${Math.min(100, entry.score * 100)}%`,
                          backgroundColor: entry.isWinner ? '#006D70' : entry.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {liveMetrics.previous_benchmark && (
                <div className="mt-6 rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] p-3.5 text-xs text-[#64748B]">
                  <div className="font-semibold text-[#17212B]">
                    Previous v1 baseline preserved ({liveMetrics.previous_benchmark.model_version})
                  </div>
                  <div className="mt-1 tabular-nums">
                    v1 Winner: {liveMetrics.previous_benchmark.winner} · CV AP:{' '}
                    {liveMetrics.previous_benchmark.cross_validation_average_precision.broad_logistic_regression.toFixed(4)} · Test AP:{' '}
                    {liveMetrics.previous_benchmark.test_average_precision.toFixed(4)} · P@100:{' '}
                    {(liveMetrics.previous_benchmark.precision_at_100 * 100).toFixed(0)}% (
                    {liveMetrics.previous_benchmark.lift_at_100.toFixed(2)}×)
                  </div>
                </div>
              )}
            </section>

            {/* Measured ROC Curve & Confusion Matrix */}
            {activeMetricsBlock && (
              <section className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-6">
                <div>
                  <div className="flex items-center justify-between">
                    <h2 className="text-[16px] font-bold text-[#17212B]">
                      Measured ROC curve ({activeCandidate?.label ?? liveMetrics.winner})
                    </h2>
                    <span className="text-xs font-semibold text-[#006D70] tabular-nums">
                      AUC {activeMetricsBlock.roc_auc.toFixed(3)}
                    </span>
                  </div>

                  <div className="mt-4">
                    <svg
                      viewBox={`0 0 ${rocPath.w} ${rocPath.h}`}
                      className="w-full max-w-md"
                      role="img"
                      aria-label="Measured ROC Curve"
                    >
                      {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
                        const y = rocPath.padT + (1 - tick) * rocPath.plotH;
                        return (
                          <g key={tick}>
                            <line
                              x1={rocPath.padL}
                              y1={y}
                              x2={rocPath.padL + rocPath.plotW}
                              y2={y}
                              stroke="#E2E8F0"
                              strokeDasharray="3 3"
                            />
                            <text x={rocPath.padL - 6} y={y + 3} textAnchor="end" fontSize="9.5" fill="#64748B">
                              {tick.toFixed(2)}
                            </text>
                          </g>
                        );
                      })}

                      <line
                        x1={rocPath.padL}
                        y1={rocPath.padT + rocPath.plotH}
                        x2={rocPath.padL + rocPath.plotW}
                        y2={rocPath.padT}
                        stroke="#CBD5E1"
                        strokeDasharray="4 4"
                        strokeWidth="1.2"
                      />

                      {rocPath.areaD && <path d={rocPath.areaD} fill="#006D70" fillOpacity="0.1" />}
                      {rocPath.d && <path d={rocPath.d} fill="none" stroke="#006D70" strokeWidth="2.4" />}

                      {rocPath.points.map((pt, idx) => (
                        <circle
                          key={idx}
                          cx={pt.x}
                          cy={pt.y}
                          r={hoveredRocIndex === idx ? 4.8 : 2.8}
                          fill={hoveredRocIndex === idx ? '#DC2626' : '#006D70'}
                          stroke="#FFFFFF"
                          strokeWidth="1.2"
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredRocIndex(idx)}
                          onMouseLeave={() => setHoveredRocIndex(null)}
                        />
                      ))}

                      <line
                        x1={rocPath.padL}
                        y1={rocPath.padT + rocPath.plotH}
                        x2={rocPath.padL + rocPath.plotW}
                        y2={rocPath.padT + rocPath.plotH}
                        stroke="#94A3B8"
                      />
                      <text
                        x={rocPath.padL + rocPath.plotW / 2}
                        y={rocPath.h - 4}
                        textAnchor="middle"
                        fontSize="10"
                        fill="#64748B"
                      >
                        False Positive Rate
                      </text>
                    </svg>

                    {hoveredRocIndex !== null && rocPath.points[hoveredRocIndex] && (
                      <div className="mt-1 text-xs font-medium text-[#64748B] tabular-nums">
                        FPR: {rocPath.points[hoveredRocIndex].fpr.toFixed(3)} · TPR:{' '}
                        {rocPath.points[hoveredRocIndex].tpr.toFixed(3)}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-5 border-t border-[#E2E8F0] pt-4">
                  <h3 className="text-sm font-bold text-[#17212B]">
                    Held-out confusion matrix (threshold = 0.50)
                  </h3>
                  <div className="mt-3 grid grid-cols-2 gap-3 tabular-nums">
                    <div className="rounded-lg border border-[#E2E8F0] bg-[#E6F4F4]/60 p-3">
                      <div className="text-xs font-medium text-[#64748B]">True Positive (Churned)</div>
                      <div className="mt-1 text-lg font-bold text-[#006D70]">
                        {activeMetricsBlock.confusion_matrix.tp.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#E2E8F0] bg-[#FFFBEB] p-3">
                      <div className="text-xs font-medium text-[#64748B]">False Positive</div>
                      <div className="mt-1 text-lg font-bold text-[#F59E0B]">
                        {activeMetricsBlock.confusion_matrix.fp.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#E2E8F0] bg-[#FEF2F2] p-3">
                      <div className="text-xs font-medium text-[#64748B]">False Negative</div>
                      <div className="mt-1 text-lg font-bold text-[#DC2626]">
                        {activeMetricsBlock.confusion_matrix.fn.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] p-3">
                      <div className="text-xs font-medium text-[#64748B]">True Negative (Retained)</div>
                      <div className="mt-1 text-lg font-bold text-[#17212B]">
                        {activeMetricsBlock.confusion_matrix.tn.toLocaleString()}
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}
          </div>

          {/* Calibration Curve & Governance Note */}
          {activeMetricsBlock && activeMetricsBlock.calibration_curve.length > 0 && (
            <section className="mt-6 rounded-xl border border-[#E2E8F0] bg-white p-6">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-[16px] font-bold text-[#17212B]">
                    Probability calibration reliability (10 bins)
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Compares mean predicted churn probability against observed churn frequency on the held-out split. ECE = {activeMetricsBlock.calibration_error.toFixed(4)}, Brier = {activeMetricsBlock.brier_score.toFixed(4)}.
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5 lg:grid-cols-10">
                {activeMetricsBlock.calibration_curve.map((bin) => (
                  <div key={bin.bin_label} className="rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] p-2.5 text-xs tabular-nums">
                    <div className="font-semibold text-[#17212B]">{bin.bin_label}</div>
                    <div className="mt-1 text-[#64748B]">Pred: {(bin.mean_predicted * 100).toFixed(1)}%</div>
                    <div className="font-semibold text-[#006D70]">Obs: {(bin.fraction_positive * 100).toFixed(1)}%</div>
                    <div className="mt-0.5 text-[11px] text-[#64748B]">n={bin.count}</div>
                  </div>
                ))}
              </div>

              {liveMetrics.split_governance && (
                <p className="mt-4 border-t border-[#E2E8F0] pt-3 text-xs text-[#64748B]">
                  <strong className="text-[#17212B]">Evaluation governance:</strong>{' '}
                  {liveMetrics.split_governance.validation_note}
                </p>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

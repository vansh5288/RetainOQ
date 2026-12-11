import { FileText, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { computeModelMetrics } from '../data/datasets';
import type { ModelMetricsResponse } from '../lib/api';
import type { AccentTone, Dataset } from '../types/dataset';

interface ModelPerformanceViewProps {
  dataset: Dataset;
  activeSegment: string;
  onOpenImportModal: () => void;
  liveMetrics?: ModelMetricsResponse | null;
}

const BAR_COLORS: Record<AccentTone, string> = {
  teal: '#0D7A74',
  coral: '#FA7F6F',
  sage: '#82C49A',
  amber: '#FBBF42',
};

export function ModelPerformanceView({
  dataset,
  activeSegment,
  onOpenImportModal,
  liveMetrics = null,
}: ModelPerformanceViewProps) {
  const isLiveTelco = dataset.id === 'telco_churn_live' && liveMetrics !== null;
  const [hoveredRocIndex, setHoveredRocIndex] = useState<number | null>(null);

  const metrics = useMemo(
    () => computeModelMetrics(dataset, activeSegment),
    [dataset, activeSegment]
  );

  const cvEntries = useMemo(() => {
    if (!liveMetrics) return [];
    const tones: AccentTone[] = ['teal', 'coral', 'amber'];
    return Object.entries(liveMetrics.cross_validation_average_precision)
      .sort((a, b) => b[1] - a[1])
      .map(([name, score], idx) => ({
        name,
        label: name.replace(/_/g, ' '),
        score,
        isWinner: name === liveMetrics.winner,
        tone: tones[idx % tones.length],
      }));
  }, [liveMetrics]);

  const rocPath = useMemo(() => {
    const w = 320;
    const h = 210;
    const padL = 36;
    const padB = 28;
    const padT = 12;
    const padR = 14;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const points = metrics.rocCurve.map((pt) => {
      const x = padL + pt.fpr * plotW;
      const y = padT + (1 - pt.tpr) * plotH;
      return { x, y, ...pt };
    });

    const d = points
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(' ');

    const areaD = `${d} L ${(padL + plotW).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${padL.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

    return { w, h, padL, padB, padT, padR, plotW, plotH, points, d, areaD };
  }, [metrics.rocCurve]);

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-7 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-gray-900 leading-tight">
            Model performance
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-sm text-gray-600">
            <span className="inline-flex items-center gap-1.5 font-semibold text-gray-900">
              <FileText className="h-4 w-4 text-gray-500" />
              {dataset.fileName}
            </span>
            <span className="text-gray-300">|</span>
            <span className="text-gray-500">
              {isLiveTelco && liveMetrics
                ? `${liveMetrics.winner.replace(/_/g, ' ')} (${liveMetrics.model_version})`
                : metrics.modelName}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenImportModal}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0D7A74] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0A645F] whitespace-nowrap shrink-0"
        >
          <Upload className="h-4 w-4" />
          Import dataset
        </button>
      </div>

      <hr className="my-5 border-gray-200" />

      {/* Evaluation Metric Cards */}
      {isLiveTelco && liveMetrics ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#0D7A74] bg-[#F0FAF7] p-4">
              <div className="text-xs font-medium text-gray-600">Test Average Precision</div>
              <div className="mt-1.5 text-2xl font-bold text-[#0D7A74] tabular-nums">
                {liveMetrics.test_average_precision.toFixed(3)}
              </div>
              <div className="mt-1 text-xs text-gray-600">PR-AUC on held-out test split</div>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <div className="text-xs font-medium text-gray-500">
                Precision@{liveMetrics.top_100_count}
              </div>
              <div className="mt-1.5 text-2xl font-bold text-gray-900 tabular-nums">
                {(liveMetrics.precision_at_100 * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-xs text-gray-500">
                Top {liveMetrics.top_100_count} ranked outreach capture
              </div>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <div className="text-xs font-medium text-gray-500">Lift@{liveMetrics.top_100_count}</div>
              <div className="mt-1.5 text-2xl font-bold text-gray-900 tabular-nums">
                {liveMetrics.lift_at_100.toFixed(2)}×
              </div>
              <div className="mt-1 text-xs text-gray-500 tabular-nums">
                vs. {(liveMetrics.overall_churn_rate * 100).toFixed(1)}% baseline churn
              </div>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <div className="text-xs font-medium text-gray-500">Held-out Test Size</div>
              <div className="mt-1.5 text-2xl font-bold text-gray-900 tabular-nums">
                {liveMetrics.test_size.toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-gray-500 tabular-nums">
                {liveMetrics.features_used.length} trained input features
              </div>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch">
            <section className="flex flex-col rounded-xl border border-gray-200 bg-white p-6">
              <h2 className="text-[16px] font-bold text-gray-900">
                Cross-validation model comparison
              </h2>
              <p className="mt-1 text-xs text-gray-500">
                5-fold stratified CV Average Precision across candidate models trained on{' '}
                {liveMetrics.dataset}.
              </p>

              <div className="mt-6 space-y-5 flex-1">
                {cvEntries.map((entry) => (
                  <div key={entry.name} className="space-y-1.5">
                    <div className="flex items-center justify-between text-[13.5px]">
                      <span className="font-semibold text-gray-900 capitalize">
                        {entry.label}
                        {entry.isWinner && (
                          <span className="ml-2 rounded-full bg-[#E6F4F1] px-2 py-0.5 text-[11px] font-semibold text-[#0D7A74]">
                            Selected
                          </span>
                        )}
                      </span>
                      <span className="font-bold text-gray-900 tabular-nums">
                        {entry.score.toFixed(3)}
                      </span>
                    </div>
                    <div className="h-5 w-full rounded-[4px] bg-gray-100">
                      <div
                        className="h-5 rounded-[4px] transition-all duration-300"
                        style={{
                          width: `${Math.min(100, entry.score * 100)}%`,
                          backgroundColor: entry.isWinner ? '#0D7A74' : BAR_COLORS[entry.tone],
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-6 border-t border-gray-200 pt-4 text-xs text-gray-500 tabular-nums">
                Model version: {liveMetrics.model_version} · Held-out split: {liveMetrics.test_size.toLocaleString()} accounts.
              </div>
            </section>

            <section className="flex flex-col rounded-xl border border-gray-200 bg-white p-6">
              <h2 className="text-[16px] font-bold text-gray-900">
                Active model features ({liveMetrics.features_used.length})
              </h2>
              <p className="mt-1 text-xs text-gray-500">
                Exact feature schema validated by FastAPI and scikit-learn preprocessing pipeline.
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                {liveMetrics.features_used.map((feat) => (
                  <span
                    key={feat}
                    className="rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1 font-mono text-xs text-gray-800"
                  >
                    {feat}
                  </span>
                ))}
              </div>
            </section>
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#0D7A74] bg-[#F0FAF7] p-4">
          <div className="text-xs font-medium text-gray-600">ROC-AUC Score</div>
          <div className="mt-1.5 text-2xl font-bold text-[#0D7A74] tabular-nums">
            {metrics.aucRoc.toFixed(3)}
          </div>
          <div className="mt-1 text-xs text-gray-600">Strong class discrimination</div>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="text-xs font-medium text-gray-500">Precision</div>
          <div className="mt-1.5 text-2xl font-bold text-gray-900 tabular-nums">
            {(metrics.precision * 100).toFixed(1)}%
          </div>
          <div className="mt-1 text-xs text-gray-500">True positive accuracy</div>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="text-xs font-medium text-gray-500">Recall</div>
          <div className="mt-1.5 text-2xl font-bold text-gray-900 tabular-nums">
            {(metrics.recall * 100).toFixed(1)}%
          </div>
          <div className="mt-1 text-xs text-gray-500">At-risk capture rate</div>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <div className="text-xs font-medium text-gray-500">F1 Score</div>
          <div className="mt-1.5 text-2xl font-bold text-gray-900 tabular-nums">
            {metrics.f1Score.toFixed(3)}
          </div>
          <div className="mt-1 text-xs text-gray-500 tabular-nums">
            Calibration error: {metrics.calibrationError.toFixed(3)}
          </div>
        </div>
      </div>

      {/* 2-Column Grid: ROC Curve + Confusion Matrix & Feature Importance */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch">
        {/* Left: ROC Curve + Confusion Matrix */}
        <section className="flex flex-col justify-between rounded-xl border border-gray-200 bg-white p-6">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-bold text-gray-900">ROC discrimination curve</h2>
              <span className="text-xs font-semibold text-[#0D7A74] tabular-nums">
                AUC {metrics.aucRoc.toFixed(3)}
              </span>
            </div>

            <div className="mt-4">
              <svg
                viewBox={`0 0 ${rocPath.w} ${rocPath.h}`}
                className="w-full max-w-md"
                role="img"
                aria-label="ROC Curve"
              >
                {/* Gridlines */}
                {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
                  const y = rocPath.padT + (1 - tick) * rocPath.plotH;
                  return (
                    <g key={tick}>
                      <line
                        x1={rocPath.padL}
                        y1={y}
                        x2={rocPath.padL + rocPath.plotW}
                        y2={y}
                        stroke="#E5E7EB"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={rocPath.padL - 6}
                        y={y + 3}
                        textAnchor="end"
                        fontSize="9.5"
                        fill="#6B7280"
                      >
                        {tick.toFixed(2)}
                      </text>
                    </g>
                  );
                })}

                {/* Diagonal random baseline */}
                <line
                  x1={rocPath.padL}
                  y1={rocPath.padT + rocPath.plotH}
                  x2={rocPath.padL + rocPath.plotW}
                  y2={rocPath.padT}
                  stroke="#D1D5DB"
                  strokeDasharray="4 4"
                  strokeWidth="1.2"
                />

                {/* Area fill */}
                <path d={rocPath.areaD} fill="#0D7A74" fillOpacity="0.1" />

                {/* Curve line */}
                <path d={rocPath.d} fill="none" stroke="#0D7A74" strokeWidth="2.4" />

                {/* Interactive vertices */}
                {rocPath.points.map((pt, idx) => (
                  <circle
                    key={idx}
                    cx={pt.x}
                    cy={pt.y}
                    r={hoveredRocIndex === idx ? 5 : 3.2}
                    fill={hoveredRocIndex === idx ? '#FA7F6F' : '#0D7A74'}
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                    className="cursor-pointer transition-all"
                    onMouseEnter={() => setHoveredRocIndex(idx)}
                    onMouseLeave={() => setHoveredRocIndex(null)}
                  />
                ))}

                {/* Axes */}
                <line
                  x1={rocPath.padL}
                  y1={rocPath.padT + rocPath.plotH}
                  x2={rocPath.padL + rocPath.plotW}
                  y2={rocPath.padT + rocPath.plotH}
                  stroke="#9CA3AF"
                />
                <text
                  x={rocPath.padL + rocPath.plotW / 2}
                  y={rocPath.h - 4}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#4B5563"
                >
                  False Positive Rate
                </text>
              </svg>

              {hoveredRocIndex !== null && (
                <div className="mt-1 text-xs font-medium text-gray-600 tabular-nums">
                  Threshold point — FPR: {rocPath.points[hoveredRocIndex].fpr.toFixed(2)} · TPR:{' '}
                  {rocPath.points[hoveredRocIndex].tpr.toFixed(2)}
                </div>
              )}
            </div>
          </div>

          {/* Confusion Matrix */}
          <div className="mt-6 border-t border-gray-200 pt-5">
            <h3 className="text-sm font-bold text-gray-900">Confusion matrix</h3>
            <div className="mt-3 grid grid-cols-2 gap-3 tabular-nums">
              <div className="rounded-lg border border-gray-200 bg-[#F0FAF7] p-3">
                <div className="text-xs font-medium text-gray-600">True Positive (Churned)</div>
                <div className="mt-1 text-lg font-bold text-[#0D7A74]">
                  {metrics.confusionMatrix.truePositive.toLocaleString()}
                </div>
              </div>
              <div className="rounded-lg border border-gray-200 bg-[#FEF3D6]/60 p-3">
                <div className="text-xs font-medium text-gray-600">False Positive</div>
                <div className="mt-1 text-lg font-bold text-[#D98218]">
                  {metrics.confusionMatrix.falsePositive.toLocaleString()}
                </div>
              </div>
              <div className="rounded-lg border border-gray-200 bg-[#FEE8E3]/60 p-3">
                <div className="text-xs font-medium text-gray-600">False Negative</div>
                <div className="mt-1 text-lg font-bold text-[#E86452]">
                  {metrics.confusionMatrix.falseNegative.toLocaleString()}
                </div>
              </div>
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                <div className="text-xs font-medium text-gray-600">True Negative (Retained)</div>
                <div className="mt-1 text-lg font-bold text-gray-900">
                  {metrics.confusionMatrix.trueNegative.toLocaleString()}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Feature Importance */}
        <section className="flex flex-col rounded-xl border border-gray-200 bg-white p-6">
          <h2 className="text-[16px] font-bold text-gray-900">Feature importance</h2>
          <p className="mt-1 text-xs text-gray-500">
            Relative contribution of each dataset column to predicted churn probability.
          </p>

          <div className="mt-6 space-y-5 flex-1">
            {metrics.featureImportance.map((item) => {
              const barPct = Math.min(100, (item.importance / 40) * 100);
              return (
                <div key={item.feature} className="space-y-1.5">
                  <div className="flex items-center justify-between text-[13.5px]">
                    <span className="font-semibold text-gray-900">{item.feature}</span>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="text-xs text-gray-500">{item.direction}</span>
                      <span className="font-bold text-gray-900">{item.importance.toFixed(1)}%</span>
                    </div>
                  </div>
                  <div className="h-5 w-full rounded-[4px] bg-gray-100">
                    <div
                      className="h-5 rounded-[4px] transition-all duration-300"
                      style={{
                        width: `${barPct}%`,
                        backgroundColor: BAR_COLORS[item.tone],
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 border-t border-gray-200 pt-4 text-xs text-gray-500 tabular-nums">
            Evaluated on {dataset.rows.length.toLocaleString()} records from {dataset.fileName}
            {activeSegment !== 'All' ? ` (${activeSegment} segment)` : ''}.
          </div>
        </section>
      </div>
        </>
      )}
    </div>
  );
}

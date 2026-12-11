import { useMemo } from 'react';
import type { OverviewResponse } from '../services/api';
import type { DataRow, Dataset } from '../types/dataset';

interface AutoChartsPanelProps {
  dataset: Dataset;
  filteredRows: DataRow[];
  liveOverview?: OverviewResponse | null;
}

export function AutoChartsPanel({ dataset, filteredRows, liveOverview }: AutoChartsPanelProps) {
  const numericCols = useMemo(
    () => dataset.columns.filter((c) => c.type === 'numeric').map((c) => c.name),
    [dataset.columns]
  );
  const categoricalCols = useMemo(
    () => dataset.columns.filter((c) => c.type === 'categorical').map((c) => c.name),
    [dataset.columns]
  );
  const datetimeCol = useMemo(
    () => dataset.columns.find((c) => c.type === 'datetime')?.name ?? null,
    [dataset.columns]
  );

  const primaryMetric = dataset.primaryMetricColumn || numericCols[0] || '';
  const secondaryCat = categoricalCols.find((c) => c !== dataset.segmentColumn) ?? categoricalCols[0] ?? '';

  // 1. Histogram of primary numeric column (or RiskScore for live Telco)
  const histogramTarget =
    dataset.id === 'telco_churn_live' && numericCols.includes('RiskScore')
      ? 'RiskScore'
      : primaryMetric;

  const histogramBins = useMemo(() => {
    if (!histogramTarget) return [];
    const values = filteredRows
      .map((r) => r[histogramTarget])
      .filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
    if (values.length === 0) return [];
    const min = Math.min(...values);
    const max = Math.max(...values);
    if (min === max) {
      return [{ label: `${min}`, count: values.length }];
    }
    const binCount = 8;
    const width = (max - min) / binCount;
    const bins = Array.from({ length: binCount }, (_, idx) => ({
      start: min + idx * width,
      end: min + (idx + 1) * width,
      count: 0,
    }));
    for (const v of values) {
      const idx = Math.min(binCount - 1, Math.floor((v - min) / width));
      bins[idx].count += 1;
    }
    return bins.map((b) => ({
      label: `${Math.round(b.start)}–${Math.round(b.end)}`,
      count: b.count,
    }));
  }, [filteredRows, histogramTarget]);

  // 2. Monthly trend when datetime + numeric column exist
  const monthlyTrend = useMemo(() => {
    if (!datetimeCol || !primaryMetric) return [];
    const buckets = new Map<string, { sum: number; count: number }>();
    for (const row of filteredRows) {
      const rawDate = row[datetimeCol];
      const val = row[primaryMetric];
      if (!rawDate || typeof val !== 'number' || Number.isNaN(val)) continue;
      const monthKey = String(rawDate).slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(monthKey)) continue;
      const prev = buckets.get(monthKey) ?? { sum: 0, count: 0 };
      prev.sum += val;
      prev.count += 1;
      buckets.set(monthKey, prev);
    }
    return Array.from(buckets.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, s]) => ({
        month,
        avg: Number((s.sum / s.count).toFixed(1)),
        total: Number(s.sum.toFixed(0)),
        count: s.count,
      }));
  }, [filteredRows, datetimeCol, primaryMetric]);

  // 3. Categorical breakdown of primary metric
  const categoryAverages = useMemo(() => {
    if (!secondaryCat || !primaryMetric) return [];
    const buckets = new Map<string, { sum: number; count: number }>();
    for (const row of filteredRows) {
      const key = String(row[secondaryCat] ?? 'Unspecified');
      const val = row[primaryMetric];
      if (typeof val !== 'number' || Number.isNaN(val)) continue;
      const prev = buckets.get(key) ?? { sum: 0, count: 0 };
      prev.sum += val;
      prev.count += 1;
      buckets.set(key, prev);
    }
    return Array.from(buckets.entries())
      .map(([label, s]) => ({
        label,
        avg: Number((s.sum / s.count).toFixed(1)),
        count: s.count,
      }))
      .sort((a, b) => b.avg - a.avg)
      .slice(0, 6);
  }, [filteredRows, secondaryCat, primaryMetric]);

  // 4. Scatter pairs when 2+ numeric columns exist and no datetime trend is shown
  const scatterData = useMemo(() => {
    if (numericCols.length < 2) return null;
    const xCol = numericCols[1];
    const yCol = numericCols[0];
    const points: Array<{ x: number; y: number }> = [];
    for (const row of filteredRows) {
      const x = row[xCol];
      const y = row[yCol];
      if (typeof x === 'number' && typeof y === 'number' && !Number.isNaN(x) && !Number.isNaN(y)) {
        points.push({ x, y });
      }
      if (points.length >= 160) break;
    }
    if (points.length < 5) return null;
    const minX = Math.min(...points.map((p) => p.x));
    const maxX = Math.max(...points.map((p) => p.x));
    const minY = Math.min(...points.map((p) => p.y));
    const maxY = Math.max(...points.map((p) => p.y));
    return { xCol, yCol, points, minX, maxX, minY, maxY };
  }, [filteredRows, numericCols]);

  const maxHistCount = Math.max(1, ...histogramBins.map((b) => b.count));
  const maxCatAvg = Math.max(1, ...categoryAverages.map((c) => c.avg));

  if (!histogramBins.length && !monthlyTrend.length && !categoryAverages.length) {
    return null;
  }

  return (
    <section className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Chart A: Live Telco Contract Churn OR Monthly Trend OR Scatter */}
      {dataset.id === 'telco_churn_live' && liveOverview ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-bold text-[#17212B]">Historical churn rate by contract</h2>
              <p className="text-xs text-[#64748B]">
                Observed churn rate across all {liveOverview.total_customers.toLocaleString()} Telco accounts
              </p>
            </div>
            <span className="rounded-full bg-[#E6F4F4] px-2.5 py-0.5 text-xs font-semibold text-[#006D70] tabular-nums">
              Overall {(liveOverview.historical_churn_rate * 100).toFixed(1)}%
            </span>
          </div>
          <div className="mt-5 space-y-4">
            {liveOverview.by_contract.map((item) => {
              const ratePct = item.historical_churn_rate * 100;
              return (
                <div key={item.contract} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#17212B]">{item.contract}</span>
                    <span className="text-[#64748B] tabular-nums">
                      {item.historical_churn_count.toLocaleString()} / {item.customer_count.toLocaleString()} churned (
                      <strong className="text-[#17212B]">{ratePct.toFixed(1)}%</strong>)
                    </span>
                  </div>
                  <div className="h-3.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(2, ratePct)}%`,
                        backgroundColor:
                          ratePct >= 30 ? '#DC2626' : ratePct >= 10 ? '#F59E0B' : '#16A34A',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : monthlyTrend.length >= 2 ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-bold text-[#17212B]">
                Monthly {primaryMetric} trend
              </h2>
              <p className="text-xs text-[#64748B]">
                Grouped by {datetimeCol} ({monthlyTrend.length} periods)
              </p>
            </div>
          </div>
          <div className="mt-4">
            <svg viewBox="0 0 420 175" className="w-full" role="img" aria-label={`Monthly ${primaryMetric} trend`}>
              {(() => {
                const maxV = Math.max(...monthlyTrend.map((m) => m.total), 1);
                const minV = Math.min(...monthlyTrend.map((m) => m.total), 0);
                const span = Math.max(1, maxV - minV);
                const padL = 46;
                const padR = 16;
                const padT = 14;
                const padB = 26;
                const w = 420 - padL - padR;
                const h = 175 - padT - padB;
                const pts = monthlyTrend.map((m, i) => {
                  const x = padL + (i / Math.max(1, monthlyTrend.length - 1)) * w;
                  const y = padT + (1 - (m.total - minV) / span) * h;
                  return { x, y, ...m };
                });
                const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
                return (
                  <>
                    {[0, 0.5, 1].map((t) => {
                      const y = padT + (1 - t) * h;
                      const label = Math.round(minV + t * span);
                      return (
                        <g key={t}>
                          <line x1={padL} y1={y} x2={padL + w} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                          <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9.5" fill="#64748B">
                            {label.toLocaleString()}
                          </text>
                        </g>
                      );
                    })}
                    <path d={lineD} fill="none" stroke="#006D70" strokeWidth="2.4" />
                    {pts.map((p) => (
                      <g key={p.month}>
                        <circle cx={p.x} cy={p.y} r="3.5" fill="#139D91" stroke="#FFFFFF" strokeWidth="1.5">
                          <title>{`${p.month}: ${p.total.toLocaleString()} (${p.count} rows)`}</title>
                        </circle>
                      </g>
                    ))}
                    <text x={padL} y={170} fontSize="9.5" fill="#64748B">
                      {pts[0]?.month}
                    </text>
                    <text x={padL + w} y={170} textAnchor="end" fontSize="9.5" fill="#64748B">
                      {pts[pts.length - 1]?.month}
                    </text>
                  </>
                );
              })()}
            </svg>
          </div>
        </div>
      ) : scatterData ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6">
          <h2 className="text-[16px] font-bold text-[#17212B]">
            {scatterData.xCol} vs. {scatterData.yCol}
          </h2>
          <p className="text-xs text-[#64748B]">
            Scatter relationship across {scatterData.points.length} sampled records
          </p>
          <div className="mt-4">
            <svg viewBox="0 0 420 175" className="w-full" role="img" aria-label="Numeric scatter plot">
              {(() => {
                const padL = 42;
                const padR = 16;
                const padT = 12;
                const padB = 26;
                const w = 420 - padL - padR;
                const h = 175 - padT - padB;
                const spanX = Math.max(1e-6, scatterData.maxX - scatterData.minX);
                const spanY = Math.max(1e-6, scatterData.maxY - scatterData.minY);
                return (
                  <>
                    <rect x={padL} y={padT} width={w} height={h} fill="#F7F9FA" stroke="#E2E8F0" />
                    {scatterData.points.map((pt, idx) => {
                      const cx = padL + ((pt.x - scatterData.minX) / spanX) * w;
                      const cy = padT + (1 - (pt.y - scatterData.minY) / spanY) * h;
                      return (
                        <circle key={idx} cx={cx} cy={cy} r="3" fill="#006D70" fillOpacity="0.65">
                          <title>{`${scatterData.xCol}: ${pt.x}, ${scatterData.yCol}: ${pt.y}`}</title>
                        </circle>
                      );
                    })}
                    <text x={padL + w / 2} y={170} textAnchor="middle" fontSize="10" fill="#64748B">
                      {scatterData.xCol}
                    </text>
                  </>
                );
              })()}
            </svg>
          </div>
        </div>
      ) : null}

      {/* Chart B: Distribution Histogram or Category Comparison */}
      {histogramBins.length > 0 && (
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-bold text-[#17212B]">
                {histogramTarget} distribution
              </h2>
              <p className="text-xs text-[#64748B]">
                Frequency across {filteredRows.length.toLocaleString()} active rows
              </p>
            </div>
            {categoryAverages.length > 0 && (
              <span className="text-xs font-medium text-[#64748B]">
                Top {secondaryCat}: {categoryAverages[0].label}
              </span>
            )}
          </div>
          <div className="mt-4 flex h-40 items-end gap-2 border-b border-[#E2E8F0] pb-2">
            {histogramBins.map((bin) => {
              const heightPct = Math.max(4, (bin.count / maxHistCount) * 100);
              return (
                <div key={bin.label} className="flex flex-1 flex-col items-center justify-end gap-1 h-full">
                  <span className="text-[10.5px] font-medium text-[#64748B] tabular-nums">
                    {bin.count}
                  </span>
                  <div
                    className="w-full rounded-t-sm bg-[#139D91] transition-all duration-300"
                    style={{ height: `${heightPct}%` }}
                    title={`${bin.label}: ${bin.count} records`}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 flex justify-between gap-1 text-[10px] text-[#64748B] tabular-nums">
            {histogramBins.map((bin) => (
              <span key={bin.label} className="flex-1 truncate text-center">
                {bin.label}
              </span>
            ))}
          </div>

          {categoryAverages.length > 0 && dataset.id !== 'telco_churn_live' && (
            <div className="mt-4 border-t border-[#E2E8F0] pt-3">
              <div className="mb-2 text-xs font-semibold text-[#17212B]">
                Average {primaryMetric} by {secondaryCat}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {categoryAverages.slice(0, 3).map((cat) => (
                  <div key={cat.label} className="rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] px-2.5 py-1.5">
                    <div className="truncate text-[11px] font-medium text-[#64748B]">{cat.label}</div>
                    <div className="text-xs font-bold text-[#006D70] tabular-nums">
                      {cat.avg.toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

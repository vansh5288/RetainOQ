import { Download, RotateCcw, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { ToneIcon } from '../components/ToneIcon';
import type { Dataset } from '../types/dataset';
import {
  applyDatasetCleaning,
  computeDataQualitySummary,
  datasetToCsvString,
} from '../utils/tabular';

interface DataQualityPageProps {
  dataset: Dataset;
  onDatasetUpdated: (nextDataset: Dataset) => void;
}

export function DataQualityPage({ dataset, onDatasetUpdated }: DataQualityPageProps) {
  const quality = useMemo(() => computeDataQualitySummary(dataset), [dataset]);
  const isReadOnlyLive = dataset.sourceKind === 'live_telco_api';

  const handleClean = (
    action: 'deduplicate' | 'impute_numeric_median' | 'impute_categorical_mode' | 'drop_missing' | 'reset'
  ) => {
    onDatasetUpdated(applyDatasetCleaning(dataset, action));
  };

  const handleDownloadCleaned = () => {
    const csv = datasetToCsvString(dataset);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${dataset.id}_cleaned.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const numericProfiles = quality.columnProfiles.filter((p) => p.type === 'numeric');

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-7 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#17212B] leading-tight">
            Data quality &amp; profiling
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Missingness, duplicate detection, IQR outlier bounds, descriptive statistics, and Pearson correlations for{' '}
            <span className="font-semibold text-[#17212B]">{dataset.fileName}</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadCleaned}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#006D70] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#00575A] whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" />
          Download dataset CSV
        </button>
      </div>

      <hr className="my-5 border-[#E2E8F0]" />

      {/* 4 Quality KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="text-xs font-medium text-[#64748B]">Cell completeness</div>
          <div className="mt-1.5 text-2xl font-bold text-[#16A34A] tabular-nums">
            {quality.completenessPercent.toFixed(1)}%
          </div>
          <div className="mt-1 text-xs text-[#64748B] tabular-nums">
            {quality.missingCells.toLocaleString()} missing of {quality.totalCells.toLocaleString()} cells
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="text-xs font-medium text-[#64748B]">Duplicate rows</div>
          <div
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              quality.duplicateRowCount > 0 ? 'text-[#F59E0B]' : 'text-[#17212B]'
            }`}
          >
            {quality.duplicateRowCount.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-[#64748B] tabular-nums">
            Across {quality.totalRows.toLocaleString()} active rows
          </div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="text-xs font-medium text-[#64748B]">IQR outliers detected</div>
          <div
            className={`mt-1.5 text-2xl font-bold tabular-nums ${
              quality.totalOutliers > 0 ? 'text-[#F59E0B]' : 'text-[#17212B]'
            }`}
          >
            {quality.totalOutliers.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-[#64748B]">Values outside [Q1 − 1.5·IQR, Q3 + 1.5·IQR]</div>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="text-xs font-medium text-[#64748B]">Numeric correlations</div>
          <div className="mt-1.5 text-2xl font-bold text-[#006D70] tabular-nums">
            {quality.correlation.columns.length}
          </div>
          <div className="mt-1 text-xs text-[#64748B]">Numeric columns analyzed</div>
        </div>
      </div>

      {/* Explicit User-Triggered Cleaning Controls */}
      <section className="mt-6 rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-[16px] font-bold text-[#17212B]">Explicit data cleaning actions</h2>
            <p className="text-xs text-[#64748B]">
              Original data is preserved in memory. Cleaning transformations only apply when you explicitly trigger them.
            </p>
          </div>
          {dataset.originalRows && (dataset.cleaningHistory?.length ?? 0) > 0 && !isReadOnlyLive && (
            <button
              type="button"
              onClick={() => handleClean('reset')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] px-3 py-1.5 text-xs font-semibold text-[#17212B] hover:bg-[#E2E8F0]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restore original data
            </button>
          )}
        </div>

        {isReadOnlyLive ? (
          <div className="mt-4 rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] px-4 py-3 text-xs text-[#64748B]">
            Live API records from <span className="font-mono text-[#17212B]">telco_churn.csv</span> are read-only in the backend database. Upload a local CSV/XLSX/JSON/TSV or select a sample dataset to apply interactive cleaning transforms.
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={quality.duplicateRowCount === 0}
              onClick={() => handleClean('deduplicate')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#17212B] hover:bg-[#F7F9FA] disabled:opacity-40"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#006D70]" />
              Remove duplicates ({quality.duplicateRowCount})
            </button>
            <button
              type="button"
              disabled={quality.missingCells === 0}
              onClick={() => handleClean('impute_numeric_median')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#17212B] hover:bg-[#F7F9FA] disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#139D91]" />
              Impute numeric missing (median)
            </button>
            <button
              type="button"
              disabled={quality.missingCells === 0}
              onClick={() => handleClean('impute_categorical_mode')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-semibold text-[#17212B] hover:bg-[#F7F9FA] disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#139D91]" />
              Impute categorical missing (mode)
            </button>
            <button
              type="button"
              disabled={quality.missingCells === 0}
              onClick={() => handleClean('drop_missing')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs font-semibold text-[#DC2626] hover:bg-[#FEE2E2] disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Drop rows with missing values
            </button>
          </div>
        )}

        {(dataset.cleaningHistory?.length ?? 0) > 0 && (
          <div className="mt-4 border-t border-[#E2E8F0] pt-3">
            <div className="text-xs font-semibold text-[#17212B]">Applied cleaning log</div>
            <ul className="mt-1.5 space-y-1 text-xs text-[#64748B]">
              {dataset.cleaningHistory?.map((entry) => (
                <li key={entry.id}>
                  [{entry.timestamp}] {entry.action} ({entry.rowsAffected.toLocaleString()} affected)
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Descriptive Statistics & IQR Outliers */}
      <section className="mt-6 rounded-xl border border-[#E2E8F0] bg-white p-6">
        <h2 className="text-[16px] font-bold text-[#17212B]">Descriptive statistics &amp; IQR outliers</h2>
        <p className="mt-1 text-xs text-[#64748B]">
          Numeric summary metrics computed directly from active rows.
        </p>

        {numericProfiles.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-[#E2E8F0] p-4 text-xs text-[#64748B]">
            No numeric columns are currently classified in this dataset.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                  <th className="py-2.5 pr-3">Column</th>
                  <th className="px-3 py-2.5 text-right">Valid</th>
                  <th className="px-3 py-2.5 text-right">Missing</th>
                  <th className="px-3 py-2.5 text-right">Min</th>
                  <th className="px-3 py-2.5 text-right">Q1</th>
                  <th className="px-3 py-2.5 text-right">Median</th>
                  <th className="px-3 py-2.5 text-right">Mean</th>
                  <th className="px-3 py-2.5 text-right">Q3</th>
                  <th className="px-3 py-2.5 text-right">Max</th>
                  <th className="px-3 py-2.5 text-right">Std Dev</th>
                  <th className="py-2.5 pl-3 text-right">IQR Outliers</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] tabular-nums">
                {numericProfiles.map((col) => (
                  <tr key={col.name} className="hover:bg-[#F7F9FA]">
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2">
                        <ToneIcon kind={col.type} tone={col.tone} size="sm" />
                        <span className="font-semibold text-[#17212B]">{col.name}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right">{col.validCount.toLocaleString()}</td>
                    <td className={`px-3 py-3 text-right ${col.missingCount > 0 ? 'font-semibold text-[#DC2626]' : 'text-[#64748B]'}`}>
                      {col.missingCount}
                    </td>
                    <td className="px-3 py-3 text-right">{col.min?.toLocaleString() ?? '—'}</td>
                    <td className="px-3 py-3 text-right">{col.q1?.toLocaleString() ?? '—'}</td>
                    <td className="px-3 py-3 text-right">{col.median?.toLocaleString() ?? '—'}</td>
                    <td className="px-3 py-3 text-right font-semibold text-[#006D70]">{col.mean?.toLocaleString() ?? '—'}</td>
                    <td className="px-3 py-3 text-right">{col.q3?.toLocaleString() ?? '—'}</td>
                    <td className="px-3 py-3 text-right">{col.max?.toLocaleString() ?? '—'}</td>
                    <td className="px-3 py-3 text-right text-[#64748B]">{col.stdDev?.toLocaleString() ?? '—'}</td>
                    <td className="py-3 pl-3 text-right">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                          (col.outlierCount ?? 0) > 0
                            ? 'bg-[#FEF3C7] text-[#B45309]'
                            : 'bg-[#F1F5F9] text-[#64748B]'
                        }`}
                      >
                        {(col.outlierCount ?? 0).toLocaleString()}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Pearson Correlation Matrix */}
      {quality.correlation.columns.length >= 2 && (
        <section className="mt-6 rounded-xl border border-[#E2E8F0] bg-white p-6">
          <h2 className="text-[16px] font-bold text-[#17212B]">Pearson correlation matrix</h2>
          <p className="mt-1 text-xs text-[#64748B]">
            Linear correlation coefficients (r) between numeric columns. Correlations do not imply causation.
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="border-collapse text-xs tabular-nums">
              <thead>
                <tr>
                  <th className="p-2 text-left text-[#64748B]" />
                  {quality.correlation.columns.map((col) => (
                    <th key={col} className="p-2 text-center font-semibold text-[#17212B]">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {quality.correlation.columns.map((rowCol, rIdx) => (
                  <tr key={rowCol}>
                    <td className="p-2 font-semibold text-[#17212B] whitespace-nowrap">{rowCol}</td>
                    {quality.correlation.matrix[rIdx].map((val, cIdx) => {
                      const abs = Math.abs(val);
                      const bg =
                        rIdx === cIdx
                          ? '#E2E8F0'
                          : val >= 0
                            ? `rgba(0, 109, 112, ${(abs * 0.45).toFixed(2)})`
                            : `rgba(220, 38, 38, ${(abs * 0.4).toFixed(2)})`;
                      return (
                        <td
                          key={cIdx}
                          className="min-w-[78px] border border-[#E2E8F0] p-2.5 text-center font-semibold text-[#17212B]"
                          style={{ backgroundColor: bg }}
                        >
                          {val.toFixed(2)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

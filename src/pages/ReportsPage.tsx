import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useMemo, useState } from 'react';
import { filterRowsBySegment } from '../data/datasets';
import { downloadReport, type ModelMetricsResponse } from '../services/api';
import type { Dataset } from '../types/dataset';
import { computeDataQualitySummary, datasetToCsvString } from '../utils/tabular';

interface ReportsPageProps {
  dataset: Dataset;
  activeSegment: string;
  liveMetrics?: ModelMetricsResponse | null;
}

export function ReportsPage({ dataset, activeSegment, liveMetrics = null }: ReportsPageProps) {
  const [downloading, setDownloading] = useState<'pdf' | 'excel' | 'csv' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const filteredRows = useMemo(
    () => filterRowsBySegment(dataset, activeSegment),
    [dataset, activeSegment]
  );

  const quality = useMemo(
    () => computeDataQualitySummary(dataset, filteredRows),
    [dataset, filteredRows]
  );

  const isLiveTelco = dataset.id === 'telco_churn_live' && liveMetrics !== null;
  const isScoredTelco = isLiveTelco || dataset.sourceKind === 'uploaded_telco_scored';

  const predictionsForExport = useMemo(() => {
    if (!isScoredTelco) return [];
    return filteredRows
      .map((row) => {
        const riskPct = Number(row['RiskScore'] ?? 0);
        const prob = riskPct > 1 ? riskPct / 100 : riskPct;
        const tier = prob >= 0.7 ? 'High' : prob >= 0.4 ? 'Medium' : 'Low';
        return {
          customerId: String(row[dataset.idColumn] ?? row['CustomerID'] ?? ''),
          segment: String(row[dataset.segmentColumn] ?? row['Contract'] ?? ''),
          churnProbability: Number(prob.toFixed(4)),
          riskTier: tier,
          salesValue: Number(row[dataset.primaryMetricColumn] ?? row['MonthlyCharges'] ?? 0),
          quantityValue: Number(row['Tenure'] ?? 0),
          topDriver: `${String(row['Contract'] ?? '')} · ${String(row['Tenure'] ?? '')} mo`,
        };
      })
      .sort((a, b) => b.churnProbability - a.churnProbability);
  }, [filteredRows, isScoredTelco, dataset.idColumn, dataset.segmentColumn, dataset.primaryMetricColumn]);

  const findings = useMemo(() => {
    const items: string[] = [
      `Active view contains ${filteredRows.length.toLocaleString()} rows across ${dataset.columns.length} columns (filter: ${activeSegment}).`,
      `Overall cell completeness is ${quality.completenessPercent.toFixed(1)}% with ${quality.duplicateRowCount.toLocaleString()} duplicate rows and ${quality.totalOutliers.toLocaleString()} IQR outliers.`,
    ];
    if (isLiveTelco && liveMetrics) {
      items.push(
        `Selected model ${liveMetrics.winner} (${liveMetrics.model_version}) achieved ${(liveMetrics.test_average_precision).toFixed(4)} Test AP, ${(liveMetrics.precision_at_100 * 100).toFixed(1)}% Precision@100, and ${liveMetrics.lift_at_100.toFixed(2)}x Lift@100 on ${liveMetrics.test_size} held-out accounts.`
      );
    }
    const highRiskCount = predictionsForExport.filter((p) => p.riskTier === 'High').length;
    if (isScoredTelco) {
      items.push(
        `${highRiskCount.toLocaleString()} accounts in the active filter fall in the High Risk tier (>=70% predicted churn probability).`
      );
    }
    return items;
  }, [filteredRows.length, dataset.columns.length, activeSegment, quality, isLiveTelco, liveMetrics, predictionsForExport, isScoredTelco]);

  const reportPayload = useMemo(
    () => ({
      datasetName: dataset.fileName,
      datasetScope: dataset.description,
      activeFilter: `${dataset.segmentColumn || 'Segment'}: ${activeSegment}`,
      filteredRowCount: filteredRows.length,
      columnCount: dataset.columns.length,
      completenessPct: quality.completenessPercent,
      duplicateRows: quality.duplicateRowCount,
      columnProfiles: quality.columnProfiles,
      modelMetrics:
        isLiveTelco && liveMetrics
          ? {
              model_version: liveMetrics.model_version,
              winner: liveMetrics.winner,
              test_average_precision: liveMetrics.test_average_precision,
              precision_at_100: liveMetrics.precision_at_100,
              lift_at_100: liveMetrics.lift_at_100,
              test_size: liveMetrics.test_size,
            }
          : null,
      findings,
      predictions: predictionsForExport,
    }),
    [dataset, activeSegment, filteredRows.length, quality, isLiveTelco, liveMetrics, findings, predictionsForExport]
  );

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExport = async (format: 'pdf' | 'excel' | 'csv') => {
    setExportError(null);
    setDownloading(format);
    try {
      const blob = await downloadReport(format, reportPayload);
      const ext = format === 'excel' ? 'xlsx' : format;
      triggerDownload(blob, `${dataset.id}_report.${ext}`);
    } catch (err) {
      if (format === 'csv') {
        const fallbackCsv = datasetToCsvString(dataset, filteredRows);
        triggerDownload(new Blob([fallbackCsv], { type: 'text/csv;charset=utf-8;' }), `${dataset.id}_filtered.csv`);
      } else {
        setExportError(
          err instanceof Error
            ? `${err.message}. Ensure the FastAPI backend is running to generate ${format.toUpperCase()} reports.`
            : 'Export failed.'
        );
      }
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-6 py-7 lg:px-8">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-[#17212B] leading-tight">
          Reports &amp; exports
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Export PDF, Excel, and CSV deliverables synchronized with active dashboard filters ({activeSegment}).
        </p>
      </div>

      <hr className="my-5 border-[#E2E8F0]" />

      {exportError && (
        <div className="mb-5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#DC2626]">
          {exportError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div>
            <FileText className="h-6 w-6 text-[#006D70]" />
            <h2 className="mt-3 text-base font-bold text-[#17212B]">PDF Analysis Report</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
              Executive summary, quality table, measured model metrics, statistical findings, and top ranked accounts.
            </p>
          </div>
          <button
            type="button"
            disabled={downloading !== null}
            onClick={() => void handleExport('pdf')}
            className="mt-5 inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#006D70] px-4 text-xs font-semibold text-white hover:bg-[#00575A] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {downloading === 'pdf' ? 'Generating PDF…' : 'Download PDF report'}
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div>
            <FileSpreadsheet className="h-6 w-6 text-[#139D91]" />
            <h2 className="mt-3 text-base font-bold text-[#17212B]">Excel Analysis Summary</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
              Multi-sheet <span className="font-mono">.xlsx</span> workbook with Executive Summary, Column Quality, Model Performance, and Predictions tabs.
            </p>
          </div>
          <button
            type="button"
            disabled={downloading !== null}
            onClick={() => void handleExport('excel')}
            className="mt-5 inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-[#006D70] bg-white px-4 text-xs font-semibold text-[#006D70] hover:bg-[#E6F4F4]/50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {downloading === 'excel' ? 'Generating Excel…' : 'Download Excel (.xlsx)'}
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div>
            <Download className="h-6 w-6 text-[#16A34A]" />
            <h2 className="mt-3 text-base font-bold text-[#17212B]">CSV Results Export</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
              Clean UTF-8 CSV of {isScoredTelco ? 'scored churn predictions' : 'filtered dataset records'} matching the active filter.
            </p>
          </div>
          <button
            type="button"
            disabled={downloading !== null}
            onClick={() => void handleExport('csv')}
            className="mt-5 inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] px-4 text-xs font-semibold text-[#17212B] hover:bg-[#E2E8F0] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {downloading === 'csv' ? 'Exporting CSV…' : 'Download CSV'}
          </button>
        </div>
      </div>

      {/* Live Preview matching active filters */}
      <section className="mt-6 rounded-xl border border-[#E2E8F0] bg-white p-6">
        <h2 className="text-[16px] font-bold text-[#17212B]">Report content preview</h2>
        <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4 text-xs">
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] p-3">
            <div className="text-[#64748B]">Dataset</div>
            <div className="mt-1 font-semibold text-[#17212B] truncate">{dataset.fileName}</div>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] p-3">
            <div className="text-[#64748B]">Active filter</div>
            <div className="mt-1 font-semibold text-[#17212B]">{activeSegment}</div>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] p-3">
            <div className="text-[#64748B]">Filtered rows</div>
            <div className="mt-1 font-semibold text-[#17212B] tabular-nums">
              {filteredRows.length.toLocaleString()}
            </div>
          </div>
          <div className="rounded-lg border border-[#E2E8F0] bg-[#F7F9FA] p-3">
            <div className="text-[#64748B]">Completeness</div>
            <div className="mt-1 font-semibold text-[#16A34A] tabular-nums">
              {quality.completenessPercent.toFixed(1)}%
            </div>
          </div>
        </div>

        <div className="mt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
            Verified findings included in export
          </h3>
          <ul className="mt-2 space-y-1.5 text-sm text-[#17212B]">
            {findings.map((line, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#006D70]" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
